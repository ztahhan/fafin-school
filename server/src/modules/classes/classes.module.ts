import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Stage } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayNotEmpty, IsArray, IsBoolean, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { NotifyService } from '../../core/notify.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { DAY_NAMES } from '../../common/utils';

/** أسماء الشعب بالترتيب: تُضاف وتُحذف من نهاية هذه القائمة عند تعديل عدد الشعب */
export const SECTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و', 'ز', 'ح', 'ط', 'ي', 'ك', 'ل'];

// ------------------------------------------------------------------ DTOs
class GradeLevelDto {
  @IsOptional() @IsString() @MaxLength(50) name?: string;
  @IsOptional() @IsEnum(Stage) stage?: Stage;
  @IsOptional() @IsInt() @Min(0) @Max(SECTION_LETTERS.length) defaultSections?: number;
}
class SectionCountDto {
  @IsOptional() @IsUUID() yearId?: string;
  @IsInt() @Min(0) @Max(SECTION_LETTERS.length) count: number;
}
class ApplyDistributionDto {
  @IsOptional() @IsUUID() yearId?: string;
}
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
}
class CurriculumDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => CurriculumItem) items: CurriculumItem[];
}
class SectionDto {
  @IsOptional() @IsUUID() yearId?: string;
  @IsUUID() gradeLevelId: string;
  @IsString() @IsNotEmpty({ message: 'اسم الشعبة مطلوب' }) @MaxLength(20) name: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsUUID() homeroomTeacherId?: string | null;
}
class UpdateSectionDto {
  @IsOptional() @IsString() @MaxLength(20) name?: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) capacity?: number;
  @IsOptional() @IsString() @MaxLength(30) room?: string;
  @IsOptional() @IsUUID() homeroomTeacherId?: string | null;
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
}
class AssignmentDto {
  @IsUUID() teacherId: string;
  @IsUUID() sectionSubjectId: string;
}
/** توزيع المهام: إسناد معلم لمادة أو أكثر في صف أو أكثر وشعبة أو أكثر دفعة واحدة */
class BulkAssignDto {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsArray() @IsEnum(Stage, { each: true }) stages?: Stage[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر صفاً واحداً على الأقل' }) @IsUUID('all', { each: true }) gradeLevelIds: string[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر شعبة واحدة على الأقل' }) @IsUUID('all', { each: true }) sectionIds: string[];
  @IsArray() @ArrayNotEmpty({ message: 'اختر مادة واحدة على الأقل' }) @IsUUID('all', { each: true }) subjectIds: string[];
  /** إضافة المادة إلى الشعبة إن لم تكن مقررة فيها (وإلا تُتخطّى) */
  @IsOptional() @IsBoolean() addMissingSubjects?: boolean;
}
/** تعديل إسناد: نقله إلى معلم آخر أو إلى مادة/شعبة أخرى */
class UpdateAssignmentDto {
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() sectionSubjectId?: string;
}
class SubjectGradesDto {
  @IsArray() @IsUUID('all', { each: true }) gradeLevelIds: string[];
}
class SubjectSectionsDto {
  @IsOptional() @IsUUID() yearId?: string;
  @IsArray() @IsUUID('all', { each: true }) sectionIds: string[];
}
class SectionsQuery {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
}
class AssignmentsQuery {
  @IsOptional() @IsUUID() yearId?: string;
  @IsOptional() @IsUUID() teacherId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsEnum(Stage) stage?: Stage;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
}

const STAGE_LABEL: Record<Stage, string> = { CYCLE1: 'الحلقة الأولى', CYCLE2: 'الحلقة الثانية' };

@Injectable()
export class ClassesService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  // ---------------------------------------------------- الصفوف
  async gradeLevels(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId).catch(() => undefined);
    const levels = await this.prisma.gradeLevel.findMany({
      orderBy: { number: 'asc' },
      include: {
        subjects: { include: { subject: true }, orderBy: { subject: { name: 'asc' } } },
        sections: { where: yid ? { yearId: yid } : { id: '__none__' }, orderBy: { name: 'asc' }, include: { _count: { select: { enrollments: true } } } },
      },
    });
    return levels.map((l) => ({ ...l, stageLabel: STAGE_LABEL[l.stage] }));
  }

  async updateGradeLevel(actor: AuthUser, id: string, dto: GradeLevelDto) {
    const g = await this.prisma.gradeLevel.update({ where: { id }, data: dto });
    await this.audit.log({ userId: actor.id, action: 'GRADE_LEVEL_UPDATED', entity: 'GradeLevel', entityId: id, details: { ...dto } });
    return g;
  }

  async setCurriculum(actor: AuthUser, gradeLevelId: string, dto: CurriculumDto) {
    const ids = dto.items.map((i) => i.subjectId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('توجد مواد مكررة');
    await this.prisma.$transaction([
      this.prisma.gradeSubject.deleteMany({ where: { gradeLevelId, subjectId: { notIn: ids } } }),
      ...dto.items.map((i) =>
        this.prisma.gradeSubject.upsert({
          where: { gradeLevelId_subjectId: { gradeLevelId, subjectId: i.subjectId } },
          update: { weeklyPeriods: i.weeklyPeriods, coefficient: i.coefficient },
          create: { gradeLevelId, ...i },
        }),
      ),
    ]);
    await this.audit.log({ userId: actor.id, action: 'CURRICULUM_UPDATED', entity: 'GradeLevel', entityId: gradeLevelId, details: { items: dto.items } });
    return this.prisma.gradeSubject.findMany({ where: { gradeLevelId }, include: { subject: true } });
  }

  // ---------------------------------------------------- عدد الشعب لكل صف
  /** ترتيب الشعب حسب تسلسل الأحرف (أ، ب، ج…) ثم أي أسماء أخرى أبجدياً */
  private sortSections<T extends { name: string }>(list: T[]) {
    const idx = (n: string) => {
      const i = SECTION_LETTERS.indexOf(n);
      return i === -1 ? SECTION_LETTERS.length : i;
    };
    return [...list].sort((a, b) => idx(a.name) - idx(b.name) || a.name.localeCompare(b.name, 'ar'));
  }

  /** ما يمنع حذف الشعبة: طلاب، تقييمات، واجبات، جلسات حضور */
  private async sectionUsage(sectionId: string) {
    const [students, assessments, homework, attendance] = await Promise.all([
      this.prisma.enrollment.count({ where: { sectionId } }),
      this.prisma.assessment.count({ where: { sectionSubject: { sectionId } } }),
      this.prisma.homework.count({ where: { sectionSubject: { sectionId } } }),
      this.prisma.attendanceSession.count({ where: { sectionId } }),
    ]);
    const reasons: string[] = [];
    if (students) reasons.push(`${students} طالب`);
    if (assessments) reasons.push(`${assessments} تقييم`);
    if (homework) reasons.push(`${homework} واجب`);
    if (attendance) reasons.push(`${attendance} جلسة حضور`);
    return reasons;
  }

  private async createSectionsFor(yearId: string, gradeLevelId: string, names: string[]) {
    const curriculum = await this.prisma.gradeSubject.findMany({ where: { gradeLevelId } });
    const created = [];
    for (const name of names) {
      created.push(
        await this.prisma.section.create({
          data: {
            yearId,
            gradeLevelId,
            name,
            subjects: { create: curriculum.map((c) => ({ subjectId: c.subjectId, weeklyPeriods: c.weeklyPeriods, coefficient: c.coefficient })) },
          },
        }),
      );
    }
    return created;
  }

  /** ضبط عدد شعب صف في سنة دراسية: يضيف الشعب الناقصة (بمنهاج الصف) أو يحذف الزائدة من آخر الترتيب إن كانت فارغة */
  async setSectionCount(actor: AuthUser, gradeLevelId: string, dto: SectionCountDto) {
    const grade = await this.prisma.gradeLevel.findUnique({ where: { id: gradeLevelId } });
    if (!grade) throw new NotFoundException('الصف غير موجود');
    const yearId = await this.scope.resolveYearId(dto.yearId);
    await this.scope.assertYearWritable(yearId);
    const existing = this.sortSections(await this.prisma.section.findMany({ where: { yearId, gradeLevelId } }));

    if (dto.count === existing.length) return { message: `عدد شعب ${grade.name} هو ${dto.count} مسبقاً`, added: 0, removed: 0 };

    if (dto.count > existing.length) {
      const used = new Set(existing.map((s) => s.name));
      const names = SECTION_LETTERS.filter((l) => !used.has(l)).slice(0, dto.count - existing.length);
      if (names.length < dto.count - existing.length) throw new BadRequestException('لا توجد أسماء شعب متاحة كافية');
      const created = await this.createSectionsFor(yearId, gradeLevelId, names);
      await this.audit.log({ userId: actor.id, action: 'SECTION_COUNT_CHANGED', entity: 'GradeLevel', entityId: gradeLevelId, details: { yearId, from: existing.length, to: dto.count, added: names } });
      return { message: `تمت إضافة ${created.length} شعبة إلى ${grade.name}: ${names.join('، ')}`, added: created.length, removed: 0 };
    }

    const toRemove = existing.slice(dto.count);
    const blocked: string[] = [];
    for (const s of toRemove) {
      const reasons = await this.sectionUsage(s.id);
      if (reasons.length) blocked.push(`الشعبة ${s.name} (${reasons.join('، ')})`);
    }
    if (blocked.length) {
      throw new ConflictException(`لا يمكن تخفيض عدد الشعب لأن الشعب التالية تحتوي بيانات: ${blocked.join('؛ ')}. انقل الطلاب أو احذف الشعبة المطلوبة يدوياً`);
    }
    const ids = toRemove.map((s) => s.id);
    const [timetable, assignments] = await Promise.all([
      this.prisma.timetableEntry.count({ where: { sectionId: { in: ids } } }),
      this.prisma.teachingAssignment.count({ where: { sectionSubject: { sectionId: { in: ids } } } }),
    ]);
    await this.prisma.section.deleteMany({ where: { id: { in: ids } } });
    await this.audit.log({
      userId: actor.id,
      action: 'SECTION_COUNT_CHANGED',
      entity: 'GradeLevel',
      entityId: gradeLevelId,
      details: { yearId, from: existing.length, to: dto.count, removed: toRemove.map((s) => s.name), timetable, assignments },
    });
    const extra = timetable || assignments ? ` (وأُزيل معها ${assignments} إسناد و${timetable} حصة من الجدول)` : '';
    return { message: `تم حذف ${toRemove.length} شعبة فارغة من ${grade.name}: ${toRemove.map((s) => s.name).join('، ')}${extra}`, added: 0, removed: toRemove.length };
  }

  /** تطبيق التوزيع المعتمد (defaultSections) على سنة: يضيف الشعب الناقصة فقط ولا يحذف شيئاً */
  async applyDistribution(actor: AuthUser, dto: ApplyDistributionDto) {
    const yearId = await this.scope.resolveYearId(dto.yearId);
    await this.scope.assertYearWritable(yearId);
    const grades = await this.prisma.gradeLevel.findMany({ orderBy: { number: 'asc' }, include: { sections: { where: { yearId }, select: { name: true } } } });
    const added: string[] = [];
    const over: string[] = [];
    for (const g of grades) {
      const have = g.sections.length;
      if (have < g.defaultSections) {
        const used = new Set(g.sections.map((s) => s.name));
        const names = SECTION_LETTERS.filter((l) => !used.has(l)).slice(0, g.defaultSections - have);
        await this.createSectionsFor(yearId, g.id, names);
        added.push(`${g.name}: ${names.join('، ')}`);
      } else if (have > g.defaultSections) {
        over.push(`${g.name} (${have} من ${g.defaultSections})`);
      }
    }
    await this.audit.log({ userId: actor.id, action: 'SECTION_DISTRIBUTION_APPLIED', entity: 'AcademicYear', entityId: yearId, details: { added, over } });
    const parts = [added.length ? `أُضيفت شعب إلى ${added.length} صف` : 'جميع الصفوف مكتملة حسب التوزيع'];
    if (over.length) parts.push(`صفوف لديها شعب أكثر من المعتمد (لم تُحذف): ${over.join('، ')}`);
    return { message: parts.join('. '), added, over };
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
      const list = rows.map((r) => `${r.teacher.user.fullName} — ${r.sectionSubject.subject.name} (${r.sectionSubject.section.gradeLevel.name} ${r.sectionSubject.section.name})`);
      throw new ConflictException(`لا يمكن إلغاء الربط لوجود إسناد قائم: ${list.join('؛ ')}. ألغِ الإسناد من صفحة توزيع الأساتذة أولاً`);
    }
  }

  // ---------------------------------------------------- ملخص التوزيع (الشعب والمواد والمعلمين)
  async staffing(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId);
    const [grades, subjects, teachers] = await Promise.all([
      this.prisma.gradeLevel.findMany({
        orderBy: { number: 'asc' },
        include: { sections: { where: { yearId: yid }, select: { id: true, name: true, _count: { select: { enrollments: true } } } } },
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
        plannedSections: grades.reduce((a, g) => a + g.defaultSections, 0),
        subjects: subjects.length,
        teachers: teachers.length,
        sectionSubjects: ssTotal,
        uncovered: ssTotal - covered,
        subjectsShort: subjects.filter((s) => s.stats.shortage > 0).length,
        teachersWithoutSubjects: teachers.filter((t) => !t.subjects.length).length,
      },
      grades: grades.map((g) => ({ id: g.id, number: g.number, name: g.name, stage: g.stage, defaultSections: g.defaultSections, sections: g.sections.length, sectionNames: this.sortSections(g.sections).map((s) => s.name), students: g.sections.reduce((a, s) => a + s._count.enrollments, 0) })),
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
      return { message: 'المادة مستخدمة في شعب سابقة، لذلك تم إيقافها بدلاً من حذفها حفاظاً على البيانات' };
    }
    await this.prisma.subject.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_DELETED', entity: 'Subject', entityId: id });
    return { message: 'تم حذف المادة' };
  }

  // ---------------------------------------------------- الشعب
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
        _count: { select: { enrollments: true, subjects: true } },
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
        _count: { select: { enrollments: true } },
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

  async createSection(actor: AuthUser, dto: SectionDto) {
    const yearId = await this.scope.resolveYearId(dto.yearId);
    await this.scope.assertYearWritable(yearId);
    const exists = await this.prisma.section.findUnique({ where: { yearId_gradeLevelId_name: { yearId, gradeLevelId: dto.gradeLevelId, name: dto.name.trim() } } });
    if (exists) throw new ConflictException('توجد شعبة بهذا الاسم في هذا الصف');
    const curriculum = await this.prisma.gradeSubject.findMany({ where: { gradeLevelId: dto.gradeLevelId } });
    const s = await this.prisma.section.create({
      data: {
        yearId,
        gradeLevelId: dto.gradeLevelId,
        name: dto.name.trim(),
        capacity: dto.capacity ?? 35,
        room: dto.room,
        homeroomTeacherId: dto.homeroomTeacherId || null,
        subjects: { create: curriculum.map((c) => ({ subjectId: c.subjectId, weeklyPeriods: c.weeklyPeriods, coefficient: c.coefficient })) },
      },
      include: { gradeLevel: true },
    });
    await this.audit.log({ userId: actor.id, action: 'SECTION_CREATED', entity: 'Section', entityId: s.id, details: { ...dto, subjects: curriculum.length } });
    return s;
  }

  async updateSection(actor: AuthUser, id: string, dto: UpdateSectionDto) {
    const sec = await this.prisma.section.findUnique({ where: { id } });
    if (!sec) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(sec.yearId);
    const s = await this.prisma.section.update({
      where: { id },
      data: { ...dto, name: dto.name?.trim(), homeroomTeacherId: dto.homeroomTeacherId === undefined ? undefined : dto.homeroomTeacherId || null },
    });
    await this.audit.log({ userId: actor.id, action: 'SECTION_UPDATED', entity: 'Section', entityId: id, details: { ...dto } });
    return s;
  }

  async deleteSection(actor: AuthUser, id: string) {
    const sec = await this.prisma.section.findUnique({ where: { id } });
    if (!sec) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(sec.yearId);
    const reasons = await this.sectionUsage(id);
    if (reasons.length) throw new ConflictException(`لا يمكن حذف الشعبة لأنها تحتوي: ${reasons.join('، ')}. انقل الطلاب أولاً`);
    await this.prisma.section.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_DELETED', entity: 'Section', entityId: id });
    return { message: 'تم حذف الشعبة' };
  }

  async addSectionSubject(actor: AuthUser, sectionId: string, dto: SectionSubjectDto) {
    const sec = await this.prisma.section.findUnique({ where: { id: sectionId } });
    if (!sec) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(sec.yearId);
    if (await this.prisma.sectionSubject.findUnique({ where: { sectionId_subjectId: { sectionId, subjectId: dto.subjectId } } })) {
      throw new ConflictException('المادة مضافة مسبقاً لهذه الشعبة');
    }
    const r = await this.prisma.sectionSubject.create({ data: { sectionId, ...dto }, include: { subject: true } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_ADDED', entity: 'Section', entityId: sectionId, details: { ...dto } });
    return r;
  }

  async syncSectionSubjects(actor: AuthUser, sectionId: string) {
    const sec = await this.prisma.section.findUnique({ where: { id: sectionId }, include: { subjects: true } });
    if (!sec) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(sec.yearId);
    const curriculum = await this.prisma.gradeSubject.findMany({ where: { gradeLevelId: sec.gradeLevelId } });
    const have = new Set(sec.subjects.map((s) => s.subjectId));
    const missing = curriculum.filter((c) => !have.has(c.subjectId));
    if (missing.length) {
      await this.prisma.sectionSubject.createMany({
        data: missing.map((c) => ({ sectionId, subjectId: c.subjectId, weeklyPeriods: c.weeklyPeriods, coefficient: c.coefficient })),
      });
    }
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECTS_SYNCED', entity: 'Section', entityId: sectionId, details: { added: missing.length } });
    return { message: `تمت إضافة ${missing.length} مادة من منهاج الصف` };
  }

  async updateSectionSubject(actor: AuthUser, id: string, dto: UpdateSectionSubjectDto) {
    const r = await this.prisma.sectionSubject.update({ where: { id }, data: dto });
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_UPDATED', entity: 'SectionSubject', entityId: id, details: { ...dto } });
    return r;
  }

  async removeSectionSubject(actor: AuthUser, id: string) {
    const [a, h] = await Promise.all([
      this.prisma.assessment.count({ where: { sectionSubjectId: id } }),
      this.prisma.homework.count({ where: { sectionSubjectId: id } }),
    ]);
    if (a || h) throw new ConflictException('لا يمكن إزالة مادة لها تقييمات أو واجبات مسجلة');
    await this.prisma.sectionSubject.delete({ where: { id } });
    await this.audit.log({ userId: actor.id, action: 'SECTION_SUBJECT_REMOVED', entity: 'SectionSubject', entityId: id });
    return { message: 'تمت إزالة المادة من الشعبة' };
  }

  // ---------------------------------------------------- التسجيل في الشعب
  async enroll(actor: AuthUser, dto: EnrollDto) {
    const section = await this.prisma.section.findUnique({ where: { id: dto.sectionId }, include: { _count: { select: { enrollments: true } } } });
    if (!section) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(section.yearId);
    const students = await this.prisma.student.findMany({ where: { id: { in: dto.studentIds } }, select: { id: true, status: true } });
    if (students.length !== dto.studentIds.length) throw new BadRequestException('بعض الطلاب غير موجودين');
    if (students.some((s) => s.status === 'ARCHIVED')) throw new BadRequestException('لا يمكن تسجيل طالب مؤرشف');
    const existing = await this.prisma.enrollment.findMany({ where: { yearId: section.yearId, studentId: { in: dto.studentIds } } });
    const newcomers = dto.studentIds.filter((id) => !existing.some((e) => e.studentId === id && e.sectionId === section.id));
    if (section._count.enrollments + newcomers.length > section.capacity) {
      throw new BadRequestException(`تتجاوز الشعبة سعتها (${section.capacity} طالباً)`);
    }
    await this.prisma.$transaction(
      dto.studentIds.map((studentId) =>
        this.prisma.enrollment.upsert({
          where: { studentId_yearId: { studentId, yearId: section.yearId } },
          update: { sectionId: section.id },
          create: { studentId, yearId: section.yearId, sectionId: section.id },
        }),
      ),
    );
    await this.audit.log({ userId: actor.id, action: 'STUDENTS_ENROLLED', entity: 'Section', entityId: section.id, details: { studentIds: dto.studentIds } });
    return { message: `تم تسجيل ${dto.studentIds.length} طالب في الشعبة` };
  }

  // ---------------------------------------------------- توزيع الأساتذة
  /** الإسنادات مع التصفية حسب الحلقة أو الصف أو الشعبة أو المادة أو المعلم، وعدد الحصص الموضوعة في الجدول لكل إسناد */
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

  /** بيانات قوائم الاختيار المتتالية: الصفوف بحلقاتها، وشعب كل صف في السنة، ومواد كل شعبة ومعلموها */
  async assignmentOptions(yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId);
    const grades = await this.prisma.gradeLevel.findMany({
      orderBy: { number: 'asc' },
      include: {
        subjects: { select: { subjectId: true } },
        sections: {
          where: { yearId: yid },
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
        stageLabel: STAGE_LABEL[g.stage],
        curriculum: g.subjects.map((s) => s.subjectId),
        sections: this.sortSections(g.sections).map((s) => ({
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

  /** توزيع المهام: إسناد معلم لمادة أو أكثر في صف أو أكثر وشعبة أو أكثر، مع التحقق من توافق الشعبة مع الصف والحلقة */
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
      if (wrong.length) throw new BadRequestException(`الصفوف التالية لا تتبع الحلقة المختارة: ${wrong.map((g) => g.name).join('، ')}`);
    }

    const sections = await this.prisma.section.findMany({ where: { id: { in: dto.sectionIds } }, include: { gradeLevel: true, subjects: true } });
    if (sections.length !== new Set(dto.sectionIds).size) throw new BadRequestException('بعض الشعب غير موجودة');
    const mismatched = sections.filter((s) => s.yearId !== yearId || !dto.gradeLevelIds.includes(s.gradeLevelId));
    if (mismatched.length) {
      throw new BadRequestException(`الشعب التالية لا تتبع الصفوف المختارة في هذه السنة: ${mismatched.map((s) => `${s.gradeLevel.name} ${s.name}`).join('، ')}`);
    }
    const withoutSection = grades.filter((g) => !sections.some((s) => s.gradeLevelId === g.id));
    if (withoutSection.length) throw new BadRequestException(`اختر شعبة واحدة على الأقل من: ${withoutSection.map((g) => g.name).join('، ')}`);

    // تحديد المادة المقررة في كل شعبة (أو إضافتها إن طُلب ذلك)
    const targets: string[] = [];
    const skipped: string[] = [];
    const addedToSections: string[] = [];
    for (const sec of this.sortSections(sections).sort((a, b) => a.gradeLevel.number - b.gradeLevel.number)) {
      for (const subj of subjects) {
        const ss = sec.subjects.find((x) => x.subjectId === subj.id);
        if (ss) {
          targets.push(ss.id);
        } else if (dto.addMissingSubjects) {
          const cur = grades.find((g) => g.id === sec.gradeLevelId)?.subjects.find((x) => x.subjectId === subj.id);
          const created = await this.prisma.sectionSubject.create({ data: { sectionId: sec.id, subjectId: subj.id, weeklyPeriods: cur?.weeklyPeriods ?? 2, coefficient: cur?.coefficient ?? 1 } });
          targets.push(created.id);
          addedToSections.push(`${subj.name} ← ${sec.gradeLevel.name} ${sec.name}`);
        } else {
          skipped.push(`${subj.name} غير مقررة في ${sec.gradeLevel.name} ${sec.name}`);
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
    if (addedToSections.length) parts.push(`أُضيفت المادة إلى ${addedToSections.length} شعبة`);
    if (skipped.length) parts.push(`تُخطّي ${skipped.length} (المادة غير مقررة في الشعبة)`);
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
    if (!target) throw new NotFoundException('المادة غير موجودة في الشعبة');
    if (target.section.yearId !== a.sectionSubject.section.yearId) throw new BadRequestException('لا يمكن نقل الإسناد إلى سنة دراسية أخرى');
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!t || t.archivedAt) throw new BadRequestException('المعلم غير موجود أو مؤرشف');
    if (await this.prisma.teachingAssignment.findFirst({ where: { teacherId, sectionSubjectId: ssId, NOT: { id } } })) {
      throw new ConflictException('هذا المعلم مسند مسبقاً لهذه المادة في هذه الشعبة');
    }

    const entries = await this.prisma.timetableEntry.findMany({ where: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId } });
    if (entries.length && ssId !== a.sectionSubjectId) {
      throw new ConflictException(`للإسناد ${entries.length} حصة في الجدول. لا يمكن تغيير المادة أو الشعبة قبل حذف هذه الحصص من الجدول`);
    }
    if (entries.length && teacherId !== a.teacherId) {
      // نقل الحصص إلى المعلم الجديد بشرط عدم تعارضها مع حصصه
      const clashes = await this.prisma.timetableEntry.findMany({
        where: { teacherId, yearId: a.sectionSubject.section.yearId, OR: entries.map((e) => ({ day: e.day, periodNo: e.periodNo })) },
        include: { section: { include: { gradeLevel: true } } },
      });
      if (clashes.length) {
        throw new ConflictException(`تعارض في جدول المعلم الجديد: ${clashes.map((c) => `${DAY_NAMES[c.day] ?? c.day} الحصة ${c.periodNo} (${c.section.gradeLevel.name} ${c.section.name})`).join('، ')}`);
      }
    }
    await this.prisma.$transaction([
      this.prisma.teacherSubject.createMany({ data: [{ teacherId, subjectId: target.subjectId }], skipDuplicates: true }),
      this.prisma.timetableEntry.updateMany({ where: { id: { in: entries.map((e) => e.id) } }, data: { teacherId } }),
      this.prisma.teachingAssignment.update({ where: { id }, data: { teacherId, sectionSubjectId: ssId } }),
    ]);
    await this.audit.log({
      userId: actor.id,
      action: 'ASSIGNMENT_UPDATED',
      entity: 'TeachingAssignment',
      entityId: id,
      details: { before: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId }, after: { teacherId, sectionSubjectId: ssId }, movedPeriods: entries.length },
    });
    await this.notifyTeacherAssigned(teacherId, [ssId]);
    return { message: `تم تعديل الإسناد: ${target.subject.name} — ${target.section.gradeLevel.name} ${target.section.name}${entries.length ? ` (نُقلت ${entries.length} حصة)` : ''}` };
  }

  // ---------------------------------------------------- المادة: صفوفها وشعبها
  /** تحديد الصفوف التي تُدرَّس فيها المادة (منهاج الصفوف). لا يغيّر الشعب القائمة */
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
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_GRADES_UPDATED', entity: 'Subject', entityId: subjectId, details: { added, removed } });
    return { message: `تم تحديث صفوف مادة ${subject.name}: ${ids.length} صف. تُطبَّق على الشعب الجديدة، ويمكن إضافتها للشعب الحالية من «شعب المادة»`, added: added.length, removed: removed.length };
  }

  /** تحديد الشعب التي تُدرَّس فيها المادة في سنة: يضيفها للشعب المختارة ويزيلها من غيرها إن لم تكن لها بيانات */
  async setSubjectSections(actor: AuthUser, subjectId: string, dto: SubjectSectionsDto) {
    const subject = await this.prisma.subject.findUnique({ where: { id: subjectId } });
    if (!subject) throw new NotFoundException('المادة غير موجودة');
    const yearId = await this.scope.resolveYearId(dto.yearId);
    await this.scope.assertYearWritable(yearId);
    const ids = [...new Set(dto.sectionIds)];
    const sections = await this.prisma.section.findMany({ where: { id: { in: ids } }, include: { gradeLevel: { include: { subjects: { where: { subjectId } } } } } });
    if (sections.length !== ids.length || sections.some((s) => s.yearId !== yearId)) throw new BadRequestException('بعض الشعب غير موجودة في هذه السنة');
    const current = await this.prisma.sectionSubject.findMany({ where: { subjectId, section: { yearId } }, include: { section: { include: { gradeLevel: true } } } });
    const have = new Set(current.map((c) => c.sectionId));
    const toAdd = sections.filter((s) => !have.has(s.id));
    const toRemove = current.filter((c) => !ids.includes(c.sectionId));
    const blocked: string[] = [];
    for (const c of toRemove) {
      const [a, h, att] = await Promise.all([
        this.prisma.assessment.count({ where: { sectionSubjectId: c.id } }),
        this.prisma.homework.count({ where: { sectionSubjectId: c.id } }),
        this.prisma.attendanceSession.count({ where: { sectionSubjectId: c.id } }),
      ]);
      if (a || h || att) blocked.push(`${c.section.gradeLevel.name} ${c.section.name}`);
    }
    if (blocked.length) throw new ConflictException(`لا يمكن إزالة المادة من الشعب التالية لوجود تقييمات أو واجبات أو حضور مسجل: ${blocked.join('، ')}`);
    await this.prisma.$transaction([
      this.prisma.sectionSubject.deleteMany({ where: { id: { in: toRemove.map((r) => r.id) } } }),
      this.prisma.sectionSubject.createMany({
        data: toAdd.map((s) => ({ sectionId: s.id, subjectId, weeklyPeriods: s.gradeLevel.subjects[0]?.weeklyPeriods ?? 2, coefficient: s.gradeLevel.subjects[0]?.coefficient ?? 1 })),
        skipDuplicates: true,
      }),
    ]);
    await this.audit.log({ userId: actor.id, action: 'SUBJECT_SECTIONS_UPDATED', entity: 'Subject', entityId: subjectId, details: { yearId, added: toAdd.map((s) => s.id), removed: toRemove.map((r) => r.sectionId) } });
    return { message: `مادة ${subject.name}: أُضيفت إلى ${toAdd.length} شعبة وأُزيلت من ${toRemove.length}`, added: toAdd.length, removed: toRemove.length };
  }

  async assign(actor: AuthUser, dto: AssignmentDto) {
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId }, include: { section: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في الشعبة');
    await this.scope.assertYearWritable(ss.section.yearId);
    const t = await this.prisma.teacher.findUnique({ where: { id: dto.teacherId } });
    if (!t || t.archivedAt) throw new BadRequestException('الأستاذ غير موجود أو مؤرشف');
    const qualified = await this.prisma.teacherSubject.findUnique({ where: { teacherId_subjectId: { teacherId: dto.teacherId, subjectId: ss.subjectId } } });
    if (!qualified) throw new BadRequestException('الأستاذ غير معتمد لتدريس هذه المادة. اربطه بالمادة أولاً من صفحة المواد أو من ملف الأستاذ');
    if (await this.prisma.teachingAssignment.findUnique({ where: { teacherId_sectionSubjectId: dto } })) {
      throw new ConflictException('الأستاذ مسند مسبقاً لهذه المادة في هذه الشعبة');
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
    const names = list.map((s) => `${s.subject.name} — ${s.section.gradeLevel.name} ${s.section.name}`);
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
    if (inTimetable && !removePeriods) throw new ConflictException(`للمعلم ${inTimetable} حصة في الجدول لهذه المادة في هذه الشعبة. احذفها من الجدول أولاً أو احذف الإسناد مع حصصه`);
    await this.prisma.$transaction([this.prisma.timetableEntry.deleteMany({ where }), this.prisma.teachingAssignment.delete({ where: { id } })]);
    await this.audit.log({ userId: actor.id, action: 'TEACHER_UNASSIGNED', entity: 'TeachingAssignment', entityId: id, details: { teacherId: a.teacherId, sectionSubjectId: a.sectionSubjectId, removedPeriods: inTimetable } });
    return { message: inTimetable ? `تم إلغاء الإسناد وحذف ${inTimetable} حصة من الجدول` : 'تم إلغاء الإسناد' };
  }
}

@ApiTags('الصفوف والشعب والمواد')
@Controller()
export class ClassesController {
  constructor(private s: ClassesService) {}

  @Get('grade-levels') @RequirePermissions('classes.view')
  gradeLevels(@Query('yearId') yearId?: string) { return this.s.gradeLevels(yearId); }
  @Patch('grade-levels/:id') @RequirePermissions('classes.manage')
  updateGrade(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GradeLevelDto) { return this.s.updateGradeLevel(u, id, dto); }
  @Put('grade-levels/:id/subjects') @RequirePermissions('subjects.manage')
  curriculum(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CurriculumDto) { return this.s.setCurriculum(u, id, dto); }
  /** ضبط عدد شعب الصف في سنة دراسية */
  @Put('grade-levels/:id/sections-count') @RequirePermissions('classes.manage')
  sectionCount(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionCountDto) { return this.s.setSectionCount(u, id, dto); }
  /** تطبيق توزيع الشعب المعتمد على السنة (إضافة الناقص فقط) */
  @Post('sections/apply-distribution') @RequirePermissions('classes.manage')
  applyDistribution(@CurrentUser() u: AuthUser, @Body() dto: ApplyDistributionDto) { return this.s.applyDistribution(u, dto); }
  /** ملخص توزيع الشعب والمواد والمعلمين */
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

  /** الشعب: الإدارة ترى الكل، الأستاذ شعبه فقط، ولي الأمر شعب أبنائه فقط */
  @Get('sections')
  sections(@CurrentUser() u: AuthUser, @Query() q: SectionsQuery) { return this.s.sections(u, q); }
  @Get('sections/:id')
  section(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.section(u, id); }
  @Get('sections/:id/students') @RequirePermissions('students.view')
  sectionStudents(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.sectionStudents(u, id); }
  @Post('sections') @RequirePermissions('classes.manage')
  createSection(@CurrentUser() u: AuthUser, @Body() dto: SectionDto) { return this.s.createSection(u, dto); }
  @Patch('sections/:id') @RequirePermissions('classes.manage')
  updateSection(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSectionDto) { return this.s.updateSection(u, id, dto); }
  @Delete('sections/:id') @RequirePermissions('classes.manage')
  deleteSection(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteSection(u, id); }

  @Post('sections/:id/subjects') @RequirePermissions('classes.manage')
  addSubject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SectionSubjectDto) { return this.s.addSectionSubject(u, id, dto); }
  @Post('sections/:id/sync-subjects') @RequirePermissions('classes.manage')
  sync(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.syncSectionSubjects(u, id); }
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
  /** توزيع المهام على معلم: مواد × صفوف × شعب */
  @Post('teachers/:id/assignments') @RequirePermissions('assignments.manage')
  bulkAssign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: BulkAssignDto) { return this.s.bulkAssign(u, id, dto); }
  @Put('subjects/:id/grades') @RequirePermissions('subjects.manage')
  subjectGrades(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubjectGradesDto) { return this.s.setSubjectGrades(u, id, dto); }
  @Put('subjects/:id/sections') @RequirePermissions('classes.manage')
  subjectSections(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubjectSectionsDto) { return this.s.setSubjectSections(u, id, dto); }
}

@Module({ controllers: [ClassesController], providers: [ClassesService] })
export class ClassesModule {}
