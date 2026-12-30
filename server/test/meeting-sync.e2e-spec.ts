import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { startMeetingFake } from '../scripts/meeting-fake';
import { backoff } from '../src/modules/meetings/sync.service';
import { ZoomService } from '../src/modules/zoom/zoom.service';
import { client, createApp, createFixtures, Fixtures, login, PASSWORD } from './helpers';
import { resetDb } from './reset-db';

/** دورة حياة الاجتماع مع الحصة على خادم محلي يقلد Google Calendar و Zoom. لا يثبت أن الحسابات الحقيقية تعمل */
describe('Meetings follow their lessons: Zoom and Google Meet (e2e)', () => {
  let app: NestExpressApplication, fake: Awaited<ReturnType<typeof startMeetingFake>>;
  const prisma = new PrismaClient(), saved = { ...process.env };
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C;

  beforeAll(async () => {
    fake = await startMeetingFake();
    for (const k of ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET']) delete process.env[k];
    Object.assign(process.env, fake.env, { PUBLIC_URL: 'https://harf.test' });
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, t1, t2, p1, p2] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => {
    process.env = saved;
    fake.close();
    await prisma.$disconnect();
    await app.close();
  });
  afterEach(() => { fake.ctl.fault = null; fake.ctl.conference = 'ok'; });

  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const connect = async (c: C, provider: string, code: string) => {
    const url = new URL((await c.post('/api/meetings/connect', { provider }).expect(200)).body.url);
    return (await c.post('/api/meetings/callback', { code, state: url.searchParams.get('state') }).expect(200)).body.account.id as string;
  };
  const plan = (c: C, d: object = {}) => c.post('/api/schedule/lessons', { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, date: day(4), startTime: '10:00', durationMinutes: 40, confirm: true, ...d });
  const add = async (d: object = {}, c = admin) => { const r = await plan(c, d); if (r.status !== 201 || !r.body.lesson) throw new Error(JSON.stringify(r.body)); return r.body as { lesson: { id: string; startsAt: string; meetingProvider: string; platform: string | null; syncState: string }; zoomWarning: string | null }; };
  const sync = (lessonId: string) => prisma.meetingSync.findUniqueOrThrow({ where: { lessonId } });
  const meeting = (lessonId: string) => prisma.lessonMeeting.findUnique({ where: { lessonId } });
  const maintain = (minutes = 0) => app.get(ZoomService).maintain(new Date(Date.now() + minutes * 60_000));
  const move = (id: string, d: object, c = admin) => c.post(`/api/schedule/${id}/move`, { date: day(4), startTime: '10:00', confirm: true, ...d }).expect(200);
  const cancel = (id: string) => admin.post(`/api/schedule/${id}/cancel`, { reason: 'ظرف طارئ' }).expect(200);
  const inserts = () => fake.calls.filter((c) => c.method === 'POST' && c.url.startsWith('/calendars/')).length;
  const creates = () => fake.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/meetings')).length;
  const told = (userId: string, title: string) => prisma.notification.count({ where: { userId, title } });

  let waitingG: string, waitingZ: string, gAccount: string, zAccount: string;

  it('keeps the lesson and says plainly that the platform is not connected yet', async () => {
    const o = (await admin.get(`/api/meetings/options?teacherId=${f.teacher1.id}`).expect(200)).body;
    expect(o.providers.map((p: { id: string; ready: boolean }) => [p.id, p.ready])).toEqual([['GOOGLE', false], ['ZOOM', false]]);
    const g = await add({ meetingProvider: 'GOOGLE', startTime: '08:00' }), z = await add({ meetingProvider: 'ZOOM', startTime: '09:00' });
    [waitingG, waitingZ] = [g.lesson.id, z.lesson.id];
    expect(g.zoomWarning).toContain('لم يُربط حساب Google Meet');
    expect(g.lesson).toMatchObject({ platform: 'GOOGLE', meetingProvider: 'GOOGLE', syncState: 'PENDING' });
    // لا رابط وهمياً، ولا إنذار بلا سبب
    expect((await p1.get(`/api/zoom/lessons/${waitingG}/link`).expect(200)).body).toMatchObject({ provider: 'GOOGLE', ready: false, url: null });
    expect(await prisma.notification.count({ where: { type: 'ZOOM' } })).toBe(0);
    expect(fake.calls).toHaveLength(0);
    await plan(admin, { meetingProvider: 'TEAMS', startTime: '12:00' }).expect(400);
  });

  it('creates the waiting meetings as soon as the accounts are connected', async () => {
    gAccount = await connect(admin, 'GOOGLE', 'office');
    zAccount = await connect(admin, 'ZOOM', 'pro-office');
    const [g, z] = [await meeting(waitingG), await meeting(waitingZ)];
    expect(g).toMatchObject({ provider: 'GOOGLE', accountId: gAccount, calendarId: 'primary', joinUrl: expect.stringMatching(/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/) });
    expect(z).toMatchObject({ provider: 'ZOOM', accountId: zAccount, uuid: expect.any(String), password: expect.stringMatching(/^\d{6}$/) });
    expect(fake.events.get(g!.eventId!)).toMatchObject({ visibility: 'private', status: 'confirmed' });
    expect(await sync(waitingG)).toMatchObject({ state: 'SYNCED', operation: 'CREATE', attempts: 0, lastError: null });
    // المادة والصف فقط عند المزوّد
    expect(JSON.stringify([...fake.events.values(), ...fake.meetings.values()])).not.toMatch(/طالب|أستاذ|ولي/);
  });

  it('creates the chosen platform at once, and shows the link to its people only', async () => {
    const g = await add({ meetingProvider: 'GOOGLE' }), z = await add({ meetingProvider: 'ZOOM', startTime: '11:00' }), id = g.lesson.id;
    expect([g.zoomWarning, z.zoomWarning]).toEqual([null, null]);
    expect(g.lesson.syncState).toBe('SYNCED');
    const link = (c: C, x = id) => c.get(`/api/zoom/lessons/${x}/link`);
    const url = (await meeting(id))!.joinUrl;
    for (const c of [admin, t1, p1]) expect((await link(c).expect(200)).body).toMatchObject({ provider: 'GOOGLE', ready: true, url });
    await link(t2).expect(403);
    await link(p2).expect(403);
    await link(client(app)).expect(401);
    expect((await link(p1, z.lesson.id).expect(200)).body).toMatchObject({ provider: 'ZOOM', ready: true, password: expect.stringMatching(/^\d{6}$/) });
    // لا رابط في القوائم، ولا تفاصيل المزامنة لولي الأمر
    const list = (await p1.get(`/api/schedule?from=${day(0)}&to=${day(8)}&studentId=${f.s1.id}`).expect(200)).body;
    expect(JSON.stringify(list)).not.toContain('meet.google.com');
    expect(list.items.find((l: { id: string }) => l.id === id)).toMatchObject({ syncState: null, zoomError: null });
    for (const path of ['settings', 'sync', 'log', 'accounts']) for (const c of [t1, p1]) await c.get(`/api/meetings/${path}`).expect(403);
    await p1.get('/api/meetings/options').expect(403);
    await t1.post(`/api/meetings/sync/${id}/retry`).expect(403);
  });

  it('never creates a meeting before the lesson is approved', async () => {
    const { lesson } = await add({ meetingProvider: 'GOOGLE', startTime: '13:00', online: false }), n = inserts();
    await prisma.scheduledLesson.update({ where: { id: lesson.id }, data: { confirmedAt: null, online: true, meetingProvider: 'GOOGLE' } });
    await prisma.scheduleSettings.upsert({ where: { id: 1 }, create: { zoomAheadHours: 336 }, update: { zoomAheadHours: 336 } });
    await maintain();
    await admin.post(`/api/zoom/lessons/${lesson.id}/meeting`).expect(400);
    expect([inserts() - n, await meeting(lesson.id)]).toEqual([0, null]);
    expect((await p1.get(`/api/zoom/lessons/${lesson.id}/link`).expect(200)).body.ready).toBe(false);
    await admin.post(`/api/schedule/${lesson.id}/confirm`).expect(200);
    expect(await meeting(lesson.id)).toMatchObject({ provider: 'GOOGLE' });
  });

  it.each(['GOOGLE', 'ZOOM'])('moves, cancels and restores the same %s meeting', async (provider) => {
    const google = provider === 'GOOGLE', { lesson } = await add({ meetingProvider: provider, date: day(5), startTime: google ? '08:00' : '09:00' }), made = google ? inserts() : creates();
    const m = (await meeting(lesson.id))!, at = () => (google ? fake.events.get(m.eventId!)!.start.dateTime : fake.meetings.get(m.externalId)!.start_time);
    await move(lesson.id, { date: day(6), startTime: google ? '14:00' : '15:00' });
    const l = await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: lesson.id } }), after = (await meeting(lesson.id))!;
    // الاجتماع نفسه والرابط نفسه، بالموعد الجديد
    expect([after.id, after.joinUrl]).toEqual([m.id, m.joinUrl]);
    expect(+new Date(at())).toBe(+l.startsAt);
    expect(+after.startsAt).toBe(+l.startsAt);
    expect(google ? inserts() : creates()).toBe(made);
    expect(await sync(lesson.id)).toMatchObject({ state: 'SYNCED', operation: 'UPDATE' });

    await cancel(lesson.id);
    expect(await meeting(lesson.id)).toBeNull();
    expect(google ? fake.events.get(m.eventId!)!.status : fake.meetings.has(m.externalId)).toBe(google ? 'cancelled' : false);
    expect(await sync(lesson.id)).toMatchObject({ state: 'CANCELLED', operation: 'CANCEL', idempotencyKey: null });
    expect((await p1.get(`/api/zoom/lessons/${lesson.id}/link`).expect(200)).body).toMatchObject({ ready: false, url: null });

    await admin.post(`/api/schedule/${lesson.id}/restore`).expect(200);
    const back = (await meeting(lesson.id))!;
    expect(back.externalId).not.toBe(m.externalId);
    expect(await sync(lesson.id)).toMatchObject({ state: 'SYNCED', operation: 'CREATE' });
  });

  it('switches one lesson to the other platform and tells its people once', async () => {
    const { lesson } = await add({ meetingProvider: 'GOOGLE', date: day(5), startTime: '11:00' }), old = (await meeting(lesson.id))!, n = await told(f.parent1.userId, 'تغيّر رابط الحصة المباشرة');
    const r = (await admin.patch(`/api/schedule/${lesson.id}`, { meetingProvider: 'ZOOM' }).expect(200)).body;
    expect(r.lesson).toMatchObject({ platform: 'ZOOM', meetingProvider: 'ZOOM', syncState: 'SYNCED' });
    expect(await meeting(lesson.id)).toMatchObject({ provider: 'ZOOM' });
    expect(fake.events.get(old.eventId!)!.status).toBe('cancelled');
    expect(await told(f.parent1.userId, 'تغيّر رابط الحصة المباشرة')).toBe(n + 1);
    // إلغاء اختيار المنصة يعيد الحصة إلى المعتاد، وهو Zoom هنا: لا تغيير في الاجتماع
    const m = (await meeting(lesson.id))!.id;
    await admin.patch(`/api/schedule/${lesson.id}`, { meetingProvider: null }).expect(200);
    expect((await meeting(lesson.id))!.id).toBe(m);
  });

  it('makes one meeting when the request is repeated or its answer is lost', async () => {
    for (const provider of ['GOOGLE', 'ZOOM']) {
      const google = provider === 'GOOGLE', count = () => (google ? [...fake.events.values()].filter((e) => e.status !== 'cancelled').length : fake.meetings.size), n = count();
      fake.ctl.fault = 'lost';
      const { lesson, zoomWarning } = await add({ meetingProvider: provider, date: day(6), startTime: google ? '08:00' : '09:00' });
      expect(zoomWarning).toContain('تعذر الاتصال');
      expect(count()).toBe(n + 1);
      expect(await sync(lesson.id)).toMatchObject({ state: 'FAILED', attempts: 1, permanent: false });
      // الإدارة والمعلم يضغطان معاً، والمهمة الدورية تعمل
      await Promise.all([admin.post(`/api/meetings/sync/${lesson.id}/retry`).expect(200), t1.post(`/api/zoom/lessons/${lesson.id}/meeting`).expect(200), maintain(3)]);
      expect(count()).toBe(n + 1);
      expect(await prisma.lessonMeeting.count({ where: { lessonId: lesson.id } })).toBe(1);
      // أُعلنت بلا رابط ثم صار لها رابط: إشعار واحد
      expect(await prisma.notification.count({ where: { userId: f.parent1.userId, title: 'الحصة المباشرة جاهزة', link: { contains: lesson.id } } })).toBe(1);
    }
  });

  it('waits for the Meet link, asks once more when Google fails, and never calls an empty event a meeting', async () => {
    fake.ctl.conference = 'pending';
    const a = await add({ meetingProvider: 'GOOGLE', date: day(7), startTime: '08:00' });
    expect((await meeting(a.lesson.id))!.joinUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    fake.ctl.conference = 'retry';
    const b = await add({ meetingProvider: 'GOOGLE', date: day(7), startTime: '09:00' });
    expect((await meeting(b.lesson.id))!.joinUrl).toMatch(/^https:\/\/meet\.google\.com\//);
    fake.ctl.conference = 'failure';
    const c = await add({ meetingProvider: 'GOOGLE', date: day(7), startTime: '10:00' });
    expect(c.zoomWarning).toContain('لم يجهّز Google');
    expect(await meeting(c.lesson.id)).toBeNull();
    expect((await admin.get(`/api/schedule/${c.lesson.id}`)).body).toMatchObject({ state: 'ZOOM_FAILED', syncState: 'FAILED' });
    expect((await p1.get(`/api/zoom/lessons/${c.lesson.id}/link`)).body).toMatchObject({ ready: false, url: null });
    // المحاولة التالية تكمل الحدث نفسه
    const n = inserts();
    fake.ctl.conference = 'ok';
    await maintain(3);
    expect(await meeting(c.lesson.id)).toBeTruthy();
    expect(inserts()).toBe(n + 1);
    const key = (await sync(c.lesson.id)).idempotencyKey!;
    expect((await meeting(c.lesson.id))!.eventId).toBe(key);
    // حدث بلا رابط لا يبقى في التقويم بعد إلغاء الحصة
    fake.ctl.conference = 'never';
    const d = await add({ meetingProvider: 'GOOGLE', date: day(7), startTime: '11:00' }), left = (await sync(d.lesson.id)).idempotencyKey!;
    await cancel(d.lesson.id);
    expect(fake.events.get(left)!.status).toBe('cancelled');
  });

  it('retries an outage by itself, waits longer each time, and alerts the administration once', async () => {
    expect([1, 3, 20].map((n) => Math.round(backoff(n, true) / 60_000 / 15))).toEqual([0, 0, 4]);
    expect(backoff(1, true, 600)).toBe(600_000);
    fake.ctl.fault = 'limited';
    const { lesson } = await add({ meetingProvider: 'ZOOM', date: day(8), startTime: '08:00' }), s = await sync(lesson.id), alerts = () => told(f.admin2.id, 'حصص بلا اجتماع مباشر'), n = await alerts();
    // Retry-After من المزوّد يُحترم
    expect(+s.nextAttemptAt! - Date.now()).toBeGreaterThan(110_000);
    await maintain(1);
    expect((await sync(lesson.id)).attempts).toBe(1);
    fake.ctl.fault = 'down';
    for (const m of [3, 10, 30, 60]) await maintain(m);
    expect(await sync(lesson.id)).toMatchObject({ state: 'FAILED', attempts: 5 });
    expect(await alerts()).toBe(n + 1);
    const row = (await admin.get('/api/meetings/sync?state=FAILED').expect(200)).body;
    expect(row.counts.FAILED).toBe(1);
    expect(row.rows).toMatchObject([{ lessonId: lesson.id, provider: 'ZOOM', state: 'FAILED', operation: 'CREATE', attempts: 5, error: expect.stringContaining('تعذر الاتصال') }]);
    expect((await admin.get('/api/meetings/log?failed=true').expect(200)).body[0]).toMatchObject({ ok: false, action: 'CREATE', attempt: 5, lesson: { id: lesson.id } });
    fake.ctl.fault = null;
    await admin.post(`/api/meetings/sync/${lesson.id}/retry`).expect(200);
    expect(await sync(lesson.id)).toMatchObject({ state: 'SYNCED', attempts: 0, alertedAt: null });
    // خطأ لا تصلحه الإعادة: تنبيه فوري ومحاولة بعد نصف ساعة
    fake.ctl.fault = 'refused';
    const bad = await add({ meetingProvider: 'ZOOM', date: day(8), startTime: '09:00' }), b = await sync(bad.lesson.id);
    expect(b).toMatchObject({ permanent: true, lastError: expect.stringContaining('رفض Zoom') });
    expect(+b.nextAttemptAt! - Date.now()).toBeGreaterThan(25 * 60_000);
    expect(await prisma.auditLog.count({ where: { action: 'MEETING_SYNC_RETRIED', entityId: lesson.id } })).toBe(1);
  });

  it('keeps the working link when a new time or a cancellation cannot reach the provider, then finishes the job', async () => {
    const a = (await add({ meetingProvider: 'GOOGLE', date: day(9), startTime: '08:00' })).lesson.id, b = (await add({ meetingProvider: 'ZOOM', date: day(9), startTime: '09:00' })).lesson.id;
    const [m, z] = [(await meeting(a))!, (await meeting(b))!];
    fake.ctl.fault = 'down';
    await move(a, { date: day(9), startTime: '15:00' });
    expect((await meeting(a))!.joinUrl).toBe(m.joinUrl);
    expect(await sync(a)).toMatchObject({ state: 'FAILED', operation: 'UPDATE' });
    await cancel(b);
    expect(await meeting(b)).toBeNull();
    expect(await sync(b)).toMatchObject({ state: 'PENDING', operation: 'CANCEL' });
    expect(fake.meetings.has(z.externalId)).toBe(true);
    fake.ctl.fault = null;
    await maintain(3);
    expect(+new Date(fake.events.get(m.eventId!)!.start.dateTime)).toBe(+(await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: a } })).startsAt);
    expect(await sync(a)).toMatchObject({ state: 'SYNCED' });
    expect(fake.meetings.has(z.externalId)).toBe(false);
    expect(await sync(b)).toMatchObject({ state: 'CANCELLED' });
    expect(await prisma.meetingCleanup.count()).toBe(0);
  });

  it('replaces a meeting deleted at the provider, and never deletes one that serves another lesson', async () => {
    const a = (await add({ meetingProvider: 'GOOGLE', date: day(10), startTime: '08:00' })).lesson.id, old = (await meeting(a))!;
    fake.events.get(old.eventId!)!.status = 'cancelled';
    expect((await admin.post(`/api/zoom/lessons/${a}/meeting/sync`).expect(200)).body.message).toContain('أُنشئ غيره');
    expect((await meeting(a))!.joinUrl).not.toBe(old.joinUrl);
    // حصتان على اجتماع واحد: إلغاء الأولى يترك الاجتماع للثانية
    const b = (await add({ meetingProvider: 'ZOOM', date: day(10), startTime: '09:00' })).lesson.id, c = (await add({ meetingProvider: 'ZOOM', date: day(10), startTime: '11:00' })).lesson.id, shared = (await meeting(b))!;
    const other = await prisma.meetingAccount.create({ data: { provider: 'ZOOM', externalId: 'x', email: 'x@zoom.test', status: 'EXPIRED', isActive: false } });
    await prisma.lessonMeeting.update({ where: { lessonId: c }, data: { externalId: shared.externalId, accountId: other.id } });
    await cancel(b);
    expect(fake.meetings.has(shared.externalId)).toBe(true);
    expect(await meeting(c)).toBeTruthy();
    expect(await sync(b)).toMatchObject({ state: 'CANCELLED' });
    await prisma.lessonMeeting.deleteMany({ where: { lessonId: c } });
  });

  it('gives simultaneous lessons different accounts, and refuses a teacher or an account clash', async () => {
    const at = { date: day(11), startTime: '08:00', meetingProvider: 'ZOOM' }, second = { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id };
    const a = await add(at);
    // المعلم مشغول
    expect((await plan(admin, { ...at, startTime: '08:20' }).expect(409)).body.message).toContain('تعارض');
    // حساب Zoom واحد وحصتان معاً: تنبيه قبل الحفظ، ثم فشل واضح لا اجتماع متداخل
    const warned = (await plan(admin, { ...at, ...second, confirm: false })).body;
    expect(JSON.stringify(warned.warnings)).toContain('Zoom');
    const b = await add({ ...at, ...second });
    expect(b.zoomWarning).toContain('لا حساب اجتماعات متاحاً');
    expect(await sync(b.lesson.id)).toMatchObject({ state: 'FAILED', permanent: true });
    await connect(admin, 'ZOOM', 'pro-second');
    await admin.post(`/api/meetings/sync/${b.lesson.id}/retry`).expect(200);
    const [x, y] = [(await meeting(a.lesson.id))!, (await meeting(b.lesson.id))!];
    expect(x.accountId).not.toBe(y.accountId);
    // حصتان على المنصتين في الوقت نفسه
    const c = await add({ date: day(12), meetingProvider: 'GOOGLE' }), d = await add({ date: day(12), meetingProvider: 'ZOOM', ...second });
    expect([(await meeting(c.lesson.id))!.provider, (await meeting(d.lesson.id))!.provider]).toEqual(['GOOGLE', 'ZOOM']);
  });

  it('uses the own account of the teacher, moves with a substitute, and never lends it to others', async () => {
    const mine = await connect(t1, 'GOOGLE', 'nour'), mode = { date: day(13), meetingProvider: 'GOOGLE' };
    const a = await add(mode), b = await add({ ...mode, sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id });
    expect([(await meeting(a.lesson.id))!.accountId, (await meeting(b.lesson.id))!.accountId]).toEqual([mine, gAccount]);
    const old = (await meeting(a.lesson.id))!;
    await prisma.teachingAssignment.create({ data: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } });
    await move(a.lesson.id, { date: day(13), startTime: '16:00' });
    await admin.patch(`/api/schedule/${a.lesson.id}`, { teacherId: f.teacher2.id, confirm: true }).expect(200);
    expect((await meeting(a.lesson.id))!.accountId).toBe(gAccount);
    expect(fake.events.get(old.eventId!)!.status).toBe('cancelled');
    // حذف الربط يحذف اجتماعاته أولاً ثم ينقل الحصص
    const c = await add({ date: day(13), startTime: '12:00' }), was = (await meeting(c.lesson.id))!;
    expect(was.accountId).toBe(mine);
    await t1.del(`/api/meetings/accounts/${mine}`).expect(200);
    expect(fake.events.get(was.eventId!)!.status).toBe('cancelled');
    expect((await meeting(c.lesson.id))!.accountId).not.toBe(mine);
  });

  it('renews an expired token silently, and reports a withdrawn permission', async () => {
    const id = (await add({ meetingProvider: 'GOOGLE', date: day(14), startTime: '08:00' })).lesson.id, n = fake.ctl.refreshes;
    await prisma.meetingAccount.update({ where: { id: gAccount }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await move(id, { date: day(14), startTime: '09:00' });
    expect(fake.ctl.refreshes).toBe(n + 1);
    // رفض مفاجئ قبل انتهاء المدة
    fake.ctl.expireAll();
    await move(id, { date: day(14), startTime: '10:00' });
    expect(fake.ctl.refreshes).toBe(n + 2);
    fake.ctl.revoked = true; fake.ctl.expireAll();
    const r = await add({ meetingProvider: 'GOOGLE', date: day(14), startTime: '12:00' });
    expect(r.zoomWarning).toContain('إعادة ربطه');
    fake.ctl.revoked = false;
    expect(await prisma.meetingAccount.findUniqueOrThrow({ where: { id: gAccount } })).toMatchObject({ status: 'EXPIRED' });
    expect((await admin.get('/api/meetings/accounts')).body.accounts.find((a: { id: string }) => a.id === gAccount).token).toBe('RECONNECT');
    expect(await told(f.admin2.id, 'انتهى ربط حساب اجتماعات')).toBe(1);
    // إعادة الربط تُنشئ ما تأخر
    expect(await connect(admin, 'GOOGLE', 'office')).toBe(gAccount);
    await maintain(40);
    expect(await meeting(r.lesson.id)).toBeTruthy();
    const all = JSON.stringify([(await admin.get('/api/meetings/accounts')).body, (await admin.get('/api/meetings/log')).body, await prisma.meetingSyncLog.findMany(), await prisma.auditLog.findMany()]);
    expect(all).not.toMatch(/at\d+:|rt\d+:|gsecret|zsecret|v1\./);
  });

  it('obeys the settings of the administration, and keeps a protection on always', async () => {
    const s = (await admin.get('/api/meetings/settings').expect(200)).body, put = (d: object) => admin.put('/api/meetings/settings', { ...s, ...d });
    expect(s).toMatchObject({ zoomEnabled: true, googleEnabled: true, defaultProvider: 'ZOOM', autoCreate: true, waitingRoom: true, passcode: true });
    await put({ zoomEnabled: false, googleEnabled: false }).expect(400);
    await put({ zoomEnabled: false }).expect(400);
    await put({ waitingRoom: false, passcode: false }).expect(400);
    await put({ zoomEnabled: false, defaultProvider: 'GOOGLE' }).expect(200);
    await plan(admin, { meetingProvider: 'ZOOM', date: day(15) }).expect(400);
    expect((await admin.get('/api/meetings/options')).body).toMatchObject({ default: 'GOOGLE', providers: [{ id: 'GOOGLE', ready: true }] });
    expect(await meeting((await add({ date: day(15) })).lesson.id)).toMatchObject({ provider: 'GOOGLE' });

    await put({ autoCreate: false, autoReschedule: false, autoCancel: false, waitingRoom: false }).expect(200);
    const l = (await add({ date: day(16) })).lesson.id;
    expect(await meeting(l)).toBeNull();
    await admin.post(`/api/zoom/lessons/${l}/meeting`).expect(200);
    const m = (await meeting(l))!, z = [...fake.meetings.values()].at(-1) as unknown as { settings: object };
    expect(z.settings).toMatchObject({ waiting_room: false, auto_recording: 'none', join_before_host: false });
    await move(l, { date: day(16), startTime: '12:00' });
    expect(await sync(l)).toMatchObject({ state: 'PENDING', operation: 'UPDATE' });
    await admin.post(`/api/meetings/sync/${l}/retry`).expect(200);
    expect(await sync(l)).toMatchObject({ state: 'SYNCED' });
    await cancel(l);
    expect(fake.meetings.has(m.externalId)).toBe(true);
    expect((await p1.get(`/api/zoom/lessons/${l}/link`)).body.url).toBeNull();
    await admin.post(`/api/meetings/sync/${l}/retry`).expect(200);
    expect(fake.meetings.has(m.externalId)).toBe(false);
    await put({}).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'MEETING_SETTINGS_UPDATED' } })).toBe(3);
  });

  it('follows signed Zoom events of linked accounts, and wipes the keys of an account that removed the app', async () => {
    const l = (await add({ meetingProvider: 'ZOOM', date: day(17) })).lesson.id, m = (await meeting(l))!;
    const hook = (body: object, secret = 'oauth-hook') => {
      const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000));
      return request(app.getHttpServer()).post('/api/public/zoom/webhook').set({ 'Content-Type': 'application/json', 'x-zm-request-timestamp': ts, 'x-zm-signature': `v0=${createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')}` }).send(raw);
    };
    const at = Date.now(), ev = (event: string, ts: number) => ({ event, event_ts: ts, payload: { object: { id: m.externalId, uuid: 'u' } } });
    await hook(ev('meeting.started', at), 'wrong').expect(401);
    await hook(ev('meeting.ended', at + 10)).expect(200);
    await hook(ev('meeting.started', at)).expect(200);
    expect((await meeting(l))!.status).toBe('ENDED');
    await hook(ev('meeting.deleted', at + 20)).expect(200);
    expect(await meeting(l)).toBeNull();
    await maintain();
    expect((await meeting(l))!.externalId).not.toBe(m.externalId);
    await hook({ event: 'app_deauthorized', event_ts: at, payload: { account_id: 'a', user_id: 'pro-second' } }).expect(200);
    expect(await prisma.meetingAccount.findFirstOrThrow({ where: { externalId: 'pro-second' } })).toMatchObject({ status: 'EXPIRED', accessToken: null, refreshToken: null });
  });

  it('deletes a meeting that was opened and closed before its lesson time', async () => {
    await connect(admin, 'ZOOM', 'pro-office');
    const l = (await add({ meetingProvider: 'ZOOM', date: day(18) })).lesson.id, m = (await meeting(l))!;
    await prisma.lessonMeeting.update({ where: { id: m.id }, data: { status: 'ENDED' } });
    expect(fake.meetings.has(m.externalId)).toBe(true);
    await cancel(l);
    expect(fake.meetings.has(m.externalId)).toBe(false);
    expect(await meeting(l)).toBeNull();
    expect(await sync(l)).toMatchObject({ state: 'CANCELLED' });
  });

  it('erases the linked account of a teacher who asks for deletion', async () => {
    const mine = await connect(t1, 'GOOGLE', 'nour'), was = await prisma.meetingAccount.findUniqueOrThrow({ where: { id: mine } });
    const l = (await add({ meetingProvider: 'GOOGLE', date: day(19) })).lesson.id, m = (await meeting(l))!;
    expect(m.accountId).toBe(mine);
    const id = (await t1.post('/api/account/deletion', { password: PASSWORD }).expect(201)).body.id;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: f.teacher1.userId } });
    await admin.patch(`/api/privacy/deletions/${id}`, { status: 'DONE', confirm: user.username }).expect(200);
    const a = await prisma.meetingAccount.findUniqueOrThrow({ where: { id: mine } });
    expect(a).toMatchObject({ email: 'محذوف', name: null, accessToken: null, refreshToken: null, connectedBy: null, isActive: false });
    expect(a.externalId).not.toBe(was.externalId);
    expect(fake.events.get(m.eventId!)!.status).toBe('cancelled');
    // الحصة باقية وتنتقل إلى حساب المنصة
    expect((await meeting(l))?.accountId).not.toBe(mine);
    expect(JSON.stringify(await prisma.auditLog.findMany({ where: { entity: 'MeetingAccount' } }))).not.toContain(was.email);
  });
});
