import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsUUID } from 'class-validator';
import type { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { memoryStorage } from 'multer';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { PrismaService } from '../../prisma/prisma.service';
import { buildBook, parseBook } from './book-pdf';

class PermitDto { @IsUUID() sectionId: string; @IsBoolean() allowed: boolean }

/** كتاب الصف الأول لعمر 6 سنوات. رقم الصف في القاعدة ترتيب داخلي يشمل مستويات ما قبل المدرسة */
const FIRST_AGE = 6;
const MB = 1024 * 1024;
const CACHE = join(tmpdir(), 'harf-textbooks');
/** الاستضافة المجانية ترفض كل كتابة عند 1 غيغابايت: يتوقف رفع الكتب قبلها بهامش */
const dbLimit = () => (Number(process.env.TEXTBOOK_DB_LIMIT_MB) || 900) * MB;

/**
 * كتب المنهاج: لا يصل إليها زائر الموقع. يقرؤها المعلم والإدارة، والطالب كتب صفه فقط،
 * ولا ينزّلها الطالب إلا إذا سمح معلمه لشعبته.
 */
@Injectable()
export class TextbooksService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService) {}

  /** الشعب التي يحق للمستخدم أن يسمح لها، ولولي الأمر شعب أبنائه */
  private async sections(user: AuthUser) {
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    if (!year) return [];
    const manage = user.permissions.includes('library.manage');
    const mine: Prisma.SectionWhereInput = manage ? { isActive: true }
      : user.role === 'TEACHER' ? { OR: [{ homeroomTeacherId: user.teacherId }, { subjects: { some: { assignments: { some: { teacherId: user.teacherId } } } } }] }
      : user.role === 'PARENT' ? { enrollments: { some: { yearId: year.id, student: { status: 'ACTIVE', guardians: { some: { guardianId: user.guardianId!, authorized: true } } } } } }
      : { id: '__none__' };
    const rows = await this.prisma.section.findMany({
      where: { AND: [{ yearId: year.id }, mine] },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, homeroomTeacherId: true, gradeLevel: { select: { name: true, learningLevel: { select: { age: true } } } }, subjects: { where: { assignments: { some: { teacherId: user.teacherId ?? '__none__' } } }, select: { subject: { select: { code: true } } } } },
    });
    return rows.map((s) => ({
      id: s.id, name: groupName(s), grade: (s.gradeLevel.learningLevel?.age ?? 0) - FIRST_AGE + 1,
      /** null: كل المواد */
      codes: manage || user.role === 'PARENT' || s.homeroomTeacherId === user.teacherId ? null : s.subjects.map((x) => x.subject.code),
    }));
  }

  async list(user: AuthUser) {
    const sections = await this.sections(user), parent = user.role === 'PARENT';
    const books = await this.prisma.textbook.findMany({ where: parent ? { grade: { in: sections.map((s) => s.grade) } } : {}, orderBy: [{ grade: 'asc' }, { order: 'asc' }], include: { permits: { select: { sectionId: true } } } });
    return books.map(({ permits, ...b }) => {
      const allowed = new Set(permits.map((p) => p.sectionId)), own = sections.filter((s) => s.grade === b.grade && (!s.codes || s.codes.includes(b.subject)));
      return { ...b, canDownload: !parent || own.some((s) => allowed.has(s.id)), sections: parent ? [] : own.map((s) => ({ id: s.id, name: s.name, allowed: allowed.has(s.id) })) };
    });
  }

  private async open(user: AuthUser, id: string, download = false) {
    const book = await this.prisma.textbook.findUnique({ where: { id } });
    if (!book) throw new NotFoundException('الكتاب غير موجود');
    if (user.role !== 'PARENT') return book;
    const mine = (await this.sections(user)).filter((s) => s.grade === book.grade);
    if (!mine.length) throw new ForbiddenException(NO_ACCESS);
    if (download && !(await this.prisma.textbookPermit.count({ where: { textbookId: id, sectionId: { in: mine.map((s) => s.id) } } }))) throw new ForbiddenException('تنزيل هذا الكتاب متاح بعد أن يسمح به المعلم');
    return book;
  }

  /**
   * ما قُرئ مرة يبقى على قرص الخادم حتى إعادة تشغيله. النقل من القاعدة محدود شهرياً، وتجاوزه يوقف المنصة كلها.
   * يُستدعى بعد فحص الصلاحية دائماً. تعذُّر الكتابة على القرص لا يمنع القراءة
   */
  private async cached(name: string, make: () => Promise<Buffer>) {
    const path = join(CACHE, name), hit = await readFile(path).catch(() => null);
    if (hit) return hit;
    const data = await make(), tmp = `${path}.${randomUUID()}`;
    await mkdir(CACHE, { recursive: true }).then(() => writeFile(tmp, data)).then(() => rename(tmp, path)).catch(() => undefined);
    return data;
  }

  async page(user: AuthUser, id: string, no: number) {
    const b = await this.open(user, id);
    if (no < 1 || no > b.pages) throw new NotFoundException('الصفحة غير موجودة');
    return this.cached(`${id}-${+b.updatedAt}-${no}.jpg`, async () => Buffer.from((await this.prisma.textbookPage.findUniqueOrThrow({ where: { textbookId_no: { textbookId: id, no } }, select: { data: true } })).data));
  }

  async download(user: AuthUser, id: string) {
    const b = await this.open(user, id, true);
    const data = await this.cached(`${id}-${+b.updatedAt}.pdf`, async () => buildBook({ code: b.code, grade: b.grade, subject: b.subject, title: b.title, part: b.part, order: b.order }, await this.prisma.textbookPage.findMany({ where: { textbookId: id }, orderBy: { no: 'asc' } })));
    return { name: `${b.title}${b.part ? ` - ${b.part}` : ''} - الصف ${['الأول', 'الثاني', 'الثالث', 'الرابع'][b.grade - 1] ?? b.grade}.pdf`, data };
  }

  async permit(user: AuthUser, id: string, d: PermitDto) {
    const book = await this.open(user, id);
    const s = (await this.sections(user)).find((x) => x.id === d.sectionId && x.grade === book.grade && (!x.codes || x.codes.includes(book.subject)));
    if (user.role === 'PARENT' || !s) throw new ForbiddenException(NO_ACCESS);
    const key = { textbookId: id, sectionId: s.id };
    if (d.allowed) await this.prisma.textbookPermit.upsert({ where: { textbookId_sectionId: key }, update: {}, create: { ...key, grantedById: user.id } });
    else await this.prisma.textbookPermit.deleteMany({ where: key });
    await this.audit.log({ userId: user.id, action: d.allowed ? 'TEXTBOOK_DOWNLOAD_ALLOWED' : 'TEXTBOOK_DOWNLOAD_STOPPED', entity: 'Textbook', entityId: id, details: { title: book.title, part: book.part, section: s.name } });
    return { message: d.allowed ? 'سُمح للشعبة بتنزيل الكتاب' : 'أُوقف تنزيل الكتاب للشعبة' };
  }

  /** يقبل الملفات المخففة التي جهزتها المنصة. رفع الكتاب نفسه مرة ثانية يستبدل صفحاته ولا يمس سماح المعلمين */
  async import(user: AuthUser, file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('لم يتم اختيار ملف');
    const b = parseBook(file.buffer), m = b?.meta;
    if (!b || !m || !/^[\w-]{1,40}$/.test(m.code) || !Number.isInteger(m.grade) || m.grade < 1 || m.grade > 12 || !Number.isInteger(m.order) || ![m.subject, m.title, m.part].every((x) => typeof x === 'string' && x.length <= 120) || !m.title || b.pages.length > 400) throw new BadRequestException('هذا الملف ليس من كتب المنصة المجهزة');
    const [{ used }] = await this.prisma.$queryRaw<{ used: number }[]>`select pg_database_size(current_database())::float8 used`;
    if (used + file.size > dbLimit()) throw new BadRequestException(`لا تكفي مساحة قاعدة البيانات: المستعمل ${Math.round(used / MB)} ميغابايت، والحد ${Math.round(dbLimit() / MB)}`);
    const data = { grade: m.grade, subject: m.subject, title: m.title, part: m.part, order: m.order, pages: b.pages.length, size: file.size, width: b.pages[0].width, height: b.pages[0].height };
    const book = await this.prisma.$transaction(async (tx) => {
      const r = await tx.textbook.upsert({ where: { code: m.code }, update: data, create: { code: m.code, ...data } });
      await tx.textbookPage.deleteMany({ where: { textbookId: r.id } });
      for (let i = 0; i < b.pages.length; i += 20) await tx.textbookPage.createMany({ data: b.pages.slice(i, i + 20).map((p, k) => ({ textbookId: r.id, no: i + k + 1, width: p.width, height: p.height, data: new Uint8Array(p.data) })) });
      await this.audit.log({ userId: user.id, action: 'TEXTBOOK_SAVED', entity: 'Textbook', entityId: r.id, details: { title: r.title, part: r.part, grade: r.grade, pages: r.pages } }, tx);
      return r;
    }, { timeout: 120_000, maxWait: 20_000 });
    return book;
  }

  async remove(user: AuthUser, id: string) {
    const b = await this.open(user, id);
    await this.prisma.textbook.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'TEXTBOOK_DELETED', entity: 'Textbook', entityId: id, details: { title: b.title, part: b.part, grade: b.grade } });
    return { message: 'حُذف الكتاب من المنصة' };
  }
}

@ApiTags('كتب المنهاج')
@Controller('textbooks')
export class TextbooksController {
  constructor(private s: TextbooksService) {}
  @Get() @RequirePermissions('learning.view') list(@CurrentUser() u: AuthUser) { return this.s.list(u); }

  @Get(':id/pages/:no') @Throttle({ default: { limit: 600, ttl: 60_000 } }) @RequirePermissions('learning.view')
  async page(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('no', ParseIntPipe) no: number, @Res({ passthrough: true }) res: Response) {
    const data = await this.s.page(u, id, no);
    // صفحات الكتاب لا تتغير: يحملها متصفح القارئ مرة واحدة، والرابط يتغير إذا رُفع الكتاب من جديد
    res.set({ 'Content-Type': 'image/jpeg', 'Content-Disposition': 'inline', 'Cache-Control': 'private, max-age=2592000, immutable', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' });
    return new StreamableFile(data);
  }

  @Get(':id/download') @Throttle({ default: { limit: 10, ttl: 60_000 } }) @RequirePermissions('learning.view')
  async download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const f = await this.s.download(u, id);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    return new StreamableFile(f.data);
  }

  @Put(':id/permits') @RequirePermissions('learning.view') permit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: PermitDto) { return this.s.permit(u, id, d); }

  @Post('import') @HttpCode(200) @RequirePermissions('library.manage')
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 30 * MB } }))
  import(@CurrentUser() u: AuthUser, @UploadedFile() file?: Express.Multer.File) { return this.s.import(u, file); }

  @Delete(':id') @RequirePermissions('library.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@Module({ controllers: [TextbooksController], providers: [TextbooksService] })
export class TextbooksModule {}
