import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import ExcelJS from 'exceljs';
import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { client, createApp, createFixtures, Fixtures, login, PASSWORD, todayIso } from './helpers';
import { resetDb } from './reset-db';
import { ensureLevelGroups } from '../src/core/levels';

/**
 * اختبارات تكامل على قاعدة fafin_test: المصادقة، الصلاحيات ونطاق البيانات،
 * دورة العلامات والاعتماد، منع تكرار الحضور، منع تعارض الجدول، أرشفة السنوات.
 */
describe('Fafin school platform (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  let admin: ReturnType<typeof client>;
  let t1: ReturnType<typeof client>;
  let t2: ReturnType<typeof client>;
  let p1: ReturnType<typeof client>;
  let p2: ReturnType<typeof client>;

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    admin = client(app, await login(app, 'admin2'));
    t1 = client(app, await login(app, 'teacher1'));
    t2 = client(app, await login(app, 'teacher2'));
    p1 = client(app, await login(app, 'parent1'));
    p2 = client(app, await login(app, 'parent2'));
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // ------------------------------------------------------------------ المصادقة
  describe('Authentication', () => {
    it('rejects requests without a token', async () => {
      await client(app).get('/api/auth/me').expect(401);
      await client(app).get('/api/students').expect(401);
    });

    it('rejects a wrong password', async () => {
      await client(app).post('/api/auth/login', { username: 'teacher1', password: 'wrong-password' }).expect(401);
    });

    it('lets only parents sign in to the mobile app, with a token scoped like the web one', async () => {
      const pw = PASSWORD;
      await client(app).post('/api/auth/mobile-login', { username: 'teacher1', password: pw }).expect(403);
      await client(app).post('/api/auth/mobile-login', { username: 'admin2', password: pw }).expect(403);
      await client(app).post('/api/auth/mobile-login', { username: 'parent1', password: 'wrong-password' }).expect(401);
      const r = await client(app).post('/api/auth/mobile-login', { username: 'parent1', password: pw }).expect(200);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(r.body.user.role).toBe('PARENT');
      const m = client(app, r.body.accessToken);
      const kids = await m.get('/api/my/children').expect(200);
      expect(kids.body.map((k: { id: string }) => k.id)).toEqual([f.s1.id]);
      await m.get(`/api/students/${f.s2.id}`).expect(403);
      await m.get('/api/users').expect(403);
      // ترويسة Authorization تتقدم على ملف ارتباط قديم لمستخدم آخر
      const teacherToken = await login(app, 'teacher1');
      const both = await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', `fafin_token=${teacherToken}`).set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);
      expect(both.body.role).toBe('PARENT');
    });

    it('lets only teachers sign in to the teachers app, scoped to their own assignments', async () => {
      const pw = PASSWORD;
      await client(app).post('/api/auth/teacher-mobile-login', { username: 'parent1', password: pw }).expect(403);
      await client(app).post('/api/auth/teacher-mobile-login', { username: 'admin2', password: pw }).expect(403);
      await client(app).post('/api/auth/teacher-mobile-login', { username: 'teacher1', password: 'wrong-password' }).expect(401);
      // تطبيق أولياء الأمور ما زال يرفض المعلم
      await client(app).post('/api/auth/mobile-login', { username: 'teacher1', password: pw }).expect(403);
      const r = await client(app).post('/api/auth/teacher-mobile-login', { username: 'teacher1', password: pw }).expect(200);
      expect(r.headers['set-cookie']).toBeUndefined();
      expect(r.body.user.role).toBe('TEACHER');
      const m = client(app, r.body.accessToken);
      const t = await m.get('/api/my/teaching').expect(200);
      expect(t.body.sectionSubjects.length).toBeGreaterThan(0);
      await m.get('/api/users').expect(403);
      await m.get('/api/audit').expect(403);
      await m.get('/api/my/children').expect(403);
      // سجل العمليات: عمليات المعلم نفسه فقط
      const act = await m.get('/api/my/activity').expect(200);
      expect(act.body.items.length).toBeGreaterThan(0);
      expect(act.body.items.every((i: { ip?: string }) => i.ip === undefined)).toBe(true);
      expect(act.body.items.some((i: { action: string; client: string | null }) => i.action === 'LOGIN' && i.client === 'mobile-teacher')).toBe(true);
      await p1.get('/api/my/activity').expect(403);
    });

    it('forces the initial admin to change the password before anything else', async () => {
      const token = await login(app, process.env.INITIAL_ADMIN_USERNAME || 'admin', process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMe!2026');
      const c = client(app, token);
      const me = await c.get('/api/auth/me').expect(200);
      expect(me.body.mustChangePassword).toBe(true);
      await c.get('/api/students').expect(403);
      await c.post('/api/auth/change-password', { currentPassword: process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMe!2026', newPassword: 'weak' }).expect(400);
      await c.post('/api/auth/change-password', { currentPassword: process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMe!2026', newPassword: 'NewStrong#2027' }).expect((r) => expect([200, 201]).toContain(r.status));
      // الرمز القديم أُبطل بعد تغيير كلمة المرور
      await c.get('/api/students').expect(401);
      const fresh = client(app, await login(app, process.env.INITIAL_ADMIN_USERNAME || 'admin', 'NewStrong#2027'));
      await fresh.get('/api/students').expect(200);
    });
  });

  // ------------------------------------------------------------------ الصلاحيات والنطاق
  describe('Permissions and data scope', () => {
    it('blocks non-admins from admin endpoints', async () => {
      for (const c of [t1, p1]) {
        await c.get('/api/users').expect(403);
        await c.get('/api/audit').expect(403);
        await c.get('/api/permissions/catalog').expect(403);
        await c.post('/api/students', { firstName: 'x', fatherName: 'y', lastName: 'z', gender: 'MALE' }).expect(403);
      }
    });

    it('limits a teacher to the students of his own sections', async () => {
      const list = await t1.get('/api/students?pageSize=100').expect(200);
      const ids = list.body.items.map((s: { id: string }) => s.id).sort();
      expect(ids).toEqual([f.s1.id, f.s2.id].sort());
      await t1.get(`/api/students/${f.s1.id}`).expect(200);
      await t1.get(`/api/students/${f.s3.id}`).expect(403);
      await t1.get(`/api/sections/${f.secB.id}`).expect(403);
      // الأستاذ الثاني يدرّس في الشعبتين
      const list2 = await t2.get('/api/students?pageSize=100').expect(200);
      expect(list2.body.total).toBe(3);
    });

    it('limits a parent to his own children', async () => {
      await p1.get(`/api/students/${f.s1.id}`).expect(200);
      await p1.get(`/api/students/${f.s2.id}`).expect(403);
      await p1.get(`/api/grades/student/${f.s3.id}`).expect(403);
      await p1.get(`/api/attendance/student/${f.s2.id}`).expect(403);
      await p1.get('/api/assessments').expect(403);
      const kids = await p1.get('/api/my/children').expect(200);
      expect(kids.body.map((k: { id: string }) => k.id)).toEqual([f.s1.id]);
    });

    it('prevents a teacher from creating assessments outside his assignments', async () => {
      await t1
        .post('/api/assessments', { sectionSubjectId: f.ssBMath.id, termId: f.t1.id, title: 'خارج النطاق', type: 'QUIZ', maxScore: 20, weight: 10, date: todayIso() })
        .expect(403);
    });

    it('applies per-user permission overrides immediately', async () => {
      await t1.get('/api/homework').expect(200);
      await admin.put(`/api/users/${f.teacher1.user.id}/permissions`, { overrides: [{ permission: 'homework.view', granted: false }] }).expect(200);
      await t1.get('/api/homework').expect(403);
      await admin.put(`/api/users/${f.teacher1.user.id}/permissions`, { overrides: [] }).expect(200);
      await t1.get('/api/homework').expect(200);
    });

    it('refuses to grant admin-only permissions to a teacher', async () => {
      await admin.put(`/api/users/${f.teacher1.user.id}/permissions`, { overrides: [{ permission: 'users.manage', granted: true }] }).expect(400);
    });
  });

  // ------------------------------------------------------------------ العلامات
  describe('Grades workflow', () => {
    let quizId: string;
    let examId: string;

    it('lets the teacher create assessments and enter scores within max score', async () => {
      const q = await t1.post('/api/assessments', { sectionSubjectId: f.ssAMath.id, termId: f.t1.id, title: 'اختبار قصير', type: 'QUIZ', maxScore: 20, weight: 40, date: todayIso() }).expect(201);
      quizId = q.body.id;
      const e = await t1.post('/api/assessments', { sectionSubjectId: f.ssAMath.id, termId: f.t1.id, title: 'امتحان', type: 'MIDTERM', maxScore: 100, weight: 60, date: todayIso() }).expect(201);
      examId = e.body.id;
      await t1.put(`/api/assessments/${quizId}/scores`, { scores: [{ studentId: f.s1.id, value: 25 }] }).expect(400); // أكبر من العلامة العظمى
      await t1.put(`/api/assessments/${quizId}/scores`, { scores: [{ studentId: f.s3.id, value: 10 }] }).expect(400); // طالب من شعبة أخرى
      await t1.put(`/api/assessments/${quizId}/scores`, { scores: [{ studentId: f.s1.id, value: 10 }, { studentId: f.s2.id, absent: true }] }).expect(200);
    });

    it('refuses submitting an assessment with missing scores', async () => {
      await t1.put(`/api/assessments/${examId}/scores`, { scores: [{ studentId: f.s1.id, value: 80 }] }).expect(200);
      await t1.post(`/api/assessments/${examId}/submit`).expect(400);
      await t1.put(`/api/assessments/${examId}/scores`, { scores: [{ studentId: f.s2.id, value: 50 }] }).expect(200);
    });

    it('hides unapproved grades from parents', async () => {
      await t1.post(`/api/assessments/${quizId}/submit`).expect(200);
      await t1.post(`/api/assessments/${examId}/submit`).expect(200);
      const g = await p1.get(`/api/grades/student/${f.s1.id}`).expect(200);
      expect(g.body.assessments).toHaveLength(0);
    });

    it('only lets admins approve, then parents see grades and the computed average', async () => {
      await t1.post(`/api/assessments/${quizId}/approve`).expect(403);
      await admin.post(`/api/assessments/${quizId}/approve`).expect(200);
      await admin.post(`/api/assessments/${examId}/approve`).expect(200);
      const g = await p1.get(`/api/grades/student/${f.s1.id}`).expect(200);
      expect(g.body.assessments.map((a: { id: string }) => a.id).sort()).toEqual([quizId, examId].sort());
      const math = g.body.result.subjects.find((s: { sectionSubjectId: string }) => s.sectionSubjectId === f.ssAMath.id);
      // (10/20 × 40 + 80/100 × 60) / 100 × 100 = 68
      expect(math.terms[f.t1.id]).toBeCloseTo(68, 2);
    });

    it('locks approved grades against teacher edits', async () => {
      await t1.put(`/api/assessments/${quizId}/scores`, { scores: [{ studentId: f.s1.id, value: 20 }] }).expect((r) => expect([400, 403]).toContain(r.status));
      await t1.del(`/api/assessments/${quizId}`).expect((r) => expect([400, 403]).toContain(r.status));
      const score = await prisma.score.findUniqueOrThrow({ where: { assessmentId_studentId: { assessmentId: quizId, studentId: f.s1.id } } });
      expect(score.value).toBe(10);
    });

    it('requires a documented reason to reopen approved grades and audits it', async () => {
      await admin.post(`/api/assessments/${quizId}/reopen`, { reason: 'قصير' }).expect(400);
      await admin.post(`/api/assessments/${quizId}/reopen`, { reason: 'خطأ في جمع علامة الطالب الأول بعد مراجعة الورقة' }).expect(200);
      const a = await prisma.assessment.findUniqueOrThrow({ where: { id: quizId } });
      expect(a.status).toBe('DRAFT');
      const log = await prisma.auditLog.findFirst({ where: { action: 'GRADES_REOPENED', entityId: quizId } });
      expect(log).not.toBeNull();
      expect(JSON.stringify(log!.details)).toContain('خطأ في جمع');
      const g = await p1.get(`/api/grades/student/${f.s1.id}`).expect(200);
      expect(g.body.assessments.map((x: { id: string }) => x.id)).toEqual([examId]);
    });

    it('audits score changes and supports returning to the teacher with a note', async () => {
      await t1.put(`/api/assessments/${quizId}/scores`, { scores: [{ studentId: f.s1.id, value: 12 }] }).expect(200);
      const log = await prisma.auditLog.findFirst({ where: { action: 'SCORES_UPDATED', entityId: quizId }, orderBy: { createdAt: 'desc' } });
      expect(log).not.toBeNull();
      await t1.post(`/api/assessments/${quizId}/submit`).expect(200);
      await admin.post(`/api/assessments/${quizId}/return`, { note: 'يرجى مراجعة علامة الطالب الثاني' }).expect(200);
      const a = await prisma.assessment.findUniqueOrThrow({ where: { id: quizId } });
      expect(a.status).toBe('DRAFT');
      expect(a.reviewNote).toContain('مراجعة');
    });
  });

  // ------------------------------------------------------------------ الحضور
  describe('Attendance', () => {
    const sheet = (records: { studentId: string; status: string }[], extra: object = {}) => ({ sectionId: f.secA.id, date: todayIso(), periodNo: 1, records, ...extra });

    it('records attendance and updates instead of duplicating', async () => {
      await t1.put('/api/attendance/sheet', sheet([{ studentId: f.s1.id, status: 'ABSENT' }, { studentId: f.s2.id, status: 'PRESENT' }])).expect(200);
      await t1.put('/api/attendance/sheet', sheet([{ studentId: f.s1.id, status: 'LATE' }, { studentId: f.s2.id, status: 'PRESENT' }])).expect(200);
      const sessions = await prisma.attendanceSession.findMany({ where: { sectionId: f.secA.id, periodNo: 1 }, include: { records: true } });
      expect(sessions).toHaveLength(1);
      expect(sessions[0].records).toHaveLength(2);
      expect(sessions[0].records.find((r) => r.studentId === f.s1.id)?.status).toBe('LATE');
    });

    it('rejects duplicates, foreign students, future dates and foreign sections', async () => {
      await t1.put('/api/attendance/sheet', sheet([{ studentId: f.s1.id, status: 'ABSENT' }, { studentId: f.s1.id, status: 'PRESENT' }])).expect(400);
      await t1.put('/api/attendance/sheet', sheet([{ studentId: f.s3.id, status: 'ABSENT' }])).expect(400);
      const future = new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
      await t1.put('/api/attendance/sheet', sheet([{ studentId: f.s1.id, status: 'ABSENT' }], { date: future })).expect(400);
      await t1.put('/api/attendance/sheet', { sectionId: f.secB.id, date: todayIso(), periodNo: 1, records: [{ studentId: f.s3.id, status: 'ABSENT' }] }).expect(403);
      await p1.put('/api/attendance/sheet', sheet([{ studentId: f.s1.id, status: 'ABSENT' }])).expect(403);
    });

    it('notifies the parent of an absence and shows it in the child summary', async () => {
      const n = await prisma.notification.count({ where: { userId: f.parent1.user.id } });
      expect(n).toBeGreaterThan(0);
      await p1.get(`/api/attendance/student/${f.s1.id}`).expect(200);
    });
  });

  // ------------------------------------------------------------------ الجدول
  describe('Timetable conflicts', () => {
    let workDay: number;
    let offDay: number | undefined;

    beforeAll(async () => {
      const s = await admin.get('/api/settings').expect(200);
      const days: number[] = s.body.workDays;
      workDay = days[0];
      offDay = [0, 1, 2, 3, 4, 5, 6].find((d) => !days.includes(d));
    });

    it('places a period for an assigned teacher', async () => {
      await admin.post('/api/timetable', { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, day: workDay, periodNo: 1 }).expect(201);
    });

    it('rejects a second period for the same section at the same time', async () => {
      await admin.post('/api/timetable', { sectionSubjectId: f.ssAAr.id, teacherId: f.teacher2.id, day: workDay, periodNo: 1 }).expect(409);
    });

    it('rejects the same teacher in two sections at the same time', async () => {
      await admin.post('/api/timetable', { sectionSubjectId: f.ssAAr.id, teacherId: f.teacher2.id, day: workDay, periodNo: 2 }).expect(201);
      await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id, day: workDay, periodNo: 2 }).expect(409);
    });

    it('rejects unassigned teachers and non-working days', async () => {
      await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher1.id, day: workDay, periodNo: 3 }).expect(400);
      if (offDay !== undefined) await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id, day: offDay, periodNo: 3 }).expect(400);
    });

    it('does not let teachers edit the timetable', async () => {
      await t2.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id, day: workDay, periodNo: 4 }).expect(403);
    });
  });

  // ------------------------------------------------------------------ توزيع الشعب والمواد والمعلمين
  describe('Sections, subjects and teacher distribution', () => {
    it('has the nine age levels in three stages', async () => {
      const levels = await prisma.gradeLevel.findMany({ orderBy: { number: 'asc' }, include: { learningLevel: true, subjects: true } });
      expect(levels.map((l) => l.learningLevel!.age)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12]);
      expect(levels.map((l) => l.stage)).toEqual([...Array(3).fill('FOUNDATION'), ...Array(3).fill('DEVELOPMENT'), ...Array(3).fill('MASTERY')]);
      expect(levels.every((l) => l.subjects.length > 0)).toBe(true);
    });

    it('gives every new grade a morning and an evening section, once', async () => {
      const year = await admin.post('/api/years', { name: 'LEVELS-2030', startDate: '2030-09-01', endDate: '2031-07-01' }).expect(201);
      const groups = await prisma.section.findMany({ where: { yearId: year.body.id }, include: { subjects: true } });
      expect(new Set(groups.map((g) => g.gradeLevelId)).size).toBe(9);
      expect(groups.every((g) => g.subjects.length > 0)).toBe(true);
      // صف لم تكن له شعب يأخذ الشعبتين، وصف له شعبة في سنة سابقة يأخذ مثلها
      const g7 = groups.filter((g) => g.name !== '');
      expect(g7.filter((g) => g.name === 'الصباحية').every((g) => g.shift === 'MORNING' && g.startTime === '10:00' && g.capacity === 6)).toBe(true);
      expect(g7.filter((g) => g.name === 'المسائية')).toHaveLength(7);
      expect(await prisma.$transaction((tx) => ensureLevelGroups(tx, year.body.id))).toBe(0);
      // السنة الحالية في الاختبار فيها صفان فقط
      expect(await prisma.$transaction((tx) => ensureLevelGroups(tx, f.year.id))).toBe(7);
    });

    it('creates, edits and deletes sections with their own time and capacity', async () => {
      const made = await admin.post('/api/sections', { yearId: f.year.id, gradeLevelId: f.grade1.id, name: 'المسائية', shift: 'EVENING', startTime: '15:00', capacity: 1 }).expect(201);
      expect(made.body).toMatchObject({ name: 'المسائية', shift: 'EVENING', startTime: '15:00', capacity: 1 });
      expect(await prisma.sectionSubject.count({ where: { sectionId: made.body.id } })).toBeGreaterThan(0);
      await admin.post('/api/sections', { yearId: f.year.id, gradeLevelId: f.grade1.id, name: 'المسائية' }).expect(409);
      // العمر لا يناسب الصف: تأكيد صريح، والشعبة الممتلئة لا تقبل
      const kid = (firstName: string, birthDate: string, extra = {}) => ({ firstName, fatherName: 'ش', lastName: 'اختبار', gender: 'MALE', birthDate, sectionId: made.body.id, ...extra });
      const far = await admin.post('/api/students', kid('كبير', '2010-05-01')).expect(409);
      expect(far.body.code).toBe('AGE_MISMATCH');
      expect(await prisma.student.count({ where: { firstName: 'كبير', fatherName: 'ش' } })).toBe(0);
      const one = await admin.post('/api/students', kid('كبير', '2010-05-01', { allowAgeMismatch: true })).expect(201);
      const again = await admin.post('/api/students', kid('كبير', '2010-05-01', { sectionId: undefined })).expect(409);
      expect(again.body.code).toBe('DUPLICATE_STUDENT');
      await admin.post('/api/students', kid('ثانٍ', '2010-05-01', { allowAgeMismatch: true })).expect(400);
      await admin.patch(`/api/sections/${made.body.id}`, { capacity: 0 }).expect(400);
      await admin.del(`/api/sections/${made.body.id}`).expect((r) => expect([400, 409]).toContain(r.status));
      await prisma.student.delete({ where: { id: one.body.id } });
      await admin.del(`/api/sections/${made.body.id}`).expect(200);
      await admin.del(`/api/sections/${f.secA.id}`).expect((r) => expect([400, 409]).toContain(r.status));
    });

    it('keeps levels in step with the curriculum levels', async () => {
      const stage = await prisma.ageStage.findUniqueOrThrow({ where: { code: 'MASTERY' } });
      const l = await admin.post('/api/curriculum/levels', { stageId: stage.id, name: 'التمكين — المستوى الرابع', age: 13 }).expect(201);
      const g = await prisma.gradeLevel.findUniqueOrThrow({ where: { learningLevelId: l.body.id }, include: { sections: true } });
      expect([g.number, g.name, g.stage]).toEqual([10, 'التمكين — المستوى الرابع', 'MASTERY']);
      expect(g.sections.some((s) => s.yearId === f.year.id)).toBe(true);
      await admin.del(`/api/curriculum/levels/${l.body.id}`).expect(200);
      expect(await prisma.gradeLevel.count()).toBe(9);
      // صف فيه طلاب لا يُحذف
      const first = await prisma.learningLevel.findUniqueOrThrow({ where: { order: 1 } });
      await admin.del(`/api/curriculum/levels/${first.id}`).expect(409);
    });

    it('only assigns teachers who are linked to the subject', async () => {
      await admin.post('/api/assignments', { teacherId: f.teacher1.id, sectionSubjectId: f.ssAAr.id }).expect(400);
      await admin.post('/api/assignments', { teacherId: f.teacher1.id, sectionSubjectId: f.ssBMath.id }).expect(201);
      // المعلم يُشعَر بتكليفه الجديد
      const n = await prisma.notification.findFirst({ where: { userId: f.teacher1.user.id, type: 'ASSIGNMENT' }, orderBy: { createdAt: 'desc' } });
      expect(n?.link).toBe(`/teacher/classes/${f.ssBMath.id}`);
    });

    it('links more than one teacher to a subject and to the same section', async () => {
      await admin.put(`/api/subjects/${f.arabic.id}/teachers`, { teacherIds: [f.teacher2.id, f.teacher1.id] }).expect(200);
      await admin.post('/api/assignments', { teacherId: f.teacher1.id, sectionSubjectId: f.ssAAr.id }).expect(201);
      const ar = (await admin.get(`/api/subjects?yearId=${f.year.id}`).expect(200)).body.find((s: { id: string }) => s.id === f.arabic.id);
      expect(ar.stats.linkedTeachers).toBe(2);
      expect(ar.stats.assignedTeachers).toBe(2);
      const sec = await admin.get(`/api/sections/${f.secA.id}`).expect(200);
      expect(sec.body.subjects.find((x: { id: string }) => x.id === f.ssAAr.id).assignments).toHaveLength(2);
    });

    it('refuses to unlink a teacher who is still assigned to the subject', async () => {
      await admin.put(`/api/subjects/${f.math.id}/teachers`, { teacherIds: [f.teacher2.id] }).expect(409);
      await admin.put(`/api/teachers/${f.teacher1.id}/subjects`, { subjectIds: [f.arabic.id] }).expect(409);
      const linked = await prisma.teacherSubject.count({ where: { subjectId: f.math.id } });
      expect(linked).toBe(2);
    });

    it('tracks the required number of teachers and shows totals on the dashboard', async () => {
      await admin.patch(`/api/subjects/${f.math.id}`, { requiredTeachers: 3 }).expect(200);
      const s = await admin.get(`/api/staffing?yearId=${f.year.id}`).expect(200);
      const math = s.body.subjects.find((x: { id: string }) => x.id === f.math.id);
      expect(math.shortage).toBe(1);
      const t1Row = s.body.teachers.find((x: { id: string }) => x.id === f.teacher1.id);
      expect(t1Row.sections).toBe(2);
      const d = await admin.get('/api/dashboard/admin').expect(200);
      expect(d.body.counts.sections).toBe(s.body.totals.sections);
      expect(d.body.counts.subjects).toBe(s.body.totals.subjects);
      expect(d.body.counts.teachers).toBe(s.body.totals.teachers);
      expect(d.body.counts.subjectsShort).toBeGreaterThanOrEqual(1);
    });

    it('still blocks a teacher from being in two sections at the same time', async () => {
      const days: number[] = (await admin.get('/api/settings').expect(200)).body.workDays;
      // teacher1 يدرّس الرياضيات في الشعبة أ في الحصة الأولى من أول يوم دوام (من اختبار الجدول)
      await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher1.id, day: days[0], periodNo: 1 }).expect(409);
    });

    it('adds and deletes subjects', async () => {
      const s = await admin.post('/api/subjects', { name: 'مادة اختبار', code: 'TST', requiredTeachers: 1 }).expect(201);
      await admin.put(`/api/subjects/${s.body.id}/teachers`, { teacherIds: [f.teacher2.id] }).expect(200);
      await admin.del(`/api/subjects/${s.body.id}`).expect(200);
      expect(await prisma.subject.findUnique({ where: { id: s.body.id } })).toBeNull();
      expect(await prisma.teacherSubject.count({ where: { subjectId: s.body.id } })).toBe(0);
    });
  });

  // ------------------------------------------------------------------ توزيع المهام على المعلمين
  describe('Teacher task distribution', () => {
    let workDay: number;
    let grade7Id: string;
    let g7SectionId: string;
    let science: { id: string };

    beforeAll(async () => {
      workDay = ((await admin.get('/api/settings').expect(200)).body.workDays as number[])[0];
      const g7 = await prisma.gradeLevel.findUniqueOrThrow({ where: { number: 7 } });
      grade7Id = g7.id;
      g7SectionId = (await prisma.section.findFirstOrThrow({ where: { yearId: f.year.id, gradeLevelId: g7.id } })).id;
      science = await prisma.subject.findUniqueOrThrow({ where: { code: 'SCI' } });
    });

    it('lists stages, levels and their subjects for the cascading pickers', async () => {
      const r = await admin.get(`/api/assignment-options?yearId=${f.year.id}`).expect(200);
      const g1 = r.body.grades.find((g: { id: string }) => g.id === f.grade1.id);
      expect(g1.stage).toBe('FOUNDATION');
      expect(g1.sections.map((s: { id: string }) => s.id)).toContain(f.secA.id);
      const a = g1.sections.find((s: { id: string }) => s.id === f.secA.id);
      expect(a.subjects.map((s: { subjectId: string }) => s.subjectId)).toEqual(expect.arrayContaining([f.math.id, f.arabic.id]));
    });

    it('assigns one teacher to several sections at once and skips sections without the subject', async () => {
      // الرياضيات مقررة في أ وب، والعربية في أ فقط
      const r = await admin
        .post(`/api/teachers/${f.teacher2.id}/assignments`, { yearId: f.year.id, stages: ['FOUNDATION'], gradeLevelIds: [f.grade1.id, f.grade2.id], sectionIds: [f.secA.id, f.secB.id], subjectIds: [f.math.id, f.arabic.id] })
        .expect(201);
      expect(r.body.created).toBe(1); // الرياضيات في أ (الباقي مسند مسبقاً)
      expect(r.body.existing).toBe(2); // الرياضيات في ب، والعربية في أ
      expect(r.body.skipped).toHaveLength(1); // العربية غير مقررة في ب
      expect(await prisma.teachingAssignment.count({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } })).toBe(1);
    });

    it('adds the subject to a section on request and links the teacher to new subjects', async () => {
      const r = await admin
        .post(`/api/teachers/${f.teacher1.id}/assignments`, { yearId: f.year.id, gradeLevelIds: [f.grade2.id], sectionIds: [f.secB.id], subjectIds: [science.id], addMissingSubjects: true })
        .expect(201);
      expect(r.body.created).toBe(1);
      expect(r.body.addedToSections).toHaveLength(1);
      expect(await prisma.sectionSubject.count({ where: { sectionId: f.secB.id, subjectId: science.id } })).toBe(1);
      expect(await prisma.teacherSubject.count({ where: { teacherId: f.teacher1.id, subjectId: science.id } })).toBe(1);
    });

    it('lets a teacher work in both cycles', async () => {
      await admin
        .post(`/api/teachers/${f.teacher1.id}/assignments`, { yearId: f.year.id, stages: ['FOUNDATION', 'MASTERY'], gradeLevelIds: [f.grade1.id, grade7Id], sectionIds: [f.secA.id, g7SectionId], subjectIds: [f.math.id] })
        .expect(201);
      const rows = (await admin.get(`/api/assignments?yearId=${f.year.id}&teacherId=${f.teacher1.id}`).expect(200)).body as { sectionSubject: { section: { gradeLevel: { stage: string } } } }[];
      expect(new Set(rows.map((x) => x.sectionSubject.section.gradeLevel.stage))).toEqual(new Set(['FOUNDATION', 'MASTERY']));
    });

    it('rejects sections that do not belong to the chosen grade or cycle', async () => {
      const g2 = await prisma.gradeLevel.findUniqueOrThrow({ where: { number: 2 } });
      await admin.post(`/api/teachers/${f.teacher1.id}/assignments`, { gradeLevelIds: [g2.id], sectionIds: [f.secA.id], subjectIds: [f.math.id] }).expect(400);
      await admin.post(`/api/teachers/${f.teacher1.id}/assignments`, { stages: ['MASTERY'], gradeLevelIds: [f.grade1.id], sectionIds: [f.secA.id], subjectIds: [f.math.id] }).expect(400);
      await t1.post(`/api/teachers/${f.teacher1.id}/assignments`, { gradeLevelIds: [f.grade1.id], sectionIds: [f.secA.id], subjectIds: [f.math.id] }).expect(403);
    });

    it('filters assignments by cycle, grade, subject and teacher name', async () => {
      const c2 = (await admin.get(`/api/assignments?yearId=${f.year.id}&stage=MASTERY`).expect(200)).body as { sectionSubject: { section: { gradeLevel: { stage: string } } } }[];
      expect(c2.length).toBeGreaterThan(0);
      expect(c2.every((x) => x.sectionSubject.section.gradeLevel.stage === 'MASTERY')).toBe(true);
      const math = (await admin.get(`/api/assignments?yearId=${f.year.id}&gradeLevelId=${f.grade1.id}&subjectId=${f.math.id}`).expect(200)).body as { sectionSubject: { subjectId: string } }[];
      expect(math.every((x) => x.sectionSubject.subjectId === f.math.id)).toBe(true);
      const byName = (await admin.get(`/api/assignments?yearId=${f.year.id}&search=${encodeURIComponent('أستاذ ثان')}`).expect(200)).body as { teacherId: string }[];
      expect(byName.length).toBeGreaterThan(0);
      expect(byName.every((x) => x.teacherId === f.teacher2.id)).toBe(true);
    });

    it('moves an assignment to another teacher together with its timetable periods', async () => {
      const a = await prisma.teachingAssignment.findFirstOrThrow({ where: { teacherId: f.teacher1.id, sectionSubjectId: f.ssAMath.id } });
      const periods = await prisma.timetableEntry.count({ where: { teacherId: f.teacher1.id, sectionSubjectId: f.ssAMath.id } });
      expect(periods).toBeGreaterThan(0);
      // teacher2 مسند مسبقاً للرياضيات في أ → يجب حذف إسناده أولاً
      await admin.patch(`/api/assignments/${a.id}`, { teacherId: f.teacher2.id }).expect(409);
      const dup = await prisma.teachingAssignment.findFirstOrThrow({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } });
      await admin.del(`/api/assignments/${dup.id}`).expect(200);
      await admin.patch(`/api/assignments/${a.id}`, { teacherId: f.teacher2.id }).expect(200);
      expect(await prisma.timetableEntry.count({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } })).toBe(periods);
    });

    it('refuses a move that would clash with the new teacher\'s timetable', async () => {
      const a = await prisma.teachingAssignment.findFirstOrThrow({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } });
      const entry = await prisma.timetableEntry.findFirstOrThrow({ where: { sectionSubjectId: f.ssAMath.id } });
      // teacher1 يأخذ حصة في الشعبة ب في نفس الوقت
      await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher1.id, day: entry.day, periodNo: entry.periodNo }).expect(201);
      await admin.patch(`/api/assignments/${a.id}`, { teacherId: f.teacher1.id }).expect(409);
      // ولا يمكن تغيير الشعبة لإسناد له حصص في الجدول
      await admin.patch(`/api/assignments/${a.id}`, { sectionSubjectId: f.ssBMath.id }).expect(409);
      expect(workDay).toBeDefined();
    });

    it('deletes a single assignment without touching the teacher\'s other assignments', async () => {
      const a = await prisma.teachingAssignment.findFirstOrThrow({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } });
      const before = await prisma.teachingAssignment.count({ where: { teacherId: f.teacher2.id } });
      await admin.del(`/api/assignments/${a.id}`).expect(409); // له حصص في الجدول
      await admin.del(`/api/assignments/${a.id}?removePeriods=true`).expect(200);
      expect(await prisma.teachingAssignment.count({ where: { teacherId: f.teacher2.id } })).toBe(before - 1);
      expect(await prisma.timetableEntry.count({ where: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } })).toBe(0);
      expect(await prisma.teacher.count({ where: { id: f.teacher2.id } })).toBe(1);
    });

    it('sets the grades and sections where a subject is taught', async () => {
      const s = await admin.post('/api/subjects', { name: 'مادة صفوف', code: 'GRD' }).expect(201);
      await admin.put(`/api/subjects/${s.body.id}/grades`, { gradeLevelIds: [f.grade1.id, grade7Id] }).expect(200);
      expect(await prisma.gradeSubject.count({ where: { subjectId: s.body.id } })).toBe(2);
      // تُطبَّق فوراً على السنة الحالية
      const here = { subjectId: s.body.id, section: { yearId: f.year.id } }, wanted = (ids: string[]) => prisma.section.count({ where: { yearId: f.year.id, gradeLevelId: { in: ids } } });
      expect(await prisma.sectionSubject.count({ where: here })).toBe(await wanted([f.grade1.id, grade7Id]));
      await admin.put(`/api/subjects/${s.body.id}/grades`, { gradeLevelIds: [grade7Id] }).expect(200);
      expect(await prisma.sectionSubject.count({ where: here })).toBe(await wanted([grade7Id]));
      // مادة لها علامات لا تُزال من الصف
      await admin.put(`/api/subjects/${f.math.id}/grades`, { gradeLevelIds: [] }).expect(200);
      expect(await prisma.sectionSubject.count({ where: { id: f.ssAMath.id } })).toBe(1);
    });
  });

  // ------------------------------------------------------------------ أرشفة السنوات
  describe('Academic year archiving', () => {
    it('keeps archived years read-only while preserving their data', async () => {
      const y = await admin.post('/api/years', { name: 'OLD-2025', startDate: '2025-09-01', endDate: '2026-07-01' }).expect(201);
      const sections = await admin.get(`/api/sections?yearId=${y.body.id}`).expect(200);
      expect(new Set(sections.body.map((s: { gradeLevel: { id: string } }) => s.gradeLevel.id)).size).toBe(9);
      await admin.post(`/api/years/${y.body.id}/archive`).expect(200);
      await admin.patch(`/api/sections/${sections.body[0].id}`, { room: '5' }).expect((r) => expect([400, 403]).toContain(r.status));
      await admin.post(`/api/years/${f.year.id}/archive`).expect(400); // لا تُؤرشف السنة الحالية
    });
  });

  // ------------------------------------------------------------------ الموقع التعريفي
  describe('Languages', () => {
    it('exports Excel in the language the user chose', async () => {
      const read = async (cookie: string) => {
        const res = await admin.get(`/api/reports/section/${f.secA.id}/grades?format=xlsx`).set('Cookie', cookie).buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        }).expect(200);
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(res.body);
        return { ws: wb.worksheets[0], file: decodeURIComponent(res.headers['content-disposition']) };
      };
      const ar = await read('harf_lang=ar');
      expect(ar.ws.name).toBe('النتائج');
      expect(ar.ws.views[0].rightToLeft).toBe(true);
      const en = await read('harf_lang=en');
      expect(en.ws.name).toBe('Results');
      expect(en.ws.views[0].rightToLeft).toBeFalsy();
      expect(en.file).toContain('results-Foundation — Level 1.xlsx');
      expect(en.ws.getCell(1, 1).value).toBe('Results: Foundation — Level 1 — TEST-2026');
      expect(en.ws.getRow(3).values).toEqual(expect.arrayContaining(['Student name', 'Mathematics', 'Arabic', 'Overall average']));
    });
  });

  describe('Public website', () => {
    it('exposes only public school data and published programs', async () => {
      const draft = await admin.post('/api/programs', { title: 'دورة مسودة', summary: 'وصف' }).expect(201);
      const live = await admin.post('/api/programs', { title: 'دورة منشورة', summary: 'وصف', isPublished: true }).expect(201);
      const r = await client(app).get('/api/public/site').expect(200);
      expect(r.body.school.schoolName).toBe('منصة حرف التعليمية');
      expect(r.body.grades).toHaveLength(9);
      expect(r.body.grades[0].subjects.length).toBeGreaterThan(0);
      expect(r.body.programs.map((p: { id: string }) => p.id)).toEqual([live.body.id]);
      // الإعلان يظهر في مكانه ولا يُسجَّل فيه
      const news = await admin.post('/api/programs', { title: 'إعلان', summary: 'نص', isPublished: true, isNews: true }).expect(201);
      const again = (await client(app).get('/api/public/site').expect(200)).body;
      expect(again.programs).toHaveLength(1);
      expect(again.news.map((p: { id: string }) => p.id)).toEqual([news.body.id]);
      await client(app).post('/api/public/inquiries', { guardianName: 'و', phone: '+963912345678', studentName: 'ط', programId: news.body.id }).set('X-Forwarded-For', '203.0.113.9').expect(404);
      await admin.del(`/api/programs/${news.body.id}`).expect(200);
      expect(Object.keys(r.body.school).sort()).toEqual(['address', 'email', 'facebookUrl', 'instagramUrl', 'phone', 'schoolName', 'slogan', 'supportEmail', 'tiktokUrl', 'whatsapp', 'youtubeUrl']);
      await client(app).post('/api/public/inquiries', { guardianName: 'و', phone: '+963912345678', studentName: 'ط', programId: draft.body.id }).expect(404);
    });

    it('requires a country code on phones and finds them by local number', async () => {
      await admin.post('/api/guardians', { fullName: 'ولي هاتف', phone: '0944111222' }).expect(400);
      const g = await admin.post('/api/guardians', { fullName: 'ولي هاتف', phone: '00963 944 111 222' }).expect(201);
      expect(g.body.credentials).toBeDefined();
      const found = await admin.get('/api/guardians?search=0944111222').expect(200);
      expect(found.body.items.map((x: { user: { phone: string } }) => x.user.phone)).toEqual(['+963944111222']);
      const none = await admin.get('/api/guardians?search=0').expect(200);
      expect(none.body.items).toHaveLength(0);
    });

    it('stores a teacher application once and keeps it admin-only', async () => {
      const body = { fullName: 'سامر', phone: '+963912345678', specialty: 'رياضيات', experienceYears: '5' };
      await client(app).post('/api/public/applications', { ...body, email: 'bad' }).expect(400);
      await client(app).post('/api/public/applications', body).expect(200);
      await client(app).post('/api/public/applications', body).expect(200);
      const list = await admin.get('/api/applications').expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ experienceYears: 5, status: 'NEW' });
      await client(app).get('/api/applications').expect(401);
      await t1.get('/api/applications').expect(403);
      await p1.get('/api/applications').expect(403);
      expect(await prisma.user.count({ where: { fullName: 'سامر' } })).toBe(0);
      await admin.patch(`/api/applications/${list.body.items[0].id}`, { status: 'CONTACTED' }).expect(200);
    });

    it('emails the applicant at each stage, in their language, and never blocks the request', async () => {
      const sent: { to: string[]; from: string; subject: string; text: string; html: string }[] = [];
      let status = 200;
      const api = createServer((req, res) => {
        let b = '';
        req.on('data', (c) => (b += c)).on('end', () => { if (status === 200) sent.push(JSON.parse(b)); res.statusCode = status; res.end('{}'); });
      });
      await new Promise<void>((r) => api.listen(0, '127.0.0.1', r));
      const until = async (n: number) => { for (let i = 0; i < 50 && sent.length < n; i++) await new Promise((r) => setTimeout(r, 50)); expect(sent).toHaveLength(n); };
      const body = { guardianName: 'منى https://evil.example', phone: '+963955000111', studentName: 'كرم', email: 'Mona@Example.com' };
      try {
        // بلا مفتاح: الطلب يُحفظ ولا يُرسل شيء
        await client(app).post('/api/public/inquiries', { ...body, studentName: 'قبل التفعيل' }).expect(200);
        process.env.RESEND_API_KEY = 'test';
        process.env.RESEND_API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;
        await client(app).post('/api/public/inquiries', { ...body, email: 'bad' }).expect(400);
        await client(app).post('/api/public/inquiries', body).expect(200);
        await until(1);
        expect(sent[0]).toMatchObject({ to: ['mona@example.com'], from: 'منصة حرف التعليمية <no-reply@harfp.online>', subject: 'وصلنا طلب تسجيل كرم' });
        expect(sent[0].text + sent[0].html).not.toContain('evil.example');

        const id = (await prisma.inquiry.findFirstOrThrow({ where: { studentName: 'كرم' } })).id;
        await admin.patch(`/api/inquiries/${id}`, { adminNote: 'سر الإدارة', notify: true }).expect(200);
        const preview = await admin.get(`/api/inquiries/${id}/message?stage=CONTACTED`).expect(200);
        const r = await admin.patch(`/api/inquiries/${id}`, { status: 'CONTACTED', notify: true }).expect(200);
        expect(r.body.emailResult).toBe('SENT');
        expect(sent).toHaveLength(2);
        expect(sent[1].text).toBe(preview.body.text);
        expect(JSON.stringify(sent)).not.toContain('سر الإدارة');
        // المرحلة نفسها، أو تغيير بلا إشعار، لا يرسلان
        await admin.patch(`/api/inquiries/${id}`, { status: 'CONTACTED', notify: true }).expect(200);
        await admin.patch(`/api/inquiries/${id}`, { status: 'CLOSED' }).expect(200);
        expect(sent).toHaveLength(2);
        await admin.post(`/api/inquiries/${id}/message`, { text: 'موعدنا <b>غداً</b>' }).expect(201);
        expect(sent[2].from).toContain('info@harfp.online');
        expect(sent[2].html).toContain('&lt;b&gt;');
        await t1.post(`/api/inquiries/${id}/message`, { text: 'x' }).expect(403);
        await p1.get(`/api/inquiries/${id}/message?stage=NEW`).expect(403);

        // فشل خدمة البريد لا يوقف تغيير المرحلة، ويظهر في السجل
        status = 500;
        const fail = await admin.patch(`/api/inquiries/${id}`, { status: 'ENROLLED', notify: true }).expect(200);
        expect(fail.body).toMatchObject({ status: 'ENROLLED', emailResult: 'FAILED' });
        const row = (await admin.get('/api/inquiries').expect(200)).body.items.find((x: { id: string }) => x.id === id);
        expect(row.emails[0]).toMatchObject({ stage: 'ENROLLED', error: 'رفضت خدمة البريد الإرسال (500)' });
        status = 200;

        // المعلم بالإنجليزية، وحد رسائل الاستلام لكل بريد
        await request(app.getHttpServer()).post('/api/public/applications').set('Cookie', 'harf_lang=en').send({ fullName: 'Sara', phone: '+40711000111', specialty: 'Math', email: 'sara@example.com' }).expect(200);
        await until(4);
        expect(sent[3]).toMatchObject({ from: 'HARF Educational Platform <no-reply@harfp.online>', subject: 'We received your application to teach at Harf' });
        await prisma.requestEmail.createMany({ data: [1, 2, 3].map(() => ({ stage: 'NEW' as const, to: 'flood@example.com', subject: 'x' })) });
        await client(app).post('/api/public/applications', { fullName: 'ضحية', phone: '+40711000222', specialty: 'x', email: 'flood@example.com' }).expect(200);
        await new Promise((r) => setTimeout(r, 400));
        expect(sent).toHaveLength(4);
      } finally {
        delete process.env.RESEND_API_KEY;
        delete process.env.RESEND_API_URL;
        api.close();
        await prisma.inquiry.deleteMany();
        await prisma.teacherApplication.deleteMany();
      }
    });

    it('stores a registration request once, notifies the admins, and keeps it admin-only', async () => {
      const body = { guardianName: 'أحمد', phone: '٠٠٩٦٣ ٩١٢ ٣٤٥-٦٧٨', studentName: 'ليلى' };
      await client(app).post('/api/public/inquiries', { ...body, phone: 'abc' }).expect(400);
      await client(app).post('/api/public/inquiries', { ...body, phone: '0912345678' }).expect(400);
      await client(app).post('/api/public/inquiries', { ...body, status: 'ENROLLED' }).expect(400);
      await client(app).post('/api/public/inquiries', { ...body, website: 'http://spam' }).expect(200);
      expect(await prisma.inquiry.count()).toBe(0);
      await client(app).post('/api/public/inquiries', body).expect(200);
      await client(app).post('/api/public/inquiries', body).expect(200);
      const list = await admin.get('/api/inquiries').expect(200);
      expect(list.body.items).toHaveLength(1);
      expect(list.body.items[0]).toMatchObject({ phone: '+963912345678', status: 'NEW' });
      const n = await admin.get('/api/notifications').expect(200);
      expect(JSON.stringify(n.body)).toContain('/admin/inquiries');
      await client(app).get('/api/inquiries').expect(401);
      await t1.get('/api/inquiries').expect(403);
      await p1.get('/api/inquiries').expect(403);
      await p1.post('/api/programs', { title: 'x', summary: 'y' }).expect(403);
      const u = await admin.patch(`/api/inquiries/${list.body.items[0].id}`, { status: 'CONTACTED', adminNote: 'اتصلنا' }).expect(200);
      expect(u.body.status).toBe('CONTACTED');
    });
  });
});
