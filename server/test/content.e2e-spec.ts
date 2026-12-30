import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import { CommunicationService } from '../src/modules/communication/communication.module';
import { FinanceService } from '../src/modules/finance/finance.service';
import { dueEnd, HomeworkService } from '../src/modules/homework/homework.module';
import { parseLink } from '../src/modules/library/library.module';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const DAY = 86_400_000;

describe('Homework, announcements, library, trial and make-up lessons (e2e)', () => {
  let app: NestExpressApplication, feed: Server, xml = '';
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C;
  const tokens = new Map<C, string>(), saved = { ...process.env };
  const upload = async (c: C) => (await request(app.getHttpServer()).post('/api/files').set('Authorization', `Bearer ${tokens.get(c)}`).attach('file', PNG, { filename: 'page.png', contentType: 'image/png' }).expect(201)).body.id as string;
  const plus = (n: number) => new Date(+new Date(todayIso()) + n * DAY).toISOString().slice(0, 10);

  beforeAll(async () => {
    feed = createServer((_, res) => res.end(xml));
    await new Promise<void>((r) => feed.listen(0, '127.0.0.1', r));
    process.env.YOUTUBE_FEED_URL = `http://127.0.0.1:${(feed.address() as AddressInfo).port}/feed`;
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, t1, t2, p1, p2] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2'].map(async (u) => { const token = await login(app, u), c = client(app, token); tokens.set(c, token); return c; }));
  }, 60_000);
  afterAll(async () => {
    process.env = saved;
    feed.close();
    await prisma.$disconnect();
    await app.close();
  });

  // ------------------------------------------------------------------ الواجبات
  const add = async (d: object = {}) => (await t1.post('/api/homework', { sectionSubjectId: f.ssAMath.id, title: 'جمع', dueDate: plus(2), ...d }).expect(201)).body.id as string;
  const child = async (id: string) => (await p1.get(`/api/homework/${id}`).expect(200)).body.children[0];

  it('collects photos from the parent, grades them and keeps every version', async () => {
    const id = await add({ maxScore: 10 });
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id }).expect(400);
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s2.id, text: 'x' }).expect(403);
    await p2.post(`/api/homework/${id}/submissions`, { studentId: f.s3.id, text: 'x' }).expect(403);
    const photo = await upload(p1), again = await upload(p1);
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, attachmentIds: [photo, again] }).expect(201);
    // الصورة لأهل الطالب ومعلم الشعبة
    const open = (c: C) => c.get(`/api/files/${photo}`);
    await open(p1).expect(200);
    await open(t1).expect(200);
    await open(p2).expect(403);
    await open(t2).expect(403);
    // إعادة قبل التصحيح تستبدل، ولا تحذف السابق
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, text: 'الجواب 7' }).expect(201);
    expect((await prisma.homeworkSubmission.findMany({ where: { homeworkId: id }, orderBy: { number: 'asc' } })).map((s) => [s.number, s.status])).toEqual([[1, 'REPLACED'], [2, 'SUBMITTED']]);
    const seen = (await t1.get(`/api/homework/${id}`).expect(200)).body.students.find((s: { id: string }) => s.id === f.s1.id);
    expect(seen).toMatchObject({ status: 'SUBMITTED', state: 'SUBMITTED' });
    const [last, first] = seen.submissions, review = (sid: string, d: object, c = t1) => c.post(`/api/homework/submissions/${sid}/review`, d);
    await review(first.id, { status: 'GRADED', score: 5 }).expect(400);
    await review(last.id, { status: 'GRADED', score: 5 }, t2).expect(403);
    await review(last.id, { status: 'GRADED', score: 5 }, p1).expect(403);
    await review(last.id, { status: 'GRADED', score: 11 }).expect(400);
    await review(last.id, { status: 'GRADED' }).expect(400);
    await review(last.id, { status: 'REVIEWING' }).expect(200);
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, text: 'z' }).expect(400);
    await review(last.id, { status: 'RESUBMIT' }).expect(400);
    await review(last.id, { status: 'RESUBMIT', feedback: 'أعد السؤال الثاني' }).expect(200);
    expect(await child(id)).toMatchObject({ state: 'RESUBMIT', canSubmit: true });
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, text: 'الجواب 8' }).expect(201);
    const third = (await child(id)).submissions[0];
    await review(third.id, { status: 'GRADED', score: 9, stars: 5, feedback: 'أحسنت' }).expect(200);
    expect(await child(id)).toMatchObject({ state: 'GRADED', canSubmit: false, submissions: [{ score: 9, stars: 5 }, {}, {}] });
    // القائمة القديمة التي يقرؤها تطبيق الهاتف
    const old = (await p1.get('/api/homework').expect(200)).body.find((h: { id: string }) => h.id === id);
    expect(old.children[0]).toMatchObject({ studentId: f.s1.id, status: 'SUBMITTED', state: 'GRADED' });
    await t1.del(`/api/homework/${id}`).expect(400);
    const types = (await prisma.notification.findMany({ where: { userId: f.parent1.userId } })).map((n) => n.type);
    expect(types.filter((x) => x === 'HOMEWORK_GRADED')).toHaveLength(2);
    expect(await prisma.notification.count({ where: { userId: f.teacher1.user.id, type: 'HOMEWORK_SUBMITTED' } })).toBe(3);
  });

  it('targets chosen students, extends deadlines and marks late work', async () => {
    const other = await add({ studentIds: [f.s2.id] });
    await p1.get(`/api/homework/${other}`).expect(403);
    expect((await p1.get('/api/homework').expect(200)).body.some((h: { id: string }) => h.id === other)).toBe(false);
    expect((await t1.get(`/api/homework/${other}`).expect(200)).body.students.map((s: { id: string }) => s.id)).toEqual([f.s2.id]);
    await t1.post('/api/homework', { sectionSubjectId: f.ssAMath.id, title: 'x', dueDate: plus(1), studentIds: [f.s3.id] }).expect(400);
    const id = await add({ allowLate: false });
    await prisma.homework.update({ where: { id }, data: { dueDate: new Date(plus(-2)) } });
    expect(await child(id)).toMatchObject({ state: 'MISSING', canSubmit: false });
    await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, text: 'x' }).expect(400);
    await t1.patch(`/api/homework/${id}`, { allowLate: true }).expect(200);
    expect((await p1.post(`/api/homework/${id}/submissions`, { studentId: f.s1.id, text: 'x' }).expect(201)).body.late).toBe(true);
    expect(await child(id)).toMatchObject({ state: 'LATE' });
    // يوم التسليم كله ضمن الموعد
    expect(+dueEnd(new Date('2026-12-30T00:00:00Z'))).toBeGreaterThan(+new Date('2026-12-30T18:00:00Z'));
    // المعلم لا ينشر لشعبة ليست له، ولا يبقى واجب ناقص
    const n = await prisma.homework.count();
    await t1.post('/api/homework', { sectionSubjectId: f.ssAMath.id, title: 'للصف', dueDate: plus(1), alsoSectionSubjectIds: [f.ssBMath.id] }).expect(403);
    expect(await prisma.homework.count()).toBe(n);
  });

  it('reminds once before the deadline', async () => {
    const id = await add({ dueDate: new Date(Date.now() + 5 * 3600_000).toISOString() });
    await prisma.homework.update({ where: { id }, data: { createdAt: new Date(Date.now() - DAY) } });
    const s = app.get(HomeworkService);
    expect(await s.remindDue()).toBe(1);
    expect(await s.remindDue()).toBe(0);
    expect(await prisma.notification.count({ where: { type: 'HOMEWORK_DUE', userId: f.parent1.userId } })).toBe(1);
  });

  // ------------------------------------------------------------------ الإعلانات
  it('schedules, edits, hides and ends announcements, and notifies once', async () => {
    const seen = async (c: C, id: string) => (await c.get('/api/announcements').expect(200)).body.some((a: { id: string }) => a.id === id), told = (title: string) => prisma.notification.count({ where: { title: `إعلان: ${title}` } });
    const base = { title: 'رحلة', body: 'نص', audience: 'PARENTS' }, file = await upload(admin);
    const a = (await admin.post('/api/announcements', { ...base, startsAt: new Date(Date.now() + DAY).toISOString(), priority: 'URGENT', attachmentIds: [file] }).expect(201)).body.id;
    expect([await seen(p1, a), await seen(admin, a), await told('رحلة')]).toEqual([false, true, 0]);
    await p1.get(`/api/files/${file}`).expect(403);
    await admin.put(`/api/announcements/${a}`, { ...base, startsAt: null }).expect(200);
    expect([await seen(p1, a), await seen(t1, a), await told('رحلة')]).toEqual([true, false, 2]);
    await p1.get(`/api/files/${file}`).expect(200);
    await t1.get(`/api/files/${file}`).expect(403);
    await admin.put(`/api/announcements/${a}`, { ...base, isActive: false }).expect(200);
    expect(await seen(p1, a)).toBe(false);
    await admin.put(`/api/announcements/${a}`, { ...base, isActive: true }).expect(200);
    await app.get(CommunicationService).publishDue();
    expect(await told('رحلة')).toBe(2);
    await admin.post('/api/announcements', { ...base, startsAt: plus(3), endsAt: plus(1) }).expect(400);
    await t1.put(`/api/announcements/${a}`, { ...base, audience: 'SECTION', sectionId: f.secA.id }).expect(403);
    await prisma.announcement.update({ where: { id: a }, data: { endsAt: new Date(Date.now() - 1000) } });
    expect(await seen(p1, a)).toBe(false);
  });

  // ------------------------------------------------------------------ المكتبة
  it('keeps official links by class, and syncs YouTube without touching what was edited', async () => {
    expect(parseLink('https://youtu.be/4KXNQPbctsA?si=x')).toMatchObject({ source: 'YOUTUBE', externalId: '4KXNQPbctsA' });
    expect(parseLink('https://www.youtube.com/shorts/4KXNQPbctsA')).toMatchObject({ externalId: '4KXNQPbctsA' });
    expect(parseLink('https://www.instagram.com/reel/AbC_1/?x=1')).toMatchObject({ source: 'INSTAGRAM', externalId: 'AbC_1', url: 'https://www.instagram.com/reel/AbC_1/' });
    expect(parseLink('https://www.tiktok.com/@harf.platform/video/123')).toMatchObject({ source: 'TIKTOK', externalId: '123' });
    expect(parseLink('https://www.facebook.com/watch/?v=55')).toMatchObject({ source: 'FACEBOOK', externalId: '55' });
    expect(() => parseLink('javascript:alert(1)')).toThrow();
    const level = f.grade1.learningLevelId!, two = f.grade2.learningLevelId!, item = { title: 'الأشكال', type: 'VIDEO', url: 'https://youtu.be/4KXNQPbctsA', isPublished: true };
    await t1.post('/api/library', item).expect(403);
    const a = (await admin.post('/api/library', { ...item, levelId: level }).expect(201)).body;
    expect(a.stageId).toBeTruthy();
    await admin.post('/api/library', item).expect(409);
    await admin.post('/api/library', { title: 'x', type: 'PDF' }).expect(400);
    const titles = async (c: C, q = '') => (await c.get(`/api/library${q}`).expect(200)).body.items.map((i: { title: string }) => i.title);
    expect([await titles(p1), await titles(p2)]).toEqual([['الأشكال'], []]);
    const file = await upload(admin);
    await admin.post('/api/library', { title: 'ورقة', type: 'WORKSHEET', fileId: file, levelId: two, isPublished: true, isPublic: true }).expect(400);
    const w = (await admin.post('/api/library', { title: 'ورقة', type: 'WORKSHEET', fileId: file, levelId: two, isPublished: true }).expect(201)).body;
    await p2.get(`/api/files/${file}`).expect(200);
    await p1.get(`/api/files/${file}`).expect(403);
    await admin.put(`/api/library/${w.id}`, { title: 'ورقة', type: 'WORKSHEET', fileId: file, levelId: two, isPublished: false }).expect(200);
    await p2.get(`/api/files/${file}`).expect(403);

    const ch = await prisma.libraryChannel.create({ data: { source: 'YOUTUBE', url: 'https://www.youtube.com/@x', externalId: `UC${'a'.repeat(22)}` } });
    const entry = (id: string, title: string) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>2026-12-29T13:55:21+00:00</published><media:group><media:description>وصف &amp; نص</media:description></media:group></entry>`;
    xml = `<feed>${entry('4KXNQPbctsA', 'عنوان آخر')}${entry('xnP4-pk5QvU', 'جديد &amp; جميل')}</feed>`;
    expect((await admin.post(`/api/library/channels/${ch.id}/sync`).expect(200)).body.added).toBe(1);
    expect((await admin.post(`/api/library/channels/${ch.id}/sync`).expect(200)).body.added).toBe(0);
    expect(await prisma.libraryItem.findFirstOrThrow({ where: { externalId: 'xnP4-pk5QvU' } })).toMatchObject({ title: 'جديد & جميل', isPublished: false });
    expect((await prisma.libraryItem.findUniqueOrThrow({ where: { id: a.id } })).title).toBe('الأشكال');
    // تغيير رابط المنصة ينقل قناة المكتبة، ولا تبقى خلاصة القناة القديمة
    await admin.put('/api/settings', { youtubeUrl: 'https://www.youtube.com/@x' }).expect(200);
    expect((await prisma.libraryChannel.findUniqueOrThrow({ where: { id: ch.id } })).externalId).toBe(ch.externalId);
    await admin.put('/api/settings', { youtubeUrl: 'https://www.youtube.com/@y' }).expect(200);
    expect(await prisma.libraryChannel.findUniqueOrThrow({ where: { id: ch.id } })).toMatchObject({ url: 'https://www.youtube.com/@y', externalId: null, syncedAt: null });
    // الموقع يعرض ما اختير له فقط
    const site = async () => (await client(app).get('/api/public/library').expect(200)).body.length;
    expect(await site()).toBe(0);
    await admin.put(`/api/library/${a.id}`, { ...item, isPublic: true }).expect(200);
    expect(await site()).toBe(1);
  });

  // ------------------------------------------------------------------ التجريبية والتعويض
  it('gives each student one free trial lesson, and one make-up per cancelled lesson', async () => {
    const plan = { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, date: plus(3), startTime: '10:00', durationMinutes: 45, confirm: true };
    await admin.post('/api/schedule/lessons', { ...plan, isTrial: true }).expect(400);
    const a = (await admin.post('/api/schedule/lessons', { ...plan, isTrial: true, studentIds: [f.s1.id] }).expect(201)).body.lesson;
    expect(a.isTrial).toBe(true);
    await admin.post('/api/schedule/lessons', { ...plan, date: plus(4), isTrial: true, studentIds: [f.s1.id] }).expect(409);
    await admin.post('/api/schedule/lessons', { ...plan, date: plus(4), makeupForId: a.id }).expect(400);
    const b = (await admin.post('/api/schedule/lessons', { ...plan, date: plus(4) }).expect(201)).body.lesson;
    await prisma.scheduledLesson.update({ where: { id: b.id }, data: { status: 'CANCELLED' } });
    const m = (await admin.post('/api/schedule/lessons', { ...plan, date: plus(5), makeupForId: b.id }).expect(201)).body.lesson;
    expect(m.makeupForId).toBe(b.id);
    await admin.post('/api/schedule/lessons', { ...plan, date: plus(6), makeupForId: b.id }).expect(409);
    await prisma.scheduledLesson.update({ where: { id: m.id }, data: { status: 'CANCELLED' } });
    await admin.post('/api/schedule/lessons', { ...plan, date: plus(6), makeupForId: b.id }).expect(201);
  });

  it('reminds about due and overdue invoices once each', async () => {
    const inv = (n: number, dueOn: string) => prisma.invoice.create({ data: { number: `T-${n}`, guardianId: f.parent1.id, billTo: 'x', lines: [], currency: 'USD', subtotalMinor: 100, totalMinor: 100, issuedOn: new Date(plus(-10)), dueOn: new Date(dueOn), createdAt: new Date(Date.now() - 5 * DAY) } });
    await inv(1, plus(1));
    await inv(2, plus(-3));
    await inv(3, plus(20));
    const s = app.get(FinanceService);
    expect([await s.remindInvoices(), await s.remindInvoices()]).toEqual([2, 0]);
    expect((await prisma.notification.findMany({ where: { userId: f.parent1.userId, type: 'INVOICE_DUE' }, orderBy: { title: 'asc' } })).map((n) => n.title)).toEqual(['فاتورة متأخرة', 'يقترب موعد فاتورة']);
  });
});
