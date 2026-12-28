import { Controller, Get, Injectable, Module, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../../prisma/prisma.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ATTENDED, today } from '../../common/utils';
import { groupName } from '../../core/levels';
import { DesignService, DesignModule } from '../rewards/design.module';
import { rankOf } from '../learning/learning.module';
import { ScheduleService } from '../schedule/schedule.service';

const DAY = 86_400_000;

@Injectable()
export class CenterService {
  constructor(private prisma: PrismaService, private scope: ScopeService, private schedule: ScheduleService, private designs: DesignService) {}

  /** أرقام مركز التحكم. كل قسم لمن يملك صلاحيته */
  async summary(user: AuthUser) {
    await this.schedule.sync();
    const can = (p: string) => user.permissions.includes(p as never), now = new Date(), day = today(), ago = (n: number) => new Date(+now - n * DAY), on = { status: 'SCHEDULED' as const }, p = this.prisma;
    const [lessons, education, finance, rewards] = await Promise.all([
      !can('timetable.view') ? null : (async () => {
        const [todayN, week, live, cancelled, replacements, leaves, zoomErrors, unavailable, past, taken] = await Promise.all([
          p.scheduledLesson.count({ where: { ...on, date: day } }), p.scheduledLesson.count({ where: { ...on, startsAt: { gt: now, lt: new Date(+now + 7 * DAY) } } }), p.scheduledLesson.count({ where: { ...on, startsAt: { lte: now }, endsAt: { gt: now } } }),
          p.scheduledLesson.count({ where: { status: 'CANCELLED', date: { gte: ago(30) } } }), p.lessonReplacement.count({ where: { status: 'PENDING' } }), p.teacherLeave.count({ where: { status: 'PENDING', endsAt: { gt: now } } }),
          p.scheduledLesson.count({ where: { ...on, startsAt: { gt: now }, online: true, zoomError: { not: null }, zoom: null } }), p.teacher.count({ where: { archivedAt: null, user: { isActive: true }, availability: { none: {} } } }),
          p.scheduledLesson.findMany({ where: { ...on, endsAt: { lt: now, gt: ago(7) } }, select: { sectionId: true, date: true, periodNo: true, reports: { select: { id: true }, take: 1 } } }),
          p.attendanceSession.findMany({ where: { date: { gte: ago(9) } }, select: { sectionId: true, date: true, periodNo: true } }),
        ]);
        const have = new Set(taken.map((t) => `${t.sectionId}|${+t.date}|${t.periodNo}`));
        return { today: todayN, week, live, cancelled, replacements, leaves, zoomErrors, unavailable, noAttendance: past.filter((l) => !have.has(`${l.sectionId}|${+l.date}|${l.periodNo}`)).length, noReport: past.filter((l) => !l.reports.length).length };
      })(),
      !can('learning.view') ? null : (async () => {
        const [corrections, review, reports, mastered, certificates, exams] = await Promise.all([
          p.attendanceChange.count({ where: { createdAt: { gte: ago(30) } } }), p.attendanceRecord.count({ where: { status: 'REVIEW' } }), p.lessonReport.count({ where: { publishedAt: { gte: ago(30) } } }),
          p.lessonProgress.count({ where: { masteredAt: { gte: ago(30) } } }), p.certificate.count({ where: { status: 'ISSUED', createdAt: { gte: ago(30) } } }), p.examAttempt.count({ where: { status: 'GRADED', gradedAt: { gte: ago(30) } } }),
        ]);
        return { corrections, review, reports, mastered, certificates, exams };
      })(),
      !can('finance.view') ? null : (async () => {
        const [subscriptions, balance, reserved, consumed, decisions, unused] = await Promise.all([
          p.subscription.count({ where: { status: 'ACTIVE', startsOn: { lte: day }, endsOn: { gte: day } } }), p.lessonCreditBucket.aggregate({ where: { closedAt: null, endsOn: { gte: day } }, _sum: { balance: true } }), p.lessonCreditUse.count({ where: { state: 'RESERVED' } }),
          p.lessonCreditUse.count({ where: { state: 'CHARGED', updatedAt: { gte: ago(30) } } }), p.lessonCreditUse.count({ where: { state: 'REVIEW' } }), p.lessonCreditBucket.count({ where: { closedAt: null, balance: { gt: 0 }, endsOn: { lt: day } } }),
        ]);
        return { subscriptions, balance: balance._sum.balance ?? 0, reserved, consumed, decisions: decisions + unused };
      })(),
      !can('rewards.manage') ? null : (async () => {
        const [granted, pending, active, top] = await Promise.all([
          p.studentAward.count({ where: { status: 'GRANTED', grantedAt: { gte: ago(30) } } }), p.studentAward.count({ where: { status: 'PENDING' } }), p.achievement.count({ where: { isActive: true } }),
          p.studentAward.groupBy({ by: ['achievementId'], where: { status: 'GRANTED' }, _count: true, orderBy: { _count: { achievementId: 'desc' } }, take: 5 }),
        ]);
        const names = await p.achievement.findMany({ where: { id: { in: top.map((t) => t.achievementId) } }, select: { id: true, nameAr: true, nameEn: true } });
        return { granted, pending, active, top: top.map((t) => ({ ...names.find((n) => n.id === t.achievementId)!, count: t._count })) };
      })(),
    ]);
    return { lessons, education, finance, rewards };
  }

  /** الملف التعليمي الموحد لطالب واحد. لا مقارنة بغيره */
  async profile(user: AuthUser, id: string) {
    await this.scope.assertStudentAccess(user, id);
    const p = this.prisma, parent = user.role === 'PARENT';
    const [s, enr, attendance, mastered, points, reports, homework, skills, certificates, awards, badges, exams] = await Promise.all([
      p.student.findUniqueOrThrow({ where: { id }, select: { id: true, fullName: true, birthDate: true } }), this.scope.studentEnrollment(id),
      p.attendanceRecord.groupBy({ by: ['status'], where: { studentId: id }, _count: true }),
      p.lessonProgress.findMany({ where: { studentId: id, masteredAt: { not: null } }, orderBy: { masteredAt: 'desc' }, select: { bestPercent: true, masteredAt: true, lesson: { select: { title: true, unit: { select: { curriculum: { select: { title: true } } } } } } } }),
      p.studentPoint.aggregate({ where: { studentId: id }, _sum: { points: true } }),
      p.lessonReport.findMany({ where: { studentId: id, publishedAt: { not: null } }, orderBy: { lesson: { startsAt: 'desc' } }, take: 5, select: { id: true, lessonId: true, understanding: true, strengths: true, improvements: true, parentNote: true, lesson: { select: { startsAt: true, sectionSubject: { select: { subject: { select: { name: true } } } } } } } }),
      p.homeworkStatus.groupBy({ by: ['status'], where: { studentId: id }, _count: true }),
      p.skillAssessment.findMany({ where: { studentId: id }, orderBy: { createdAt: 'desc' }, distinct: ['skill', 'subjectId'], select: { skill: true, percent: true, createdAt: true, subject: { select: { name: true } } } }),
      p.certificate.findMany({ where: { studentId: id, status: 'ISSUED' }, orderBy: { issuedOn: 'desc' }, select: { id: true, title: true, course: true, issuedOn: true } }),
      p.studentAward.findMany({ where: { studentId: id, status: 'GRANTED' }, orderBy: { grantedAt: 'desc' }, take: 12, select: { id: true, stage: true, snapshot: true, grantedAt: true } }), p.studentBadge.count({ where: { studentId: id } }),
      p.examAttempt.findMany({ where: { studentId: id, status: 'GRADED' }, orderBy: { gradedAt: 'desc' }, take: 10, select: { id: true, percent: true, passed: true, gradedAt: true, exam: { select: { title: true, sectionSubject: { select: { subject: { select: { name: true } } } } } } } }),
    ]);
    const subjects = enr ? await p.sectionSubject.findMany({ where: { sectionId: enr.sectionId }, select: { subject: { select: { id: true, name: true } }, assignments: { select: { teacher: { select: { user: { select: { fullName: true } } } } } } } }) : [];
    const n = (x: string) => attendance.find((a) => a.status === x)?._count ?? 0, total = attendance.reduce((a, x) => a + (x.status === 'REVIEW' ? 0 : x._count), 0), here = ATTENDED.reduce((a, x) => a + n(x), 0), pts = points._sum.points ?? 0;
    return {
      student: { id: s.id, fullName: s.fullName, birthDate: parent || user.role === 'ADMIN' ? s.birthDate : undefined }, level: enr ? groupName(enr.section) : null, stage: await this.designs.stageOf(id),
      subjects: subjects.map((x) => ({ ...x.subject, teachers: x.assignments.map((a) => a.teacher.user.fullName) })),
      attendance: { rate: total ? Math.round((here / total) * 100) : null, total, present: n('PRESENT'), late: n('LATE'), absent: n('ABSENT'), excused: n('EXCUSED'), leftEarly: n('LEFT_EARLY'), review: n('REVIEW') },
      mastered: { count: mastered.length, last: mastered.slice(0, 5).map((m) => ({ title: m.lesson.title, subject: m.lesson.unit.curriculum.title, percent: m.bestPercent, at: m.masteredAt })) },
      points: pts, ...rankOf(pts), homework: Object.fromEntries(homework.map((h) => [h.status, h._count])), skills: skills.map((x) => ({ ...x, subject: x.subject.name })),
      reports: reports.map(({ lesson, ...r }) => ({ ...r, startsAt: lesson.startsAt, subject: lesson.sectionSubject.subject.name })), certificates, awards, badges,
      exams: exams.map((e) => ({ id: e.id, title: e.exam.title, subject: e.exam.sectionSubject.subject.name, percent: e.percent, passed: e.passed, at: e.gradedAt })),
    };
  }
}

@ApiTags('مركز التحكم')
@Controller('center')
export class CenterController {
  constructor(private s: CenterService) {}
  @Get('summary') @Roles('ADMIN') @RequirePermissions('dashboard.view') summary(@CurrentUser() u: AuthUser) { return this.s.summary(u); }
  @Get('students/:id') @RequirePermissions('learning.view') profile(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.profile(u, id); }
}

@Module({ imports: [DesignModule], controllers: [CenterController], providers: [CenterService] })
export class CenterModule {}
