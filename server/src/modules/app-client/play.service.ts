import { BadRequestException, ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AuthUser } from '../../common/auth-user';
import { today } from '../../common/utils';
import { AuditService } from '../../core/audit.service';
import { googleToken, serviceAccount } from '../../core/google';
import { NotifyService } from '../../core/notify.service';
import { PrismaService } from '../../prisma/prisma.service';

const DAY = 86_400_000;
const ENTITLED = ['ACTIVE', 'IN_GRACE_PERIOD', 'CANCELED'];
interface GoogleSub {
  subscriptionState: string; latestOrderId?: string; acknowledgementState?: string;
  lineItems?: { productId: string; expiryTime?: string; autoRenewingPlan?: { autoRenewEnabled?: boolean } }[];
  externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
}

/**
 * الشراء داخل تطبيق أندرويد. الخادم يسأل Google عن كل عملية، وصاحبها والطفل يُعرفان من المعرّف الذي حفظته Google مع الشراء.
 * مطفأ ما لم يُضبط PLAY_SERVICE_ACCOUNT وPLAY_BILLING=true معاً.
 */
@Injectable()
export class PlayService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService) {}
  get enabled() { return process.env.PLAY_BILLING === 'true' && !!serviceAccount('PLAY_SERVICE_ACCOUNT'); }
  private get pkg() { return process.env.PLAY_PACKAGE || 'online.harfp.app'; }
  private accountId(guardianId: string, studentId: string) { return createHash('sha256').update(`${guardianId}:${studentId}`).digest('hex'); }

  private async google(path: string, method = 'GET') {
    const a = serviceAccount('PLAY_SERVICE_ACCOUNT');
    if (!a) throw new ServiceUnavailableException('الشراء داخل التطبيق غير متاح حالياً');
    let r: Response;
    try {
      const token = await googleToken(a, 'https://www.googleapis.com/auth/androidpublisher');
      r = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${this.pkg}/purchases/${path}`, { method, headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new ServiceUnavailableException('تعذر التحقق من الشراء لدى Google. سيُعاد التحقق تلقائياً');
    }
    if (r.status === 400 || r.status === 404 || r.status === 410) throw new BadRequestException('عملية الشراء غير صالحة');
    if (!r.ok) throw new ServiceUnavailableException('تعذر التحقق من الشراء لدى Google. سيُعاد التحقق تلقائياً');
    return r;
  }

  async catalog(user: AuthUser) {
    if (user.role !== 'PARENT' || !this.enabled) return { enabled: false, plans: [], children: [] };
    const [plans, kids] = await Promise.all([
      this.prisma.plan.findMany({ where: { isActive: true, playProductId: { not: null } }, orderBy: { sortOrder: 'asc' }, select: { id: true, name: true, description: true, months: true, playProductId: true } }),
      this.prisma.studentGuardian.findMany({ where: { guardianId: user.guardianId, authorized: true }, include: { student: { select: { fullName: true, status: true } } } }),
    ]);
    return { enabled: plans.length > 0, plans, children: kids.filter((k) => k.student.status === 'ACTIVE').map((k) => ({ id: k.studentId, fullName: k.student.fullName, accountId: this.accountId(user.guardianId!, k.studentId) })) };
  }

  async claim(user: AuthUser, token: string) {
    if (user.role !== 'PARENT') throw new ForbiddenException('ليس لديك صلاحية للوصول');
    if (!this.enabled) throw new ServiceUnavailableException('الشراء داخل التطبيق غير متاح حالياً');
    const g = (await (await this.google(`subscriptionsv2/tokens/${encodeURIComponent(token)}`)).json()) as GoogleSub;
    const id = g.externalAccountIdentifiers?.obfuscatedExternalAccountId;
    const link = (await this.prisma.studentGuardian.findMany({ where: { guardianId: user.guardianId, authorized: true } })).find((k) => this.accountId(k.guardianId, k.studentId) === id);
    if (!link) throw new ForbiddenException('هذا الشراء مسجل لحساب آخر');
    const productId = g.lineItems?.[0]?.productId ?? '';
    const plan = await this.prisma.plan.findUnique({ where: { playProductId: productId } });
    if (!plan) throw new BadRequestException('الباقة غير متاحة');
    await this.prisma.playPurchase.createMany({ data: [{ token, productId, guardianId: link.guardianId, studentId: link.studentId, planId: plan.id, state: 'PENDING' }], skipDuplicates: true });
    return this.apply(token, g);
  }

  private async apply(token: string, g: GoogleSub) {
    const state = g.subscriptionState.replace('SUBSCRIPTION_STATE_', ''), item = g.lineItems?.[0];
    const expiresAt = item?.expiryTime ? new Date(item.expiryTime) : null;
    const entitled = ENTITLED.includes(state) && !!expiresAt && expiresAt > new Date();
    const out = await this.prisma.$transaction(async (tx) => {
      // قفل الصف: طلبان معاً لا ينشئان اشتراكين لشراء واحد
      await tx.$queryRaw`SELECT 1 FROM "PlayPurchase" WHERE "token" = ${token} FOR UPDATE`;
      const p = await tx.playPurchase.findUniqueOrThrow({ where: { token }, include: { plan: true, guardian: true, subscription: true } });
      let subscriptionId = p.subscriptionId, created = false;
      const startsOn = p.subscription?.startsOn ?? today();
      const endsOn = expiresAt ? new Date(Math.max(+new Date(expiresAt.toISOString().slice(0, 10)), +startsOn)) : startsOn;
      if (subscriptionId) await tx.subscription.update({ where: { id: subscriptionId }, data: { endsOn } });
      else if (entitled) {
        subscriptionId = (await tx.subscription.create({ data: { studentId: p.studentId, guardianId: p.guardianId, planId: p.planId, priceMinor: p.plan.priceMinor, startsOn, endsOn, status: 'ACTIVE' } })).id;
        created = true;
        await this.audit.log({ userId: p.guardian.userId, action: 'PLAY_PURCHASE', entity: 'Subscription', entityId: subscriptionId, details: { product: p.productId, order: g.latestOrderId ?? null } }, tx);
      }
      await tx.playPurchase.update({ where: { token }, data: { state, orderId: g.latestOrderId ?? null, autoRenew: !!item?.autoRenewingPlan?.autoRenewEnabled, expiresAt, checkedAt: new Date(), subscriptionId } });
      return { created, userId: p.guardian.userId, plan: p.plan.name };
    });
    // Google تلغي الشراء وتعيد المال إن لم يُؤكد خلال ثلاثة أيام، فيُعاد التأكيد في كل فحص حتى ينجح
    if (entitled && g.acknowledgementState !== 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED') await this.google(`subscriptions/${encodeURIComponent(item!.productId)}/tokens/${encodeURIComponent(token)}:acknowledge`, 'POST').catch(() => undefined);
    if (out.created) await this.notify.notify([out.userId], { type: 'SUBSCRIPTION', title: 'تم تفعيل الاشتراك', body: out.plan, link: '/parent/billing' });
    return { state, active: entitled, expiresAt };
  }

  /** تجديد واسترداد وإلغاء: يُسأل عنها Google كل يوم، وكل ساعة لما انتهت مدته أو لم يكتمل */
  async sync(now = new Date()) {
    if (!this.enabled) return 0;
    const rows = await this.prisma.playPurchase.findMany({
      where: { OR: [{ state: { not: 'EXPIRED' }, checkedAt: { lt: new Date(+now - DAY) } }, { state: { notIn: ['EXPIRED'] }, OR: [{ expiresAt: { lt: now } }, { state: 'PENDING' }], checkedAt: { lt: new Date(+now - DAY / 25) } }] },
      take: 500, orderBy: { checkedAt: 'asc' },
    });
    for (const p of rows) {
      try {
        await this.apply(p.token, (await (await this.google(`subscriptionsv2/tokens/${encodeURIComponent(p.token)}`)).json()) as GoogleSub);
      } catch (e) {
        // رمز لم تعد Google تعرفه: انتهى نهائياً. وأي عطل آخر يُعاد لاحقاً
        if (e instanceof BadRequestException) await this.prisma.playPurchase.update({ where: { id: p.id }, data: { state: 'EXPIRED', checkedAt: now } });
      }
    }
    return rows.length;
  }
}
