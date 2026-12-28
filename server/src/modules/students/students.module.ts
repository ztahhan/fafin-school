import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Gender, Prisma, StudentStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone } from '../../common/phone';
import { paginate, toDateOnly } from '../../common/utils';

class StudentDto {
  @IsOptional() @IsString() @MaxLength(30) studentNumber?: string;
  @IsString() @IsNotEmpty({ message: 'الاسم الأول مطلوب' }) @MaxLength(50) firstName: string;
  @IsString() @IsNotEmpty({ message: 'اسم الأب مطلوب' }) @MaxLength(50) fatherName: string;
  @IsString() @IsNotEmpty({ message: 'الكنية مطلوبة' }) @MaxLength(50) lastName: string;
  @IsOptional() @IsString() @MaxLength(100) motherName?: string;
  @IsEnum(Gender, { message: 'الجنس مطلوب' }) gender: Gender;
  @IsOptional() @IsDateString() birthDate?: string;
  @IsOptional() @IsString() @MaxLength(100) birthPlace?: string;
  @IsOptional() @IsString() @MaxLength(50) nationality?: string;
  @IsOptional() @IsString() @MaxLength(30) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsString() @MaxLength(1000) healthNotes?: string;
  @IsOptional() @IsDateString() enrollmentDate?: string;
  /** المستوى في السنة الحالية */
  @IsOptional() @IsUUID() sectionId?: string;
}
class UpdateStudentDto {
  @IsOptional() @IsString() @MaxLength(30) studentNumber?: string;
  @IsOptional() @IsString() @MaxLength(50) firstName?: string;
  @IsOptional() @IsString() @MaxLength(50) fatherName?: string;
  @IsOptional() @IsString() @MaxLength(50) lastName?: string;
  @IsOptional() @IsString() @MaxLength(100) motherName?: string;
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  @IsOptional() @IsDateString() birthDate?: string;
  @IsOptional() @IsString() @MaxLength(100) birthPlace?: string;
  @IsOptional() @IsString() @MaxLength(50) nationality?: string;
  @IsOptional() @IsString() @MaxLength(30) nationalId?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsString() @MaxLength(1000) healthNotes?: string;
}
class ArchiveDto {
  @IsIn(['ARCHIVED', 'TRANSFERRED', 'GRADUATED']) status: StudentStatus;
  @IsString() @IsNotEmpty({ message: 'سبب الأرشفة مطلوب' }) @MaxLength(500) reason: string;
}
class LinkGuardianDto {
  @IsUUID() guardianId: string;
  @IsOptional() @IsString() @MaxLength(30) relation?: string;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}
class StudentsQuery {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsEnum(StudentStatus) status?: StudentStatus;
  @IsOptional() @IsString() unassigned?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

@Injectable()
export class StudentsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService) {}

  async list(user: AuthUser, q: StudentsQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const year = await this.prisma.academicYear.findFirst({ where: q.yearId ? { id: q.yearId } : { isCurrent: true } });
    const scopeWhere = await this.scope.studentScopeWhere(user);
    const enrollmentFilter: Prisma.EnrollmentWhereInput = {
      ...(year ? { yearId: year.id } : {}),
      ...(q.sectionId ? { sectionId: q.sectionId } : {}),
      ...(q.gradeLevelId ? { section: { gradeLevelId: q.gradeLevelId } } : {}),
    };
    const where: Prisma.StudentWhereInput = {
      AND: [
        scopeWhere,
        q.status ? { status: q.status } : user.role === 'ADMIN' ? {} : { status: 'ACTIVE' },
        q.search
          ? {
              OR: [
                { fullName: { contains: q.search, mode: 'insensitive' } },
                { studentNumber: { contains: q.search, mode: 'insensitive' } },
              ],
            }
          : {},
        q.sectionId || q.gradeLevelId ? { enrollments: { some: enrollmentFilter } } : {},
        q.unassigned === 'true' && year ? { enrollments: { none: { yearId: year.id } } } : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.student.findMany({
        where,
        skip,
        take,
        orderBy: { fullName: 'asc' },
        select: {
          id: true, studentNumber: true, fullName: true, gender: true, birthDate: true, status: true, phone: true, createdAt: true,
          enrollments: {
            where: year ? { yearId: year.id } : {},
            select: { section: { select: { id: true, name: true, gradeLevel: { select: { name: true, number: true } } } } },
          },
          guardians: { select: { relation: true, guardian: { select: { id: true, user: { select: { fullName: true, phone: true } } } } } },
        },
      }),
      this.prisma.student.count({ where }),
    ]);
    return {
      items: items.map(({ enrollments, ...s }) => ({ ...s, section: enrollments[0]?.section ?? null })),
      total,
      page,
      pageSize,
    };
  }

  async get(user: AuthUser, id: string) {
    await this.scope.assertStudentAccess(user, id);
    const s = await this.prisma.student.findUnique({
      where: { id },
      include: {
        enrollments: { include: { year: true, section: { include: { gradeLevel: true } } }, orderBy: { year: { startDate: 'desc' } } },
        guardians: {
          include: { guardian: { include: { user: { select: { id: true, fullName: true, phone: true, email: true } } } } },
        },
      },
    });
    if (!s) throw new NotFoundException('الطالب غير موجود');
    // الأستاذ وولي الأمر لا يحتاجان الرقم الوطني
    if (user.role !== 'ADMIN') return { ...s, nationalId: undefined };
    // مدير يعرض الطلاب ولا يديرهم (المالية والدعم): بلا هوية ولا ملاحظات صحية
    if (!user.permissions.includes('students.manage')) return { ...s, nationalId: undefined, healthNotes: undefined };
    return s;
  }

  private async nextStudentNumber(tx: Prisma.TransactionClient) {
    const year = new Date().getFullYear();
    // رقم كُتب يدوياً مثل 2026-A لا يدخل في التسلسل
    const used = await tx.student.findMany({ where: { studentNumber: { startsWith: `${year}` } }, select: { studentNumber: true } });
    const seq = Math.max(0, ...used.map((s) => s.studentNumber.slice(4)).filter((n) => /^\d{4,6}$/.test(n)).map(Number)) + 1;
    return `${year}${String(seq).padStart(4, '0')}`;
  }

  async create(actor: AuthUser, dto: StudentDto) {
    return this.prisma.$transaction(async (tx) => {
      const studentNumber = dto.studentNumber?.trim() || (await this.nextStudentNumber(tx));
      if (await tx.student.findUnique({ where: { studentNumber } })) throw new ConflictException('رقم الطالب مستخدم مسبقاً');
      const { sectionId, ...rest } = dto;
      const student = await tx.student.create({
        data: {
          ...rest,
          studentNumber,
          fullName: `${dto.firstName} ${dto.fatherName} ${dto.lastName}`.replace(/\s+/g, ' ').trim(),
          birthDate: dto.birthDate ? toDateOnly(dto.birthDate) : undefined,
          enrollmentDate: dto.enrollmentDate ? toDateOnly(dto.enrollmentDate) : undefined,
        },
      });
      if (sectionId) {
        const section = await tx.section.findUnique({ where: { id: sectionId }, include: { year: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } });
        if (!section) throw new BadRequestException('المستوى غير موجود');
        if (section.year.status === 'ARCHIVED') throw new BadRequestException('لا يمكن التسجيل في سنة مؤرشفة');
        if (section._count.enrollments >= section.capacity) throw new BadRequestException(`المستوى ممتلئ (${section.capacity} طالباً)`);
        await tx.enrollment.create({ data: { studentId: student.id, sectionId, yearId: section.yearId } });
      }
      await this.audit.log({ userId: actor.id, action: 'STUDENT_CREATED', entity: 'Student', entityId: student.id, details: { studentNumber, fullName: student.fullName, sectionId } }, tx);
      return student;
    });
  }

  async update(actor: AuthUser, id: string, dto: UpdateStudentDto) {
    const s = await this.prisma.student.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('الطالب غير موجود');
    if (dto.studentNumber && dto.studentNumber !== s.studentNumber) {
      if (await this.prisma.student.findUnique({ where: { studentNumber: dto.studentNumber } })) throw new ConflictException('رقم الطالب مستخدم مسبقاً');
    }
    const first = dto.firstName ?? s.firstName;
    const father = dto.fatherName ?? s.fatherName;
    const last = dto.lastName ?? s.lastName;
    const updated = await this.prisma.student.update({
      where: { id },
      data: { ...dto, birthDate: dto.birthDate ? toDateOnly(dto.birthDate) : dto.birthDate, fullName: `${first} ${father} ${last}`.replace(/\s+/g, ' ').trim() },
    });
    await this.audit.log({ userId: actor.id, action: 'STUDENT_UPDATED', entity: 'Student', entityId: id, details: { ...dto } });
    return updated;
  }

  /** الأرشفة لا تحذف أي بيانات: تبقى العلامات والحضور محفوظة */
  async archive(actor: AuthUser, id: string, dto: ArchiveDto) {
    const s = await this.prisma.student.update({ where: { id }, data: { status: dto.status, archivedAt: new Date(), archiveReason: dto.reason } });
    await this.audit.log({ userId: actor.id, action: 'STUDENT_ARCHIVED', entity: 'Student', entityId: id, details: { ...dto } });
    return s;
  }

  async restore(actor: AuthUser, id: string) {
    const s = await this.prisma.student.update({ where: { id }, data: { status: 'ACTIVE', archivedAt: null, archiveReason: null } });
    await this.audit.log({ userId: actor.id, action: 'STUDENT_RESTORED', entity: 'Student', entityId: id });
    return s;
  }

  async linkGuardian(actor: AuthUser, studentId: string, dto: LinkGuardianDto) {
    const r = await this.prisma.studentGuardian.upsert({
      where: { studentId_guardianId: { studentId, guardianId: dto.guardianId } },
      update: { relation: dto.relation ?? undefined, isPrimary: dto.isPrimary ?? undefined },
      create: { studentId, guardianId: dto.guardianId, relation: dto.relation ?? 'ولي أمر', isPrimary: dto.isPrimary ?? false },
    });
    await this.audit.log({ userId: actor.id, action: 'GUARDIAN_LINKED', entity: 'Student', entityId: studentId, details: { ...dto } });
    return r;
  }

  async unlinkGuardian(actor: AuthUser, studentId: string, guardianId: string) {
    await this.prisma.studentGuardian.delete({ where: { studentId_guardianId: { studentId, guardianId } } });
    await this.audit.log({ userId: actor.id, action: 'GUARDIAN_UNLINKED', entity: 'Student', entityId: studentId, details: { guardianId } });
    return { message: 'تم فك الارتباط' };
  }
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

@Module({ controllers: [StudentsController], providers: [StudentsService] })
export class StudentsModule {}
