import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LessonKind, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUser } from '../common/auth-user';

export const NO_ACCESS = 'لا تملك صلاحية الوصول إلى هذه البيانات';

/**
 * نطاق البيانات (Data Scope): يحدد البيانات التي يحق لكل مستخدم الوصول إليها.
 * يُستدعى في كل خدمة قبل القراءة أو الكتابة لمنع الوصول غير المصرح به
 * حتى عند استخدام روابط مباشرة أو استدعاء API يدوياً.
 */
@Injectable()
export class ScopeService {
  constructor(private prisma: PrismaService) {}

  async currentYear() {
    const y = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    if (!y) throw new BadRequestException('لم تُحدَّد السنة الدراسية الحالية بعد. يرجى ضبطها من الإعدادات');
    return y;
  }

  async resolveYearId(yearId?: string) {
    return yearId || (await this.currentYear()).id;
  }

  async currentTerm() {
    const year = await this.currentYear();
    return (
      (await this.prisma.term.findFirst({ where: { yearId: year.id, isCurrent: true } })) ??
      (await this.prisma.term.findFirst({ where: { yearId: year.id }, orderBy: { order: 'asc' } }))
    );
  }

  async assertYearWritable(yearId: string) {
    const y = await this.prisma.academicYear.findUnique({ where: { id: yearId } });
    if (!y) throw new NotFoundException('السنة الدراسية غير موجودة');
    if (y.status === 'ARCHIVED') throw new ForbiddenException('السنة الدراسية مؤرشفة ولا يمكن تعديل بياناتها');
    return y;
  }

  // ------------------------------------------------------------ الأستاذ

  async teacherSectionSubjectIds(teacherId: string, yearId?: string) {
    const rows = await this.prisma.teachingAssignment.findMany({
      where: { teacherId, ...(yearId ? { sectionSubject: { section: { yearId } } } : {}) },
      select: { sectionSubjectId: true },
    });
    return rows.map((r) => r.sectionSubjectId);
  }

  /** الصفوف التي يدرّس فيها الأستاذ أو يكون مشرفها */
  async teacherSectionIds(teacherId: string, yearId?: string) {
    const [assigned, homeroom] = await Promise.all([
      this.prisma.sectionSubject.findMany({
        where: { assignments: { some: { teacherId } }, ...(yearId ? { section: { yearId } } : {}) },
        select: { sectionId: true },
      }),
      this.prisma.section.findMany({
        where: { homeroomTeacherId: teacherId, ...(yearId ? { yearId } : {}) },
        select: { id: true },
      }),
    ]);
    return [...new Set([...assigned.map((s) => s.sectionId), ...homeroom.map((s) => s.id)])];
  }

  // ------------------------------------------------------------ ولي الأمر

  async parentStudentIds(guardianId: string) {
    const rows = await this.prisma.studentGuardian.findMany({ where: { guardianId, authorized: true }, select: { studentId: true } });
    return rows.map((r) => r.studentId);
  }

  async parentSectionIds(guardianId: string, yearId?: string) {
    const ids = await this.parentStudentIds(guardianId);
    const enr = await this.prisma.enrollment.findMany({
      where: { studentId: { in: ids }, ...(yearId ? { yearId } : {}) },
      select: { sectionId: true },
    });
    return [...new Set(enr.map((e) => e.sectionId))];
  }

  // ------------------------------------------------------------ التحقق

  /** الوصول إلى مادة في صف. الكتابة للأستاذ المسند فقط أو الإدارة */
  async assertSectionSubjectAccess(user: AuthUser, sectionSubjectId: string, mode: 'read' | 'write' = 'read') {
    const ss = await this.prisma.sectionSubject.findUnique({
      where: { id: sectionSubjectId },
      include: { section: { include: { gradeLevel: true } }, subject: true },
    });
    if (!ss) throw new NotFoundException('المادة غير موجودة في هذا الصف');
    if (user.role === 'ADMIN') return ss;
    if (user.role === 'TEACHER') {
      const a = await this.prisma.teachingAssignment.findFirst({
        where: { teacherId: user.teacherId, sectionSubjectId },
      });
      if (!a) throw new ForbiddenException(NO_ACCESS);
      return ss;
    }
    if (user.role === 'PARENT' && mode === 'read') {
      const sections = await this.parentSectionIds(user.guardianId!);
      if (sections.includes(ss.sectionId)) return ss;
    }
    throw new ForbiddenException(NO_ACCESS);
  }

  async assertSectionAccess(user: AuthUser, sectionId: string) {
    const section = await this.prisma.section.findUnique({
      where: { id: sectionId },
      include: { gradeLevel: true, year: true },
    });
    if (!section) throw new NotFoundException('الصف غير موجود');
    if (user.role === 'ADMIN' && ['classes.view', 'students.view', 'timetable.view'].some((p) => user.permissions.includes(p))) return section;
    if (user.role === 'TEACHER') {
      const ids = await this.teacherSectionIds(user.teacherId!);
      if (ids.includes(sectionId)) return section;
    }
    if (user.role === 'PARENT') {
      const ids = await this.parentSectionIds(user.guardianId!);
      if (ids.includes(sectionId)) return section;
    }
    throw new ForbiddenException(NO_ACCESS);
  }

  /** حصة بعينها: الإدارة، ومعلمها، وولي أمر طالب فيها. الحصة الفردية لا يراها بقية أولياء أمور الصف */
  async assertLessonAccess(user: AuthUser, l: { id: string; teacherId: string; sectionId: string; kind: LessonKind }) {
    if (user.role === 'ADMIN' && user.permissions.includes('timetable.view')) return;
    if (user.role === 'TEACHER' && l.teacherId === user.teacherId) return;
    if (user.role === 'PARENT') {
      const student: Prisma.StudentWhereInput = { status: 'ACTIVE', guardians: { some: { guardianId: user.guardianId!, authorized: true } } };
      const n = l.kind === 'CLASS' ? await this.prisma.enrollment.count({ where: { sectionId: l.sectionId, student } }) : await this.prisma.lessonStudent.count({ where: { lessonId: l.id, student } });
      if (n) return;
    }
    throw new ForbiddenException(NO_ACCESS);
  }

  async assertStudentAccess(user: AuthUser, studentId: string) {
    const exists = await this.prisma.student.findUnique({ where: { id: studentId }, select: { id: true } });
    if (!exists) throw new NotFoundException('الطالب غير موجود');
    if (user.role === 'ADMIN' && user.permissions.includes('students.view')) return;
    const where = await this.studentScopeWhere(user);
    const ok = await this.prisma.student.count({ where: { AND: [where, { id: studentId }] } });
    if (!ok) throw new ForbiddenException(NO_ACCESS);
  }

  /** هل يدرّس الأستاذ مادة بهذا الرمز (اختصاصاً أو إسناداً)؟ */
  async teachesSubject(teacherId: string, subjectId: string) {
    const [a, b] = await Promise.all([
      this.prisma.teacherSubject.count({ where: { teacherId, subjectId } }),
      this.prisma.teachingAssignment.count({ where: { teacherId, sectionSubject: { subjectId } } }),
    ]);
    return a + b > 0;
  }

  async isQuranTeacher(teacherId: string) {
    const quran = await this.prisma.subject.findUnique({ where: { code: 'QURAN' }, select: { id: true } });
    return !!quran && this.teachesSubject(teacherId, quran.id);
  }

  /** تسجيل صوت الطفل: ولي أمره، والإدارة، ومعلم القرآن الذي يقع الطالب في نطاقه فقط */
  async assertRecitationAccess(user: AuthUser, studentId: string) {
    await this.assertStudentAccess(user, studentId);
    // صوت الطفل لا يسمعه مدير لا يعمل في التقييم
    if (user.role === 'ADMIN' && !user.permissions.includes('learning.assess')) throw new ForbiddenException(NO_ACCESS);
    if (user.role === 'TEACHER' && !(user.permissions.includes('learning.assess') && (await this.isQuranTeacher(user.teacherId!)))) throw new ForbiddenException(NO_ACCESS);
  }

  /** شرط Prisma يقصر قائمة الطلاب على نطاق المستخدم */
  async studentScopeWhere(user: AuthUser): Promise<Prisma.StudentWhereInput> {
    if (user.role === 'ADMIN' && user.permissions.includes('students.view')) return {};
    if (user.role === 'TEACHER') {
      const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
      const sectionIds = await this.teacherSectionIds(user.teacherId!, year?.id);
      return { enrollments: { some: { sectionId: { in: sectionIds } } } };
    }
    if (user.role === 'PARENT') {
      return { guardians: { some: { guardianId: user.guardianId!, authorized: true } } };
    }
    return { id: '__none__' };
  }

  /** الصف الحالي للطالب في سنة معينة */
  async studentEnrollment(studentId: string, yearId?: string) {
    const yid = yearId ?? (await this.prisma.academicYear.findFirst({ where: { isCurrent: true } }))?.id;
    if (!yid) return null;
    return this.prisma.enrollment.findUnique({
      where: { studentId_yearId: { studentId, yearId: yid } },
      include: { section: { include: { gradeLevel: true } } },
    });
  }

  /** الإعلانات التي يراها المستخدم الآن: الموجهة إليه، المفعّلة، وضمن مدة نشرها */
  async announcementWhere(user: AuthUser): Promise<Prisma.AnnouncementWhereInput> {
    if (user.role === 'ADMIN') return {};
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } }), now = new Date();
    const sectionIds = user.role === 'TEACHER' ? await this.teacherSectionIds(user.teacherId!, year?.id) : await this.parentSectionIds(user.guardianId!, year?.id);
    const sections = await this.prisma.section.findMany({ where: { id: { in: sectionIds } }, select: { gradeLevelId: true } });
    return {
      OR: [
        { authorId: user.id },
        {
          isActive: true,
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
            { OR: [{ audience: 'ALL' }, { audience: user.role === 'TEACHER' ? 'TEACHERS' : 'PARENTS' }, { audience: 'SECTION', sectionId: { in: sectionIds } }, { audience: 'GRADE', gradeLevelId: { in: sections.map((s) => s.gradeLevelId) } }] },
          ],
        },
      ],
    };
  }

  /** عناصر المكتبة: المنشور منها، ولولي الأمر ما يناسب صفوف أبنائه أو ما هو للجميع */
  async libraryWhere(user: AuthUser): Promise<Prisma.LibraryItemWhereInput> {
    if (user.permissions.includes('library.manage')) return {};
    if (user.role !== 'PARENT') return { isPublished: true };
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } }), ids = await this.parentSectionIds(user.guardianId!, year?.id);
    const levels = await this.prisma.gradeLevel.findMany({ where: { sections: { some: { id: { in: ids } } } }, select: { learningLevelId: true } });
    return { isPublished: true, OR: [{ levelId: null }, { levelId: { in: levels.flatMap((l) => l.learningLevelId ?? []) } }] };
  }
}
