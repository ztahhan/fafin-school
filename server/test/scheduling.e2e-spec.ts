import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createHmac } from 'node:crypto';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { localTime, zonedToUtc } from '../src/common/timezone';
import { toDateOnly } from '../src/common/utils';
import { JobsService } from '../src/modules/jobs/jobs.module';
import { ZoomService } from '../src/modules/zoom/zoom.module';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** الحصص بوقت حر والفردية والمتكررة، والغياب، وإدارة زوم. زوم هنا خادم محلي يقلد واجهته ولا يثبت عمل الحساب الحقيقي */
describe('Lesson scheduling and Zoom management (e2e)', () => {
  let app: NestExpressApplication, server: Server;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C, pB: C;
  const calls: { method: string; url: string; body: Record<string, any> }[] = [];
  const meetings = new Map<string, { start_time: string }>();
  let next = 90000000001, down = false, token = 'tok1', oauthOk = true, tokens = 0;
  const saved = { ...process.env };
  const plus = (iso: string, n: number) => new Date(toDateOnly(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
  // أحد بعد أسبوعين تقريباً: لا يتأثر بساعة التشغيل ولا بالحصص المولدة
  const base = plus(todayIso(), 10), sun = plus(base, (7 - toDateOnly(base).getUTCDay()) % 7);
  const TZ = 'Europe/Bucharest';

  beforeAll(async () => {
    server = createServer((req, res) => {
      let b = '';
      req.on('data', (c) => (b += c)).on('end', () => {
        const send = (s: number, j?: object) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(j && JSON.stringify(j)); };
        if (req.url!.startsWith('/oauth')) { tokens++; return oauthOk ? send(200, { access_token: token, expires_in: 3600 }) : send(400, { reason: 'Invalid client' }); }
        if (req.headers.authorization !== `Bearer ${token}`) return send(401, { message: 'Access token is expired.' });
        const body = b ? JSON.parse(b) : {}, id = req.url!.split('/').pop()!;
        calls.push({ method: req.method!, url: req.url!, body });
        if (down) return send(500, { message: 'down' });
        if (req.method === 'POST') { const n = String(next++); meetings.set(n, body); return send(201, { id: Number(n), uuid: `u${n}`, join_url: `https://zoom.test/j/${n}`, start_url: 'https://zoom.test/s/secret', password: body.password }); }
        if (req.url!.startsWith('/users/')) return send(200, { id: 'zu', type: decodeURIComponent(id).startsWith('basic') ? 1 : 2 });
        if (!meetings.has(id)) return send(404, { message: 'Meeting does not exist' });
        if (req.method === 'DELETE') { meetings.delete(id); return send(204); }
        if (req.method === 'PATCH') { Object.assign(meetings.get(id)!, body); return send(204); }
        return send(200, { id, uuid: `u${id}`, status: 'waiting', join_url: `https://zoom.test/j/${id}`, start_url: `https://zoom.test/s/${id}`, start_time: meetings.get(id)!.start_time });
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    Object.assign(process.env, { ZOOM_API_URL: url, ZOOM_OAUTH_URL: `${url}/oauth`, ZOOM_ACCOUNT_ID: 'acc', ZOOM_CLIENT_ID: 'id', ZOOM_CLIENT_SECRET: 'secret', ZOOM_WEBHOOK_SECRET: 'hook' });
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    // ولي أمر الطالب الثاني في صف الطالب الأول نفسه: لا يرى حصة زميل ابنه الفردية
    const hash = (await prisma.user.findUniqueOrThrow({ where: { id: f.parent1.userId } })).passwordHash;
    await prisma.guardian.create({ data: { user: { create: { username: 'parentb', role: 'PARENT', fullName: 'ولي أمر 2', passwordHash: hash } }, students: { create: { studentId: f.s2.id, relation: 'الأم' } } } });
    [admin, t1, t2, p1, p2, pB] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2', 'parentb'].map(async (u) => client(app, await login(app, u))));
    await prisma.timetableEntry.create({ data: { yearId: f.year.id, sectionId: f.secA.id, sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, day: 0, periodNo: 1 } });
  }, 60_000);
  afterAll(async () => {
    process.env = saved;
    server.close();
    await prisma.$disconnect();
    await app.close();
  });

  const plan = (x: object = {}) => ({ sectionSubjectId: f.ssAMath.id, date: sun, startTime: '17:00', durationMinutes: 45, timezone: TZ, online: false, ...x });
  const add = (c: C, x: object = {}) => c.post('/api/schedule/lessons', plan(x));
  const list = async (c: C, q = '') => (await c.get(`/api/schedule?from=${sun}&to=${plus(sun, 40)}${q}`).expect(200)).body.items as any[];
  const clear = () => prisma.scheduledLesson.deleteMany({ where: { timetableEntryId: null } });

  // ---------------------------------------------------------------- الإنشاء والصلاحيات
  let solo: any;
  it('lets a teacher schedule only their own subjects, levels and students', async () => {
    const r = await add(t1, { studentIds: [f.s1.id], title: 'مراجعة الكسور', description: 'تفاصيل' }).expect(201);
    solo = r.body.lesson;
    expect(solo).toMatchObject({ kind: 'INDIVIDUAL', title: 'مراجعة الكسور', state: 'CONFIRMED', durationMinutes: 45, freeTime: true, status: 'SCHEDULED' });
    expect(solo.startsAt).toBe(zonedToUtc(toDateOnly(sun), '17:00', TZ).toISOString());
    await add(t1, { sectionSubjectId: f.ssAAr.id, startTime: '19:00' }).expect(403);
    await add(t1, { teacherId: f.teacher2.id, startTime: '19:00' }).expect(403);
    await add(t1, { studentIds: [f.s3.id], startTime: '19:00' }).expect(400);
    for (const c of [p1, client(app)]) await add(c, { startTime: '19:00' }).expect(c === p1 ? 403 : 401);
    await add(admin, { startTime: '19:00' }).expect(400);
    await add(admin, { teacherId: f.teacher2.id, startTime: '19:00' }).expect(400);
    const mine = (await t1.get('/api/schedule/choices').expect(200)).body;
    expect(mine.assignments.map((a: any) => a.sectionSubjectId)).toEqual([f.ssAMath.id]);
    expect(JSON.stringify(mine)).not.toContain(f.s3.id);
  });

  it('shows an individual lesson to its own family only, by list, by id and for joining', async () => {
    expect((await list(p1, `&studentId=${f.s1.id}`)).some((l) => l.id === solo.id)).toBe(true);
    expect((await list(pB, `&studentId=${f.s2.id}`)).some((l) => l.id === solo.id)).toBe(false);
    expect((await p1.get(`/api/schedule/${solo.id}`).expect(200)).body).toMatchObject({ description: 'تفاصيل', students: [{ id: f.s1.id }], createdBy: null, canManage: false });
    for (const c of [pB, p2, t2]) {
      await c.get(`/api/schedule/${solo.id}`).expect(403);
      await c.post(`/api/zoom/lessons/${solo.id}/join`).expect(403);
    }
    for (const c of [p1, pB]) {
      await c.get(`/api/zoom/lessons/${solo.id}/meeting`).expect(403);
      await c.patch(`/api/schedule/${solo.id}`, { title: 'x' }).expect(403);
      await c.post(`/api/schedule/${solo.id}/confirm`).expect(403);
    }
    // حصة الصف كله: لا يرى ولي الأمر أسماء بقية الطلاب
    const all = (await add(t1, { startTime: '18:00' }).expect(201)).body.lesson;
    const seen = (await pB.get(`/api/schedule/${all.id}`).expect(200)).body;
    expect(JSON.stringify(seen)).not.toContain(f.s1.fullName);
    expect((await t1.get(`/api/schedule/${all.id}`).expect(200)).body.students).toHaveLength(2);
    const notes = await prisma.notification.findMany({ where: { type: 'LESSON', body: { contains: localTime(new Date(solo.startsAt), 'Asia/Damascus').text } } });
    expect(notes.map((n) => n.userId)).toContain(f.parent1.userId);
    expect(notes.some((n) => n.userId === f.parent2.userId)).toBe(false);
    expect(await prisma.notification.count({ where: { user: { username: 'parentb' }, title: 'حصة جديدة' } })).toBe(1);
  });

  // ---------------------------------------------------------------- التعارض
  it('refuses overlaps by real time: teacher, student, level, weekly timetable, past and bad input', async () => {
    expect((await add(t1, { startTime: '17:30', studentIds: [f.s2.id] }).expect(409)).body.message).toContain('الأستاذ لديه حصة');
    expect((await add(t2, { sectionSubjectId: f.ssAAr.id, startTime: '17:44', studentIds: [f.s1.id] }).expect(409)).body.message).toContain('لأحد طلاب الحصة');
    // معلم آخر وطالب آخر في الوقت نفسه: لا تعارض، ثم لا يتسع الوقت لحصة الصف كله
    await add(t2, { sectionSubjectId: f.ssAAr.id, startTime: '17:00', studentIds: [f.s2.id] }).expect(201);
    await add(t2, { sectionSubjectId: f.ssAAr.id, startTime: '16:30' }).expect(409);
    // ملاصقة تماماً: مسموحة
    await add(t1, { startTime: '16:15', studentIds: [f.s1.id] }).expect(201);
    const first = (await admin.get('/api/periods')).body[0];
    expect((await add(t1, { startTime: first.startTime, timezone: 'Asia/Damascus' }).expect(409)).body.message).toContain('للصف حصة');
    // أبعد من 60 يوماً: حصة الجدول لم تتولد بعد لكنها محسوبة
    await add(t1, { date: plus(sun, 84), startTime: first.startTime, timezone: 'Asia/Damascus' }).expect(409);
    await add(t1, { date: plus(todayIso(), -1) }).expect(400);
    await add(t1, { date: '2027-08-20' }).expect(400);
    for (const bad of [{ durationMinutes: 0 }, { durationMinutes: 5000 }, { startTime: '25:00' }, { timezone: 'Mars/Base' }, { date: 'x' }, { unknown: 1 }]) await add(t1, bad).expect(400);
  });

  it('keeps one winner when the same time is booked by many requests at once', async () => {
    const r = await Promise.all(Array.from({ length: 6 }, (_, i) => add(i % 2 ? t1 : admin, { date: plus(sun, 1), teacherId: f.teacher1.id, startTime: i < 3 ? '17:00' : '17:20' })));
    expect(r.map((x) => x.status).sort()).toEqual([201, 409, 409, 409, 409, 409]);
    expect((await list(t1)).filter((l) => l.date === plus(sun, 1))).toHaveLength(1);
  });

  it('refuses a weekly period on top of a free-time lesson', async () => {
    const first = (await admin.get('/api/periods')).body[2];
    await add(t1, { date: plus(sun, 2), startTime: first.startTime, timezone: 'Asia/Damascus', durationMinutes: 20 }).expect(201);
    await admin.post('/api/timetable', { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, day: 2, periodNo: 3 }).expect(409);
  });

  // ---------------------------------------------------------------- التكرار والتوقيت
  let series: any;
  it('keeps the local hour across daylight saving, and refuses an hour that does not exist', async () => {
    const r = await add(t1, { date: '2027-03-21', startTime: '18:30', repeat: { frequency: 'WEEKLY', count: 2 } }).expect(201);
    const rows = await prisma.scheduledLesson.findMany({ where: { seriesId: r.body.lesson.seriesId }, orderBy: { startsAt: 'asc' } });
    expect(rows.map((l) => l.startsAt.toISOString())).toEqual(['2027-03-21T16:30:00.000Z', '2027-03-28T15:30:00.000Z']);
    expect((await add(t1, { date: '2027-03-28', startTime: '03:30' }).expect(400)).body.message).toContain('غير موجودة');
  });

  it('expands daily, weekday and two-weekly repeats, and needs an end', async () => {
    const dates = async (x: object) => (await t1.post('/api/schedule/lessons/check', plan({ startTime: '21:00', ...x })).expect(200)).body.occurrences.map((o: any) => o.date);
    expect(await dates({ repeat: { frequency: 'DAILY', interval: 2, count: 3 } })).toEqual([sun, plus(sun, 2), plus(sun, 4)]);
    expect(await dates({ repeat: { frequency: 'WEEKLY', weekdays: [0, 2], until: plus(sun, 9) } })).toEqual([sun, plus(sun, 2), plus(sun, 7), plus(sun, 9)]);
    expect(await dates({ repeat: { frequency: 'WEEKLY', interval: 2, count: 3 } })).toEqual([sun, plus(sun, 14), plus(sun, 28)]);
    await add(t1, { repeat: { frequency: 'DAILY' } }).expect(400);
    await add(t1, { repeat: { frequency: 'DAILY', count: 500 } }).expect(400);
  });

  it('shows the conflicting dates of a series, saves nothing, then skips or retimes them', async () => {
    await add(t1, { date: plus(sun, 10), startTime: '20:00' }).expect(201);
    const before = await prisma.scheduledLesson.count();
    const body = { date: plus(sun, 3), startTime: '20:00', repeat: { frequency: 'WEEKLY', count: 4 } };
    const r = (await add(t1, body).expect(201)).body;
    expect(r.needsResolution).toBe(true);
    expect(r.occurrences.map((o: any) => o.issues.length)).toEqual([0, 1, 0, 0]);
    expect(await prisma.scheduledLesson.count()).toBe(before);
    const ok = (await add(t1, { ...body, overrides: [{ date: plus(sun, 10), startTime: '21:00' }], skipDates: [plus(sun, 24)] }).expect(201)).body;
    expect(ok.count).toBe(3);
    series = ok.lesson;
    expect(await prisma.notification.count({ where: { userId: f.parent1.userId, title: 'حصص متكررة جديدة', body: { contains: 'عدد الحصص 3' } } })).toBe(1);
  });

  it('moves one occurrence or the following ones, and cancels the rest of the series', async () => {
    const rows = () => prisma.scheduledLesson.findMany({ where: { seriesId: series.seriesId }, orderBy: { startsAt: 'asc' } });
    const [a, b] = await rows();
    await t1.post(`/api/schedule/${a.id}/move`, { date: plus(sun, 4), startTime: '20:00', timezone: TZ }).expect(200);
    expect((await rows())[1].startsAt).toEqual(b.startsAt);
    const m = await t1.post(`/api/schedule/${b.id}/move`, { date: plus(sun, 11), startTime: '19:00', timezone: TZ, scope: 'FOLLOWING', reason: 'تغيير' }).expect(200);
    expect(m.body.count).toBe(2);
    expect(m.body.lesson).toMatchObject({ state: 'RESCHEDULED', previousStartsAt: b.startsAt.toISOString() });
    expect((await rows()).map((l) => localTime(l.startsAt, TZ).date)).toEqual([plus(sun, 4), plus(sun, 11), plus(sun, 18)]);
    await t2.post(`/api/schedule/${b.id}/move`, { date: sun, startTime: '10:00' }).expect(403);
    expect((await t1.post(`/api/schedule/${b.id}/cancel`, { reason: 'انتهى البرنامج', scope: 'FOLLOWING' }).expect(200)).body.count).toBe(2);
    expect((await rows()).map((l) => l.status)).toEqual(['SCHEDULED', 'CANCELLED', 'CANCELLED']);
    expect((await prisma.notification.findMany({ where: { userId: f.parent1.userId, title: 'أُلغيت حصص متكررة' } }))).toHaveLength(1);
  });

  // ---------------------------------------------------------------- التعديل والتأكيد
  it('confirms, edits, and reassigns to an assigned teacher only; the old teacher loses access', async () => {
    // التأكيد تلقائي منذ الحجز
    await t1.post(`/api/schedule/${solo.id}/confirm`).expect(400);
    expect((await t1.patch(`/api/schedule/${solo.id}`, { title: 'عنوان جديد', room: 'أ1' }).expect(200)).body.lesson).toMatchObject({ title: 'عنوان جديد', room: 'أ1' });
    await t1.patch(`/api/schedule/${solo.id}`, { teacherId: f.teacher2.id }).expect(403);
    await admin.patch(`/api/schedule/${solo.id}`, { teacherId: f.teacher2.id }).expect(400);
    await prisma.teachingAssignment.create({ data: { teacherId: f.teacher2.id, sectionSubjectId: f.ssAMath.id } });
    // للمعلم الثاني حصة في الوقت نفسه
    await admin.patch(`/api/schedule/${solo.id}`, { teacherId: f.teacher2.id }).expect(409);
    await t1.post(`/api/schedule/${solo.id}/move`, { date: plus(sun, 5), startTime: '17:00', timezone: TZ }).expect(200);
    await admin.patch(`/api/schedule/${solo.id}`, { teacherId: f.teacher2.id }).expect(200);
    await t1.get(`/api/schedule/${solo.id}`).expect(403);
    await t2.get(`/api/schedule/${solo.id}`).expect(200);
    await t2.patch(`/api/schedule/${solo.id}`, { studentIds: [f.s1.id, f.s2.id] }).expect(200);
    expect((await pB.get(`/api/schedule/${solo.id}`).expect(200)).body.kind).toBe('GROUP');
  });

  it('keeps a substitute teacher on one weekly lesson after the timetable is synced again', async () => {
    const l = (await list(t1)).find((x) => !x.freeTime);
    await admin.patch(`/api/schedule/${l.id}`, { teacherId: f.teacher2.id }).expect(200);
    const e = await admin.post('/api/timetable', { sectionSubjectId: f.ssBMath.id, teacherId: f.teacher2.id, day: 4, periodNo: 6 }).expect(201);
    expect((await list(admin)).filter((x) => x.date === l.date && !x.freeTime).map((x) => x.teacher.id)).toEqual([f.teacher2.id]);
    const day = async (c: C) => (await c.get(`/api/attendance/my-today?date=${l.date}`).expect(200)).body.filter((x: any) => x.periodNo < 100).length;
    expect([await day(t1), await day(t2)]).toEqual([0, 1]);
    await admin.del(`/api/timetable/${e.body.id}`).expect(200);
  });

  it('filters for the administration and searches, without widening a teacher or a parent', async () => {
    expect((await list(admin, `&studentId=${f.s3.id}`))).toHaveLength(0);
    expect((await list(admin, `&guardianId=${f.parent1.id}`)).length).toBeGreaterThan(0);
    expect((await list(admin, `&subjectId=${f.arabic.id}`)).every((l) => l.subject === 'اللغة العربية')).toBe(true);
    expect((await list(admin, '&state=CANCELLED')).every((l) => l.state === 'CANCELLED')).toBe(true);
    expect((await list(admin, `&q=${encodeURIComponent('عنوان جديد')}`)).map((l) => l.id)).toEqual([solo.id]);
    expect((await list(t1, `&teacherId=${f.teacher2.id}`)).every((l) => l.teacher.id === f.teacher1.id)).toBe(true);
    await admin.get(`/api/schedule?from=${sun}&state=NOPE`).expect(400);
    for (const c of [t1, p1]) for (const u of ['conflicts', 'settings']) await c.get(`/api/schedule/${u}`).expect(403);
  });

  // ---------------------------------------------------------------- غياب المعلم
  it('blocks lessons during approved leave, and reports lessons already there', async () => {
    const day = plus(sun, 8), at = (t: string) => zonedToUtc(toDateOnly(day), t, TZ).toISOString();
    const existing = (await add(t1, { date: day, startTime: '09:00' }).expect(201)).body.lesson;
    const r = (await t1.post('/api/schedule/leaves', { startsAt: at('08:00'), endsAt: at('14:00'), note: 'موعد' }).expect(201)).body;
    expect(r.affected).toBe(1);
    await add(t1, { date: day, startTime: '11:00' }).expect(201);
    await t1.patch(`/api/schedule/leaves/${r.id}`, { status: 'APPROVED' }).expect(403);
    await t2.del(`/api/schedule/leaves/${r.id}`).expect(403);
    expect((await admin.patch(`/api/schedule/leaves/${r.id}`, { status: 'APPROVED' }).expect(200)).body.affected).toBe(2);
    expect((await add(t1, { date: day, startTime: '13:00' }).expect(409)).body.message).toContain('إجازة');
    const c = (await admin.get('/api/schedule/conflicts').expect(200)).body;
    expect(c.filter((x: any) => x.kind === 'LEAVE').map((x: any) => x.lessons[0].id)).toContain(existing.id);
    await t1.del(`/api/schedule/leaves/${r.id}`).expect(400);
    await t1.post('/api/schedule/leaves', { startsAt: '2027-01-20T10:00', endsAt: '2027-01-20T12:00' }).expect(400);
    expect((await t2.get('/api/schedule/leaves').expect(200)).body).toEqual([]);
    await admin.del(`/api/schedule/leaves/${r.id}`).expect(200);
  });

  // ---------------------------------------------------------------- الحضور والرواتب
  it('records attendance for the lesson students only, and pays nothing before it', async () => {
    await clear();
    const s = await add(t1, { studentIds: [f.s1.id], date: plus(sun, 1) }).expect(201);
    const id = s.body.lesson.id;
    const past = new Date(Date.now() - 2 * 3600_000), date = toDateOnly(localTime(past, 'Asia/Damascus').date);
    await prisma.compensationAgreement.create({ data: { teacherId: f.teacher1.id, model: 'PER_LESSON', rateMinor: 1000, effectiveFrom: new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)) } as any });
    const sheet = { sectionId: f.secA.id, periodNo: s.body.lesson.periodNo };
    await t1.put('/api/attendance/sheet', { ...sheet, date: todayIso(), records: [] }).expect(404);
    const l = await prisma.scheduledLesson.update({ where: { id }, data: { startsAt: past, endsAt: new Date(+past + 45 * 60_000), date } });
    const q = { ...sheet, date: date.toISOString().slice(0, 10), periodNo: l.periodNo };
    const get = (c: C) => c.get(`/api/attendance/sheet?sectionId=${q.sectionId}&date=${q.date}&periodNo=${q.periodNo}`);
    expect((await get(t1).expect(200)).body.students.map((x: any) => x.id)).toEqual([f.s1.id]);
    await get(t2).expect(403);
    expect((await t1.get(`/api/schedule/${id}`).expect(200)).body.state).toBe('ENDED');
    const pay = async () => { const r = await admin.post('/api/payroll/runs', { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 }); const rows = await prisma.payrollItem.findMany({ where: { teacherId: f.teacher1.id } }); return { status: r.status, base: rows[0]?.baseMinor }; };
    expect((await pay()).base ?? 0).toBe(0);
    await t1.put('/api/attendance/sheet', { ...q, records: [{ studentId: f.s2.id, status: 'PRESENT' }] }).expect(400);
    await t1.put('/api/attendance/sheet', { ...q, records: [{ studentId: f.s1.id, status: 'LATE', note: 'تأخر' }] }).expect(200);
    expect((await t1.get(`/api/schedule/${id}`).expect(200)).body).toMatchObject({ state: 'COMPLETED', attendance: { late: 1 } });
    expect((await p1.get(`/api/schedule/${id}`).expect(200)).body).toMatchObject({ childAttendance: 'LATE', attendance: null });
    const h = (await p1.get(`/api/attendance/student/${f.s1.id}`).expect(200)).body.records[0];
    expect(h.startsAt).toBe(past.toISOString());
    await t1.put('/api/attendance/sheet', { ...q, records: [{ studentId: f.s1.id, status: 'ABSENT' }] }).expect(200);
    expect((await t1.get(`/api/schedule/${id}`).expect(200)).body.state).toBe('NO_SHOW');
    await t1.post(`/api/schedule/${id}/move`, { date: sun, startTime: '10:00' }).expect(400);
  });

  // ---------------------------------------------------------------- زوم
  const host = (email: string) => admin.post('/api/zoom/hosts', { email });
  let live: any;
  it('creates the meeting with the lesson, securely, and never shows the start link in lists', async () => {
    await clear();
    await host('basic@harf.test').expect(400);
    const h = (await host('one@harf.test').expect(201)).body;
    expect(h).toMatchObject({ licenseType: 2, zoomUserId: 'zu' });
    calls.length = 0;
    live = (await add(t1, { online: true, studentIds: [f.s1.id] }).expect(201)).body.lesson;
    expect(live).toMatchObject({ online: true, zoom: 'CREATED', live: true });
    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.body).toMatchObject({ start_time: live.startsAt.replace('.000Z', 'Z'), duration: 45, settings: { waiting_room: true, join_before_host: false, auto_recording: 'none' } });
    expect(post.body.password).toMatch(/^\d{6}$/);
    expect(JSON.stringify(post.body)).not.toContain(f.s1.fullName);
    for (const c of [t1, admin]) {
      const m = (await c.get(`/api/zoom/lessons/${live.id}/meeting`).expect(200)).body;
      expect(m.meeting.zoomId).toMatch(/^\d+$/);
      expect(!!m.meeting.host).toBe(c === admin);
      expect(JSON.stringify(m)).not.toContain('/s/');
    }
    await t2.get(`/api/zoom/lessons/${live.id}/meeting`).expect(403);
    const parent = JSON.stringify([await list(p1, `&studentId=${f.s1.id}`), (await p1.get(`/api/schedule/${live.id}`)).body]);
    for (const secret of ['zoom.test', post.body.password, 'one@harf.test']) expect(parent).not.toContain(secret);
    await p1.post(`/api/zoom/lessons/${live.id}/join`).expect(400);
  });

  const zoomAlerts = () => prisma.notification.count({ where: { userId: f.admin2.id, type: 'ZOOM' } });
  it('keeps the meeting when the lesson moves, and warns when no host is free', async () => {
    const before = await zoomAlerts();
    const id = (await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: live.id } })).zoomId;
    await t1.post(`/api/schedule/${live.id}/move`, { date: plus(sun, 1), startTime: '17:00', timezone: TZ }).expect(200);
    const m = await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: live.id } });
    expect(m.zoomId).toBe(id);
    expect(meetings.get(id)!.start_time).toBe(m.startsAt.toISOString().replace('.000Z', 'Z'));
    const same = { sectionSubjectId: f.ssBMath.id, date: plus(sun, 1), online: true };
    // المعلم لا يتجاوز فحصاً إلزامياً، والإدارة تتجاوزه بتأكيد
    expect((await add(t2, { ...same, confirm: true }).expect(400)).body.message).toContain('مضيفي Zoom');
    const forced = { ...same, teacherId: f.teacher2.id };
    expect((await add(admin, forced).expect(201)).body.warnings[0]).toContain('مضيفي Zoom');
    const r = (await add(admin, { ...forced, confirm: true }).expect(201)).body;
    expect(r.zoomWarning).toContain('مشغولون');
    expect(r.lesson.zoom).toBe('ERROR');
    // من حجز من الإدارة رأى السبب في الرد، فلا إشعار فوقه
    expect(await zoomAlerts()).toBe(before);
    expect((await p2.get(`/api/schedule/${r.lesson.id}`).expect(200)).body).toMatchObject({ zoom: 'PENDING', zoomError: null });
    expect((await admin.get('/api/schedule/conflicts')).body.filter((c: any) => c.kind === 'ZOOM')).toHaveLength(1);
    const st = (await admin.get('/api/zoom').expect(200)).body;
    expect(st).toMatchObject({ failed: 1, hosts: [{ usable: true, upcoming: 1, conflicts: 0 }] });
    await host('two@harf.test').expect(201);
    await admin.post(`/api/zoom/lessons/${r.lesson.id}/meeting`).expect(200);
    expect((await admin.get(`/api/schedule/${r.lesson.id}`)).body.zoom).toBe('CREATED');
    // نقل اجتماع إلى مضيف مشغول مرفوض ولا يحذف الاجتماع القائم
    const [one, two] = await prisma.zoomHost.findMany({ orderBy: { createdAt: 'asc' } });
    await admin.post(`/api/zoom/lessons/${live.id}/meeting`, { hostId: two.id }).expect(409);
    await t1.post(`/api/zoom/lessons/${live.id}/meeting`, { hostId: two.id }).expect(400);
    expect((await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: live.id } })).hostId).toBe(one.id);
  });

  it('renews an expired token, reports refused keys, and saves the lesson when Zoom is down', async () => {
    const before = tokens;
    token = 'tok2';
    await admin.post(`/api/zoom/lessons/${live.id}/meeting/sync`).expect(200);
    expect(tokens).toBe(before + 1);
    token = 'tok3'; oauthOk = false;
    expect((await admin.post(`/api/zoom/lessons/${live.id}/meeting/sync`).expect(503)).body.message).toContain('مفاتيح');
    oauthOk = true; down = true;
    const had = await zoomAlerts();
    const r = (await add(t1, { online: true, date: plus(sun, 3) }).expect(201)).body;
    expect(r.zoomWarning).toContain('تعذر');
    // عطل مؤقت بعيد عن موعد الحصة: يُعاد وحده بلا إزعاج الإدارة، وتُنبَّه مرة واحدة إن تكرر
    const alerts = async () => (await zoomAlerts()) - had, later = (m: number) => new Date(Date.now() + m * 60_000);
    expect(await alerts()).toBe(0);
    for (const m of [2, 5, 10, 20]) await app.get(ZoomService).maintain(later(m));
    expect(await alerts()).toBe(1);
    down = false;
    await prisma.scheduleSettings.upsert({ where: { id: 1 }, create: { zoomAheadHours: 336 }, update: { zoomAheadHours: 336 } });
    await prisma.scheduledLesson.updateMany({ where: { id: r.lesson.id }, data: { startsAt: new Date(Date.now() + 86_400_000), endsAt: new Date(Date.now() + 86_400_000 + 45 * 60_000) } });
    await app.get(ZoomService).maintain(later(70));
    expect(await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: r.lesson.id }, include: { zoom: true } })).toMatchObject({ zoomError: null, zoom: { status: 'CREATED' } });
  });

  it('recreates a meeting deleted in Zoom, and retries a deletion that failed', async () => {
    const old = (await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: live.id } })).zoomId;
    meetings.delete(old);
    expect((await t1.post(`/api/zoom/lessons/${live.id}/meeting/sync`).expect(200)).body.message).toContain('أُنشئ غيره');
    const now = (await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: live.id } })).zoomId;
    expect(now).not.toBe(old);
    down = true;
    await t1.post(`/api/schedule/${live.id}/cancel`, { reason: 'ظرف طارئ' }).expect(200);
    expect(meetings.has(now)).toBe(true);
    down = false;
    await app.get(ZoomService).maintain();
    expect(meetings.has(now)).toBe(false);
    expect(await prisma.zoomCleanup.count()).toBe(0);
  });

  it('applies each Zoom event once, in order, and does not count joining as attendance', async () => {
    const l = (await add(t1, { online: true, date: plus(sun, 4) }).expect(201)).body.lesson, m = await prisma.zoomMeeting.findUniqueOrThrow({ where: { lessonId: l.id } });
    const hook = (body: object) => { const raw = JSON.stringify(body), ts = String(Math.floor(Date.now() / 1000)); return request(app.getHttpServer()).post('/api/public/zoom/webhook').set('Content-Type', 'application/json').set('x-zm-request-timestamp', ts).set('x-zm-signature', `v0=${createHmac('sha256', 'hook').update(`v0:${ts}:${raw}`).digest('hex')}`).send(raw).expect(200); };
    const t = Date.now(), ev = (event: string, ts: number, participant?: object) => ({ event, event_ts: ts, payload: { object: { id: m.zoomId, participant } } });
    const who = { user_name: 'ضيف', participant_uuid: 'P1' };
    await hook(ev('meeting.started', t));
    for (let i = 0; i < 2; i++) await hook(ev('meeting.participant_joined', t + 10, { ...who, join_time: new Date(t + 10).toISOString() }));
    await hook(ev('meeting.ended', t + 9000));
    await hook(ev('meeting.started', t + 1));
    await hook(ev('meeting.participant_joined', t, { user_name: 'x' })).expect(200);
    const row = (await t1.get(`/api/zoom/lessons/${l.id}/meeting`).expect(200)).body.meeting;
    expect(row.status).toBe('ENDED');
    expect(row.participants.filter((p: any) => p.name === 'ضيف')).toHaveLength(1);
    expect(row.participants.find((p: any) => p.name === 'ضيف').leftAt).not.toBeNull();
    expect(await prisma.attendanceRecord.count({ where: { session: { sectionId: f.secA.id, date: toDateOnly(l.date) } } })).toBe(0);
    await hook({ event: 'meeting.started', event_ts: t, payload: { object: { id: 1 } } });
  });

  // ---------------------------------------------------------------- التذكير والإعدادات
  it('sends each configured reminder once, and only the nearest after downtime', async () => {
    await clear();
    const body = { joinBefore: 20, joinAfter: 10, reminders: [15, 1440, 60], breakMinutes: 30, zoomAheadHours: 24, events: ['MOVED'] };
    await t1.put('/api/schedule/settings', body).expect(403);
    await admin.put('/api/schedule/settings', { ...body, reminders: [1] }).expect(400);
    await admin.put('/api/schedule/settings', body).expect(200);
    expect((await admin.get('/api/schedule/settings')).body.reminders).toEqual([1440, 60, 15]);
    const l = (await add(t1, { date: plus(sun, 5), studentIds: [f.s1.id] }).expect(201)).body.lesson;
    expect(await prisma.notification.count({ where: { userId: f.parent1.userId, type: 'LESSON', title: 'حصة جديدة', body: { contains: localTime(new Date(l.startsAt), 'Asia/Damascus').text } } })).toBe(0);
    const jobs = app.get(JobsService), start = +new Date(l.startsAt), titles = async () => (await prisma.notification.findMany({ where: { type: 'REMINDER', userId: f.parent1.userId, body: { contains: localTime(new Date(start), 'Asia/Damascus').text } }, orderBy: { createdAt: 'asc' } })).map((n) => n.title);
    await prisma.scheduledLesson.update({ where: { id: l.id }, data: { remindedAt: null } });
    const at = (m: number) => new Date(start - m * 60_000);
    await jobs.lessonReminders(at(1500));
    expect(await titles()).toEqual([]);
    await Promise.all([jobs.lessonReminders(at(1430)), jobs.lessonReminders(at(1430))]);
    await jobs.lessonReminders(at(1000));
    // توقف الخادم حتى قبل 10 دقائق: تذكير واحد لا اثنان
    await jobs.lessonReminders(at(10));
    await jobs.lessonReminders(at(5));
    expect(await titles()).toEqual(['حصة خلال يوم', 'حصة خلال 15 دقيقة']);
    expect(await prisma.notification.count({ where: { type: 'REMINDER', user: { username: 'parentb' }, body: { contains: localTime(new Date(start), 'Asia/Damascus').text } } })).toBe(0);
    // راحة أقل من المطلوب: تنبيه يحتاج إلى تأكيد
    expect((await add(admin, { teacherId: f.teacher1.id, date: plus(sun, 5), startTime: '17:55', studentIds: [f.s2.id] }).expect(201)).body.warnings).toEqual(['راحة المعلم بين الحصتين أقل من 30 دقيقة']);
    expect((await add(t1, { date: plus(sun, 5), startTime: '17:55', studentIds: [f.s2.id] }).expect(400)).body.message).toContain('راحة المعلم');
  });

  it('uses the configured joining window', async () => {
    const l = (await add(t1, { date: plus(sun, 6), online: true, studentIds: [f.s1.id] }).expect(201)).body.lesson;
    const put = (m: number) => prisma.scheduledLesson.update({ where: { id: l.id }, data: { startsAt: new Date(Date.now() + m * 60_000), endsAt: new Date(Date.now() + (m + 45) * 60_000) } });
    await put(25);
    expect((await p1.post(`/api/zoom/lessons/${l.id}/join`).expect(400)).body.message).toContain('20 دقيقة');
    await put(18);
    expect((await p1.post(`/api/zoom/lessons/${l.id}/join`).expect(200)).body.url).toContain('/j/');
    expect((await t1.post(`/api/zoom/lessons/${l.id}/join`).expect(200)).body.url).toContain('/s/');
    await put(-56);
    await p1.post(`/api/zoom/lessons/${l.id}/join`).expect(400);
  });
});
