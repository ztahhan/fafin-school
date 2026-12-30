import { BadRequestException, HttpException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { MailService } from '../../core/mail.service';
import { ADMIN_ROLES } from '../../common/permissions';
import type { AuthUser } from '../../common/auth-user';
import { paginate } from '../../common/utils';
import { validatePasswordStrength } from '../auth/auth.module';

const DAY = 86_400_000;
export const INVITE_DAYS = 7;
const PER_DAY = 5;
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const siteUrl = () => process.env.PUBLIC_URL || 'https://harfp.online';
const ROLE_EN = { SUPER: 'Super Admin', ADMIN: 'Admin', ACADEMIC: 'Academic Manager', FINANCIAL: 'Financial Manager', SUPPORT: 'Support Manager', HR: 'HR Manager' };

/** دعوة صاحب الحساب ليؤكد بريده ويضع كلمة مروره بنفسه. الرمز في البريد وحده، ولا يعود في أي رد */
@Injectable()
export class InvitationsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService) {}

  private open = { acceptedAt: null, revokedAt: null } satisfies Prisma.InvitationWhereInput;

  /** يرسل دعوة، وتبطل كل دعوة سابقة للحساب نفسه */
  async send(actor: AuthUser, userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!u) throw new NotFoundException('المستخدم غير موجود');
    if (!u.pendingInvite) throw new BadRequestException('فُعّل هذا الحساب من قبل');
    if (!u.email) throw new BadRequestException('أضف بريد صاحب الحساب أولاً');
    if ((await this.prisma.invitation.count({ where: { userId, createdAt: { gt: new Date(Date.now() - DAY) } } })) >= PER_DAY) throw new HttpException('أُرسلت دعوات كثيرة إلى هذا الحساب اليوم. حاول غداً', 429);
    const token = randomBytes(32).toString('base64url'), lang = u.language === 'en' ? 'en' : 'ar', ar = lang === 'ar';
    const resent = await this.prisma.invitation.updateMany({ where: { userId, ...this.open }, data: { revokedAt: new Date() } });
    const row = await this.prisma.invitation.create({ data: { userId, email: u.email.toLowerCase(), tokenHash: hash(token), expiresAt: new Date(Date.now() + INVITE_DAYS * DAY), createdById: actor.id } });
    const as = u.role === 'ADMIN' ? (ar ? ADMIN_ROLES[u.adminRole ?? 'ADMIN'] : ROLE_EN[u.adminRole ?? 'ADMIN']) : u.role === 'TEACHER' ? (ar ? 'معلم' : 'teacher') : ar ? 'ولي أمر' : 'parent';
    const title = ar ? 'دعوة إلى منصة حرف التعليمية' : 'Your invitation to HARF Educational Platform', button = ar ? 'تفعيل الحساب' : 'Activate my account';
    const body = ar
      ? `مرحباً ${u.fullName}،\n\nأنشأنا لك حساباً في منصة حرف التعليمية بصفة: ${as}.\nاسم المستخدم: ${u.username}\n\nاضغط الزر لاختيار كلمة مرورك. يعمل مرة واحدة خلال ${INVITE_DAYS} أيام.\n\nإن لم تكن تتوقع هذه الرسالة فتجاهلها، ولن يُفعّل الحساب.`
      : `Hello ${u.fullName},\n\nWe created an account for you on HARF Educational Platform as: ${as}.\nUsername: ${u.username}\n\nPress the button to choose your password. It works once, within ${INVITE_DAYS} days.\n\nIf you did not expect this email, ignore it and the account will stay inactive.`;
    // الرمز بعد # فلا يصل إلى سجلات الخوادم ولا إلى ترويسة Referer
    const error = await this.mail.send(row.email, title, { lang, from: 'no-reply', title, body, button: { text: button, url: `${siteUrl()}/invitation#${token}` }, closing: ar ? 'فريق منصة حرف التعليمية' : 'The Harf team' }, row.id);
    if (error) await this.prisma.invitation.update({ where: { id: row.id }, data: { error } });
    await this.audit.log({ userId: actor.id, action: resent.count ? 'INVITATION_RESENT' : 'INVITATION_SENT', entity: 'User', entityId: userId, details: { invitationId: row.id, delivered: !error, expiresAt: row.expiresAt } });
    return { sent: !error, error, expiresAt: row.expiresAt, message: error ? `حُفظ الحساب، لكن لم تُرسل الدعوة: ${error}` : 'أُرسلت الدعوة إلى بريد صاحب الحساب' };
  }

  async revoke(actor: AuthUser, userId: string) {
    const r = await this.prisma.invitation.updateMany({ where: { userId, ...this.open }, data: { revokedAt: new Date() } });
    if (!r.count) throw new BadRequestException('لا دعوة مفتوحة لهذا الحساب');
    await this.audit.log({ userId: actor.id, action: 'INVITATION_REVOKED', entity: 'User', entityId: userId });
    return { message: 'أُلغيت الدعوة، ولن يعمل رابطها' };
  }

  async list(q: { page?: number; status?: string; roles: Prisma.UserWhereInput }) {
    const { skip, take, page, pageSize } = paginate(q.page), now = new Date();
    const by: Record<string, Prisma.InvitationWhereInput> = { PENDING: { ...this.open, expiresAt: { gt: now } }, EXPIRED: { ...this.open, expiresAt: { lte: now } }, ACCEPTED: { acceptedAt: { not: null } }, REVOKED: { revokedAt: { not: null } } };
    const where: Prisma.InvitationWhereInput = { ...(q.status ? by[q.status] : {}), user: q.roles };
    const [rows, total] = await Promise.all([
      this.prisma.invitation.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take, select: { id: true, userId: true, email: true, expiresAt: true, acceptedAt: true, revokedAt: true, error: true, createdAt: true, createdById: true, user: { select: { fullName: true, role: true, adminRole: true, pendingInvite: true } } } }),
      this.prisma.invitation.count({ where }),
    ]);
    const by2 = new Map((await this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.createdById ?? []) } }, select: { id: true, fullName: true } })).map((u) => [u.id, u.fullName]));
    return { items: rows.map(({ createdById, ...r }) => ({ ...r, createdBy: createdById ? (by2.get(createdById) ?? null) : null, status: r.acceptedAt ? 'ACCEPTED' : r.revokedAt ? 'REVOKED' : r.expiresAt <= now ? 'EXPIRED' : 'PENDING' })), total, page, pageSize };
  }

  // ------------------------------------------------------------ صاحب الدعوة
  private async find(token: string) {
    const r = await this.prisma.invitation.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
    if (!r || r.acceptedAt || r.revokedAt || r.expiresAt <= new Date() || !r.user.pendingInvite || r.user.closedAt || r.user.email?.toLowerCase() !== r.email) throw new BadRequestException('الدعوة غير صالحة أو انتهت مدتها. اطلب من الإدارة دعوة جديدة');
    return r;
  }
  async check(token: string) {
    const { user: u, expiresAt } = await this.find(token);
    return { fullName: u.fullName, username: u.username, role: u.role, adminRole: u.role === 'ADMIN' ? (u.adminRole ?? 'ADMIN') : null, expiresAt };
  }
  async accept(token: string, password: string) {
    const r = await this.find(token);
    validatePasswordStrength(password);
    const passwordHash = await bcrypt.hash(password, 10);
    await this.prisma.$transaction(async (tx) => {
      // طلبان معاً: يفوز واحد
      const n = await tx.invitation.updateMany({ where: { id: r.id, ...this.open, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
      if (!n.count) throw new BadRequestException('الدعوة غير صالحة أو انتهت مدتها. اطلب من الإدارة دعوة جديدة');
      await tx.user.update({ where: { id: r.userId }, data: { passwordHash, pendingInvite: false, isActive: true, mustChangePassword: false, emailVerifiedAt: new Date(), tokenVersion: { increment: 1 } } });
      await this.audit.log({ userId: r.userId, action: 'INVITATION_ACCEPTED', entity: 'User', entityId: r.userId, details: { invitationId: r.id } }, tx);
    });
    return { message: 'فُعّل حسابك. سجّل الدخول باسم المستخدم وكلمة المرور', username: r.user.username };
  }
}
