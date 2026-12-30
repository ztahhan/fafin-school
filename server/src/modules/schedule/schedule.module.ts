import { applyDecorators, Body, Controller, Get, Delete, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, registerDecorator, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { isTimeZone } from '../../common/timezone';
import { PROVIDERS } from '../meetings/providers';
import { PlannerService } from './planner.service';
import { LessonKind } from '@prisma/client';
import { LessonState, ScheduleService, STATES } from './schedule.service';
import { CRITERIA, ReplacementService } from './replacement.service';
import { ReportsService } from './reports.service';
import { CHECKS, LESSON_EVENTS } from './settings';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const SCOPES = ['ONE', 'FOLLOWING', 'ALL'] as const;
/** منصة الحصة. فارغة: المعتاد لمعلمها */
const Platform = () => applyDecorators(ValidateIf((_, v) => v !== null && v !== undefined), IsIn(PROVIDERS, { message: 'اختر Google Meet أو Zoom' }));
type Scope = (typeof SCOPES)[number];
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
/** لحظة كاملة: بلا منطقة زمنية يفسّرها الخادم بتوقيته */
const INSTANT = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/;
const IsTimeZoneName = () => (target: object, propertyName: string) =>
  registerDecorator({ name: 'isTimeZoneName', target: target.constructor, propertyName, options: { message: 'المنطقة الزمنية غير معروفة' }, validator: { validate: (v) => typeof v === 'string' && v.length < 65 && isTimeZone(v) } });

class ListQuery {
  @IsDateString() from: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() guardianId?: string;
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsString() @MaxLength(40) stage?: string;
  @IsOptional() @IsIn(['CLASS', 'GROUP', 'INDIVIDUAL']) kind?: LessonKind;
  @IsOptional() @IsIn(STATES) state?: LessonState;
  @IsOptional() @Trim() @IsString() @MaxLength(60) q?: string;
}
class OwnerQuery {
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() studentId?: string;
}
class MoveDto {
  @IsDateString() date: string;
  /** رقم حصة من الجدول، أو وقت حر في startTime */
  @ValidateIf((d: MoveDto) => !d.startTime) @IsInt() @Min(1) @Max(12) periodNo: number;
  @IsOptional() @Matches(HHMM, { message: 'صيغة الوقت HH:MM' }) startTime?: string;
  @IsOptional() @IsInt() @Min(10) @Max(300) durationMinutes?: number;
  @IsOptional() @IsTimeZoneName() timezone?: string;
  @IsOptional() @IsIn(SCOPES) scope?: Scope;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsDateString({}, { each: true }) skipDates?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(300) reason?: string;
  @IsOptional() @IsBoolean() confirm?: boolean;
}
class CancelDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب سبب الإلغاء' }) @MaxLength(300) reason: string;
  /** من طلب الإلغاء. يحدد قاعدة رصيد الحصص */
  @IsOptional() @IsIn(['PLATFORM', 'FAMILY']) requestedBy?: 'PLATFORM' | 'FAMILY';
  @IsOptional() @IsIn(SCOPES) scope?: Scope;
}
class RepeatDto {
  @IsIn(['DAILY', 'WEEKLY']) frequency: 'DAILY' | 'WEEKLY';
  @IsOptional() @IsInt() @Min(1) @Max(12) interval?: number;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays?: number[];
  @IsOptional() @IsDateString() until?: string;
  @IsOptional() @IsInt() @Min(1) @Max(200) count?: number;
}
class OverrideDto {
  @IsDateString() date: string;
  @Matches(HHMM, { message: 'صيغة الوقت HH:MM' }) startTime: string;
}
/** حصة بوقت حر، مفردة أو متكررة */
class LessonDto {
  @IsUUID() sectionSubjectId: string;
  @IsOptional() @IsUUID() teacherId?: string;
  /** فارغة: كل طلاب الصف */
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID(undefined, { each: true }) studentIds?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) description?: string;
  @IsDateString() date: string;
  @Matches(HHMM, { message: 'صيغة الوقت HH:MM' }) startTime: string;
  @IsInt() @Min(10, { message: 'أقل مدة للحصة 10 دقائق' }) @Max(300, { message: 'أكثر مدة للحصة 300 دقيقة' }) durationMinutes: number;
  @IsOptional() @IsTimeZoneName() timezone?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsBoolean() online?: boolean;
  @Platform() meetingProvider?: string | null;
  @IsOptional() @ValidateNested() @Type(() => RepeatDto) repeat?: RepeatDto;
  @IsOptional() @IsArray() @ArrayMaxSize(200) @IsDateString({}, { each: true }) skipDates?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => OverrideDto) overrides?: OverrideDto[];
  @IsOptional() @IsBoolean() confirm?: boolean;
  /** حصة تجريبية مجانية لطالب واحد، مرة واحدة */
  @IsOptional() @IsBoolean() isTrial?: boolean;
  /** حصة تعويض عن حصة ملغاة */
  @IsOptional() @IsUUID() makeupForId?: string;
}
class EditDto {
  @IsOptional() @Trim() @IsString() @MaxLength(120) title?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsBoolean() online?: boolean;
  @Platform() meetingProvider?: string | null;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(100) @ArrayUnique() @IsUUID(undefined, { each: true }) studentIds?: string[];
  @IsOptional() @IsIn(SCOPES) scope?: Scope;
  @IsOptional() @IsBoolean() confirm?: boolean;
}
class ScopeDto {
  @IsOptional() @IsIn(SCOPES) scope?: Scope;
}
class LeaveQuery {
  @IsOptional() @IsUUID() teacherId?: string;
}
class LeaveDto {
  @IsOptional() @IsUUID() teacherId?: string;
  @Matches(INSTANT, { message: 'أرسل الوقت بصيغة ISO مع المنطقة الزمنية' }) startsAt: string;
  @Matches(INSTANT, { message: 'أرسل الوقت بصيغة ISO مع المنطقة الزمنية' }) endsAt: string;
  @IsOptional() @Trim() @IsString() @MaxLength(300) note?: string;
}
class LeaveDecisionDto {
  @IsIn(['APPROVED', 'REJECTED']) status: 'APPROVED' | 'REJECTED';
}
class SettingsDto {
  @IsInt() @Min(0) @Max(120) joinBefore: number;
  @IsInt() @Min(0) @Max(120) joinAfter: number;
  @IsArray() @ArrayMaxSize(6) @ArrayUnique() @IsInt({ each: true }) @Min(5, { each: true }) @Max(10080, { each: true }) reminders: number[];
  @IsInt() @Min(0) @Max(120) breakMinutes: number;
  @IsInt() @Min(1) @Max(336) zoomAheadHours: number;
  @IsArray() @ArrayUnique() @IsIn(LESSON_EVENTS, { each: true }) events: string[];
  @IsOptional() @IsIn(['OFF', 'PROPOSE', 'AUTO']) replacementMode?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(CRITERIA, { each: true }) replacementOrder?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(CHECKS, { each: true }) mandatoryChecks?: string[];
  @IsOptional() @IsBoolean() requireSubscription?: boolean;
}
class LimitsDto {
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(30) @Max(1440) maxDailyMinutes: number | null;
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(30) @Max(10080) maxWeeklyMinutes: number | null;
  @IsArray() @ArrayMaxSize(60) @ArrayUnique() @IsUUID(undefined, { each: true }) preferred: string[];
  @IsOptional() @IsArray() @ArrayUnique() @Matches(/^[A-Z][A-Z0-9_]{1,30}$/, { each: true }) stages?: string[];
  @IsOptional() @IsBoolean() canSubstitute?: boolean;
}
class ReasonDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class AssignDto {
  @IsUUID() teacherId: string;
  @IsOptional() @IsBoolean() confirm?: boolean;
}
class ReplacementQuery {
  @IsOptional() @IsIn(['PENDING', 'ASSIGNED', 'DISMISSED', 'EXPIRED']) status?: string;
}
const Text = (max: number) => (t: object, k: string) => { IsOptional()(t, k); Trim()(t, k); IsString()(t, k); MaxLength(max)(t, k); };
class ReportItem {
  @IsUUID() studentId: string;
  @Text(1000) topics?: string;
  @Text(1000) skills?: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsInt() @Min(1) @Max(5) understanding?: number | null;
  @Text(1000) strengths?: string;
  @Text(1000) improvements?: string;
  @Text(1000) homework?: string;
  @Text(1000) nextSteps?: string;
  @Text(1000) parentNote?: string;
  @Text(1000) privateNote?: string;
}
class ReportsDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ReportItem) items: ReportItem[];
  @IsOptional() @IsBoolean() publish?: boolean;
}
class ExtraDto {
  @IsUUID() sectionSubjectId: string;
  @IsUUID() teacherId: string;
  @IsDateString() date: string;
  @IsInt() @Min(1) @Max(12) periodNo: number;
  @IsOptional() @Trim() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsBoolean() confirm?: boolean;
}
class SlotDto {
  @IsInt() @Min(0) @Max(6) day: number;
  @Matches(HHMM, { message: 'صيغة الوقت HH:MM' }) startTime: string;
  @Matches(HHMM, { message: 'صيغة الوقت HH:MM' }) endTime: string;
}
class TimezoneDto {
  @IsTimeZoneName() timezone: string;
}
class AvailabilityDto extends TimezoneDto {
  @IsArray() @ArrayMaxSize(28) @ValidateNested({ each: true }) @Type(() => SlotDto) slots: SlotDto[];
}

@ApiTags('الحصص بالتاريخ')
@Controller('schedule')
export class ScheduleController {
  constructor(private s: ScheduleService, private p: PlannerService, private r: ReplacementService, private reports: ReportsService) {}

  @Get() @RequirePermissions('timetable.view')
  list(@CurrentUser() u: AuthUser, @Query() q: ListQuery) { return this.s.list(u, q); }
  @Post() @RequirePermissions('timetable.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: ExtraDto) { return this.s.create(u, dto); }

  @Get('availability') @RequirePermissions('timetable.view')
  availability(@CurrentUser() u: AuthUser, @Query() q: OwnerQuery) { return this.s.availability(u, q); }
  @Put('availability') @RequirePermissions('timetable.view')
  setAvailability(@CurrentUser() u: AuthUser, @Query() q: OwnerQuery, @Body() dto: AvailabilityDto) { return this.s.setAvailability(u, q, dto); }
  @Put('timezone')
  timezone(@CurrentUser() u: AuthUser, @Body() dto: TimezoneDto) { return this.s.setTimezone(u, dto.timezone); }

  @Post('lessons/check') @HttpCode(200) @RequirePermissions('lessons.create')
  check(@CurrentUser() u: AuthUser, @Body() dto: LessonDto) { return this.p.check(u, dto); }
  @Post('lessons') @RequirePermissions('lessons.create')
  plan(@CurrentUser() u: AuthUser, @Body() dto: LessonDto) { return this.p.create(u, dto); }
  @Get('choices') @RequirePermissions('lessons.create')
  choices(@CurrentUser() u: AuthUser) { return this.p.choices(u); }
  @Get('conflicts') @RequirePermissions('timetable.manage')
  conflicts(@CurrentUser() u: AuthUser) { return this.p.conflicts(u); }
  @Get('settings') @RequirePermissions('timetable.manage')
  settings() { return this.p.settings(); }
  @Put('settings') @RequirePermissions('timetable.manage')
  setSettings(@CurrentUser() u: AuthUser, @Body() dto: SettingsDto) { return this.p.setSettings(u, dto); }
  @Get('leaves') @RequirePermissions('lessons.manage')
  leaves(@CurrentUser() u: AuthUser, @Query() q: LeaveQuery) { return this.p.leaves(u, q.teacherId); }
  @Post('leaves') @RequirePermissions('lessons.manage')
  addLeave(@CurrentUser() u: AuthUser, @Body() dto: LeaveDto) { return this.p.addLeave(u, dto); }
  @Patch('leaves/:id') @RequirePermissions('timetable.manage')
  decideLeave(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LeaveDecisionDto) { return this.p.decideLeave(u, id, dto.status); }
  @Delete('leaves/:id') @RequirePermissions('lessons.manage')
  removeLeave(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.p.removeLeave(u, id); }

  @Get('limits') @RequirePermissions('timetable.view')
  limits(@CurrentUser() u: AuthUser, @Query() q: LeaveQuery) { return this.p.limits(u, q.teacherId); }
  @Put('limits') @RequirePermissions('timetable.view')
  setLimits(@CurrentUser() u: AuthUser, @Query() q: LeaveQuery, @Body() dto: LimitsDto) { return this.p.setLimits(u, q.teacherId, dto); }

  @Get('replacements') @RequirePermissions('timetable.manage')
  replacements(@CurrentUser() u: AuthUser, @Query() q: ReplacementQuery) { return this.r.list(u, q.status); }
  @Get('replacements/:id/candidates') @RequirePermissions('timetable.manage')
  candidates(@Param('id', ParseUUIDPipe) id: string) { return this.r.options(id); }
  @Post('replacements/:id/assign') @HttpCode(200) @RequirePermissions('timetable.manage')
  assign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AssignDto) { return this.r.assign(u, id, dto.teacherId, dto.confirm); }
  @Post('replacements/:id/dismiss') @HttpCode(200) @RequirePermissions('timetable.manage')
  dismiss(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.r.dismiss(u, id); }

  /** تقارير حصص طالب واحد */
  @Get('students/:id/reports') @RequirePermissions('timetable.view')
  studentReports(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reports.student(u, id); }
  @Get(':id/reports') @RequirePermissions('timetable.view')
  lessonReports(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.reports.lesson(u, id); }
  @Put(':id/reports') @RequirePermissions('attendance.record')
  saveReports(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportsDto) { return this.reports.save(u, id, dto); }
  /** المعلم لا يستطيع إعطاء هذه الحصة */
  @Post(':id/absence') @HttpCode(200) @RequirePermissions('lessons.manage')
  absence(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.r.report(u, id, dto.reason); }
  @Get(':id/history') @RequirePermissions('timetable.view')
  history(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.r.history(u, id); }

  @Get(':id') @RequirePermissions('timetable.view')
  detail(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.p.detail(u, id); }
  @Patch(':id') @RequirePermissions('lessons.manage')
  edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: EditDto) { return this.p.edit(u, id, dto); }
  @Post(':id/confirm') @HttpCode(200) @RequirePermissions('lessons.manage')
  confirm(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ScopeDto) { return this.p.confirm(u, id, dto.scope); }
  @Get(':id/options') @RequirePermissions('lessons.manage')
  options(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.options(u, id); }
  @Post(':id/move') @HttpCode(200) @RequirePermissions('lessons.manage')
  move(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDto) { return dto.startTime ? this.p.move(u, id, { ...dto, startTime: dto.startTime }) : this.s.move(u, id, dto); }
  @Post(':id/cancel') @HttpCode(200) @RequirePermissions('lessons.cancel')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) { return dto.scope && dto.scope !== 'ONE' ? this.p.cancel(u, id, dto.reason, dto.scope, dto.requestedBy) : this.s.cancel(u, id, dto.reason, dto.requestedBy); }
  @Post(':id/restore') @HttpCode(200) @RequirePermissions('lessons.cancel')
  restore(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.restore(u, id); }
}

/** عام لأن الجدول والإعدادات والحضور ولوحة المعلم تستعمل الخدمة */
@Global()
@Module({ controllers: [ScheduleController], providers: [ScheduleService, PlannerService, ReplacementService, ReportsService], exports: [ScheduleService, ReplacementService] })
export class ScheduleModule {}
