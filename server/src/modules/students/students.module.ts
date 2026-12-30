import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { GuardianDto, PeopleModule } from '../people/people.module';
import { RegistrationService } from './registration.service';
import { ArchiveDto, LinkGuardianDto, StudentDto, StudentsQuery, StudentsService, UpdateStudentDto } from './student.service';

class FirstSubscriptionDto {
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(52) weeks?: number;
  @IsDateString({}, { message: 'تاريخ بداية الاشتراك مطلوب' }) startsOn: string;
  @IsOptional() @IsString() @MaxLength(30) discountCode?: string;
}
class RegistrationDto {
  @IsOptional() @IsUUID() inquiryId?: string;
  @IsObject() @ValidateNested() @Type(() => StudentDto) student: StudentDto;
  /** ولي أمر مسجل، أو بيانات ولي أمر جديد */
  @IsOptional() @IsUUID() guardianId?: string;
  @IsOptional() @ValidateNested() @Type(() => GuardianDto) guardian?: GuardianDto;
  @IsOptional() @IsBoolean() allowDuplicateGuardian?: boolean;
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(30) relation?: string;
  @IsOptional() @ValidateNested() @Type(() => FirstSubscriptionDto) subscription?: FirstSubscriptionDto;
}

@ApiTags('الطلاب')
@Controller('registrations')
export class RegistrationController {
  constructor(private s: RegistrationService) {}
  @Post() @RequirePermissions('students.manage', 'guardians.manage')
  register(@CurrentUser() u: AuthUser, @Body() dto: RegistrationDto) { return this.s.register(u, dto); }
}

@ApiTags('الطلاب')
@Controller('students')
export class StudentsController {
  constructor(private s: StudentsService) {}

  @Get() @RequirePermissions('students.view')
  list(@CurrentUser() u: AuthUser, @Query() q: StudentsQuery) { return this.s.list(u, q); }

  /** متاح للإدارة والأستاذ (طلابه) وولي الأمر (أبناؤه) عبر نطاق البيانات */
  @Get(':id')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }

  @Post() @RequirePermissions('students.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: StudentDto) { return this.s.create(u, dto); }

  @Patch(':id') @RequirePermissions('students.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStudentDto) { return this.s.update(u, id, dto); }

  @Post(':id/archive') @HttpCode(200) @RequirePermissions('students.archive')
  archive(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ArchiveDto) { return this.s.archive(u, id, dto); }

  @Post(':id/restore') @HttpCode(200) @RequirePermissions('students.archive')
  restore(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.restore(u, id); }

  @Post(':id/guardians') @RequirePermissions('guardians.manage')
  link(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkGuardianDto) { return this.s.linkGuardian(u, id, dto); }

  @Delete(':id/guardians/:guardianId') @RequirePermissions('guardians.manage')
  unlink(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('guardianId', ParseUUIDPipe) gid: string) { return this.s.unlinkGuardian(u, id, gid); }
}

@Module({ imports: [PeopleModule], controllers: [RegistrationController, StudentsController], providers: [StudentsService, RegistrationService], exports: [StudentsService] })
export class StudentsModule {}
