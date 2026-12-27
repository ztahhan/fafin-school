import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { InquiryStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** يقبل الأرقام العربية والمسافات والشرطات ويحفظ الرقم بصيغة موحدة */
const Phone = () =>
  Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[\s()-]/g, '') : value,
  );

class CreateInquiryDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم ولي الأمر' }) @MaxLength(100) guardianName: string;
  @Phone() @IsString() @Matches(/^\+?\d{7,15}$/, { message: 'اكتب رقم هاتف صحيحاً (7 أرقام على الأقل)' }) phone: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم الطالب' }) @MaxLength(100) studentName: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() programId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) message?: string;
  /** حقل مخفي لا يراه الزائر؛ تعبئته تعني برنامجاً آلياً */
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
class CreateApplicationDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسمك' }) @MaxLength(100) fullName: string;
  @Phone() @IsString() @Matches(/^\+?\d{7,15}$/, { message: 'اكتب رقم هاتف صحيحاً (7 أرقام على الأقل)' }) phone: string;
  @IsOptional() @Trim() @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email?: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اختصاصك' }) @MaxLength(120) specialty: string;
  @IsOptional() @Type(() => Number) @IsInt({ message: 'سنوات الخبرة رقم صحيح' }) @Min(0) @Max(60) experienceYears?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1500) message?: string;
  @IsOptional() @IsString() @MaxLength(200) website?: string;
}
class UpdateInquiryDto {
  @IsOptional() @IsEnum(InquiryStatus) status?: InquiryStatus;
  @IsOptional() @IsString() @MaxLength(2000) adminNote?: string;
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
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
class UpdateProgramDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty({ message: 'اسم الدورة مطلوب' }) @MaxLength(120) title?: string;
  @IsOptional() @Trim() @IsString() @IsNotEmpty({ message: 'وصف الدورة مطلوب' }) @MaxLength(600) summary?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(80) audience?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(120) schedule?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}

const PROGRAM_ORDER = [{ sortOrder: 'asc' as const }, { createdAt: 'asc' as const }];

/** الموقع التعريفي: بيانات عامة للزوار، وطلبات التسجيل والدورات التي تديرها الإدارة */
@Injectable()
export class SiteService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService) {}

  /** بيانات عامة فقط: لا أسماء طلاب أو معلمين ولا أعداد */
  async publicSite() {
    const [s, grades, programs] = await Promise.all([
      this.prisma.schoolSettings.findUnique({ where: { id: 1 }, select: { schoolName: true, address: true, phone: true, email: true, whatsapp: true } }),
      this.prisma.gradeLevel.findMany({
        orderBy: { number: 'asc' },
        select: {
          id: true, number: true, name: true, stage: true,
          subjects: { where: { subject: { isActive: true } }, orderBy: { weeklyPeriods: 'desc' }, select: { weeklyPeriods: true, subject: { select: { name: true } } } },
        },
      }),
      this.prisma.program.findMany({ where: { isPublished: true }, orderBy: PROGRAM_ORDER, select: { id: true, title: true, summary: true, audience: true, schedule: true } }),
    ]);
    return {
      school: s ?? { schoolName: 'مدرسة حرف', address: null, phone: null, email: null, whatsapp: null },
      grades: grades.map((g) => ({ ...g, subjects: g.subjects.map((x) => ({ name: x.subject.name, weeklyPeriods: x.weeklyPeriods })) })),
      programs,
    };
  }

  async createInquiry(dto: CreateInquiryDto) {
    const done = { message: 'وصلنا طلبك، وسنتصل بك على الرقم الذي كتبته' };
    const { website, ...data } = dto;
    if (website) return done;
    // إرسال الطلب نفسه مرتين (ضغط مزدوج أو إعادة تحميل) لا ينشئ طلباً ثانياً
    const same = await this.prisma.inquiry.findFirst({
      where: { phone: data.phone, studentName: data.studentName, programId: data.programId ?? null, status: 'NEW', createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    });
    if (same) return done;
    if (data.gradeLevelId && !(await this.prisma.gradeLevel.count({ where: { id: data.gradeLevelId } }))) throw new NotFoundException('الصف المختار غير موجود');
    if (data.programId && !(await this.prisma.program.count({ where: { id: data.programId, isPublished: true } }))) throw new NotFoundException('الدورة المختارة لم تعد متاحة');
    await this.prisma.inquiry.create({ data });
    await this.notify.notify(await this.notify.adminUserIds(), {
      type: 'INQUIRY',
      title: 'طلب تسجيل جديد من الموقع',
      body: `${data.studentName} — ولي الأمر: ${data.guardianName}`,
      link: '/admin/inquiries',
    });
    return done;
  }

  async inquiries(q: InquiryQuery) {
    const [items, groups] = await Promise.all([
      this.prisma.inquiry.findMany({
        where: q.status ? { status: q.status } : {},
        include: { gradeLevel: { select: { name: true } }, program: { select: { title: true } } },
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
    const r = await this.prisma.inquiry.update({ where: { id }, data: dto });
    await this.audit.log({ userId: user.id, action: 'INQUIRY_UPDATED', entity: 'Inquiry', entityId: id, details: { from: before.status, to: r.status } });
    return r;
  }

  async removeInquiry(user: AuthUser, id: string) {
    await this.prisma.inquiry.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'INQUIRY_DELETED', entity: 'Inquiry', entityId: id });
    return { message: 'تم حذف الطلب' };
  }

  async createApplication(dto: CreateApplicationDto) {
    const done = { message: 'وصلنا طلبك، وسنتصل بك على الرقم الذي كتبته' };
    const { website, ...data } = dto;
    if (website) return done;
    const same = await this.prisma.teacherApplication.findFirst({
      where: { phone: data.phone, fullName: data.fullName, status: 'NEW', createdAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
    });
    if (same) return done;
    await this.prisma.teacherApplication.create({ data });
    await this.notify.notify(await this.notify.adminUserIds(), { type: 'APPLICATION', title: 'طلب انضمام معلم من الموقع', body: `${data.fullName} — ${data.specialty}`, link: '/admin/applications' });
    return done;
  }

  async applications(q: InquiryQuery) {
    const [items, groups] = await Promise.all([
      this.prisma.teacherApplication.findMany({ where: q.status ? { status: q.status } : {}, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.teacherApplication.groupBy({ by: ['status'], _count: true }),
    ]);
    return { items, counts: Object.fromEntries(groups.map((g) => [g.status, g._count])) };
  }

  async updateApplication(user: AuthUser, id: string, dto: UpdateInquiryDto) {
    const r = await this.prisma.teacherApplication.update({ where: { id }, data: dto });
    await this.audit.log({ userId: user.id, action: 'APPLICATION_UPDATED', entity: 'TeacherApplication', entityId: id, details: { status: r.status } });
    return r;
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

@ApiTags('الموقع التعريفي')
@Controller()
export class SiteController {
  constructor(private s: SiteService) {}

  @Public() @Get('public/site') site() { return this.s.publicSite(); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('public/inquiries') @HttpCode(200)
  createInquiry(@Body() dto: CreateInquiryDto) { return this.s.createInquiry(dto); }

  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('public/applications') @HttpCode(200)
  createApplication(@Body() dto: CreateApplicationDto) { return this.s.createApplication(dto); }

  @Get('applications') @RequirePermissions('teachers.manage')
  applications(@Query() q: InquiryQuery) { return this.s.applications(q); }
  @Patch('applications/:id') @RequirePermissions('teachers.manage')
  updateApplication(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInquiryDto) { return this.s.updateApplication(u, id, dto); }
  @Delete('applications/:id') @RequirePermissions('teachers.manage')
  removeApplication(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeApplication(u, id); }

  @Get('inquiries') @RequirePermissions('students.manage')
  inquiries(@Query() q: InquiryQuery) { return this.s.inquiries(q); }
  @Patch('inquiries/:id') @RequirePermissions('students.manage')
  updateInquiry(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInquiryDto) { return this.s.updateInquiry(u, id, dto); }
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
