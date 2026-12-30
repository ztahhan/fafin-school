import { BadRequestException, Body, Controller, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { FilesModule, FilesService, MEDIA_LIMIT } from '../files/files.module';
import { ageOn } from '../learning/learning.module';

export const STAGES = ['FOUNDATION', 'DEVELOPMENT', 'MASTERY'] as const;
export type Stage = (typeof STAGES)[number];
type Kind = 'REWARD' | 'CERTIFICATE';
type Raw = Record<string, unknown>;

// ------------------------------------------------------------ تنظيف التصميم
const HEX = /^#[0-9a-f]{6}$/i, UUID = /^[0-9a-f-]{36}$/i, NAME = /^[a-zA-Z0-9_-]{1,40}$/;
const obj = (v: unknown): Raw => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : {});
const num = (v: unknown, min: number, max: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v * 100) / 100)) : d);
const color = (v: unknown, d: string) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : d);
const pick = (v: unknown, list: string[], d: string) => (list.includes(v as string) ? (v as string) : d);
const name = (v: unknown, d: string) => (typeof v === 'string' && NAME.test(v) ? v : d);
const asset = (v: unknown) => (typeof v === 'string' && UUID.test(v) ? v : undefined);

/** يبقي المفاتيح المعروفة بقيم آمنة وحدها، فلا يصل رمز أو رابط خارجي إلى صفحة طفل */
export function cleanDesign(kind: Kind, raw: unknown): Prisma.InputJsonObject {
  const d = obj(raw), c = obj(d.colors);
  if (kind === 'REWARD')
    return {
      v: 1, art: name(d.art, 'star'), shape: name(d.shape, 'circle'), pattern: name(d.pattern, 'none'), ribbon: d.ribbon === true, sparkle: d.sparkle === true,
      colors: { primary: color(c.primary, '#f6a821'), secondary: color(c.secondary, '#fff3d6'), accent: color(c.accent, '#1f6f78') }, assetId: asset(d.assetId) ?? null,
    };
  const p = obj(d.page), b = obj(d.border), list = Array.isArray(d.elements) ? d.elements : [];
  if (list.length > 60) throw new BadRequestException('عناصر التصميم أكثر من 60');
  const w = num(p.w, 80, 600, 297), h = num(p.h, 80, 600, 210);
  return {
    v: 1, page: { size: pick(p.size, ['A4L', 'A4P', 'CUSTOM'], 'A4L'), w, h, color: color(p.color, '#ffffff'), color2: color(p.color2, '#ffffff'), pattern: name(p.pattern, 'none'), patternColor: color(p.patternColor, '#e8f1f2'), assetId: asset(p.assetId) ?? null },
    border: { style: pick(b.style, ['none', 'line', 'double', 'dashed', 'corners', 'ornate', 'playful', 'party', 'space', 'elite'], 'line'), color: color(b.color, '#1f6f78'), width: num(b.width, 0.2, 10, 1.5) },
    elements: list.map((x, i) => {
      const e = obj(x);
      return {
        id: name(e.id, `e${i}`), type: pick(e.type, ['text', 'logo', 'qr', 'art', 'image', 'line', 'shape'], 'text'), x: num(e.x, -50, w + 50, 0), y: num(e.y, -50, h + 50, 0), w: num(e.w, 1, 700, 50), h: num(e.h, 0.2, 700, 10),
        text: typeof e.text === 'string' ? e.text.slice(0, 600) : '', dir: pick(e.dir, ['auto', 'rtl', 'ltr'], 'auto'), font: pick(e.font, ['sans', 'display', 'serif'], 'sans'), size: num(e.size, 4, 120, 14), color: color(e.color, '#1e293b'),
        align: pick(e.align, ['start', 'center', 'end'], 'center'), bold: e.bold === true, art: name(e.art, 'star'), shape: pick(e.shape, ['rect', 'round', 'circle'], 'rect'), opacity: num(e.opacity, 0.05, 1, 1), assetId: asset(e.assetId) ?? null,
      };
    }),
  };
}
const assetsIn = (d: Prisma.InputJsonObject) => [...new Set((JSON.stringify(d).match(/"assetId":"([0-9a-f-]{36})"/gi) ?? []).map((x) => x.slice(11, -1)))];

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
class DesignDto {
  @IsIn(['REWARD', 'CERTIFICATE']) kind: Kind;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم التصميم مطلوب' }) @MaxLength(100) name: string;
  @ValidateIf((_, v) => v != null) @IsIn(STAGES) stage?: string | null;
  @ValidateIf((_, v) => v != null) @IsUUID() subjectId?: string | null;
  @IsObject() design: object;
}
class DesignQuery {
  @IsOptional() @IsIn(['REWARD', 'CERTIFICATE']) kind?: Kind;
  @IsOptional() @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED']) status?: string;
}
class StatusDto {
  @IsIn(['PUBLISHED', 'ARCHIVED', 'DRAFT']) status: 'PUBLISHED' | 'ARCHIVED' | 'DRAFT';
}

/** تصاميم المكافآت والشهادات: مسودة ثم نشر ثم أرشفة. ما مُنح أو صدر يحمل نسخته ولا يتغير */
@Injectable()
export class DesignService {
  constructor(private prisma: PrismaService, private audit: AuditService, private files: FilesService) {}

  list(q: { kind?: string; status?: string }) {
    return this.prisma.designTemplate.findMany({ where: { kind: q.kind, status: q.status }, orderBy: { updatedAt: 'desc' }, take: 300, include: { subject: { select: { name: true } } } });
  }
  private async get(id: string) {
    const d = await this.prisma.designTemplate.findUnique({ where: { id } });
    if (!d) throw new NotFoundException('التصميم غير موجود');
    return d;
  }
  async save(user: AuthUser, id: string | null, d: DesignDto) {
    const design = cleanDesign(d.kind, d.design), ids = assetsIn(design);
    if (ids.length && (await this.prisma.designAsset.count({ where: { attachmentId: { in: ids } } })) !== ids.length) throw new BadRequestException('إحدى الصور غير موجودة في مكتبة الرسوم');
    const data = { name: d.name, stage: d.stage ?? null, subjectId: d.subjectId ?? null, design };
    if (id && (await this.get(id)).kind !== d.kind) throw new BadRequestException('لا يتغير نوع التصميم بعد إنشائه');
    const r = id ? await this.prisma.designTemplate.update({ where: { id }, data }) : await this.prisma.designTemplate.create({ data: { ...data, kind: d.kind, createdById: user.id } });
    await this.audit.log({ userId: user.id, action: 'DESIGN_SAVED', entity: 'DesignTemplate', entityId: r.id, details: { name: r.name, kind: r.kind } });
    return r;
  }
  async copy(user: AuthUser, id: string) {
    const d = await this.get(id);
    return this.prisma.designTemplate.create({ data: { kind: d.kind, name: `${d.name} (نسخة)`.slice(0, 100), stage: d.stage, subjectId: d.subjectId, design: d.design as Prisma.InputJsonValue, createdById: user.id } });
  }
  async status(user: AuthUser, id: string, status: string) {
    await this.get(id);
    const r = await this.prisma.designTemplate.update({ where: { id }, data: { status } });
    await this.audit.log({ userId: user.id, action: 'DESIGN_STATUS', entity: 'DesignTemplate', entityId: id, details: { status } });
    return r;
  }

  // ------------------------------------------------------------ الرسوم
  assets() {
    return this.prisma.designAsset.findMany({ orderBy: { createdAt: 'desc' }, take: 300, select: { id: true, name: true, attachmentId: true } });
  }
  async upload(user: AuthUser, file?: Express.Multer.File) {
    const a = await this.files.saveMedia(user, file, ['image']);
    const r = await this.prisma.designAsset.create({ data: { name: a.originalName.slice(0, 100), attachmentId: a.id }, select: { id: true, name: true, attachmentId: true } });
    await this.audit.log({ userId: user.id, action: 'DESIGN_ASSET_ADDED', entity: 'DesignAsset', entityId: r.id, details: { name: r.name } });
    return r;
  }

  // ------------------------------------------------------------ الاستعمال
  /** تصميم المكافآت المناسب لعمر الطالب: اختيار الإدارة، ثم تاريخ الميلاد، ثم مرحلة مستواه */
  async stageOf(studentId: string): Promise<Stage> {
    const s = await this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { rewardStage: true, birthDate: true, enrollments: { orderBy: { year: { startDate: 'desc' } }, take: 1, select: { section: { select: { gradeLevel: { select: { stage: true } } } } } } } });
    const ok = (x?: string | null) => STAGES.find((v) => v === x);
    const age = ageOn(s.birthDate);
    return ok(s.rewardStage) ?? (age !== null ? (age <= 5 ? 'FOUNDATION' : age <= 9 ? 'DEVELOPMENT' : 'MASTERY') : (ok(s.enrollments[0]?.section.gradeLevel.stage) ?? 'DEVELOPMENT'));
  }
  async assertUsable(ids: string[], kind: Kind) {
    if ((await this.prisma.designTemplate.count({ where: { id: { in: ids }, kind, status: 'PUBLISHED' } })) !== new Set(ids).size) throw new BadRequestException('انشر التصميم قبل استعماله');
  }
  /** المنشور لمرحلة الطالب أولاً، ثم المنشور لكل الأعمار */
  async pick(kind: Kind, ids: string[], stage: string): Promise<Prisma.InputJsonValue | null> {
    if (!ids.length) return null;
    const rows = await this.prisma.designTemplate.findMany({ where: { id: { in: ids }, kind, status: 'PUBLISHED' } });
    return ((rows.find((r) => r.stage === stage) ?? rows.find((r) => !r.stage))?.design as Prisma.InputJsonValue) ?? null;
  }
}

@ApiTags('استوديو التصميم')
@Controller('designs')
@RequirePermissions('rewards.manage')
export class DesignController {
  constructor(private s: DesignService) {}
  @Get() list(@Query() q: DesignQuery) { return this.s.list(q); }
  @Post() add(@CurrentUser() u: AuthUser, @Body() d: DesignDto) { return this.s.save(u, null, d); }
  @Get('assets') assets() { return this.s.assets(); }
  @Post('assets') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT)) upload(@CurrentUser() u: AuthUser, @UploadedFile() f: Express.Multer.File) { return this.s.upload(u, f); }
  @Put(':id') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: DesignDto) { return this.s.save(u, id, d); }
  @Post(':id/copy') copy(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.copy(u, id); }
  @Post(':id/status') @HttpCode(200) status(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: StatusDto) { return this.s.status(u, id, d.status); }
}

@Module({ imports: [FilesModule], controllers: [DesignController], providers: [DesignService], exports: [DesignService] })
export class DesignModule {}
