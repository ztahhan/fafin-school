import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { localTime, zonedToUtc } from '../src/common/timezone';
import { toDateOnly } from '../src/common/utils';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** الحصص بتاريخ محدد: التوليد والتأجيل والإلغاء والتوفر والتوقيت */
describe('Dated lessons (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, p1: C, p2: C;
  // أحد وثلاثاء بعد أسبوع على الأقل، فلا يتأثر الاختبار بساعة تشغيله
  const plus = (iso: string, n: number) => new Date(toDateOnly(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const base = plus(todayIso(), 7);
  const sun = plus(base, (7 - toDateOnly(base).getUTCDay()) % 7);
  const mon = plus(sun, 1), tue = plus(sun, 2);
  type L = { id: string; date: string; periodNo: number; status: string; subject: string; startsAt: string; canManage: boolean; movedFrom: { date: string } | null; teacher: { id: string } };
  const week = async (c: C, q = '') => (await c.get(`/api/schedule?from=${sun}${q}`).expect(200)).body.items as L[];
  const math = async () => (await week(t1)).find((l) => l.subject === 'الرياضيات')!;
  let mathEntry: string;

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    admin = client(app, await login(app, 'admin2'));
    t1 = client(app, await login(app, 'teacher1'));
    t2 = client(app, await login(app, 'teacher2'));
    p1 = client(app, await login(app, 'parent1'));
    p2 = client(app, await login(app, 'parent2'));
    const add = (sectionSubjectId: string, teacherId: string, day: number, periodNo: number) => admin.post('/api/timetable', { sectionSubjectId, teacherId, day, periodNo }).expect(201);
    mathEntry = (await add(f.ssAMath.id, f.teacher1.id, 0, 1)).body.id;
    await add(f.ssAAr.id, f.teacher2.id, 0, 2);
    await add(f.ssBMath.id, f.teacher2.id, 1, 3);
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('converts school time to the real moment, including daylight saving', () => {
    expect(zonedToUtc(toDateOnly('2026-12-30'), '08:00', 'Asia/Damascus').toISOString()).toBe('2026-12-30T05:00:00.000Z');
    expect(zonedToUtc(toDateOnly('2026-01-15'), '08:00', 'Europe/Stockholm').toISOString()).toBe('2026-01-15T07:00:00.000Z');
    expect(zonedToUtc(toDateOnly('2026-07-15'), '08:00', 'Europe/Stockholm').toISOString()).toBe('2026-07-15T06:00:00.000Z');
    expect(localTime(new Date('2026-12-30T22:30:00Z'), 'Asia/Damascus')).toMatchObject({ date: '2026-12-31', day: 4, time: '01:30' });
  });

  it('creates lessons from the weekly timetable once, and shows each user only their own', async () => {
    expect(await week(admin)).toHaveLength(3);
    expect(await week(admin)).toHaveLength(3);
    expect((await week(t1)).map((l) => l.subject)).toEqual(['الرياضيات']);
    expect(await week(t2)).toHaveLength(2);
    expect(await week(p1, `&studentId=${f.s1.id}`)).toHaveLength(2);
    expect(await week(p2, `&studentId=${f.s3.id}`)).toHaveLength(1);
    await p1.get(`/api/schedule?from=${sun}`).expect(400);
    await p1.get(`/api/schedule?from=${sun}&studentId=${f.s3.id}`).expect(403);
    // المعلم لا يوسّع نطاقه بمعرّف معلم أو مستوى آخر
    expect(await week(t1, `&teacherId=${f.teacher2.id}`)).toHaveLength(1);
    await client(app).get(`/api/schedule?from=${sun}`).expect(401);
  });

  it('lets only the lesson teacher or the administration change it', async () => {
    const l = await math();
    expect(l.canManage).toBe(true);
    expect((await week(p1, `&studentId=${f.s1.id}`)).every((x) => !x.canManage)).toBe(true);
    for (const c of [t2, p1]) {
      await c.post(`/api/schedule/${l.id}/move`, { date: tue, periodNo: 1 }).expect(403);
      await c.post(`/api/schedule/${l.id}/cancel`, { reason: 'سبب ما' }).expect(403);
      await c.get(`/api/schedule/${l.id}/options`).expect(403);
    }
    await t1.post('/api/schedule', { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, date: tue, periodNo: 4 }).expect(403);
  });

  it('refuses a clash for the level or the teacher, the past, and unknown periods', async () => {
    const l = await math();
    expect((await t1.post(`/api/schedule/${l.id}/move`, { date: sun, periodNo: 2 }).expect(409)).body.message).toContain('للمستوى حصة');
    const ar = (await week(t2)).find((x) => x.date === sun)!;
    expect((await t2.post(`/api/schedule/${ar.id}/move`, { date: mon, periodNo: 3 }).expect(409)).body.message).toContain('الأستاذ لديه حصة');
    await t1.post(`/api/schedule/${l.id}/move`, { date: plus(todayIso(), -1), periodNo: 1 }).expect(400);
    await t1.post(`/api/schedule/${l.id}/move`, { date: tue, periodNo: 12 }).expect(400);
    await t1.post(`/api/schedule/${l.id}/move`, { date: plus(todayIso(), 90), periodNo: 1 }).expect(400);
  });

  it('suggests free times only', async () => {
    const l = await math();
    const o = (await t1.get(`/api/schedule/${l.id}/options`).expect(200)).body as { date: string; periodNo: number }[];
    expect(o.length).toBeGreaterThan(0);
    expect(o.some((x) => x.date === sun && [1, 2].includes(x.periodNo))).toBe(false);
  });

  it('moves a lesson, notifies in the reader own time zone, and does not recreate the old one', async () => {
    await p1.put('/api/schedule/timezone', { timezone: 'Europe/Stockholm' }).expect(200);
    await p1.put('/api/schedule/timezone', { timezone: 'Mars/Base' }).expect(400);
    const l = await math();
    await t1.post(`/api/schedule/${l.id}/move`, { date: tue, periodNo: 1, reason: 'ظرف طارئ' }).expect(200);
    await admin.post('/api/timetable', { sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, day: 3, periodNo: 5 }).expect(201);
    const after = (await week(t1)).filter((x) => x.date <= tue);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: l.id, date: tue, periodNo: 1, movedFrom: { date: sun } });
    const n = await prisma.notification.findMany({ where: { type: 'LESSON' }, include: { user: true } });
    const parent = n.find((x) => x.userId === f.parent1.userId)!;
    expect(parent.link).toBe('/parent/timetable');
    expect(parent.body).toContain(localTime(new Date(after[0].startsAt), 'Europe/Stockholm').text);
    expect(n.some((x) => x.userId === f.parent2.userId)).toBe(false);
    expect(n.some((x) => x.userId === f.teacher1.userId)).toBe(false);
    expect(n.some((x) => x.userId === f.admin2.id)).toBe(true);
  });

  it('follows moved lessons in the attendance pages', async () => {
    const day = async (d: string) => ((await t1.get(`/api/attendance/my-today?date=${d}`).expect(200)).body as { periodNo: number }[]).map((x) => x.periodNo);
    expect(await day(sun)).toEqual([]);
    expect(await day(tue)).toEqual([1]);
    const sheet = async (d: string) => (await t1.get(`/api/attendance/sheet?sectionId=${f.secA.id}&date=${d}&periodNo=1`).expect(200)).body.timetableEntry;
    expect(await sheet(sun)).toBeNull();
    expect((await sheet(tue)).sectionSubjectId).toBe(f.ssAMath.id);
  });

  it('refuses a weekly period on top of a moved lesson', async () => {
    const r = await admin.post('/api/timetable', { sectionSubjectId: f.ssAAr.id, teacherId: f.teacher2.id, day: 2, periodNo: 1 }).expect(409);
    expect(r.body.message).toContain('مؤجلة أو إضافية');
  });

  it('cancels with a reason, frees the time, and restores only while it is free', async () => {
    const l = (await week(t1)).find((x) => x.date === tue)!;
    await t1.post(`/api/schedule/${l.id}/cancel`, { reason: ' ' }).expect(400);
    await t1.post(`/api/schedule/${l.id}/cancel`, { reason: 'مرض المعلم' }).expect(200);
    await t1.post(`/api/schedule/${l.id}/cancel`, { reason: 'مرض المعلم' }).expect(400);
    expect((await week(p1, `&studentId=${f.s1.id}`)).find((x) => x.id === l.id)).toMatchObject({ status: 'CANCELLED', reason: 'مرض المعلم' });
    const extra = await admin.post('/api/schedule', { sectionSubjectId: f.ssAAr.id, teacherId: f.teacher2.id, date: tue, periodNo: 1 }).expect(201);
    await t1.post(`/api/schedule/${l.id}/restore`).expect(409);
    await admin.post(`/api/schedule/${extra.body.lesson.id}/cancel`, { reason: 'لم تعد لازمة' }).expect(200);
    await t1.post(`/api/schedule/${l.id}/restore`).expect(200);
    await admin.post('/api/schedule', { sectionSubjectId: f.ssAAr.id, teacherId: f.teacher1.id, date: tue, periodNo: 6 }).expect(400);
  });

  it('keeps one winner when two lessons are moved to the same time together', async () => {
    const all = await week(admin, `&sectionId=${f.secA.id}`);
    const [a, b] = [all.find((x) => x.subject === 'الرياضيات' && x.date > tue)!, all.find((x) => x.date === sun)!];
    const r = await Promise.all([a, b].map((x) => admin.post(`/api/schedule/${x.id}/move`, { date: plus(sun, 9), periodNo: 7, confirm: true })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  it('warns when the time does not suit the teacher or a student, and needs confirmation', async () => {
    await t1.put('/api/schedule/availability', { timezone: 'Asia/Damascus', slots: [{ day: 0, startTime: '08:00', endTime: '14:00' }] }).expect(200);
    await p1.put(`/api/schedule/availability?studentId=${f.s1.id}`, { timezone: 'Asia/Damascus', slots: [{ day: 0, startTime: '08:00', endTime: '10:00' }] }).expect(200);
    await p1.put(`/api/schedule/availability?studentId=${f.s3.id}`, { timezone: 'Asia/Damascus', slots: [] }).expect(403);
    await t1.put('/api/schedule/availability', { timezone: 'Asia/Damascus', slots: [{ day: 0, startTime: '08:00', endTime: '10:00' }, { day: 0, startTime: '09:00', endTime: '11:00' }] }).expect(400);
    const l = (await week(t1)).find((x) => x.date === tue)!;
    // وقت خارج ما أعلنه المعلم أو الأسرة: لا يتجاوزه المعلم وحده
    await t1.post(`/api/schedule/${l.id}/move`, { date: mon, periodNo: 5, confirm: true }).expect(400);
    const ask = await admin.post(`/api/schedule/${l.id}/move`, { date: mon, periodNo: 5 }).expect(200);
    expect(ask.body).toMatchObject({ needsConfirm: true });
    expect(ask.body.warnings).toHaveLength(2);
    expect((await week(t1)).find((x) => x.id === l.id)!.date).toBe(tue);
    await admin.post(`/api/schedule/${l.id}/move`, { date: mon, periodNo: 5, confirm: true }).expect(200);
    const o = (await t1.get(`/api/schedule/${l.id}/options`).expect(200)).body as { teacherOk: boolean }[];
    expect(o[0].teacherOk).toBe(true);
    expect((await admin.get(`/api/schedule/availability?teacherId=${f.teacher1.id}`).expect(200)).body).toHaveLength(1);
  });

  it('follows changes of period times and of the weekly timetable, keeping changed lessons', async () => {
    const before = await prisma.scheduledLesson.count({ where: { timetableEntryId: mathEntry, movedAt: null, startsAt: { gt: new Date() } } });
    expect(before).toBeGreaterThan(3);
    const periods = (await admin.get('/api/periods').expect(200)).body as { number: number; startTime: string; endTime: string }[];
    await admin.put('/api/periods', { periods: periods.map((p) => (p.number === 3 ? { ...p, startTime: '09:45', endTime: '10:30' } : p)) }).expect(200);
    const b = (await week(p2, `&studentId=${f.s3.id}`))[0];
    expect(b.startsAt).toBe(zonedToUtc(toDateOnly(mon), '09:45').toISOString());
    await admin.del(`/api/timetable/${mathEntry}`).expect(200);
    const left = (await week(t1)).filter((x) => x.date <= tue);
    expect(left).toHaveLength(1);
    expect(left[0].movedFrom).not.toBeNull();
  });

  it('does not change a lesson that already started', async () => {
    const l = (await week(t1))[0];
    await prisma.scheduledLesson.update({ where: { id: l.id }, data: { startsAt: new Date(Date.now() - 60_000) } });
    await admin.post(`/api/schedule/${l.id}/move`, { date: tue, periodNo: 6 }).expect(400);
    await admin.post(`/api/schedule/${l.id}/cancel`, { reason: 'متأخر' }).expect(400);
  });
});
