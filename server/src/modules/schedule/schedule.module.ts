import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, registerDecorator, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { isTimeZone } from '../../common/timezone';
import { ScheduleService } from './schedule.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const IsTimeZoneName = () => (target: object, propertyName: string) =>
  registerDecorator({ name: 'isTimeZoneName', target: target.constructor, propertyName, options: { message: 'المنطقة الزمنية غير معروفة' }, validator: { validate: (v) => typeof v === 'string' && v.length < 65 && isTimeZone(v) } });

class ListQuery {
  @IsDateString() from: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() studentId?: string;
}
class OwnerQuery {
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() studentId?: string;
}
class MoveDto {
  @IsDateString() date: string;
  @IsInt() @Min(1) @Max(12) periodNo: number;
  @IsOptional() @Trim() @IsString() @MaxLength(300) reason?: string;
  @IsOptional() @IsBoolean() confirm?: boolean;
}
class CancelDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب سبب الإلغاء' }) @MaxLength(300) reason: string;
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
  constructor(private s: ScheduleService) {}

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

  @Get(':id/options') @RequirePermissions('lessons.manage')
  options(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.options(u, id); }
  @Post(':id/move') @HttpCode(200) @RequirePermissions('lessons.manage')
  move(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: MoveDto) { return this.s.move(u, id, dto); }
  @Post(':id/cancel') @HttpCode(200) @RequirePermissions('lessons.manage')
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelDto) { return this.s.cancel(u, id, dto.reason); }
  @Post(':id/restore') @HttpCode(200) @RequirePermissions('lessons.manage')
  restore(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.restore(u, id); }
}

/** عام لأن الجدول والإعدادات والحضور ولوحة المعلم تستعمل الخدمة */
@Global()
@Module({ controllers: [ScheduleController], providers: [ScheduleService], exports: [ScheduleService] })
export class ScheduleModule {}
