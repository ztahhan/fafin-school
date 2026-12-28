import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { addMonths } from '../src/modules/finance/finance.service';
import { toDateOnly, today } from '../src/common/utils';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

describe('Finance, marketing and payroll (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, p1: C, p2: C;
  let plan: string;
  const t = todayIso();
  const pay = (id: string, amountMinor: number, x: object = {}) => admin.post(`/api/finance/invoices/${id}/pay`, { requestId: randomUUID(), amountMinor, method: 'CASH', receivedOn: t, ...x });

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    await prisma.user.update({ where: { id: f.parent1.userId }, data: { phone: '+40700000001' } });
    await prisma.user.update({ where: { id: f.parent2.userId }, data: { phone: '+40700000002' } });
    admin = client(app, await login(app, 'admin2'));
    t1 = client(app, await login(app, 'teacher1'));
    p1 = client(app, await login(app, 'parent1'));
    p2 = client(app, await login(app, 'parent2'));
    plan = (await admin.post('/api/finance/plans', { name: 'باقة شهرية', priceMinor: 10_000, months: 1 }).expect(201)).body.id;
  }, 60_000);
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('adds calendar months without skipping short ones', () => {
    expect(addMonths(toDateOnly('2027-01-31'), 1).toISOString().slice(0, 10)).toBe('2027-02-28');
    expect(addMonths(toDateOnly('2026-12-15'), 1).toISOString().slice(0, 10)).toBe('2027-01-15');
  });

  it('keeps finance, marketing and payroll away from teachers and parents', async () => {
    for (const c of [t1, p1]) for (const u of ['finance/plans', 'finance/invoices', 'finance/subscriptions', `finance/report?from=${t}&to=${t}`, 'marketing/codes', 'marketing/referrals', 'payroll/runs', 'payroll/agreements']) await c.get(`/api/${u}`).expect(403);
    await p1.post('/api/finance/subscriptions', { studentId: f.s1.id, planId: plan, startsOn: t }).expect(403);
  });

  let inv: { id: string; number: string; totalMinor: number };
  it('issues one numbered invoice per subscription and activates it only when paid in full', async () => {
    const two = await Promise.all([0, 1].map(() => admin.post('/api/finance/subscriptions', { studentId: f.s1.id, planId: plan, startsOn: t })));
    expect(two.map((r) => r.status).sort()).toEqual([201, 409]);
    inv = two.find((r) => r.status === 201)!.body;
    expect(inv.number).toMatch(/^HARF-\d{4}-\d{5}$/);
    const state = async () => (await admin.get('/api/finance/subscriptions').expect(200)).body.items[0].state;
    expect(await state()).toBe('PENDING');
    await pay(inv.id, 10_001).expect(400);
    await pay(inv.id, 4_000, { failed: true }).expect(200);
    const requestId = randomUUID();
    await pay(inv.id, 4_000, { requestId }).expect(200);
    const again = await pay(inv.id, 4_000, { requestId }).expect(200);
    expect(again.body).toMatchObject({ paidMinor: 4_000, dueMinor: 6_000, status: 'OPEN' });
    expect(await state()).toBe('PENDING');
    const race = await Promise.all([pay(inv.id, 6_000), pay(inv.id, 6_000)]);
    expect(race.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(await state()).toBe('ACTIVE');
    expect((await admin.get(`/api/finance/invoices/${inv.id}`).expect(200)).body).toMatchObject({ status: 'PAID', paidMinor: 10_000 });
  });

  it('shows each family only its own invoices', async () => {
    expect((await p1.get('/api/finance/my').expect(200)).body.invoices).toHaveLength(1);
    expect((await p2.get('/api/finance/my').expect(200)).body.invoices).toHaveLength(0);
    await p1.get(`/api/finance/invoices/${inv.id}`).expect(200);
    await p2.get(`/api/finance/invoices/${inv.id}`).expect(403);
    await t1.get(`/api/finance/invoices/${inv.id}`).expect(403);
    expect(await prisma.notification.count({ where: { userId: f.parent1.userId, type: { in: ['INVOICE', 'PAYMENT'] } } })).toBe(3);
  });

  it('never voids a paid invoice, and refunds no more than was paid', async () => {
    await admin.post(`/api/finance/invoices/${inv.id}/void`, { reason: 'خطأ' }).expect(400);
    const r = (n: number) => admin.post(`/api/finance/invoices/${inv.id}/refund`, { requestId: randomUUID(), amountMinor: n, method: 'CREDIT', receivedOn: t, note: 'تعويض' });
    await r(10_001).expect(400);
    expect((await r(3_000).expect(200)).body).toMatchObject({ refundedMinor: 3_000, status: 'PAID', creditMinor: 3_000 });
    await r(7_001).expect(400);
  });

  it('renews from the day after, once, and pays from credit only what the credit covers', async () => {
    const sub = (await admin.get('/api/finance/subscriptions').expect(200)).body.items[0];
    const next = (await admin.post(`/api/finance/subscriptions/${sub.id}/renew`, {}).expect(201)).body;
    await admin.post(`/api/finance/subscriptions/${sub.id}/renew`, {}).expect(409);
    expect(next.subscription.startsOn.slice(0, 10)).toBe(addMonths(toDateOnly(t), 1).toISOString().slice(0, 10));
    await pay(next.id, 3_001, { method: 'CREDIT' }).expect(400);
    expect((await pay(next.id, 3_000, { method: 'CREDIT' }).expect(200)).body).toMatchObject({ creditMinor: 0, dueMinor: 7_000 });
  });

  it('applies discount codes on the server with every limit', async () => {
    const mk = (d: object) => admin.post('/api/marketing/codes', d);
    await mk({ code: 'BOTH', percent: 10, amountMinor: 5 }).expect(400);
    await mk({ code: 'WELCOME', percent: 25, maxUses: 1, firstPaymentOnly: true }).expect(201);
    await mk({ code: 'welcome', percent: 10 }).expect(409);
    await mk({ code: 'OLD', percent: 10, endsOn: '2026-01-01' }).expect(201);
    const try1 = (code: string, guardianId = f.parent2.id) => admin.post('/api/finance/discount/check', { code, guardianId, planId: plan });
    expect((await try1('welcome').expect(200)).body).toEqual({ discountMinor: 2_500, totalMinor: 7_500 });
    await try1('OLD').expect(400);
    await try1('NOPE').expect(400);
    await try1('WELCOME', f.parent1.id).expect(400);
    const i = (await admin.post('/api/finance/subscriptions', { studentId: f.s3.id, planId: plan, startsOn: t, discountCode: 'WELCOME' }).expect(201)).body;
    expect(i).toMatchObject({ subtotalMinor: 10_000, discountMinor: 2_500, totalMinor: 7_500 });
    await try1('WELCOME').expect(400);
    // إلغاء الفاتورة يعيد الاستخدام ويلغي اشتراكها
    await admin.post(`/api/finance/invoices/${i.id}/void`, { reason: 'خطأ في الباقة' }).expect(200);
    await try1('WELCOME').expect(200);
    await pay(i.id, 100).expect(400);
  });

  it('rewards a referral only after real payment, never for oneself, and takes it back on refund', async () => {
    await admin.patch('/api/finance/settings', { referralEnabled: true, referralRewardMinor: 2_000, referralMinPaidMinor: 5_000 }).expect(200);
    const code = (await p1.get('/api/finance/my').expect(200)).body.referral.code as string;
    await admin.post('/api/marketing/referrals', { code, guardianId: f.parent1.id }).expect(400);
    await client(app).post('/api/public/inquiries', { guardianName: 'ولي', phone: '+40700000002', studentName: 'طالب', ref: code }).expect(200);
    const i = (await admin.post('/api/finance/subscriptions', { studentId: f.s3.id, planId: plan, startsOn: t }).expect(201)).body;
    expect((await admin.get('/api/marketing/referrals').expect(200)).body[0]).toMatchObject({ status: 'PENDING', referrer: { id: f.parent1.id } });
    await pay(i.id, 9_000).expect(200);
    const credit = async () => (await p1.get('/api/finance/my').expect(200)).body.creditMinor;
    expect(await credit()).toBe(0);
    await pay(i.id, 1_000).expect(200);
    expect(await credit()).toBe(2_000);
    const mine = (await p1.get('/api/finance/my').expect(200)).body.referral;
    expect(JSON.stringify(mine)).not.toContain('ولي أمر 3');
    await admin.post(`/api/finance/invoices/${i.id}/refund`, { requestId: randomUUID(), amountMinor: 8_000, method: 'CASH', receivedOn: t, note: 'انسحاب' }).expect(200);
    expect(await credit()).toBe(0);
    await admin.post('/api/marketing/referrals', { code, guardianId: f.parent2.id }).expect(409);
  });

  it('separates invoiced, collected and outstanding money', async () => {
    const r = (await admin.get(`/api/finance/report?from=${t}&to=${t}`).expect(200)).body;
    // فواتير: 100 + 100 تجديد + 100 لولي الأمر الثاني. نقد: 100 + 100 - 80 (السداد والاسترداد من الرصيد ليسا نقداً)
    expect(r).toMatchObject({ invoicedMinor: 30_000, collectedMinor: 12_000, refundedMinor: 8_000, outstandingMinor: 7_000, overdueMinor: 0, discountMinor: 0 });
    await admin.patch('/api/finance/settings', { currency: 'EUR' }).expect(400);
  });

  describe('payroll', () => {
    const now = today(), prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
    const y = prev.getUTCFullYear(), m = prev.getUTCMonth() + 1;
    const day = (d: number) => new Date(Date.UTC(y, m - 1, d));
    const ids: string[] = [];
    let run: string;
    const item = (r: { items: { teacher: { id: string } }[] }, id: string) => r.items.find((i) => i.teacher.id === id) as unknown as { id: string; baseMinor: number; totalMinor: number; dueMinor: number; details: { lessons: { outcome: string }[]; warnings: string[] } };

    beforeAll(async () => {
      for (const [i, status] of (['PRESENT', 'ABSENT', null, 'PRESENT'] as const).entries()) {
        const date = day(i + 2), startsAt = new Date(+date + 6 * 3600_000);
        const l = await prisma.scheduledLesson.create({ data: { yearId: f.year.id, sectionId: f.secA.id, sectionSubjectId: f.ssAMath.id, teacherId: f.teacher1.id, date, periodNo: 1, startsAt, endsAt: new Date(+startsAt + 45 * 60_000), status: i === 3 ? 'CANCELLED' : 'SCHEDULED' } });
        ids.push(l.id);
        if (status) await prisma.attendanceSession.create({ data: { sectionId: f.secA.id, date, periodNo: 1, records: { create: [{ studentId: f.s1.id, status }] } } });
      }
    });

    it('pays only verified lessons and prorates salaries', async () => {
      const add = (d: object) => admin.post('/api/payroll/agreements', d);
      await add({ teacherId: f.teacher1.id, model: 'PER_LESSON', effectiveFrom: day(1) }).expect(400);
      await add({ teacherId: f.teacher1.id, model: 'PER_LESSON', rateMinor: 1_000, effectiveFrom: day(1) }).expect(201);
      const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      await add({ teacherId: f.teacher2.id, model: 'MONTHLY', rateMinor: days * 100, effectiveFrom: day(11) }).expect(201);
      const r = (await admin.post('/api/payroll/runs', { year: y, month: m }).expect(200)).body;
      run = r.id;
      const a = item(r, f.teacher1.id);
      expect(a.details.lessons.map((l) => l.outcome)).toEqual(['COMPLETED', 'ALL_ABSENT', 'UNVERIFIED', 'CANCELLED']);
      expect(a.baseMinor).toBe(2_000);
      expect(a.details.warnings).toHaveLength(1);
      expect(item(r, f.teacher2.id).baseMinor).toBe((days - 10) * 100);
      const half = (await admin.put(`/api/payroll/lessons/${ids[2]}`, { percent: 50, note: 'نصف حصة' }).expect(200)).body;
      expect(item(half, f.teacher1.id).baseMinor).toBe(2_500);
    });

    it('freezes the approved month whatever changes later', async () => {
      let a = item((await admin.get(`/api/payroll/runs/${run}`).expect(200)).body, f.teacher1.id);
      await admin.post(`/api/payroll/items/${a.id}/pay`, { requestId: randomUUID(), amountMinor: 100, paidOn: t }).expect(400);
      await admin.post(`/api/payroll/items/${a.id}/adjust`, { amountMinor: -9_999, reason: 'خصم كبير' }).expect(400);
      await admin.post(`/api/payroll/items/${a.id}/adjust`, { amountMinor: 500, reason: 'مكافأة' }).expect(200);
      a = item((await admin.post(`/api/payroll/runs/${run}/approve`).expect(200)).body, f.teacher1.id);
      expect(a.totalMinor).toBe(3_000);
      await admin.post(`/api/payroll/runs/${run}/approve`).expect(409);
      await admin.post('/api/payroll/runs', { year: y, month: m }).expect(409);
      await admin.put(`/api/payroll/lessons/${ids[0]}`, { percent: 0 }).expect(400);
      await admin.post('/api/payroll/agreements', { teacherId: f.teacher1.id, model: 'PER_HOUR', rateMinor: 1, effectiveFrom: day(20) }).expect(400);
      await prisma.scheduledLesson.update({ where: { id: ids[0] }, data: { status: 'CANCELLED' } });
      expect(item((await admin.get(`/api/payroll/runs/${run}`).expect(200)).body, f.teacher1.id).totalMinor).toBe(3_000);
      const requestId = randomUUID();
      for (let i = 0; i < 2; i++) expect((await admin.post(`/api/payroll/items/${a.id}/pay`, { requestId, amountMinor: 1_000, paidOn: t }).expect(200)).body.dueMinor).toBe(2_000);
      await admin.post(`/api/payroll/items/${a.id}/pay`, { requestId: randomUUID(), amountMinor: 2_001, paidOn: t }).expect(400);
    });

    it('shows teachers their own earnings only when allowed', async () => {
      expect((await t1.get('/api/payroll/my').expect(200)).body).toEqual({ enabled: false, items: [] });
      await admin.patch('/api/finance/settings', { teachersSeeEarnings: true }).expect(200);
      const mine = (await t1.get('/api/payroll/my').expect(200)).body.items;
      expect(mine).toHaveLength(1);
      expect(mine[0].teacher.id).toBe(f.teacher1.id);
      await p1.get('/api/payroll/my').expect(403);
      await admin.post('/api/payroll/runs', { year: 2099, month: 1 }).expect(400);
    });
  });
});
