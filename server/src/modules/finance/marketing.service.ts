import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'node:crypto';
import { FinanceSettings, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today } from '../../common/utils';

type Tx = Prisma.TransactionClient;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const randomCode = (n: number) => Array.from({ length: n }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
/** آخر 9 أرقام تكفي للمقارنة مهما اختلفت كتابة رمز البلد */
const phoneKey = (p?: string | null) => (p ?? '').replace(/\D/g, '').slice(-9);

export interface CodeInput {
  code: string; percent?: number | null; amountMinor?: number | null; startsOn?: string; endsOn?: string; maxUses?: number | null; maxPerGuardian?: number;
  planIds?: string[]; firstPaymentOnly?: boolean; isActive?: boolean; stackable?: boolean; campaignId?: string | null;
}

/** الخصومات والإحالات والحملات. كل حساب للخصم يتم هنا في الخادم */
@Injectable()
export class MarketingService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  // ------------------------------------------------------------ رموز الخصم
  /** قيمة الخصم، أو خطأ يشرح سبب رفض الرمز. داخل معاملة يُقفل الرمز فلا يتجاوز حده طلبان معاً */
  async price(tx: Tx, raw: string, guardianId: string, planIds: string[], subtotalMinor: number) {
    const code = raw.trim().toUpperCase();
    await tx.$queryRaw`SELECT 1 FROM "DiscountCode" WHERE "code" = ${code} FOR UPDATE`;
    const c = await tx.discountCode.findUnique({ where: { code } });
    const t = today();
    if (!c || !c.isActive) throw new BadRequestException('رمز الخصم غير صحيح أو متوقف');
    if (c.startsOn && c.startsOn > t) throw new BadRequestException('لم يبدأ العمل برمز الخصم بعد');
    if (c.endsOn && c.endsOn < t) throw new BadRequestException('انتهت مدة رمز الخصم');
    if (c.planIds.length && !c.planIds.some((id) => planIds.includes(id))) throw new BadRequestException('رمز الخصم لا يشمل هذه الباقة');
    const [all, mine] = await Promise.all([
      tx.discountRedemption.count({ where: { codeId: c.id, releasedAt: null } }),
      tx.discountRedemption.count({ where: { codeId: c.id, guardianId, releasedAt: null } }),
    ]);
    if (c.maxUses !== null && all >= c.maxUses) throw new BadRequestException('بلغ رمز الخصم حد الاستخدام');
    if (mine >= c.maxPerGuardian) throw new BadRequestException('استعمل ولي الأمر هذا الرمز من قبل');
    if (c.firstPaymentOnly && (await tx.invoice.count({ where: { guardianId, paidMinor: { gt: 0 } } }))) throw new BadRequestException('رمز الخصم للدفعة الأولى فقط');
    const amountMinor = Math.min(subtotalMinor, c.percent !== null ? Math.round((subtotalMinor * c.percent) / 100) : c.amountMinor!);
    return { codeId: c.id, amountMinor, percent: c.percent, stackable: c.stackable };
  }

  async check(dto: { code: string; guardianId: string; planId: string }) {
    const plan = await this.prisma.plan.findUnique({ where: { id: dto.planId } });
    if (!plan) throw new NotFoundException('الباقة غير متاحة');
    const r = await this.prisma.$transaction((tx) => this.price(tx, dto.code, dto.guardianId, [plan.id], plan.priceMinor));
    return { discountMinor: r.amountMinor, totalMinor: plan.priceMinor - r.amountMinor };
  }

  async codes() {
    const rows = await this.prisma.discountCode.findMany({ include: { campaign: { select: { name: true } }, redemptions: { include: { guardian: { select: { user: { select: { fullName: true } } } }, invoice: { select: { number: true, totalMinor: true } } }, orderBy: { createdAt: 'desc' } } }, orderBy: { createdAt: 'desc' } });
    return rows.map((c) => ({ ...c, used: c.redemptions.filter((r) => !r.releasedAt).length, discountMinor: c.redemptions.filter((r) => !r.releasedAt).reduce((a, r) => a + r.amountMinor, 0) }));
  }

  async saveCode(user: AuthUser, id: string | null, dto: CodeInput) {
    if ((dto.percent == null) === (dto.amountMinor == null)) throw new BadRequestException('حدد نسبة أو مبلغاً، لا الاثنين معاً');
    const startsOn = dto.startsOn ? toDateOnly(dto.startsOn) : null, endsOn = dto.endsOn ? toDateOnly(dto.endsOn) : null;
    if (startsOn && endsOn && endsOn < startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    const data = { ...dto, percent: dto.percent ?? null, amountMinor: dto.amountMinor ?? null, code: dto.code.trim().toUpperCase(), startsOn, endsOn };
    if (await this.prisma.discountCode.count({ where: { code: data.code, id: { not: id ?? undefined } } })) throw new ConflictException('هذا الرمز مستعمل');
    const c = id ? await this.prisma.discountCode.update({ where: { id }, data }) : await this.prisma.discountCode.create({ data });
    await this.audit.log({ userId: user.id, action: 'DISCOUNT_SAVED', entity: 'DiscountCode', entityId: c.id, details: { ...dto } });
    return c;
  }

  // ------------------------------------------------------------ الحملات
  async campaigns() {
    const rows = await this.prisma.campaign.findMany({
      orderBy: { createdAt: 'desc' },
      include: { inquiries: { select: { status: true, phone: true } }, codes: { include: { redemptions: { where: { releasedAt: null }, include: { invoice: { select: { paidMinor: true, refundedMinor: true } } } } } } },
    });
    return rows.map(({ inquiries, codes, ...c }) => {
      const red = codes.flatMap((x) => x.redemptions);
      return { ...c, inquiries: inquiries.length, enrolled: inquiries.filter((i) => i.status === 'ENROLLED').length, redemptions: red.length, discountMinor: red.reduce((a, r) => a + r.amountMinor, 0), revenueMinor: red.reduce((a, r) => a + r.invoice.paidMinor - r.invoice.refundedMinor, 0) };
    });
  }
  async saveCampaign(user: AuthUser, id: string | null, dto: { name: string; slug: string; channel: string; costMinor?: number; startsOn?: string; endsOn?: string; isActive?: boolean }) {
    const data = { ...dto, startsOn: dto.startsOn ? toDateOnly(dto.startsOn) : null, endsOn: dto.endsOn ? toDateOnly(dto.endsOn) : null };
    if (await this.prisma.campaign.count({ where: { slug: dto.slug, id: { not: id ?? undefined } } })) throw new ConflictException('رابط الحملة مستعمل');
    const c = id ? await this.prisma.campaign.update({ where: { id }, data }) : await this.prisma.campaign.create({ data });
    await this.audit.log({ userId: user.id, action: 'CAMPAIGN_SAVED', entity: 'Campaign', entityId: c.id, details: { ...dto } });
    return c;
  }
  async sources() {
    const [all, ref, camp, enrolled] = await Promise.all([this.prisma.inquiry.count(), this.prisma.inquiry.count({ where: { referralCode: { not: null } } }), this.prisma.inquiry.count({ where: { campaignId: { not: null }, referralCode: null } }), this.prisma.inquiry.count({ where: { status: 'ENROLLED' } })]);
    return { total: all, referral: ref, campaign: camp, direct: all - ref - camp, enrolled };
  }

  /** مصدر طلب التسجيل كما وصل من الرابط. رمز غير صحيح يُهمل ولا يوقف الطلب */
  async source(ref?: string, slug?: string) {
    const [g, c] = await Promise.all([
      ref ? this.prisma.guardian.findUnique({ where: { referralCode: ref.trim().toUpperCase() }, select: { referralCode: true } }) : null,
      slug ? this.prisma.campaign.findFirst({ where: { slug: slug.trim().toLowerCase(), isActive: true }, select: { id: true } }) : null,
    ]);
    return { referralCode: g?.referralCode ?? null, campaignId: c?.id ?? null };
  }

  // ------------------------------------------------------------ الإحالات
  async myReferral(guardianId: string, s: FinanceSettings) {
    let g = await this.prisma.guardian.findUniqueOrThrow({ where: { id: guardianId }, select: { referralCode: true } });
    if (!g.referralCode) {
      await this.prisma.guardian.updateMany({ where: { id: guardianId, referralCode: null }, data: { referralCode: randomCode(7) } });
      g = await this.prisma.guardian.findUniqueOrThrow({ where: { id: guardianId }, select: { referralCode: true } });
    }
    const rows = await this.prisma.referral.findMany({ where: { referrerId: guardianId }, orderBy: { createdAt: 'desc' }, select: { id: true, status: true, rewardMinor: true, createdAt: true, qualifiedAt: true } });
    // بلا أسماء: لا تُكشف بيانات عائلة لعائلة أخرى
    return { code: g.referralCode, rewardMinor: s.referralRewardMinor, minPaidMinor: s.referralMinPaidMinor, items: rows };
  }

  async referrals() {
    const who = { select: { id: true, user: { select: { fullName: true, phone: true } } } };
    return this.prisma.referral.findMany({ include: { referrer: who, referred: who }, orderBy: { createdAt: 'desc' }, take: 500 });
  }

  /** يربط ولي أمر جديداً بمن أحاله، إن وصل طلب تسجيله برمز إحالة من الهاتف نفسه */
  async attribute(referredId: string) {
    const g = await this.prisma.guardian.findUniqueOrThrow({ where: { id: referredId }, include: { user: true, referredBy: true } });
    const key = phoneKey(g.user.phone);
    if (g.referredBy || key.length < 7) return null;
    const inq = await this.prisma.inquiry.findFirst({ where: { referralCode: { not: null }, phone: { endsWith: key.slice(-7) } }, orderBy: { createdAt: 'asc' } });
    if (!inq || phoneKey(inq.phone) !== key) return null;
    return this.link(inq.referralCode!, referredId).catch(() => null);
  }

  async link(code: string, referredId: string) {
    const [referrer, referred] = await Promise.all([
      this.prisma.guardian.findUnique({ where: { referralCode: code.trim().toUpperCase() }, include: { user: true, students: true } }),
      this.prisma.guardian.findUnique({ where: { id: referredId }, include: { user: true, students: true, referredBy: true } }),
    ]);
    if (!referrer || !referred) throw new BadRequestException('رمز الإحالة غير صحيح');
    if (referred.referredBy) throw new ConflictException('سُجلت إحالة لولي الأمر هذا من قبل');
    const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
    const kids = new Set(referrer.students.map((s) => s.studentId));
    if (referrer.id === referred.id || phoneKey(referrer.user.phone) === phoneKey(referred.user.phone) && !!phoneKey(referred.user.phone) || same(referrer.user.email, referred.user.email) || referred.students.some((s) => kids.has(s.studentId)))
      throw new BadRequestException('لا يمكن لولي الأمر أن يحيل نفسه أو أسرته');
    if (await this.prisma.invoice.count({ where: { guardianId: referredId, paidMinor: { gt: 0 } } })) throw new BadRequestException('الإحالة للعملاء الجدد فقط، ولهذا الحساب مدفوعات سابقة');
    return this.prisma.referral.create({ data: { referrerId: referrer.id, referredId } });
  }

  async linkByAdmin(user: AuthUser, dto: { code: string; guardianId: string }) {
    const r = await this.link(dto.code, dto.guardianId);
    await this.audit.log({ userId: user.id, action: 'REFERRAL_LINKED', entity: 'Referral', entityId: r.id });
    return r;
  }

  async rejectReferral(user: AuthUser, id: string, reason: string) {
    const r = await this.prisma.referral.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', rejectReason: reason } });
    if (!r.count) throw new BadRequestException('تُرفض الإحالة قبل استحقاق مكافأتها فقط');
    await this.audit.log({ userId: user.id, action: 'REFERRAL_REJECTED', entity: 'Referral', entityId: id, details: { reason } });
    return { message: 'تم رفض الإحالة' };
  }

  /** بعد دفع فاتورة: تُستحق المكافأة عندما يبلغ النقد المحصّل من المُحال الحد الأدنى */
  async qualify(tx: Tx, guardianId: string) {
    const s = await tx.financeSettings.findUnique({ where: { id: 1 } });
    if (!s?.referralEnabled || s.referralRewardMinor <= 0) return null;
    const r = await tx.referral.findUnique({ where: { referredId: guardianId }, include: { referrer: { select: { userId: true } } } });
    if (r?.status !== 'PENDING') return null;
    const paid = await this.cashFrom(tx, guardianId);
    if (paid <= 0 || paid < s.referralMinPaidMinor) return null;
    const won = await tx.referral.updateMany({ where: { id: r.id, status: 'PENDING' }, data: { status: 'QUALIFIED', qualifiedAt: new Date(), rewardMinor: s.referralRewardMinor } });
    if (!won.count) return null;
    await tx.creditEntry.create({ data: { guardianId: r.referrerId, amountMinor: s.referralRewardMinor, reason: 'مكافأة إحالة', referralId: r.id } });
    return { userId: r.referrer.userId, amountMinor: s.referralRewardMinor };
  }

  /** استرداد دفعة المُحال يسحب المكافأة إن هبط ما دفعه تحت الحد */
  async reverse(tx: Tx, guardianId: string) {
    const r = await tx.referral.findUnique({ where: { referredId: guardianId } });
    if (r?.status !== 'QUALIFIED' || !r.rewardMinor) return;
    const s = await tx.financeSettings.findUniqueOrThrow({ where: { id: 1 } });
    const paid = await this.cashFrom(tx, guardianId);
    if (paid > 0 && paid >= s.referralMinPaidMinor) return;
    await tx.referral.update({ where: { id: r.id }, data: { status: 'REJECTED', rejectReason: 'استُردت دفعة المُحال' } });
    await tx.creditEntry.create({ data: { guardianId: r.referrerId, amountMinor: -r.rewardMinor, reason: 'سحب مكافأة إحالة بعد استرداد الدفعة' } });
  }

  private async cashFrom(tx: Tx, guardianId: string) {
    const g = await tx.payment.groupBy({ by: ['kind'], where: { invoice: { guardianId }, method: { not: 'CREDIT' }, kind: { not: 'FAILED' } }, _sum: { amountMinor: true } });
    return g.reduce((a, x) => a + (x.kind === 'REFUND' ? -1 : 1) * (x._sum.amountMinor ?? 0), 0);
  }
}
