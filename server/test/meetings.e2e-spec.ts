import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { safeLink } from '../src/modules/meetings/meetings.service';
import { MeetingsService } from '../src/modules/meetings/meetings.service';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** حسابات Google Meet و Zoom أمام خادمين وهميين. هذا يفحص منطق المنصة، لا الخدمتين الحقيقيتين */
describe('Meeting accounts: Google Meet and Zoom over OAuth (e2e)', () => {
  let app: NestExpressApplication, fake: Server;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C;
  const saved = { ...process.env };
  const calls: { method: string; url: string; body: Record<string, unknown>; auth: string }[] = [];
  let next = 90000000001, refreshes = 0, revoked = false, googleScope = 'openid https://www.googleapis.com/auth/calendar.events.owned', noList = false, down = false;
  const live = new Set<string>();
  const START = Date.now() - 3 * 3600_000;

  beforeAll(async () => {
    fake = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c)).on('end', () => {
        const send = (s: number, j: object = {}) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(s === 204 ? undefined : JSON.stringify(j)); };
        const url = req.url!, auth = String(req.headers.authorization ?? '');
        if (url === '/gtoken' || url === '/ztoken') {
          const q = new URLSearchParams(b), who = q.get('code') ?? q.get('refresh_token')!.split(':')[1];
          if (url === '/ztoken' && auth !== `Basic ${Buffer.from('zid:zsecret').toString('base64')}`) return send(401);
          if (url === '/gtoken' && q.get('client_secret') !== 'gsecret') return send(401);
          if (q.get('grant_type') === 'refresh_token') { refreshes++; if (revoked) return send(400, { error: 'invalid_grant' }); }
          if (who === 'bad') return send(400, { error: 'invalid_grant' });
          const token = `at${refreshes}:${who}`;
          live.add(token);
          return setTimeout(() => send(200, { access_token: token, refresh_token: `rt${refreshes}:${who}`, expires_in: 3600, scope: url === '/gtoken' ? googleScope : 'meeting:write:meeting' }), 20);
        }
        if (url === '/revoke') return send(200);
        const token = auth.replace('Bearer ', ''), who = token.split(':')[1];
        calls.push({ method: req.method!, url, auth: who, body: b ? JSON.parse(b) : {} });
        if (!live.has(token)) return send(401);
        if (down) return send(500);
        if (url === '/userinfo') return send(200, { sub: who, email: `${who}@gmail.test`, name: who });
        if (url === '/users/me') return send(200, { id: who, email: `${who}@zoom.test`, type: who.startsWith('pro') ? 2 : 1 });
        if (url.startsWith('/calendars/primary/events?')) { const id = `s${next++}`; return setTimeout(() => send(200, { id: JSON.parse(b).id, status: 'confirmed', hangoutLink: `https://meet.google.com/${id}`, conferenceData: { conferenceId: id } }), 20); }
        if (url.startsWith('/calendars/')) return req.method === 'DELETE' ? send(204) : send(200, { status: 'confirmed' });
        if (url === '/users/me/meetings') { const id = next++; return setTimeout(() => send(201, { id, join_url: `https://zoom.us/j/${id}`, password: '1234' }), 20); }
        if (url.startsWith('/meetings/')) return req.method === 'GET' ? send(200, { start_url: `https://zoom.us/s${url.slice(9)}` }) : send(204);
        if (url.startsWith('/past_meetings/')) return noList ? send(400, { message: 'Only available for Paid account' }) : send(200, { participants: [{ id: 'z1', name: 'طالب1 أب اختبار', join_time: new Date(START).toISOString(), leave_time: new Date(START + 40 * 60_000).toISOString() }] });
        if (url.startsWith('/conferenceRecords?')) return send(200, { conferenceRecords: [{ name: 'conferenceRecords/c1', endTime: new Date().toISOString() }] });
        if (url.includes('/participantSessions')) return send(200, { participantSessions: [{ startTime: new Date(START).toISOString(), endTime: new Date(START + 30 * 60_000).toISOString() }] });
        if (url.includes('/participants')) return send(200, { participants: [{ name: 'conferenceRecords/c1/participants/p1', signedinUser: { displayName: 'طالب1 أب اختبار' } }] });
        return send(url.includes(':endActiveConference') ? 200 : 404);
      });
    });
    await new Promise<void>((r) => fake.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(fake.address() as AddressInfo).port}`;
    for (const k of ['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET']) delete process.env[k];
    Object.assign(process.env, { PUBLIC_URL: 'https://harf.test', GOOGLE_OAUTH_CLIENT_ID: 'gid', GOOGLE_OAUTH_CLIENT_SECRET: 'gsecret', ZOOM_OAUTH_CLIENT_ID: 'zid', ZOOM_OAUTH_CLIENT_SECRET: 'zsecret', GOOGLE_TOKEN_URL: `${base}/gtoken`, GOOGLE_REVOKE_URL: `${base}/revoke`, GOOGLE_USERINFO_URL: `${base}/userinfo`, MEET_API_URL: base, GOOGLE_CALENDAR_URL: base, ZOOM_USER_TOKEN_URL: `${base}/ztoken`, ZOOM_USER_REVOKE_URL: `${base}/revoke`, ZOOM_API_URL: base });
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, t1, t2, p1] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => {
    process.env = saved;
    fake.close();
    await prisma.$disconnect();
    await app.close();
  });

  const connect = async (c: C, provider: string, code: string) => {
    const url = new URL((await c.post('/api/meetings/connect', { provider }).expect(200)).body.url);
    return { url, back: () => c.post('/api/meetings/callback', { code, state: url.searchParams.get('state') }) };
  };
  let period = 1;
  const lesson = (ss: { id: string; sectionId: string }, teacherId: string, inMinutes: number, long = 45) =>
    prisma.scheduledLesson.create({ data: { yearId: f.year.id, sectionId: ss.sectionId, sectionSubjectId: ss.id, teacherId, date: new Date(todayIso()), periodNo: period++, confirmedAt: new Date(), startsAt: new Date(Date.now() + inMinutes * 60_000), endsAt: new Date(Date.now() + (inMinutes + long) * 60_000) } });
  const join = (c: C, id: string) => c.post(`/api/zoom/lessons/${id}/join`);
  let zoomA: string;

  it('connects a teacher to their own Google account, for that session only, and never shows a token', async () => {
    await p1.post('/api/meetings/connect', { provider: 'GOOGLE' }).expect(403);
    const { url, back } = await connect(t1, 'GOOGLE', 'nour');
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ redirect_uri: 'https://harf.test/meetings/callback', access_type: 'offline', response_type: 'code', client_id: 'gid' });
    expect(url.toString()).not.toContain('gsecret');
    const state = url.searchParams.get('state')!;
    await t2.post('/api/meetings/callback', { code: 'nour', state }).expect(400);
    await t1.post('/api/meetings/callback', { code: 'nour', state: `${state.slice(0, -3)}abc` }).expect(400);
    await t1.post('/api/meetings/callback', { code: 'bad', state }).expect(400);
    googleScope = 'openid';
    expect((await t1.post('/api/meetings/callback', { code: 'nour', state }).expect(400)).body.message).toContain('صلاحية');
    googleScope = 'openid https://www.googleapis.com/auth/calendar.events.owned';
    const r = await back().expect(200);
    const row = await prisma.meetingAccount.findUniqueOrThrow({ where: { id: r.body.account.id } });
    expect(row.accessToken).toMatch(/^v1\./);
    const all = JSON.stringify([r.body, (await t1.get('/api/meetings/mine').expect(200)).body, (await admin.get('/api/meetings/accounts').expect(200)).body, await prisma.auditLog.findMany()]);
    for (const secret of [row.accessToken!, row.refreshToken!, 'at0:nour', 'rt0:nour', 'gsecret', 'zsecret']) expect(all).not.toContain(secret);
    expect((await t1.get('/api/meetings/mine').expect(200)).body).toMatchObject({ provider: 'GOOGLE', account: { email: 'nour@gmail.test', status: 'CONNECTED' } });
    await t1.get('/api/meetings/accounts').expect(403);
  });

  it('opens one Google Meet room for a lesson, for its people and its time only', async () => {
    const l = await lesson(f.ssAMath, f.teacher1.id, 5), far = await lesson(f.ssAMath, f.teacher1.id, 300);
    await client(app, await login(app, 'parent2')).post(`/api/zoom/lessons/${l.id}/join`).expect(403);
    await join(p1, far.id).expect(400);
    const [a, b] = await Promise.all([join(t1, l.id).expect(200), join(p1, l.id).expect(200)]);
    expect(a.body.url).toMatch(/^https:\/\/meet\.google\.com\//);
    expect(b.body.url).toBe(a.body.url);
    expect(await prisma.lessonMeeting.count({ where: { lessonId: l.id } })).toBe(1);
    const sent = calls.find((c) => c.url.startsWith('/calendars/'))!;
    expect(sent.url).toBe('/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none');
    expect(sent.body).toMatchObject({ visibility: 'private', conferenceData: { createRequest: { conferenceSolutionKey: { type: 'hangoutsMeet' } } } });
    // لا اسم طفل ولا بريد أحد عند المزوّد
    expect(sent.body.attendees).toBeUndefined();
    expect(JSON.stringify(sent.body)).not.toMatch(/طالب|@/);
    const m = (await t1.get(`/api/zoom/lessons/${l.id}/meeting`).expect(200)).body;
    expect(m).toMatchObject({ provider: 'GOOGLE', meeting: { status: 'CREATED' } });
  });

  it('runs four Zoom Basic accounts, two at a time, and keeps the break and the 40 minutes', async () => {
    for (const n of ['a', 'b', 'c', 'd']) await (await connect(admin, 'ZOOM', `basic-${n}`)).back().expect(200);
    const view = (await admin.get('/api/meetings/accounts').expect(200)).body, z = view.accounts.filter((x: { provider: string }) => x.provider === 'ZOOM');
    expect(z.map((x: { planType: string; maxMinutes: number; breakMinutes: number }) => [x.planType, x.maxMinutes, x.breakMinutes])).toEqual(Array(4).fill(['BASIC', 40, 5]));
    zoomA = z[0].id;
    // معلمان على المجموعة نفسها، في الوقت نفسه: حسابان مختلفان
    for (const t of [f.teacher1.id, f.teacher2.id]) await admin.put(`/api/meetings/teachers/${t}`, { provider: 'ZOOM' }).expect(200);
    const l1 = await lesson(f.ssAMath, f.teacher1.id, 6, 40), l2 = await lesson(f.ssBMath, f.teacher2.id, 6, 40);
    await Promise.all([join(t1, l1.id).expect(200), join(t2, l2.id).expect(200)]);
    const m = await prisma.lessonMeeting.findMany({ where: { lessonId: { in: [l1.id, l2.id] } } });
    expect(new Set(m.map((x) => x.accountId)).size).toBe(2);
    // رابط المضيف للمعلم فقط
    expect((await join(t1, l1.id).expect(200)).body.url).toContain('zoom.us/s/');
    expect((await join(p1, l1.id).expect(200)).body.url).toContain('zoom.us/j/');
    // على حساب واحد: حصة تبدأ بعد أربع دقائق من نهاية سابقتها ترفض، وبعد خمس تُقبل
    await admin.put(`/api/meetings/teachers/${f.teacher2.id}`, { provider: 'ZOOM', accountId: zoomA }).expect(200);
    const x = await lesson(f.ssBMath, f.teacher2.id, 100, 40), y = await lesson(f.ssBMath, f.teacher2.id, 144, 40), w = await lesson(f.ssBMath, f.teacher2.id, 185, 40);
    const make = (id: string) => admin.post(`/api/zoom/lessons/${id}/meeting`, {});
    await make(x.id).expect(200);
    await make(y.id).expect(409);
    await make(w.id).expect(200);
    await admin.patch(`/api/meetings/accounts/${zoomA}`, { breakMinutes: 1 }).expect(200);
    await prisma.lessonMeeting.deleteMany({ where: { lessonId: w.id } });
    await make(y.id).expect(200);
    await admin.patch(`/api/meetings/accounts/${zoomA}`, { breakMinutes: 5 }).expect(200);
    const sent = calls.filter((c) => c.url === '/users/me/meetings').map((c) => c.body as { duration: number; settings: object });
    expect(Math.max(...sent.map((s) => s.duration))).toBe(40);
    expect(sent[0].settings).toMatchObject({ waiting_room: true, join_before_host: false, auto_recording: 'none' });
    // حصة أطول من حد الحساب تُحفظ بعد تأكيد
    const plan = { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id, date: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10), startTime: '11:00', durationMinutes: 45 };
    const r = await admin.post('/api/schedule/lessons', plan);
    expect(JSON.stringify(r.body.warnings)).toContain('40 دقيقة');
  });

  it('refreshes an expired token once, and reports a lost connection clearly', async () => {
    const old = new Date(Date.now() - 1000);
    await prisma.meetingAccount.update({ where: { id: zoomA }, data: { expiresAt: old } });
    const before = refreshes;
    await Promise.all([1, 2, 3].map(() => admin.post(`/api/meetings/accounts/${zoomA}/check`).expect(200)));
    expect(refreshes).toBe(before + 1);
    // سُحب الربط من زوم
    revoked = true;
    await prisma.meetingAccount.update({ where: { id: zoomA }, data: { expiresAt: old } });
    expect((await admin.post(`/api/meetings/accounts/${zoomA}/check`).expect(503)).body.message).toContain('إعادة ربطه');
    revoked = false;
    expect((await prisma.meetingAccount.findUniqueOrThrow({ where: { id: zoomA } })).status).toBe('EXPIRED');
    expect(await prisma.notification.count({ where: { title: 'انتهى ربط حساب اجتماعات', userId: f.admin2.id } })).toBe(1);
    await prisma.scheduledLesson.deleteMany({ where: { startsAt: { gt: new Date(Date.now() + 290 * 60_000) } } });
    const l = await lesson(f.ssBMath, f.teacher2.id, 300, 40);
    await admin.post(`/api/zoom/lessons/${l.id}/meeting`, {}).expect(409);
    expect((await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: l.id } })).zoomError).toBeTruthy();
    // إعادة الربط تُحيي الحساب نفسه
    await (await connect(admin, 'ZOOM', 'basic-a')).back().expect(200);
    expect(await prisma.meetingAccount.count({ where: { provider: 'ZOOM' } })).toBe(4);
    await admin.post(`/api/zoom/lessons/${l.id}/meeting`, {}).expect(200);
  });

  it('switches provider and falls back to a fixed room without code changes', async () => {
    expect(() => safeLink('https://evil.test/j/1')).toThrow();
    expect(() => safeLink('https://zoom.us.evil.test/j/1')).toThrow();
    expect(() => safeLink('http://zoom.us/j/1')).toThrow();
    await t1.put('/api/meetings/mine', { provider: 'LINK', link: 'https://example.com/room' }).expect(400);
    await t1.put('/api/meetings/mine', { provider: 'LINK', link: 'https://meet.google.com/abc-defg-hij' }).expect(200);
    const l = await lesson(f.ssAMath, f.teacher1.id, 8);
    expect((await join(p1, l.id).expect(200)).body).toEqual({ url: 'https://meet.google.com/abc-defg-hij', password: null });
    // المزوّد لا يجيب: الرابط الثابت ينقذ الحصة
    await admin.put(`/api/meetings/teachers/${f.teacher1.id}`, { provider: 'ZOOM' }).expect(200);
    await prisma.lessonMeeting.deleteMany({ where: { lessonId: l.id } });
    down = true;
    expect((await join(p1, l.id).expect(200)).body.url).toBe('https://meet.google.com/abc-defg-hij');
    down = false;
    expect((await join(p1, l.id).expect(200)).body.url).toContain('zoom.us/j/');
    // المعلم لا يختار حساباً لا يملكه
    await t1.put('/api/meetings/mine', { provider: 'ZOOM', accountId: zoomA }).expect(400);
  });

  it('suggests attendance from the provider and never records it alone', async () => {
    // قائمة الحضور في Google تحتاج إلى صلاحية أوسع لا نطلبها، وتُقرأ فقط إن كانت ممنوحة
    const g = (await prisma.meetingAccount.findFirstOrThrow({ where: { provider: 'GOOGLE' } })).id;
    await prisma.meetingAccount.update({ where: { id: g }, data: { scope: 'https://www.googleapis.com/auth/meetings.space.readonly' } });
    const past = async (accountId: string, provider: string) => { const l = await lesson(f.ssAMath, f.teacher1.id, -180); await prisma.lessonMeeting.create({ data: { lessonId: l.id, accountId, provider, externalId: provider === 'GOOGLE' ? 'spaces/x' : '900', joinUrl: 'x', startsAt: l.startsAt, endsAt: l.endsAt } }); return l; };
    const a = await past(g, 'GOOGLE'), b = await past(zoomA, 'ZOOM');
    expect(await app.get(MeetingsService).collect()).toBe(2);
    for (const [l, minutes] of [[a, 30], [b, 40]] as const) {
      const sheet = (await t1.get(`/api/attendance/sheet?sectionId=${f.secA.id}&date=${todayIso()}&periodNo=${l.periodNo}`).expect(200)).body;
      expect(sheet.zoom).toMatchObject([{ name: 'طالب1 أب اختبار', minutes }]);
      expect(sheet.students.every((s: { recorded: boolean }) => !s.recorded)).toBe(true);
    }
    // حساب لا يتيح القائمة: تبقى الحصة للتسجيل اليدوي بلا تخمين
    noList = true;
    const c = await past(zoomA, 'ZOOM');
    await app.get(MeetingsService).collect();
    expect((await prisma.lessonMeeting.findFirstOrThrow({ where: { lessonId: c.id } })).attendance).toEqual([]);
    noList = false;
  });

  it('removes the meeting with the lesson and forgets a disconnected account', async () => {
    const l = await lesson(f.ssAMath, f.teacher1.id, 9);
    await join(t1, l.id).expect(200);
    await admin.post(`/api/schedule/${l.id}/cancel`, { reason: 'اختبار' });
    if (await prisma.lessonMeeting.count({ where: { lessonId: l.id } })) throw new Error('meeting stayed');
    const g = await prisma.meetingAccount.findFirstOrThrow({ where: { provider: 'GOOGLE' } });
    await t2.del(`/api/meetings/accounts/${g.id}`).expect(403);
    await t1.del(`/api/meetings/accounts/${g.id}`).expect(200);
    expect(await prisma.meetingAccount.findUniqueOrThrow({ where: { id: g.id } })).toMatchObject({ accessToken: null, refreshToken: null, isActive: false });
  });
});
