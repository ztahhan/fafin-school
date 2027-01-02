import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { localTime } from '../src/common/timezone';
import { toDateOnly } from '../src/common/utils';
import { addMonths, DAY } from '../src/modules/finance/finance.service';
import { CreditsService } from '../src/modules/credits/credits.service';
import { ReplacementService } from '../src/modules/schedule/replacement.service';
import { AchievementsService } from '../src/modules/rewards/achievements.service';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** بديل المعلم، وتقارير الحصص، ورصيد الحصص، والمكافآت، واستوديو التصميم، والشهادات المطورة */
describe('Advanced systems (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, t2: C, t3: C, p1: C, p2: C, sub3: { id: string; userId: string };
  const plus = (iso: string, n: number) => new Date(toDateOnly(iso).getTime() + n * 86_400_000).toISOString().slice(0, 10);
  const base = plus(todayIso(), 10), sun = plus(base, (7 - toDateOnly(base).getUTCDay()) % 7), TZ = 'Europe/Bucharest';
  const RULES = { absent: 'CONSUME', excused: 'REFUND', platformCancel: 'REFUND', familyCancelEarly: 'REFUND', familyCancelLate: 'CONSUME', cancelHours: 24, unused: 'EXPIRE' };

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    const hash = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin2' } })).passwordHash;
    // معلم ثالث يدرّس الرياضيات ولا إسناد له في الصف
    sub3 = await prisma.teacher.create({ data: { user: { create: { username: 'teacher3', role: 'TEACHER', fullName: 'أستاذ بديل', passwordHash: hash } }, subjects: { create: { subjectId: f.math.id } } } });
    [admin, t1, t2, t3, p1, p2] = await Promise.all(['admin2', 'teacher1', 'teacher2', 'teacher3', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => { await prisma.$disconnect(); await app.close(); });

  const add = (c: C, x: object = {}) => c.post('/api/schedule/lessons', { sectionSubjectId: f.ssAMath.id, date: sun, startTime: '17:00', durationMinutes: 45, timezone: TZ, online: false, ...x });
  const settings = async (x: object) => { const s = (await admin.get('/api/schedule/settings').expect(200)).body; await admin.put('/api/schedule/settings', { ...s, ...x }).expect(200); };
  /** يعيد الحصة إلى الماضي القريب ليُسجّل حضورها */
  const past = async (id: string) => { const startsAt = new Date(Date.now() - 2 * 3600_000), date = toDateOnly(localTime(startsAt, TZ).date); return prisma.scheduledLesson.update({ where: { id }, data: { startsAt, endsAt: new Date(+startsAt + 45 * 60_000), date, periodNo: 500 + Math.floor(Math.random() * 9000) } }); };
  const attend = (c: C, l: { sectionId: string; date: Date; periodNo: number }, records: object[], x: object = {}) => c.put('/api/attendance/sheet', { sectionId: l.sectionId, date: l.date.toISOString().slice(0, 10), periodNo: l.periodNo, records, ...x });
  const notes = (userId: string, type: string) => prisma.notification.count({ where: { userId, type } });

  // ---------------------------------------------------------------- الجدول
  it('confirms a lesson automatically, enforces the mandatory checks on teachers and lets the administration override', async () => {
    const ok = (await add(t1, { studentIds: [f.s1.id] }).expect(201)).body;
    expect(ok.lesson.state).toBe('CONFIRMED');
    await p1.post(`/api/schedule/${ok.lesson.id}/cancel`, { reason: 'لا نستطيع' }).expect(403);
    await p1.post(`/api/schedule/${ok.lesson.id}/move`, { date: sun, startTime: '19:00' }).expect(403);

    await t1.put('/api/schedule/limits', { maxDailyMinutes: 60, maxWeeklyMinutes: null, preferred: [f.math.id] }).expect(200);
    const no = await add(t1, { startTime: '18:00', studentIds: [f.s1.id], confirm: true }).expect(400);
    expect(no.body.message).toContain('حدّه اليومي');
    const ask = (await add(admin, { startTime: '18:00', teacherId: f.teacher1.id, studentIds: [f.s1.id] }).expect(201)).body;
    expect(ask).toMatchObject({ needsConfirm: true });
    const forced = (await add(admin, { startTime: '18:00', teacherId: f.teacher1.id, studentIds: [f.s1.id], confirm: true }).expect(201)).body;
    expect(forced.lesson.state).toBe('CONFIRMED');
    // سلسلة تتجاوز الحد معاً لا فرادى
    const many = (await add(t1, { date: plus(sun, 1), durationMinutes: 40, repeat: { frequency: 'DAILY', count: 2 }, overrides: [], studentIds: [f.s2.id] }).expect(201)).body;
    expect(many.count).toBe(2);
    await t1.put('/api/schedule/limits', { maxDailyMinutes: null, maxWeeklyMinutes: null, preferred: [] }).expect(200);
    await t1.put('/api/schedule/limits', { maxDailyMinutes: null, maxWeeklyMinutes: null, preferred: [], canSubstitute: false }).expect(403);
    await t1.put('/api/schedule/limits', { maxDailyMinutes: null, maxWeeklyMinutes: null, preferred: [f.arabic.id] }).expect(400);
    await p1.get('/api/schedule/limits').expect(404);
    await prisma.scheduledLesson.deleteMany({});
  });

  // ---------------------------------------------------------------- البديل
  it('proposes ranked, qualified substitutes for an absence and never assigns without a decision', async () => {
    const id = (await add(t1, { studentIds: [f.s1.id] }).expect(201)).body.lesson.id;
    await t2.post(`/api/schedule/${id}/absence`, { reason: 'مريض' }).expect(403);
    const r = (await t1.post(`/api/schedule/${id}/absence`, { reason: 'ظرف طارئ' }).expect(200)).body;
    expect(r.assigned).toBeNull();
    await t1.post(`/api/schedule/${id}/absence`, { reason: 'ظرف طارئ' }).expect(409);
    expect((await admin.get(`/api/schedule/${id}`).expect(200)).body.state).toBe('REPLACEMENT_PENDING');
    // ولي الأمر لا يرى قلق الإدارة: الحصة قائمة حتى يُحسم الأمر
    expect((await p1.get(`/api/schedule/${id}`).expect(200)).body.state).toBe('CONFIRMED');
    expect(await notes(f.admin2.id, 'REPLACEMENT')).toBe(1);

    const list = (await admin.get(`/api/schedule/replacements/${r.id}/candidates`).expect(200)).body;
    expect(list.map((c: any) => c.fullName).sort()).toEqual(['أستاذ بديل', 'أستاذ ثان'].sort());
    // teacher2 يعرف الصف (يدرّس فيه العربية)، فيتقدم
    expect(list[0]).toMatchObject({ teacherId: f.teacher2.id, eligible: true, knowsLevel: true });
    await t1.get(`/api/schedule/replacements/${r.id}/candidates`).expect(403);
    await admin.post(`/api/schedule/replacements/${r.id}/assign`, { teacherId: f.teacher1.id }).expect(400);

    const both = await Promise.all([sub3.id, f.teacher2.id].map((teacherId) => admin.post(`/api/schedule/replacements/${r.id}/assign`, { teacherId })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 409]);
    const l = await prisma.scheduledLesson.findUniqueOrThrow({ where: { id } }), row = await prisma.lessonReplacement.findUniqueOrThrow({ where: { id: r.id } });
    expect(row).toMatchObject({ status: 'ASSIGNED', fromTeacherId: f.teacher1.id, toTeacherId: l.teacherId, automatic: false, resolvedById: f.admin2.id });
    expect(l.status).toBe('SCHEDULED');
    expect(await notes(f.parent1.userId, 'LESSON')).toBeGreaterThan(0);
    expect(await notes(f.teacher1.userId, 'REPLACEMENT')).toBe(1);
    await p1.get(`/api/schedule/${id}/history`).expect(403);
    await prisma.scheduledLesson.deleteMany({});
  });

  it('assigns automatically only after the administration switches it on, and escalates when nobody is qualified', async () => {
    await settings({ replacementMode: 'AUTO', replacementOrder: ['PREFERRED', 'LOW_LOAD'] });
    await prisma.teacherSubject.update({ where: { teacherId_subjectId: { teacherId: sub3.id, subjectId: f.math.id } }, data: { preferred: true } });
    const id = (await add(t1, { studentIds: [f.s1.id] }).expect(201)).body.lesson.id;
    const day = await prisma.scheduledLesson.findUniqueOrThrow({ where: { id } });
    await admin.post('/api/schedule/leaves', { teacherId: f.teacher1.id, startsAt: new Date(+day.startsAt - 3600_000).toISOString(), endsAt: new Date(+day.endsAt + 3600_000).toISOString() }).expect(201);
    expect(await prisma.scheduledLesson.findUniqueOrThrow({ where: { id } })).toMatchObject({ teacherId: sub3.id, status: 'SCHEDULED' });
    // البديل يسجل حضور هذه الحصة وحدها دون إسناد دائم
    const l = await past(id);
    await attend(t3, l, [{ studentId: f.s1.id, status: 'PRESENT' }]).expect(200);
    await attend(t3, { ...l, periodNo: 1 }, [{ studentId: f.s1.id, status: 'PRESENT' }]).expect(403);

    // العربية: لا أحد غير teacher2
    await prisma.teacherLeave.deleteMany({});
    const ar = (await add(t2, { sectionSubjectId: f.ssAAr.id, studentIds: [f.s2.id] }).expect(201)).body.lesson.id, before = await notes(f.admin2.id, 'REPLACEMENT');
    await t2.post(`/api/schedule/${ar}/absence`, { reason: 'سفر' }).expect(200);
    expect(await prisma.scheduledLesson.findUniqueOrThrow({ where: { id: ar } })).toMatchObject({ teacherId: f.teacher2.id, status: 'SCHEDULED' });
    expect(await notes(f.admin2.id, 'REPLACEMENT')).toBe(before + 1);
    // الإعادة الدورية لا تكرر الطلب ولا الإشعار
    await app.get(ReplacementService).coverLeaves();
    expect(await prisma.lessonReplacement.count({ where: { lessonId: ar } })).toBe(1);
    await settings({ replacementMode: 'PROPOSE' });
    await prisma.attendanceSession.deleteMany({}); await prisma.scheduledLesson.deleteMany({});
  });

  // ---------------------------------------------------------------- الحضور والتقارير
  it('keeps the history of attendance corrections and offers Zoom activity as evidence only', async () => {
    const id = (await add(t1, { studentIds: [f.s1.id] }).expect(201)).body.lesson.id, l = await past(id);
    const host = await prisma.zoomHost.create({ data: { email: 'h@harf.test' } }), at = (m: number) => new Date(+l.startsAt + m * 60_000);
    const meeting = await prisma.zoomMeeting.create({ data: { lessonId: id, hostId: host.id, zoomId: '777', joinUrl: 'https://zoom.test/j/777', startsAt: l.startsAt, endsAt: l.endsAt } as any });
    await prisma.zoomParticipant.createMany({ data: [{ meetingId: meeting.id, key: 'k1', name: 'طالب١'.replace('١', '1') + ' أب اختبار', joinedAt: at(12), leftAt: at(20) }, { meetingId: meeting.id, key: 'k1', name: 'طالب1 أب اختبار', joinedAt: at(22), leftAt: at(40) }, { meetingId: meeting.id, key: 'k2', name: 'iPad', joinedAt: at(1), leftAt: null }] });
    const q = `/api/attendance/sheet?sectionId=${l.sectionId}&date=${l.date.toISOString().slice(0, 10)}&periodNo=${l.periodNo}`;
    const sheet = (await t1.get(q).expect(200)).body;
    expect(sheet.zoom.find((z: any) => z.key === 'k1')).toMatchObject({ minutes: 26, sessions: 2 });
    expect(sheet.students).toHaveLength(1);
    expect(sheet.students[0]).toMatchObject({ zoomKey: 'k1', recorded: false });
    await attend(t1, l, [{ studentId: f.s1.id, status: 'ABSENT', zoomKey: 'k1' }]).expect(200);
    expect(await prisma.attendanceRecord.findFirstOrThrow({ where: { studentId: f.s1.id } })).toMatchObject({ status: 'ABSENT', connectedMinutes: 26, joinCount: 2 });
    await attend(t1, l, [{ studentId: f.s1.id, status: 'LEFT_EARLY' }], { reason: 'حضر ثم خرج' }).expect(200);
    const log = (await admin.get('/api/attendance/changes').expect(200)).body;
    expect(log.items[0]).toMatchObject({ from: 'ABSENT', to: 'LEFT_EARLY', reason: 'حضر ثم خرج', by: 'أستاذ الرياضيات' });
    await t1.get('/api/attendance/changes').expect(403);
    expect((await p1.get(`/api/attendance/student/${f.s1.id}`).expect(200)).body.attendanceRate).toBe(100);
    await p2.get(`/api/attendance/student/${f.s1.id}`).expect(403);

    // التقرير
    const body = { items: [{ studentId: f.s1.id, topics: 'الكسور', understanding: 4, homework: 'صفحة 10', parentNote: 'أحسن', privateNote: 'سر المعلم' }] };
    await t2.put(`/api/schedule/${id}/reports`, body).expect(403);
    await t1.put(`/api/schedule/${id}/reports`, { items: [{ studentId: f.s2.id, topics: 'x' }] }).expect(400);
    await t1.put(`/api/schedule/${id}/reports`, body).expect(200);
    expect((await p1.get(`/api/schedule/${id}/reports`).expect(200)).body).toEqual([]);
    await t1.put(`/api/schedule/${id}/reports`, { ...body, publish: true }).expect(200);
    await t1.put(`/api/schedule/${id}/reports`, { ...body, publish: true }).expect(200);
    expect(await notes(f.parent1.userId, 'REPORT')).toBe(1);
    for (const url of [`/api/schedule/${id}/reports`, `/api/schedule/students/${f.s1.id}/reports`, `/api/center/students/${f.s1.id}`]) {
      const r = JSON.stringify((await p1.get(url).expect(200)).body);
      expect(r).toContain('أحسن');
      expect(r).not.toContain('سر المعلم');
      await p2.get(url).expect(403);
    }
    expect(JSON.stringify((await admin.get(`/api/schedule/${id}/reports`).expect(200)).body)).toContain('سر المعلم');
    expect(JSON.stringify((await t2.get(`/api/schedule/students/${f.s1.id}/reports`).expect(200)).body)).not.toContain('سر المعلم');
    await prisma.zoomMeeting.deleteMany({}); await prisma.zoomHost.deleteMany({}); await prisma.attendanceSession.deleteMany({}); await prisma.scheduledLesson.deleteMany({});
  });

  // ---------------------------------------------------------------- رصيد الحصص
  const subscribe = async (planBody: object, studentId = f.s1.id) => {
    const plan = (await admin.post('/api/finance/plans', { name: `باقة ${randomUUID().slice(0, 5)}`, priceMinor: 100, months: 2, creditKinds: ['INDIVIDUAL', 'GROUP'], ...planBody }).expect(201)).body;
    const guardianId = studentId === f.s1.id ? f.parent1.id : f.parent2.id;
    const sub = await prisma.subscription.create({ data: { planId: plan.id, studentId, guardianId, priceMinor: 100, status: 'ACTIVE', startsOn: toDateOnly(plus(todayIso(), -1)), endsOn: new Date(+addMonths(toDateOnly(plus(todayIso(), -1)), 2) - DAY) } as any });
    return { plan, sub };
  };
  const credits = async (c: C = admin) => (await c.get(`/api/credits/students/${f.s1.id}`).expect(200)).body;
  const wipe = async () => { await prisma.lessonCreditEntry.deleteMany({}); await prisma.lessonCreditUse.deleteMany({}); await prisma.lessonCreditBucket.deleteMany({}); await prisma.attendanceSession.deleteMany({}); await prisma.scheduledLesson.deleteMany({}); await prisma.subscription.deleteMany({}); };

  it('reserves, charges, refunds and reverses one credit per lesson, with a ledger that always adds up', async () => {
    await subscribe({ lessonCredits: 3, creditRules: RULES });
    expect((await credits()).available).toBe(3);
    const book = async (startTime: string, x: object = {}) => (await add(t1, { studentIds: [f.s1.id], startTime, ...x }).expect(201)).body.lesson.id;
    const a = await book('10:00'), b = await book('11:00');
    expect((await credits()).available).toBe(1);
    // سلسلة أطول من الرصيد: ما زاد يظهر مانعاً للمعلم
    const many = (await add(t1, { studentIds: [f.s1.id], date: plus(sun, 1), startTime: '12:00', repeat: { frequency: 'DAILY', count: 3 } }).expect(201)).body;
    expect(many.occurrences.map((o: any) => o.issues.length)).toEqual([0, 1, 1]);
    // آخر رصيد لا يحجزه طلبان معاً
    const race = await Promise.all(['14:00', '15:00'].map((startTime) => add(t1, { studentIds: [f.s1.id], startTime })));
    expect(race.filter((r) => r.status === 201).length).toBeGreaterThan(0);
    expect((await credits()).available).toBe(0);
    for (const r of race.filter((x) => x.status === 201)) await t1.post(`/api/schedule/${r.body.lesson.id}/cancel`, { reason: 'تجربة', requestedBy: 'PLATFORM' }).expect(200);
    expect((await credits()).available).toBe(1);

    // تغيير الموعد يبقي الحجز نفسه
    await t1.post(`/api/schedule/${a}/move`, { date: sun, startTime: '16:00' }).expect(200);
    expect((await credits()).available).toBe(1);
    // إلغاء الأسرة قبل المهلة يعيده
    await t1.post(`/api/schedule/${b}/cancel`, { reason: 'طلب الأسرة', requestedBy: 'FAMILY' }).expect(200);
    expect((await credits()).available).toBe(2);

    // إلغاء متأخر حُسم، ثم أُعيدت الحصة: رصيد واحد محجوز لا اثنان
    await t1.post(`/api/schedule/${a}/cancel`, { reason: 'لم يُحدد الطالب', requestedBy: undefined }).expect(200);
    expect((await credits()).available).toBe(2);
    await t1.post(`/api/schedule/${a}/restore`).expect(200);
    expect((await credits()).available).toBe(2);
    expect(await prisma.lessonCreditUse.findFirstOrThrow({ where: { lessonId: a } })).toMatchObject({ state: 'RESERVED', note: null });

    const l = await past(a);
    await attend(t1, l, [{ studentId: f.s1.id, status: 'PRESENT' }]).expect(200);
    await attend(t1, l, [{ studentId: f.s1.id, status: 'PRESENT' }]).expect(200);
    expect((await credits()).available).toBe(2);
    await attend(t1, l, [{ studentId: f.s1.id, status: 'EXCUSED' }], { reason: 'عذر' }).expect(200);
    expect((await credits()).available).toBe(3);
    await attend(t1, l, [{ studentId: f.s1.id, status: 'ABSENT' }], { reason: 'بلا عذر' }).expect(200);
    const end = await credits(p1);
    expect(end.available).toBe(2);
    const rows = [...end.entries].reverse();
    rows.forEach((e: any, i: number) => { expect(e.balanceAfter).toBe(e.balanceBefore + e.quantity); if (i) expect(e.balanceBefore).toBe(rows[i - 1].balanceAfter); });
    expect(new Set(rows.map((e: any) => e.type))).toEqual(new Set(['GRANTED', 'RESERVED', 'CANCELLED', 'RESCHEDULED', 'COMPLETED', 'REFUNDED', 'CONSUMED']));
    await p2.get(`/api/credits/students/${f.s1.id}`).expect(403);
    await t1.get(`/api/credits/students/${f.s1.id}`).expect(403);
    await p1.get('/api/credits/ledger').expect(403);
    await wipe();
  });

  it('does not guess a missing rule: the lesson waits for a decision, and repeated clicks change nothing', async () => {
    const { plan } = await subscribe({ lessonCredits: 2 });
    expect((await admin.get('/api/credits/decisions').expect(200)).body.plans.find((x: any) => x.id === plan.id).missing).toContain('absent');
    const id = (await add(t1, { studentIds: [f.s1.id] }).expect(201)).body.lesson.id, l = await past(id);
    await attend(t1, l, [{ studentId: f.s1.id, status: 'ABSENT' }]).expect(200);
    expect((await credits()).available).toBe(1);
    const [u] = (await admin.get('/api/credits/decisions').expect(200)).body.uses;
    expect(u).toMatchObject({ held: true, student: { id: f.s1.id } });
    await t1.post(`/api/credits/uses/${u.id}/decide`, { action: 'REFUND', reason: 'عذر' }).expect(403);
    const two = await Promise.all([1, 2].map(() => admin.post(`/api/credits/uses/${u.id}/decide`, { action: 'REFUND', reason: 'قرار الإدارة' })));
    expect(two.map((x) => x.status).sort()).toEqual([200, 400]);
    expect((await credits()).available).toBe(2);
    // إعادة حفظ الحضور نفسه لا تنقض القرار
    await attend(t1, l, [{ studentId: f.s1.id, status: 'ABSENT' }]).expect(200);
    expect((await credits()).available).toBe(2);
    const bucket = (await credits()).buckets[0].id, requestId = randomUUID();
    await Promise.all([1, 2, 3].map(() => admin.post(`/api/credits/buckets/${bucket}/adjust`, { requestId, quantity: 4, reason: 'هدية' })));
    expect((await credits()).available).toBe(6);
    await admin.post(`/api/credits/buckets/${bucket}/adjust`, { requestId: randomUUID(), quantity: -50, reason: 'خطأ' }).expect(400);
    await wipe();
  });

  it('gives monthly credits, carries or expires what is left, and leaves older subscriptions to a decision', async () => {
    const { sub } = await subscribe({ lessonCredits: 4, creditPeriod: 'MONTH', creditRules: { ...RULES, unused: 'CARRY' } });
    expect((await credits()).buckets).toHaveLength(2);
    const [b1, b2] = await prisma.lessonCreditBucket.findMany({ where: { subscriptionId: sub.id }, orderBy: { startsOn: 'asc' } });
    await prisma.lessonCreditBucket.update({ where: { id: b1.id }, data: { endsOn: toDateOnly(plus(todayIso(), -1)) } });
    await app.get(CreditsService).closeEnded(); await app.get(CreditsService).closeEnded();
    expect(await prisma.lessonCreditBucket.findMany({ where: { id: { in: [b1.id, b2.id] } }, orderBy: { startsOn: 'asc' }, select: { balance: true } })).toEqual([{ balance: 0 }, { balance: 8 }]);
    await wipe();

    // باقة قائمة صارت تعدّ الحصص: الاشتراك السابق لا يُمنح ولا يُمنع حتى تقرر الإدارة
    const old = await subscribe({});
    await prisma.subscription.update({ where: { id: old.sub.id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    await admin.put(`/api/finance/plans/${old.plan.id}`, { name: old.plan.name, priceMinor: 100, months: 2, lessonCredits: 5 }).expect(200);
    expect(await credits()).toMatchObject({ counted: false, buckets: [] });
    await add(t1, { studentIds: [f.s1.id] }).expect(201);
    expect((await admin.post(`/api/credits/plans/${old.plan.id}/grant`).expect(200)).body.count).toBe(1);
    expect((await admin.post(`/api/credits/plans/${old.plan.id}/grant`).expect(200)).body.count).toBe(0);
    expect((await credits()).available).toBe(5);
    await wipe();
    await settings({ requireSubscription: true });
    expect((await add(t1, { studentIds: [f.s1.id], confirm: true }).expect(400)).body.message).toContain('لا اشتراك');
    await settings({ requireSubscription: false });
  });

  // ---------------------------------------------------------------- المكافآت
  const ach = (x: object = {}) => ({ kind: 'BADGE', nameAr: 'مواظب', nameEn: 'Regular', descriptionAr: '', descriptionEn: '', icon: 'star', rule: 'LESSONS_ATTENDED', target: 1, isActive: true, needsApproval: false, maxAwards: 1, ...x });
  it('awards each achievement once with an age design that later changes do not touch', async () => {
    await prisma.student.update({ where: { id: f.s1.id }, data: { birthDate: new Date(Date.UTC(new Date().getUTCFullYear() - 5, 0, 1)) } });
    const mk = async (stage: string, art: string) => { const d = (await admin.post('/api/designs', { kind: 'REWARD', name: art, stage, design: { art, colors: { primary: 'red;}</style>', secondary: '#123456' }, evil: '<script>' } }).expect(201)).body; expect(JSON.stringify(d.design)).not.toMatch(/script|style/); return d; };
    const kid = await mk('FOUNDATION', 'rabbit'), big = await mk('MASTERY', 'crown');
    await admin.post('/api/rewards', ach({ designIds: [kid.id] })).expect(400);
    for (const d of [kid, big]) await admin.post(`/api/designs/${d.id}/status`, { status: 'PUBLISHED' }).expect(200);
    // الفئة من الشرط: الحضور مشاركة ولو طُلب غيرها
    const a = (await admin.post('/api/rewards', ach({ designIds: [kid.id, big.id], category: 'LEARNING' })).expect(201)).body;
    expect(a.category).toBe('PARTICIPATION');
    await t1.post('/api/rewards', ach()).expect(403);
    await admin.post('/api/rewards', ach({ rule: 'PURCHASE' })).expect(400);

    const s = await prisma.attendanceSession.create({ data: { sectionId: f.secA.id, date: toDateOnly(todayIso()), periodNo: 3, records: { create: { studentId: f.s1.id, status: 'LATE' } } } });
    const svc = app.get(AchievementsService);
    await Promise.all([svc.evaluate(f.s1.id), svc.evaluate(f.s1.id), svc.evaluateAll()]);
    const g = (await p1.get(`/api/rewards/students/${f.s1.id}`).expect(200)).body;
    expect(g.stage).toBe('FOUNDATION');
    expect(g.earned).toHaveLength(1);
    expect(g.earned[0].snapshot).toMatchObject({ nameAr: 'مواظب', design: { art: 'rabbit' } });
    expect(await notes(f.parent1.userId, 'ACHIEVEMENT')).toBe(1);
    await p2.get(`/api/rewards/students/${f.s1.id}`).expect(403);

    await admin.put(`/api/rewards/students/${f.s1.id}/stage`, { stage: 'MASTERY' }).expect(200);
    await admin.put(`/api/designs/${kid.id}`, { kind: 'REWARD', name: 'x', stage: 'FOUNDATION', design: { art: 'lion' } }).expect(200);
    await admin.put(`/api/rewards/${a.id}`, ach({ nameAr: 'اسم جديد', maxAwards: 2, designIds: [kid.id, big.id] })).expect(200);
    await prisma.attendanceSession.create({ data: { sectionId: f.secA.id, date: toDateOnly(todayIso()), periodNo: 4, records: { create: { studentId: f.s1.id, status: 'PRESENT' } } } });
    const g2 = (await p1.get(`/api/rewards/students/${f.s1.id}`).expect(200)).body;
    expect(g2.earned.map((e: any) => e.snapshot.design.art).sort()).toEqual(['crown', 'rabbit']);
    // المسحوب يبقى في السجل ولا يعود وحده
    const row = g2.earned[0];
    await admin.post(`/api/rewards/awards/${row.id}/revoke`, { reason: 'منح بالخطأ' }).expect(200);
    await svc.evaluateAll();
    expect((await p1.get(`/api/rewards/students/${f.s1.id}`).expect(200)).body.earned).toHaveLength(1);
    expect(await prisma.studentAward.count({ where: { studentId: f.s1.id } })).toBe(2);
    await admin.del(`/api/rewards/${a.id}`).expect(400);
    await prisma.attendanceSession.deleteMany({}); expect(s.id).toBeTruthy();
  });

  it('lets a teacher award their own students only, waits for approval, and adds the suggested set switched off', async () => {
    const m = (await admin.post('/api/rewards', ach({ rule: 'MANUAL', nameAr: 'قائد', needsApproval: true, category: 'LEARNING' })).expect(201)).body;
    await t1.post('/api/rewards/awards', { achievementId: m.id, studentIds: [f.s3.id] }).expect(403);
    await t1.post('/api/rewards/awards', { achievementId: m.id, studentIds: [f.s2.id], note: 'أحسن' }).expect(201);
    await t1.post('/api/rewards/awards', { achievementId: m.id, studentIds: [f.s2.id] }).expect(400);
    await p1.post('/api/rewards/awards', { achievementId: m.id, studentIds: [f.s1.id] }).expect(403);
    const [w] = (await admin.get('/api/rewards/awards?status=PENDING').expect(200)).body.items;
    await t1.post(`/api/rewards/awards/${w.id}/decide`, { approve: true }).expect(403);
    expect((await admin.get(`/api/rewards/students/${f.s2.id}`).expect(200)).body.earned).toHaveLength(0);
    await admin.post(`/api/rewards/awards/${w.id}/decide`, { approve: true }).expect(200);
    expect((await admin.get(`/api/rewards/students/${f.s2.id}`).expect(200)).body.earned).toHaveLength(1);
    const n = (await admin.post('/api/rewards/suggested').expect(200)).body.count;
    expect(n).toBeGreaterThan(15);
    expect((await admin.post('/api/rewards/suggested').expect(200)).body.count).toBe(0);
    expect(await prisma.achievement.count({ where: { code: { not: null }, isActive: true } })).toBe(0);
  });

  // ---------------------------------------------------------------- الاستوديو والشهادات
  it('stores the certificate design with each certificate, and tells a corrected copy from a revoked one', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
    const token = await login(app, 'admin2'), upload = (file: Buffer, filename: string, contentType: string) => request(app.getHttpServer()).post('/api/designs/assets').set('Authorization', `Bearer ${token}`).attach('file', file, { filename, contentType });
    const asset = (await upload(png, 'a.png', 'image/png').expect(201)).body;
    await p1.get(`/api/files/${asset.attachmentId}`).expect(200);
    await upload(Buffer.from('<svg onload=alert(1)>'), 'a.svg', 'image/svg+xml').expect(400);
    const design = { page: { size: 'A4L', w: 297, h: 210, assetId: asset.attachmentId }, border: { style: 'double' }, elements: [{ id: 'n', type: 'text', text: '{student}', x: 10, y: 10, w: 100, h: 20, size: 9999 }] };
    await t1.post('/api/designs', { kind: 'CERTIFICATE', name: 'x', design }).expect(403);
    await admin.post('/api/designs', { kind: 'CERTIFICATE', name: 'x', design: { ...design, page: { assetId: randomUUID() } } }).expect(400);
    const d = (await admin.post('/api/designs', { kind: 'CERTIFICATE', name: 'أساسي', design }).expect(201)).body;
    expect(d.design.elements[0].size).toBe(120);
    await admin.post(`/api/designs/${d.id}/status`, { status: 'PUBLISHED' }).expect(200);
    const tpl = { name: 'قالب', title: 'شهادة', body: 'نشهد أن {student} أتم {course}', course: 'الرياضيات', layout: 'CLASSIC', rule: 'MANUAL' };
    await admin.post('/api/certificates/templates', { ...tpl, language: 'BI', usesDesign: true }).expect(400);
    const t = (await admin.post('/api/certificates/templates', { ...tpl, language: 'BI', usesDesign: true, designIds: [d.id], titleEn: 'Certificate', bodyEn: '{student} completed {course}', courseEn: 'Math', category: 'COURSE' }).expect(201)).body;
    const [c] = (await admin.post('/api/certificates', { templateId: t.id, studentIds: [f.s1.id] }).expect(201)).body;
    expect(c).toMatchObject({ design: { border: { style: 'double' } }, extra: { language: 'BI', bodyEn: 'طالب1 أب اختبار completed Math' } });
    await admin.put(`/api/designs/${d.id}`, { kind: 'CERTIFICATE', name: 'أساسي', design: { ...design, border: { style: 'none' } } }).expect(200);
    expect((await p1.get(`/api/certificates?studentId=${f.s1.id}`).expect(200)).body[0].design.border.style).toBe('double');
    await p2.get(`/api/certificates?studentId=${f.s1.id}`).expect(403);

    const verify = async (serial: string) => (await request(app.getHttpServer()).get(`/api/public/certificates/${serial}`).expect(200)).body;
    expect((await verify(c.serial)).state).toBe('VALID');
    const n = (await admin.post(`/api/certificates/${c.id}/reissue`, { reason: 'خطأ في الاسم', kind: 'CORRECTION' }).expect(200)).body;
    expect(await verify(c.serial)).toMatchObject({ valid: false, state: 'CORRECTED' });
    expect((await verify(n.serial)).state).toBe('VALID');
    await admin.post(`/api/certificates/${n.id}/revoke`, { reason: 'إلغاء' }).expect(200);
    const pub = await verify(n.serial);
    expect(pub.state).toBe('REVOKED');
    expect(JSON.stringify(pub)).not.toMatch(/طالب1 أب اختبار|إلغاء|design/);
    // قالب قديم يبقى على شكله
    const old = (await admin.post('/api/certificates/templates', tpl).expect(201)).body;
    const [o] = (await admin.post('/api/certificates', { templateId: old.id, studentIds: [f.s2.id] }).expect(201)).body;
    expect(o).toMatchObject({ design: null, extra: null });
  });

  it('shows control-centre numbers by permission and to the administration only', async () => {
    const r = (await admin.get('/api/center/summary').expect(200)).body;
    expect(r.rewards.granted).toBeGreaterThan(0);
    expect(r.lessons).toHaveProperty('replacements');
    await t1.get('/api/center/summary').expect(403);
    await p1.get('/api/center/summary').expect(403);
    await admin.put(`/api/users/${f.admin2.id}/permissions`, { overrides: [{ permission: 'finance.view', granted: false }] }).expect(200);
    expect((await admin.get('/api/center/summary').expect(200)).body.finance).toBeNull();
    await admin.get(`/api/credits/students/${f.s1.id}`).expect(403);
  });
});
