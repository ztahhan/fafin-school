import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { buildBook, parseBook } from '../src/modules/textbooks/book-pdf';
import { client, createApp, createFixtures, Fixtures, login } from './helpers';
import { resetDb } from './reset-db';

const JPEG = (n: number) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, n]), Buffer.from('endstream /Subtype/Image x'), Buffer.from([0xff, 0xd9])]);
const book = (grade: number, subject: string, pages = 3) => buildBook({ code: `g${grade}-${subject.toLowerCase()}`, grade, subject, title: 'كتاب', part: 'الفصل الأول', order: 1 }, Array.from({ length: pages }, (_, i) => ({ width: 10, height: 14, data: JPEG(i) })));

describe('Curriculum textbooks (e2e)', () => {
  let app: NestExpressApplication, f: Fixtures;
  const prisma = new PrismaClient();
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C, adminToken: string, math1: string, ar1: string, math2: string;
  const send = (buf: Buffer) => request(app.getHttpServer()).post('/api/textbooks/import').set('Authorization', `Bearer ${adminToken}`).attach('file', buf, { filename: 'b.pdf', contentType: 'application/pdf' });

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    // الشعبة A للصف الأول (6 سنوات) والشعبة B للصف الثاني
    for (const [g, age] of [[f.grade1, 6], [f.grade2, 7]] as const) await prisma.learningLevel.update({ where: { id: g.learningLevelId! }, data: { age } });
    adminToken = await login(app, 'admin2');
    admin = client(app, adminToken);
    [t1, t2, p1, p2] = await Promise.all(['teacher1', 'teacher2', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
    [math1, ar1, math2] = [(await send(book(1, 'MATH')).expect(200)).body.id, (await send(book(1, 'AR')).expect(200)).body.id, (await send(book(2, 'MATH')).expect(200)).body.id];
  }, 90_000);
  afterAll(async () => { await prisma.$disconnect(); await app.close(); });

  const allow = (c: C, id: string, sectionId: string, allowed = true) => c.put(`/api/textbooks/${id}/permits`, { sectionId, allowed });
  const row = async (c: C, id: string) => (await c.get('/api/textbooks').expect(200)).body.find((b: { id: string }) => b.id === id);

  it('writes a file it can read back, and refuses any other file', async () => {
    const b = parseBook(book(1, 'MATH'))!;
    expect(b.pages.map((p) => Buffer.from(p.data).equals(JPEG(b.pages.indexOf(p))))).toEqual([true, true, true]);
    expect(parseBook(Buffer.from('%PDF-1.4\n%%EOF'))).toBeNull();
    await send(Buffer.from('%PDF-1.4\n%%EOF')).expect(400);
    await send(buildBook({ code: '../x', grade: 1, subject: 'MATH', title: 'x', part: '', order: 1 }, [{ width: 1, height: 1, data: JPEG(0) }])).expect(400);
  });

  it('shows nothing to a visitor, and lets only the library manager add or delete', async () => {
    const visitor = client(app);
    for (const u of ['', `/${math1}/pages/1`, `/${math1}/download`]) await visitor.get(`/api/textbooks${u}`).expect(401);
    await t1.post('/api/textbooks/import').expect(403);
    await t1.del(`/api/textbooks/${math1}`).expect(403);
    await p1.del(`/api/textbooks/${math1}`).expect(403);
  });

  it('opens every book to teachers, and to a pupil the books of their own grade only', async () => {
    const page = (await t2.get(`/api/textbooks/${math1}/pages/2`).expect(200));
    expect(page.headers['content-type']).toBe('image/jpeg');
    expect(Buffer.from(page.body).equals(JPEG(1))).toBe(true);
    await t2.get(`/api/textbooks/${math1}/pages/9`).expect(404);
    expect((await p1.get('/api/textbooks').expect(200)).body.map((b: { id: string }) => b.id).sort()).toEqual([math1, ar1].sort());
    await p1.get(`/api/textbooks/${math1}/pages/1`).expect(200);
    await p1.get(`/api/textbooks/${math2}/pages/1`).expect(403);
    await p1.get(`/api/textbooks/${math2}/download`).expect(403);
  });

  it('keeps the download closed to a pupil until their own teacher opens it', async () => {
    await t2.get(`/api/textbooks/${math1}/download`).expect(200);
    await p1.get(`/api/textbooks/${math1}/download`).expect(403);
    expect(await row(p1, math1)).toMatchObject({ canDownload: false, sections: [] });

    // معلم العربية لا يسمح بكتاب الرياضيات، ولا معلم الصف الأول بكتاب الثاني، ولا ولي الأمر لنفسه
    await allow(t2, math1, f.secA.id).expect(403);
    await allow(t1, math2, f.secB.id).expect(403);
    await allow(t1, math1, f.secB.id).expect(403);
    await allow(p1, math1, f.secA.id).expect(403);

    expect((await row(t1, math1)).sections).toEqual([expect.objectContaining({ id: f.secA.id, allowed: false })]);
    expect((await row(t1, ar1)).sections).toEqual([]);
    await allow(t1, math1, f.secA.id).expect(200);
    await allow(t1, math1, f.secA.id).expect(200);
    const pdf = await p1.get(`/api/textbooks/${math1}/download`).buffer(true).expect(200);
    expect(pdf.headers['content-disposition']).toContain('attachment');
    expect(await row(p1, math1)).toMatchObject({ canDownload: true });
    await p1.get(`/api/textbooks/${ar1}/download`).expect(403);
    await p2.get(`/api/textbooks/${math1}/download`).expect(403);

    // رفع الكتاب من جديد لا يلغي السماح
    expect((await send(book(1, 'MATH', 5)).expect(200)).body).toMatchObject({ id: math1, pages: 5 });
    expect(await prisma.textbookPage.count({ where: { textbookId: math1 } })).toBe(5);
    await p1.get(`/api/textbooks/${math1}/download`).expect(200);
    await p1.get(`/api/textbooks/${math1}/pages/5`).expect(200);

    await allow(t1, math1, f.secA.id, false).expect(200);
    await p1.get(`/api/textbooks/${math1}/download`).expect(403);
    expect(await prisma.auditLog.count({ where: { entityId: math1, action: { startsWith: 'TEXTBOOK_DOWNLOAD' } } })).toBe(3);
  });

  it('keeps checking access after a page is cached, and stops uploads before the database is full', async () => {
    for (const c of [t1, t1, p1]) await c.get(`/api/textbooks/${ar1}/pages/1`).expect(200);
    await p2.get(`/api/textbooks/${ar1}/pages/1`).expect(403);
    await client(app).get(`/api/textbooks/${ar1}/pages/1`).expect(401);
    process.env.TEXTBOOK_DB_LIMIT_MB = '1';
    expect((await send(book(1, 'AR')).expect(400)).body.message).toContain('لا تكفي مساحة');
    delete process.env.TEXTBOOK_DB_LIMIT_MB;
    expect(await prisma.textbookPage.count({ where: { textbookId: ar1 } })).toBe(3);
  });

  it('closes the books to a parent who is not authorised', async () => {
    await prisma.studentGuardian.updateMany({ where: { studentId: f.s1.id }, data: { authorized: false } });
    expect((await p1.get('/api/textbooks').expect(200)).body).toEqual([]);
    await p1.get(`/api/textbooks/${math1}/pages/1`).expect(403);
    await prisma.studentGuardian.updateMany({ where: { studentId: f.s1.id }, data: { authorized: true } });
  });
});
