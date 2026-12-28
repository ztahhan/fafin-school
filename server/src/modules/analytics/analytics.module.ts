import { Controller, Get, Injectable, Module, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsDateString, IsOptional, IsUUID } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { ScopeService } from '../../core/scope.service';
import { groupName } from '../../core/levels';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { attended, toDateOnly, today } from '../../common/utils';

class RangeQuery {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() sectionId?: string;
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null);
const avg = (l: number[]) => (l.length ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : null);
/** علامة أقل من هذا العدد من القياسات لا تكفي للحكم */
const ENOUGH = 3;

/** كل رقم من سجلات حقيقية، وما لا بيانات له يعود null لا صفراً. العلامات المعتمدة فقط */
@Injectable()
export class AnalyticsService {
  constructor(private prisma: PrismaService, private scope: ScopeService) {}

  private async range(q: RangeQuery) {
    const y = await this.scope.currentYear();
    const to = q.to ? toDateOnly(q.to) : today(), from = q.from ? toDateOnly(q.from) : y.startDate < to ? y.startDate : to;
    return { from, to, year: y };
  }

  private months(from: Date, to: Date) {
    const out: string[] = [];
    for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); d <= to && out.length < 36; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) out.push(iso(d).slice(0, 7));
    return out;
  }

  private byMonth(months: string[], rows: { month: string; value: number }[]) {
    return months.map((month) => ({ month, value: avg(rows.filter((r) => r.month === month).map((r) => r.value)) }));
  }
  private attendanceMonths(months: string[], rows: { status: string; session: { date: Date } }[]) {
    return months.map((month) => {
      const m = rows.filter((r) => iso(r.session.date).startsWith(month));
      return { month, value: pct(m.filter((r) => attended(r.status)).length, m.filter((r) => r.status !== 'REVIEW').length) };
    });
  }

  private scores(where: Prisma.ScoreWhereInput, from: Date, to: Date) {
    return this.prisma.score.findMany({
      where: { ...where, value: { not: null }, assessment: { status: 'APPROVED', date: { gte: from, lte: to }, ...(where.assessment as object) } },
      select: { studentId: true, value: true, assessment: { select: { title: true, maxScore: true, date: true, sectionSubject: { select: { sectionId: true, subject: { select: { id: true, name: true } } } } } } }, orderBy: { assessment: { date: 'asc' } },
    });
  }
  private grouped(rows: Awaited<ReturnType<AnalyticsService['scores']>>) {
    const m = new Map<string, { name: string; values: number[] }>();
    for (const r of rows) {
      const s = r.assessment.sectionSubject.subject, x = m.get(s.id) ?? { name: s.name, values: [] };
      x.values.push((r.value! / r.assessment.maxScore) * 100);
      m.set(s.id, x);
    }
    return [...m.values()].map((x) => ({ name: x.name, average: avg(x.values), count: x.values.length })).sort((a, b) => (b.average ?? 0) - (a.average ?? 0));
  }

  async student(user: AuthUser, id: string, q: RangeQuery) {
    await this.scope.assertStudentAccess(user, id);
    const { from, to } = await this.range(q);
    const only = user.role === 'TEACHER' ? { sectionSubjectId: { in: await this.scope.teacherSectionSubjectIds(user.teacherId!) } } : undefined;
    const [st, scores, attendance, progress, skills, exams, certificates] = await Promise.all([
      this.prisma.student.findUniqueOrThrow({ where: { id }, select: { id: true, fullName: true } }),
      this.scores({ studentId: id, assessment: only }, from, to),
      this.prisma.attendanceRecord.findMany({ where: { studentId: id, session: { date: { gte: from, lte: to } } }, select: { status: true, session: { select: { date: true } } } }),
      this.prisma.lessonProgress.findMany({ where: { studentId: id }, select: { bestPercent: true, masteredAt: true, lesson: { select: { objectives: true, title: true, unit: { select: { curriculum: { select: { subject: { select: { name: true } } } } } } } } } }),
      this.prisma.skillAssessment.findMany({ where: { studentId: id }, orderBy: { createdAt: 'desc' }, take: 100 }),
      this.prisma.examAttempt.findMany({ where: { studentId: id, status: 'GRADED', submittedAt: { gte: from } , exam: only }, select: { percent: true, passed: true, submittedAt: true, exam: { select: { title: true } } }, orderBy: { submittedAt: 'asc' } }),
      this.prisma.certificate.count({ where: { studentId: id, status: 'ISSUED' } }),
    ]);
    const months = this.months(from, to), subjects = this.grouped(scores);
    const count = (s: string) => attendance.filter((a) => a.status === s).length;
    return {
      student: st, from: iso(from), to: iso(to),
      attendance: { rate: pct(attendance.filter((r) => attended(r.status)).length, attendance.length - count('REVIEW')), total: attendance.length, absent: count('ABSENT'), excused: count('EXCUSED'), late: count('LATE'), months: this.attendanceMonths(months, attendance) },
      average: avg(scores.map((s) => (s.value! / s.assessment.maxScore) * 100)), subjects, needsWork: subjects.filter((s) => s.count >= ENOUGH && s.average! < 60).map((s) => s.name),
      scoreMonths: this.byMonth(months, scores.map((s) => ({ month: iso(s.assessment.date).slice(0, 7), value: (s.value! / s.assessment.maxScore) * 100 }))),
      learning: { started: progress.length, mastered: progress.filter((p) => p.masteredAt).length, objectives: progress.filter((p) => p.masteredAt).reduce((a, p) => a + p.lesson.objectives.length, 0), review: progress.filter((p) => !p.masteredAt).slice(0, 5).map((p) => p.lesson.title) },
      skillsRated: skills.length, exams: exams.map((e) => ({ title: e.exam.title, percent: e.percent, passed: e.passed, date: e.submittedAt })), certificates,
    };
  }

  /** مؤشرات عمل المعلم مع سياقها. لا ترتيب بين المعلمين، ومتوسط علامات الطلاب ليس حكماً عليهم */
  async teacher(user: AuthUser, id: string, q: RangeQuery) {
    const { from, to, year } = await this.range(q);
    const t = await this.prisma.teacher.findUniqueOrThrow({ where: { id }, include: { user: { select: { id: true, fullName: true } } } });
    const ssIds = await this.scope.teacherSectionSubjectIds(id, year.id);
    const [students, lessons, scores, assessments, sent] = await Promise.all([
      this.prisma.student.count({ where: { status: 'ACTIVE', enrollments: { some: { section: { subjects: { some: { id: { in: ssIds } } } } } } } }),
      this.prisma.scheduledLesson.findMany({ where: { teacherId: id, date: { gte: from, lte: to }, startsAt: { lte: new Date() } }, select: { sectionId: true, date: true, periodNo: true, status: true, movedAt: true } }),
      this.scores({ assessment: { sectionSubjectId: { in: ssIds } } }, from, to),
      this.prisma.assessment.count({ where: { sectionSubjectId: { in: ssIds }, date: { gte: from, lte: to } } }),
      this.prisma.message.count({ where: { senderId: t.user.id, createdAt: { gte: from } } }),
    ]);
    const sessions = await this.prisma.attendanceSession.findMany({ where: { sectionId: { in: [...new Set(lessons.map((l) => l.sectionId))] }, date: { gte: from, lte: to } }, select: { sectionId: true, date: true, periodNo: true } });
    const taken = new Set(sessions.map((s) => `${s.sectionId}|${iso(s.date)}|${s.periodNo}`));
    const held = lessons.filter((l) => l.status === 'SCHEDULED'), recorded = held.filter((l) => taken.has(`${l.sectionId}|${iso(l.date)}|${l.periodNo}`)).length;
    const months = this.months(from, to);
    return {
      teacher: { id, fullName: t.user.fullName }, from: iso(from), to: iso(to), students,
      lessons: { due: held.length, recorded, recordedRate: pct(recorded, held.length), cancelled: lessons.length - held.length, moved: held.filter((l) => l.movedAt).length },
      assessments, scoreCount: scores.length, studentAverage: avg(scores.map((s) => (s.value! / s.assessment.maxScore) * 100)),
      scoreMonths: this.byMonth(months, scores.map((s) => ({ month: iso(s.assessment.date).slice(0, 7), value: (s.value! / s.assessment.maxScore) * 100 }))), messagesSent: sent,
    };
  }

  async platform(q: RangeQuery) {
    const { from, to, year } = await this.range(q);
    const inSection = q.sectionId ? { sectionId: q.sectionId } : {};
    const [enrolled, archived, active, sections, records, scores, progress, lessons, referrals, redemptions, exams, certificates, inquiries] = await Promise.all([
      this.prisma.student.findMany({ where: { enrollmentDate: { gte: from, lte: to }, ...(q.sectionId ? { enrollments: { some: inSection } } : {}) }, select: { enrollmentDate: true } }),
      this.prisma.student.findMany({ where: { archivedAt: { gte: from }, ...(q.sectionId ? { enrollments: { some: inSection } } : {}) }, select: { archivedAt: true, status: true } }),
      this.prisma.student.count({ where: { status: 'ACTIVE', ...(q.sectionId ? { enrollments: { some: inSection } } : {}) } }),
      this.prisma.section.findMany({ where: { yearId: year.id, id: q.sectionId }, include: { gradeLevel: true, _count: { select: { enrollments: true } } } }),
      // التجميع داخل القاعدة: سجلات سنة كاملة قد تبلغ مئات الآلاف
      this.prisma.$queryRaw<{ month: string; sectionId: string; here: number; n: number }[]>`
        SELECT to_char(s."date", 'YYYY-MM') AS month, s."sectionId", count(*) FILTER (WHERE r."status" IN ('PRESENT', 'LATE', 'LEFT_EARLY'))::int AS here, count(*) FILTER (WHERE r."status" <> 'REVIEW')::int AS n
        FROM "AttendanceRecord" r JOIN "AttendanceSession" s ON s."id" = r."sessionId"
        WHERE s."date" BETWEEN ${from}::date AND ${to}::date ${q.sectionId ? Prisma.sql`AND s."sectionId" = ${q.sectionId}` : Prisma.empty}
        GROUP BY 1, 2`,
      this.scores({ assessment: { sectionSubject: inSection } }, from, to),
      this.prisma.lessonProgress.groupBy({ by: ['studentId'], where: { masteredAt: { gte: from }, ...(q.sectionId ? { student: { enrollments: { some: inSection } } } : {}) }, _count: true }),
      this.prisma.scheduledLesson.groupBy({ by: ['status'], where: { date: { gte: from, lte: to }, startsAt: { lte: new Date() }, ...inSection }, _count: true }),
      this.prisma.referral.groupBy({ by: ['status'], _count: true }),
      this.prisma.discountRedemption.count({ where: { releasedAt: null, createdAt: { gte: from } } }),
      this.prisma.examAttempt.findMany({ where: { status: 'GRADED', submittedAt: { gte: from }, exam: { sectionSubject: inSection } }, select: { passed: true } }),
      this.prisma.certificate.count({ where: { status: 'ISSUED', issuedOn: { gte: from, lte: to } } }),
      this.prisma.inquiry.groupBy({ by: ['status'], where: { createdAt: { gte: from } }, _count: true }),
    ]);
    const months = this.months(from, to), rate = (r: typeof records) => pct(r.reduce((a, x) => a + x.here, 0), r.reduce((a, x) => a + x.n, 0));
    const left = archived.filter((s) => s.status !== 'GRADUATED').length;
    return {
      from: iso(from), to: iso(to), students: { active, joined: enrolled.length, left, retention: pct(active, active + left) },
      enrolment: months.map((month) => ({ month, value: enrolled.filter((e) => iso(e.enrollmentDate).startsWith(month)).length })),
      attendance: { rate: rate(records), months: months.map((month) => ({ month, value: rate(records.filter((r) => r.month === month)) })) },
      scores: { average: avg(scores.map((s) => (s.value! / s.assessment.maxScore) * 100)), months: this.byMonth(months, scores.map((s) => ({ month: iso(s.assessment.date).slice(0, 7), value: (s.value! / s.assessment.maxScore) * 100 }))), subjects: this.grouped(scores) },
      sections: sections.map((s) => { const r = records.filter((x) => x.sectionId === s.id), g = scores.filter((x) => x.assessment.sectionSubject.sectionId === s.id); return { id: s.id, name: groupName(s), students: s._count.enrollments, attendance: rate(r), average: avg(g.map((x) => (x.value! / x.assessment.maxScore) * 100)) }; }),
      learning: { lessonsMastered: progress.reduce((a, p) => a + p._count, 0), activeLearners: progress.length }, lessons: Object.fromEntries(lessons.map((l) => [l.status, l._count])),
      referrals: Object.fromEntries(referrals.map((r) => [r.status, r._count])), discountUses: redemptions, exams: { graded: exams.length, passRate: pct(exams.filter((e) => e.passed).length, exams.length) }, certificates, inquiries: Object.fromEntries(inquiries.map((i) => [i.status, i._count])),
    };
  }
}

@ApiTags('التحليلات')
@Controller('analytics')
@RequirePermissions('reports.view')
export class AnalyticsController {
  constructor(private s: AnalyticsService) {}
  @Get('platform') @RequirePermissions('reports.view', 'settings.manage') platform(@Query() q: RangeQuery) { return this.s.platform(q); }
  @Get('students/:id') student(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: RangeQuery) { return this.s.student(u, id, q); }
  @Get('teachers/:id') @RequirePermissions('reports.view', 'teachers.manage') teacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: RangeQuery) { return this.s.teacher(u, id, q); }
  @Get('me') me(@CurrentUser() u: AuthUser, @Query() q: RangeQuery) { return u.role === 'TEACHER' ? this.s.teacher(u, u.teacherId!, q) : null; }
}

@Module({ controllers: [AnalyticsController], providers: [AnalyticsService] })
export class AnalyticsModule {}
