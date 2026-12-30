import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AbsentScorePolicy } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEmail, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUrl, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { ScheduleService } from '../schedule/schedule.service';
import { AuditService } from '../../core/audit.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone } from '../../common/phone';
import { toDateOnly } from '../../common/utils';
import { ensureLevelGroups } from '../../core/levels';

/** روابط https فقط لأنها تُعرض في الموقع العام */
const LINK = { protocols: ['https'], require_protocol: true };

class SettingsDto {
  @IsOptional() @IsString() @MaxLength(150) schoolName?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsPhone() whatsapp?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsEmail({}, { message: 'بريد الدعم غير صحيح' }) supportEmail?: string;
  @IsOptional() @IsUrl(LINK, { message: 'رابط فيسبوك يجب أن يبدأ بـ https://' }) @MaxLength(300) facebookUrl?: string;
  @IsOptional() @IsUrl(LINK, { message: 'رابط إنستغرام يجب أن يبدأ بـ https://' }) @MaxLength(300) instagramUrl?: string;
  @IsOptional() @IsUrl(LINK, { message: 'رابط يوتيوب يجب أن يبدأ بـ https://' }) @MaxLength(300) youtubeUrl?: string;
  @IsOptional() @IsUrl(LINK, { message: 'رابط تيك توك يجب أن يبدأ بـ https://' }) @MaxLength(300) tiktokUrl?: string;
  @IsOptional() @IsString() @MaxLength(200) slogan?: string;
  @IsOptional() @IsString() @MaxLength(150) principalName?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) passMark?: number;
  @IsOptional() @IsInt() @Min(0) @Max(4) roundingDecimals?: number;
  @IsOptional() @IsEnum(AbsentScorePolicy) absentScorePolicy?: AbsentScorePolicy;
  @IsOptional() @IsArray() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) workDays?: number[];
}

class YearDto {
  @IsString() @IsNotEmpty({ message: 'اسم السنة مطلوب' }) @MaxLength(30) name: string;
  @IsDateString() startDate: string;
  @IsDateString() endDate: string;
}
class UpdateYearDto {
  @IsOptional() @IsString() @MaxLength(30) name?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
}

class TermDto {
  @IsString() @IsNotEmpty({ message: 'اسم الفصل مطلوب' }) @MaxLength(50) name: string;
  @IsInt() @Min(1) @Max(4) order: number;
  @IsDateString() startDate: string;
  @IsDateString() endDate: string;
  @IsNumber() @Min(0) @Max(100) weight: number;
}
class UpdateTermDto {
  @IsOptional() @IsString() @MaxLength(50) name?: string;
  @IsOptional() @IsDateString() startDate?: string;
  @IsOptional() @IsDateString() endDate?: string;
  @IsOptional() @IsNumber() @Min(0) @Max(100) weight?: number;
}

class PeriodItem {
  @IsInt() @Min(1) @Max(12) number: number;
  @Matches(/^\d{2}:\d{2}$/, { message: 'صيغة الوقت HH:MM' }) startTime: string;
  @Matches(/^\d{2}:\d{2}$/, { message: 'صيغة الوقت HH:MM' }) endTime: string;
}
class PeriodsDto {
  @IsArray() @ArrayMaxSize(12) @ValidateNested({ each: true }) @Type(() => PeriodItem) periods: PeriodItem[];
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private schedule: ScheduleService) {}

  async get() {
    return (await this.prisma.schoolSettings.findUnique({ where: { id: 1 } })) ?? this.prisma.schoolSettings.create({ data: { id: 1 } });
  }

  async update(actor: AuthUser, dto: SettingsDto) {
    await this.get();
    const s = await this.prisma.schoolSettings.update({ where: { id: 1 }, data: dto });
    // قنوات المكتبة تتبع روابط المنصة. رقم قناة يوتيوب يخص القناة القديمة، فيُكتب من جديد
    for (const [source, url] of [['YOUTUBE', dto.youtubeUrl], ['FACEBOOK', dto.facebookUrl], ['INSTAGRAM', dto.instagramUrl], ['TIKTOK', dto.tiktokUrl]] as const)
      if (url) await this.prisma.libraryChannel.updateMany({ where: { source, url: { not: url } }, data: { url, ...(source === 'YOUTUBE' ? { externalId: null, syncedAt: null, lastError: null } : {}) } });
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'SETTINGS_UPDATED', entity: 'SchoolSettings', entityId: '1', details: { ...dto } });
    return s;
  }

  years() {
    return this.prisma.academicYear.findMany({
      orderBy: { startDate: 'desc' },
      include: { terms: { orderBy: { order: 'asc' } }, _count: { select: { sections: true, enrollments: true } } },
    });
  }

  async createYear(actor: AuthUser, dto: YearDto) {
    if (await this.prisma.academicYear.findUnique({ where: { name: dto.name } })) throw new ConflictException('توجد سنة دراسية بهذا الاسم');
    const start = toDateOnly(dto.startDate);
    const end = toDateOnly(dto.endDate);
    this.assertRange(start, end);
    const count = await this.prisma.academicYear.count();
    const y = await this.prisma.$transaction(async (tx) => {
      const year = await tx.academicYear.create({ data: { name: dto.name, startDate: start, endDate: end, isCurrent: count === 0 } });
      await ensureLevelGroups(tx, year.id);
      return year;
    });
    await this.audit.log({ userId: actor.id, action: 'YEAR_CREATED', entity: 'AcademicYear', entityId: y.id, details: { name: y.name } });
    return y;
  }

  private assertRange(start: Date, end: Date) {
    if (end <= start) throw new BadRequestException('تاريخ النهاية يجب أن يكون بعد تاريخ البداية');
  }

  async updateYear(actor: AuthUser, id: string, dto: UpdateYearDto) {
    const old = await this.prisma.academicYear.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('السنة غير موجودة');
    this.assertRange(dto.startDate ? toDateOnly(dto.startDate) : old.startDate, dto.endDate ? toDateOnly(dto.endDate) : old.endDate);
    const y = await this.prisma.academicYear.update({
      where: { id },
      data: {
        name: dto.name,
        startDate: dto.startDate ? toDateOnly(dto.startDate) : undefined,
        endDate: dto.endDate ? toDateOnly(dto.endDate) : undefined,
      },
    });
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'YEAR_UPDATED', entity: 'AcademicYear', entityId: id, details: { ...dto } });
    return y;
  }

  async setCurrentYear(actor: AuthUser, id: string) {
    const y = await this.prisma.academicYear.findUnique({ where: { id } });
    if (!y) throw new NotFoundException('السنة غير موجودة');
    if (y.status === 'ARCHIVED') throw new BadRequestException('لا يمكن تعيين سنة مؤرشفة كسنة حالية');
    await this.prisma.$transaction([
      this.prisma.academicYear.updateMany({ data: { isCurrent: false } }),
      this.prisma.academicYear.update({ where: { id }, data: { isCurrent: true } }),
    ]);
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'YEAR_SET_CURRENT', entity: 'AcademicYear', entityId: id });
    return { message: `أصبحت ${y.name} السنة الدراسية الحالية` };
  }

  /** أرشفة السنة: تبقى البيانات كاملة لكنها تصبح للقراءة فقط */
  async archiveYear(actor: AuthUser, id: string, archive: boolean) {
    const y = await this.prisma.academicYear.findUnique({ where: { id } });
    if (!y) throw new NotFoundException('السنة غير موجودة');
    if (archive && y.isCurrent) throw new BadRequestException('لا يمكن أرشفة السنة الحالية. عيّن سنة أخرى كسنة حالية أولاً');
    await this.prisma.academicYear.update({ where: { id }, data: { status: archive ? 'ARCHIVED' : 'ACTIVE' } });
    await this.audit.log({ userId: actor.id, action: archive ? 'YEAR_ARCHIVED' : 'YEAR_UNARCHIVED', entity: 'AcademicYear', entityId: id });
    return { message: archive ? 'تمت أرشفة السنة الدراسية مع الاحتفاظ بجميع بياناتها' : 'تم إلغاء أرشفة السنة' };
  }

  async createTerm(actor: AuthUser, yearId: string, dto: TermDto) {
    const y = await this.prisma.academicYear.findUnique({ where: { id: yearId } });
    if (!y) throw new NotFoundException('السنة غير موجودة');
    this.assertRange(toDateOnly(dto.startDate), toDateOnly(dto.endDate));
    if (await this.prisma.term.findUnique({ where: { yearId_order: { yearId, order: dto.order } } })) throw new ConflictException('يوجد فصل بنفس الترتيب في هذه السنة');
    const count = await this.prisma.term.count({ where: { yearId } });
    const t = await this.prisma.term.create({
      data: { yearId, name: dto.name, order: dto.order, weight: dto.weight, startDate: toDateOnly(dto.startDate), endDate: toDateOnly(dto.endDate), isCurrent: count === 0 },
    });
    await this.audit.log({ userId: actor.id, action: 'TERM_CREATED', entity: 'Term', entityId: t.id, details: { ...dto } });
    return t;
  }

  async updateTerm(actor: AuthUser, id: string, dto: UpdateTermDto) {
    const old = await this.prisma.term.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('الفصل غير موجود');
    this.assertRange(dto.startDate ? toDateOnly(dto.startDate) : old.startDate, dto.endDate ? toDateOnly(dto.endDate) : old.endDate);
    const t = await this.prisma.term.update({
      where: { id },
      data: {
        name: dto.name,
        weight: dto.weight,
        startDate: dto.startDate ? toDateOnly(dto.startDate) : undefined,
        endDate: dto.endDate ? toDateOnly(dto.endDate) : undefined,
      },
    });
    await this.audit.log({ userId: actor.id, action: 'TERM_UPDATED', entity: 'Term', entityId: id, details: { ...dto } });
    return t;
  }

  async setCurrentTerm(actor: AuthUser, id: string) {
    const t = await this.prisma.term.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('الفصل غير موجود');
    await this.prisma.$transaction([
      this.prisma.term.updateMany({ where: { yearId: t.yearId }, data: { isCurrent: false } }),
      this.prisma.term.update({ where: { id }, data: { isCurrent: true } }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'TERM_SET_CURRENT', entity: 'Term', entityId: id });
    return { message: `أصبح ${t.name} الفصل الحالي` };
  }

  async deleteTerm(actor: AuthUser, id: string) {
    const count = await this.prisma.assessment.count({ where: { termId: id } });
    if (count) throw new ConflictException('لا يمكن حذف فصل يحتوي على تقييمات');
    await this.prisma.term.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'TERM_DELETED', entity: 'Term', entityId: id });
    return { message: 'تم حذف الفصل' };
  }

  periods() {
    return this.prisma.periodSlot.findMany({ orderBy: { number: 'asc' } });
  }

  async setPeriods(actor: AuthUser, dto: PeriodsDto) {
    const nums = dto.periods.map((p) => p.number);
    if (new Set(nums).size !== nums.length) throw new BadRequestException('أرقام الحصص مكررة');
    for (const p of dto.periods) if (p.endTime <= p.startTime) throw new BadRequestException(`وقت نهاية الحصة ${p.number} يجب أن يكون بعد بدايتها`);
    const used = await this.prisma.timetableEntry.findFirst({ where: { periodNo: { notIn: nums }, year: { status: { not: 'ARCHIVED' } } }, orderBy: { periodNo: 'asc' } });
    if (used) throw new ConflictException(`الحصة ${used.periodNo} مستخدمة في الجدول الدراسي. احذف حصصها من الجدول أولاً`);
    await this.prisma.$transaction([
      this.prisma.periodSlot.deleteMany({ where: { number: { notIn: nums } } }),
      ...dto.periods.map((p) => this.prisma.periodSlot.upsert({ where: { number: p.number }, update: p, create: p })),
    ]);
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'PERIODS_UPDATED', entity: 'PeriodSlot', details: { periods: dto.periods } });
    return this.periods();
  }
}

@ApiTags('الإعدادات والسنوات الدراسية')
@Controller()
export class SettingsController {
  constructor(private s: SettingsService) {}

  @Get('settings') get() { return this.s.get(); }
  @Put('settings') @RequirePermissions('settings.manage')
  update(@CurrentUser() u: AuthUser, @Body() dto: SettingsDto) { return this.s.update(u, dto); }

  @Get('years') years() { return this.s.years(); }
  @Post('years') @RequirePermissions('settings.manage')
  createYear(@CurrentUser() u: AuthUser, @Body() dto: YearDto) { return this.s.createYear(u, dto); }
  @Patch('years/:id') @RequirePermissions('settings.manage')
  updateYear(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateYearDto) { return this.s.updateYear(u, id, dto); }
  @Post('years/:id/set-current') @HttpCode(200) @RequirePermissions('settings.manage')
  setCurrent(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.setCurrentYear(u, id); }
  @Post('years/:id/archive') @HttpCode(200) @RequirePermissions('settings.manage')
  archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.archiveYear(u, id, true); }
  @Post('years/:id/unarchive') @HttpCode(200) @RequirePermissions('settings.manage')
  unarchive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.archiveYear(u, id, false); }

  @Post('years/:id/terms') @RequirePermissions('settings.manage')
  createTerm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: TermDto) { return this.s.createTerm(u, id, dto); }
  @Patch('terms/:id') @RequirePermissions('settings.manage')
  updateTerm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTermDto) { return this.s.updateTerm(u, id, dto); }
  @Post('terms/:id/set-current') @HttpCode(200) @RequirePermissions('settings.manage')
  setCurrentTerm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.setCurrentTerm(u, id); }
  @Delete('terms/:id') @RequirePermissions('settings.manage')
  deleteTerm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteTerm(u, id); }

  @Get('periods') periods() { return this.s.periods(); }
  @Put('periods') @RequirePermissions('settings.manage')
  setPeriods(@CurrentUser() u: AuthUser, @Body() dto: PeriodsDto) { return this.s.setPeriods(u, dto); }
}

@Module({ controllers: [SettingsController], providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
