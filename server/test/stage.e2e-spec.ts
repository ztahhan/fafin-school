import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { launchStage } from '../src/core/launch';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

/** مرحلة الإطلاق على قاعدة فيها طلاب، ثم التسجيل والأسعار وإثبات الدفع والمصروفات والعقود وحصص الأرباح فوقها */
describe('Building stage: grades, registration, prices and accounting (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, boss: C, t1: C, p1: C, p2: C;
  const t = todayIso(), DAY = 86_400_000;
  const plus = (n: number) => new Date(+new Date(t) + n * DAY).toISOString().slice(0, 10);
  let oldStudent: string, plain: string;
  let subject: Record<string, string>;
  const S = (...codes: string[]) => codes.map((c) => subject[c]);
  const tokens = new Map<C, string>();
  const enter = async (u: string) => { const token = await login(app, u), c = client(app, token); tokens.set(c, token); return c; };
  const upload = async (c: C) => (await request(app.getHttpServer()).post('/api/files').set('Authorization', `Bearer ${tokens.get(c)}`).attach('file', PNG, { filename: 'proof.png', contentType: 'image/png' }).expect(201)).body.id as string;

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    // كما في الإنتاج: مجموعة بلا اسم فيها طالب
    const first = await prisma.gradeLevel.findFirstOrThrow({ where: { learningLevel: { age: 6 } } });
    plain = (await prisma.section.create({ data: { yearId: f.year.id, gradeLevelId: first.id, capacity: 200 } })).id;
    oldStudent = (await prisma.student.create({ data: { studentNumber: 'OLD1', firstName: 'قديم', fatherName: 'أب', lastName: 'اختبار', fullName: 'قديم أب اختبار', gender: 'FEMALE', birthDate: new Date('2020-03-01'), enrollments: { create: { yearId: f.year.id, sectionId: plain } } } })).id;
    await prisma.$transaction(launchStage, { timeout: 120_000 });
    subject = Object.fromEntries((await prisma.subject.findMany()).map((s) => [s.code, s.id]));
    await prisma.user.update({ where: { username: 'teacher1' }, data: { phone: '+40700000009' } });
    await prisma.user.create({ data: { username: 'boss', role: 'ADMIN', adminRole: 'SUPER', fullName: 'المدير الأعلى', passwordHash: (await prisma.user.findUniqueOrThrow({ where: { username: 'admin2' } })).passwordHash } });
    [admin, boss, t1, p1, p2] = await Promise.all(['admin2', 'boss', 'teacher1', 'parent1', 'parent2'].map(enter));
  }, 120_000);
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  // ------------------------------------------------------------------ المرحلة والصفوف
  const grades = () => prisma.gradeLevel.findMany({ where: { learningLevel: { isOpen: true } }, orderBy: { number: 'asc' }, include: { learningLevel: { include: { stage: true } }, subjects: { include: { subject: true } }, sections: { where: { yearId: f.year.id }, orderBy: { startTime: 'asc' }, include: { subjects: true, enrollments: true } } } });
  it('opens four grades with two sections, a weekly plan and prices, without losing anyone', async () => {
    const g = await grades();
    expect(g.map((x) => [x.name, x.learningLevel!.age, x.learningLevel!.stage.name])).toEqual([['الصف الأول', 6, 'مرحلة بناء'], ['الصف الثاني', 7, 'مرحلة بناء'], ['الصف الثالث', 8, 'مرحلة بناء'], ['الصف الرابع', 9, 'مرحلة بناء']]);
    for (const x of g) {
      expect(Object.fromEntries(x.subjects.map((s) => [s.subject.code, s.weeklyPeriods]))).toEqual({ MATH: 3, AR: 3, EN: 2, QURAN: 2 });
      expect(x.subjects.every((s) => s.minutes === 45)).toBe(true);
      expect(x.sections.map((s) => [s.name, s.shift, s.startTime, s.capacity, s.subjects.length])).toEqual([['الصباحية', 'MORNING', '10:00', 6, 4], ['المسائية', 'EVENING', '15:00', 6, 4]]);
    }
    // الطالب القديم وشعبته بالمعرّفين نفسيهما
    expect(g[0].sections[0].id).toBe(plain);
    expect(g[0].sections[0].enrollments.map((e) => e.studentId)).toEqual([oldStudent]);
    expect(await prisma.enrollment.count()).toBe(4);
    const ages = await prisma.ageStage.findMany({ orderBy: { minAge: 'asc' } });
    expect(ages.map((s) => [s.minAge, s.maxAge])).toEqual([[4, 5], [6, 9], [10, 12]]);
    expect((await prisma.periodSlot.findMany({ orderBy: { number: 'asc' } })).map((p) => p.startTime)).toEqual(['10:00', '10:50', '11:40', '12:30', '15:00', '15:50', '16:40', '17:30']);
    expect(await prisma.plan.count({ where: { weeks: 1 } })).toBe(5);
  });

  it('runs once: later changes by the admin stay', async () => {
    await prisma.gradeLevel.updateMany({ data: { stage: 'DEVELOPMENT' }, where: { name: 'الصف الأول' } });
    await prisma.plan.updateMany({ where: { kind: 'BUNDLE' }, data: { description: 'عدّلته الإدارة' } });
    expect(await prisma.$transaction(launchStage)).toBeNull();
    expect(await prisma.plan.count({ where: { weeks: 1 } })).toBe(5);
    expect((await prisma.plan.findFirstOrThrow({ where: { kind: 'BUNDLE' } })).description).toBe('عدّلته الإدارة');
  });

  it('builds a section timetable inside its shift without clashes', async () => {
    const [g] = await grades(), evening = g.sections[1];
    const empty = await admin.post(`/api/timetable/section/${evening.id}/generate`, {}).expect(200);
    expect(empty.body.placed).toEqual([]);
    expect(empty.body.problems).toHaveLength(4);
    const ss = await prisma.sectionSubject.findMany({ where: { sectionId: { in: g.sections.map((s) => s.id) } } });
    await prisma.teachingAssignment.createMany({ data: ss.map((x) => ({ teacherId: x.subjectId === subject.MATH ? f.teacher1.id : f.teacher2.id, sectionSubjectId: x.id })) });
    const preview = await admin.post(`/api/timetable/section/${evening.id}/generate`, {}).expect(200);
    expect(preview.body).toMatchObject({ applied: false, problems: [] });
    expect(preview.body.placed).toHaveLength(10);
    expect(await prisma.timetableEntry.count({ where: { sectionId: evening.id } })).toBe(0);
    expect(preview.body.placed.every((x: { periodNo: number }) => x.periodNo >= 5)).toBe(true);
    // المادة لا تتكرر في اليوم نفسه
    expect(new Set(preview.body.placed.map((x: { day: number; subject: string }) => `${x.day}|${x.subject}`)).size).toBe(10);
    await admin.post(`/api/timetable/section/${evening.id}/generate`, { apply: true }).expect(200);
    await admin.post(`/api/timetable/section/${plain}/generate`, { apply: true }).expect(200);
    const all = await prisma.timetableEntry.findMany({ where: { yearId: f.year.id } });
    expect(all).toHaveLength(20);
    expect(new Set(all.map((e) => `${e.teacherId}|${e.day}|${e.periodNo}`)).size).toBe(20);
    expect((await admin.post(`/api/timetable/section/${evening.id}/generate`, { apply: true }).expect(200)).body.placed).toEqual([]);
    await t1.post(`/api/timetable/section/${evening.id}/generate`, {}).expect(403);
  });

  it('takes the lesson length from the plan of the grade', async () => {
    const [g] = await grades();
    await prisma.gradeSubject.updateMany({ where: { gradeLevelId: g.id, subjectId: subject.MATH }, data: { minutes: 30 } });
    await admin.get(`/api/schedule?from=${t}&to=${plus(14)}`).expect(200);
    const rows = await prisma.scheduledLesson.findMany({ where: { sectionId: g.sections[1].id }, include: { sectionSubject: true } });
    expect(rows.length).toBeGreaterThan(5);
    for (const l of rows) expect((+l.endsAt - +l.startsAt) / 60_000).toBe(l.sectionSubject.subjectId === subject.MATH ? 30 : 45);
  });

  // ------------------------------------------------------------------ التسجيل والأسعار
  const student = (firstName: string, sectionId: string, birthDate = '2020-05-05', x: object = {}) => ({ firstName, fatherName: 'سامي', lastName: 'الحسن', gender: 'MALE', birthDate, sectionId, ...x });
  let family: string, invoice: { id: string; number: string; totalMinor: number };
  it('registers student, parent, section, subjects and invoice in one step', async () => {
    const [g] = await grades(), sectionId = g.sections[1].id;
    const ask = await prisma.inquiry.create({ data: { guardianName: 'سامي', phone: '+963900000001', studentName: 'ليث', childAge: 6, subjectIds: S('MATH') } });
    const body = { inquiryId: ask.id, student: student('ليث', sectionId), guardian: { fullName: 'سامي الحسن', phone: '+963900000001', email: 'sami@example.com' }, subscription: { subjectIds: S('MATH', 'AR', 'EN', 'QURAN'), weeks: 4, startsOn: t } };
    const r = await admin.post('/api/registrations', body).expect(201);
    expect(r.body.credentials.tempPassword).toBeTruthy();
    // الباقة الكاملة أرخص من أربع مواد: 15 في الأسبوع بدل 20
    expect(r.body.invoice).toMatchObject({ totalMinor: 6000, currency: 'USD' });
    expect(r.body.left).toEqual([]);
    family = r.body.guardianId;
    invoice = r.body.invoice;
    expect(await prisma.inquiry.findUnique({ where: { id: ask.id } })).toMatchObject({ status: 'ENROLLED', studentId: r.body.student.id });
    expect(await prisma.notification.count({ where: { type: 'REGISTRATION', user: { guardian: { id: family } } } })).toBe(1);
    await admin.post('/api/registrations', body).expect(409);
    // ولي أمر بالهاتف نفسه، وبلا ولي أمر، وعمر لا يناسب
    const dup = await admin.post('/api/registrations', { student: student('أخ', sectionId), guardian: { fullName: 'سامي', phone: '+963900000001' } }).expect(409);
    expect(dup.body).toMatchObject({ code: 'DUPLICATE_GUARDIAN', details: { guardianId: family } });
    await admin.post('/api/registrations', { student: student('يتيم', sectionId) }).expect(400);
    const users = await prisma.user.count();
    expect((await admin.post('/api/registrations', { student: student('كبير', sectionId, '2012-01-01'), guardian: { fullName: 'آخر', phone: '+963900000002' } }).expect(409)).body.code).toBe('AGE_MISMATCH');
    expect(await prisma.user.count()).toBe(users);
    await t1.post('/api/registrations', body).expect(403);
    await p1.post('/api/registrations', body).expect(403);
  });

  const quote = async (d: object) => (await admin.post('/api/finance/pricing/quote', d).expect(200)).body;
  const site = async () => (await client(app).get('/api/public/site').expect(200)).body.pricing;
  it('prices subjects, the bundle and brothers, and caps stacked offers', async () => {
    expect(await quote({ subjectIds: S('MATH') })).toMatchObject({ subtotalMinor: 500, totalMinor: 500, siblingNo: 1 });
    expect(await quote({ subjectIds: S('MATH', 'AR', 'EN') })).toMatchObject({ subtotalMinor: 1500 });
    expect((await quote({ subjectIds: S('MATH', 'AR', 'EN', 'QURAN') })).items).toHaveLength(1);
    expect(await quote({ subjectIds: S('MATH'), weeks: 4, guardianId: family })).toMatchObject({ siblingNo: 2, discountMinor: 200, totalMinor: 1800 });
    expect(await quote({ subjectIds: S('MATH'), weeks: 4, siblingNo: 3 })).toMatchObject({ discountMinor: 300 });
    await admin.post('/api/finance/pricing/quote', { subjectIds: [] }).expect(400);
    // عرض 50% لا يُجمع: يؤخذ وحده لأنه الأنفع. ثم قابل للجمع: يقف عند الحد الأعلى
    const offer = (await admin.post('/api/finance/pricing/rules', { kind: 'OFFER', name: 'عرض اختبار', percent: 50, startsOn: t, endsOn: plus(5), stackable: false, isActive: true }).expect(201)).body;
    const alone = await quote({ subjectIds: S('MATH'), weeks: 4, guardianId: family });
    expect(alone.discounts.map((x: { kind: string }) => x.kind)).toEqual(['OFFER']);
    await admin.put(`/api/finance/pricing/rules/${offer.id}`, { kind: 'OFFER', name: 'عرض اختبار', percent: 50, startsOn: t, stackable: true, showOnSite: true, isActive: true }).expect(200);
    expect(await site()).toMatchObject({ offer: true });
    expect(await quote({ subjectIds: S('MATH'), weeks: 4, guardianId: family })).toMatchObject({ discountMinor: 1000, capped: true });
    // عرض منتهٍ لا يُطبق ولا يظهر في الموقع
    await admin.put(`/api/finance/pricing/rules/${offer.id}`, { kind: 'OFFER', name: 'عرض اختبار', percent: 50, startsOn: plus(-9), endsOn: plus(-1), showOnSite: true, isActive: true }).expect(200);
    expect(await quote({ subjectIds: S('MATH'), weeks: 4, guardianId: family })).toMatchObject({ discountMinor: 200 });
    expect(await site()).toMatchObject({ offer: false });
    await admin.post('/api/finance/pricing/rules', { kind: 'OFFER', name: 'خطأ', percent: 10, amountMinor: 10 }).expect(400);
    await t1.post('/api/finance/pricing/rules', { kind: 'OFFER', name: 'x', percent: 10 }).expect(403);
  });

  it('invoices the second child with the sibling discount and blocks overlapping subjects', async () => {
    const [, g] = await grades();
    const r = await admin.post('/api/registrations', { student: student('مها', g.sections[0].id, '2019-05-05', { gender: 'FEMALE' }), guardianId: family, subscription: { subjectIds: S('MATH', 'AR'), weeks: 2, startsOn: t } }).expect(201);
    expect(r.body.invoice.totalMinor).toBe(1800);
    expect(r.body.credentials).toBeNull();
    const saved = await prisma.invoice.findUniqueOrThrow({ where: { id: r.body.invoice.id } });
    expect(saved.discounts).toMatchObject([{ kind: 'SIBLING', percent: 10, amountMinor: 200 }]);
    await admin.post('/api/finance/subscriptions', { studentId: r.body.student.id, subjectIds: S('AR', 'EN'), startsOn: t }).expect(409);
    await admin.post('/api/finance/subscriptions', { studentId: r.body.student.id, subjectIds: S('EN'), startsOn: t }).expect(201);
  });

  // ------------------------------------------------------------------ إثبات الدفع
  let parent: C, account: string;
  it('takes a transfer proof from the parent and records exactly one payment', async () => {
    await prisma.user.updateMany({ where: { guardian: { id: family } }, data: { username: 'sami', passwordHash: (await prisma.user.findUniqueOrThrow({ where: { username: 'admin2' } })).passwordHash, mustChangePassword: false } });
    parent = await enter('sami');
    account = (await admin.post('/api/finance/accounts', { kind: 'SHAM_CASH', name: 'شام كاش', holder: 'حساب اختبار', number: 'TEST-CODE', instructions: 'حوّل ثم أرفق الصورة', qrId: await upload(admin) }).expect(201)).body.id;
    const seen = await parent.get('/api/finance/accounts').expect(200);
    expect(seen.body[0]).toMatchObject({ number: 'TEST-CODE' });
    await parent.get(`/api/files/${seen.body[0].qrId}`).expect(200);
    await t1.get('/api/finance/accounts').expect(403);

    const attachmentId = await upload(parent), proof = { accountId: account, amountMinor: 6000, paidOn: t, reference: 'TX1', attachmentId };
    await parent.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, amountMinor: 6001 }).expect(400);
    await parent.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, paidOn: plus(3) }).expect(400);
    await p1.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, attachmentId: await upload(p1) }).expect(404);
    const sent = await parent.post(`/api/finance/invoices/${invoice.id}/proof`, proof).expect(201);
    await parent.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, attachmentId: await upload(parent) }).expect(409);
    // صورة الإثبات لصاحبها وللمالية وحدهما
    await admin.get(`/api/files/${attachmentId}`).expect(200);
    await p1.get(`/api/files/${attachmentId}`).expect(403);
    await t1.get(`/api/files/${attachmentId}`).expect(403);
    await parent.post(`/api/finance/proofs/${sent.body.id}/approve`, {}).expect(403);

    await admin.post(`/api/finance/proofs/${sent.body.id}/reject`, { reason: 'الصورة غير واضحة' }).expect(200);
    await admin.post(`/api/finance/proofs/${sent.body.id}/approve`, {}).expect(409);
    const again = await parent.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, attachmentId: await upload(parent) }).expect(201);
    const two = await Promise.all([0, 1].map(() => admin.post(`/api/finance/proofs/${again.body.id}/approve`, {})));
    // ضغطتان معاً: دفعة واحدة مهما كان جواب الثانية
    expect(two.some((r) => r.status === 200) && two.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect(await prisma.payment.findMany({ where: { invoiceId: invoice.id } })).toMatchObject([{ amountMinor: 6000, method: 'TRANSFER', accountId: account }]);
    expect(await prisma.invoice.findUnique({ where: { id: invoice.id } })).toMatchObject({ status: 'PAID' });
    expect((await parent.get('/api/finance/my').expect(200)).body).toBeTruthy();
    await admin.del(`/api/finance/accounts/${account}`).expect(409);
    // فاتورة دُفعت كاملة: لا إثبات ثانٍ، ولا إلغاء بلا استرداد
    await parent.post(`/api/finance/invoices/${invoice.id}/proof`, { ...proof, attachmentId: await upload(parent) }).expect(400);
    await admin.post(`/api/finance/invoices/${invoice.id}/void`, { reason: 'تجربة' }).expect(400);
  });

  it('takes cash without a picture and records it only once the office confirms it', async () => {
    await admin.post('/api/finance/accounts', { kind: 'SHAM_CASH', name: 'بلا رقم' }).expect(400);
    const cash = (await admin.post('/api/finance/accounts', { kind: 'CASH', name: 'نقداً', number: 'يُهمل', instructions: 'سلّم المبلغ للإدارة' }).expect(201)).body;
    expect(cash).toMatchObject({ kind: 'CASH', number: '', qrId: null });
    const inv = await prisma.invoice.create({ data: { number: `CASH-${randomUUID().slice(0, 8)}`, guardianId: family, billTo: 'x', lines: [], currency: 'USD', subtotalMinor: 5000, totalMinor: 5000, issuedOn: new Date(t), dueOn: new Date(t) } });
    const body = { accountId: cash.id, amountMinor: 2000, paidOn: t, reference: 'أمانة السر' };
    // الصورة تبقى لازمة لكل طريقة غير النقد
    await parent.post(`/api/finance/invoices/${inv.id}/proof`, { ...body, accountId: account }).expect(400);
    await p1.post(`/api/finance/invoices/${inv.id}/proof`, body).expect(404);
    const sent = (await parent.post(`/api/finance/invoices/${inv.id}/proof`, body).expect(201)).body;
    await parent.post(`/api/finance/invoices/${inv.id}/proof`, body).expect(409);
    // الإشعار وحده لا يسجل مالاً
    expect(await prisma.payment.count({ where: { invoiceId: inv.id } })).toBe(0);
    expect((await parent.get('/api/finance/my').expect(200)).body.invoices.find((x: { id: string }) => x.id === inv.id).proof).toMatchObject({ status: 'PENDING', kind: 'CASH' });
    await parent.post(`/api/finance/proofs/${sent.id}/approve`, {}).expect(403);
    const two = await Promise.all([0, 1].map(() => admin.post(`/api/finance/proofs/${sent.id}/approve`, {})));
    expect(two.some((r) => r.status === 200) && two.every((r) => [200, 409].includes(r.status))).toBe(true);
    expect(await prisma.payment.findMany({ where: { invoiceId: inv.id } })).toMatchObject([{ amountMinor: 2000, method: 'CASH', accountId: cash.id }]);
    expect(await prisma.invoice.findUnique({ where: { id: inv.id } })).toMatchObject({ status: 'OPEN', paidMinor: 2000 });
    // أوقفته الإدارة: لا يظهر لولي الأمر ولا يُقبل
    await admin.put(`/api/finance/accounts/${cash.id}`, { kind: 'CASH', name: 'نقداً', isActive: false }).expect(200);
    expect((await parent.get('/api/finance/accounts').expect(200)).body.some((x: { id: string }) => x.id === cash.id)).toBe(false);
    await parent.post(`/api/finance/invoices/${inv.id}/proof`, body).expect(400);
  });

  // ------------------------------------------------------------------ المصروفات وصافي الربح
  it('records expenses once and subtracts them from cash profit', async () => {
    const e = { requestId: randomUUID(), category: 'HOSTING', title: 'استضافة', amountMinor: 1000, spentOn: t };
    const two = await Promise.all([admin.post('/api/finance/expenses', e), admin.post('/api/finance/expenses', e)]);
    expect(two.map((r) => r.status)).toEqual([201, 201]);
    expect(await prisma.expense.count()).toBe(1);
    const extra = await admin.post('/api/finance/expenses', { ...e, requestId: randomUUID(), title: 'خطأ', amountMinor: 700 }).expect(201);
    await admin.post(`/api/finance/expenses/${extra.body.id}/void`, { reason: 'مكرر' }).expect(200);
    await admin.post(`/api/finance/expenses/${extra.body.id}/void`, { reason: 'مكرر' }).expect(409);
    const net = (await admin.get(`/api/finance/net?from=${t}&to=${t}`).expect(200)).body;
    expect(net).toMatchObject({ collectedMinor: 8000, refundedMinor: 0, expensesMinor: 1000, payrollMinor: 0, netMinor: 7000, byCategory: { HOSTING: 1000 } });
    expect(net.days).toEqual([{ date: t, collectedMinor: 8000, costMinor: 1000 }]);
    await t1.post('/api/finance/expenses', e).expect(403);
    await p1.get(`/api/finance/net?from=${t}&to=${t}`).expect(403);
  });

  // ------------------------------------------------------------------ العقود والرواتب
  it('activates a contract into a pay agreement and keeps its history', async () => {
    const [g] = await grades();
    const month = t.slice(0, 8) + '01';
    const c = { teacherId: f.teacher1.id, title: 'عقد تدريس', startsOn: month, endsOn: plus(20), payModel: 'MIXED', monthlyMinor: 3100, rateMinor: 500, rateUnit: 'PER_LESSON', subjectIds: S('MATH'), sectionIds: [g.sections[0].id], fileId: await upload(admin) };
    await admin.post('/api/contracts', { ...c, rateMinor: 0, fileId: null }).expect(400);
    const made = (await admin.post('/api/contracts', c).expect(201)).body;
    expect(made).toMatchObject({ status: 'DRAFT', state: 'DRAFT' });
    expect((await t1.get('/api/contracts').expect(200)).body).toHaveLength(0);
    const two = await Promise.all([0, 1].map(() => admin.post(`/api/contracts/${made.id}/activate`)));
    expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.compensationAgreement.findMany({ where: { contractId: made.id } })).toMatchObject([{ model: 'PER_LESSON', rateMinor: 500, monthlyMinor: 3100 }]);
    await admin.put(`/api/contracts/${made.id}`, { ...c, fileId: undefined, rateMinor: 900 }).expect(409);
    await admin.put(`/api/contracts/${made.id}`, { ...c, fileId: undefined, terms: 'بند جديد' }).expect(200);
    await admin.del(`/api/contracts/${made.id}`).expect(409);
    const own = (await t1.get('/api/contracts').expect(200)).body;
    expect(own).toHaveLength(1);
    await t1.get(`/api/files/${made.fileId}`).expect(200);
    await p1.get(`/api/files/${made.fileId}`).expect(403);
    await t1.get(`/api/contracts/${made.id}`).expect(403);
    expect((await admin.get(`/api/contracts/${made.id}`).expect(200)).body.history.map((h: { action: string }) => h.action)).toEqual(['CONTRACT_UPDATED', 'CONTRACT_ACTIVATED', 'CONTRACT_CREATED']);
    // العقد ينتهي قريباً: تنبيه واحد
    const jobs = app.get((await import('../src/modules/finance/contracts.service')).ContractsService);
    expect(await jobs.remindExpiring()).toBe(1);
    expect(await jobs.remindExpiring()).toBe(0);
    const [y, m] = t.split('-').map(Number), run = (await admin.post('/api/payroll/runs', { year: y, month: m }).expect(200)).body;
    const item = run.items.find((i: { teacher: { id: string } }) => i.teacher.id === f.teacher1.id);
    expect(item.details.parts.map((x: { model: string }) => x.model)).toEqual(['MONTHLY', 'PER_LESSON']);
    expect(item.baseMinor).toBeGreaterThan(0);
    const ended = (await admin.post(`/api/contracts/${made.id}/end`, { endsOn: t, reason: 'باتفاق الطرفين' }).expect(200)).body;
    expect(ended.endsOn.slice(0, 10)).toBe(t);
    expect((await prisma.compensationAgreement.findFirstOrThrow({ where: { contractId: made.id } })).endsOn!.toISOString().slice(0, 10)).toBe(t);
  });

  it('signs a frozen contract electronically by both parties', async () => {
    const c = { teacherId: f.teacher1.id, title: 'عقد للتوقيع', startsOn: plus(60), endsOn: plus(90), payModel: 'PER_HOUR', rateMinor: 700, terms: 'بند أول', subjectIds: S('MATH') };
    const path = 'M10 20' + 'L30.5 40'.repeat(8), id = (await admin.post('/api/contracts', c).expect(201)).body.id as string;
    await t1.post(`/api/contracts/${id}/send`).expect(403);
    const sent = await Promise.all([0, 1].map(() => admin.post(`/api/contracts/${id}/send`)));
    expect(sent.map((r) => r.status).sort()).toEqual([200, 409]);
    const seen = async () => (await t1.get('/api/contracts').expect(200)).body.find((x: { id: string }) => x.id === id);
    let v = await seen();
    expect(v.signing).toMatchObject({ complete: false, intact: true, signatures: [], content: { terms: 'بند أول', rateMinor: 700, subjects: [expect.any(String)] } });
    // تعديل قبل أي توقيع يسقط الطلب، والنص القديم لا يُوقّع
    await admin.put(`/api/contracts/${id}`, { ...c, terms: 'بند معدل' }).expect(200);
    expect(await seen()).toBeUndefined();
    await admin.post(`/api/contracts/${id}/send`).expect(200);
    const old = v.signing.hash;
    v = await seen();
    const sign = { hash: v.signing.hash, name: 'معلم أول', path, agree: true };
    await t1.post(`/api/contracts/${id}/sign`, { ...sign, hash: old }).expect(409);
    await t1.post(`/api/contracts/${id}/sign`, { ...sign, agree: false }).expect(400);
    await t1.post(`/api/contracts/${id}/sign`, { ...sign, path: 'M10 20<script>alert(1)</script>' + '0'.repeat(40) }).expect(400);
    await p1.post(`/api/contracts/${id}/sign`, sign).expect(403);
    await admin.post(`/api/contracts/${id}/activate`).expect(409);
    // كلمة المرور شرط: جلسة قديمة تُسأل عنها
    await prisma.userSession.updateMany({ data: { elevatedUntil: null } });
    expect((await t1.post(`/api/contracts/${id}/sign`, sign).expect(403)).body.code).toBe('PASSWORD_REQUIRED');
    await prisma.userSession.updateMany({ data: { elevatedUntil: new Date(Date.now() + 600_000) } });
    const two = await Promise.all([0, 1].map(() => t1.post(`/api/contracts/${id}/sign`, sign)));
    expect(two.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await seen()).signing.signatures[0]).not.toHaveProperty('ip');
    await t1.post(`/api/contracts/${id}/withdraw`, { reason: 'تراجعت' }).expect(409);
    await admin.put(`/api/contracts/${id}`, { ...c, terms: 'بند ثالث' }).expect(409);
    // سحب الطلب يُبقي التوقيع الملغى في السجل، ولا تُحذف المسودة بعده
    await admin.post(`/api/contracts/${id}/withdraw`, { reason: 'تصحيح' }).expect(200);
    expect(await prisma.contractSignature.findMany({ where: { contractId: id } })).toMatchObject([{ party: 'TEACHER', voidReason: 'تصحيح' }]);
    await admin.del(`/api/contracts/${id}`).expect(409);
    await admin.post(`/api/contracts/${id}/send`).expect(200);
    await t1.post(`/api/contracts/${id}/withdraw`, { reason: 'أطلب تعديل المدة' }).expect(200);
    await admin.post(`/api/contracts/${id}/send`).expect(200);
    await t1.post(`/api/contracts/${id}/sign`, sign).expect(200);
    await admin.post(`/api/contracts/${id}/sign`, { ...sign, name: 'مدير المنصة' }).expect(400);
    const done = (await admin.post(`/api/contracts/${id}/sign`, { ...sign, path: undefined, name: 'مدير المنصة', title: 'مدير' }).expect(200)).body;
    expect(done.signing).toMatchObject({ complete: true, intact: true, signatures: [{ party: 'TEACHER', path }, { party: 'PLATFORM', path: null, title: 'مدير' }] });
    await admin.post(`/api/contracts/${id}/activate`).expect(200);
    await admin.post(`/api/contracts/${id}/withdraw`, { reason: 'متأخر' }).expect(409);
    // تلاعب بالنص المحفوظ يظهر
    await prisma.teacherContract.update({ where: { id }, data: { signContent: JSON.stringify({ ...done.signing.content, rateMinor: 1 }) } });
    expect((await admin.get(`/api/contracts/${id}`).expect(200)).body.signing.intact).toBe(false);
  });

  it('sells weekly, monthly and yearly plans for whole periods and shows the note on the site', async () => {
    const math = S('MATH')[0], plan = (d: object) => admin.post('/api/finance/plans', { name: 'باقة مدة', months: 1, kind: 'SUBJECT', subjectIds: [math], showOnSite: true, isActive: true, ...d });
    const month = (await plan({ priceMinor: 1801, period: 'MONTH', note: 'وفّر 10%', noteEn: 'Save 10%' }).expect(201)).body;
    expect(month).toMatchObject({ weeks: 4, months: 1, period: 'MONTH', note: 'وفّر 10%' });
    // سعر الشهر لا يسري على أسبوع أو ستة، ويسري على شهرين بلا فرق تقريب
    expect(await quote({ subjectIds: [math], siblingNo: 1 })).toMatchObject({ subtotalMinor: 500 });
    expect(await quote({ subjectIds: [math], weeks: 6, siblingNo: 1 })).toMatchObject({ subtotalMinor: 3000 });
    expect(await quote({ subjectIds: [math], weeks: 4, siblingNo: 1 })).toMatchObject({ subtotalMinor: 1801 });
    expect(await quote({ planId: month.id, siblingNo: 1 })).toMatchObject({ weeks: 4, subtotalMinor: 1801 });
    expect(await quote({ planId: month.id, weeks: 8, siblingNo: 1 })).toMatchObject({ subtotalMinor: 3602 });
    await admin.post('/api/finance/pricing/quote', { planId: month.id, weeks: 5 }).expect(400);
    const year = (await plan({ priceMinor: 20000, period: 'YEAR', kind: 'BUNDLE', subjectIds: S('MATH', 'AR') }).expect(201)).body;
    expect(year).toMatchObject({ weeks: 52, months: 12, period: 'YEAR' });
    expect(await quote({ planId: year.id, siblingNo: 1 })).toMatchObject({ weeks: 52, subtotalMinor: 20000 });
    // إصدار أقدم يرسل الأشهر وحدها: باقة شهرية لا خطأ
    const old = (await plan({ priceMinor: 9900, months: 3, weeks: null }).expect(201)).body;
    expect(old).toMatchObject({ weeks: 12, period: 'MONTH' });
    await plan({ priceMinor: 100, period: 'WEEK' }).expect(400);
    await plan({ priceMinor: 100, period: 'MONTH', note: 'ط'.repeat(61) }).expect(400);
    // الموقع العام يعرف المواد وحدها: لا سعر ولا نسبة خصم
    const shown = await site();
    expect(shown.subjects.map((x: { id: string }) => x.id)).toContain(math);
    expect(JSON.stringify(shown)).not.toMatch(/Minor|percent|1801|%/);
    expect((await admin.put(`/api/finance/plans/${month.id}`, { name: 'باقة مدة', months: 1, priceMinor: 1801, period: 'MONTH', kind: 'SUBJECT', subjectIds: [math], note: '' }).expect(200)).body.note).toBeNull();
    for (const p of [month, year, old]) await admin.del(`/api/finance/plans/${p.id}`).expect(200);
  });

  it('turns an accepted application into one account and fills the contract from it', async () => {
    const make = (x: object = {}) => prisma.teacherApplication.create({ data: { fullName: 'سلمى الخطيب', phone: '+40711222333', email: `${randomUUID().slice(0, 8)}@example.com`, specialty: 'رياضيات', experienceYears: 4, ...x } });
    const a = await make(), body = { fullName: a.fullName, phone: a.phone, email: a.email, specialization: a.specialty, experienceYears: 4, subjectIds: S('MATH'), employmentStatus: 'PART_TIME', applicationId: a.id };
    // الطلب غير المقبول لا ينشئ حساباً، ولا يبقى حساب بلا طلبه
    await admin.post('/api/teachers', body).expect(400);
    expect(await prisma.user.count({ where: { email: a.email } })).toBe(0);
    await prisma.teacherApplication.update({ where: { id: a.id }, data: { status: 'ENROLLED' } });
    const two = await Promise.all([0, 1].map(() => admin.post('/api/teachers', body)));
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.user.count({ where: { email: a.email } })).toBe(1);
    const teacherId = two.find((r) => r.status === 201)!.body.teacher.id as string;
    const find = async (id: string) => (await admin.get('/api/applications?status=ENROLLED').expect(200)).body.items.find((x: { id: string }) => x.id === id);
    expect(await find(a.id)).toMatchObject({ account: { teacherId, role: 'TEACHER', contract: null }, match: null });
    // بيانات العقد تأتي من ملفه، والعقد المجمّد يحملها
    const d = (await admin.get(`/api/contracts/draft?teacherId=${teacherId}`).expect(200)).body;
    expect(d).toMatchObject({ teacher: { fullName: a.fullName, phone: a.phone, email: a.email, specialization: 'رياضيات', experienceYears: 4 }, startsOn: t, subjectIds: S('MATH'), sectionIds: [], pay: null, active: null });
    await t1.get(`/api/contracts/draft?teacherId=${teacherId}`).expect(403);
    const c = (await admin.post('/api/contracts', { teacherId, title: 'عقد تدريس', startsOn: d.startsOn, payModel: 'PER_LESSON', rateMinor: 500, subjectIds: d.subjectIds }).expect(201)).body;
    expect((await admin.post(`/api/contracts/${c.id}/send`).expect(200)).body.signing.content.party).toEqual({ phone: a.phone, email: a.email, specialization: 'رياضيات', qualification: null, experienceYears: 4 });
    expect((await find(a.id)).account.contract).toMatchObject({ id: c.id, status: 'DRAFT' });
    expect((await admin.get(`/api/contracts/draft?teacherId=${teacherId}`).expect(200)).body.pay).toMatchObject({ payModel: 'PER_LESSON', rateMinor: 500 });
    // معلم أُضيف يدوياً: يُقترح حسابه بدل حساب ثانٍ
    const b = await make({ status: 'ENROLLED', email: null, phone: '+40711222444' });
    const t2 = await prisma.user.create({ data: { username: 'byhand', role: 'TEACHER', fullName: 'سلمى الخطيب', phone: b.phone, passwordHash: 'x', teacher: { create: {} } }, include: { teacher: true } });
    expect((await find(b.id)).match).toEqual({ teacherId: t2.teacher!.id, fullName: t2.fullName });
    await t1.post(`/api/applications/${b.id}/link`, { teacherId: t2.teacher!.id }).expect(403);
    await admin.post(`/api/applications/${b.id}/link`, { teacherId }).expect(409);
    await admin.post(`/api/applications/${b.id}/link`, { teacherId: t2.teacher!.id }).expect(200);
    await admin.post(`/api/applications/${b.id}/link`, { teacherId: t2.teacher!.id }).expect(409);
    // وظيفة إدارية من طلب مقبول
    const h = await make({ status: 'ENROLLED', phone: '+40711222555' });
    const made = (await boss.post('/api/users', { fullName: h.fullName, email: h.email, adminRole: 'SUPPORT', applicationId: h.id }).expect(201)).body;
    expect(await find(h.id)).toMatchObject({ account: { id: made.user.id, role: 'ADMIN', adminRole: 'SUPPORT', teacherId: null } });
    await boss.post('/api/users', { fullName: h.fullName, adminRole: 'SUPPORT', applicationId: h.id }).expect(409);
  });

  // ------------------------------------------------------------------ حصص الأرباح
  it('shows indicators for the chosen period and by permission', async () => {
    const k = (await boss.get(`/api/dashboard/kpis?from=${t}&to=${t}`).expect(200)).body;
    expect(k.people).toMatchObject({ stages: 1, grades: 4, sections: 8 });
    const net = (await boss.get(`/api/finance/net?from=${t}&to=${t}`).expect(200)).body;
    expect(k.finance).toMatchObject({ revenueMinor: net.collectedMinor - net.refundedMinor, netMinor: net.netMinor });
    expect(k.finance.revenueMinor).toBeGreaterThan(0);
    expect((await boss.get('/api/dashboard/kpis?from=2026-09-01&to=2026-09-02').expect(200)).body.finance.revenueMinor).toBe(0);
    await boss.get(`/api/dashboard/kpis?from=${plus(2)}&to=${t}`).expect(400);
    await p1.get('/api/dashboard/kpis').expect(403);
    await prisma.user.create({ data: { username: 'hr', role: 'ADMIN', adminRole: 'HR', fullName: 'موارد', passwordHash: (await prisma.user.findUniqueOrThrow({ where: { username: 'admin2' } })).passwordHash } });
    const hr = (await (await enter('hr')).get('/api/dashboard/kpis').expect(200)).body;
    expect(hr.finance).toBeNull();
  });

  it('splits net profit by dated shares, freezes approved periods and pays once', async () => {
    const prev = new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 2, 1)), from = prev.toISOString().slice(0, 10), last = new Date(Date.UTC(prev.getUTCFullYear(), prev.getUTCMonth() + 1, 0));
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });
    await prisma.payment.create({ data: { requestId: randomUUID(), invoiceId: inv.id, kind: 'PAYMENT', method: 'CASH', amountMinor: 100_000, receivedOn: prev, recordedById: f.admin2.id } });
    await prisma.expense.create({ data: { requestId: randomUUID(), category: 'OTHER', title: 'مصروف', amountMinor: 40_000, currency: 'USD', spentOn: prev } });
    // النسب للمدير الأعلى وحده
    await admin.get('/api/profits').expect(403);
    await t1.get('/api/profits').expect(403);
    const add = (x: object) => boss.post('/api/profits/partners', { name: 'مؤسس', shareBp: 1250, startsOn: from, cadence: 'MONTHLY', ...x });
    const a = (await add({}).expect(201)).body;
    const half = new Date(+prev + 15 * DAY).toISOString().slice(0, 10);
    await add({ name: 'مؤسس ثانٍ', shareBp: 2000, startsOn: half, teacherId: f.teacher2.id }).expect(201);
    await add({ name: 'زيادة', shareBp: 7000 }).expect(400);
    const p = (await boss.post('/api/profits/periods', { cadence: 'MONTHLY', from }).expect(200)).body, days = last.getUTCDate();
    expect(p.netMinor).toBe(60_000);
    const by = Object.fromEntries(p.shares.map((s: { name: string; amountMinor: number }) => [s.name, s.amountMinor]));
    expect(by).toEqual({ مؤسس: 7500, 'مؤسس ثانٍ': Math.floor((60_000 * 2000 * (days - 15)) / (10_000 * days)) });
    let share = p.shares.find((s: { name: string }) => s.name === 'مؤسس').id;
    const pay = (amountMinor: number, requestId = randomUUID()) => boss.post(`/api/profits/shares/${share}/pay`, { requestId, amountMinor, paidOn: t });
    await pay(100).expect(400); // قبل الاعتماد
    // مصروف جديد يغيّر الصافي: المسودة تُعاد قبل الاعتماد
    await prisma.expense.create({ data: { requestId: randomUUID(), category: 'OTHER', title: 'متأخر', amountMinor: 10_000, currency: 'USD', spentOn: prev } });
    await boss.post(`/api/profits/periods/${p.id}/approve`).expect(409);
    const ok = (await boss.post(`/api/profits/periods/${p.id}/approve`).expect(200)).body;
    expect(ok).toMatchObject({ status: 'APPROVED', netMinor: 50_000 });
    share = ok.shares.find((s: { name: string }) => s.name === 'مؤسس').id;
    await boss.post('/api/profits/periods', { cadence: 'MONTHLY', from }).expect(409);
    await boss.put(`/api/profits/partners/${a.id}`, { name: 'مؤسس', shareBp: 3000, startsOn: from, cadence: 'MONTHLY' }).expect(409);
    await admin.post('/api/finance/expenses', { requestId: randomUUID(), category: 'OTHER', title: 'بعد الإقفال', amountMinor: 5, spentOn: from }).expect(409);
    const key = randomUUID();
    await pay(6000, key).expect(200);
    await pay(6000, key).expect(200);
    await pay(1000).expect(400);
    const mine = (await boss.get('/api/profits').expect(200)).body.partners.find((x: { id: string }) => x.id === a.id);
    expect(mine).toMatchObject({ earnedMinor: 6250, paidMinor: 6000, dueMinor: 250 });
    await boss.post('/api/profits/periods', { cadence: 'MONTHLY', from: t.slice(0, 8) + '01' }).expect(400); // لم تنته
    await boss.post('/api/profits/periods', { cadence: 'QUARTERLY', from: '2026-02-01' }).expect(400);
  });

  it('keeps other families away from everything new', async () => {
    const mine = (await p2.get('/api/finance/my').expect(200)).body;
    expect(JSON.stringify(mine)).not.toContain(invoice.number);
    for (const u of ['finance/proofs', 'finance/expenses', 'finance/pricing/rules', 'profits']) for (const c of [p1, t1]) await c.get(`/api/${u}`).expect(403);
    await p1.get('/api/contracts').expect(403);
  });
});
