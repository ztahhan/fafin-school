import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** اختبارات الأخطاء التي كشفتها المراجعة الشاملة */
describe('Full review fixes (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  let admin: ReturnType<typeof client>;
  let t1: ReturnType<typeof client>;
  let p1: ReturnType<typeof client>;
  let p2: ReturnType<typeof client>;

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    admin = client(app, await login(app, 'admin2'));
    t1 = client(app, await login(app, 'teacher1'));
    p1 = client(app, await login(app, 'parent1'));
    p2 = client(app, await login(app, 'parent2'));
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('clears an optional field when the form sends it empty', async () => {
    await admin.patch(`/api/students/${f.s3.id}`, { phone: '+963944000111', address: 'حلب' }).expect(200);
    const r = await admin.patch(`/api/students/${f.s3.id}`, { phone: null, address: null }).expect(200);
    expect(r.body).toMatchObject({ phone: null, address: null });
  });

  it('shows the official emails and social links on the site, and accepts only https links', async () => {
    const links = { email: 'info@harfp.online', supportEmail: 'support@harfp.online', facebookUrl: 'https://www.facebook.com/profile.php?id=61597869371901', instagramUrl: 'https://www.instagram.com/harf.platform/' };
    await admin.put('/api/settings', links).expect(200);
    expect((await client(app).get('/api/public/site').expect(200)).body.school).toMatchObject(links);
    await admin.put('/api/settings', { facebookUrl: 'javascript:alert(1)' }).expect(400);
    await admin.put('/api/settings', { instagramUrl: 'http://instagram.com/x' }).expect(400);
    await admin.put('/api/settings', { supportEmail: 'support' }).expect(400);
    await t1.put('/api/settings', links).expect(403);
    expect((await admin.put('/api/settings', { facebookUrl: null }).expect(200)).body.facebookUrl).toBeNull();
  });

  it('numbers new students after the last automatic number, ignoring hand-written ones', async () => {
    const y = new Date().getFullYear();
    const base = { firstName: 'سامي', fatherName: 'علي', lastName: 'حسن', gender: 'MALE' };
    await admin.post('/api/students', { ...base, studentNumber: `${y}-X` }).expect(201);
    const a = await admin.post('/api/students', base).expect(201);
    const b = await admin.post('/api/students', base).expect(201);
    expect(a.body.studentNumber).toMatch(new RegExp(`^${y}\\d{4}$`));
    expect(Number(b.body.studentNumber)).toBe(Number(a.body.studentNumber) + 1);
  });

  it('keeps message attachments in the database, private to the participants', async () => {
    const up = await request(app.getHttpServer()).post('/api/files').set('Authorization', `Bearer ${await login(app, 'teacher1')}`).attach('file', Buffer.from('مرحبا'), { filename: 'note.txt', contentType: 'text/plain' }).expect(201);
    expect(await prisma.attachmentBlob.count({ where: { attachmentId: up.body.id } })).toBe(1);
    const parent = await prisma.user.findUniqueOrThrow({ where: { username: 'parent1' } });
    await t1.post('/api/messages/conversations', { recipientIds: [parent.id, parent.id], subject: 'مرفق', body: 'نص', attachmentIds: [up.body.id] }).expect(201);
    const file = await p1.get(`/api/files/${up.body.id}`).expect(200);
    expect(file.headers['content-disposition']).toContain('attachment');
    expect(file.text).toBe('مرحبا');
    await p2.get(`/api/files/${up.body.id}`).expect(403);
  });

  it('notifies about missing homework once, even when statuses are saved again', async () => {
    const hw = await t1.post('/api/homework', { sectionSubjectId: f.ssAMath.id, title: 'واجب الإشعار', dueDate: new Date(Date.now() + 86_400_000).toISOString() }).expect(201);
    const items = [{ studentId: f.s1.id, status: 'MISSING' }];
    const count = () => prisma.notification.count({ where: { type: 'HOMEWORK_MISSING', body: 'واجب الإشعار' } });
    await t1.put(`/api/homework/${hw.body.id}/statuses`, { items }).expect(200);
    const first = await count();
    expect(first).toBeGreaterThan(0);
    await t1.put(`/api/homework/${hw.body.id}/statuses`, { items }).expect(200);
    expect(await count()).toBe(first);
  });

  it('still saves and submits marks after a student moves to another level', async () => {
    const a = await t1.post('/api/assessments', { sectionSubjectId: f.ssAMath.id, termId: f.t1.id, title: 'بعد النقل', type: 'QUIZ', maxScore: 10, weight: 0, date: todayIso() }).expect(201);
    const url = `/api/assessments/${a.body.id}`;
    const enrolled = await prisma.enrollment.findMany({ where: { sectionId: f.secA.id, student: { status: 'ACTIVE' } } });
    expect(enrolled.length).toBeGreaterThan(1);
    const [moved, ...rest] = enrolled;
    await t1.put(`${url}/scores`, { scores: [{ studentId: moved.studentId, value: 5 }] }).expect(200);
    await prisma.enrollment.update({ where: { id: moved.id }, data: { sectionId: f.secB.id } });
    try {
      await t1.put(`${url}/scores`, { scores: [{ studentId: moved.studentId, value: 6 }] }).expect(200);
      await t1.post(`${url}/submit`).expect(400); // علامة المنقول لا تغطي طالباً بلا علامة
      await t1.put(`${url}/scores`, { scores: rest.map((e) => ({ studentId: e.studentId, value: 7 })) }).expect(200);
      await t1.post(`${url}/submit`).expect(200);
    } finally {
      await prisma.enrollment.update({ where: { id: moved.id }, data: { sectionId: f.secA.id } });
      await prisma.assessment.delete({ where: { id: a.body.id } });
    }
  });

  it('rejects a year or term that ends before it starts', async () => {
    await admin.patch(`/api/terms/${f.t1.id}`, { endDate: '2020-01-01' }).expect(400);
    await admin.patch(`/api/years/${f.year.id}`, { endDate: '2020-01-01' }).expect(400);
  });

  it('counts sign-in attempts per visitor behind the hosting proxy, and trusts its header only there', async () => {
    const attempt = (a: NestExpressApplication, ip: string) => request(a.getHttpServer()).post('/api/auth/login').set('CF-Connecting-IP', ip).send({ username: 'nobody', password: 'x' });
    const ips = async () => (await prisma.auditLog.findMany({ where: { action: 'LOGIN_FAILED', ip: { startsWith: '203.0.113.' } } })).length;
    await attempt(app, '203.0.113.1').expect(401);
    expect(await ips()).toBe(0);
    process.env.RENDER = 'true';
    const hosted = await createApp();
    try {
      for (let i = 0; i < 10; i++) await attempt(hosted, '203.0.113.1').expect(401);
      await attempt(hosted, '203.0.113.1').expect(429);
      await attempt(hosted, '203.0.113.2').expect(401);
      expect(await ips()).toBe(11);
    } finally {
      delete process.env.RENDER;
      await hosted.close();
    }
  }, 30_000);
});
