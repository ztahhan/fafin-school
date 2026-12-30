import { ConflictException, BadRequestException, Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InquiryStatus } from '@prisma/client';
import type { Request } from 'express';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsIn, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { linkApplication } from '../../core/applications';
import { NotifyService } from '../../core/notify.service';
import { MailService, mailText } from '../../core/mail.service';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone } from '../../common/phone';
import { MarketingService } from '../finance/marketing.service';
import { PricingService } from '../finance/pricing.service';
import { customMail, RequestInfo, RequestKind, stageMail } from './request-messages';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class CreateInquiryDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم ولي الأمر' }) @MaxLength(100) guardianName: string;
  @IsPhone() phone: string;
  @IsOptional() @Trim() @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email?: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم الطالب' }) @MaxLength(100) studentName: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() programId?: string;
  @IsOptional() @IsInt() @Min(3) @Max(18) childAge?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsIn(['MORNING', 'EVENING']) shift?: string;
  @IsOptional() @IsBoolean() wantsTrial?: boolean;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) message?: string;
  /** من رابط الإحالة أو الحملة */
  @IsOptional() @IsString() @MaxLength(20) ref?: string;
  @IsOptional() @IsString() @MaxLength(40) campaign?: string;
  /** حقل مخفي لا يراه الزائر؛ تعبئته تعني برنامجاً آلياً */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
class CreateApplicationDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسمك' }) @MaxLength(100) fullName: string;
  @IsPhone() phone: string;
  @IsOptional() @Trim() @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email?: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اختصاصك' }) @MaxLength(120) specialty: string;
  @IsOptional() @Type(() => Number) @IsInt({ message: 'سنوات الخبرة رقم صحيح' }) @Min(0) @Max(60) experienceYears?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1500) message?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
class UpdateInquiryDto {
  @IsOptional() @IsEnum(InquiryStatus) status?: InquiryStatus;
  @IsOptional() @IsString() @MaxLength(2000) adminNote?: string;
  /** إرسال إيميل المرحلة الجديدة إلى صاحب الطلب */
  @IsOptional() @IsBoolean() notify?: boolean;
}
class StageQuery {
  @IsEnum(InquiryStatus) stage: InquiryStatus;
}
class RequestMessageDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب الرسالة' }) @MaxLength(2000) text: string;
}
class LinkAccountDto {
  @IsUUID() teacherId: string;
}
class InquiryQuery {
  @IsOptional() @IsEnum(InquiryStatus) status?: InquiryStatus;
}
class ProgramDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الدورة مطلوب' }) @MaxLength(120) title: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'وصف الدورة مطلوب' }) @MaxLength(600) summary: string;
  @IsOptional() @Trim() @IsString() @MaxLength(80) audience?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(120) schedule?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsBoolean() isNews?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
class UpdateProgramDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty({ message: 'اسم الدورة مطلوب' }) @MaxLength(120) title?: string;
  @IsOptional() @Trim() @IsString() @IsNotEmpty({ message: 'وصف الدورة مطلوب' }) @MaxLength(600) summary?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(80) audience?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(120) schedule?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsBoolean() isNews?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

type RequestRow = { id: string; phone: string; email: string | null; lang: string; status: InquiryStatus };
const info = (kind: RequestKind, r: { lang: string } & ({ guardianName: string; studentName: string } | { fullName: string })): RequestInfo =>
  'fullName' in r ? { kind, name: r.fullName, subject: '', lang: r.lang === 'en' ? 'en' : 'ar' } : { kind, name: r.guardianName, subject: r.studentName, lang: r.lang === 'en' ? 'en' : 'ar' };
const LAST_EMAILS = { select: { id: true, stage: true, subject: true, error: true, createdAt: true }, orderBy: { createdAt: 'desc' as const }, take: 10 };
/** النموذج عام وأي زائر يكتب فيه أي بريد، فنحدّ رسائل الاستلام في 24 ساعة: لكل بريد، وللمنصة كلها */
const RECEIPTS_PER_EMAIL = 3, RECEIPTS_PER_DAY = 50;

const PROGRAM_ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

/** الموقع التعريفي: بيانات عامة للزوار، وطلبات التسجيل والدورات التي تديرها الإدارة */
@Injectable()
export class SiteService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private mail: MailService, private marketing: MarketingService, private pricing: PricingService) {}

  private async deliver(kind: RequestKind, r: RequestRow, stage: InquiryStatus | null, m: ReturnType<typeof stageMail>) {
    if (!r.email) return 'NONE' as const;
    const ref = kind === 'inquiry' ? { inquiryId: r.id } : { applicationId: r.id };
    const row = await this.prisma.requestEmail.create({ data: { ...ref, stage, to: r.email, subject: m.subject, error: 'لم يكتمل الإرسال' } });
    const error = await this.mail.send(r.email, m.subject, m.mail, row.id);
    await this.prisma.requestEmail.update({ where: { id: row.id }, data: { error } });
    return error ? ('FAILED' as const) : ('SENT' as const);
  }

  /** رسالة الاستلام لا تؤخر رد النموذج، وفشلها لا يضيع الطلب */
  private async receipt(kind: RequestKind, r: RequestRow, q: RequestInfo) {
    if (!r.email || !this.mail.enabled) return;
    const recent = { stage: 'NEW' as const, createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } };
    const [same, all] = await Promise.all([this.prisma.requestEmail.count({ where: { ...recent, to: r.email } }), this.prisma.requestEmail.count({ where: recent })]);
    if (same < RECEIPTS_PER_EMAIL && all < RECEIPTS_PER_DAY) await this.deliver(kind, r, 'NEW', stageMail(q, 'NEW'));
  }

  private async request(kind: RequestKind, id: string) {
    const r = kind === 'inquiry' ? await this.prisma.inquiry.findUnique({ where: { id } }) : await this.prisma.teacherApplication.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('الطلب غير موجود');
    return r;
  }

  /** نص المرحلة قبل إرساله: للمعاينة ولرسالة واتساب */
  async stageMessage(kind: RequestKind, id: string, stage: InquiryStatus) {
    const r = await this.request(kind, id);
    return { email: r.email, phone: r.phone, mailEnabled: this.mail.enabled, text: mailText(stageMail(info(kind, r), stage).mail) };
  }

  async sendMessage(user: AuthUser, kind: RequestKind, id: string, text: string) {
    const r = await this.request(kind, id);
    if (!r.email) throw new BadRequestException('لم يكتب صاحب الطلب بريداً إلكترونياً');
    const email = await this.deliver(kind, r, null, customMail(info(kind, r), text));
    await this.audit.log({ userId: user.id, action: 'REQUEST_EMAILED', entity: kind === 'inquiry' ? 'Inquiry' : 'TeacherApplication', entityId: id, details: { result: email } });
    return { email };
  }

  /** بيانات عامة فقط: لا أسماء طلاب أو معلمين ولا أعداد. الصفوف المفتوحة للتسجيل والأسعار والعروض السارية */
  async publicSite() {
    const [s, grades, programs, news, pricing] = await Promise.all([
      this.prisma.schoolSettings.findUnique({ where: { id: 1 }, select: { schoolName: true, address: true, phone: true, email: true, whatsapp: true, supportEmail: true, facebookUrl: true, instagramUrl: true, youtubeUrl: true, tiktokUrl: true, slogan: true } }),
      this.prisma.gradeLevel.findMany({
        where: { learningLevel: { isActive: true, isOpen: true } },
        orderBy: { number: 'asc' },
        select: {
          id: true, number: true, name: true, learningLevel: { select: { age: true, stage: { select: { name: true, minAge: true, maxAge: true } } } },
          subjects: { where: { subject: { isActive: true } }, orderBy: { weeklyPeriods: 'desc' }, select: { weeklyPeriods: true, minutes: true, subject: { select: { id: true, name: true } } } },
          sections: { where: { isActive: true, name: { not: '' }, year: { isCurrent: true } }, orderBy: [{ startTime: 'asc' }, { name: 'asc' }], select: { name: true, shift: true, startTime: true, capacity: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } },
        },
      }),
      this.prisma.program.findMany({ where: { isPublished: true, isNews: false }, orderBy: PROGRAM_ORDER, select: { id: true, title: true, summary: true, audience: true, schedule: true } }),
      this.prisma.program.findMany({ where: { isPublished: true, isNews: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }], take: 6, select: { id: true, title: true, summary: true, audience: true, schedule: true } }),
      this.pricing.site(),
    ]);
    return {
      school: s ?? { schoolName: 'منصة حرف التعليمية', address: null, phone: null, email: null, whatsapp: null, supportEmail: null, facebookUrl: null, instagramUrl: null, youtubeUrl: null, tiktokUrl: null, slogan: null },
      grades: grades.map(({ learningLevel: l, ...g }) => ({
        ...g, age: l!.age, stage: l!.stage, subjects: g.subjects.map((x) => ({ id: x.subject.id, name: x.subject.name, weeklyPeriods: x.weeklyPeriods, minutes: x.minutes })),
        sections: g.sections.map((x) => ({ name: x.name, shift: x.shift, startTime: x.startTime, full: x._count.enrollments >= x.capacity })),
      })),
      pricing,
      programs,
      news,
    };
  }

  async createInquiry(dto: CreateInquiryDto, lang: string) {
    const done = { message: 'وصلنا طلبك، وسنتصل بك على الرقم الذي كتبته' };
    const { website, ref, campaign, ...rest } = dto;
    if (website) return done;
    const data = { ...rest, email: rest.email?.toLowerCase(), lang, ...(await this.marketing.source(ref, campaign)) };
    // إرسال الطلب نفسه مرتين (ضغط مزدوج أو إعادة تحميل) لا ينشئ طلباً ثانياً
    const same = await this.prisma.inquiry.findFirst({
      where: { phone: data.phone, studentName: data.studentName, programId: data.programId ?? null, status: 'NEW', createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    });
    if (same) return done;
    if (data.gradeLevelId && !(await this.prisma.gradeLevel.count({ where: { id: data.gradeLevelId } }))) throw new NotFoundException('الصف المختار غير موجود');
    if (data.programId && !(await this.prisma.program.count({ where: { id: data.programId, isPublished: true, isNews: false } }))) throw new NotFoundException('الدورة المختارة لم تعد متاحة');
    const r = await this.prisma.inquiry.create({ data });
    await this.notify.notify(await this.notify.adminUserIds('students.manage'), {
      type: 'INQUIRY',
      title: 'طلب تسجيل جديد من الموقع',
      body: `${data.studentName} — ولي الأمر: ${data.guardianName}`,
      link: '/admin/inquiries',
    });
    void this.receipt('inquiry', r, info('inquiry', r)).catch(() => undefined);
    return done;
  }

  async inquiries(q: InquiryQuery) {
    const [items, groups] = await Promise.all([
      this.prisma.inquiry.findMany({
        where: q.status ? { status: q.status } : {},
        include: { gradeLevel: { select: { name: true } }, program: { select: { title: true } }, campaign: { select: { name: true } }, emails: LAST_EMAILS },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      this.prisma.inquiry.groupBy({ by: ['status'], _count: true }),
    ]);
    return { items, counts: Object.fromEntries(groups.map((g) => [g.status, g._count])) };
  }

  async updateInquiry(user: AuthUser, id: string, dto: UpdateInquiryDto) {
    const before = await this.prisma.inquiry.findUnique({ where: { id } });
    if (!before) throw new NotFoundException('الطلب غير موجود');
    const { notify, ...data } = dto;
    const r = await this.prisma.inquiry.update({ where: { id }, data });
    await this.audit.log({ userId: user.id, action: 'INQUIRY_UPDATED', entity: 'Inquiry', entityId: id, details: { from: before.status, to: r.status } });
    const email = notify && r.status !== before.status ? await this.deliver('inquiry', r, r.status, stageMail(info('inquiry', r), r.status)) : 'NONE';
    return { ...r, emailResult: email };
  }

  async removeInquiry(user: AuthUser, id: string) {
    await this.prisma.inquiry.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'INQUIRY_DELETED', entity: 'Inquiry', entityId: id });
    return { message: 'تم حذف الطلب' };
  }

  async createApplication(dto: CreateApplicationDto, lang: string) {
    const done = { message: 'وصلنا طلبك، وسنتصل بك على الرقم الذي كتبته' };
    const { website, ...rest } = dto;
    if (website) return done;
    const data = { ...rest, email: rest.email?.toLowerCase(), lang };
    const same = await this.prisma.teacherApplication.findFirst({
      where: { phone: data.phone, fullName: data.fullName, status: 'NEW', createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    });
    if (same) return done;
    const r = await this.prisma.teacherApplication.create({ data });
    await this.notify.notify(await this.notify.adminUserIds('teachers.manage'), { type: 'APPLICATION', title: 'طلب انضمام معلم من الموقع', body: `${data.fullName} — ${data.specialty}`, link: '/admin/applications' });
    void this.receipt('application', r, info('application', r)).catch(() => undefined);
    return done;
  }

  async applications(user: AuthUser, q: InquiryQuery) {
    const [rows, groups] = await Promise.all([
      this.prisma.teacherApplication.findMany({ where: q.status ? { status: q.status } : {}, include: { emails: LAST_EMAILS, user: { select: { id: true, fullName: true, role: true, adminRole: true, teacher: { select: { id: true, archivedAt: true, contracts: { where: { status: { not: 'ENDED' } }, orderBy: { createdAt: 'desc' }, take: 1, select: { id: true, number: true, status: true } } } } } } }, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.teacherApplication.groupBy({ by: ['status'], _count: true }),
    ]);
    // معلم مسجل بالبريد أو الهاتف نفسه ولا طلب مربوط بحسابه: يُقترح ربطه بدل حساب ثانٍ
    const waiting = rows.filter((r) => r.status === 'ENROLLED' && !r.user), emails = waiting.flatMap((r) => (r.email ? [r.email] : []));
    const known = waiting.length ? await this.prisma.user.findMany({ where: { role: 'TEACHER', closedAt: null, application: null, teacher: { archivedAt: null }, OR: [{ phone: { in: waiting.map((r) => r.phone) } }, ...emails.map((email) => ({ email: { equals: email, mode: 'insensitive' as const } }))] }, select: { fullName: true, phone: true, email: true, teacher: { select: { id: true } } } }) : [];
    const contracts = user.permissions.includes('contracts.manage');
    const items = rows.map(({ user: account, ...r }) => {
      const same = !account && r.status === 'ENROLLED' ? known.find((k) => k.phone === r.phone || (!!r.email && k.email?.toLowerCase() === r.email.toLowerCase())) : undefined;
      return {
        ...r,
        account: account && { id: account.id, fullName: account.fullName, role: account.role, adminRole: account.adminRole, teacherId: account.teacher?.id ?? null, archived: !!account.teacher?.archivedAt, contract: contracts ? (account.teacher?.contracts[0] ?? null) : null },
        match: same ? { teacherId: same.teacher!.id, fullName: same.fullName } : null,
      };
    });
    return { items, counts: Object.fromEntries(groups.map((g) => [g.status, g._count])) };
  }

  /** معلم أُضيف يدوياً قبل ربط الطلبات بالحسابات */
  async linkTeacher(user: AuthUser, id: string, teacherId: string) {
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId }, select: { userId: true, user: { select: { application: { select: { id: true } } } } } });
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    if (t.user.application) throw new ConflictException('هذا الحساب مربوط بطلب آخر');
    await this.prisma.$transaction(async (tx) => {
      await linkApplication(tx, id, t.userId);
      await this.audit.log({ userId: user.id, action: 'APPLICATION_LINKED', entity: 'TeacherApplication', entityId: id, details: { teacherId } }, tx);
    });
    return { message: 'رُبط الطلب بحساب المعلم' };
  }

  async updateApplication(user: AuthUser, id: string, dto: UpdateInquiryDto) {
    const before = await this.request('application', id);
    const { notify, ...data } = dto;
    const r = await this.prisma.teacherApplication.update({ where: { id }, data });
    await this.audit.log({ userId: user.id, action: 'APPLICATION_UPDATED', entity: 'TeacherApplication', entityId: id, details: { status: r.status } });
    const email = notify && r.status !== before.status ? await this.deliver('application', r, r.status, stageMail(info('application', r), r.status)) : 'NONE';
    return { ...r, emailResult: email };
  }

  async removeApplication(user: AuthUser, id: string) {
    await this.prisma.teacherApplication.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'APPLICATION_DELETED', entity: 'TeacherApplication', entityId: id });
    return { message: 'تم حذف الطلب' };
  }

  programs() {
    return this.prisma.program.findMany({ orderBy: PROGRAM_ORDER, include: { _count: { select: { inquiries: true } } } });
  }

  async createProgram(user: AuthUser, dto: ProgramDto) {
    const p = await this.prisma.program.create({ data: dto });
    await this.audit.log({ userId: user.id, action: 'PROGRAM_CREATED', entity: 'Program', entityId: p.id, details: { title: p.title } });
    return p;
  }

  async updateProgram(user: AuthUser, id: string, dto: UpdateProgramDto) {
    const p = await this.prisma.program.update({ where: { id }, data: dto });
    await this.audit.log({ userId: user.id, action: 'PROGRAM_UPDATED', entity: 'Program', entityId: id, details: { title: p.title, isPublished: p.isPublished } });
    return p;
  }

  async removeProgram(user: AuthUser, id: string) {
    const p = await this.prisma.program.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'PROGRAM_DELETED', entity: 'Program', entityId: id, details: { title: p.title } });
    return { message: 'تم حذف الدورة' };
  }
}

const siteLang = (req: Request) => (req.cookies?.harf_lang === 'en' ? 'en' : 'ar');

@ApiTags('الموقع التعريفي')
@Controller()
export class SiteController {
  constructor(private s: SiteService) {}

  @Public() @Get('public/site') site() { return this.s.publicSite(); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('public/inquiries') @HttpCode(200)
  createInquiry(@Body() dto: CreateInquiryDto, @Req() req: Request) { return this.s.createInquiry(dto, siteLang(req)); }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('public/applications') @HttpCode(200)
  createApplication(@Body() dto: CreateApplicationDto, @Req() req: Request) { return this.s.createApplication(dto, siteLang(req)); }

  @Get('applications') @RequirePermissions('teachers.manage')
  applications(@CurrentUser() u: AuthUser, @Query() q: InquiryQuery) { return this.s.applications(u, q); }
  @Post('applications/:id/link') @HttpCode(200) @RequirePermissions('teachers.manage')
  linkTeacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: LinkAccountDto) { return this.s.linkTeacher(u, id, d.teacherId); }
  @Patch('applications/:id') @RequirePermissions('teachers.manage')
  updateApplication(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInquiryDto) { return this.s.updateApplication(u, id, dto); }
  @Get('applications/:id/message') @RequirePermissions('teachers.manage')
  applicationMessage(@Param('id', ParseUUIDPipe) id: string, @Query() q: StageQuery) { return this.s.stageMessage('application', id, q.stage); }
  @Post('applications/:id/message') @RequirePermissions('teachers.manage')
  sendApplicationMessage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestMessageDto) { return this.s.sendMessage(u, 'application', id, dto.text); }
  @Delete('applications/:id') @RequirePermissions('teachers.manage')
  removeApplication(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeApplication(u, id); }

  @Get('inquiries') @RequirePermissions('students.manage')
  inquiries(@Query() q: InquiryQuery) { return this.s.inquiries(q); }
  @Patch('inquiries/:id') @RequirePermissions('students.manage')
  updateInquiry(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInquiryDto) { return this.s.updateInquiry(u, id, dto); }
  @Get('inquiries/:id/message') @RequirePermissions('students.manage')
  inquiryMessage(@Param('id', ParseUUIDPipe) id: string, @Query() q: StageQuery) { return this.s.stageMessage('inquiry', id, q.stage); }
  @Post('inquiries/:id/message') @RequirePermissions('students.manage')
  sendInquiryMessage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RequestMessageDto) { return this.s.sendMessage(u, 'inquiry', id, dto.text); }
  @Delete('inquiries/:id') @RequirePermissions('students.manage')
  removeInquiry(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeInquiry(u, id); }

  @Get('programs') @RequirePermissions('settings.manage') programs() { return this.s.programs(); }
  @Post('programs') @RequirePermissions('settings.manage')
  createProgram(@CurrentUser() u: AuthUser, @Body() dto: ProgramDto) { return this.s.createProgram(u, dto); }
  @Patch('programs/:id') @RequirePermissions('settings.manage')
  updateProgram(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateProgramDto) { return this.s.updateProgram(u, id, dto); }
  @Delete('programs/:id') @RequirePermissions('settings.manage')
  removeProgram(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeProgram(u, id); }
}

@Module({ controllers: [SiteController], providers: [SiteService] })
export class SiteModule {}
