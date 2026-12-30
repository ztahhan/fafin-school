import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsIn, Matches, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { ScheduleService } from '../schedule/schedule.service';
import { NotifyService } from '../../core/notify.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { DAY_NAMES } from '../../common/utils';
import { groupName, planOf, schoolAge } from '../../core/levels';
import { assertAge } from './enrol-rules';

// ------------------------------------------------------------------ DTOs
class SubjectDto {
  @IsString() @IsNotEmpty({ message: 'اسم المادة مطلوب' }) @MaxLength(100) name: string;
  @IsString() @IsNotEmpty({ message: 'رمز المادة مطلوب' }) @MaxLength(20) code: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsInt() @Min(0) @Max(100) requiredTeachers?: number | null;
}
class UpdateSubjectDto {
  @IsOptional() @IsString() @MaxLength(100) name?: string;
  @IsOptional() @IsString() @MaxLength(20) code?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(100) requiredTeachers?: number | null;
}
class LinkTeachersDto {
  @IsArray() @IsUUID('all', { each: true }) teacherIds: string[];
}
class LinkSubjectsDto {
  @IsArray() @IsUUID('all', { each: true }) subjectIds: string[];
}
class CurriculumItem {
  @IsUUID() subjectId: string;
  @IsInt() @Min(0) @Max(20) weeklyPeriods: number;
  @IsNumber() @Min(0) @Max(10) coefficient: number;
  @IsOptional() @IsInt() @Min(10) @Max(180) minutes?: number | null;
}
class CurriculumDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => CurriculumItem) items: CurriculumItem[];
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
class UpdateSectionDto {
  @IsOptional() @IsString() @MaxLength(30) name?: string;
  @IsOptional() @IsIn(['MORNING', 'EVENING']) shift?: string | null;
  @IsOptional() @Matches(TIME, { message: 'صيغة الوقت HH:MM' }) startTime?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true }) weekdays?: number[];
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(1) @Max(1000) capacity?: number;
  @IsOptional() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsUUID() homeroomTeacherId?: string | null;
}
class CreateSectionDto extends UpdateSectionDto {
  @IsUUID() gradeLevelId: string;
  @IsString() @IsNotEmpty({ message: 'اسم الشعبة مطلوب' }) @MaxLength(30) declare name: string;
  @IsOptional() @IsUUID() yearId?: string;
}
class SectionSubjectDto {
  @IsUUID() subjectId: string;
  @IsOptional() @IsInt() @Min(0) @Max(20) weeklyPeriods?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10) coefficient?: number;
}
class UpdateSectionSubjectDto {
  @IsOptional() @IsInt() @Min(0) @Max(20) weeklyPeriods?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(10) coefficient?: number;
}
class EnrollDto {
  @IsArray() @ArrayNotEmpty() @IsUUID('all', { each: true }) studentIds: string[];
  @IsUUID() sectionId: string;
  /** تسجيل مقصود في صف لا يناسب العمر */
  @IsOptional() @IsBoolean() allowAgeMismatch?: boolean;
}
class AssignmentDto {
  @IsUUID() teacherId: string;
  @IsUUID() sectionSubjectId: string;
}
/** توزيع المهام: إسناد معلم لمادة أو أكثر في صف أو أكثر دفعة واحدة */
class BulkAssignDto {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsArray() @IsString({ each: true }) stages?: string[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر صف واحداً على الأقل' }) @IsUUID('all', { each: true }) gradeLevelIds: string[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر صف واحداً على الأقل' }) @IsUUID('all', { each: true }) sectionIds: string[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر مادة واحدة على الأقل' }) @IsUUID('all', { each: true }) subjectIds: string[];
  /** إضافة المادة إلى الصف إن لم تكن مقررة فيها (وإلا تُتخطّى) */
  @IsOptional() @IsBoolean() addMissingSubjects?: boolean;
}
/** تعديل إسناد: نقله إلى معلم آخر أو إلى مادة/صف آخر */
class UpdateAssignmentDto {
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() sectionSubjectId?: string;
}
class SubjectGradesDto {
  @IsArray() @IsUUID('all', { each: true }) gradeLevelIds: string[];
}
class SectionsQuery {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
}
class AssignmentsQuery {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsString() @MaxLength(50) stage?: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

@Injectable()
export class ClassesService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService, private schedule: ScheduleService) {}

  // ---------------------------------------------------- الصفوف
  async gradeLevels(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId).catch(() => undefined);
    const levels = await this.prisma.gradeLevel.findMany({
      orderBy: { number: 'asc' },
      include: {
        learningLevel: { select: { age: true, isOpen: true, isActive: true, stage: { select: { name: true } } } },
        subjects: { include: { subject: true }, orderBy: { subject: { name: 'asc' } } },
        sections: { where: yid ? { yearId: yid } : { id: '__none__' }, orderBy: [{ startTime: 'asc' }, { name: 'asc' }], include: { homeroomTeacher: { select: { user: { select: { fullName: true } } } }, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } },
      },
    });
    return levels.map(({ learningLevel, ...l }) => ({ ...l, age: learningLevel?.age ?? null, isOpen: !!learningLevel?.isOpen && learningLevel.isActive, stageLabel: learningLevel?.stage.name ?? l.stage }));
  }

  /** يطبّق خطة المواد على السنة الحالية: يضيف الناقص، ويزيل ما خرج من الخطة إن لم تكن له بيانات. يعيد ما تعذّرت إزالته */
  private async applyPlan(scope: { subjectId?: string; gradeLevelId?: string }) {
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true, status: { not: 'ARCHIVED' } } });
    if (!year) return [];
    const groups = await this.prisma.section.findMany({
      where: { yearId: year.id, gradeLevelId: scope.gradeLevelId },
      include: { gradeLevel: { include: { subjects: { where: { subjectId: scope.subjectId } } } }, subjects: { where: { subjectId: scope.subjectId }, include: { subject: true, _count: { select: { assessments: true, homework: true, attendance: true } } } } },
    });
    const kept: string[] = [];
    for (const g of groups) {
      const plan = g.gradeLevel.subjects;
      await this.prisma.sectionSubject.createMany({ data: plan.filter((p) => !g.subjects.some((s) => s.subjectId === p.subjectId)).map((p) => ({ sectionId: g.id, subjectId: p.subjectId, weeklyPeriods: p.weeklyPeriods, coefficient: p.coefficient })) });
      // حفظ خطة صف كاملة يغيّر الحصص والمعاملات أيضاً
      if (scope.gradeLevelId) for (const p of plan) await this.prisma.sectionSubject.updateMany({ where: { sectionId: g.id, subjectId: p.subjectId }, data: { weeklyPeriods: p.weeklyPeriods, coefficient: p.coefficient } });
      for (const s of g.subjects.filter((x) => !plan.some((p) => p.subjectId === x.subjectId))) {
        if (s._count.assessments || s._count.homework || s._count.attendance) kept.push(scope.subjectId ? groupName(g) : s.subject.name);
        else await this.prisma.sectionSubject.delete({ where: { id: s.id } });
      }
    }
    return kept;
  }

  async setCurriculum(actor: AuthUser, gradeLevelId: string, dto: CurriculumDto) {
    const ids = dto.items.map((i) => i.subjectId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('توجد مواد مكررة');
    await this.prisma.$transaction([
      this.prisma.gradeSubject.deleteMany({ where: { gradeLevelId, subjectId: { notIn: ids } } }),
      ...dto.items.map((i) =>
        this.prisma.gradeSubject.upsert({
          where: { gradeLevelId_subjectId: { gradeLevelId, subjectId: i.subjectId } },
          update: { weeklyPeriods: i.weeklyPeriods, coefficient: i.coefficient, minutes: i.minutes },
          create: { gradeLevelId, ...i },
        }),
      ),
    ]);
    await this.applyPlan({ gradeLevelId });
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'CURRICULUM_UPDATED', entity: 'GradeLevel', entityId: gradeLevelId, details: { items: dto.items } });
    return this.prisma.gradeSubject.findMany({ where: { gradeLevelId }, include: { subject: true } });
  }

  // ---------------------------------------------------- المواد
  async subjects(all?: boolean, yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId).catch(() => undefined);
    const list = await this.prisma.subject.findMany({
      where: all ? {} : { isActive: true },
      orderBy: { name: 'asc' },
      include: {
        _count: { select: { sectionSubjects: true, gradeSubjects: true } },
        teachers: { include: { teacher: { select: { id: true, archivedAt: true, user: { select: { fullName: true } } } } }, orderBy: { teacher: { user: { fullName: 'asc' } } } },
      },
    });
    const ss = yid
      ? await this.prisma.sectionSubject.findMany({
          where: { section: { yearId: yid } },
          select: { subjectId: true, weeklyPeriods: true, assignments: { select: { teacherId: true } } },
        })
      : [];
    return list.map((s) => {
      const mine = ss.filter((x) => x.subjectId === s.id);
      const assigned = new Set(mine.flatMap((x) => x.assignments.map((a) => a.teacherId)));
      const activeLinked = s.teachers.filter((t) => !t.teacher.archivedAt).length;
      return {
        ...s,
        stats: {
          sections: mine.length,
          covered: mine.filter((x) => x.assignments.length > 0).length,
          weeklyPeriods: mine.reduce((a, x) => a + x.weeklyPeriods, 0),
          linkedTeachers: activeLinked,
          assignedTeachers: assigned.size,
          shortage: s.requiredTeachers != null ? Math.max(0, s.requiredTeachers - activeLinked) : 0,
        },
      };
    });
  }

  /** تحديد المعلمين المعتمدين لمادة (معلم أو أكثر) */
  async setSubjectTeachers(actor: AuthUser, subjectId: string, dto: LinkTeachersDto) {
    const subject = await this.prisma.subject.findUnique({ where: { id: subjectId }, include: { teachers: true } });
    if (!subject) throw new NotFoundException('المادة غير موجودة');
    const ids = [...new Set(dto.teacherIds)];
    const found = await this.prisma.teacher.findMany({ where: { id: { in: ids } }, select: { id: true, archivedAt: true } });
    if (found.length !== ids.length) throw new BadRequestException('بعض المعلمين غير موجودين');
    const current = new Set(subject.teachers.map((t) => t.teacherId));
    const added = ids.filter((id) => !current.has(id));
    if (found.some((t) => t.archivedAt && added.includes(t.id))) throw new BadRequestException('لا يمكن ربط معلم مؤرشف بمادة');
    const removed = [...current].filter((id) => !ids.includes(id));
    await this.assertNoActiveAssignments(removed.map((teacherId) => ({ teacherId, subjectId })));
    await this.prisma.$transaction([
      this.prisma.teacherSubject.deleteMany({ where: { subjectId, teacherId: { in: removed } } }),
      this.prisma.teacherSubject.createMany({ data: added.map((teacherId) => ({ teacherId, subjectId })), skipDuplicates: true }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_TEACHERS_UPDATED', entity: 'Subject', entityId: subjectId, details: { added, removed } });
    return { message: `تم تحديث معلمي ${subject.name}: ${ids.length} معلم`, added: added.length, removed: removed.length };
  }

  async teacherSubjects(teacherId: string) {
    const rows = await this.prisma.teacherSubject.findMany({ where: { teacherId }, include: { subject: true }, orderBy: { subject: { name: 'asc' } } });
    return rows.map((r) => r.subject);
  }

  /** تحديد المواد التي يدرّسها معلم */
  async setTeacherSubjects(actor: AuthUser, teacherId: string, dto: LinkSubjectsDto) {
    const teacher = await this.prisma.teacher.findUnique({ where: { id: teacherId }, include: { subjects: true } });
    if (!teacher) throw new NotFoundException('المعلم غير موجود');
    const ids = [...new Set(dto.subjectIds)];
    if ((await this.prisma.subject.count({ where: { id: { in: ids } } })) !== ids.length) throw new BadRequestException('بعض المواد غير موجودة');
    const current = new Set(teacher.subjects.map((s) => s.subjectId));
    const added = ids.filter((id) => !current.has(id));
    if (added.length && teacher.archivedAt) throw new BadRequestException('لا يمكن ربط معلم مؤرشف بمادة');
    const removed = [...current].filter((id) => !ids.includes(id));
    await this.assertNoActiveAssignments(removed.map((subjectId) => ({ teacherId, subjectId })));
    await this.prisma.$transaction([
      this.prisma.teacherSubject.deleteMany({ where: { teacherId, subjectId: { in: removed } } }),
      this.prisma.teacherSubject.createMany({ data: added.map((subjectId) => ({ teacherId, subjectId })), skipDuplicates: true }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'TEACHER_SUBJECTS_UPDATED', entity: 'Teacher', entityId: teacherId, details: { added, removed } });
    return { message: 'تم تحديث مواد المعلم', added: added.length, removed: removed.length };
  }

  /** لا يُلغى اعتماد معلم لمادة ما دام مسنداً لها في سنة غير مؤرشفة */
  private async assertNoActiveAssignments(pairs: { teacherId: string; subjectId: string }[]) {
    if (!pairs.length) return;
    const rows = await this.prisma.teachingAssignment.findMany({
      where: { OR: pairs.map((p) => ({ teacherId: p.teacherId, sectionSubject: { subjectId: p.subjectId } })), sectionSubject: { section: { year: { status: { not: 'ARCHIVED' } } } } },
      include: { teacher: { include: { user: { select: { fullName: true } } } }, sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } } },
      take: 5,
    });
    if (rows.length) {
      const list = rows.map((r) => `${r.teacher.user.fullName} — ${r.sectionSubject.subject.name} (${groupName(r.sectionSubject.section)})`);
      throw new ConflictException(`لا يمكن إلغاء الربط لوجود إسناد قائم: ${list.join('؛ ')}. ألغِ الإسناد من صفحة توزيع الأساتذة أولاً`);
    }
  }

  // ---------------------------------------------------- ملخص التوزيع (الصفوف والمواد والمعلمين)
  async staffing(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId);
    const [grades, subjects, teachers] = await Promise.all([
      this.prisma.gradeLevel.findMany({
        orderBy: { number: 'asc' },
        include: { sections: { where: { yearId: yid }, select: { id: true, name: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } },
      }),
      this.subjects(false, yid),
      this.prisma.teacher.findMany({
        where: { archivedAt: null },
        include: {
          user: { select: { fullName: true } },
          subjects: { include: { subject: { select: { id: true, name: true, code: true } } } },
          assignments: { where: { sectionSubject: { section: { yearId: yid } } }, select: { sectionSubject: { select: { weeklyPeriods: true, sectionId: true } } } },
          _count: { select: { timetable: { where: { yearId: yid } } } },
        },
        orderBy: { user: { fullName: 'asc' } },
      }),
    ]);
    const sectionsTotal = grades.reduce((a, g) => a + g.sections.length, 0);
    const ssTotal = subjects.reduce((a, s) => a + s.stats.sections, 0);
    const covered = subjects.reduce((a, s) => a + s.stats.covered, 0);
    return {
      totals: {
        gradeLevels: grades.length,
        sections: sectionsTotal,
        subjects: subjects.length,
        teachers: teachers.length,
        sectionSubjects: ssTotal,
        uncovered: ssTotal - covered,
        subjectsShort: subjects.filter((s) => s.stats.shortage > 0).length,
        teachersWithoutSubjects: teachers.filter((t) => !t.subjects.length).length,
      },
      grades: grades.map((g) => ({ id: g.id, number: g.number, name: g.name, stage: g.stage, sectionId: g.sections[0]?.id ?? null, sections: g.sections.map((s) => ({ id: s.id, name: s.name, students: s._count.enrollments })), students: g.sections.reduce((a, s) => a + s._count.enrollments, 0) })),
      subjects: subjects.map((s) => ({ id: s.id, name: s.name, code: s.code, requiredTeachers: s.requiredTeachers, ...s.stats })),
      teachers: teachers.map((t) => ({
        id: t.id,
        fullName: t.user.fullName,
        subjects: t.subjects.map((x) => x.subject),
        assignments: t.assignments.length,
        sections: new Set(t.assignments.map((a) => a.sectionSubject.sectionId)).size,
        plannedPeriods: t.assignments.reduce((a, x) => a + x.sectionSubject.weeklyPeriods, 0),
        scheduledPeriods: t._count.timetable,
      })),
    };
  }

  async createSubject(actor: AuthUser, dto: SubjectDto) {
    const code = dto.code.trim().toUpperCase();
    if (await this.prisma.subject.findUnique({ where: { code } })) throw new ConflictException('رمز المادة مستخدم مسبقاً');
    const s = await this.prisma.subject.create({ data: { ...dto, code } });
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_CREATED', entity: 'Subject', entityId: s.id, details: { ...dto } });
    return s;
  }

  async updateSubject(actor: AuthUser, id: string, dto: UpdateSubjectDto) {
    const code = dto.code?.trim().toUpperCase();
    if (code) {
      const ex = await this.prisma.subject.findUnique({ where: { code } });
      if (ex && ex.id !== id) throw new ConflictException('رمز المادة مستخدم مسبقاً');
    }
    const s = await this.prisma.subject.update({ where: { id }, data: { ...dto, code } });
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_UPDATED', entity: 'Subject', entityId: id, details: { ...dto } });
    return s;
  }

  async deleteSubject(actor: AuthUser, id: string) {
    const used = await this.prisma.sectionSubject.count({ where: { subjectId: id } });
    if (used) {
      await this.prisma.subject.update({ where: { id }, data: { isActive: false } });
      await this.audit.log({ userId: actor.id, action: 'SUBJECT_DEACTIVATED', entity: 'Subject', entityId: id });
      return { message: 'المادة مستخدمة في صفوف سابقة، لذلك تم إيقافها بدلاً من حذفها حفاظاً على البيانات' };
    }
    await this.prisma.subject.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_DELETED', entity: 'Subject', entityId: id });
    return { message: 'تم حذف المادة' };
  }

  // ---------------------------------------------------- الصفوف
  async sections(user: AuthUser, q: SectionsQuery) {
    const yearId = await this.scope.resolveYearId(q.yearId);
    let restrict: string[] | undefined;
    if (user.role === 'TEACHER') restrict = await this.scope.teacherSectionIds(user.teacherId!, yearId);
    if (user.role === 'PARENT') restrict = await this.scope.parentSectionIds(user.guardianId!, yearId);
    return this.prisma.section.findMany({
      where: { yearId, ...(q.gradeLevelId ? { gradeLevelId: q.gradeLevelId } : {}), ...(restrict ? { id: { in: restrict } } : {}) },
      orderBy: [{ gradeLevel: { number: 'asc' } }, { name: 'asc' }],
      include: {
        gradeLevel: true,
        homeroomTeacher: { include: { user: { select: { fullName: true } } } },
        _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } }, subjects: true } },
      },
    });
  }

  async section(user: AuthUser, id: string) {
    await this.scope.assertSectionAccess(user, id);
    const s = await this.prisma.section.findUnique({
      where: { id },
      include: {
        gradeLevel: true,
        year: true,
        homeroomTeacher: { include: { user: { select: { fullName: true } } } },
        subjects: {
          include: {
            subject: true,
            assignments: { include: { teacher: { include: { user: { select: { fullName: true } } } } } },
          },
          orderBy: { subject: { name: 'asc' } },
        },
        _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } },
      },
    });
    return s;
  }

  async sectionStudents(user: AuthUser, id: string) {
    await this.scope.assertSectionAccess(user, id);
    const where = await this.scope.studentScopeWhere(user);
    const rows = await this.prisma.enrollment.findMany({
      where: { sectionId: id, student: { AND: [where, { status: { in: ['ACTIVE', 'TRANSFERRED', 'GRADUATED'] } }] } },
      include: { student: { select: { id: true, studentNumber: true, fullName: true, gender: true, status: true, birthDate: true } } },
      orderBy: { student: { fullName: 'asc' } },
    });
    return rows.map((r) => r.student);
  }

  // ------------------------------------------------------------ الشعب
  private cleanSection(dto: UpdateSectionDto) {
    const name = dto.name?.trim().replace(/\s+/g, ' ').replace(/^(ال)?شعبة\s+/, '');
    if (dto.name !== undefined && !name) throw new BadRequestException('اسم الشعبة مطلوب');
    if (dto.shift && dto.startTime && (dto.startTime < '14:00') !== (dto.shift === 'MORNING')) throw new BadRequestException('وقت البداية لا يناسب الفترة: الصباحية قبل 14:00 والمسائية بعدها');
    return { ...dto, name };
  }

  async createSection(actor: AuthUser, dto: CreateSectionDto) {
    const { gradeLevelId, yearId: y, ...data } = this.cleanSection(dto) as CreateSectionDto;
    const yearId = await this.scope.resolveYearId(y);
    await this.scope.assertYearWritable(yearId);
    const grade = await this.prisma.gradeLevel.findUnique({ where: { id: gradeLevelId }, include: { subjects: true } });
    if (!grade) throw new NotFoundException('الصف غير موجود');
    if (await this.prisma.section.count({ where: { yearId, gradeLevelId, name: data.name } })) throw new ConflictException('توجد شعبة بهذا الاسم في هذا الصف');
    const s = await this.prisma.section.create({ data: { capacity: 6, ...data, homeroomTeacherId: data.homeroomTeacherId || null, yearId, gradeLevelId, subjects: { create: planOf(grade.subjects) } }, include: { gradeLevel: true } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_CREATED', entity: 'Section', entityId: s.id, details: { name: groupName(s), capacity: s.capacity, startTime: s.startTime } });
    return s;
  }

  /** شعبة لها طلاب أو سجلات لا تُحذف: تُوقف، فلا يُسجَّل فيها أحد وتبقى بياناتها */
  async deleteSection(actor: AuthUser, id: string) {
    const s = await this.prisma.section.findUnique({ where: { id }, include: { gradeLevel: true, _count: { select: { enrollments: true, attendance: true, lessons: true, timetable: true } }, subjects: { select: { _count: { select: { assessments: true, homework: true, exams: true } } } } } });
    if (!s) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(s.yearId);
    if (Object.values(s._count).some(Boolean) || s.subjects.some((x) => Object.values(x._count).some(Boolean))) throw new ConflictException('في هذه الشعبة طلاب أو حصص أو سجلات، فلا يمكن حذفها. أوقفها بدلاً من ذلك');
    if ((await this.prisma.section.count({ where: { yearId: s.yearId, gradeLevelId: s.gradeLevelId } })) === 1) throw new ConflictException('هذه الشعبة الوحيدة في الصف. أضف شعبة غيرها قبل حذفها');
    await this.prisma.section.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_DELETED', entity: 'Section', entityId: id, details: { name: groupName(s) } });
    return { message: 'حُذفت الشعبة' };
  }

  async updateSection(actor: AuthUser, id: string, d: UpdateSectionDto) {
    const dto = this.cleanSection(d);
    const sec = await this.prisma.section.findUnique({ where: { id } });
    if (!sec) throw new NotFoundException('الصف غير موجود');
    await this.scope.assertYearWritable(sec.yearId);
    if (dto.name && dto.name !== sec.name && (await this.prisma.section.count({ where: { yearId: sec.yearId, gradeLevelId: sec.gradeLevelId, name: dto.name, id: { not: id } } }))) throw new ConflictException('توجد شعبة بهذا الاسم في هذا الصف');
    if (dto.capacity) {
      const now = await this.prisma.enrollment.count({ where: { sectionId: id, student: { status: 'ACTIVE' } } });
      if (dto.capacity < now) throw new BadRequestException(`في الشعبة ${now} طلاب، فلا يمكن أن تقل السعة عن ذلك`);
    }
    const s = await this.prisma.section.update({
      where: { id },
      data: { ...dto, homeroomTeacherId: dto.homeroomTeacherId === undefined ? undefined : dto.homeroomTeacherId || null },
    });
    await this.audit.log({ userId: actor.id, action: 'SECTION_UPDATED', entity: 'Section', entityId: id, details: { ...dto } });
    return s;
  }

  async addSectionSubject(actor: AuthUser, sectionId: string, dto: SectionSubjectDto) {
    const sec = await this.prisma.section.findUnique({ where: { id: sectionId } });
    if (!sec) throw new NotFoundException('الصف غير موجود');
    await this.scope.assertYearWritable(sec.yearId);
    if (await this.prisma.sectionSubject.findUnique({ where: { sectionId_subjectId: { sectionId, subjectId: dto.subjectId } } })) {
      throw new ConflictException('المادة مضافة مسبقاً لهذا الصف');
    }
    const r = await this.prisma.sectionSubject.create({ data: { sectionId, ...dto }, include: { subject: true } });
    await this.savePlanItem(r.id);
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_ADDED', entity: 'Section', entityId: sectionId, details: { ...dto } });
    return r;
  }

  /** تعديل مادة في صف السنة الحالية يُحفظ في خطة الصف أيضاً، فتبقى الخطة وما يُدرَّس متطابقين */
  private async savePlanItem(sectionSubjectId: string) {
    const x = await this.prisma.sectionSubject.findUniqueOrThrow({ where: { id: sectionSubjectId }, include: { section: { include: { year: true } } } });
    if (!x.section.year.isCurrent) return;
    const key = { gradeLevelId: x.section.gradeLevelId, subjectId: x.subjectId };
    const data = { weeklyPeriods: x.weeklyPeriods, coefficient: x.coefficient };
    await this.prisma.gradeSubject.upsert({ where: { gradeLevelId_subjectId: key }, update: data, create: { ...key, ...data } });
  }

  private async assertSubjectWritable(id: string) {
    const x = await this.prisma.sectionSubject.findUnique({ where: { id }, include: { section: true } });
    if (!x) throw new NotFoundException('المادة غير موجودة في الصف');
    await this.scope.assertYearWritable(x.section.yearId);
  }

  async updateSectionSubject(actor: AuthUser, id: string, dto: UpdateSectionSubjectDto) {
    await this.assertSubjectWritable(id);
    const r = await this.prisma.sectionSubject.update({ where: { id }, data: dto });
    await this.savePlanItem(id);
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_UPDATED', entity: 'SectionSubject', entityId: id, details: { ...dto } });
    return r;
  }

  async removeSectionSubject(actor: AuthUser, id: string) {
    await this.assertSubjectWritable(id);
    const [a, h, t] = await Promise.all([
      this.prisma.assessment.count({ where: { sectionSubjectId: id } }),
      this.prisma.homework.count({ where: { sectionSubjectId: id } }),
      this.prisma.attendanceSession.count({ where: { sectionSubjectId: id } }),
    ]);
    if (a || h || t) throw new ConflictException('لا يمكن إزالة مادة لها تقييمات أو واجبات أو حضور مسجل');
    const removed = await this.prisma.sectionSubject.delete({ where: { id }, include: { section: { include: { year: true } } } });
    if (removed.section.year.isCurrent) await this.prisma.gradeSubject.deleteMany({ where: { gradeLevelId: removed.section.gradeLevelId, subjectId: removed.subjectId } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_REMOVED', entity: 'SectionSubject', entityId: id });
    return { message: 'تمت إزالة المادة من الصف' };
  }

  // ---------------------------------------------------- التسجيل في الصفوف
  async enroll(actor: AuthUser, dto: EnrollDto) {
    dto.studentIds = [...new Set(dto.studentIds)];
    const section = await this.prisma.section.findUnique({ where: { id: dto.sectionId }, include: { year: true, gradeLevel: { include: { learningLevel: true } }, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } });
    if (!section) throw new NotFoundException('الصف غير موجود');
    await this.scope.assertYearWritable(section.yearId);
    const students = await this.prisma.student.findMany({ where: { id: { in: dto.studentIds } }, select: { id: true, status: true, fullName: true, birthDate: true } });
    if (students.length !== dto.studentIds.length) throw new BadRequestException('بعض الطلاب غير موجودين');
    if (students.some((s) => s.status === 'ARCHIVED')) throw new BadRequestException('لا يمكن تسجيل طالب مؤرشف');
    const existing = await this.prisma.enrollment.findMany({ where: { yearId: section.yearId, studentId: { in: dto.studentIds } } });
    const newcomers = dto.studentIds.filter((id) => !existing.some((e) => e.studentId === id && e.sectionId === section.id));
    if (newcomers.length && !section.isActive) throw new BadRequestException('هذه الشعبة موقوفة، فلا يُسجَّل فيها طلاب جدد');
    if (!dto.allowAgeMismatch) for (const s of students.filter((x) => newcomers.includes(x.id))) assertAge(s, section);
    if (section._count.enrollments + newcomers.length > section.capacity) {
      throw new BadRequestException(`تتجاوز الشعبة سعتها (${section.capacity} طالباً)`);
    }
    await this.prisma.$transaction(async (tx) => {
      // قفل الشعبة: تسجيلان معاً لا يتجاوزان السعة
      await tx.$queryRaw`SELECT id FROM "Section" WHERE id = ${section.id} FOR UPDATE`;
      const n = await tx.enrollment.count({ where: { sectionId: section.id, student: { status: 'ACTIVE' }, studentId: { notIn: dto.studentIds } } });
      if (n + dto.studentIds.length > section.capacity && newcomers.length) throw new BadRequestException(`تتجاوز الشعبة سعتها (${section.capacity} طالباً)`);
      for (const studentId of dto.studentIds)
        await tx.enrollment.upsert({
          where: { studentId_yearId: { studentId, yearId: section.yearId } },
          update: { sectionId: section.id },
          create: { studentId, yearId: section.yearId, sectionId: section.id },
        });
    });
    await this.audit.log({ userId: actor.id, action: 'STUDENTS_ENROLLED', entity: 'Section', entityId: section.id, details: { studentIds: dto.studentIds } });
    return { message: `تم تسجيل ${dto.studentIds.length} طالب في الصف` };
  }

  // ---------------------------------------------------- توزيع الأساتذة
  /** الإسنادات مع التصفية حسب المرحلة أو الصف أو المادة أو المعلم، وعدد الحصص الموضوعة في الجدول لكل إسناد */
  async assignments(q: AssignmentsQuery) {
    const yearId = await this.scope.resolveYearId(q.yearId);
    const search = q.search?.trim();
    const rows = await this.prisma.teachingAssignment.findMany({
      where: {
        sectionSubject: {
          section: {
            yearId,
            ...(q.sectionId ? { id: q.sectionId } : {}),
            ...(q.gradeLevelId ? { gradeLevelId: q.gradeLevelId } : {}),
            ...(q.stage ? { gradeLevel: { stage: q.stage } } : {}),
          },
          ...(q.subjectId ? { subjectId: q.subjectId } : {}),
        },
        ...(q.teacherId ? { teacherId: q.teacherId } : {}),
        ...(search
          ? { OR: [{ teacher: { user: { fullName: { contains: search, mode: 'insensitive' } } } }, { sectionSubject: { subject: { name: { contains: search, mode: 'insensitive' } } } }] }
          : {}),
      },
      include: {
        teacher: { include: { user: { select: { fullName: true } } } },
        sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } },
      },
      orderBy: [{ sectionSubject: { section: { gradeLevel: { number: 'asc' } } } }, { sectionSubject: { section: { name: 'asc' } } }, { sectionSubject: { subject: { name: 'asc' } } }],
    });
    const periods = await this.prisma.timetableEntry.groupBy({
      by: ['teacherId', 'sectionSubjectId'],
      where: { yearId, sectionSubjectId: { in: rows.map((r) => r.sectionSubjectId) } },
      _count: { _all: true },
    });
    const key = (t: string, s: string) => `${t}:${s}`;
    const pm = new Map(periods.map((p) => [key(p.teacherId, p.sectionSubjectId), p._count._all]));
    return rows.map((r) => ({ ...r, scheduledPeriods: pm.get(key(r.teacherId, r.sectionSubjectId)) ?? 0 }));
  }

  /** بيانات قوائم الاختيار المتتالية: الصفوف بمراحلها ومواد كل صف ومعلموها */
  async assignmentOptions(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId);
    const grades = await this.prisma.gradeLevel.findMany({
      orderBy: { number: 'asc' },
      include: {
        learningLevel: { select: { stage: { select: { name: true } } } },
        subjects: { select: { subjectId: true } },
        sections: {
          where: { yearId: yid },
          orderBy: { name: 'asc' },
          include: {
            subjects: {
              include: { subject: { select: { id: true, name: true } }, assignments: { select: { id: true, teacherId: true, teacher: { select: { user: { select: { fullName: true } } } } } } },
              orderBy: { subject: { name: 'asc' } },
            },
          },
        },
      },
    });
    return {
      yearId: yid,
      grades: grades.map((g) => ({
        id: g.id,
        number: g.number,
        name: g.name,
        stage: g.stage,
        stageLabel: g.learningLevel?.stage.name ?? g.stage,
        curriculum: g.subjects.map((s) => s.subjectId),
        sections: g.sections.map((s) => ({
          id: s.id,
          name: s.name,
          subjects: s.subjects.map((ss) => ({
            sectionSubjectId: ss.id,
            subjectId: ss.subjectId,
            name: ss.subject.name,
            weeklyPeriods: ss.weeklyPeriods,
            teachers: ss.assignments.map((a) => ({ assignmentId: a.id, teacherId: a.teacherId, fullName: a.teacher.user.fullName })),
          })),
        })),
      })),
    };
  }

  /** توزيع المهام: إسناد معلم لمادة أو أكثر في صف أو أكثر، مع التحقق من توافق الصف مع المرحلة */
  async bulkAssign(actor: AuthUser, teacherId: string, dto: BulkAssignDto) {
    const teacher = await this.prisma.teacher.findUnique({ where: { id: teacherId }, include: { user: { select: { fullName: true } } } });
    if (!teacher) throw new NotFoundException('المعلم غير موجود');
    if (teacher.archivedAt) throw new BadRequestException('لا يمكن إسناد مهام لمعلم مؤرشف');
    const yearId = await this.scope.resolveYearId(dto.yearId);
    await this.scope.assertYearWritable(yearId);

    const subjectIds = [...new Set(dto.subjectIds)];
    const subjects = await this.prisma.subject.findMany({ where: { id: { in: subjectIds } } });
    if (subjects.length !== subjectIds.length) throw new BadRequestException('بعض المواد غير موجودة');
    const inactive = subjects.filter((s) => !s.isActive);
    if (inactive.length) throw new BadRequestException(`مواد موقوفة: ${inactive.map((s) => s.name).join('، ')}`);

    const grades = await this.prisma.gradeLevel.findMany({ where: { id: { in: dto.gradeLevelIds } }, include: { subjects: true } });
    if (grades.length !== new Set(dto.gradeLevelIds).size) throw new BadRequestException('بعض الصفوف غير موجودة');
    if (dto.stages?.length) {
      const wrong = grades.filter((g) => !dto.stages!.includes(g.stage));
      if (wrong.length) throw new BadRequestException(`الصفوف التالية لا تتبع المرحلة المختارة: ${wrong.map((g) => g.name).join('، ')}`);
    }

    const sections = await this.prisma.section.findMany({ where: { id: { in: dto.sectionIds } }, include: { gradeLevel: true, subjects: true } });
    if (sections.length !== new Set(dto.sectionIds).size) throw new BadRequestException('بعض الصفوف غير موجودة');
    const mismatched = sections.filter((s) => s.yearId !== yearId || !dto.gradeLevelIds.includes(s.gradeLevelId));
    if (mismatched.length) {
      throw new BadRequestException(`الصفوف التالية لا تتبع الصفوف المختارة في هذه السنة: ${mismatched.map((s) => `${groupName(s)}`).join('، ')}`);
    }
    const withoutSection = grades.filter((g) => !sections.some((s) => s.gradeLevelId === g.id));
    if (withoutSection.length) throw new BadRequestException(`اختر صف واحداً على الأقل من: ${withoutSection.map((g) => g.name).join('، ')}`);

    // تحديد المادة المقررة في كل صف (أو إضافتها إن طُلب ذلك)
    const targets: string[] = [];
    const skipped: string[] = [];
    const addedToSections: string[] = [];
    for (const sec of [...sections].sort((a, b) => a.gradeLevel.number - b.gradeLevel.number)) {
      for (const subj of subjects) {
        const ss = sec.subjects.find((x) => x.subjectId === subj.id);
        if (ss) {
          targets.push(ss.id);
        } else if (dto.addMissingSubjects) {
          const cur = grades.find((g) => g.id === sec.gradeLevelId)?.subjects.find((x) => x.subjectId === subj.id);
          const created = await this.prisma.sectionSubject.create({ data: { sectionId: sec.id, subjectId: subj.id, weeklyPeriods: cur?.weeklyPeriods ?? 2, coefficient: cur?.coefficient ?? 1 } });
          targets.push(created.id);
          addedToSections.push(`${subj.name} ← ${groupName(sec)}`);
        } else {
          skipped.push(`${subj.name} غير مقررة في ${groupName(sec)}`);
        }
      }
    }
    const existing = await this.prisma.teachingAssignment.findMany({ where: { teacherId, sectionSubjectId: { in: targets } }, select: { sectionSubjectId: true } });
    const have = new Set(existing.map((e) => e.sectionSubjectId));
    const fresh = targets.filter((t) => !have.has(t));

    // المعلم يصبح معتمداً للمواد التي أُسندت إليه (بلا تكرار لبيانات المعلم)
    const usedSubjects = [...new Set((await this.prisma.sectionSubject.findMany({ where: { id: { in: targets } }, select: { subjectId: true } })).map((s) => s.subjectId))];
    await this.prisma.$transaction([
      this.prisma.teacherSubject.createMany({ data: usedSubjects.map((subjectId) => ({ teacherId, subjectId })), skipDuplicates: true }),
      this.prisma.teachingAssignment.createMany({ data: fresh.map((sectionSubjectId) => ({ teacherId, sectionSubjectId })), skipDuplicates: true }),
    ]);
    await this.audit.log({
      userId: actor.id,
      action: 'TEACHER_TASKS_ASSIGNED',
      entity: 'Teacher',
      entityId: teacherId,
      details: { yearId, stages: dto.stages, gradeLevelIds: dto.gradeLevelIds, sectionIds: dto.sectionIds, subjectIds, created: fresh.length, existing: have.size, skipped, addedToSections },
    });
    await this.notifyTeacherAssigned(teacherId, fresh);
    const parts = [`تم إسناد ${fresh.length} مهمة جديدة إلى ${teacher.user.fullName}`];
    if (have.size) parts.push(`${have.size} مسندة مسبقاً`);
    if (addedToSections.length) parts.push(`أُضيفت المادة إلى ${addedToSections.length} صف`);
    if (skipped.length) parts.push(`تُخطّي ${skipped.length} (المادة غير مقررة في الصف)`);
    return { message: parts.join(' — '), created: fresh.length, existing: have.size, skipped, addedToSections };
  }

  /** تعديل إسناد منفرد دون المساس ببقية إسنادات المعلم */
  async updateAssignment(actor: AuthUser, id: string, dto: UpdateAssignmentDto) {
    const a = await this.prisma.teachingAssignment.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!a) throw new NotFoundException('الإسناد غير موجود');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    const teacherId = dto.teacherId ?? a.teacherId;
    const ssId = dto.sectionSubjectId ?? a.sectionSubjectId;
    if (teacherId === a.teacherId && ssId === a.sectionSubjectId) return { message: 'لا توجد تغييرات' };

    const target = await this.prisma.sectionSubject.findUnique({ where: { id: ssId }, include: { section: { include: { gradeLevel: true } }, subject: true } });
    if (!target) throw new NotFoundException('المادة غير موجودة في الصف');
    if (target.section.yearId !== a.sectionSubject.section.yearId) throw new BadRequestException('لا يمكن نقل الإسناد إلى سنة دراسية أخرى');
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!t || t.archivedAt) throw new BadRequestException('المعلم غير موجود أو مؤرشف');
    if (await this.prisma.teachingAssignment.findFirst({ where: { teacherId, sectionSubjectId: ssId, NOT: { id } } })) {
      throw new ConflictException('هذا المعلم مسند مسبقاً لهذه المادة في هذا الصف');
    }

    const entries = await this.prisma.timetableEntry.findMany({ where: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId } });
    if (entries.length && ssId !== a.sectionSubjectId) {
      throw new ConflictException(`للإسناد ${entries.length} حصة في الجدول. لا يمكن تغيير المادة أو الصف قبل حذف هذه الحصص من الجدول`);
    }
    if (entries.length && teacherId !== a.teacherId) {
      // نقل الحصص إلى المعلم الجديد بشرط عدم تعارضها مع حصصه
      const clashes = await this.prisma.timetableEntry.findMany({
        where: { teacherId, yearId: a.sectionSubject.section.yearId, OR: entries.map((e) => ({ day: e.day, periodNo: e.periodNo })) },
        include: { section: { include: { gradeLevel: true } } },
      });
      if (clashes.length) {
        throw new ConflictException(`تعارض في جدول المعلم الجديد: ${clashes.map((c) => `${DAY_NAMES[c.day] ?? c.day} الحصة ${c.periodNo} (${groupName(c.section)})`).join('، ')}`);
      }
      for (const e of entries) await this.schedule.assertWeeklySlotFree({ teacherId, sectionId: e.sectionId, day: e.day, periodNo: e.periodNo });
    }
    await this.prisma.$transaction([
      this.prisma.teacherSubject.createMany({ data: [{ teacherId, subjectId: target.subjectId }], skipDuplicates: true }),
      this.prisma.timetableEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: { teacherId } }),
      this.prisma.teachingAssignment.update({ where: { id }, data: { teacherId, sectionSubjectId: ssId } }),
    ]);
    this.schedule.touch();
    await this.audit.log({
      userId: actor.id,
      action: 'ASSIGNMENT_UPDATED',
      entity: 'TeachingAssignment',
      entityId: id,
      details: { before: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId }, after: { teacherId, sectionSubjectId: ssId }, movedPeriods: entries.length },
    });
    await this.notifyTeacherAssigned(teacherId, [ssId]);
    return { message: `تم تعديل الإسناد: ${target.subject.name} — ${groupName(target.section)}${entries.length ? ` (نُقلت ${entries.length} حصة)` : ''}` };
  }

  // ---------------------------------------------------- المادة: صفوفها
  /** تحديد المستويات التي تُدرَّس فيها المادة في خطتها وفي السنة الحالية معاً. لا تُزال من مستوى سُجّلت لها فيه بيانات */
  async setSubjectGrades(actor: AuthUser, subjectId: string, dto: SubjectGradesDto) {
    const subject = await this.prisma.subject.findUnique({ where: { id: subjectId }, include: { gradeSubjects: true } });
    if (!subject) throw new NotFoundException('المادة غير موجودة');
    const ids = [...new Set(dto.gradeLevelIds)];
    if ((await this.prisma.gradeLevel.count({ where: { id: { in: ids } } })) !== ids.length) throw new BadRequestException('بعض الصفوف غير موجودة');
    const current = new Set(subject.gradeSubjects.map((g) => g.gradeLevelId));
    const added = ids.filter((g) => !current.has(g));
    const removed = [...current].filter((g) => !ids.includes(g));
    await this.prisma.$transaction([
      this.prisma.gradeSubject.deleteMany({ where: { subjectId, gradeLevelId: { in: removed } } }),
      this.prisma.gradeSubject.createMany({ data: added.map((gradeLevelId) => ({ subjectId, gradeLevelId, weeklyPeriods: 2, coefficient: 1 })), skipDuplicates: true }),
    ]);
    const kept = await this.applyPlan({ subjectId });
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_GRADES_UPDATED', entity: 'Subject', entityId: subjectId, details: { added, removed } });
    return { message: `تم تحديث صفوف مادة ${subject.name}: ${ids.length}${kept.length ? `. بقيت في ${kept.join('، ')} لأن لها فيه علامات أو واجبات أو حضوراً` : ''}`, added: added.length, removed: removed.length };
  }

  async assign(actor: AuthUser, dto: AssignmentDto) {
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId }, include: { section: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في الصف');
    await this.scope.assertYearWritable(ss.section.yearId);
    const t = await this.prisma.teacher.findUnique({ where: { id: dto.teacherId } });
    if (!t || t.archivedAt) throw new BadRequestException('الأستاذ غير موجود أو مؤرشف');
    const qualified = await this.prisma.teacherSubject.findUnique({ where: { teacherId_subjectId: { teacherId: dto.teacherId, subjectId: ss.subjectId } } });
    if (!qualified) throw new BadRequestException('الأستاذ غير معتمد لتدريس هذه المادة. اربطه بالمادة أولاً من صفحة المواد أو من ملف الأستاذ');
    if (await this.prisma.teachingAssignment.findUnique({ where: { teacherId_sectionSubjectId: dto } })) {
      throw new ConflictException('الأستاذ مسند مسبقاً لهذه المادة في هذا الصف');
    }
    const a = await this.prisma.teachingAssignment.create({ data: dto });
    await this.audit.log({ userId: actor.id, action: 'TEACHER_ASSIGNED', entity: 'TeachingAssignment', entityId: a.id, details: { ...dto } });
    await this.notifyTeacherAssigned(dto.teacherId, [dto.sectionSubjectId]);
    return a;
  }

  /** إشعار المعلم بتكليفه الجديد (يظهر في منصة الويب وتطبيق المعلمين) */
  private async notifyTeacherAssigned(teacherId: string, sectionSubjectIds: string[]) {
    if (!sectionSubjectIds.length) return;
    const [t, list] = await Promise.all([
      this.prisma.teacher.findUnique({ where: { id: teacherId }, select: { userId: true } }),
      this.prisma.sectionSubject.findMany({ where: { id: { in: sectionSubjectIds } }, include: { subject: true, section: { include: { gradeLevel: true } } } }),
    ]);
    if (!t || !list.length) return;
    const names = list.map((s) => `${s.subject.name} — ${groupName(s.section)}`);
    await this.notify.notify([t.userId], {
      type: 'ASSIGNMENT',
      title: list.length === 1 ? 'تكليف تدريسي جديد' : `${list.length} تكليفات تدريسية جديدة`,
      body: names.slice(0, 4).join('، ') + (names.length > 4 ? '…' : ''),
      link: list.length === 1 ? `/teacher/classes/${list[0].id}` : '/teacher/classes',
    });
  }

  /** حذف إسناد منفرد. إن كانت له حصص في الجدول فلا يُحذف إلا مع removePeriods=true (تُحذف حصصه فقط). العلامات والواجبات السابقة تبقى */
  async unassign(actor: AuthUser, id: string, removePeriods = false) {
    const a = await this.prisma.teachingAssignment.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!a) throw new NotFoundException('التوزيع غير موجود');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    const where = { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId };
    const inTimetable = await this.prisma.timetableEntry.count({ where });
    if (inTimetable && !removePeriods) throw new ConflictException(`للمعلم ${inTimetable} حصة في الجدول لهذه المادة في هذا الصف. احذفها من الجدول أولاً أو احذف الإسناد مع حصصه`);
    await this.prisma.$transaction([this.prisma.timetableEntry.deleteMany({ where }), this.prisma.teachingAssignment.delete({ where: { id } })]);
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'TEACHER_UNASSIGNED', entity: 'TeachingAssignment', entityId: id, details: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId, removedPeriods: inTimetable } });
    return { message: inTimetable ? `تم إلغاء الإسناد وحذف ${inTimetable} حصة من الجدول` : 'تم إلغاء الإسناد' };
  }
}

@ApiTags('الصفوف والمواد')
@Controller()
export class ClassesController {
  constructor(private s: ClassesService) {}

  @Get('grade-levels') @RequirePermissions('classes.view')
  gradeLevels(@Query('yearId') yearId?: string) { return this.s.gradeLevels(yearId); }
  @Put('grade-levels/:id/subjects') @RequirePermissions('subjects.manage')
  curriculum(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CurriculumDto) { return this.s.setCurriculum(u, id, dto); }
  /** ملخص توزيع الصفوف والمواد والمعلمين */
  @Get('staffing') @RequirePermissions('assignments.manage')
  staffing(@Query('yearId') yearId?: string) { return this.s.staffing(yearId); }

  @Get('subjects') @RequirePermissions('classes.view')
  subjects(@Query('all') all?: string, @Query('yearId') yearId?: string) { return this.s.subjects(all === 'true', yearId); }
  @Put('subjects/:id/teachers') @RequirePermissions('assignments.manage')
  subjectTeachers(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkTeachersDto) { return this.s.setSubjectTeachers(u, id, dto); }
  @Get('teachers/:id/subjects') @RequirePermissions('teachers.view')
  teacherSubjects(@Param('id', ParseUUIDPipe) id: string) { return this.s.teacherSubjects(id); }
  @Put('teachers/:id/subjects') @RequirePermissions('assignments.manage')
  setTeacherSubjects(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: LinkSubjectsDto) { return this.s.setTeacherSubjects(u, id, dto); }
  @Post('subjects') @RequirePermissions('subjects.manage')
  createSubject(@CurrentUser() u: AuthUser, @Body() dto: SubjectDto) { return this.s.createSubject(u, dto); }
  @Patch('subjects/:id') @RequirePermissions('subjects.manage')
  updateSubject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto) { return this.s.updateSubject(u, id, dto); }
  @Delete('subjects/:id') @RequirePermissions('subjects.manage')
  deleteSubject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteSubject(u, id); }

  /** الصفوف: الإدارة ترى الكل، الأستاذ صفوفه فقط، ولي الأمر صفوف أبنائه فقط */
  @Get('sections')
  sections(@CurrentUser() u: AuthUser, @Query() q: SectionsQuery) { return this.s.sections(u, q); }
  @Get('sections/:id')
  section(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.section(u, id); }
  @Get('sections/:id/students') @RequirePermissions('students.view')
  sectionStudents(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.sectionStudents(u, id); }
  @Post('sections') @RequirePermissions('classes.manage')
  createSection(@CurrentUser() u: AuthUser, @Body() dto: CreateSectionDto) { return this.s.createSection(u, dto); }
  @Delete('sections/:id') @RequirePermissions('classes.manage')
  deleteSection(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteSection(u, id); }
  @Patch('sections/:id') @RequirePermissions('classes.manage')
  updateSection(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSectionDto) { return this.s.updateSection(u, id, dto); }

  @Post('sections/:id/subjects') @RequirePermissions('classes.manage')
  addSubject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionSubjectDto) { return this.s.addSectionSubject(u, id, dto); }
  @Patch('section-subjects/:id') @RequirePermissions('classes.manage')
  updateSS(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSectionSubjectDto) { return this.s.updateSectionSubject(u, id, dto); }
  @Delete('section-subjects/:id') @RequirePermissions('classes.manage')
  removeSS(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeSectionSubject(u, id); }

  @Post('enrollments') @RequirePermissions('students.manage')
  enroll(@CurrentUser() u: AuthUser, @Body() dto: EnrollDto) { return this.s.enroll(u, dto); }

  @Get('assignments') @RequirePermissions('assignments.manage')
  assignments(@Query() q: AssignmentsQuery) { return this.s.assignments(q); }
  @Post('assignments') @RequirePermissions('assignments.manage')
  assign(@CurrentUser() u: AuthUser, @Body() dto: AssignmentDto) { return this.s.assign(u, dto); }
  @Patch('assignments/:id') @RequirePermissions('assignments.manage')
  updateAssignment(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssignmentDto) { return this.s.updateAssignment(u, id, dto); }
  @Delete('assignments/:id') @RequirePermissions('assignments.manage')
  unassign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query('removePeriods') removePeriods?: string) { return this.s.unassign(u, id, removePeriods === 'true'); }
  /** بيانات قوائم الاختيار لتوزيع المهام */
  @Get('assignment-options') @RequirePermissions('assignments.manage')
  assignmentOptions(@Query('yearId') yearId?: string) { return this.s.assignmentOptions(yearId); }
  /** توزيع المهام على معلم: مواد × صفوف */
  @Post('teachers/:id/assignments') @RequirePermissions('assignments.manage')
  bulkAssign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BulkAssignDto) { return this.s.bulkAssign(u, id, dto); }
  @Put('subjects/:id/grades') @RequirePermissions('subjects.manage')
  subjectGrades(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubjectGradesDto) { return this.s.setSubjectGrades(u, id, dto); }
}

@Module({ controllers: [ClassesController], providers: [ClassesService] })
export class ClassesModule {}
