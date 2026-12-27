import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HomeworkStudentStatus, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';

class HomeworkDto {
  @IsUUID() sectionSubjectId: string;
  @IsString() @IsNotEmpty({ message: 'عنوان الواجب مطلوب' }) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsDateString({}, { message: 'موعد التسليم مطلوب' }) dueDate: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
}
class UpdateHomeworkDto {
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
}
class StatusItem {
  @IsUUID() studentId: string;
  @IsEnum(HomeworkStudentStatus) status: HomeworkStudentStatus;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
class StatusesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => StatusItem) items: StatusItem[];
}
class HomeworkQuery {
  @IsOptional() @IsUUID() sectionSubjectId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsString() when?: 'upcoming' | 'past';
}

const include = {
  sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } },
  teacher: { include: { user: { select: { fullName: true } } } },
  attachments: { select: { id: true, originalName: true, size: true, mimeType: true } },
  _count: { select: { statuses: true } },
} satisfies Prisma.HomeworkInclude;

@Injectable()
export class HomeworkService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  async list(user: AuthUser, q: HomeworkQuery) {
    const where: Prisma.HomeworkWhereInput = {
      ...(q.sectionSubjectId ? { sectionSubjectId: q.sectionSubjectId } : {}),
      ...(q.sectionId ? { sectionSubject: { sectionId: q.sectionId } } : {}),
      ...(q.when === 'upcoming' ? { dueDate: { gte: new Date() } } : q.when === 'past' ? { dueDate: { lt: new Date() } } : {}),
    };
    const year = await this.scope.currentYear();
    if (user.role === 'TEACHER') {
      where.AND = [{ sectionSubjectId: { in: await this.scope.teacherSectionSubjectIds(user.teacherId!) } }];
    } else if (user.role === 'PARENT') {
      let studentIds = await this.scope.parentStudentIds(user.guardianId!);
      if (q.studentId) {
        if (!studentIds.includes(q.studentId)) throw new ForbiddenException(NO_ACCESS);
        studentIds = [q.studentId];
      }
      const enr = await this.prisma.enrollment.findMany({ where: { studentId: { in: studentIds }, yearId: year.id } });
      where.AND = [{ sectionSubject: { sectionId: { in: enr.map((e) => e.sectionId) } } }];
      const items = await this.prisma.homework.findMany({
        where,
        include: { ...include, statuses: { where: { studentId: { in: studentIds } } } },
        orderBy: { dueDate: 'desc' },
        take: 200,
      });
      // ربط كل واجب بالابن المعني
      return items.map((h) => ({
        ...h,
        children: enr.filter((e) => e.sectionId === h.sectionSubject.sectionId).map((e) => ({ studentId: e.studentId, status: h.statuses.find((s) => s.studentId === e.studentId)?.status ?? 'PENDING' })),
        statuses: undefined,
      }));
    } else {
      where.sectionSubject = { ...(where.sectionSubject as object), section: { yearId: year.id } };
    }
    return this.prisma.homework.findMany({ where, include, orderBy: { dueDate: 'desc' }, take: 300 });
  }

  async get(user: AuthUser, id: string) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'read');
    if (user.role === 'PARENT') {
      const kids = await this.scope.parentStudentIds(user.guardianId!);
      const statuses = await this.prisma.homeworkStatus.findMany({ where: { homeworkId: id, studentId: { in: kids } } });
      return { ...h, statuses };
    }
    const [enrollments, statuses] = await Promise.all([
      this.prisma.enrollment.findMany({
        where: { sectionId: h.sectionSubject.sectionId, student: { status: 'ACTIVE' } },
        include: { student: { select: { id: true, fullName: true, studentNumber: true } } },
        orderBy: { student: { fullName: 'asc' } },
      }),
      this.prisma.homeworkStatus.findMany({ where: { homeworkId: id } }),
    ]);
    return { ...h, students: enrollments.map((e) => ({ ...e.student, status: statuses.find((s) => s.studentId === e.studentId)?.status ?? 'PENDING', note: statuses.find((s) => s.studentId === e.studentId)?.note ?? null })) };
  }

  private async attach(tx: Prisma.TransactionClient, user: AuthUser, homeworkId: string, ids?: string[]) {
    if (!ids) return;
    const files = await tx.attachment.findMany({ where: { id: { in: ids } } });
    if (files.some((f) => f.uploadedById !== user.id && user.role !== 'ADMIN')) throw new ForbiddenException('لا يمكنك إرفاق ملفات لم ترفعها');
    if (files.some((f) => f.messageId || (f.homeworkId && f.homeworkId !== homeworkId))) throw new BadRequestException('أحد المرفقات مستخدم مسبقاً');
    await tx.attachment.updateMany({ where: { homeworkId, id: { notIn: ids } }, data: { homeworkId: null } });
    await tx.attachment.updateMany({ where: { id: { in: ids } }, data: { homeworkId } });
  }

  async create(user: AuthUser, dto: HomeworkDto) {
    const ss = await this.scope.assertSectionSubjectAccess(user, dto.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(ss.section.yearId);
    const due = new Date(dto.dueDate);
    const h = await this.prisma.$transaction(async (tx) => {
      const created = await tx.homework.create({
        data: { sectionSubjectId: dto.sectionSubjectId, title: dto.title, description: dto.description, dueDate: due, teacherId: user.teacherId ?? null },
      });
      await this.attach(tx, user, created.id, dto.attachmentIds);
      await this.audit.log({ userId: user.id, action: 'HOMEWORK_CREATED', entity: 'Homework', entityId: created.id, details: { title: dto.title, sectionSubjectId: dto.sectionSubjectId } }, tx);
      return created;
    });
    await this.notify.notify(await this.notify.sectionGuardianUserIds(ss.sectionId), {
      type: 'HOMEWORK_NEW',
      title: `واجب جديد: ${ss.subject.name}`,
      body: `${dto.title} — التسليم ${due.toLocaleDateString('ar-SY')}`,
      link: '/parent/homework',
    });
    return this.prisma.homework.findUnique({ where: { id: h.id }, include });
  }

  async update(user: AuthUser, id: string, dto: UpdateHomeworkDto) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    await this.prisma.$transaction(async (tx) => {
      await tx.homework.update({ where: { id }, data: { title: dto.title, description: dto.description, dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined } });
      await this.attach(tx, user, id, dto.attachmentIds);
      await this.audit.log({ userId: user.id, action: 'HOMEWORK_UPDATED', entity: 'Homework', entityId: id, details: { ...dto } }, tx);
    });
    return this.prisma.homework.findUnique({ where: { id }, include });
  }

  async remove(user: AuthUser, id: string) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    await this.prisma.homework.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'HOMEWORK_DELETED', entity: 'Homework', entityId: id, details: { title: h.title } });
    return { message: 'تم حذف الواجب' };
  }

  async setStatuses(user: AuthUser, id: string, dto: StatusesDto) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } }, statuses: true } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    const enrolled = new Set((await this.prisma.enrollment.findMany({ where: { sectionId: h.sectionSubject.sectionId } })).map((e) => e.studentId));
    if (dto.items.some((i) => !enrolled.has(i.studentId))) throw new BadRequestException('أحد الطلاب غير مسجل في المستوى');
    await this.prisma.$transaction(
      dto.items.map((i) =>
        this.prisma.homeworkStatus.upsert({
          where: { homeworkId_studentId: { homeworkId: id, studentId: i.studentId } },
          update: { status: i.status, note: i.note ?? null },
          create: { homeworkId: id, studentId: i.studentId, status: i.status, note: i.note ?? null },
        }),
      ),
    );
    // إعادة الحفظ لا تكرر إشعار من أُشعر أهله سابقاً
    const missing = dto.items.filter((i) => i.status === 'MISSING' && h.statuses.find((s) => s.studentId === i.studentId)?.status !== 'MISSING').map((i) => i.studentId);
    if (missing.length) {
      await this.notify.notify(await this.notify.guardianUserIds(missing), { type: 'HOMEWORK_MISSING', title: 'واجب غير مسلّم', body: h.title, link: '/parent/homework' });
    }
    await this.audit.log({ userId: user.id, action: 'HOMEWORK_STATUSES_UPDATED', entity: 'Homework', entityId: id, details: { count: dto.items.length } });
    return { message: 'تم حفظ حالة التسليم' };
  }
}

@ApiTags('الواجبات')
@Controller('homework')
export class HomeworkController {
  constructor(private s: HomeworkService) {}

  @Get() @RequirePermissions('homework.view')
  list(@CurrentUser() u: AuthUser, @Query() q: HomeworkQuery) { return this.s.list(u, q); }
  @Get(':id') @RequirePermissions('homework.view')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post() @RequirePermissions('homework.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: HomeworkDto) { return this.s.create(u, dto); }
  @Patch(':id') @RequirePermissions('homework.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHomeworkDto) { return this.s.update(u, id, dto); }
  @Delete(':id') @RequirePermissions('homework.manage')
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Put(':id/statuses') @RequirePermissions('homework.manage')
  statuses(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusesDto) { return this.s.setStatuses(u, id, dto); }
}

@Module({ controllers: [HomeworkController], providers: [HomeworkService] })
export class HomeworkModule {}
