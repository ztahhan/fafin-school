import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today } from '../../common/utils';
import { ExpensesService } from './expenses.service';
import { addMonths, DAY, iso, money } from './finance.service';

const MONTHS: Record<string, number> = { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 };
const periodInclude = { shares: { include: { payments: { orderBy: { createdAt: 'asc' } } }, orderBy: { amountMinor: 'desc' } } } satisfies Prisma.ProfitPeriodInclude;
export interface PartnerInput { name: string; teacherId?: string | null; shareBp: number; startsOn: string; endsOn?: string | null; cadence: string; conditions?: string }

/**
 * حصص المؤسسين من صافي أرباح المنصة كلها. منفصلة عن الرواتب: الراتب مصروف يُطرح قبل حساب الربح، والحصة توزيع بعده.
 * المدة المعتمدة تُجمّد أرقامها ونسبها. صافٍ سالب يعني حصة صفراً، ولا تُرحّل الخسارة تلقائياً
 */
@Injectable()
export class ProfitsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private expenses: ExpensesService) {}

  async overview() {
    const [partners, periods] = await Promise.all([
      this.prisma.profitPartner.findMany({ orderBy: [{ startsOn: 'asc' }, { name: 'asc' }], include: { teacher: { select: { id: true, user: { select: { fullName: true } } } }, shares: { where: { period: { status: 'APPROVED' } }, include: { payments: true } } } }),
      this.prisma.profitPeriod.findMany({ orderBy: { from: 'desc' }, include: periodInclude }),
    ]);
    return {
      partners: partners.map(({ shares, teacher, ...p }) => {
        const earnedMinor = shares.reduce((a, s) => a + s.amountMinor, 0), paidMinor = shares.reduce((a, s) => a + s.payments.reduce((b, x) => b + x.amountMinor, 0), 0);
        return { ...p, teacherName: teacher?.user.fullName ?? null, earnedMinor, paidMinor, dueMinor: earnedMinor - paidMinor };
      }),
      periods: periods.map((p) => this.view(p)),
    };
  }
  private view(p: Prisma.ProfitPeriodGetPayload<{ include: typeof periodInclude }>) {
    return { ...p, shares: p.shares.map((s) => { const paidMinor = s.payments.reduce((a, x) => a + x.amountMinor, 0); return { ...s, paidMinor, dueMinor: s.amountMinor - paidMinor }; }) };
  }

  async savePartner(user: AuthUser, id: string | null, d: PartnerInput) {
    const startsOn = toDateOnly(d.startsOn), endsOn = d.endsOn ? toDateOnly(d.endsOn) : null;
    if (endsOn && endsOn < startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (d.teacherId && !(await this.prisma.teacher.count({ where: { id: d.teacherId } }))) throw new NotFoundException('الأستاذ غير موجود');
    const old = id ? await this.prisma.profitPartner.findUnique({ where: { id }, include: { shares: { where: { period: { status: 'APPROVED' } }, include: { period: true } } } }) : null;
    if (id && !old) throw new NotFoundException('المستفيد غير موجود');
    if (old?.shares.length) {
      // بعد أول تسوية معتمدة: الاسم والشروط وتاريخ النهاية فقط. نسبة جديدة تعني مستفيداً بتاريخ بداية جديد
      if (old.shareBp !== d.shareBp || +old.startsOn !== +startsOn || old.cadence !== d.cadence) throw new ConflictException('اعتُمدت تسوية بهذه النسبة. أنهِها بتاريخ، ثم أضف النسبة الجديدة من اليوم التالي');
      const last = old.shares.reduce((a, s) => (s.period.to > a ? s.period.to : a), old.shares[0].period.to);
      if (endsOn && endsOn < last) throw new ConflictException(`اعتُمدت تسوية حتى ${iso(last)}، فلا يمكن أن تنتهي النسبة قبلها`);
    }
    const p = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727010)`;
      // مجموع النسب في أي يوم لا يتجاوز 100%: أعلى مجموع يقع عند بداية إحدى النسب
      const all = [...(await tx.profitPartner.findMany({ where: { id: { not: id ?? undefined } } })), { startsOn, endsOn, shareBp: d.shareBp }];
      for (const x of all) if (all.filter((y) => y.startsOn <= x.startsOn && (!y.endsOn || y.endsOn >= x.startsOn)).reduce((a, y) => a + y.shareBp, 0) > 10_000) throw new BadRequestException('مجموع النسب يتجاوز 100% في إحدى المدد');
      const data = { name: d.name, teacherId: d.teacherId || null, shareBp: d.shareBp, startsOn, endsOn, cadence: d.cadence, conditions: d.conditions || null };
      const row = id ? await tx.profitPartner.update({ where: { id }, data }) : await tx.profitPartner.create({ data });
      await this.audit.log({ userId: user.id, action: 'PROFIT_PARTNER_SAVED', entity: 'ProfitPartner', entityId: row.id, details: { ...d }, before: old ? { shareBp: old.shareBp, startsOn: iso(old.startsOn), endsOn: old.endsOn && iso(old.endsOn) } : undefined }, tx);
      return row;
    });
    return p;
  }

  /** مسودة مدة، أو إعادة حسابها. المدة شهر أو ربع أو سنة كاملة */
  async prepare(user: AuthUser, d: { cadence: string; from: string }) {
    const from = toDateOnly(d.from), n = MONTHS[d.cadence], to = new Date(+addMonths(from, n) - DAY);
    if (from.getUTCDate() !== 1 || from.getUTCMonth() % n) throw new BadRequestException('تبدأ المدة من أول الشهر أو الربع أو السنة');
    if (to >= today()) throw new BadRequestException('لم تنته هذه المدة بعد');
    const partners = await this.prisma.profitPartner.findMany({ where: { cadence: d.cadence, startsOn: { lte: to }, OR: [{ endsOn: null }, { endsOn: { gte: from } }] } });
    if (!partners.length) throw new BadRequestException('لا مستفيد له حصة بهذه الدورية في هذه المدة');
    const { days: _, ...net } = await this.expenses.net(from, to), s = await this.prisma.financeSettings.findUniqueOrThrow({ where: { id: 1 } });
    const totalDays = Math.round((+to - +from) / DAY) + 1, base = Math.max(0, net.netMinor);
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727010)`;
      const have = await tx.profitPeriod.findUnique({ where: { cadence_from: { cadence: d.cadence, from } } });
      if (have?.status === 'APPROVED') throw new ConflictException('اعتُمد توزيع هذه المدة، فلا يُعاد حسابه');
      const data = { netMinor: net.netMinor, details: net as unknown as Prisma.InputJsonValue, currency: s.currency, to };
      const p = have ? await tx.profitPeriod.update({ where: { id: have.id }, data }) : await tx.profitPeriod.create({ data: { cadence: d.cadence, from, ...data } });
      await tx.profitShare.deleteMany({ where: { periodId: p.id } });
      await tx.profitShare.createMany({
        data: partners.map((x) => {
          const a = x.startsOn > from ? x.startsOn : from, b = x.endsOn && x.endsOn < to ? x.endsOn : to, days = Math.round((+b - +a) / DAY) + 1;
          return { periodId: p.id, partnerId: x.id, name: x.name, shareBp: x.shareBp, days, totalDays, amountMinor: Math.floor((base * x.shareBp * days) / (10_000 * totalDays)) };
        }),
      });
      return p.id;
    });
    await this.audit.log({ userId: user.id, action: 'PROFIT_PREPARED', entity: 'ProfitPeriod', entityId: id, details: { cadence: d.cadence, from: d.from, net: net.netMinor } });
    return this.period(id);
  }
  private async period(id: string) {
    const p = await this.prisma.profitPeriod.findUnique({ where: { id }, include: periodInclude });
    if (!p) throw new NotFoundException('التسوية غير موجودة');
    return this.view(p);
  }

  async approve(user: AuthUser, id: string) {
    const p = await this.period(id);
    if (p.status === 'APPROVED') throw new ConflictException('اعتُمدت هذه التسوية من قبل');
    // الأرقام قد تتغير بعد المسودة (مصروف أو دفعة)، فيُعاد حسابها قبل تجميدها
    const fresh = await this.prepare(user, { cadence: p.cadence, from: iso(p.from) });
    if (fresh.netMinor !== p.netMinor) throw new ConflictException('تغيّر صافي الربح بعد إعداد المسودة، فأُعيد حسابها. راجعها ثم اعتمدها');
    const pending = (fresh.details as { pendingPayroll?: string[] }).pendingPayroll ?? [];
    if (pending.length) throw new BadRequestException(`اعتمد رواتب ${pending.join('، ')} أولاً، فهي تُطرح من الربح`);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.profitPeriod.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'APPROVED', approvedAt: new Date(), approvedById: user.id } });
      if (!r.count) throw new ConflictException('اعتُمدت هذه التسوية من قبل');
      await this.audit.log({ userId: user.id, action: 'PROFIT_APPROVED', entity: 'ProfitPeriod', entityId: id, details: { net: fresh.netMinor, shares: fresh.shares.map((s) => ({ name: s.name, bp: s.shareBp, amount: s.amountMinor })) } }, tx);
    });
    return this.period(id);
  }

  async pay(user: AuthUser, shareId: string, d: { requestId: string; amountMinor: number; paidOn: string; reference?: string }) {
    const paidOn = toDateOnly(d.paidOn);
    if (paidOn > today()) throw new BadRequestException('تاريخ الدفع في المستقبل');
    const s = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ProfitShare" WHERE "id" = ${shareId} FOR UPDATE`;
      const s = await tx.profitShare.findUnique({ where: { id: shareId }, include: { period: true, payments: true, partner: { select: { teacher: { select: { userId: true } } } } } });
      if (!s) throw new NotFoundException('الحصة غير موجودة');
      if (s.payments.some((x) => x.requestId === d.requestId)) return null;
      if (s.period.status !== 'APPROVED') throw new BadRequestException('اعتمد التسوية قبل الدفع');
      if (d.amountMinor > s.amountMinor - s.payments.reduce((a, x) => a + x.amountMinor, 0)) throw new BadRequestException('المبلغ أكبر من المستحق');
      await tx.profitPayment.create({ data: { requestId: d.requestId, shareId, amountMinor: d.amountMinor, paidOn, reference: d.reference || null, recordedById: user.id } });
      await this.audit.log({ userId: user.id, action: 'PROFIT_PAID', entity: 'ProfitShare', entityId: shareId, details: { name: s.name, amount: d.amountMinor, reference: d.reference } }, tx);
      return s;
    });
    if (s?.partner.teacher) await this.notify.notify([s.partner.teacher.userId], { type: 'PAYROLL', title: 'دفعة من حصة الأرباح', body: money(d.amountMinor, s.period.currency) });
    const { periodId } = await this.prisma.profitShare.findUniqueOrThrow({ where: { id: shareId } });
    return this.period(periodId);
  }
}
