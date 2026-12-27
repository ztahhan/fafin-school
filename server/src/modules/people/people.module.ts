import { Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEmail, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone, phoneSearch } from '../../common/phone';
import { paginate, toDateOnly } from '../../common/utils';
import { UsersService } from '../users/users.service';

// ------------------------------------------------------------- DTOs
class TeacherDto {
  @IsString() @IsNotEmpty({ message: 'اسم الأستاذ مطلوب' }) @MaxLength(150) fullName: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) email?: string;
  @IsOptional() @IsString() @MaxLength(30) employeeNumber?: string;
  @IsOptional() @IsString() @MaxLength(100) specialization?: string;
  @IsOptional() @IsString() @MaxLength(100) qualification?: string;
  @IsOptional() @IsDateString() hireDate?: string;
}
class UpdateTeacherDto {
  @IsOptional() @IsString() @MaxLength(150) fullName?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(30) employeeNumber?: string;
  @IsOptional() @IsString() @MaxLength(100) specialization?: string;
  @IsOptional() @IsString() @MaxLength(100) qualification?: string;
  @IsOptional() @IsDateString() hireDate?: string;
}
class ChildLink {
  @IsUUID() studentId: string;
  @IsOptional() @IsString() @MaxLength(30) relation?: string;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}
class GuardianDto {
  @IsString() @IsNotEmpty({ message: 'اسم ولي الأمر مطلوب' }) @MaxLength(150) fullName: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) email?: string;
  @IsOptional() @IsString() @MaxLength(30) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(100) occupation?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => ChildLink) children?: ChildLink[];
}
class UpdateGuardianDto {
  @IsOptional() @IsString() @MaxLength(150) fullName?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail() email?: string;
  @IsOptional() @IsString() @MaxLength(30) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(100) occupation?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
}

const userSel = { select: { id: true, username: true, fullName: true, phone: true, email: true, isActive: true, lastLoginAt: true } } as const;

@Injectable()
export class PeopleService {
  constructor(private prisma: PrismaService, private audit: AuditService, private users: UsersService, private scope: ScopeService) {}

  // ------------------------------------------------------- الأساتذة
  async teachers(q: { search?: string; archived?: string }) {
    const yearId = await this.scope.resolveYearId().catch(() => undefined);
    return this.prisma.teacher.findMany({
      where: {
        archivedAt: q.archived === 'true' ? { not: null } : null,
        ...(q.search ? { user: { fullName: { contains: q.search, mode: 'insensitive' } } } : {}),
      },
      include: {
        user: userSel,
        assignments: {
          where: yearId ? { sectionSubject: { section: { yearId } } } : {},
          include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } } },
        },
      },
      orderBy: { user: { fullName: 'asc' } },
    });
  }

  async teacher(id: string) {
    const t = await this.prisma.teacher.findUnique({
      where: { id },
      include: {
        user: userSel,
        homeroomSections: { include: { gradeLevel: true, year: true } },
        assignments: { include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true, year: true } } } } } },
        _count: { select: { timetable: true, assessments: true, homework: true } },
      },
    });
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    return t;
  }

  async createTeacher(actor: AuthUser, dto: TeacherDto) {
    return this.prisma.$transaction(async (tx) => {
      if (dto.employeeNumber && (await tx.teacher.findUnique({ where: { employeeNumber: dto.employeeNumber } }))) {
        throw new ConflictException('الرقم الوظيفي مستخدم مسبقاً');
      }
      const { user, tempPassword } = await this.users.createAccount(tx, { ...dto, role: 'TEACHER' });
      const teacher = await tx.teacher.create({
        data: {
          userId: user.id,
          employeeNumber: dto.employeeNumber || null,
          specialization: dto.specialization,
          qualification: dto.qualification,
          hireDate: dto.hireDate ? toDateOnly(dto.hireDate) : null,
        },
      });
      await this.audit.log({ userId: actor.id, action: 'TEACHER_CREATED', entity: 'Teacher', entityId: teacher.id, details: { fullName: dto.fullName, username: user.username } }, tx);
      return { teacher, user, credentials: { username: user.username, tempPassword } };
    });
  }

  async updateTeacher(actor: AuthUser, id: string, dto: UpdateTeacherDto) {
    const t = await this.prisma.teacher.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    if (dto.employeeNumber && dto.employeeNumber !== t.employeeNumber && (await this.prisma.teacher.findUnique({ where: { employeeNumber: dto.employeeNumber } }))) {
      throw new ConflictException('الرقم الوظيفي مستخدم مسبقاً');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: t.userId }, data: { fullName: dto.fullName?.trim() || undefined, phone: dto.phone, email: dto.email } }),
      this.prisma.teacher.update({
        where: { id },
        data: { employeeNumber: dto.employeeNumber, specialization: dto.specialization, qualification: dto.qualification, hireDate: dto.hireDate ? toDateOnly(dto.hireDate) : dto.hireDate },
      }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'TEACHER_UPDATED', entity: 'Teacher', entityId: id, details: { ...dto } });
    return this.teacher(id);
  }

  async archiveTeacher(actor: AuthUser, id: string, archive: boolean) {
    const t = await this.prisma.teacher.findUnique({ where: { id } });
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    await this.prisma.$transaction([
      this.prisma.teacher.update({ where: { id }, data: { archivedAt: archive ? new Date() : null } }),
      this.prisma.user.update({ where: { id: t.userId }, data: { isActive: !archive, ...(archive ? { tokenVersion: { increment: 1 } } : {}) } }),
    ]);
    await this.audit.log({ userId: actor.id, action: archive ? 'TEACHER_ARCHIVED' : 'TEACHER_RESTORED', entity: 'Teacher', entityId: id });
    return { message: archive ? 'تمت أرشفة الأستاذ وإيقاف حسابه مع الاحتفاظ بكل بياناته' : 'تمت استعادة الأستاذ وتفعيل حسابه' };
  }

  /** المواد والمستويات المسندة للأستاذ الحالي */
  async myTeaching(user: AuthUser) {
    const yearId = await this.scope.resolveYearId();
    const ss = await this.prisma.sectionSubject.findMany({
      where: { assignments: { some: { teacherId: user.teacherId } }, section: { yearId } },
      include: { subject: true, section: { include: { gradeLevel: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } },
      orderBy: [{ section: { gradeLevel: { number: 'asc' } } }, { section: { name: 'asc' } }],
    });
    const homeroom = await this.prisma.section.findMany({ where: { homeroomTeacherId: user.teacherId, yearId }, include: { gradeLevel: true } });
    return { sectionSubjects: ss, homeroom };
  }

  // ------------------------------------------------------- أولياء الأمور
  async guardians(q: { search?: string; page?: string; pageSize?: string }) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const where: Prisma.GuardianWhereInput = q.search
      ? {
          OR: [
            { user: { fullName: { contains: q.search, mode: 'insensitive' } } },
            ...(phoneSearch(q.search) ? [{ user: { phone: { contains: phoneSearch(q.search) } } }] : []),
            { students: { some: { student: { fullName: { contains: q.search, mode: 'insensitive' } } } } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      this.prisma.guardian.findMany({
        where,
        skip,
        take,
        include: { user: userSel, students: { include: { student: { select: { id: true, fullName: true, studentNumber: true, status: true } } } } },
        orderBy: { user: { fullName: 'asc' } },
      }),
      this.prisma.guardian.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async guardian(id: string) {
    const g = await this.prisma.guardian.findUnique({
      where: { id },
      include: { user: userSel, students: { include: { student: { select: { id: true, fullName: true, studentNumber: true, status: true } } } } },
    });
    if (!g) throw new NotFoundException('ولي الأمر غير موجود');
    return g;
  }

  async createGuardian(actor: AuthUser, dto: GuardianDto) {
    return this.prisma.$transaction(async (tx) => {
      const { user, tempPassword } = await this.users.createAccount(tx, { ...dto, role: 'PARENT' });
      const g = await tx.guardian.create({
        data: {
          userId: user.id,
          nationalId: dto.nationalId,
          occupation: dto.occupation,
          address: dto.address,
          students: dto.children?.length
            ? { create: dto.children.map((c) => ({ studentId: c.studentId, relation: c.relation ?? 'ولي أمر', isPrimary: c.isPrimary ?? false })) }
            : undefined,
        },
      });
      await this.audit.log({ userId: actor.id, action: 'GUARDIAN_CREATED', entity: 'Guardian', entityId: g.id, details: { fullName: dto.fullName, username: user.username, children: dto.children } }, tx);
      return { guardian: g, user, credentials: { username: user.username, tempPassword } };
    });
  }

  async updateGuardian(actor: AuthUser, id: string, dto: UpdateGuardianDto) {
    const g = await this.prisma.guardian.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('ولي الأمر غير موجود');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: g.userId }, data: { fullName: dto.fullName?.trim() || undefined, phone: dto.phone, email: dto.email } }),
      this.prisma.guardian.update({ where: { id }, data: { nationalId: dto.nationalId, occupation: dto.occupation, address: dto.address } }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'GUARDIAN_UPDATED', entity: 'Guardian', entityId: id, details: { ...dto } });
    return this.guardian(id);
  }

  async linkChild(actor: AuthUser, guardianId: string, dto: ChildLink) {
    const r = await this.prisma.studentGuardian.upsert({
      where: { studentId_guardianId: { studentId: dto.studentId, guardianId } },
      update: { relation: dto.relation, isPrimary: dto.isPrimary },
      create: { studentId: dto.studentId, guardianId, relation: dto.relation ?? 'ولي أمر', isPrimary: dto.isPrimary ?? false },
    });
    await this.audit.log({ userId: actor.id, action: 'GUARDIAN_LINKED', entity: 'Guardian', entityId: guardianId, details: { ...dto } });
    return r;
  }

  async unlinkChild(actor: AuthUser, guardianId: string, studentId: string) {
    await this.prisma.studentGuardian.delete({ where: { studentId_guardianId: { studentId, guardianId } } });
    await this.audit.log({ userId: actor.id, action: 'GUARDIAN_UNLINKED', entity: 'Guardian', entityId: guardianId, details: { studentId } });
    return { message: 'تم فك ارتباط الطالب بولي الأمر' };
  }

  /** أبناء ولي الأمر الحالي مع مستوياتهم */
  async myChildren(user: AuthUser) {
    const yearId = await this.scope.resolveYearId().catch(() => undefined);
    const rows = await this.prisma.studentGuardian.findMany({
      where: { guardianId: user.guardianId, student: { status: { not: 'ARCHIVED' } } },
      include: {
        student: {
          select: {
            id: true, fullName: true, studentNumber: true, gender: true, birthDate: true, status: true,
            enrollments: { where: yearId ? { yearId } : {}, include: { section: { include: { gradeLevel: true, homeroomTeacher: { include: { user: { select: { fullName: true } } } } } } } },
          },
        },
      },
    });
    return rows.map((r) => ({ relation: r.relation, ...r.student, section: r.student.enrollments[0]?.section ?? null, enrollments: undefined }));
  }
}

@ApiTags('الأساتذة وأولياء الأمور')
@Controller()
export class PeopleController {
  constructor(private s: PeopleService) {}

  @Get('teachers') @RequirePermissions('teachers.view')
  teachers(@Query('search') search?: string, @Query('archived') archived?: string) { return this.s.teachers({ search, archived }); }
  @Get('teachers/:id') @RequirePermissions('teachers.view')
  teacher(@Param('id', ParseUUIDPipe) id: string) { return this.s.teacher(id); }
  @Post('teachers') @RequirePermissions('teachers.manage')
  createTeacher(@CurrentUser() u: AuthUser, @Body() dto: TeacherDto) { return this.s.createTeacher(u, dto); }
  @Patch('teachers/:id') @RequirePermissions('teachers.manage')
  updateTeacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTeacherDto) { return this.s.updateTeacher(u, id, dto); }
  @Post('teachers/:id/archive') @HttpCode(200) @RequirePermissions('teachers.manage')
  archiveTeacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.archiveTeacher(u, id, true); }
  @Post('teachers/:id/restore') @HttpCode(200) @RequirePermissions('teachers.manage')
  restoreTeacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.archiveTeacher(u, id, false); }

  @Get('my/teaching') @Roles('TEACHER')
  myTeaching(@CurrentUser() u: AuthUser) { return this.s.myTeaching(u); }

  @Get('guardians') @RequirePermissions('guardians.view')
  guardians(@Query('search') search?: string, @Query('page') page?: string, @Query('pageSize') pageSize?: string) { return this.s.guardians({ search, page, pageSize }); }
  @Get('guardians/:id') @RequirePermissions('guardians.view')
  guardian(@Param('id', ParseUUIDPipe) id: string) { return this.s.guardian(id); }
  @Post('guardians') @RequirePermissions('guardians.manage')
  createGuardian(@CurrentUser() u: AuthUser, @Body() dto: GuardianDto) { return this.s.createGuardian(u, dto); }
  @Patch('guardians/:id') @RequirePermissions('guardians.manage')
  updateGuardian(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateGuardianDto) { return this.s.updateGuardian(u, id, dto); }
  @Post('guardians/:id/students') @RequirePermissions('guardians.manage')
  link(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ChildLink) { return this.s.linkChild(u, id, dto); }
  @Delete('guardians/:id/students/:studentId') @RequirePermissions('guardians.manage')
  unlink(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('studentId', ParseUUIDPipe) sid: string) { return this.s.unlinkChild(u, id, sid); }

  @Get('my/children') @Roles('PARENT')
  myChildren(@CurrentUser() u: AuthUser) { return this.s.myChildren(u); }
}

@Module({ controllers: [PeopleController], providers: [PeopleService] })
export class PeopleModule {}
