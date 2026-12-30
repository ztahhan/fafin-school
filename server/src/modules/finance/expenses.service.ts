import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ownFiles } from '../../core/attachments';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../common/auth-user';
import { paginate, toDateOnly, today } from '../../common/utils';
import { DAY, iso } from './finance.service';

export const EXPENSE_CATEGORIES = ['HOSTING', 'SOFTWARE', 'MARKETING', 'CONTENT', 'EQUIPMENT', 'FEES', 'OFFICE', 'TAX', 'OTHER'] as const;
export interface ExpenseInput { requestId: string; category: string; title: string; amountMinor: number; spentOn: string; vendor?: string; note?: string; receiptId?: string }

/** المصروفات وصافي الربح. تعريف صافي الربح هنا وحده، وتستعمله لوحة الإدارة والتقارير وحصص الأرباح */
@Injectable()
export class ExpensesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async list(q: { from?: string; to?: string; category?: string; page?: number; pageSize?: number }) {
    const p = paginate(q.page, q.pageSize);
    const where: Prisma.ExpenseWhereInput = { category: q.category, spentOn: q.from || q.to ? { gte: q.from ? toDateOnly(q.from) : undefined, lte: q.to ? toDateOnly(q.to) : undefined } : undefined };
    const [items, total, sum] = await Promise.all([
      this.prisma.expense.findMany({ where, include: { receipt: { select: { id: true, originalName: true, mimeType: true } } }, orderBy: [{ spentOn: 'desc' }, { createdAt: 'desc' }], skip: p.skip, take: p.take }),
      this.prisma.expense.count({ where }), this.prisma.expense.aggregate({ where: { ...where, voidedAt: null }, _sum: { amountMinor: true } }),
    ]);
    return { items, total, totalMinor: sum._sum.amountMinor ?? 0, page: p.page, pageSize: p.pageSize, categories: EXPENSE_CATEGORIES };
  }

  async add(user: AuthUser, d: ExpenseInput) {
    const spentOn = toDateOnly(d.spentOn);
    if (spentOn > today()) throw new BadRequestException('تاريخ المصروف في المستقبل');
    const done = await this.prisma.expense.findUnique({ where: { requestId: d.requestId } });
    if (done) return done;
    await this.assertOpen(spentOn);
    const s = await this.prisma.financeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (d.receiptId) await ownFiles(tx, user, [d.receiptId]);
        const e = await tx.expense.create({ data: { ...d, vendor: d.vendor || null, note: d.note || null, spentOn, currency: s.currency, recordedById: user.id } });
        await this.audit.log({ userId: user.id, action: 'EXPENSE_ADDED', entity: 'Expense', entityId: e.id, details: { title: d.title, amount: d.amountMinor, category: d.category, spentOn: d.spentOn } }, tx);
        return e;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.prisma.expense.findUniqueOrThrow({ where: { requestId: d.requestId } });
      throw e;
    }
  }

  async void(user: AuthUser, id: string, reason: string) {
    const e = await this.prisma.expense.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('المصروف غير موجود');
    await this.assertOpen(e.spentOn);
    const r = await this.prisma.expense.updateMany({ where: { id, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason, voidedById: user.id } });
    if (!r.count) throw new ConflictException('أُلغي هذا المصروف من قبل');
    await this.audit.log({ userId: user.id, action: 'EXPENSE_VOIDED', entity: 'Expense', entityId: id, details: { title: e.title, amount: e.amountMinor, reason } });
    return { message: 'أُلغي المصروف وبقي في السجل' };
  }

  /** مدة وُزعت أرباحها لا يتغير مصروفها */
  private async assertOpen(d: Date) {
    if (await this.prisma.profitPeriod.count({ where: { status: 'APPROVED', from: { lte: d }, to: { gte: d } } })) throw new ConflictException('اعتُمد توزيع أرباح هذه المدة، فلا تتغير مصروفاتها. سجّل المصروف بتاريخ لاحق');
  }

  /**
   * صافي الربح = المحصّل نقداً − المسترد − المصروفات − الرواتب المعتمدة − تكلفة الحملات.
   * السداد من رصيد الحساب ليس نقداً. وراتب الشهر يوزَّع على أيامه، فتصح التقارير اليومية والأسبوعية
   */
  async net(from: Date, to: Date, tx: Prisma.TransactionClient = this.prisma) {
    const [payments, expenses, campaigns, runs, agreements] = await Promise.all([
      tx.payment.findMany({ where: { kind: { not: 'FAILED' }, method: { not: 'CREDIT' }, receivedOn: { gte: from, lte: to } }, select: { kind: true, amountMinor: true, receivedOn: true } }),
      tx.expense.findMany({ where: { voidedAt: null, spentOn: { gte: from, lte: to } }, select: { amountMinor: true, category: true, spentOn: true } }),
      tx.campaign.findMany({ where: { startsOn: { gte: from, lte: to } }, select: { costMinor: true, startsOn: true } }),
      tx.payrollRun.findMany({ include: { items: { include: { adjustments: true } } } }),
      tx.compensationAgreement.findMany({ where: { effectiveFrom: { lte: to }, OR: [{ endsOn: null }, { endsOn: { gte: from } }] }, select: { effectiveFrom: true, endsOn: true } }),
    ]);
    const days = Math.round((+to - +from) / DAY) + 1, day = new Map<string, { date: string; collectedMinor: number; costMinor: number }>();
    for (let i = 0; i < days; i++) { const date = iso(new Date(+from + i * DAY)); day.set(date, { date, collectedMinor: 0, costMinor: 0 }); }
    let collectedMinor = 0, refundedMinor = 0, payrollMinor = 0;
    for (const p of payments) {
      if (p.kind === 'REFUND') refundedMinor += p.amountMinor; else collectedMinor += p.amountMinor;
      day.get(iso(p.receivedOn))!.collectedMinor += p.kind === 'REFUND' ? -p.amountMinor : p.amountMinor;
    }
    const byCategory: Record<string, number> = {};
    for (const e of expenses) { byCategory[e.category] = (byCategory[e.category] ?? 0) + e.amountMinor; day.get(iso(e.spentOn))!.costMinor += e.amountMinor; }
    for (const c of campaigns) day.get(iso(c.startsOn!))!.costMinor += c.costMinor;
    const pendingPayroll: string[] = [];
    for (let m = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); m <= to; m = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1))) {
      const end = new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 0)), run = runs.find((r) => r.year === m.getUTCFullYear() && r.month === m.getUTCMonth() + 1);
      if (run?.status !== 'APPROVED') {
        if (run || agreements.some((a) => a.effectiveFrom <= end && (!a.endsOn || a.endsOn >= m))) pendingPayroll.push(iso(m).slice(0, 7));
        continue;
      }
      const total = run.items.reduce((a, i) => a + i.baseMinor + i.adjustments.reduce((b, x) => b + x.amountMinor, 0), 0);
      const a = m > from ? m : from, b = end < to ? end : to, inside = Math.round((+b - +a) / DAY) + 1;
      payrollMinor += Math.round((total * inside) / end.getUTCDate());
      for (let t = +a; t <= +b; t += DAY) day.get(iso(new Date(t)))!.costMinor += total / end.getUTCDate();
    }
    const expensesMinor = expenses.reduce((a, e) => a + e.amountMinor, 0), campaignsMinor = campaigns.reduce((a, c) => a + c.costMinor, 0);
    return {
      from: iso(from), to: iso(to), collectedMinor, refundedMinor, expensesMinor, payrollMinor, campaignsMinor, netMinor: collectedMinor - refundedMinor - expensesMinor - payrollMinor - campaignsMinor, byCategory, pendingPayroll,
      days: [...day.values()].map((x) => ({ ...x, costMinor: Math.round(x.costMinor) })),
    };
  }
  report(from: string, to: string) {
    const a = toDateOnly(from), b = toDateOnly(to);
    if (b < a) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (+b - +a > 400 * DAY) throw new BadRequestException('اختر مدة لا تزيد على سنة');
    return this.net(a, b);
  }
}
