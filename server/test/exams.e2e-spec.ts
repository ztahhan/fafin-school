import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { autoGrade } from '../src/modules/exams/exams.service';
import { CertificatesService, maskName } from '../src/modules/certificates/certificates.module';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

describe('Question bank, exams and certificates (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C;
  const q: Record<string, string> = {};
  let exam: string;
  type V = { id: string; status: string; points: number | null; percent: number | null; passed: boolean | null; questions: { id: string; type: string; choices?: string[]; answers?: string[]; earned?: number }[] };

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, t1, t2, p1, p2] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('grades each question type', () => {
    const g = (type: 'CHOICE' | 'TRUE_FALSE' | 'SHORT' | 'WRITTEN' | 'MATCH', answers: string[], reply: string[], points = 4) => autoGrade({ type, answers, points }, reply);
    expect(g('CHOICE', ['5'], ['5'])).toBe(4);
    expect(g('CHOICE', ['5'], ['6'])).toBe(0);
    expect(g('CHOICE', ['5'], [])).toBe(0);
    expect(g('SHORT', ['ستة', '6'], [' 6 '])).toBe(4);
    expect(g('SHORT', ['6'], ['  '])).toBe(0);
    expect(g('MATCH', ['أ', 'ب', 'ج'], ['أ', 'ج', 'ب'])).toBe(1.33);
    expect(g('WRITTEN', [], ['نص'])).toBeNull();
    expect(maskName('أحمد محمد العلي')).toBe('أحمد ا.');
    expect(maskName('أحمد')).toBe('أحمد');
  });

  it('validates questions and keeps each teacher to their own subjects', async () => {
    const add = (c: C, d: object) => c.post('/api/exams/bank', { subjectId: f.math.id, prompt: 'سؤال', ...d });
    await add(t1, { type: 'CHOICE', options: ['1'], answers: ['1'] }).expect(400);
    await add(t1, { type: 'CHOICE', options: ['1', '2'], answers: ['3'] }).expect(400);
    await add(t1, { type: 'MATCH', options: ['أ', 'ب'], answers: ['1'] }).expect(400);
    await add(t1, { type: 'SHORT', answers: [] }).expect(400);
    await add(t1, { type: 'SHORT', answers: ['1'], subjectId: f.arabic.id }).expect(403);
    await add(p1, { type: 'SHORT', answers: ['1'] }).expect(403);
    const mk = async (k: string, d: object) => { q[k] = (await add(t1, d).expect(201)).body.id; };
    await mk('choice', { type: 'CHOICE', prompt: '٢+٣؟', options: ['4', '5', '6'], answers: ['5'], tags: ['جمع', 'جمع'], objective: 'الجمع حتى 10', explanation: 'عدّ' });
    await mk('tf', { type: 'TRUE_FALSE', prompt: '٣ أكبر من ٢', answers: ['صح'] });
    await mk('short', { type: 'SHORT', prompt: 'اكتب ستة رقماً', answers: ['6'] });
    await mk('match', { type: 'MATCH', prompt: 'صل', options: ['1', '2'], answers: ['واحد', 'اثنان'] });
    await mk('written', { type: 'WRITTEN', prompt: 'اشرح الجمع' });
    expect((await t1.get('/api/exams/bank?tag=' + encodeURIComponent('جمع')).expect(200)).body.items[0].tags).toEqual(['جمع']);
    await t2.put(`/api/exams/bank/${q.tf}`, { subjectId: f.math.id, type: 'TRUE_FALSE', prompt: 'تغيير', answers: ['خطأ'] }).expect(403);
    await p1.get('/api/exams/bank').expect(403);
  });

  const base = () => ({ sectionSubjectId: f.ssAMath.id, title: 'اختبار الجمع', durationMinutes: 20, passPercent: 60, maxAttempts: 2, showAnswers: true });
  it('builds an exam, freezes it when published, and tells the families of that level only', async () => {
    await t2.post('/api/exams', base()).expect(403);
    await t1.post('/api/exams', { ...base(), opensAt: '2027-01-02T00:00:00Z', closesAt: '2027-01-01T00:00:00Z' }).expect(400);
    exam = (await t1.post('/api/exams', base()).expect(201)).body.id;
    await t1.post(`/api/exams/${exam}/publish`).expect(400);
    const items = ['choice', 'tf', 'short', 'match', 'written'].map((k) => ({ bankId: q[k], points: 2, part: k === 'written' ? 'الكتابي' : undefined }));
    await t2.put(`/api/exams/${exam}/questions`, { items }).expect(403);
    expect((await t1.put(`/api/exams/${exam}/questions`, { items }).expect(200)).body.questions).toHaveLength(5);
    expect((await p1.get(`/api/exams/student/${f.s1.id}`).expect(200)).body).toHaveLength(0);
    await p1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(404);
    await t1.post(`/api/exams/${exam}/publish`).expect(200);
    await t1.put(`/api/exams/${exam}/questions`, { items: [] }).expect(400);
    await t1.put(`/api/exams/${exam}`, { ...base(), passPercent: 10 }).expect(400);
    // تعديل السؤال في البنك لا يغيّر اختباراً منشوراً
    await t1.put(`/api/exams/bank/${q.tf}`, { subjectId: f.math.id, type: 'TRUE_FALSE', prompt: '٣ أكبر من ٢', answers: ['خطأ'] }).expect(200);
    expect(await prisma.notification.count({ where: { type: 'EXAM', userId: f.parent1.userId } })).toBe(1);
    expect(await prisma.notification.count({ where: { type: 'EXAM', userId: f.parent2.userId } })).toBe(0);
  });

  let a1: V;
  it('starts one attempt, never sends the answer key, and isolates families', async () => {
    await p2.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(403);
    await p2.post(`/api/exams/${exam}/start`, { studentId: f.s3.id }).expect(404);
    await t1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(403);
    const both = await Promise.all([0, 1].map(() => p1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id })));
    expect(both.some((r) => r.status === 200) && both.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect(await prisma.examAttempt.count()).toBe(1);
    a1 = (await p1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(200)).body;
    const raw = JSON.stringify(a1);
    expect(raw).not.toContain('"answers"');
    expect(raw).not.toContain('explanation');
    expect(a1.questions.find((x) => x.type === 'MATCH')!.choices!.sort()).toEqual(['اثنان', 'واحد']);
    await p2.get(`/api/exams/attempts/${a1.id}`).expect(403);
    await p2.put(`/api/exams/attempts/${a1.id}`, { replies: [] }).expect(403);
    await t2.get(`/api/exams/attempts/${a1.id}`).expect(403);
  });

  const id = (type: string) => a1.questions.find((x) => x.type === type)!.id;
  it('saves, submits once, grades automatically and hides a partial result', async () => {
    const right = [{ questionId: id('CHOICE'), reply: ['5'] }, { questionId: id('TRUE_FALSE'), reply: ['صح'] }, { questionId: id('SHORT'), reply: ['6'] }, { questionId: id('MATCH'), reply: ['واحد', ''] }, { questionId: id('WRITTEN'), reply: ['نجمع عددين'] }];
    await p1.put(`/api/exams/attempts/${a1.id}`, { replies: [{ questionId: f.s1.id, reply: ['x'] }] }).expect(400);
    await p1.put(`/api/exams/attempts/${a1.id}`, { replies: right.slice(0, 2) }).expect(200);
    const s = (await p1.post(`/api/exams/attempts/${a1.id}/submit`, { replies: right.slice(2) }).expect(200)).body as V;
    expect(s).toMatchObject({ status: 'SUBMITTED', points: null, percent: null });
    expect(JSON.stringify(s)).not.toContain('earned');
    await p1.post(`/api/exams/attempts/${a1.id}/submit`, { replies: right }).expect(400);
    await p1.put(`/api/exams/attempts/${a1.id}`, { replies: right }).expect(400);
    expect(await prisma.notification.count({ where: { type: 'EXAM', userId: f.teacher1.userId } })).toBe(1);
  });

  it('lets only the teacher grade, within the marks, and records every change', async () => {
    const g = (c: C, points: number) => c.post(`/api/exams/attempts/${a1.id}/grade`, { answers: [{ questionId: id('WRITTEN'), points, comment: 'أحسنت' }], feedback: 'جيد' });
    await g(p1, 2).expect(403);
    await g(t2, 2).expect(403);
    await g(t1, 3).expect(400);
    expect((await g(t1, 1).expect(200)).body).toMatchObject({ status: 'GRADED', points: 8, percent: 80, passed: true });
    expect((await g(t1, 2).expect(200)).body.points).toBe(9);
    const events = await prisma.examEvent.findMany({ where: { attemptId: a1.id }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.type)).toEqual(['STARTED', 'SUBMITTED', 'GRADED', 'REGRADED']);
    expect(events[3].details).toEqual([{ questionId: id('WRITTEN'), from: 1, to: 2 }]);
    const seen = (await p1.get(`/api/exams/attempts/${a1.id}`).expect(200)).body as V;
    expect(seen).toMatchObject({ points: 9, passed: true });
    // بقيت محاولة، فلا تُكشف الإجابات بعد
    expect(seen.questions.every((x) => x.answers === undefined)).toBe(true);
  });

  it('submits what was saved when time runs out, then refuses a third attempt and shows the key', async () => {
    const a = (await p1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(200)).body as V;
    await p1.put(`/api/exams/attempts/${a.id}`, { replies: [{ questionId: id('CHOICE'), reply: ['5'] }] }).expect(200);
    await prisma.examAttempt.update({ where: { id: a.id }, data: { dueAt: new Date(Date.now() - 60_000) } });
    await p1.put(`/api/exams/attempts/${a.id}`, { replies: [{ questionId: id('TRUE_FALSE'), reply: ['صح'] }] }).expect(400);
    await t1.post(`/api/exams/${exam}/gradebook`, { termId: f.t1.id, weight: 1 }).expect(400);
    const g = (await t1.post(`/api/exams/attempts/${a.id}/grade`, { answers: [{ questionId: id('WRITTEN'), points: 0 }] }).expect(200)).body as V;
    expect(g).toMatchObject({ points: 2, percent: 20, passed: false });
    await p1.post(`/api/exams/${exam}/start`, { studentId: f.s1.id }).expect(400);
    const seen = (await p1.get(`/api/exams/attempts/${a.id}`).expect(200)).body as V;
    expect(seen.questions.find((x) => x.type === 'CHOICE')!.answers).toEqual(['5']);
  });

  it('enters a paper exam and moves the best results to the gradebook as a draft, once', async () => {
    await t1.post(`/api/exams/${exam}/paper`, { studentId: f.s3.id, replies: [] }).expect(400);
    const a = (await t1.post(`/api/exams/${exam}/paper`, { studentId: f.s2.id, replies: [{ questionId: id('CHOICE'), reply: ['5'] }] }).expect(200)).body as V;
    await t1.post(`/api/exams/attempts/${a.id}/grade`, { answers: [{ questionId: id('WRITTEN'), points: 2 }] }).expect(200);
    const r = (await t1.post(`/api/exams/${exam}/gradebook`, { termId: f.t1.id, weight: 1 }).expect(200)).body;
    const x = await prisma.assessment.findUniqueOrThrow({ where: { id: r.assessmentId }, include: { scores: true } });
    expect(x).toMatchObject({ status: 'DRAFT', maxScore: 10 });
    expect(x.scores.map((s) => s.value).sort()).toEqual([4, 9]);
    await t1.post(`/api/exams/${exam}/gradebook`, { termId: f.t1.id, weight: 1 }).expect(409);
    await t1.del(`/api/exams/${exam}`).expect(400);
  });

  // ---------------------------------------------------------------- الشهادات
  let tpl: string, cert: { id: string; serial: string };
  const template = (x: object = {}) => ({ name: 'نجاح', title: 'شهادة نجاح', body: 'يُشهد بأن {student} أتم {course} بتاريخ {date}', course: 'اختبار الجمع', layout: 'CLASSIC', rule: 'EXAM', examId: exam, ...x });
  it('checks the criteria and issues only to those who met them', async () => {
    await t1.get('/api/certificates/templates').expect(403);
    await admin.post('/api/certificates/templates', template({ examId: null })).expect(400);
    await admin.post('/api/certificates/templates', template({ rule: 'MANUAL', autoIssue: true })).expect(400);
    tpl = (await admin.post('/api/certificates/templates', template()).expect(201)).body.id;
    const list = (await admin.get(`/api/certificates/templates/${tpl}/students`).expect(200)).body.students as { id: string; eligible: boolean }[];
    expect(list.map((s) => [s.id, s.eligible]).sort()).toEqual([[f.s1.id, true], [f.s2.id, false]].sort());
    const issue = (c: C, studentId: string) => c.post('/api/certificates', { templateId: tpl, studentIds: [studentId] });
    await issue(t1, f.s1.id).expect(403);
    await issue(admin, f.s2.id).expect(400);
    await issue(admin, f.s3.id).expect(400);
    const two = await Promise.all([issue(admin, f.s1.id), issue(admin, f.s1.id)]);
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    cert = two.find((r) => r.status === 201)!.body[0];
    expect(cert.serial).toMatch(/^HARF-\d{4}-[A-Z0-9]{8}$/);
    expect(cert).toMatchObject({ body: `يُشهد بأن ${f.s1.fullName} أتم اختبار الجمع بتاريخ ${todayIso()}` });
  });

  it('verifies publicly without exposing the child', async () => {
    const v = (s: string) => client(app).get(`/api/public/certificates/${s}`).expect(200);
    const r = (await v(cert.serial.toLowerCase())).body;
    expect(r).toMatchObject({ found: true, valid: true, holder: 'طالب1 ا.', course: 'اختبار الجمع' });
    expect(JSON.stringify(r)).not.toContain(f.s1.fullName);
    expect(JSON.stringify(r)).not.toContain(f.s1.id);
    expect((await v('HARF-2026-AAAAAAAA')).body).toEqual({ found: false });
  });

  it('shows certificates to the family only, and reissues with a new number', async () => {
    expect((await p1.get(`/api/certificates?studentId=${f.s1.id}`).expect(200)).body).toHaveLength(1);
    await p2.get(`/api/certificates?studentId=${f.s1.id}`).expect(403);
    await p1.get('/api/certificates').expect(400);
    await p1.post(`/api/certificates/${cert.id}/revoke`, { reason: 'سبب' }).expect(403);
    await prisma.student.update({ where: { id: f.s1.id }, data: { fullName: 'اسم مصحح' } });
    const n = (await admin.post(`/api/certificates/${cert.id}/reissue`, { reason: 'تصحيح الاسم' }).expect(200)).body;
    expect(n).toMatchObject({ studentName: 'اسم مصحح', replacesId: cert.id });
    await admin.post(`/api/certificates/${cert.id}/reissue`, { reason: 'مرة ثانية' }).expect(409);
    expect((await client(app).get(`/api/public/certificates/${cert.serial}`)).body).toMatchObject({ found: true, valid: false });
    expect((await p1.get(`/api/certificates?studentId=${f.s1.id}`).expect(200)).body.map((c: { id: string }) => c.id)).toEqual([n.id]);
    await admin.del(`/api/certificates/templates/${tpl}`).expect(400);
  });

  it('issues automatically once, and never brings back a revoked certificate', async () => {
    const s = app.get(CertificatesService);
    const auto = (await admin.post('/api/certificates/templates', template({ name: 'تلقائي', autoIssue: true })).expect(201)).body.id;
    expect(await s.autoIssue()).toBe(1);
    expect(await s.autoIssue()).toBe(0);
    const c = await prisma.certificate.findFirstOrThrow({ where: { templateId: auto } });
    await admin.post(`/api/certificates/${c.id}/revoke`, { reason: 'سبب ما' }).expect(200);
    expect(await s.autoIssue()).toBe(0);
  });

  it('requires minimum attendance when asked, and none recorded is not enough', async () => {
    const id2 = (await admin.post('/api/certificates/templates', template({ rule: 'ATTENDANCE', examId: null, minAttendance: 90 })).expect(201)).body.id;
    const get = async () => (await admin.get(`/api/certificates/templates/${id2}/students`).expect(200)).body.students.find((s: { id: string }) => s.id === f.s2.id);
    expect(await get()).toMatchObject({ eligible: false, missing: 'لا حضور مسجل' });
    const mk = (n: number, status: 'PRESENT' | 'ABSENT') => prisma.attendanceSession.create({ data: { sectionId: f.secA.id, date: new Date('2026-10-0' + n), periodNo: 1, records: { create: { studentId: f.s2.id, status } } } });
    await mk(1, 'PRESENT');
    expect(await get()).toMatchObject({ eligible: true, attendance: 100 });
    await mk(2, 'ABSENT');
    expect(await get()).toMatchObject({ eligible: false, attendance: 50 });
  });
});
