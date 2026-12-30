import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ownFiles } from '../../core/attachments';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { paginate, toDateOnly, today } from '../../common/utils';
import { FinanceService, money } from './finance.service';

export interface AccountInput { kind: string; name: string; holder?: string; number?: string; bankName?: string; iban?: string; swift?: string; currency?: string; instructions?: string; qrId?: string | null; isActive?: boolean; sortOrder?: number }
const proofInclude = {
  invoice: { select: { id: true, number: true, currency: true, totalMinor: true, paidMinor: true, status: true, subscription: { select: { student: { select: { id: true, fullName: true } }, plan: { select: { name: true } } } } } },
  guardian: { select: { id: true, user: { select: { fullName: true, phone: true } } } },
  account: { select: { id: true, name: true, kind: true } },
  attachment: { select: { id: true, originalName: true, mimeType: true, size: true } },
} satisfies Prisma.PaymentProofInclude;

/** حسابات استقبال المال، وإثباتات التحويل التي يرفعها أولياء الأمور وتراجعها الإدارة */
@Injectable()
export class PaymentsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private finance: FinanceService) {}

  // ------------------------------------------------------------ الحسابات
  accounts(user: AuthUser) {
    if (user.role === 'TEACHER' || (user.role === 'ADMIN' && !user.permissions.includes('finance.view'))) throw new ForbiddenException(NO_ACCESS);
    return this.prisma.paymentAccount.findMany({ where: user.role === 'PARENT' ? { isActive: true } : {}, orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] });
  }

  async saveAccount(user: AuthUser, id: string | null, d: AccountInput) {
    // النقد يُسلّم باليد: لا رقم حساب له ولا رمز
    if (d.kind === 'CASH') d = { ...d, number: '', bankName: '', iban: '', swift: '', qrId: null };
    else if (!d.number && !d.iban && !d.qrId) throw new BadRequestException('اكتب رقم الحساب أو أضف صورة الرمز');
    const old = id ? await this.prisma.paymentAccount.findUnique({ where: { id } }) : null;
    if (id && !old) throw new NotFoundException('الحساب غير موجود');
    const a = await this.prisma.$transaction(async (tx) => {
      if (d.qrId && d.qrId !== old?.qrId) await ownFiles(tx, user, [d.qrId], { images: true });
      const row = id ? await tx.paymentAccount.update({ where: { id }, data: { ...d } }) : await tx.paymentAccount.create({ data: { ...d } });
      // تغيير رقم حساب يستقبل المال يبقى أثره كاملاً: القديم والجديد
      await this.audit.log({ userId: user.id, action: 'PAYMENT_ACCOUNT_SAVED', entity: 'PaymentAccount', entityId: row.id, details: { ...d }, before: old ? { name: old.name, holder: old.holder, number: old.number, iban: old.iban, qrId: old.qrId, isActive: old.isActive } : undefined }, tx);
      return row;
    });
    return a;
  }

  async removeAccount(user: AuthUser, id: string) {
    if (await this.prisma.paymentProof.count({ where: { accountId: id } }) || (await this.prisma.payment.count({ where: { accountId: id } }))) throw new ConflictException('على هذا الحساب مدفوعات مسجلة. أوقفه بدل حذفه');
    await this.prisma.paymentAccount.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'PAYMENT_ACCOUNT_DELETED', entity: 'PaymentAccount', entityId: id });
    return { message: 'حُذف الحساب' };
  }

  // ------------------------------------------------------------ إثبات الدفع
  async submit(user: AuthUser, invoiceId: string, d: { accountId: string; amountMinor: number; paidOn: string; reference?: string; note?: string; attachmentId?: string }) {
    if (!user.guardianId) throw new ForbiddenException(NO_ACCESS);
    const paidOn = toDateOnly(d.paidOn);
    if (paidOn > today()) throw new BadRequestException('تاريخ الدفع في المستقبل');
    const p = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Invoice" WHERE "id" = ${invoiceId} FOR UPDATE`;
      const i = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!i || i.guardianId !== user.guardianId) throw new NotFoundException('الفاتورة غير موجودة');
      if (i.status !== 'OPEN') throw new BadRequestException(i.status === 'PAID' ? 'هذه الفاتورة مدفوعة' : 'الفاتورة ملغاة');
      if (d.amountMinor > i.totalMinor - i.paidMinor) throw new BadRequestException('المبلغ أكبر من المتبقي على الفاتورة');
      if (await tx.paymentProof.count({ where: { invoiceId, status: 'PENDING' } })) throw new ConflictException('أرسلت إثباتاً لهذه الفاتورة، وهو قيد المراجعة');
      const account = await tx.paymentAccount.findFirst({ where: { id: d.accountId, isActive: true } });
      if (!account) throw new BadRequestException('حساب الدفع المختار لم يعد متاحاً');
      if (!d.attachmentId && account.kind !== 'CASH') throw new BadRequestException('أرفق صورة الإثبات');
      if (d.attachmentId) await ownFiles(tx, user, [d.attachmentId]);
      const row = await tx.paymentProof.create({ data: { invoiceId, guardianId: user.guardianId!, accountId: d.accountId, amountMinor: d.amountMinor, paidOn, reference: d.reference || null, note: d.note || null, attachmentId: d.attachmentId ?? null }, include: proofInclude });
      await this.audit.log({ userId: user.id, action: 'PAYMENT_PROOF_SENT', entity: 'PaymentProof', entityId: row.id, details: { invoice: row.invoice.number, amount: d.amountMinor, account: account.name } }, tx);
      return row;
    });
    const cash = p.account.kind === 'CASH';
    await this.notify.notify(await this.notify.adminUserIds('payments.approve'), { type: 'PAYMENT_PROOF', title: cash ? 'دفعة نقدية بانتظار تأكيد الاستلام' : 'إثبات دفع بانتظار المراجعة', body: `${p.guardian.user.fullName} — ${p.invoice.number} — ${money(p.amountMinor, p.invoice.currency)}`, link: '/admin/finance?tab=proofs' });
    return { message: cash ? 'وصل إشعارك. تُسجل الدفعة حين تؤكد الإدارة استلام المبلغ' : 'وصل إثبات الدفع. سنخبرك بعد مراجعته', id: p.id };
  }

  async proofs(q: { status?: string; page?: number; pageSize?: number }) {
    const p = paginate(q.page, q.pageSize), where = q.status ? { status: q.status } : {};
    const [items, total, pending] = await Promise.all([
      this.prisma.paymentProof.findMany({ where, include: proofInclude, orderBy: { createdAt: q.status === 'PENDING' ? 'asc' : 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.paymentProof.count({ where }), this.prisma.paymentProof.count({ where: { status: 'PENDING' } }),
    ]);
    return { items, total, pending, page: p.page, pageSize: p.pageSize };
  }

  private async proof(id: string) {
    const p = await this.prisma.paymentProof.findUnique({ where: { id }, include: { ...proofInclude, guardian: { select: { userId: true } } } });
    if (!p) throw new NotFoundException('إثبات الدفع غير موجود');
    return p;
  }

  /** الاعتماد يسجل دفعة رقم طلبها معرّف الإثبات، فتكراره أو ضغطتان معاً لا يسجلان دفعتين */
  async approve(user: AuthUser, id: string, d: { amountMinor?: number }) {
    const p = await this.proof(id);
    const cash = p.account.kind === 'CASH';
    const claimed = await this.prisma.paymentProof.updateMany({ where: { id, OR: [{ status: 'PENDING' }, { status: 'APPROVED', paymentId: null }] }, data: { status: 'APPROVED', reviewedById: user.id, reviewedAt: new Date(), rejectReason: null } });
    if (!claimed.count) throw new ConflictException(p.status === 'APPROVED' ? 'اعتُمد هذا الإثبات من قبل' : 'رُفض هذا الإثبات من قبل');
    try {
      const inv = await this.finance.pay(user, p.invoiceId, { requestId: id, amountMinor: d.amountMinor ?? p.amountMinor, method: cash ? 'CASH' : 'TRANSFER', receivedOn: p.paidOn.toISOString().slice(0, 10), reference: p.reference ?? undefined, note: cash ? 'استُلم نقداً' : `إثبات تحويل — ${p.account.name}`, accountId: p.accountId });
      const pay = await this.prisma.payment.findUniqueOrThrow({ where: { requestId: id } });
      await this.prisma.paymentProof.update({ where: { id }, data: { paymentId: pay.id } });
      await this.audit.log({ userId: user.id, action: 'PAYMENT_PROOF_APPROVED', entity: 'PaymentProof', entityId: id, details: { invoice: p.invoice.number, amount: pay.amountMinor, sent: p.amountMinor } });
      return inv;
    } catch (e) {
      // لم تُسجل دفعة (كأن دُفعت الفاتورة نقداً في الأثناء): يعود الإثبات إلى المراجعة
      if (!(await this.prisma.payment.count({ where: { requestId: id } }))) await this.prisma.paymentProof.update({ where: { id }, data: { status: 'PENDING', reviewedAt: null, reviewedById: null } });
      throw e;
    }
  }

  async reject(user: AuthUser, id: string, reason: string) {
    const p = await this.proof(id);
    const r = await this.prisma.paymentProof.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', rejectReason: reason, reviewedById: user.id, reviewedAt: new Date() } });
    if (!r.count) throw new ConflictException('رُوجع هذا الإثبات من قبل');
    await this.audit.log({ userId: user.id, action: 'PAYMENT_PROOF_REJECTED', entity: 'PaymentProof', entityId: id, details: { invoice: p.invoice.number, amount: p.amountMinor, reason } });
    await this.notify.notify([p.guardian.userId], { type: 'PAYMENT', title: p.account.kind === 'CASH' ? 'لم يُؤكد استلام المبلغ النقدي' : 'رُفض إثبات الدفع', body: `${p.invoice.number} — ${reason}`, link: '/parent/billing' });
    return { message: 'رُفض الإثبات وأُشعر ولي الأمر بالسبب' };
  }
}
