import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createHash, createHmac } from 'node:crypto';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { AccountService } from '../src/modules/account/account.module';
import { JobsService } from '../src/modules/jobs/jobs.module';
import { MailService } from '../src/core/mail.service';
import { NotifyService } from '../src/core/notify.service';
import { client, createApp, createFixtures, Fixtures, login, PASSWORD, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** زوم المستعمل هنا خادم محلي يقلد واجهته: لا يثبت الاختبار أن حساب زوم الحقيقي يعمل */
describe('Zoom, messages, notifications, privacy and analytics (e2e)', () => {
  let app: NestExpressApplication, zoom: Server;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C;
  const calls: { method: string; url: string; body: Record<string, unknown> }[] = [];
  let next = 80000000001, down = false;
  const saved = { ...process.env };
  const mails: { to: string; mail: { body: string; button?: { url: string } } }[] = [];

  beforeAll(async () => {
    zoom = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c)).on('end', () => {
        const send = (s: number, j?: object) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(j && JSON.stringify(j)); };
        if (req.url!.startsWith('/oauth')) return send(req.headers.authorization === `Basic ${Buffer.from('id:secret').toString('base64')}` ? 200 : 401, { access_token: 'tok', expires_in: 3600 });
        calls.push({ method: req.method!, url: req.url!, body: b ? JSON.parse(b) : {} });
        if (down) return send(500, { message: 'down' });
        if (req.headers.authorization !== 'Bearer tok') return send(401);
        if (req.method === 'POST') { const id = next++; return setTimeout(() => send(201, { id, join_url: `https://zoom.test/j/${id}`, password: '123456' }), 30); }
        if (req.method === 'DELETE') return send(204);
        if (req.url!.startsWith('/users/')) return req.url!.includes('nobody') ? send(404) : send(200, { type: req.url!.includes('basic') ? 1 : 2 });
        return send(200, { start_url: `https://zoom.test/s/${req.url!.split('/').pop()}` });
      });
    });
    await new Promise<void>((r) => zoom.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(zoom.address() as AddressInfo).port}`;
    Object.assign(process.env, { ZOOM_API_URL: base, ZOOM_OAUTH_URL: `${base}/oauth`, ZOOM_ACCOUNT_ID: 'acc', ZOOM_CLIENT_ID: 'id', ZOOM_CLIENT_SECRET: 'secret', ZOOM_WEBHOOK_SECRET: 'hook' });
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, t1, t2, p1, p2] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => {
    process.env = saved;
    zoom.close();
    await prisma.$disconnect();
    await app.close();
  });

  let period = 1;
  const lesson = (ss: { id: string; sectionId: string }, teacherId: string, inMinutes: number) =>
    prisma.scheduledLesson.create({ data: { yearId: f.year.id, sectionId: ss.sectionId, sectionSubjectId: ss.id, teacherId, date: new Date(todayIso()), periodNo: period++, confirmedAt: new Date(), startsAt: new Date(Date.now() + inMinutes * 60_000), endsAt: new Date(Date.now() + (inMinutes + 45) * 60_000) } });
  const join = (c: C, id: string) => c.post(`/api/zoom/lessons/${id}/join`);

  // ---------------------------------------------------------------- زوم
  let l1: { id: string };
  it('accepts licensed hosts only', async () => {
    await t1.get('/api/zoom').expect(403);
    await admin.post('/api/zoom/hosts', { email: 'nobody@harf.test' }).expect(400);
    await admin.post('/api/zoom/hosts', { email: 'basic@harf.test' }).expect(400);
    await admin.post('/api/zoom/hosts', { email: 'one@harf.test' }).expect(201);
    expect(JSON.stringify((await admin.get('/api/zoom').expect(200)).body)).not.toContain('secret');
  });

  it('opens the lesson to its teacher and families only, near its time, with one meeting', async () => {
    l1 = await lesson(f.ssAMath, f.teacher1.id, 5);
    for (const c of [t2, p2]) await join(c, l1.id).expect(403);
    await join(client(app), l1.id).expect(401);
    const [a, b] = await Promise.all([join(p1, l1.id), join(t1, l1.id)]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.url).toContain('/j/');
    expect(b.body.url).toContain('/s/');
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].body).toMatchObject({ duration: 45, timezone: 'UTC', settings: { auto_recording: 'none', waiting_room: true, join_before_host: false } });
    expect(posts[0].body.topic).not.toContain('طالب');
    const early = await lesson(f.ssAMath, f.teacher1.id, 60), late = await lesson(f.ssAMath, f.teacher1.id, -120);
    await join(p1, early.id).expect(400);
    await join(p1, late.id).expect(400);
  });

  it('never gives one host two lessons at once, and reports Zoom failures clearly', async () => {
    const l2 = await lesson(f.ssBMath, f.teacher2.id, 5);
    expect((await join(p2, l2.id).expect(409)).body.message).toContain('مضيفي زوم');
    await admin.post('/api/zoom/hosts', { email: 'two@harf.test' }).expect(201);
    down = true;
    await join(p2, l2.id).expect(503);
    down = false;
    expect(await prisma.zoomMeeting.count()).toBe(1);
    await join(p2, l2.id).expect(200);
  });

  it('deletes the meeting when the lesson is cancelled', async () => {
    await t1.post(`/api/schedule/${l1.id}/cancel`, { reason: 'ظرف طارئ' }).expect(200);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(true);
    expect(await prisma.zoomMeeting.count({ where: { lessonId: l1.id } })).toBe(0);
    await join(p1, l1.id).expect(400);
  });

  it('trusts only signed Zoom webhooks', async () => {
    const m = await prisma.zoomMeeting.findFirstOrThrow();
    const hook = (body: object, secret = 'hook', age = 0) => {
      const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000) - age);
      return request(app.getHttpServer()).post('/api/public/zoom/webhook').set('Content-Type', 'application/json').set('x-zm-request-timestamp', ts).set('x-zm-signature', `v0=${createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')}`).send(raw);
    };
    const started = { event: 'meeting.started', payload: { object: { id: m.zoomId } } };
    await hook(started, 'wrong').expect(401);
    await hook(started, 'hook', 900).expect(401);
    await request(app.getHttpServer()).post('/api/public/zoom/webhook').send(started).expect(401);
    await hook(started).expect(200);
    expect((await prisma.zoomMeeting.findUniqueOrThrow({ where: { id: m.id } })).status).toBe('STARTED');
    expect((await hook({ event: 'endpoint.url_validation', payload: { plainToken: 'abc' } }).expect(200)).body.encryptedToken).toBe(createHmac('sha256', 'hook').update('abc').digest('hex'));
  });

  // ---------------------------------------------------------------- الرسائل والإشعارات
  it('reports a message, and hides it from everyone when the administration upholds the report', async () => {
    const c = await prisma.conversation.create({ data: { subject: 'سؤال', participants: { create: [{ userId: f.teacher1.userId }, { userId: f.parent1.userId }] }, messages: { create: { senderId: f.parent1.userId, body: 'نص مسيء' } } }, include: { messages: true } });
    const id = c.messages[0].id;
    await p1.post(`/api/messages/${id}/report`, { reason: 'x' }).expect(400);
    await t2.post(`/api/messages/${id}/report`, { reason: 'x' }).expect(403);
    await t1.post(`/api/messages/${id}/report`, { reason: 'إساءة' }).expect(201);
    await t1.post(`/api/messages/${id}/report`, { reason: 'إساءة' }).expect(400);
    await t1.get('/api/moderation/reports').expect(403);
    const r = (await admin.get('/api/moderation/reports?status=OPEN').expect(200)).body;
    expect(r[0]).toMatchObject({ snapshot: 'نص مسيء', reason: 'إساءة', reporter: { fullName: 'أستاذ الرياضيات' } });
    await admin.patch(`/api/moderation/reports/${r[0].id}`, { hide: true }).expect(200);
    await admin.patch(`/api/moderation/reports/${r[0].id}`, { hide: true }).expect(400);
    const seen = JSON.stringify((await p1.get(`/api/messages/conversations/${c.id}`).expect(200)).body);
    expect(seen).not.toContain('نص مسيء');
    expect(JSON.stringify((await p1.get('/api/messages/conversations').expect(200)).body)).not.toContain('نص مسيء');
  });

  it('respects muted types, and emails only verified addresses with no personal details', async () => {
    const mail = app.get(MailService), n = app.get(NotifyService);
    jest.spyOn(mail, 'enabled', 'get').mockReturnValue(true);
    jest.spyOn(mail, 'send').mockImplementation(async (to, _s, m) => { mails.push({ to, mail: m }); return null; });
    const prefs = (x: object) => p1.put('/api/account/preferences', { mutedTypes: [], email: false, reminders: true, ...x });
    await prefs({ email: true }).expect(400);
    await prefs({ mutedTypes: ['NOPE'] }).expect(400);
    await prisma.user.update({ where: { id: f.parent1.userId }, data: { email: 'p1@harf.test', emailVerifiedAt: new Date() } });
    await prefs({ email: true, mutedTypes: ['HOMEWORK'], marketing: true }).expect(200);
    const count = () => prisma.notification.count({ where: { userId: f.parent1.userId } });
    const before = await count();
    await n.notify([f.parent1.userId], { type: 'HOMEWORK_NEW', title: 'واجب' });
    expect(await count()).toBe(before);
    await n.notify([f.parent1.userId], { type: 'ATTENDANCE', title: 'غياب', body: 'طالب1 غائب' });
    await new Promise((r) => setTimeout(r, 50));
    expect(await count()).toBe(before + 1);
    expect(mails).toHaveLength(1);
    expect(JSON.stringify(mails[0])).not.toContain('طالب1');
  });

  it('reminds once, and not those who turned reminders off', async () => {
    const jobs = app.get(JobsService);
    await prisma.scheduledLesson.updateMany({ data: { remindedAt: new Date() } });
    const l = await lesson(f.ssAMath, f.teacher1.id, 30);
    await t1.put('/api/account/preferences', { mutedTypes: [], email: false, reminders: false }).expect(200);
    await Promise.all([jobs.lessonReminders(), jobs.lessonReminders()]);
    await jobs.lessonReminders();
    const rows = await prisma.notification.findMany({ where: { type: 'REMINDER' } });
    expect(rows.map((r) => r.userId)).toEqual([f.parent1.userId]);
    expect((await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: l.id } })).remindedAt).not.toBeNull();
  });

  // ---------------------------------------------------------------- كلمة المرور
  const tokenOf = (i = mails.length - 1) => mails[i].mail.button!.url.split('#')[1];
  it('resets a forgotten password once, without revealing which accounts exist', async () => {
    const forgot = (login: string) => client(app).post('/api/auth/forgot', { login }).expect(200);
    const [a, b] = [await forgot('parent1'), await forgot('nobody-here')];
    expect(a.body).toEqual(b.body);
    await new Promise((r) => setTimeout(r, 200));
    const token = tokenOf();
    expect(await prisma.passwordReset.count({ where: { tokenHash: token } })).toBe(0);
    expect(await prisma.passwordReset.count({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } })).toBe(1);
    const reset = (t: string, password: string) => client(app).post('/api/auth/reset', { token: t, password });
    await reset('wrong', 'NewPass123').expect(400);
    await reset(token, 'short').expect(400);
    await reset(token, 'NewPass123').expect(200);
    await reset(token, 'NewPass456').expect(400);
    await p1.get('/api/auth/me').expect(401);
    p1 = client(app, await login(app, 'parent1', 'NewPass123'));
    // رابط صدر لبريد قديم لا يعمل بعد تغيير البريد
    await app.get(AccountService).sendReset('parent1', 'ar');
    const old = tokenOf();
    await p1.post('/api/account/email', { email: 'new@harf.test', password: 'wrong' }).expect(400);
    await p1.post('/api/account/email', { email: 'new@harf.test', password: 'NewPass123' }).expect(200);
    await reset(old, 'NewPass789').expect(400);
    expect((await p1.get('/api/account/preferences').expect(200)).body).toMatchObject({ address: 'new@harf.test', emailVerified: false });
    await client(app).post('/api/auth/verify-email', { token: tokenOf() }).expect(200);
    expect((await p1.get('/api/account/preferences').expect(200)).body.emailVerified).toBe(true);
    await reset(tokenOf(), 'NewPass789').expect(400);
  });

  // ---------------------------------------------------------------- تطبيقات الهاتف
  it('serves /api/v1 for mobile, with a refreshable token for all three roles', async () => {
    for (const [u, role, pw] of [['admin2', 'ADMIN', PASSWORD], ['teacher2', 'TEACHER', PASSWORD], ['parent2', 'PARENT', PASSWORD]]) {
      const r = await client(app).post('/api/v1/auth/app-login', { username: u, password: pw }).expect(200);
      expect(r.body.user.role).toBe(role);
      const c = client(app, r.body.accessToken);
      const again = (await c.post('/api/v1/auth/refresh').expect(200)).body.accessToken;
      expect((await client(app, again).get('/api/v1/auth/me').expect(200)).body.username).toBe(u);
    }
    await client(app).post('/api/v1/auth/refresh').expect(401);
    await client(app).get('/api/v1/students').expect(401);
    await p2.get('/api/v1/finance/plans').expect(403);
    await client(app).post('/api/auth/mobile-login', { username: 'teacher2', password: PASSWORD }).expect(403);
  });

  // ---------------------------------------------------------------- التحليلات
  it('reports real numbers, and nothing where there is no data', async () => {
    const empty = (await admin.get('/api/analytics/platform').expect(200)).body;
    expect(empty.scores.average).toBeNull();
    expect(empty.attendance.rate).toBeNull();
    const mk = (status: 'APPROVED' | 'DRAFT', value: number) => prisma.assessment.create({ data: { sectionSubjectId: f.ssAMath.id, termId: f.t1.id, title: 'اختبار', type: 'QUIZ', maxScore: 20, weight: 1, date: new Date('2026-10-05'), status, scores: { create: { studentId: f.s1.id, value } } } });
    await mk('APPROVED', 15);
    await mk('DRAFT', 1);
    for (const [d, status] of [['2026-10-05', 'PRESENT'], ['2026-10-06', 'LATE'], ['2026-10-07', 'ABSENT']] as const) await prisma.attendanceSession.create({ data: { sectionId: f.secA.id, date: new Date(d), periodNo: 1, records: { create: { studentId: f.s1.id, status } } } });
    const s = (await p1.get(`/api/analytics/students/${f.s1.id}`).expect(200)).body;
    expect(s.average).toBe(75);
    expect(s.attendance).toMatchObject({ rate: 66.7, total: 3, absent: 1, late: 1 });
    expect(s.needsWork).toEqual([]);
    await p2.get(`/api/analytics/students/${f.s1.id}`).expect(403);
    for (const c of [t1, p1]) await c.get('/api/analytics/platform').expect(403);
    await t1.get(`/api/analytics/teachers/${f.teacher2.id}`).expect(403);
    expect((await admin.get(`/api/analytics/platform?sectionId=${f.secB.id}`).expect(200)).body.scores.average).toBeNull();
    expect((await admin.get('/api/analytics/platform').expect(200)).body.sections.find((x: { id: string }) => x.id === f.secA.id)).toMatchObject({ attendance: 66.7, average: 75, students: 2 });
    expect((await t1.get('/api/analytics/me').expect(200)).body).toMatchObject({ teacher: { fullName: 'أستاذ الرياضيات' }, studentAverage: 75, students: 2 });
  });

  // ---------------------------------------------------------------- الخصوصية
  it('exports only the user own data, without secrets', async () => {
    const x = JSON.stringify((await p1.get('/api/account/export').expect(200)).body);
    expect(x).toContain(f.s1.fullName);
    expect(x).not.toContain(f.s3.fullName);
    expect(x).not.toMatch(/passwordHash|tokenVersion|tokenHash/);
  });

  it('erases personal data on request after confirmation, and leaves a shared child alone', async () => {
    await prisma.studentGuardian.create({ data: { guardianId: f.parent1.id, studentId: f.s3.id, relation: 'العم' } });
    await prisma.student.update({ where: { id: f.s1.id }, data: { healthNotes: 'حساسية', address: 'عنوان' } });
    await p1.post('/api/account/deletion', { password: 'wrong' }).expect(400);
    await admin.post('/api/account/deletion', { password: PASSWORD }).expect(400);
    await p1.post('/api/account/deletion', { password: 'NewPass123' }).expect(201);
    await p1.post('/api/account/deletion', { password: 'NewPass123' }).expect(409);
    await p1.del('/api/account/deletion').expect(200);
    const id = (await p1.post('/api/account/deletion', { password: 'NewPass123', reason: 'انتقال' }).expect(201)).body.id;
    await t1.get('/api/privacy/deletions').expect(403);
    const row = (await admin.get('/api/privacy/deletions?status=PENDING').expect(200)).body[0];
    expect(row.children.map((c: { erased: boolean }) => c.erased).sort()).toEqual([false, true]);
    await admin.patch(`/api/privacy/deletions/${id}`, { status: 'REJECTED' }).expect(400);
    await admin.patch(`/api/privacy/deletions/${id}`, { status: 'DONE', confirm: 'wrong' }).expect(400);
    await admin.patch(`/api/privacy/deletions/${id}`, { status: 'DONE', confirm: 'parent1' }).expect(200);
    await p1.get('/api/auth/me').expect(401);
    expect(await prisma.student.findUniqueOrThrow({ where: { id: f.s1.id } })).toMatchObject({ fullName: 'طالب محذوف', healthNotes: null, address: null, status: 'ARCHIVED' });
    expect((await prisma.student.findUniqueOrThrow({ where: { id: f.s3.id } })).fullName).toBe(f.s3.fullName);
    expect(await prisma.user.findUniqueOrThrow({ where: { id: f.parent1.userId } })).toMatchObject({ fullName: 'حساب محذوف', email: null, isActive: false });
    expect(await prisma.score.count({ where: { studentId: f.s1.id } })).toBe(2);
  });
});
