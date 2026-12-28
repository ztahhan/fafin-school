import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz } from '../../common/timezone';
import { include, ScheduleService } from './schedule.service';

const TEXTS = ['topics', 'skills', 'strengths', 'improvements', 'homework', 'nextSteps', 'parentNote', 'privateNote'] as const;
type Item = { studentId: string; understanding?: number | null } & Partial<Record<(typeof TEXTS)[number], string>>;

/** تقرير الحصة لكل طالب. ولي الأمر يرى المنشور لأبنائه، بلا الملاحظة الخاصة */
@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private s: ScheduleService, private scope: ScopeService, private audit: AuditService, private notify: NotifyService) {}

  private async find(user: AuthUser, id: string) {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id }, include });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    await this.scope.assertLessonAccess(user, l);
    return l;
  }
  private people = (l: { id: string; kind: string; sectionId: string }) =>
    this.prisma.student.findMany({ where: l.kind === 'CLASS' ? { status: 'ACTIVE', enrollments: { some: { sectionId: l.sectionId } } } : { lessons: { some: { lessonId: l.id } } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } });

  async lesson(user: AuthUser, id: string) {
    const l = await this.find(user, id), parent = user.role === 'PARENT';
    const mine = parent ? await this.scope.parentStudentIds(user.guardianId!) : null;
    const [people, reports, records] = await Promise.all([this.people(l), this.prisma.lessonReport.findMany({ where: { lessonId: id, ...(parent ? { studentId: { in: mine! }, publishedAt: { not: null } } : {}) } }), this.s.recordsOf([l])]);
    return people.filter((p) => !mine || mine.includes(p.id)).flatMap((student) => {
      const r = reports.find((x) => x.studentId === student.id) ?? null;
      if (parent && !r) return [];
      return [{ student, attendance: records(l)?.find((x) => x.studentId === student.id)?.status ?? null, report: r && { ...r, authorId: undefined, privateNote: parent ? undefined : r.privateNote } }];
    });
  }

  async save(user: AuthUser, id: string, d: { items: Item[]; publish?: boolean }) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const l = await this.find(user, id);
    if (l.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
    if (l.startsAt > new Date()) throw new BadRequestException('لم تبدأ هذه الحصة بعد');
    const people = new Set((await this.people(l)).map((p) => p.id));
    if (d.items.some((i) => !people.has(i.studentId)) || new Set(d.items.map((i) => i.studentId)).size !== d.items.length) throw new BadRequestException('أحد الطلاب ليس من طلاب هذه الحصة');
    const now = new Date(), fresh: string[] = [];
    await this.prisma.$transaction(async (tx) => {
      const old = await tx.lessonReport.findMany({ where: { lessonId: id } });
      for (const i of d.items) {
        const prev = old.find((x) => x.studentId === i.studentId), data = { ...Object.fromEntries(TEXTS.map((k) => [k, i[k] || null])), understanding: i.understanding ?? null };
        // تقرير فارغ لا يُنشر لولي الأمر
        const says = data.understanding || TEXTS.some((k) => k !== 'privateNote' && i[k]);
        if (!prev && !says && !i.privateNote) continue;
        const publishedAt = prev?.publishedAt ?? (d.publish && says ? now : null);
        if (publishedAt === now) fresh.push(i.studentId);
        await tx.lessonReport.upsert({ where: { lessonId_studentId: { lessonId: id, studentId: i.studentId } }, create: { lessonId: id, studentId: i.studentId, ...data, publishedAt, authorId: user.id }, update: { ...data, publishedAt } });
      }
      await this.audit.log({ userId: user.id, action: 'LESSON_REPORT_SAVED', entity: 'ScheduledLesson', entityId: id, details: { count: d.items.length, published: fresh.length } }, tx);
    });
    for (const studentId of fresh)
      await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'REPORT', title: 'تقرير حصة جديد', body: `${this.s.name(l)} — ${localTime(l.startsAt, schoolTz()).text}`, link: `/parent/timetable/${id}` });
    return { message: fresh.length ? 'نُشرت التقارير وأُشعر أولياء الأمور' : 'حُفظت التقارير', published: fresh.length };
  }

  async student(user: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(user, studentId);
    const rows = await this.prisma.lessonReport.findMany({ where: { studentId, publishedAt: { not: null } }, orderBy: { lesson: { startsAt: 'desc' } }, take: 60, include: { lesson: { include } } });
    return rows.map(({ lesson, authorId: _a, privateNote, ...r }) => ({ ...r, privateNote: (user.role === 'ADMIN' && user.permissions.includes('learning.assess')) || (user.role === 'TEACHER' && lesson.teacherId === user.teacherId) ? privateNote : undefined, lesson: { id: lesson.id, startsAt: lesson.startsAt, subject: lesson.sectionSubject.subject.name, teacher: lesson.teacher.user.fullName } }));
  }
}
