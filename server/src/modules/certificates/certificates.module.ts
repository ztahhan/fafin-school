import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Certificate, CertificateRule, CertificateTemplate, Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { attended, toDateOnly, today } from '../../common/utils';
import { DesignModule, DesignService } from '../rewards/design.module';
import { randomCode } from '../finance/marketing.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
class TemplateDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم القالب مطلوب' }) @MaxLength(100) name: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان الشهادة مطلوب' }) @MaxLength(100) title: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'نص الشهادة مطلوب' }) @MaxLength(600) body: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الدورة أو المستوى مطلوب' }) @MaxLength(120) course: string;
  @IsIn(['CLASSIC', 'PLAYFUL']) layout: string;
  @IsOptional() @IsIn(['COURSE', 'LEVEL', 'SKILL', 'SPECIAL', 'QURAN', 'ADMIN']) category?: string;
  @IsOptional() @IsIn(['AR', 'EN', 'BI']) language?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) titleEn?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(600) bodyEn?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(120) courseEn?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) signatoryEn?: string;
  /** تصميم من الاستوديو. بلا اختيار يبقى الشكل السابق */
  @IsOptional() @IsBoolean() usesDesign?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsUUID('all', { each: true }) designIds?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(100) signatory?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) signatoryTitle?: string;
  @IsEnum(CertificateRule) rule: CertificateRule;
  @ValidateIf((_, v) => v != null) @IsUUID() curriculumId?: string | null;
  @ValidateIf((_, v) => v != null) @IsUUID() levelId?: string | null;
  @ValidateIf((_, v) => v != null) @IsUUID() examId?: string | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(100) minPercent?: number | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(100) minAttendance?: number | null;
  @IsOptional() @IsBoolean() autoIssue?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class IssueDto {
  @IsUUID() templateId: string;
  @IsArray() @ArrayNotEmpty({ message: 'اختر طالباً واحداً على الأقل' }) @ArrayMaxSize(200) @IsUUID('all', { each: true }) studentIds: string[];
  @IsOptional() @IsDateString() issuedOn?: string;
}
class ReasonDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class ReissueDto extends ReasonDto {
  /** CORRECTION: في الشهادة السابقة خطأ */
  @IsOptional() @IsIn(['REISSUE', 'CORRECTION']) kind?: 'REISSUE' | 'CORRECTION';
}
class ListQuery {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
}

/** «أحمد محمد العلي» تصبح «أحمد ا.»: يكفي حامل الشهادة ليطابقها ولا يكشف اسم الطفل كاملاً */
export const maskName = (full: string) => {
  const p = full.trim().split(/\s+/);
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0];
};

@Injectable()
export class CertificatesService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private scope: ScopeService, private designs: DesignService) {}

  templates() {
    return this.prisma.certificateTemplate.findMany({ orderBy: { createdAt: 'desc' }, include: { _count: { select: { certificates: true } } } });
  }

  async save(user: AuthUser, id: string | null, d: TemplateDto) {
    if (d.rule === 'CURRICULUM' && !d.curriculumId) throw new BadRequestException('اختر المنهاج');
    if (d.rule === 'EXAM' && !d.examId) throw new BadRequestException('اختر الاختبار');
    if (d.rule === 'ATTENDANCE' && !d.minAttendance) throw new BadRequestException('اكتب أقل نسبة حضور');
    if (d.language && d.language !== 'AR' && !(d.titleEn && d.bodyEn && d.courseEn)) throw new BadRequestException('أكمل العنوان والنص واسم الدورة بالإنجليزية');
    if (d.language && d.language !== 'AR' && !d.usesDesign) throw new BadRequestException('الشهادة الإنجليزية أو ثنائية اللغة تحتاج إلى تصميم من الاستوديو');
    if (d.designIds?.length) await this.designs.assertUsable(d.designIds, 'CERTIFICATE');
    if (d.autoIssue && d.rule === 'MANUAL') throw new BadRequestException('الإصدار التلقائي يحتاج إلى شرط');
    if (d.curriculumId && !(await this.prisma.curriculum.count({ where: { id: d.curriculumId } }))) throw new NotFoundException('المنهاج غير موجود');
    if (d.examId && !(await this.prisma.exam.count({ where: { id: d.examId } }))) throw new NotFoundException('الاختبار غير موجود');
    const data = { ...d, curriculumId: d.rule === 'CURRICULUM' ? d.curriculumId : null, examId: d.rule === 'EXAM' ? d.examId : null, levelId: d.levelId || null, minPercent: d.minPercent ?? null, minAttendance: d.minAttendance ?? null };
    const t = id ? await this.prisma.certificateTemplate.update({ where: { id }, data }) : await this.prisma.certificateTemplate.create({ data });
    await this.audit.log({ userId: user.id, action: 'CERTIFICATE_TEMPLATE_SAVED', entity: 'CertificateTemplate', entityId: t.id, details: { name: t.name } });
    return t;
  }
  async remove(user: AuthUser, id: string) {
    if (await this.prisma.certificate.count({ where: { templateId: id } })) throw new BadRequestException('صدرت شهادات من هذا القالب. أوقفه بدل حذفه');
    await this.prisma.certificateTemplate.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'CERTIFICATE_TEMPLATE_DELETED', entity: 'CertificateTemplate', entityId: id });
    return { message: 'تم حذف القالب' };
  }

  // ------------------------------------------------------------ الشروط
  /** حالة كل طالب في السنة الحالية مع شرط القالب، وسبب عدم الاستحقاق */
  async check(templateId: string) {
    const t = await this.prisma.certificateTemplate.findUnique({ where: { id: templateId } });
    if (!t) throw new NotFoundException('القالب غير موجود');
    const year = await this.scope.currentYear();
    const exam = t.examId ? await this.prisma.exam.findUnique({ where: { id: t.examId }, include: { sectionSubject: true } }) : null;
    const students = await this.prisma.student.findMany({
      where: { status: 'ACTIVE', enrollments: { some: { yearId: year.id, ...(exam ? { sectionId: exam.sectionSubject.sectionId } : {}), ...(t.levelId ? { section: { gradeLevel: { learningLevel: { id: t.levelId } } } } : {}) } } },
      select: { id: true, fullName: true, certificates: { where: { templateId, status: 'ISSUED' }, select: { id: true } } }, orderBy: { fullName: 'asc' },
    });
    const ids = students.map((s) => s.id);
    const percent = new Map<string, number>(), missing = new Map<string, string>();
    if (t.rule === 'CURRICULUM') {
      const lessons = await this.prisma.lesson.findMany({ where: { status: 'APPROVED', isVisible: true, unit: { curriculumId: t.curriculumId!, isVisible: true, ...(t.levelId ? { levelId: t.levelId } : {}) } }, select: { id: true } });
      const rows = await this.prisma.lessonProgress.findMany({ where: { studentId: { in: ids }, lessonId: { in: lessons.map((l) => l.id) } } });
      for (const id of ids) {
        const mine = rows.filter((r) => r.studentId === id), done = mine.filter((r) => r.masteredAt).length;
        percent.set(id, lessons.length ? Math.round(mine.reduce((a, r) => a + r.bestPercent, 0) / lessons.length) : 0);
        if (!lessons.length || done < lessons.length) missing.set(id, `أتقن ${done} من ${lessons.length} درساً`);
      }
    } else if (t.rule === 'EXAM') {
      const rows = await this.prisma.examAttempt.findMany({ where: { examId: t.examId!, status: 'GRADED', studentId: { in: ids } } });
      for (const id of ids) {
        const mine = rows.filter((r) => r.studentId === id);
        percent.set(id, Math.max(0, ...mine.map((r) => r.percent ?? 0)));
        if (!mine.some((r) => r.passed)) missing.set(id, mine.length ? 'لم ينجح في الاختبار' : 'لم يقدّم الاختبار');
      }
    }
    if (t.minPercent && t.rule !== 'MANUAL' && t.rule !== 'ATTENDANCE') for (const id of ids) if (!missing.has(id) && percent.get(id)! < t.minPercent) missing.set(id, `النتيجة ${percent.get(id)}% والمطلوب ${t.minPercent}%`);
    const attendance = new Map<string, number | null>();
    if (t.minAttendance) {
      const rows = await this.prisma.attendanceRecord.groupBy({ by: ['studentId', 'status'], where: { studentId: { in: ids }, session: { section: { yearId: year.id } } }, _count: true });
      for (const id of ids) {
        const mine = rows.filter((r) => r.studentId === id), all = mine.filter((r) => r.status !== 'REVIEW').reduce((a, r) => a + r._count, 0), here = mine.filter((r) => attended(r.status)).reduce((a, r) => a + r._count, 0);
        const v = all ? (here / all) * 100 : null;
        attendance.set(id, v === null ? null : Math.round(v));
        if (!missing.has(id) && (v === null || v < t.minAttendance)) missing.set(id, v === null ? 'لا حضور مسجل' : `الحضور ${Math.round(v)}% والمطلوب ${t.minAttendance}%`);
      }
    }
    return { template: t, students: students.map((s) => ({ id: s.id, fullName: s.fullName, issued: s.certificates.length > 0, eligible: !missing.has(s.id), missing: missing.get(s.id) ?? null, percent: percent.get(s.id) ?? null, attendance: attendance.get(s.id) ?? null })) };
  }

  // ------------------------------------------------------------ الإصدار
  private fill(t: { body: string; course: string }, name: string, date: Date) {
    return t.body.replaceAll('{student}', name).replaceAll('{course}', t.course).replaceAll('{date}', date.toISOString().slice(0, 10));
  }

  private async create(t: CertificateTemplate, student: { id: string; fullName: string }, issuedOn: Date, issuedById: string | null, old?: { id: string; kind: string; reason: string }) {
    const stage = await this.designs.stageOf(student.id), design = t.usesDesign ? await this.designs.pick('CERTIFICATE', t.designIds, stage) : null;
    // قالب بلا تصميم منشور يأخذ التصميم الأساسي لعمر الطالب، ويُحفظ مع الشهادة فلا تتغير بعد إصدارها
    const extra = t.usesDesign ? { language: t.language, category: t.category, titleEn: t.titleEn, courseEn: t.courseEn, signatoryEn: t.signatoryEn, bodyEn: t.bodyEn && this.fill({ body: t.bodyEn, course: t.courseEn ?? t.course }, student.fullName, issuedOn) } : Prisma.DbNull;
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Student" WHERE "id" = ${student.id} FOR UPDATE`;
      if (await tx.certificate.count({ where: { templateId: t.id, studentId: student.id, status: 'ISSUED' } })) return null;
      return tx.certificate.create({
        data: {
          serial: `HARF-${issuedOn.getUTCFullYear()}-${randomCode(8)}`, templateId: t.id, studentId: student.id, yearId: year?.id, studentName: student.fullName, title: t.title, body: this.fill(t, student.fullName, issuedOn), course: t.course,
          layout: t.layout, signatory: t.signatory, signatoryTitle: t.signatoryTitle, issuedOn, issuedById, replacesId: old?.id, replaceKind: old?.kind, replaceReason: old?.reason, stage: t.usesDesign ? stage : null, design: design ?? Prisma.DbNull, extra,
        },
      });
    });
  }

  private async tell(list: Certificate[]) {
    for (const c of list) await this.notify.notify(await this.notify.guardianUserIds([c.studentId]), { type: 'CERTIFICATE', title: 'صدرت شهادة جديدة', body: c.course, link: '/parent/certificates' });
  }

  async issue(user: AuthUser, d: IssueDto) {
    const { template, students } = await this.check(d.templateId);
    if (!template.isActive) throw new BadRequestException('القالب متوقف');
    const issuedOn = d.issuedOn ? toDateOnly(d.issuedOn) : today();
    if (issuedOn > today()) throw new BadRequestException('تاريخ الإصدار في المستقبل');
    const picked = d.studentIds.map((id) => students.find((s) => s.id === id));
    const bad = picked.find((s) => !s || !s.eligible);
    if (bad || picked.includes(undefined)) throw new BadRequestException(bad ? `${bad.fullName}: ${bad.missing}` : 'أحد الطلاب لا يشمله هذا القالب');
    const out: Certificate[] = [];
    for (const s of picked) {
      const c = await this.create(template, s!, issuedOn, user.id);
      if (c) out.push(c);
    }
    if (!out.length) throw new ConflictException('صدرت هذه الشهادة لمن اخترتهم من قبل');
    await this.audit.log({ userId: user.id, action: 'CERTIFICATES_ISSUED', entity: 'CertificateTemplate', entityId: template.id, details: { count: out.length, serials: out.map((c) => c.serial) } });
    await this.tell(out);
    return out;
  }

  /** الإصدار التلقائي: يعمل مع المهام الدورية */
  async autoIssue() {
    let n = 0;
    for (const t of await this.prisma.certificateTemplate.findMany({ where: { autoIssue: true, isActive: true, rule: { not: 'MANUAL' } } })) {
      const { students } = await this.check(t.id);
      // شهادة أُلغيت لا تعود وحدها: إعادة إصدارها قرار الإدارة
      const revoked = new Set((await this.prisma.certificate.findMany({ where: { templateId: t.id, status: 'REVOKED' }, select: { studentId: true } })).map((c) => c.studentId));
      for (const s of students.filter((x) => x.eligible && !x.issued && !revoked.has(x.id))) {
        const c = await this.create(t, s, today(), null);
        if (!c) continue;
        n++;
        await this.audit.log({ action: 'CERTIFICATE_AUTO_ISSUED', entity: 'Certificate', entityId: c.id, details: { serial: c.serial } });
        await this.tell([c]);
      }
    }
    return n;
  }

  async revoke(user: AuthUser, id: string, reason: string) {
    const r = await this.prisma.certificate.updateMany({ where: { id, status: 'ISSUED' }, data: { status: 'REVOKED', revokedAt: new Date(), revokeReason: reason } });
    if (!r.count) throw new BadRequestException('الشهادة ملغاة أو غير موجودة');
    await this.audit.log({ userId: user.id, action: 'CERTIFICATE_REVOKED', entity: 'Certificate', entityId: id, details: { reason } });
    return { message: 'تم إلغاء الشهادة' };
  }

  /** يلغي القديمة ويصدر بديلة بالاسم الحالي ونص القالب الحالي ورقم جديد */
  async reissue(user: AuthUser, id: string, reason: string, kind = 'REISSUE') {
    const old = await this.prisma.certificate.findUnique({ where: { id }, include: { template: true, student: { select: { id: true, fullName: true } } } });
    if (!old) throw new NotFoundException('الشهادة غير موجودة');
    if (await this.prisma.certificate.count({ where: { replacesId: id } })) throw new ConflictException('صدرت شهادة بديلة لهذه من قبل');
    if (old.status === 'ISSUED') await this.revoke(user, id, reason);
    const c = await this.create(old.template, old.student, today(), user.id, { id, kind, reason });
    if (!c) throw new ConflictException('للطالب شهادة سارية من هذا القالب');
    await this.audit.log({ userId: user.id, action: 'CERTIFICATE_REISSUED', entity: 'Certificate', entityId: c.id, details: { replaces: old.serial, serial: c.serial, reason, kind } });
    await this.tell([c]);
    return c;
  }

  async list(user: AuthUser, q: ListQuery) {
    const where: Prisma.CertificateWhereInput = { studentId: q.studentId, ...(q.search ? { OR: [{ serial: { contains: q.search, mode: 'insensitive' } }, { studentName: { contains: q.search, mode: 'insensitive' } }] } : {}) };
    if (user.role !== 'ADMIN') {
      if (!q.studentId) throw new BadRequestException('يرجى اختيار الابن');
      await this.scope.assertStudentAccess(user, q.studentId);
      if (user.role === 'PARENT') where.status = 'ISSUED';
    } else if (!user.permissions.includes('certificates.manage')) throw new ForbiddenException();
    return this.prisma.certificate.findMany({ where, orderBy: { createdAt: 'desc' }, take: 300 });
  }

  /** صفحة عامة: لا رقم طالب ولا اسم كامل ولا سبب الإلغاء */
  async verify(serial: string) {
    const c = await this.prisma.certificate.findUnique({ where: { serial: serial.trim().toUpperCase().slice(0, 40) } });
    if (!c) return { found: false };
    const next = await this.prisma.certificate.findFirst({ where: { replacesId: c.id }, select: { replaceKind: true } });
    // CORRECTED و REISSUED: صدرت بديلة، فهذه النسخة لم تعد سارية
    const state = c.status === 'ISSUED' ? 'VALID' : !next ? 'REVOKED' : next.replaceKind === 'CORRECTION' ? 'CORRECTED' : 'REISSUED';
    return { found: true, serial: c.serial, valid: c.status === 'ISSUED', state, holder: maskName(c.studentName), title: c.title, course: c.course, issuedOn: c.issuedOn, revokedAt: c.revokedAt };
  }
}

@ApiTags('الشهادات')
@Controller()
export class CertificatesController {
  constructor(private s: CertificatesService) {}
  @Public() @Throttle({ default: { limit: 30, ttl: 60_000 } }) @Get('public/certificates/:serial') verify(@Param('serial') serial: string) { return this.s.verify(serial); }
  @Get('certificates') @RequirePermissions('learning.view') list(@CurrentUser() u: AuthUser, @Query() q: ListQuery) { return this.s.list(u, q); }
  @Post('certificates') @RequirePermissions('certificates.manage') issue(@CurrentUser() u: AuthUser, @Body() d: IssueDto) { return this.s.issue(u, d); }
  @Get('certificates/templates') @RequirePermissions('certificates.manage') templates() { return this.s.templates(); }
  @Post('certificates/templates') @RequirePermissions('certificates.manage') add(@CurrentUser() u: AuthUser, @Body() d: TemplateDto) { return this.s.save(u, null, d); }
  @Put('certificates/templates/:id') @RequirePermissions('certificates.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: TemplateDto) { return this.s.save(u, id, d); }
  @Delete('certificates/templates/:id') @RequirePermissions('certificates.manage') del(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Get('certificates/templates/:id/students') @RequirePermissions('certificates.manage') check(@Param('id', ParseUUIDPipe) id: string) { return this.s.check(id); }
  @Post('certificates/:id/revoke') @HttpCode(200) @RequirePermissions('certificates.manage') revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.revoke(u, id, d.reason); }
  @Post('certificates/:id/reissue') @HttpCode(200) @RequirePermissions('certificates.manage') reissue(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReissueDto) { return this.s.reissue(u, id, d.reason, d.kind); }
}

@Module({ imports: [DesignModule], controllers: [CertificatesController], providers: [CertificatesService], exports: [CertificatesService] })
export class CertificatesModule {}
