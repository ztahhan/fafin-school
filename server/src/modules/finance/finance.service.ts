import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentMethod, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { paginate, toDateOnly, today } from '../../common/utils';
import { MarketingService } from './marketing.service';
import { Discount, PricingService } from './pricing.service';

type Tx = Prisma.TransactionClient;
export const DAY = 86_400_000;
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const money = (minor: number, currency: string) => `${(minor / 100).toFixed(2)} ${currency}`;
/** الشهر نفسه في اليوم نفسه، أو آخر الشهر إن كان أقصر (31 كانون الثاني + شهر = 28 شباط) */
export function addMonths(d: Date, n: number) {
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last)));
}
const invoiceInclude = {
  payments: { orderBy: { createdAt: 'asc' }, include: { account: { select: { kind: true, name: true } } } },
  proofs: { orderBy: { createdAt: 'desc' }, select: { id: true, status: true, amountMinor: true, paidOn: true, reference: true, rejectReason: true, createdAt: true, attachmentId: true, account: { select: { name: true, kind: true } } } },
  redemption: { include: { code: { select: { code: true } } } },
  subscription: { include: { plan: { select: { name: true } }, student: { select: { id: true, fullName: true } } } },
  guardian: { include: { user: { select: { id: true, fullName: true, phone: true, email: true } } } },
} satisfies Prisma.InvoiceInclude;
const subInclude = {
  plan: { select: { id: true, name: true, months: true, weeks: true, period: true, kind: true, priceMinor: true, isActive: true } },
  student: { select: { id: true, fullName: true } },
  guardian: { select: { id: true, user: { select: { fullName: true } } } },
  invoices: { select: { id: true, number: true, status: true, totalMinor: true, paidMinor: true }, orderBy: { createdAt: 'desc' } },
  renewal: { select: { id: true } },
} satisfies Prisma.SubscriptionInclude;

@Injectable()
export class FinanceService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private marketing: MarketingService, private pricing: PricingService) {}

  settings(tx: Tx = this.prisma) {
    return tx.financeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  async updateSettings(user: AuthUser, dto: Prisma.FinanceSettingsUpdateInput) {
    const before = await this.settings();
    if (dto.currency && dto.currency !== before.currency && (await this.prisma.invoice.count())) throw new BadRequestException('لا يمكن تغيير العملة بعد إصدار فواتير بها');
    const s = await this.prisma.financeSettings.update({ where: { id: 1 }, data: dto });
    await this.audit.log({ userId: user.id, action: 'FINANCE_SETTINGS_UPDATED', entity: 'FinanceSettings', details: { ...dto } });
    return s;
  }

  // ------------------------------------------------------------ الباقات
  plans() {
    return this.prisma.plan.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: { _count: { select: { subscriptions: true } } } });
  }
  async savePlan(user: AuthUser, id: string | null, dto: { name: string; description?: string; priceMinor: number; months: number; isActive?: boolean; sortOrder?: number; playProductId?: string; lessonCredits?: number | null; creditPeriod?: string; creditKinds?: string[]; creditRules?: object; weeks?: number | null; kind?: string; subjectIds?: string[]; gradeLevelIds?: string[]; showOnSite?: boolean; period?: string; note?: string; noteEn?: string }) {
    if (dto.kind === 'SUBJECT' && dto.subjectIds?.length !== 1) throw new BadRequestException('باقة المادة الواحدة لها مادة واحدة');
    if (dto.kind === 'BUNDLE' && (dto.subjectIds?.length ?? 0) < 2) throw new BadRequestException('اختر مادتين أو أكثر للباقة');
    // باقة مواد أُرسلت بالأشهر وحدها (من إصدار أقدم) هي باقة شهرية
    const period = dto.period ?? (dto.weeks ? 'WEEK' : dto.kind === 'SUBJECT' || dto.kind === 'BUNDLE' ? 'MONTH' : undefined);
    if (period === 'MONTH' && dto.months > 12) throw new BadRequestException('الباقة الشهرية حتى 12 شهراً');
    if (period === 'WEEK' && !dto.weeks) throw new BadRequestException('حدد عدد أسابيع السعر');
    const span = period === 'MONTH' ? { weeks: dto.months * 4 } : period === 'YEAR' ? { weeks: 52, months: 12 } : {};
    const had = id ? (await this.prisma.plan.findUnique({ where: { id }, select: { creditsSince: true } }))?.creditsSince : null;
    const data = { ...dto, ...span, period, note: dto.note === undefined ? undefined : dto.note || null, noteEn: dto.noteEn === undefined ? undefined : dto.noteEn || null, creditRules: dto.creditRules && { ...dto.creditRules }, creditsSince: dto.lessonCredits ? (had ?? new Date()) : undefined, playProductId: dto.playProductId === undefined ? undefined : dto.playProductId || null };
    // السعر محفوظ داخل كل اشتراك وفاتورة، فتغييره هنا يخص الاشتراكات القادمة فقط
    const p = id ? await this.prisma.plan.update({ where: { id }, data }) : await this.prisma.plan.create({ data });
    await this.audit.log({ userId: user.id, action: 'PLAN_SAVED', entity: 'Plan', entityId: p.id, details: { ...dto } });
    return p;
  }
  async removePlan(user: AuthUser, id: string) {
    if (await this.prisma.subscription.count({ where: { planId: id } })) throw new BadRequestException('للباقة اشتراكات مسجلة. أوقفها بدل حذفها');
    await this.prisma.plan.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'PLAN_DELETED', entity: 'Plan', entityId: id });
    return { message: 'تم حذف الباقة' };
  }

  // ------------------------------------------------------------ الاشتراكات
  private state(s: { status: string; startsOn: Date; endsOn: Date }) {
    if (s.status !== 'ACTIVE') return s.status;
    const t = today();
    return s.endsOn < t ? 'EXPIRED' : s.startsOn > t ? 'UPCOMING' : 'ACTIVE';
  }

  async subscriptions(q: { state?: string; search?: string; studentId?: string; guardianId?: string; page?: number; pageSize?: number }) {
    const t = today(), p = paginate(q.page, q.pageSize);
    const byState: Record<string, Prisma.SubscriptionWhereInput> = {
      PENDING: { status: 'PENDING' }, CANCELLED: { status: 'CANCELLED' }, EXPIRED: { status: 'ACTIVE', endsOn: { lt: t } },
      ACTIVE: { status: 'ACTIVE', startsOn: { lte: t }, endsOn: { gte: t } }, UPCOMING: { status: 'ACTIVE', startsOn: { gt: t } },
      ENDING: { status: 'ACTIVE', startsOn: { lte: t }, endsOn: { gte: t, lte: new Date(t.getTime() + 14 * DAY) } },
    };
    const where: Prisma.SubscriptionWhereInput = {
      ...(q.state ? byState[q.state] : {}), studentId: q.studentId, guardianId: q.guardianId,
      ...(q.search ? { OR: [{ student: { fullName: { contains: q.search, mode: 'insensitive' } } }, { guardian: { user: { fullName: { contains: q.search, mode: 'insensitive' } } } }] } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.subscription.findMany({ where, include: subInclude, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.subscription.count({ where }),
    ]);
    return { items: items.map((s) => ({ ...s, state: this.state(s) })), total, page: p.page, pageSize: p.pageSize };
  }

  async subscribe(user: AuthUser, dto: { studentId: string; planId?: string; subjectIds?: string[]; weeks?: number; startsOn: string; guardianId?: string; discountCode?: string }, renewedFromId?: string) {
    const inv = await this.prisma.$transaction((tx) => this.subscribeIn(tx, dto, renewedFromId));
    await this.subscribed(user, inv);
    return this.invoice(user, inv.id);
  }
  /** ما يلي حفظ الاشتراك: الإحالة والسجل والإشعار */
  async subscribed(user: AuthUser, inv: { id: string; number: string; guardianId: string; subscriptionId: string | null; totalMinor: number }) {
    await this.marketing.attribute(inv.guardianId);
    await this.audit.log({ userId: user.id, action: 'SUBSCRIPTION_CREATED', entity: 'Subscription', entityId: inv.subscriptionId, details: { invoice: inv.number, total: inv.totalMinor } });
    await this.announce(inv.id);
  }
  async subscribeIn(tx: Tx, dto: { studentId: string; planId?: string; subjectIds?: string[]; weeks?: number; startsOn: string; guardianId?: string; discountCode?: string }, renewedFromId?: string) {
    const link = await tx.studentGuardian.findFirst({ where: { studentId: dto.studentId, guardianId: dto.guardianId }, orderBy: { isPrimary: 'desc' } });
    if (!link) throw new BadRequestException('اربط الطالب بحساب ولي أمر أولاً');
    const startsOn = toDateOnly(dto.startsOn);
      // قفل الطالب: طلبان معاً لا ينشئان اشتراكين متداخلين
      await tx.$queryRaw`SELECT 1 FROM "Student" WHERE "id" = ${dto.studentId} FOR UPDATE`;
      if (!dto.planId && !dto.subjectIds?.length) throw new BadRequestException('اختر باقة أو مواد');
      const buyer = await this.pricing.buyer(tx, { studentId: dto.studentId, guardianId: link.guardianId });
      const { plan, plans, weeks, weeklyMinor, subjectIds, subtotalMinor } = await this.pricing.lines(tx, { ...dto, gradeLevelId: buyer.gradeLevelId });
      const endsOn = weeks ? new Date(+startsOn + (weeks * 7 - 1) * DAY) : new Date(addMonths(startsOn, plan.months).getTime() - DAY);
      // الباقة نفسها، أو مادة مشتركة بين اشتراكين في المدة نفسها
      if (await tx.subscription.count({ where: { studentId: dto.studentId, status: { not: 'CANCELLED' }, startsOn: { lte: endsOn }, endsOn: { gte: startsOn }, OR: [{ planId: plan.id, ...(plan.kind === 'CUSTOM' ? { subjectIds: { hasSome: subjectIds } } : {}) }, ...(subjectIds.length ? [{ subjectIds: { hasSome: subjectIds } }] : [])] } })) throw new ConflictException('للطالب اشتراك في هذه الباقة يتداخل مع هذه المدة');
      const priced = await this.pricing.discounts(tx, { buyer, planIds: plans.map((p) => p.id), subtotalMinor, code: dto.discountCode });
      if (priced.codeIgnored) throw new BadRequestException('الخصم الحالي أكبر من رمز الخصم ولا يُجمع معه. أكمل بلا رمز');
      const sub = await tx.subscription.create({ data: { studentId: dto.studentId, guardianId: link.guardianId, planId: plan.id, priceMinor: subtotalMinor, startsOn, endsOn, renewedFromId, weeks, subjectIds, weeklyMinor }, include: { student: true } });
      const span = `${sub.student.fullName} (${iso(startsOn)} / ${iso(endsOn)})`;
      const lines = weeks ? plans.map((p) => ({ text: `${p.name} — ${span}${weeks > 1 ? ` × ${weeks}` : ''}`, amountMinor: Math.round((p.priceMinor / p.weeks!) * weeks) })) : [{ text: `${plan.name} — ${span}`, amountMinor: plan.priceMinor }];
      return this.issue(tx, { guardianId: link.guardianId, subscriptionId: sub.id, lines, discounts: priced.discounts });
  }

  async renew(user: AuthUser, id: string, dto: { discountCode?: string }) {
    const s = await this.prisma.subscription.findUnique({ where: { id }, include: { renewal: { include: { renewal: true } } } });
    if (!s) throw new NotFoundException('الاشتراك غير موجود');
    if (s.status !== 'ACTIVE') throw new BadRequestException('يُجدَّد الاشتراك المفعّل فقط');
    if (s.renewal && s.renewal.status !== 'CANCELLED') throw new ConflictException('جُدّد هذا الاشتراك من قبل');
    if (s.renewal) await this.prisma.subscription.update({ where: { id: s.renewal.id }, data: { renewedFromId: null } });
    const next = new Date(Math.max(s.endsOn.getTime() + DAY, today().getTime()));
    return this.subscribe(user, { studentId: s.studentId, guardianId: s.guardianId, planId: s.planId, subjectIds: s.subjectIds, weeks: s.weeks ?? undefined, startsOn: iso(next), discountCode: dto.discountCode }, s.id);
  }

  async cancelSubscription(user: AuthUser, id: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const s = await tx.subscription.findUnique({ where: { id }, include: { invoices: true } });
      if (!s) throw new NotFoundException('الاشتراك غير موجود');
      if (s.status === 'CANCELLED') throw new BadRequestException('الاشتراك ملغى من قبل');
      await tx.subscription.update({ where: { id }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason } });
      // الفاتورة التي لم يُدفع منها شيء تُلغى معه. أما المدفوعة فتبقى، والاسترداد قرار مستقل
      for (const i of s.invoices) if (i.status === 'OPEN' && i.paidMinor === i.refundedMinor) await this.voidIn(tx, i.id, reason);
      await this.audit.log({ userId: user.id, action: 'SUBSCRIPTION_CANCELLED', entity: 'Subscription', entityId: id, details: { reason } }, tx);
    });
    return { message: 'تم إلغاء الاشتراك' };
  }

  // ------------------------------------------------------------ الفواتير
  private async issue(tx: Tx, d: { guardianId: string; subscriptionId?: string; discounts?: Discount[]; lines: { text: string; amountMinor: number }[]; dueOn?: Date }) {
    const s = await this.settings(tx);
    const g = await tx.guardian.findUnique({ where: { id: d.guardianId }, include: { user: true } });
    if (!g) throw new NotFoundException('ولي الأمر غير موجود');
    const subtotalMinor = d.lines.reduce((a, l) => a + l.amountMinor, 0);
    const discountMinor = (d.discounts ?? []).reduce((a, x) => a + x.amountMinor, 0), code = d.discounts?.find((x) => x.codeId);
    const totalMinor = subtotalMinor - discountMinor;
    const issuedOn = today();
    const free = totalMinor === 0;
    const draft = await tx.invoice.create({
      data: {
        number: `tmp-${crypto.randomUUID()}`, guardianId: d.guardianId, subscriptionId: d.subscriptionId, billTo: g.user.fullName, lines: d.lines, currency: s.currency, subtotalMinor,
        discountMinor, discounts: d.discounts?.length ? (d.discounts as unknown as Prisma.InputJsonValue) : undefined, totalMinor, issuedOn, dueOn: d.dueOn ?? new Date(issuedOn.getTime() + s.invoiceDueDays * DAY), status: free ? 'PAID' : 'OPEN',
      },
    });
    const inv = await tx.invoice.update({ where: { id: draft.id }, data: { number: `${s.invoicePrefix}-${issuedOn.getUTCFullYear()}-${String(draft.seq).padStart(5, '0')}` } });
    if (code) await tx.discountRedemption.create({ data: { codeId: code.codeId!, guardianId: d.guardianId, invoiceId: inv.id, amountMinor: code.amountMinor } });
    if (free && d.subscriptionId) await tx.subscription.update({ where: { id: d.subscriptionId }, data: { status: 'ACTIVE' } });
    return inv;
  }

  async createInvoice(user: AuthUser, dto: { guardianId: string; lines: { text: string; amountMinor: number }[]; dueOn?: string }) {
    const inv = await this.prisma.$transaction((tx) => this.issue(tx, { guardianId: dto.guardianId, lines: dto.lines.map(({ text, amountMinor }) => ({ text, amountMinor })), dueOn: dto.dueOn ? toDateOnly(dto.dueOn) : undefined }));
    await this.audit.log({ userId: user.id, action: 'INVOICE_CREATED', entity: 'Invoice', entityId: inv.id, details: { number: inv.number, total: inv.totalMinor } });
    await this.announce(inv.id);
    return this.invoice(user, inv.id);
  }

  private view(i: Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>) {
    const { guardian, ...rest } = i;
    return { ...rest, dueMinor: i.status === 'OPEN' ? i.totalMinor - i.paidMinor : 0, overdue: i.status === 'OPEN' && i.dueOn < today(), guardian: { id: guardian.id, fullName: guardian.user.fullName, phone: guardian.user.phone, email: guardian.user.email } };
  }

  async invoices(q: { state?: string; search?: string; guardianId?: string; page?: number; pageSize?: number }) {
    const p = paginate(q.page, q.pageSize);
    const where: Prisma.InvoiceWhereInput = {
      ...(q.state === 'OVERDUE' ? { status: 'OPEN', dueOn: { lt: today() } } : q.state ? { status: q.state as 'OPEN' } : {}), guardianId: q.guardianId,
      ...(q.search ? { OR: [{ number: { contains: q.search, mode: 'insensitive' } }, { billTo: { contains: q.search, mode: 'insensitive' } }] } : {}),
    };
    const [items, total] = await Promise.all([this.prisma.invoice.findMany({ where, include: invoiceInclude, orderBy: { seq: 'desc' }, skip: p.skip, take: p.take }), this.prisma.invoice.count({ where })]);
    return { items: items.map((i) => this.view(i)), total, page: p.page, pageSize: p.pageSize };
  }

  async invoice(user: AuthUser, id: string) {
    const i = await this.prisma.invoice.findUnique({ where: { id }, include: invoiceInclude });
    if (!i) throw new NotFoundException('الفاتورة غير موجودة');
    if (user.role === 'PARENT' ? i.guardianId !== user.guardianId : !user.permissions.includes('finance.view')) throw new ForbiddenException(NO_ACCESS);
    const [s, school] = await Promise.all([this.settings(), this.prisma.schoolSettings.findUnique({ where: { id: 1 }, select: { schoolName: true, address: true, phone: true, email: true } })]);
    return { ...this.view(i), paymentInstructions: s.paymentInstructions, creditMinor: await this.credit(i.guardianId), school };
  }

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${id} FOR UPDATE`;
    const i = await tx.invoice.findUnique({ where: { id } });
    if (!i) throw new NotFoundException('الفاتورة غير موجودة');
    if (i.status === 'VOID') throw new BadRequestException('الفاتورة ملغاة');
    return i;
  }

  async credit(guardianId: string, tx: Tx = this.prisma) {
    return (await tx.creditEntry.aggregate({ where: { guardianId }, _sum: { amountMinor: true } }))._sum.amountMinor ?? 0;
  }

  async pay(user: AuthUser, id: string, dto: { requestId: string; amountMinor: number; method: PaymentMethod; receivedOn: string; reference?: string; note?: string; failed?: boolean; accountId?: string }) {
    const receivedOn = toDateOnly(dto.receivedOn);
    if (receivedOn > today()) throw new BadRequestException('تاريخ الاستلام في المستقبل');
    const done = await this.prisma.payment.findUnique({ where: { requestId: dto.requestId } });
    if (done) return this.invoice(user, done.invoiceId);
    let paid = false, repeated = false, reward: Awaited<ReturnType<MarketingService['qualify']>> = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        const i = await this.lock(tx, id);
        // ضغطتان في اللحظة نفسها: الثانية انتظرت القفل، والدفعة سُجلت
        if (await tx.payment.count({ where: { requestId: dto.requestId } })) return void (repeated = true);
        const row = { requestId: dto.requestId, invoiceId: id, method: dto.method, amountMinor: dto.amountMinor, receivedOn, reference: dto.reference || null, note: dto.note || null, recordedById: user.id, accountId: dto.accountId ?? null };
        if (dto.failed) return void (await tx.payment.create({ data: { ...row, kind: 'FAILED' } }));
        if (dto.amountMinor > i.totalMinor - i.paidMinor) throw new BadRequestException('المبلغ أكبر من المتبقي على الفاتورة');
        if (dto.method === 'CREDIT') {
          await tx.$queryRaw`SELECT 1 FROM "Guardian" WHERE "id" = ${i.guardianId} FOR UPDATE`;
          if ((await this.credit(i.guardianId, tx)) < dto.amountMinor) throw new BadRequestException('رصيد الحساب لا يكفي');
          await tx.creditEntry.create({ data: { guardianId: i.guardianId, amountMinor: -dto.amountMinor, reason: `سداد الفاتورة ${i.number}`, invoiceId: id, createdById: user.id } });
        }
        await tx.payment.create({ data: row });
        paid = i.paidMinor + dto.amountMinor === i.totalMinor;
        await tx.invoice.update({ where: { id }, data: { paidMinor: { increment: dto.amountMinor }, status: paid ? 'PAID' : 'OPEN' } });
        if (paid && i.subscriptionId) await tx.subscription.updateMany({ where: { id: i.subscriptionId, status: 'PENDING' }, data: { status: 'ACTIVE' } });
        if (paid) reward = await this.marketing.qualify(tx, i.guardianId);
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.invoice(user, id);
      throw e;
    }
    const inv = await this.invoice(user, id);
    if (repeated) return inv;
    await this.audit.log({ userId: user.id, action: dto.failed ? 'PAYMENT_FAILED' : 'PAYMENT_RECORDED', entity: 'Invoice', entityId: id, details: { number: inv.number, amount: dto.amountMinor, method: dto.method, reference: dto.reference } });
    if (!dto.failed) await this.notify.notify(await this.owner(id), { type: 'PAYMENT', title: 'تأكيد دفعة', body: `${inv.number} — ${money(dto.amountMinor, inv.currency)}`, link: '/parent/billing' });
    if (reward) await this.notify.notify([(reward as { userId: string }).userId], { type: 'REFERRAL', title: 'أُضيفت مكافأة إحالة إلى رصيدك', body: money((reward as { amountMinor: number }).amountMinor, inv.currency), link: '/parent/billing' });
    return inv;
  }

  async refund(user: AuthUser, id: string, dto: { requestId: string; amountMinor: number; method: PaymentMethod; receivedOn: string; reference?: string; note: string }) {
    if (await this.prisma.payment.count({ where: { requestId: dto.requestId } })) return this.invoice(user, id);
    await this.prisma.$transaction(async (tx) => {
      const i = await this.lock(tx, id);
      if (dto.amountMinor > i.paidMinor - i.refundedMinor) throw new BadRequestException('المبلغ أكبر من المدفوع');
      const date = toDateOnly(dto.receivedOn);
      if (date > today()) throw new BadRequestException('تاريخ الاسترداد في المستقبل');
      await tx.payment.create({ data: { requestId: dto.requestId, invoiceId: id, kind: 'REFUND', method: dto.method, amountMinor: dto.amountMinor, receivedOn: date, reference: dto.reference || null, note: dto.note, recordedById: user.id } });
      if (dto.method === 'CREDIT') await tx.creditEntry.create({ data: { guardianId: i.guardianId, amountMinor: dto.amountMinor, reason: `استرداد من الفاتورة ${i.number}`, invoiceId: id, createdById: user.id } });
      await tx.invoice.update({ where: { id }, data: { refundedMinor: { increment: dto.amountMinor } } });
      await this.marketing.reverse(tx, i.guardianId);
      await this.audit.log({ userId: user.id, action: 'PAYMENT_REFUNDED', entity: 'Invoice', entityId: id, details: { number: i.number, amount: dto.amountMinor, method: dto.method, note: dto.note } }, tx);
    });
    const inv = await this.invoice(user, id);
    await this.notify.notify(await this.owner(id), { type: 'PAYMENT', title: 'تسجيل استرداد', body: `${inv.number} — ${money(dto.amountMinor, inv.currency)}`, link: '/parent/billing' });
    return inv;
  }

  private async voidIn(tx: Tx, id: string, reason: string) {
    const i = await this.lock(tx, id);
    if (i.paidMinor !== i.refundedMinor) throw new BadRequestException('على الفاتورة مدفوعات. سجّل استردادها أولاً');
    await tx.invoice.update({ where: { id }, data: { status: 'VOID', voidedAt: new Date(), voidReason: reason } });
    await tx.discountRedemption.updateMany({ where: { invoiceId: id, releasedAt: null }, data: { releasedAt: new Date() } });
    return i;
  }

  async voidInvoice(user: AuthUser, id: string, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      const i = await this.voidIn(tx, id, reason);
      if (i.subscriptionId) await tx.subscription.updateMany({ where: { id: i.subscriptionId, status: { not: 'CANCELLED' } }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelReason: reason } });
      await this.audit.log({ userId: user.id, action: 'INVOICE_VOIDED', entity: 'Invoice', entityId: id, details: { number: i.number, reason } }, tx);
    });
    return this.invoice(user, id);
  }

  async addCredit(user: AuthUser, guardianId: string, dto: { amountMinor: number; reason: string }) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Guardian" WHERE "id" = ${guardianId} FOR UPDATE`;
      if ((await this.credit(guardianId, tx)) + dto.amountMinor < 0) throw new BadRequestException('رصيد الحساب لا يكفي');
      await tx.creditEntry.create({ data: { guardianId, amountMinor: dto.amountMinor, reason: dto.reason, createdById: user.id } });
      await this.audit.log({ userId: user.id, action: 'CREDIT_ADJUSTED', entity: 'Guardian', entityId: guardianId, details: { ...dto } }, tx);
    });
    return { creditMinor: await this.credit(guardianId) };
  }

  private async owner(invoiceId: string) {
    const i = await this.prisma.invoice.findUnique({ where: { id: invoiceId }, select: { guardian: { select: { userId: true } } } });
    return [i?.guardian.userId];
  }
  private async announce(invoiceId: string) {
    const i = await this.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    if (i.totalMinor) await this.notify.notify(await this.owner(invoiceId), { type: 'INVOICE', title: 'فاتورة جديدة', body: `${i.number} — ${money(i.totalMinor, i.currency)}`, link: '/parent/billing' });
  }

  /** صفحة ولي الأمر */
  async mine(user: AuthUser) {
    if (!user.guardianId) throw new ForbiddenException(NO_ACCESS);
    const guardianId = user.guardianId;
    const [subs, invoices, creditMinor, credits, s] = await Promise.all([
      this.subscriptions({ guardianId, pageSize: 100 }), this.invoices({ guardianId, pageSize: 100 }), this.credit(guardianId),
      this.prisma.creditEntry.findMany({ where: { guardianId }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, amountMinor: true, reason: true, createdAt: true } }), this.settings(),
    ]);
    // آخر إثبات لكل فاتورة مفتوحة، حتى يعرف ولي الأمر أنه قيد المراجعة أو رُفض ولماذا
    const proofs = await this.prisma.paymentProof.findMany({ where: { invoiceId: { in: invoices.items.filter((i) => i.status === 'OPEN').map((i) => i.id) } }, orderBy: { createdAt: 'asc' }, select: { invoiceId: true, status: true, rejectReason: true, account: { select: { kind: true } } } });
    const last = new Map(proofs.map((p) => [p.invoiceId, { status: p.status, rejectReason: p.rejectReason, kind: p.account.kind }]));
    return { subscriptions: subs.items, invoices: invoices.items.map((i) => ({ ...i, proof: last.get(i.id) ?? null })), creditMinor, credits, currency: s.currency, paymentInstructions: s.paymentInstructions, referral: s.referralEnabled ? await this.marketing.myReferral(guardianId, s) : null };
  }

  // ------------------------------------------------------------ التقارير
  /** المفوتر (إيراد مستحق) غير المحصّل (نقد فعلي). السداد من الرصيد ليس نقداً */
  async report(fromStr: string, toStr: string) {
    const from = toDateOnly(fromStr), to = toDateOnly(toStr);
    if (to < from) throw new BadRequestException('تاريخ النهاية قبل البداية');
    const t = today();
    const [s, invoices, payments, open, active, expired, pending, credits, payroll, campaigns] = await Promise.all([
      this.settings(),
      this.prisma.invoice.findMany({ where: { status: { not: 'VOID' }, issuedOn: { gte: from, lte: to } }, include: { subscription: { include: { plan: { select: { name: true } } } } } }),
      this.prisma.payment.findMany({ where: { kind: { not: 'FAILED' }, receivedOn: { gte: from, lte: to } } }),
      this.prisma.invoice.findMany({ where: { status: 'OPEN' }, select: { totalMinor: true, paidMinor: true, dueOn: true } }),
      this.prisma.subscription.count({ where: { status: 'ACTIVE', startsOn: { lte: t }, endsOn: { gte: t } } }),
      this.prisma.subscription.count({ where: { status: 'ACTIVE', endsOn: { lt: t } } }),
      this.prisma.subscription.count({ where: { status: 'PENDING' } }),
      this.prisma.creditEntry.aggregate({ where: { referralId: { not: null }, createdAt: { gte: from, lt: new Date(to.getTime() + DAY) } }, _sum: { amountMinor: true } }),
      this.prisma.payrollItem.findMany({ where: { run: { status: 'APPROVED' } }, include: { adjustments: true, payments: true } }),
      this.prisma.campaign.aggregate({ where: { startsOn: { gte: from, lte: to } }, _sum: { costMinor: true } }),
    ]);
    const sum = <T>(a: T[], f: (x: T) => number) => a.reduce((n, x) => n + f(x), 0);
    const cash = payments.filter((p) => p.method !== 'CREDIT');
    const net = (p: { kind: string; amountMinor: number }) => (p.kind === 'REFUND' ? -p.amountMinor : p.amountMinor);
    const months = new Map<string, { month: string; invoicedMinor: number; collectedMinor: number }>();
    for (let d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); d <= to; d = addMonths(d, 1)) months.set(iso(d).slice(0, 7), { month: iso(d).slice(0, 7), invoicedMinor: 0, collectedMinor: 0 });
    for (const i of invoices) months.get(iso(i.issuedOn).slice(0, 7))!.invoicedMinor += i.totalMinor;
    for (const p of cash) months.get(iso(p.receivedOn).slice(0, 7))!.collectedMinor += net(p);
    const plans = new Map<string, { name: string; count: number; invoicedMinor: number }>();
    for (const i of invoices) {
      const name = i.subscription?.plan.name ?? 'فواتير أخرى';
      const r = plans.get(name) ?? { name, count: 0, invoicedMinor: 0 };
      r.count++; r.invoicedMinor += i.totalMinor; plans.set(name, r);
    }
    return {
      currency: s.currency, from: iso(from), to: iso(to),
      invoicedMinor: sum(invoices, (i) => i.totalMinor), collectedMinor: sum(cash, net), refundedMinor: sum(cash.filter((p) => p.kind === 'REFUND'), (p) => p.amountMinor),
      outstandingMinor: sum(open, (i) => i.totalMinor - i.paidMinor), overdueMinor: sum(open.filter((i) => i.dueOn < t), (i) => i.totalMinor - i.paidMinor),
      discountMinor: sum(invoices, (i) => i.discountMinor), referralRewardsMinor: credits._sum.amountMinor ?? 0, marketingCostMinor: campaigns._sum.costMinor ?? 0,
      payrollDueMinor: sum(payroll, (i) => i.baseMinor + sum(i.adjustments, (a) => a.amountMinor) - sum(i.payments, (p) => p.amountMinor)),
      subscriptions: { active, expired, pending }, months: [...months.values()], plans: [...plans.values()].sort((a, b) => b.invoicedMinor - a.invoicedMinor),
    };
  }

  /** يعمل مرة في اليوم: تنبيه قبل انتهاء الاشتراك بسبعة أيام */
  async remindExpiring() {
    const t = today();
    const rows = await this.prisma.subscription.findMany({
      where: { status: 'ACTIVE', expiryNotifiedAt: null, endsOn: { gte: t, lte: new Date(t.getTime() + 7 * DAY) }, renewal: null, OR: [{ playPurchase: null }, { playPurchase: { autoRenew: false } }] },
      include: { plan: true, student: true, guardian: { select: { userId: true } } },
    });
    for (const s of rows) {
      const first = await this.prisma.subscription.updateMany({ where: { id: s.id, expiryNotifiedAt: null }, data: { expiryNotifiedAt: new Date() } });
      if (first.count) await this.notify.notify([s.guardian.userId], { type: 'SUBSCRIPTION', title: 'اقترب انتهاء الاشتراك', body: `${s.plan.name} — ${s.student.fullName} — ${iso(s.endsOn)}`, link: '/parent/billing' });
    }
    return rows.length;
  }

  /** مهمة دورية: تذكير قبل الاستحقاق بيومين، وتنبيه حين تتأخر الفاتورة. كل منهما مرة واحدة */
  async remindInvoices() {
    const t = today(), soon = { gte: t, lte: new Date(+t + 2 * DAY) };
    const rows = await this.prisma.invoice.findMany({ where: { status: 'OPEN', OR: [{ dueOn: soon, dueRemindedAt: null, createdAt: { lt: new Date(Date.now() - DAY) } }, { dueOn: { lt: t, gte: new Date(+t - 30 * DAY) }, overdueNotifiedAt: null }] }, include: { guardian: { select: { userId: true } } }, take: 200 });
    let late = 0;
    for (const i of rows) {
      const over = i.dueOn < t, field = over ? 'overdueNotifiedAt' : 'dueRemindedAt';
      if (!(await this.prisma.invoice.updateMany({ where: { id: i.id, [field]: null }, data: { [field]: new Date() } })).count) continue;
      if (over) late++;
      await this.notify.notify([i.guardian.userId], { type: 'INVOICE_DUE', title: over ? 'فاتورة متأخرة' : 'يقترب موعد فاتورة', body: `${i.number} — ${iso(i.dueOn)}`, link: '/parent/billing' });
    }
    if (late) await this.notify.notify(await this.notify.adminUserIds('finance.manage'), { type: 'INVOICE_DUE', title: 'فواتير متأخرة', body: `عدد الفواتير التي تأخرت الآن: ${late}`, link: '/admin/finance' });
    return rows.length;
  }
}
