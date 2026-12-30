import { BadRequestException, Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { FinanceModule } from '../finance/finance.module';
import { FinanceService } from '../finance/finance.service';
import { ExpensesService } from '../finance/expenses.service';
import { ScheduleService } from '../schedule/schedule.service';
import { attended, paginate, toDateOnly, today as schoolToday } from '../../common/utils';

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService, private scope: ScopeService, private schedule: ScheduleService, private finance: FinanceService, private expenses: ExpensesService) {}

  /** مؤشرات المدة المختارة. ما لا يملك المستخدم صلاحيته يعود null، لا صفراً */
  async kpis(user: AuthUser, q: { from?: string; to?: string }) {
    const t = schoolToday(), to = q.to ? toDateOnly(q.to) : t, from = q.from ? toDateOnly(q.from) : new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
    if (to < from || +to - +from > 400 * 86_400_000) throw new BadRequestException('اختر مدة صحيحة لا تزيد على سنة');
    const has = (p: string) => user.permissions.includes(p), end = new Date(+to + 86_400_000), date = { gte: from, lte: to };
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    const [students, active, fresh, parents, teachers, stages, grades, sections, lessons, cancelled, marks, review, subs, due, net, unpaid] = await Promise.all([
      this.prisma.student.count({ where: { status: { not: 'ARCHIVED' } } }),
      this.prisma.student.count({ where: { status: 'ACTIVE' } }),
      this.prisma.student.count({ where: { createdAt: { gte: from, lt: end } } }),
      this.prisma.guardian.count({ where: { user: { isActive: true } } }),
      this.prisma.teacher.count({ where: { archivedAt: null, user: { isActive: true } } }),
      this.prisma.ageStage.count({ where: { levels: { some: { isOpen: true, isActive: true } } } }),
      this.prisma.gradeLevel.count({ where: { learningLevel: { isOpen: true, isActive: true } } }),
      this.prisma.section.count({ where: { yearId: year?.id ?? '', isActive: true, name: { not: '' }, gradeLevel: { learningLevel: { isOpen: true, isActive: true } } } }),
      this.prisma.scheduledLesson.count({ where: { date, status: 'SCHEDULED' } }),
      this.prisma.scheduledLesson.count({ where: { date, status: 'CANCELLED' } }),
      has('attendance.view') ? this.prisma.attendanceRecord.groupBy({ by: ['status'], where: { session: { date } }, _count: true }) : null,
      has('homework.view') ? this.prisma.homeworkSubmission.count({ where: { status: { in: ['SUBMITTED', 'REVIEWING'] } } }) : null,
      has('finance.view') ? this.prisma.subscription.count({ where: { status: 'ACTIVE', startsOn: { lte: t }, endsOn: { gte: t } } }) : null,
      has('finance.view') ? this.prisma.invoice.findMany({ where: { status: 'OPEN' }, select: { totalMinor: true, paidMinor: true, dueOn: true } }) : null,
      has('finance.view') ? this.expenses.net(from, to) : null,
      has('payroll.manage') ? this.prisma.payrollItem.findMany({ where: { run: { status: 'APPROVED' } }, include: { adjustments: true, payments: true } }) : null,
    ]);
    const of = (f: (s: (typeof marks & object)[number]['status']) => boolean) => marks!.filter((m) => f(m.status)).reduce((a, m) => a + m._count, 0), total = marks && of((s) => s !== 'REVIEW');
    return {
      from: from.toISOString().slice(0, 10), to: to.toISOString().slice(0, 10),
      people: { students, active, fresh, parents, teachers, stages, grades, sections },
      lessons: { planned: lessons, cancelled },
      attendance: marks && { attended: of(attended), absent: of((s) => s === 'ABSENT'), late: of((s) => s === 'LATE'), rate: total ? Math.round((of(attended) / total) * 100) : null },
      homeworkToReview: review,
      finance: net && { currency: (await this.prisma.financeSettings.findUnique({ where: { id: 1 } }))?.currency ?? 'USD', activeSubscriptions: subs, dueInvoices: due!.length, overdueInvoices: due!.filter((i) => i.dueOn < t).length, dueMinor: due!.reduce((a, i) => a + i.totalMinor - i.paidMinor, 0), revenueMinor: net.collectedMinor - net.refundedMinor, expensesMinor: net.expensesMinor + net.payrollMinor + net.campaignsMinor, netMinor: net.netMinor, pendingPayroll: net.pendingPayroll },
      teacherDueMinor: unpaid && unpaid.reduce((a, i) => a + i.baseMinor + i.adjustments.reduce((b, x) => b + x.amountMinor, 0) - i.payments.reduce((b, x) => b + x.amountMinor, 0), 0),
    };
  }

  /** ما ينتظر الإدارة، وأرقام المالية لمن يملك صلاحيتها فقط */
  private async work(user: AuthUser) {
    const has = (p: string) => user.permissions.includes(p);
    const now = new Date(), t = schoolToday(), month = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
    const [lessonsLeft, inquiries, applications, exams, reports, deletions] = await Promise.all([
      this.prisma.scheduledLesson.count({ where: { date: t, status: 'SCHEDULED', endsAt: { gt: now } } }),
      has('students.manage') ? this.prisma.inquiry.count({ where: { status: 'NEW' } }) : 0,
      has('teachers.manage') ? this.prisma.teacherApplication.count({ where: { status: 'NEW' } }) : 0,
      has('exams.manage') ? this.prisma.examAttempt.count({ where: { status: 'SUBMITTED' } }) : 0,
      has('moderation.manage') ? this.prisma.messageReport.count({ where: { status: 'OPEN' } }) : 0,
      has('privacy.manage') ? this.prisma.deletionRequest.count({ where: { status: 'PENDING' } }) : 0,
    ]);
    const finance = has('finance.view') ? await this.finance.report(month.toISOString().slice(0, 10), t.toISOString().slice(0, 10)) : null;
    return {
      lessonsLeft, todo: { inquiries, applications, exams, reports, deletions },
      finance: finance && { currency: finance.currency, collectedMinor: finance.collectedMinor, outstandingMinor: finance.outstandingMinor, overdueMinor: finance.overdueMinor, active: finance.subscriptions.active, expired: finance.subscriptions.expired },
    };
  }

  async admin(user: AuthUser) {
    const work = await this.work(user);
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, include: { terms: { orderBy: { order: 'asc' } } } });
    const today = schoolToday();
    const [students, teachers, guardians, sections, pending, todaySessions, todayAbsent, recentAudit, homeworkWeek, byGrade] = await Promise.all([
      this.prisma.student.count({ where: { status: 'ACTIVE' } }),
      this.prisma.teacher.count({ where: { archivedAt: null } }),
      this.prisma.guardian.count(),
      year ? this.prisma.section.count({ where: { yearId: year.id } }) : 0,
      this.prisma.assessment.findMany({
        where: { status: 'SUBMITTED' },
        include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } }, teacher: { include: { user: { select: { fullName: true } } } } },
        orderBy: { submittedAt: 'asc' },
        take: 8,
      }),
      this.prisma.attendanceSession.count({ where: { date: today } }),
      this.prisma.attendanceRecord.count({ where: { status: 'ABSENT', session: { date: today } } }),
      this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 8, include: { user: { select: { fullName: true } } } }),
      this.prisma.homework.count({ where: { dueDate: { gte: new Date(), lte: new Date(Date.now() + 7 * 86400000) } } }),
      year
        ? this.prisma.gradeLevel.findMany({ orderBy: { number: 'asc' }, select: { name: true, stage: true, learningLevel: { select: { age: true } }, sections: { where: { yearId: year.id }, select: { _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } } })
        : [],
    ]);
    const sees = (p: string) => user.permissions.includes(p);
    const pendingCount = await this.prisma.assessment.count({ where: { status: 'SUBMITTED' } });
    const unenrolled = year ? await this.prisma.student.count({ where: { status: 'ACTIVE', enrollments: { none: { yearId: year.id } } } }) : 0;
    // إجماليات التوزيع: المواد، المواد المقررة على الصفوف بلا معلم، المعلمون بلا مواد
    const [subjects, sectionSubjects, uncovered, teachersWithoutSubjects, linkedSubjects] = await Promise.all([
      this.prisma.subject.count({ where: { isActive: true } }),
      year ? this.prisma.sectionSubject.count({ where: { section: { yearId: year.id } } }) : 0,
      year ? this.prisma.sectionSubject.count({ where: { section: { yearId: year.id }, assignments: { none: {} } } }) : 0,
      this.prisma.teacher.count({ where: { archivedAt: null, subjects: { none: {} } } }),
      this.prisma.subject.findMany({ where: { isActive: true, requiredTeachers: { not: null } }, select: { requiredTeachers: true, _count: { select: { teachers: { where: { teacher: { archivedAt: null } } } } } } }),
    ]);
    const subjectsShort = linkedSubjects.filter((s) => (s.requiredTeachers ?? 0) > s._count.teachers).length;
    return {
      work,
      year,
      counts: { students, teachers, guardians, sections, subjects, sectionSubjects, uncovered, subjectsShort, teachersWithoutSubjects, pendingApprovals: pendingCount, todaySessions, todayAbsent, homeworkWeek, unenrolled },
      pending: sees('assessments.view') ? pending : [],
      recentAudit: sees('audit.view') ? recentAudit : [],
      byGrade: byGrade.map((g) => ({ name: g.name, stage: g.stage, age: g.learningLevel?.age ?? null, students: g.sections.reduce((a, s) => a + s._count.enrollments, 0), sections: g.sections.length })),
    };
  }

  async teacher(user: AuthUser) {
    const year = await this.scope.currentYear();
    const ssIds = await this.scope.teacherSectionSubjectIds(user.teacherId!, year.id);
    const today = schoolToday();
    const [classes, todayEntries, drafts, returned, homework, notes, students] = await Promise.all([
      this.prisma.sectionSubject.findMany({ where: { id: { in: ssIds } }, include: { subject: true, section: { include: { gradeLevel: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } } }),
      this.schedule.teacherDay(user.teacherId!, year.id, today),
      this.prisma.assessment.count({ where: { sectionSubjectId: { in: ssIds }, status: 'DRAFT' } }),
      this.prisma.assessment.findMany({ where: { sectionSubjectId: { in: ssIds }, status: 'DRAFT', reviewNote: { not: null } }, include: { sectionSubject: { include: { subject: true } } }, take: 5 }),
      this.prisma.homework.findMany({ where: { sectionSubjectId: { in: ssIds }, dueDate: { gte: new Date() } }, include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } } }, orderBy: { dueDate: 'asc' }, take: 5 }),
      this.prisma.studentNote.count({ where: { authorId: user.id } }),
      this.prisma.student.count({ where: { AND: [await this.scope.studentScopeWhere(user), { status: 'ACTIVE' }] } }),
    ]);
    const sessions = await this.prisma.attendanceSession.findMany({ where: { date: today, OR: todayEntries.map((e) => ({ sectionId: e.sectionId, periodNo: e.periodNo })) } });
    return {
      year,
      counts: { classes: classes.length, students, drafts, notes, todayPeriods: todayEntries.length },
      classes,
      today: todayEntries.map((e) => ({ ...e, recorded: sessions.some((s) => s.sectionId === e.sectionId && s.periodNo === e.periodNo) })),
      returned,
      homework,
    };
  }

  async parent(user: AuthUser) {
    const ids = await this.scope.parentStudentIds(user.guardianId!);
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    const children = await this.prisma.student.findMany({
      where: { id: { in: ids }, status: { not: 'ARCHIVED' } },
      select: { id: true, fullName: true, studentNumber: true, gender: true, enrollments: { where: year ? { yearId: year.id } : {}, include: { section: { include: { gradeLevel: true } } } } },
    });
    const result = await Promise.all(
      children.map(async (c) => {
        const sectionId = c.enrollments[0]?.sectionId;
        const [absences, upcoming, recentScores, notes] = await Promise.all([
          this.prisma.attendanceRecord.count({ where: { studentId: c.id, status: 'ABSENT', ...(year ? { session: { date: { gte: year.startDate } } } : {}) } }),
          sectionId ? this.prisma.homework.count({ where: { sectionSubject: { sectionId }, dueDate: { gte: new Date() } } }) : 0,
          this.prisma.score.findMany({
            where: { studentId: c.id, assessment: { status: 'APPROVED' } },
            include: { assessment: { include: { sectionSubject: { include: { subject: true } } } } },
            orderBy: { assessment: { approvedAt: 'desc' } },
            take: 4,
          }),
          this.prisma.studentNote.count({ where: { studentId: c.id, visibleToParent: true } }),
        ]);
        return {
          id: c.id,
          fullName: c.fullName,
          studentNumber: c.studentNumber,
          section: c.enrollments[0]?.section ?? null,
          absences,
          upcomingHomework: upcoming,
          notes,
          recentScores: recentScores.map((s) => ({ subject: s.assessment.sectionSubject.subject.name, title: s.assessment.title, value: s.value, absent: s.absent, maxScore: s.assessment.maxScore })),
        };
      }),
    );
    const announcements = await this.prisma.announcement.count({ where: { AND: [await this.scope.announcementWhere(user), { createdAt: { gte: new Date(Date.now() - 14 * 86400000) } }] } });
    return { year, children: result, recentAnnouncements: announcements };
  }

  async audit(q: { entity?: string; action?: string; userId?: string; page?: number; from?: string; to?: string }) {
    const { skip, take, page, pageSize } = paginate(q.page, 50);
    const where: Prisma.AuditLogWhereInput = {
      ...(q.entity ? { entity: q.entity } : {}),
      ...(q.action ? { action: { contains: q.action } } : {}),
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to}T23:59:59Z`) } : {}) } } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, include: { user: { select: { fullName: true, role: true, username: true } } }, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  /** سجل عمليات المستخدم نفسه فقط (لتطبيق المعلمين): بلا عناوين IP وبلا تفاصيل العلامات */
  async myActivity(user: AuthUser, page?: number) {
    const { skip, take, page: p, pageSize } = paginate(page, 30);
    const where: Prisma.AuditLogWhereInput = { userId: user.id };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take, select: { id: true, action: true, entity: true, entityId: true, details: true, createdAt: true } }),
      this.prisma.auditLog.count({ where }),
    ]);
    const items = rows.map(({ details, ...r }) => {
      const d = (details ?? {}) as Record<string, unknown>;
      return { ...r, client: typeof d.client === 'string' ? d.client : null, title: typeof d.title === 'string' ? d.title : null };
    });
    return { items, total, page: p, pageSize };
  }
}

@ApiTags('لوحات التحكم وسجل العمليات')
@Controller()
export class DashboardController {
  constructor(private s: DashboardService) {}

  @Get('dashboard/admin') @Roles('ADMIN') @RequirePermissions('dashboard.view')
  admin(@CurrentUser() u: AuthUser) { return this.s.admin(u); }
  @Get('dashboard/kpis') @Roles('ADMIN') @RequirePermissions('dashboard.view')
  kpis(@CurrentUser() u: AuthUser, @Query('from') from?: string, @Query('to') to?: string) { return this.s.kpis(u, { from, to }); }
  @Get('dashboard/teacher') @Roles('TEACHER') @RequirePermissions('dashboard.view')
  teacher(@CurrentUser() u: AuthUser) { return this.s.teacher(u); }
  @Get('dashboard/parent') @Roles('PARENT') @RequirePermissions('dashboard.view')
  parent(@CurrentUser() u: AuthUser) { return this.s.parent(u); }

  @Get('my/activity') @Roles('TEACHER')
  myActivity(@CurrentUser() u: AuthUser, @Query('page') page?: number) { return this.s.myActivity(u, page); }

  @Get('audit') @RequirePermissions('audit.view')
  audit(@Query('entity') entity?: string, @Query('action') action?: string, @Query('userId') userId?: string, @Query('page') page?: number, @Query('from') from?: string, @Query('to') to?: string) {
    return this.s.audit({ entity, action, userId, page, from, to });
  }
}

@Module({ imports: [FinanceModule], controllers: [DashboardController], providers: [DashboardService] })
export class DashboardModule {}
