import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Plan, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today } from '../../common/utils';
import { MarketingService } from './marketing.service';

type Tx = Prisma.TransactionClient;
export interface Discount { kind: 'SIBLING' | 'OFFER' | 'SPECIAL' | 'CODE'; label: string; percent: number | null; amountMinor: number; ruleId?: string; codeId?: string }
export interface RuleInput {
  kind: string; name: string; nameEn?: string; description?: string; descriptionEn?: string; percent?: number | null; amountMinor?: number | null; maxMinor?: number | null; siblingNo?: number | null; guardianId?: string | null;
  planIds?: string[]; gradeLevelIds?: string[]; startsOn?: string; endsOn?: string; firstInvoiceOnly?: boolean; stackable?: boolean; isActive?: boolean; showOnSite?: boolean; sortOrder?: number;
}
interface Buyer { guardianId?: string; studentId?: string; gradeLevelId?: string | null; siblingNo?: number }

/** قيمة خصم واحد من المجموع قبل أي خصم آخر، ضمن حده الأقصى */
const worth = (d: { percent: number | null; amountMinor: number | null; maxMinor?: number | null }, subtotal: number) =>
  Math.min(subtotal, d.maxMinor ?? Infinity, d.percent !== null ? Math.round((subtotal * d.percent) / 100) : (d.amountMinor ?? 0));

/**
 * السعر والخصومات. كل حساب يتم هنا في الخادم، وتستعمله المعاينة والفاتورة معاً فلا يختلفان.
 *  - القابلة للجمع تُجمع، وغير القابلة يؤخذ أكبرها وحده، ثم يُطبق الأنفع لولي الأمر من الخيارين.
 *  - مجموع الخصومات التلقائية لا يتجاوز الحد الأعلى في إعدادات المالية.
 */
@Injectable()
export class PricingService {
  constructor(private prisma: PrismaService, private audit: AuditService, private marketing: MarketingService) {}

  // ------------------------------------------------------------ اختيار الباقة
  /** الشهرية والسنوية تُباع مدداً كاملة، فلا يأخذ مشتري أسبوع سعر الشهر */
  private fits = (p: Plan, weeks: number) => p.period === 'WEEK' || weeks % p.weeks! === 0;
  /** أرخص تغطية للمواد المختارة: باقة كاملة إن كانت أقل، وإلا سعر كل مادة */
  async cover(tx: Tx, subjectIds: string[], weeks: number, gradeLevelId?: string | null) {
    const ids = [...new Set(subjectIds)];
    if (!ids.length) throw new BadRequestException('اختر مادة واحدة على الأقل');
    const plans = (await tx.plan.findMany({ where: { isActive: true, weeks: { not: null }, kind: { in: ['SUBJECT', 'BUNDLE'] } }, orderBy: [{ priceMinor: 'asc' }, { sortOrder: 'asc' }] })).filter((p) => this.fits(p, weeks) && (!p.gradeLevelIds.length || (gradeLevelId && p.gradeLevelIds.includes(gradeLevelId)))).sort((a, b) => a.priceMinor / a.weeks! - b.priceMinor / b.weeks!);
    const singles = ids.map((id) => plans.find((p) => p.kind === 'SUBJECT' && p.subjectIds.length === 1 && p.subjectIds[0] === id));
    const options: Plan[][] = [];
    if (singles.every(Boolean)) options.push(singles as Plan[]);
    for (const b of plans.filter((p) => p.kind === 'BUNDLE' && p.subjectIds.length && p.subjectIds.every((x) => ids.includes(x)))) {
      const rest = ids.filter((x) => !b.subjectIds.includes(x)).map((id) => singles[ids.indexOf(id)]);
      if (rest.every(Boolean)) options.push([b, ...(rest as Plan[])]);
    }
    const cost = (o: Plan[]) => o.reduce((a, p) => a + p.priceMinor / p.weeks!, 0);
    const best = options.sort((a, b) => cost(a) - cost(b))[0];
    if (!best) throw new BadRequestException('لا سعر لإحدى المواد المختارة في هذا الصف لهذه المدة. أضف باقتها من صفحة المالية');
    return best;
  }

  /** باقة تجمع مواد مختارة: لها سجل واحد، وسعرها يُحسب من أسعار المواد */
  private async custom(tx: Tx) {
    return (await tx.plan.findFirst({ where: { kind: 'CUSTOM' } })) ?? tx.plan.create({ data: { kind: 'CUSTOM', name: 'مواد مختارة — أسبوعي', priceMinor: 0, weeks: 1, sortOrder: 90 } });
  }

  /** البنود والمدة قبل الخصم */
  async lines(tx: Tx, d: { planId?: string; subjectIds?: string[]; weeks?: number; gradeLevelId?: string | null }) {
    const one = d.planId ? await tx.plan.findUnique({ where: { id: d.planId } }) : null;
    if (d.planId && !one?.isActive) throw new BadRequestException('الباقة غير متاحة');
    if (one && one.kind !== 'CUSTOM' && one.weeks === null) return { plan: one, plans: [one], weeks: null, weeklyMinor: null, subjectIds: one.subjectIds, subtotalMinor: one.priceMinor };
    if (one && one.kind !== 'CUSTOM' && one.gradeLevelIds.length && !(d.gradeLevelId && one.gradeLevelIds.includes(d.gradeLevelId))) throw new BadRequestException('هذه الباقة لا تشمل صف الطالب');
    const picked = one && one.kind !== 'CUSTOM' ? one : null, weeks = d.weeks ?? (picked && picked.period !== 'WEEK' ? picked.weeks! : 1);
    if (picked && !this.fits(picked, weeks)) throw new BadRequestException(picked.period === 'YEAR' ? 'هذه الباقة سنوية' : 'هذه الباقة تُباع بالشهر، والشهر أربعة أسابيع');
    const plans = picked ? [picked] : await this.cover(tx, d.subjectIds ?? [], weeks, d.gradeLevelId), weeklyMinor = Math.round(plans.reduce((a, p) => a + p.priceMinor / p.weeks!, 0));
    return { plan: plans.length === 1 ? plans[0] : await this.custom(tx), plans, weeks, weeklyMinor, subjectIds: [...new Set(plans.flatMap((p) => p.subjectIds))], subtotalMinor: plans.reduce((a, p) => a + Math.round((p.priceMinor / p.weeks!) * weeks), 0) };
  }

  // ------------------------------------------------------------ الخصومات
  /** ترتيب الطفل بين إخوته المشتركين الآن. من اشترك أولاً يحتفظ بترتيبه عند التجديد */
  async siblingNo(tx: Tx, guardianId: string, studentId?: string) {
    const rows = await tx.subscription.findMany({ where: { guardianId, status: { not: 'CANCELLED' }, endsOn: { gte: new Date(+today() - 14 * 86_400_000) } }, select: { studentId: true, createdAt: true }, orderBy: { createdAt: 'asc' } });
    const order = [...new Set(rows.map((r) => r.studentId))], at = studentId ? order.indexOf(studentId) : -1;
    return (at < 0 ? order.length : at) + 1;
  }

  private async rules(tx: Tx, b: Buyer, planIds: string[]) {
    const t = today(), rules = await tx.discountRule.findMany({ where: { isActive: true, AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: t } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: t } }] }] }, orderBy: { sortOrder: 'asc' } });
    const rank = b.siblingNo ?? (b.guardianId ? await this.siblingNo(tx, b.guardianId, b.studentId) : 1);
    const first = !b.guardianId || !(await tx.invoice.count({ where: { guardianId: b.guardianId, paidMinor: { gt: 0 } } }));
    const fit = rules.filter((r) => (!r.planIds.length || r.planIds.some((id) => planIds.includes(id))) && (!r.gradeLevelIds.length || (!!b.gradeLevelId && r.gradeLevelIds.includes(b.gradeLevelId))) && (!r.firstInvoiceOnly || first));
    const sibling = fit.filter((r) => r.kind === 'SIBLING' && (r.siblingNo ?? 2) <= rank).sort((x, y) => (y.siblingNo ?? 2) - (x.siblingNo ?? 2))[0];
    return { rank, list: [...(sibling ? [sibling] : []), ...fit.filter((r) => r.kind === 'OFFER' || (r.kind === 'SPECIAL' && !!b.guardianId && r.guardianId === b.guardianId))] };
  }

  /** الخصومات المطبقة على مجموع. رمز لا ينفع أكثر من العرض القائم لا يُستهلك */
  async discounts(tx: Tx, d: { buyer: Buyer; planIds: string[]; subtotalMinor: number; code?: string }) {
    const [{ list, rank }, s] = await Promise.all([this.rules(tx, d.buyer, d.planIds), tx.financeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } })]);
    const auto: (Discount & { stack: boolean })[] = list.map((r) => ({ kind: r.kind as Discount['kind'], label: r.name, percent: r.percent, amountMinor: worth(r, d.subtotalMinor), ruleId: r.id, stack: r.stackable }));
    if (d.code) {
      const c = await this.marketing.price(tx, d.code, d.buyer.guardianId ?? '', d.planIds, d.subtotalMinor);
      auto.push({ kind: 'CODE', label: `رمز ${d.code.trim().toUpperCase()}`, percent: c.percent, amountMinor: c.amountMinor, codeId: c.codeId, stack: c.stackable });
    }
    const sum = (a: { amountMinor: number }[]) => a.reduce((n, x) => n + x.amountMinor, 0);
    const together = auto.filter((x) => x.stack && x.amountMinor), alone = auto.filter((x) => !x.stack && x.amountMinor).sort((a, b) => b.amountMinor - a.amountMinor || (a.kind === 'CODE' ? 1 : -1))[0];
    const cap = Math.floor((d.subtotalMinor * s.maxDiscountPercent) / 100);
    let picked = alone && alone.amountMinor >= Math.min(cap, sum(together)) ? [alone] : together;
    // رمز كتبته الإدارة بنسبته وحده لا يخضع للحد؛ الحد يمنع تراكم العروض
    const limit = picked.length === 1 && picked[0].kind === 'CODE' ? d.subtotalMinor : cap;
    let left = limit;
    picked = picked.map((x) => { const amountMinor = Math.min(left, x.amountMinor); left -= amountMinor; return { ...x, amountMinor }; }).filter((x) => x.amountMinor);
    const code = picked.find((x) => x.kind === 'CODE');
    return { discounts: picked.map(({ stack: _, ...x }) => x as Discount), discountMinor: sum(picked), capped: sum(picked) === cap && sum(auto) > cap, siblingNo: rank, codeIgnored: !!d.code && !code };
  }

  /** معاينة السعر كما ستخرج في الفاتورة */
  async quote(d: { planId?: string; subjectIds?: string[]; weeks?: number; studentId?: string; guardianId?: string; gradeLevelId?: string; discountCode?: string; siblingNo?: number }) {
    return this.prisma.$transaction(async (tx) => {
      const buyer = await this.buyer(tx, d);
      const x = await this.lines(tx, { ...d, gradeLevelId: buyer.gradeLevelId });
      const r = await this.discounts(tx, { buyer, planIds: x.plans.map((p) => p.id), subtotalMinor: x.subtotalMinor, code: d.discountCode });
      const s = await tx.financeSettings.findUniqueOrThrow({ where: { id: 1 } });
      return { currency: s.currency, plan: { id: x.plan.id, name: x.plan.name }, items: x.plans.map((p) => ({ name: p.name, priceMinor: p.priceMinor, period: p.period, weeks: p.weeks, months: p.months })), weeks: x.weeks, weeklyMinor: x.weeklyMinor, subtotalMinor: x.subtotalMinor, ...r, totalMinor: x.subtotalMinor - r.discountMinor };
    });
  }
  async buyer(tx: Tx, d: { studentId?: string; guardianId?: string; gradeLevelId?: string; siblingNo?: number }): Promise<Buyer> {
    const link = d.studentId && !d.guardianId ? await tx.studentGuardian.findFirst({ where: { studentId: d.studentId }, orderBy: { isPrimary: 'desc' } }) : null;
    const grade = d.gradeLevelId ?? (d.studentId ? (await tx.enrollment.findFirst({ where: { studentId: d.studentId }, orderBy: { year: { startDate: 'desc' } }, select: { section: { select: { gradeLevelId: true } } } }))?.section.gradeLevelId : null);
    return { studentId: d.studentId, guardianId: d.guardianId ?? link?.guardianId, gradeLevelId: grade, siblingNo: d.siblingNo };
  }

  // ------------------------------------------------------------ إدارة القواعد
  ruleList() {
    return this.prisma.discountRule.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }
  async saveRule(user: AuthUser, id: string | null, d: RuleInput) {
    if ((d.percent == null) === (d.amountMinor == null)) throw new BadRequestException('حدد نسبة أو مبلغاً، لا الاثنين معاً');
    if (d.kind === 'SPECIAL' && !d.guardianId) throw new BadRequestException('اختر ولي الأمر الذي يخصه هذا الخصم');
    if (d.kind === 'SPECIAL' && d.showOnSite) throw new BadRequestException('خصم ولي أمر محدد لا يظهر في الموقع');
    const startsOn = d.startsOn ? toDateOnly(d.startsOn) : null, endsOn = d.endsOn ? toDateOnly(d.endsOn) : null;
    if (startsOn && endsOn && endsOn < startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (d.kind === 'SIBLING' && (await this.prisma.discountRule.count({ where: { kind: 'SIBLING', siblingNo: d.siblingNo ?? 2, id: { not: id ?? undefined } } }))) throw new ConflictException('يوجد خصم لهذا الترتيب بين الإخوة. عدّله بدل إضافة غيره');
    const data = { ...d, startsOn, endsOn, percent: d.percent ?? null, amountMinor: d.amountMinor ?? null, maxMinor: d.maxMinor ?? null, siblingNo: d.kind === 'SIBLING' ? (d.siblingNo ?? 2) : null, guardianId: d.kind === 'SPECIAL' ? d.guardianId : null };
    const r = id ? await this.prisma.discountRule.update({ where: { id }, data }) : await this.prisma.discountRule.create({ data });
    await this.audit.log({ userId: user.id, action: 'DISCOUNT_RULE_SAVED', entity: 'DiscountRule', entityId: r.id, details: { ...d } });
    return r;
  }
  async removeRule(user: AuthUser, id: string) {
    const r = await this.prisma.discountRule.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('الخصم غير موجود');
    // الفواتير تحفظ اسم الخصم وقيمته داخلها، فحذف القاعدة لا يغيّرها
    await this.prisma.discountRule.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'DISCOUNT_RULE_DELETED', entity: 'DiscountRule', entityId: id, details: { name: r.name } });
    return { message: 'حُذف الخصم' };
  }

  /** الأسعار والعروض في الموقع: المتاح الآن فقط، والعرض المنتهي لا يظهر */
  async site() {
    const t = today();
    const [plans, rules, s] = await Promise.all([
      this.prisma.plan.findMany({ where: { isActive: true, showOnSite: true }, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, description: true, priceMinor: true, months: true, weeks: true, period: true, note: true, noteEn: true, kind: true, subjectIds: true } }),
      this.prisma.discountRule.findMany({ where: { isActive: true, showOnSite: true, kind: { not: 'SPECIAL' }, OR: [{ endsOn: null }, { endsOn: { gte: t } }] }, orderBy: { sortOrder: 'asc' }, select: { id: true, kind: true, name: true, nameEn: true, description: true, descriptionEn: true, percent: true, amountMinor: true, siblingNo: true, startsOn: true, endsOn: true, firstInvoiceOnly: true } }),
      this.prisma.financeSettings.findUnique({ where: { id: 1 }, select: { currency: true, trialEnabled: true } }),
    ]);
    const subjects = new Map((await this.prisma.subject.findMany({ where: { id: { in: plans.flatMap((p) => p.subjectIds) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
    return { currency: s?.currency ?? 'USD', trial: s?.trialEnabled ?? true, plans: plans.map(({ subjectIds, ...p }) => ({ ...p, subjects: subjectIds.map((id) => subjects.get(id)).filter(Boolean) })), offers: rules.map((r) => ({ ...r, upcoming: !!r.startsOn && r.startsOn > t })) };
  }
}
