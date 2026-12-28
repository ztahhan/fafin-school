import { Controller, ForbiddenException, Get, Injectable, Module, Param, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AttendanceStatus } from '@prisma/client';
import type { Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { hasPermission } from '../../common/auth-user';
import { round, toDateOnly, today as schoolToday } from '../../common/utils';
import { AssessmentsModule } from '../assessments/assessments.module';
import { GradingService } from '../assessments/grading.service';
import { sendExcel } from './excel';
import { groupName } from '../../core/levels';

const fmt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : v);

@Injectable()
export class ReportsService {
  constructor(private prisma: PrismaService, private scope: ScopeService, private grading: GradingService, private audit: AuditService) {}

  private assertExport(user: AuthUser, format?: string) {
    if (format === 'xlsx' && !hasPermission(user, 'reports.export')) throw new ForbiddenException('ليس لديك صلاحية تصدير التقارير');
  }

  // ------------------------------------------------------------ كشف علامات الطالب
  async transcript(user: AuthUser, studentId: string, yearId?: string) {
    await this.scope.assertStudentAccess(user, studentId);
    const student = await this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { id: true, fullName: true, studentNumber: true, gender: true, birthDate: true, motherName: true } });
    const enr = await this.scope.studentEnrollment(studentId, yearId);
    if (!enr) return { student, enrollment: null, terms: [], result: null };
    let ssIds: string[] | undefined;
    if (user.role === 'TEACHER') {
      const mine = await this.scope.teacherSectionSubjectIds(user.teacherId!);
      const isHomeroom = enr.section.homeroomTeacherId === user.teacherId;
      if (!isHomeroom) ssIds = (await this.prisma.sectionSubject.findMany({ where: { sectionId: enr.sectionId, id: { in: mine } }, select: { id: true } })).map((s) => s.id);
    }
    const approvedOnly = user.role !== 'ADMIN';
    const res = await this.grading.sectionResults(enr.sectionId, { approvedOnly, sectionSubjectIds: ssIds });
    const result = res.results.find((r) => r.studentId === studentId) ?? null;
    const settings = await this.prisma.schoolSettings.findUnique({ where: { id: 1 } });
    const year = await this.prisma.academicYear.findUnique({ where: { id: enr.yearId } });
    const att = await this.prisma.attendanceRecord.groupBy({
      by: ['status'],
      where: { studentId, session: { date: { gte: year!.startDate, lte: year!.endDate } } },
      _count: true,
    });
    return {
      school: { name: settings?.schoolName, principal: settings?.principalName },
      student,
      year,
      enrollment: enr,
      terms: res.terms,
      passMark: res.passMark,
      approvedOnly,
      result,
      classSize: res.results.length,
      attendance: Object.fromEntries(att.map((a) => [a.status, a._count])),
    };
  }

  async transcriptExport(user: AuthUser, studentId: string, res: Response, yearId?: string) {
    this.assertExport(user, 'xlsx');
    const t = await this.transcript(user, studentId, yearId);
    const cols = [{ header: 'المادة', key: 'subject', width: 22 }, { header: 'المعامل', key: 'coef', width: 10 }, ...t.terms.map((x) => ({ header: x.name, key: x.id, width: 14 })), { header: 'المعدل السنوي', key: 'year', width: 14 }];
    const rows: Record<string, unknown>[] = (t.result?.subjects ?? []).map((s) => ({ subject: s.subjectName, coef: s.coefficient, ...Object.fromEntries(t.terms.map((x) => [x.id, fmt(s.terms[x.id])])), year: fmt(s.year) }));
    rows.push({ subject: 'المعدل العام', coef: '', ...Object.fromEntries(t.terms.map((x) => [x.id, fmt(t.result?.termOverall[x.id])])), year: fmt(t.result?.yearOverall) });
    rows.push({ subject: 'الترتيب', year: t.result?.rank ? `${t.result.rank} من ${t.classSize}` : '—' });
    await this.audit.log({ userId: user.id, action: 'REPORT_EXPORTED', entity: 'Student', entityId: studentId, details: { report: 'transcript' } });
    return sendExcel(res, `كشف-علامات-${t.student.fullName}`, [
      { name: 'كشف العلامات', title: `كشف علامات الطالب: ${t.student.fullName} (${t.student.studentNumber})`, subtitle: `${t.enrollment ? groupName(t.enrollment.section) : ''} — ${t.year?.name ?? ''}`, columns: cols, rows },
    ]);
  }

  // ------------------------------------------------------------ تقرير المستوى
  async sectionGrades(user: AuthUser, sectionId: string, approvedOnly: boolean) {
    const section = await this.scope.assertSectionAccess(user, sectionId);
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    let ssIds: string[] | undefined;
    if (user.role === 'TEACHER' && section.homeroomTeacherId !== user.teacherId) {
      const mine = await this.scope.teacherSectionSubjectIds(user.teacherId!);
      ssIds = (await this.prisma.sectionSubject.findMany({ where: { sectionId, id: { in: mine } }, select: { id: true } })).map((s) => s.id);
    }
    const r = await this.grading.sectionResults(sectionId, { approvedOnly: user.role === 'ADMIN' ? approvedOnly : true, sectionSubjectIds: ssIds });
    const withData = r.results.filter((x) => x.yearOverall !== null);
    const subjectsStats = r.sectionSubjects.map((ss) => {
      const vals = r.results.map((x) => x.subjects.find((s) => s.sectionSubjectId === ss.id)?.year).filter((v): v is number => v !== null && v !== undefined);
      return {
        sectionSubjectId: ss.id,
        subject: ss.subject.name,
        average: vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length) : null,
        passRate: vals.length ? round((vals.filter((v) => v >= r.passMark).length / vals.length) * 100, 1) : null,
        max: vals.length ? Math.max(...vals) : null,
        min: vals.length ? Math.min(...vals) : null,
      };
    });
    return {
      section: r.section,
      terms: r.terms,
      passMark: r.passMark,
      subjects: r.sectionSubjects.map((s) => ({ id: s.id, name: s.subject.name, coefficient: s.coefficient })),
      results: r.results,
      stats: {
        students: r.results.length,
        average: withData.length ? round(withData.reduce((a, b) => a + b.yearOverall!, 0) / withData.length) : null,
        passed: r.results.filter((x) => x.passed === true).length,
        failed: r.results.filter((x) => x.passed === false).length,
        subjects: subjectsStats,
      },
    };
  }

  async sectionGradesExport(user: AuthUser, sectionId: string, approvedOnly: boolean, res: Response) {
    this.assertExport(user, 'xlsx');
    const d = await this.sectionGrades(user, sectionId, approvedOnly);
    const cols = [
      { header: 'الترتيب', key: 'rank', width: 8 },
      { header: 'رقم الطالب', key: 'num', width: 12 },
      { header: 'اسم الطالب', key: 'name', width: 28 },
      ...d.subjects.map((s) => ({ header: s.name, key: s.id, width: 12 })),
      { header: 'المعدل العام', key: 'overall', width: 12 },
      { header: 'النتيجة', key: 'result', width: 10 },
    ];
    const rows = d.results
      .slice()
      .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
      .map((r) => ({
        rank: r.rank ?? '—',
        num: r.studentNumber,
        name: r.fullName,
        ...Object.fromEntries(r.subjects.map((s) => [s.sectionSubjectId, fmt(s.year)])),
        overall: fmt(r.yearOverall),
        result: r.passed === null ? '—' : r.passed ? 'ناجح' : 'راسب',
      }));
    const statsRows = d.stats.subjects.map((s) => ({ subject: s.subject, avg: fmt(s.average), pass: s.passRate === null ? '—' : `${s.passRate}%`, max: fmt(s.max), min: fmt(s.min) }));
    const title = `${groupName(d.section)} — ${d.section.year.name}`;
    return sendExcel(res, `نتائج-${groupName(d.section)}`, [
      { name: 'النتائج', title: `نتائج ${title}`, columns: cols, rows },
      {
        name: 'إحصائيات المواد',
        title: `إحصائيات المواد — ${title}`,
        columns: [{ header: 'المادة', key: 'subject', width: 22 }, { header: 'المتوسط', key: 'avg' }, { header: 'نسبة النجاح', key: 'pass' }, { header: 'الأعلى', key: 'max' }, { header: 'الأدنى', key: 'min' }],
        rows: statsRows,
      },
    ]);
  }

  // ------------------------------------------------------------ تقرير الحضور
  async attendance(user: AuthUser, q: { sectionId?: string; from?: string; to?: string }) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const year = await this.scope.currentYear();
    const from = q.from ? toDateOnly(q.from) : year.startDate;
    const to = q.to ? toDateOnly(q.to) : schoolToday();
    let sectionIds: string[];
    if (q.sectionId) {
      await this.scope.assertSectionAccess(user, q.sectionId);
      sectionIds = [q.sectionId];
    } else if (user.role === 'TEACHER') {
      sectionIds = await this.scope.teacherSectionIds(user.teacherId!, year.id);
    } else {
      sectionIds = (await this.prisma.section.findMany({ where: { yearId: year.id }, select: { id: true } })).map((s) => s.id);
    }
    const enrollments = await this.prisma.enrollment.findMany({
      where: { sectionId: { in: sectionIds }, student: { status: 'ACTIVE' } },
      include: { student: { select: { id: true, fullName: true, studentNumber: true } }, section: { include: { gradeLevel: true } } },
      orderBy: [{ section: { gradeLevel: { number: 'asc' } } }, { student: { fullName: 'asc' } }],
    });
    const grouped = await this.prisma.attendanceRecord.groupBy({
      by: ['studentId', 'status'],
      where: { studentId: { in: enrollments.map((e) => e.studentId) }, session: { sectionId: { in: sectionIds }, date: { gte: from, lte: to } } },
      _count: true,
    });
    const rows = enrollments.map((e) => {
      const c = (s: AttendanceStatus) => grouped.find((g) => g.studentId === e.studentId && g.status === s)?._count ?? 0;
      const present = c('PRESENT');
      const absent = c('ABSENT');
      const late = c('LATE');
      const excused = c('EXCUSED');
      const leftEarly = c('LEFT_EARLY');
      const total = present + absent + late + excused + leftEarly;
      return {
        studentId: e.studentId,
        fullName: e.student.fullName,
        studentNumber: e.student.studentNumber,
        section: `${groupName(e.section)}`,
        present, absent, late, excused, leftEarly, total,
        rate: total ? round(((present + late + leftEarly) / total) * 100, 1) : null,
      };
    });
    const totals = rows.reduce((a, r) => ({ present: a.present + r.present, absent: a.absent + r.absent, late: a.late + r.late, excused: a.excused + r.excused, leftEarly: a.leftEarly + r.leftEarly }), { present: 0, absent: 0, late: 0, excused: 0, leftEarly: 0 });
    const all = totals.present + totals.absent + totals.late + totals.excused + totals.leftEarly;
    return { from, to, rows, totals: { ...totals, rate: all ? round(((totals.present + totals.late + totals.leftEarly) / all) * 100, 1) : null } };
  }

  async attendanceExport(user: AuthUser, q: { sectionId?: string; from?: string; to?: string }, res: Response) {
    this.assertExport(user, 'xlsx');
    const d = await this.attendance(user, q);
    return sendExcel(res, 'تقرير-الحضور', [
      {
        name: 'الحضور والغياب',
        title: 'تقرير الحضور والغياب',
        subtitle: `من ${d.from.toISOString().slice(0, 10)} إلى ${d.to.toISOString().slice(0, 10)}`,
        columns: [
          { header: 'رقم الطالب', key: 'studentNumber', width: 12 }, { header: 'الاسم', key: 'fullName', width: 28 }, { header: 'المستوى', key: 'section', width: 20 },
          { header: 'حضور', key: 'present', width: 9 }, { header: 'غياب', key: 'absent', width: 9 }, { header: 'تأخر', key: 'late', width: 9 }, { header: 'خروج مبكر', key: 'leftEarly', width: 10 }, { header: 'مبرر', key: 'excused', width: 9 }, { header: 'نسبة الحضور %', key: 'rate', width: 13 },
        ],
        rows: d.rows,
      },
    ]);
  }

  // ------------------------------------------------------------ أداء الأساتذة
  async teachers() {
    const year = await this.scope.currentYear();
    const teachers = await this.prisma.teacher.findMany({
      where: { archivedAt: null },
      include: { user: { select: { id: true, fullName: true } }, assignments: { where: { sectionSubject: { section: { yearId: year.id } } }, include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } } } } },
      orderBy: { user: { fullName: 'asc' } },
    });
    return Promise.all(
      teachers.map(async (t) => {
        const ssIds = t.assignments.map((a) => a.sectionSubjectId);
        const [assessments, homework, sessions, scores] = await Promise.all([
          this.prisma.assessment.groupBy({ by: ['status'], where: { sectionSubjectId: { in: ssIds }, term: { yearId: year.id } }, _count: true }),
          this.prisma.homework.count({ where: { sectionSubjectId: { in: ssIds } } }),
          this.prisma.attendanceSession.count({ where: { takenById: t.user.id, section: { yearId: year.id } } }),
          this.prisma.score.findMany({ where: { assessment: { sectionSubjectId: { in: ssIds }, status: 'APPROVED' }, value: { not: null } }, select: { value: true, assessment: { select: { maxScore: true } } } }),
        ]);
        const weekly = await this.prisma.timetableEntry.count({ where: { teacherId: t.id, yearId: year.id } });
        const c = (s: string) => assessments.find((a) => a.status === s)?._count ?? 0;
        return {
          teacherId: t.id,
          fullName: t.user.fullName,
          specialization: t.specialization,
          assignments: t.assignments.length,
          classes: t.assignments.map((a) => `${a.sectionSubject.subject.name} (${groupName(a.sectionSubject.section)})`).join('، '),
          weeklyPeriods: weekly,
          assessmentsDraft: c('DRAFT'),
          assessmentsSubmitted: c('SUBMITTED'),
          assessmentsApproved: c('APPROVED'),
          homework,
          attendanceSessions: sessions,
          studentsAverage: scores.length ? round((scores.reduce((a, s) => a + s.value! / s.assessment.maxScore, 0) / scores.length) * 100) : null,
        };
      }),
    );
  }

  // ------------------------------------------------------------ أداء المواد
  async subjects() {
    const year = await this.scope.currentYear();
    const sections = await this.prisma.section.findMany({ where: { yearId: year.id }, include: { gradeLevel: true }, orderBy: [{ gradeLevel: { number: 'asc' } }, { name: 'asc' }] });
    const settings = await this.grading.settings();
    const bySubject = new Map<string, { subject: string; values: number[]; sections: { section: string; average: number | null; passRate: number | null }[] }>();
    for (const sec of sections) {
      const r = await this.grading.sectionResults(sec.id, { approvedOnly: true });
      for (const ss of r.sectionSubjects) {
        const vals = r.results.map((x) => x.subjects.find((s) => s.sectionSubjectId === ss.id)?.year).filter((v): v is number => v !== null && v !== undefined);
        const e = bySubject.get(ss.subjectId) ?? { subject: ss.subject.name, values: [], sections: [] };
        e.values.push(...vals);
        e.sections.push({ section: `${groupName(sec)}`, average: vals.length ? round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, passRate: vals.length ? round((vals.filter((v) => v >= settings.passMark).length / vals.length) * 100, 1) : null });
        bySubject.set(ss.subjectId, e);
      }
    }
    return [...bySubject.values()]
      .map((e) => ({
        subject: e.subject,
        students: e.values.length,
        average: e.values.length ? round(e.values.reduce((a, b) => a + b, 0) / e.values.length) : null,
        passRate: e.values.length ? round((e.values.filter((v) => v >= settings.passMark).length / e.values.length) * 100, 1) : null,
        sections: e.sections,
      }))
      .sort((a, b) => a.subject.localeCompare(b.subject, 'ar'));
  }

  // ------------------------------------------------------------ تقرير الواجبات
  async homework(user: AuthUser, sectionId?: string) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const year = await this.scope.currentYear();
    const where: Record<string, unknown> = { sectionSubject: { section: { yearId: year.id, ...(sectionId ? { id: sectionId } : {}) } } };
    if (sectionId) await this.scope.assertSectionAccess(user, sectionId);
    if (user.role === 'TEACHER') where.sectionSubjectId = { in: await this.scope.teacherSectionSubjectIds(user.teacherId!, year.id) };
    const items = await this.prisma.homework.findMany({
      where,
      include: { sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } } }, teacher: { include: { user: { select: { fullName: true } } } }, statuses: { select: { status: true } } },
      orderBy: { dueDate: 'desc' },
      take: 500,
    });
    return items.map((h) => {
      const n = (s: string) => h.statuses.filter((x) => x.status === s).length;
      const students = h.sectionSubject.section._count.enrollments;
      const submitted = n('SUBMITTED') + n('LATE');
      return {
        id: h.id,
        title: h.title,
        subject: h.sectionSubject.subject.name,
        section: `${groupName(h.sectionSubject.section)}`,
        teacher: h.teacher?.user.fullName ?? '—',
        dueDate: h.dueDate,
        students,
        submitted,
        late: n('LATE'),
        missing: n('MISSING'),
        completion: students ? round((submitted / students) * 100, 1) : null,
      };
    });
  }

  // ------------------------------------------------------------ التقرير الإداري
  async adminSummary() {
    const year = await this.scope.currentYear();
    const [byStatus, byGender, sections, teachers, guardians, pending] = await Promise.all([
      this.prisma.student.groupBy({ by: ['status'], _count: true }),
      this.prisma.student.groupBy({ by: ['gender'], where: { status: 'ACTIVE' }, _count: true }),
      this.prisma.section.findMany({ where: { yearId: year.id }, include: { gradeLevel: true, homeroomTeacher: { include: { user: { select: { fullName: true } } } }, _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } }, subjects: true } } }, orderBy: [{ gradeLevel: { number: 'asc' } }, { name: 'asc' }] }),
      this.prisma.teacher.count({ where: { archivedAt: null } }),
      this.prisma.guardian.count(),
      this.prisma.assessment.count({ where: { status: 'SUBMITTED' } }),
    ]);
    const unassigned = await this.prisma.sectionSubject.count({ where: { section: { yearId: year.id }, assignments: { none: {} } } });
    const absentees = await this.prisma.attendanceRecord.groupBy({
      by: ['studentId'],
      where: { status: 'ABSENT', session: { section: { yearId: year.id } } },
      _count: true,
      orderBy: { _count: { studentId: 'desc' } },
      take: 10,
    });
    const absStudents = await this.prisma.student.findMany({ where: { id: { in: absentees.map((a) => a.studentId) } }, select: { id: true, fullName: true } });
    return {
      year,
      students: Object.fromEntries(byStatus.map((s) => [s.status, s._count])),
      gender: Object.fromEntries(byGender.map((s) => [s.gender, s._count])),
      teachers,
      guardians,
      pendingApprovals: pending,
      unassignedSubjects: unassigned,
      sections: sections.map((s) => ({ id: s.id, name: `${groupName(s)}`, students: s._count.enrollments, capacity: s.capacity, subjects: s._count.subjects, homeroom: s.homeroomTeacher?.user.fullName ?? null })),
      topAbsentees: absentees.map((a) => ({ studentId: a.studentId, fullName: absStudents.find((s) => s.id === a.studentId)?.fullName, absences: a._count })),
    };
  }
}

@ApiTags('التقارير')
@Controller('reports')
export class ReportsController {
  constructor(private s: ReportsService) {}

  @Get('student/:id/transcript') @RequirePermissions('reports.view')
  transcript(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response, @Query('yearId') yearId?: string, @Query('format') format?: string) {
    return format === 'xlsx' ? this.s.transcriptExport(u, id, res, yearId) : this.s.transcript(u, id, yearId);
  }

  @Get('section/:id/grades') @RequirePermissions('reports.view')
  section(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response, @Query('approvedOnly') approvedOnly?: string, @Query('format') format?: string) {
    const ao = approvedOnly !== 'false';
    return format === 'xlsx' ? this.s.sectionGradesExport(u, id, ao, res) : this.s.sectionGrades(u, id, ao);
  }

  @Get('attendance') @RequirePermissions('reports.view')
  attendance(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response, @Query('sectionId') sectionId?: string, @Query('from') from?: string, @Query('to') to?: string, @Query('format') format?: string) {
    const q = { sectionId, from, to };
    return format === 'xlsx' ? this.s.attendanceExport(u, q, res) : this.s.attendance(u, q);
  }

  @Get('teachers') @Roles('ADMIN') @RequirePermissions('reports.view')
  async teachers(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response, @Query('format') format?: string) {
    const rows = await this.s.teachers();
    if (format !== 'xlsx') return rows;
    if (!hasPermission(u, 'reports.export')) throw new ForbiddenException('ليس لديك صلاحية تصدير التقارير');
    return sendExcel(res, 'أداء-الأساتذة', [{
      name: 'أداء الأساتذة', title: 'تقرير أداء الأساتذة',
      columns: [
        { header: 'الأستاذ', key: 'fullName', width: 24 }, { header: 'الاختصاص', key: 'specialization' }, { header: 'عدد الإسنادات', key: 'assignments', width: 12 }, { header: 'حصص أسبوعية', key: 'weeklyPeriods', width: 12 },
        { header: 'تقييمات مسودة', key: 'assessmentsDraft', width: 12 }, { header: 'بانتظار الاعتماد', key: 'assessmentsSubmitted', width: 14 }, { header: 'معتمدة', key: 'assessmentsApproved', width: 10 },
        { header: 'الواجبات', key: 'homework', width: 10 }, { header: 'جلسات حضور', key: 'attendanceSessions', width: 12 }, { header: 'متوسط علامات الطلاب %', key: 'studentsAverage', width: 18 }, { header: 'المواد والمستويات', key: 'classes', width: 50 },
      ],
      rows,
    }]);
  }

  @Get('subjects') @Roles('ADMIN') @RequirePermissions('reports.view')
  async subjects(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response, @Query('format') format?: string) {
    const rows = await this.s.subjects();
    if (format !== 'xlsx') return rows;
    if (!hasPermission(u, 'reports.export')) throw new ForbiddenException('ليس لديك صلاحية تصدير التقارير');
    return sendExcel(res, 'أداء-المواد', [{
      name: 'أداء المواد', title: 'تقرير أداء المواد (العلامات المعتمدة)',
      columns: [{ header: 'المادة', key: 'subject', width: 22 }, { header: 'عدد الطلاب', key: 'students' }, { header: 'المتوسط', key: 'average' }, { header: 'نسبة النجاح %', key: 'passRate' }],
      rows,
    }]);
  }

  @Get('homework') @RequirePermissions('reports.view')
  async homework(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response, @Query('sectionId') sectionId?: string, @Query('format') format?: string) {
    const rows = await this.s.homework(u, sectionId);
    if (format !== 'xlsx') return rows;
    if (!hasPermission(u, 'reports.export')) throw new ForbiddenException('ليس لديك صلاحية تصدير التقارير');
    return sendExcel(res, 'تقرير-الواجبات', [{
      name: 'الواجبات', title: 'تقرير الواجبات',
      columns: [
        { header: 'الواجب', key: 'title', width: 28 }, { header: 'المادة', key: 'subject' }, { header: 'المستوى', key: 'section', width: 20 }, { header: 'الأستاذ', key: 'teacher', width: 20 },
        { header: 'موعد التسليم', key: 'due', width: 14 }, { header: 'الطلاب', key: 'students', width: 9 }, { header: 'سلّموا', key: 'submitted', width: 9 }, { header: 'متأخر', key: 'late', width: 9 }, { header: 'لم يسلّم', key: 'missing', width: 9 }, { header: 'نسبة الإنجاز %', key: 'completion', width: 13 },
      ],
      rows: rows.map((r) => ({ ...r, due: new Date(r.dueDate).toISOString().slice(0, 10) })),
    }]);
  }

  @Get('admin-summary') @Roles('ADMIN') @RequirePermissions('reports.view')
  async summary(@CurrentUser() u: AuthUser, @Res({ passthrough: true }) res: Response, @Query('format') format?: string) {
    const d = await this.s.adminSummary();
    if (format !== 'xlsx') return d;
    if (!hasPermission(u, 'reports.export')) throw new ForbiddenException('ليس لديك صلاحية تصدير التقارير');
    return sendExcel(res, 'التقرير-الإداري', [
      { name: 'المستويات', title: `التقرير الإداري — ${d.year.name}`, columns: [{ header: 'المستوى', key: 'name', width: 22 }, { header: 'الطلاب', key: 'students' }, { header: 'السعة', key: 'capacity' }, { header: 'المواد', key: 'subjects' }, { header: 'مشرف المستوى', key: 'homeroom', width: 22 }], rows: d.sections },
      { name: 'الأكثر غياباً', title: 'الطلاب الأكثر غياباً', columns: [{ header: 'الطالب', key: 'fullName', width: 28 }, { header: 'عدد الغيابات', key: 'absences' }], rows: d.topAbsentees },
    ]);
  }
}

@Module({ imports: [AssessmentsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
