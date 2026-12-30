import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AdminRole, Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes, randomInt } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NO_ACCESS } from '../../core/scope.service';
import { linkApplication } from '../../core/applications';
import { loginAttempts } from '../../core/login-attempts';
import { PermissionsService } from '../../core/permissions.service';
import { ADMIN_ONLY_PERMISSIONS, ADMIN_ROLES, ALL_PERMISSIONS, CRITICAL_PERMISSIONS, IMPLIED, LOCKED_ADMIN_PERMISSIONS, PERMISSIONS, Permission } from '../../common/permissions';
import { assertRecentPassword, type AuthUser } from '../../common/auth-user';
import { phoneSearch } from '../../common/phone';
import { paginate } from '../../common/utils';
import { validatePasswordStrength } from '../auth/auth.module';

export interface AccountInput {
  username?: string;
  password?: string;
  fullName: string;
  role: Role;
  phone?: string | null;
  email?: string | null;
  language?: string | null;
  adminRole?: AdminRole;
  /** بلا كلمة مرور: يضعها صاحب الحساب من رابط الدعوة */
  invite?: boolean;
}
export type Action = 'view' | 'create' | 'edit' | 'suspend';
export type Status = 'ACTIVE' | 'INVITED' | 'SUSPENDED' | 'CLOSED';
export interface UsersQuery { role?: Role; adminRole?: AdminRole; status?: Status; search?: string; active?: string; from?: string; to?: string; sort?: string; page?: number; pageSize?: number }
const STATUS: Record<Status, Prisma.UserWhereInput> = {
  ACTIVE: { isActive: true },
  INVITED: { pendingInvite: true, closedAt: null },
  SUSPENDED: { isActive: false, pendingInvite: false, closedAt: null },
  CLOSED: { closedAt: { not: null } },
};
const TYPE_PERMISSION: Record<Role, { view: Permission; manage: Permission }> = {
  ADMIN: { view: 'admins.manage', manage: 'admins.manage' },
  TEACHER: { view: 'teachers.view', manage: 'teachers.manage' },
  PARENT: { view: 'guardians.view', manage: 'guardians.manage' },
};

const USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  phone: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  adminRole: true,
  pendingInvite: true,
  suspendedAt: true,
  suspendReason: true,
  closedAt: true,
  lockedUntil: true,
  emailVerifiedAt: true,
  language: true,
  teacher: { select: { id: true } },
  guardian: { select: { id: true } },
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;
const view = ({ teacher, guardian, ...u }: Row) => ({
  ...u, adminRole: u.role === 'ADMIN' ? (u.adminRole ?? 'ADMIN') : null, teacherId: teacher?.id ?? null, guardianId: guardian?.id ?? null, locked: !!u.lockedUntil && u.lockedUntil > new Date(),
  status: (u.closedAt ? 'CLOSED' : u.pendingInvite ? 'INVITED' : u.isActive ? 'ACTIVE' : 'SUSPENDED') as Status,
});

/** كلمة مرور مؤقتة سهلة القراءة: حروف وأرقام */
export function generateTempPassword() {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  let s = '';
  for (let i = 0; i < 4; i++) s += letters[randomInt(letters.length)];
  return `${s}${randomInt(1000, 9999)}`;
}

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private audit: AuditService, private perms: PermissionsService) {}

  /** ينشئ حساباً ضمن معاملة. إن لم تُحدد كلمة مرور تُولَّد مؤقتة ويُلزم المستخدم بتغييرها */
  async createAccount(tx: Prisma.TransactionClient, input: AccountInput) {
    let username = input.username?.trim().toLowerCase();
    if (username && !/^[a-z0-9._-]{3,40}$/.test(username)) {
      throw new BadRequestException('اسم المستخدم يجب أن يكون بالأحرف اللاتينية أو الأرقام (3 أحرف على الأقل)');
    }
    if (!username) {
      const prefix = input.role === 'TEACHER' ? 't' : input.role === 'PARENT' ? 'p' : 'a';
      do {
        username = `${prefix}${randomInt(10000, 99999)}`;
      } while (await tx.user.findUnique({ where: { username } }));
    } else if (await tx.user.findUnique({ where: { username } })) {
      throw new ConflictException('اسم المستخدم مستخدم مسبقاً');
    }
    if (input.invite) {
      if (input.password) throw new BadRequestException('صاحب الدعوة يختار كلمة مروره بنفسه');
      if (!input.email) throw new BadRequestException('الدعوة تحتاج إلى بريد صاحب الحساب');
      if (await tx.user.count({ where: { role: input.role, email: { equals: input.email, mode: 'insensitive' }, closedAt: null } })) throw new ConflictException('لهذا البريد حساب من النوع نفسه');
    }
    const tempPassword = input.password || input.invite ? undefined : generateTempPassword();
    if (input.password) validatePasswordStrength(input.password);
    const user = await tx.user.create({
      data: {
        username,
        fullName: input.fullName.trim(),
        role: input.role,
        phone: input.phone || null,
        email: input.email?.toLowerCase() || null,
        language: input.language || null,
        adminRole: input.role === 'ADMIN' ? input.adminRole : undefined,
        // حساب مدعو: كلمة عشوائية لا يعرفها أحد، ولا دخول قبل قبول الدعوة
        passwordHash: await bcrypt.hash(input.password ?? tempPassword ?? randomBytes(32).toString('base64url'), 10),
        mustChangePassword: !input.invite,
        pendingInvite: !!input.invite,
        isActive: !input.invite,
      },
      select: USER_SELECT,
    });
    return { user: view(user), tempPassword };
  }

  // -------------------------------------------------- من يدير من
  /**
   * القاعدة الواحدة لكل عملية على حساب: صلاحية العمل، وصلاحية نوع الحساب، ثم ألا تتجاوز
   * صلاحيات الحساب المستهدف صلاحيات من يديره. حساب المدير الأعلى لا يمسه إلا مدير أعلى.
   */
  async assertCan(actor: AuthUser, action: Action, target: { id?: string; role: Role; adminRole?: AdminRole | null; permissionOverrides?: { permission: string; granted: boolean }[] }) {
    const t = TYPE_PERMISSION[target.role], need: Permission[] = [`users.${action}` as Permission, action === 'view' ? t.view : t.manage];
    if (need.some((p) => !actor.permissions.includes(p))) throw new ForbiddenException('ليس لديك صلاحية لتنفيذ هذه العملية');
    if (target.role !== 'ADMIN' || action === 'view' || actor.adminRole === 'SUPER') return;
    if (target.adminRole === 'SUPER') throw new ForbiddenException('حساب المدير الأعلى لا يديره إلا مدير أعلى');
    const theirs = await this.perms.effective({ role: 'ADMIN', adminRole: target.adminRole, permissionOverrides: target.permissionOverrides ?? [] });
    if (theirs.some((p) => !actor.permissions.includes(p))) throw new ForbiddenException('صلاحيات هذا الحساب أوسع من صلاحياتك');
  }
  private async target(actor: AuthUser, id: string, action: Action) {
    const t = await this.prisma.user.findUnique({ where: { id }, include: { permissionOverrides: true, teacher: { select: { id: true } } } });
    if (!t) throw new NotFoundException('المستخدم غير موجود');
    await this.assertCan(actor, action, t);
    if (t.role === 'ADMIN' && action !== 'view' && id !== actor.id) assertRecentPassword(actor);
    return t;
  }
  /** أنواع الحسابات التي يحق له عرضها */
  visible(actor: AuthUser): Prisma.UserWhereInput {
    return { role: { in: (Object.keys(TYPE_PERMISSION) as Role[]).filter((r) => actor.permissions.includes(TYPE_PERMISSION[r].view)) } };
  }
  private async assertNotLast(t: { id: string; adminRole: AdminRole | null; role: Role }) {
    if (t.role !== 'ADMIN') return;
    if ((await this.prisma.user.count({ where: { role: 'ADMIN', isActive: true, id: { not: t.id } } })) < 1) throw new ForbiddenException('لا يمكن إيقاف آخر حساب إداري فعال');
    if (t.adminRole === 'SUPER' && !(await this.prisma.user.count({ where: { adminRole: 'SUPER', isActive: true, id: { not: t.id } } }))) throw new ForbiddenException('هذا آخر مدير أعلى فعّال. عيّن غيره أولاً');
  }

  // -------------------------------------------------- العرض
  private where(actor: AuthUser, q: UsersQuery): Prisma.UserWhereInput {
    const s = q.search?.trim();
    return {
      AND: [
        this.visible(actor),
        q.role ? { role: q.role } : {},
        q.adminRole ? { role: 'ADMIN', ...(q.adminRole === 'ADMIN' ? { OR: [{ adminRole: 'ADMIN' }, { adminRole: null }] } : { adminRole: q.adminRole }) } : {},
        q.status ? STATUS[q.status] : {},
        q.active === 'true' ? { isActive: true } : q.active === 'false' ? { isActive: false } : {},
        q.from || q.to ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to.slice(0, 10)}T23:59:59.999Z`) } : {}) } } : {},
        s ? { OR: [{ fullName: { contains: s, mode: 'insensitive' } }, { username: { contains: s, mode: 'insensitive' } }, { email: { contains: s, mode: 'insensitive' } }, ...(phoneSearch(s) ? [{ phone: { contains: phoneSearch(s) } }] : [])] } : {},
      ],
    };
  }
  async list(actor: AuthUser, q: UsersQuery) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const where = this.where(actor, q);
    const orderBy: Prisma.UserOrderByWithRelationInput = q.sort === 'name' ? { fullName: 'asc' } : q.sort === 'login' ? { lastLoginAt: { sort: 'desc', nulls: 'last' } } : { createdAt: 'desc' };
    const [items, total] = await Promise.all([this.prisma.user.findMany({ where, select: USER_SELECT, orderBy, skip, take }), this.prisma.user.count({ where })]);
    return { items: items.map(view), total, page, pageSize };
  }
  async export(actor: AuthUser, q: UsersQuery) {
    const rows = await this.prisma.user.findMany({ where: this.where(actor, q), select: USER_SELECT, orderBy: { createdAt: 'desc' }, take: 5000 });
    await this.audit.log({ userId: actor.id, action: 'USERS_EXPORTED', entity: 'User', details: { count: rows.length, role: q.role, status: q.status } });
    return rows.map(view).map((u) => ({ fullName: u.fullName, username: u.username, role: u.role, adminRole: u.adminRole, email: u.email, phone: u.phone, status: u.status, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt }));
  }

  /** أرقام لوحة الحسابات، كل رقم لمن يحق له */
  async summary(actor: AuthUser) {
    const can = (p: Permission) => actor.permissions.includes(p), mine = this.visible(actor), n = (where: Prisma.UserWhereInput) => this.prisma.user.count({ where: { AND: [mine, where] } });
    const invites = (role?: Role) => n({ ...STATUS.INVITED, role });
    const [admins, teachers, parents, students, invitedTeachers, invited, suspended, locked, recent, activity] = await Promise.all([
      can('admins.manage') ? n({ role: 'ADMIN', isActive: true }) : null,
      can('teachers.view') ? this.prisma.teacher.count({ where: { archivedAt: null, user: { isActive: true } } }) : null,
      can('guardians.view') ? n({ role: 'PARENT', isActive: true }) : null,
      can('students.view') ? this.prisma.student.count({ where: { status: 'ACTIVE' } }) : null,
      can('teachers.view') ? invites('TEACHER') : null,
      invites(), n(STATUS.SUSPENDED), n({ lockedUntil: { gt: new Date() } }),
      this.prisma.user.findMany({ where: mine, select: USER_SELECT, orderBy: { createdAt: 'desc' }, take: 6 }),
      can('audit.view') ? this.prisma.auditLog.findMany({ where: { user: { role: 'ADMIN' } }, orderBy: { createdAt: 'desc' }, take: 8, select: { id: true, action: true, entity: true, createdAt: true, user: { select: { fullName: true } } } }) : null,
    ]);
    return { admins, teachers, parents, students, invitedTeachers, invited, suspended, locked, recent: recent.map(view), activity, hasSuper: !!(await this.prisma.user.count({ where: { adminRole: 'SUPER', isActive: true } })) };
  }

  async one(actor: AuthUser, id: string) {
    await this.target(actor, id, 'view');
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id }, select: { ...USER_SELECT, permissionOverrides: true } });
    const seesAudit = actor.permissions.includes('audit.view');
    const [sessions, invitation, done, about, can] = await Promise.all([
      this.prisma.userSession.findMany({ where: { userId: id, revokedAt: null, lastSeenAt: { gt: new Date(Date.now() - 31 * 86_400_000) } }, orderBy: { lastSeenAt: 'desc' }, take: 20, select: { id: true, client: true, userAgent: true, createdAt: true, lastSeenAt: true } }),
      this.prisma.invitation.findFirst({ where: { userId: id }, orderBy: { createdAt: 'desc' }, select: { createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true, error: true } }),
      seesAudit ? this.prisma.auditLog.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, action: true, entity: true, createdAt: true } }) : null,
      seesAudit ? this.prisma.auditLog.findMany({ where: { entity: 'User', entityId: id }, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, action: true, before: true, after: true, details: true, createdAt: true, user: { select: { fullName: true } } } }) : null,
      Promise.all((['edit', 'suspend'] as const).map((a) => this.assertCan(actor, a, u).then(() => true, () => false))),
    ]);
    const { permissionOverrides, ...rest } = u;
    return { ...view(rest), sessions, invitation, activity: done, history: about, canEdit: can[0], canSuspend: can[1], canPermit: can[0] && id !== actor.id && u.role === 'ADMIN' && actor.permissions.includes('permissions.manage'), self: id === actor.id, overrides: permissionOverrides.length };
  }

  // -------------------------------------------------- الإنشاء والتعديل
  /** الأنواع التي يستطيع منحها: صلاحياتها كلها عنده، والمدير الأعلى لا يعيّنه إلا مثله */
  async grantable(actor: AuthUser) {
    const out: AdminRole[] = [];
    if (!actor.permissions.includes('admins.manage')) return out;
    for (const r of Object.keys(ADMIN_ROLES) as AdminRole[]) {
      if (actor.adminRole === 'SUPER') out.push(r);
      else if (r !== 'SUPER' && (await this.perms.effective({ role: 'ADMIN', adminRole: r, permissionOverrides: [] })).every((p) => actor.permissions.includes(p))) out.push(r);
    }
    return out;
  }
  private async assertGrantable(actor: AuthUser, r: AdminRole) {
    if (r === 'SUPER' && actor.adminRole !== 'SUPER') throw new ForbiddenException('لا يعيّن المدير الأعلى إلا مدير أعلى');
    if (!(await this.grantable(actor)).includes(r)) throw new ForbiddenException('لا يمكنك منح نوع حساب صلاحياته أوسع من صلاحياتك');
  }

  async createAdmin(actor: AuthUser, dto: Omit<AccountInput, 'role'> & { applicationId?: string }) {
    const adminRole = dto.adminRole ?? 'ADMIN';
    await this.assertCan(actor, 'create', { role: 'ADMIN', adminRole });
    await this.assertGrantable(actor, adminRole);
    assertRecentPassword(actor);
    if (dto.applicationId && !actor.permissions.includes('teachers.manage')) throw new ForbiddenException(NO_ACCESS);
    return this.prisma.$transaction(async (tx) => {
      const r = await this.createAccount(tx, { ...dto, adminRole, role: 'ADMIN' });
      if (dto.applicationId) await linkApplication(tx, dto.applicationId, r.user.id);
      await this.audit.log({ userId: actor.id, action: 'USER_CREATED', entity: 'User', entityId: r.user.id, details: { role: 'ADMIN', username: r.user.username }, after: { adminRole, email: r.user.email, status: r.user.status } }, tx);
      return r;
    });
  }

  async setAdminRole(actor: AuthUser, id: string, adminRole: AdminRole) {
    const t = await this.target(actor, id, 'edit');
    if (t.role !== 'ADMIN') throw new BadRequestException('هذا ليس حساباً إدارياً');
    if (id === actor.id) throw new ForbiddenException('لا يمكنك تغيير نوع حسابك الشخصي');
    await this.assertGrantable(actor, adminRole);
    const before = t.adminRole ?? 'ADMIN';
    if (before === adminRole) return this.one(actor, id);
    if (before === 'SUPER') await this.assertNotLast(t);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id }, data: { adminRole } });
      // استثناءات النوع السابق لا تنتقل إلى الجديد
      await tx.userPermission.deleteMany({ where: { userId: id } });
      await this.audit.log({ userId: actor.id, action: 'ADMIN_ROLE_CHANGED', entity: 'User', entityId: id, before: { adminRole: before, overrides: t.permissionOverrides.map((o) => ({ permission: o.permission, granted: o.granted })) }, after: { adminRole, overrides: [] } }, tx);
    });
    return this.one(actor, id);
  }

  async update(actor: AuthUser, id: string, dto: { fullName?: string; phone?: string; email?: string; isActive?: boolean; username?: string; language?: string }) {
    const { isActive, ...rest } = dto, fields = Object.keys(rest).filter((k) => rest[k as keyof typeof rest] !== undefined);
    if (fields.length) {
      const t = await this.target(actor, id, 'edit');
      let username: string | undefined;
      if (dto.username && dto.username.toLowerCase() !== t.username) {
        username = dto.username.trim().toLowerCase();
        if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new BadRequestException('اسم المستخدم غير صالح');
        if (await this.prisma.user.findUnique({ where: { username } })) throw new ConflictException('اسم المستخدم مستخدم مسبقاً');
      }
      const email = dto.email === undefined ? undefined : dto.email.toLowerCase() || null, newEmail = email !== undefined && email !== (t.email?.toLowerCase() ?? null);
      const data = { fullName: dto.fullName?.trim() || undefined, phone: dto.phone, language: dto.language, username, ...(newEmail ? { email, emailVerifiedAt: null } : {}) };
      const pick = (o: Record<string, unknown>) => Object.fromEntries(Object.keys(data).filter((k) => k !== 'emailVerifiedAt' && data[k as keyof typeof data] !== undefined && data[k as keyof typeof data] !== t[k as keyof typeof t]).map((k) => [k, o[k] ?? null]));
      await this.prisma.user.update({ where: { id }, data });
      // بريد جديد: الدعوات والروابط المرسلة إلى القديم لا تعمل
      if (newEmail) await this.prisma.invitation.updateMany({ where: { userId: id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      await this.audit.log({ userId: actor.id, action: 'USER_UPDATED', entity: 'User', entityId: id, before: pick(t), after: pick(data) });
    }
    if (isActive !== undefined) await this.setStatus(actor, id, isActive ? 'ACTIVATE' : 'SUSPEND', undefined);
    return view(await this.prisma.user.findUniqueOrThrow({ where: { id }, select: USER_SELECT }));
  }

  /** إيقاف مؤقت، أو إغلاق لمن غادر، أو إعادة تفعيل. لا يُحذف شيء من السجل */
  async setStatus(actor: AuthUser, id: string, action: 'ACTIVATE' | 'SUSPEND' | 'CLOSE', reason?: string) {
    const t = await this.target(actor, id, 'suspend'), now = new Date();
    if (action === 'ACTIVATE') {
      if (t.pendingInvite && !t.closedAt) throw new BadRequestException('الحساب ينتظر أن يقبل صاحبه الدعوة');
    } else {
      if (id === actor.id) throw new ForbiddenException('لا يمكنك إيقاف حسابك الشخصي');
      if (t.isActive) await this.assertNotLast(t);
    }
    const st = (u: { isActive: boolean; closedAt: Date | null; pendingInvite: boolean }) => (u.closedAt ? 'CLOSED' : u.pendingInvite ? 'INVITED' : u.isActive ? 'ACTIVE' : 'SUSPENDED');
    const upcoming = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id },
        data: action === 'ACTIVATE' ? { isActive: !t.pendingInvite, suspendedAt: null, suspendReason: null, closedAt: null, lockedUntil: null }
          : { isActive: false, suspendedAt: now, suspendReason: reason ?? null, ...(action === 'CLOSE' ? { closedAt: now } : {}), tokenVersion: { increment: 1 } },
      });
      if (action !== 'ACTIVATE') {
        await tx.userSession.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: now } });
        await tx.invitation.updateMany({ where: { userId: id, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
        // دعوات أرسلها مدير موقوف إلى مدراء آخرين لا تُقبل بعده
        if (t.role === 'ADMIN') await tx.invitation.updateMany({ where: { createdById: id, acceptedAt: null, revokedAt: null, user: { role: 'ADMIN' } }, data: { revokedAt: now } });
      }
      if (t.teacher && action !== 'SUSPEND') await tx.teacher.update({ where: { id: t.teacher.id }, data: { archivedAt: action === 'CLOSE' ? now : null } });
      await this.audit.log({ userId: actor.id, action: { ACTIVATE: 'USER_ACTIVATED', SUSPEND: 'USER_SUSPENDED', CLOSE: 'USER_CLOSED' }[action], entity: 'User', entityId: id, details: { reason }, before: { status: st(t) }, after: { status: st(u) } }, tx);
      return t.teacher && action !== 'ACTIVATE' ? tx.scheduledLesson.count({ where: { teacherId: t.teacher.id, status: 'SCHEDULED', startsAt: { gt: now } } }) : 0;
    });
    const done = { ACTIVATE: 'فُعّل الحساب', SUSPEND: 'أُوقف الحساب وانتهت جلساته', CLOSE: 'أُغلق الحساب وبقي سجله كاملاً' }[action];
    return { message: upcoming ? `${done}. للمعلم حصص قادمة عددها ${upcoming}، فعيّن لها بديلاً` : done, upcoming };
  }

  async resetPassword(actor: AuthUser, id: string, newPassword?: string) {
    const t = await this.target(actor, id, 'edit');
    if (t.pendingInvite) throw new BadRequestException('الحساب ينتظر أن يقبل صاحبه الدعوة');
    const pw = newPassword || generateTempPassword();
    if (newPassword) validatePasswordStrength(newPassword);
    await this.prisma.user.update({ where: { id }, data: { passwordHash: await bcrypt.hash(pw, 10), mustChangePassword: true, lockedUntil: null, tokenVersion: { increment: 1 } } });
    await this.endSessions(id);
    loginAttempts.delete(t.username);
    await this.audit.log({ userId: actor.id, action: 'PASSWORD_RESET', entity: 'User', entityId: id });
    return { username: t.username, tempPassword: pw, message: 'تم تعيين كلمة مرور مؤقتة، سيُطلب من المستخدم تغييرها عند الدخول' };
  }
  /** رابط إلى بريد صاحب الحساب: لا يعرف المدير كلمة المرور الجديدة */
  async assertRecoverable(actor: AuthUser, id: string) {
    const t = await this.target(actor, id, 'edit');
    if (!t.email) throw new BadRequestException('لا بريد مسجلاً لهذا الحساب');
    if (!t.isActive) throw new BadRequestException('فعّل الحساب أولاً');
    return t;
  }
  async assertInvitable(actor: AuthUser, id: string) {
    await this.target(actor, id, 'create');
  }
  private endSessions(userId: string) {
    return this.prisma.userSession.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
  }
  async revokeSessions(actor: AuthUser, id: string) {
    if (id !== actor.id) await this.target(actor, id, 'edit');
    await this.prisma.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
    await this.endSessions(id);
    await this.audit.log({ userId: actor.id, action: 'SESSIONS_REVOKED', entity: 'User', entityId: id });
    return { message: 'تم إنهاء جميع جلسات المستخدم' };
  }
  async unlock(actor: AuthUser, id: string) {
    const t = await this.target(actor, id, 'edit');
    await this.prisma.user.update({ where: { id }, data: { lockedUntil: null } });
    loginAttempts.delete(t.username);
    await this.audit.log({ userId: actor.id, action: 'ACCOUNT_UNLOCKED', entity: 'User', entityId: id });
    return { message: 'فُتح الحساب للدخول' };
  }

  // -------------------------------------------------- الصلاحيات

  async catalog(actor: AuthUser) {
    const roles: Role[] = ['ADMIN', 'TEACHER', 'PARENT'], limited = ['ACADEMIC', 'FINANCIAL', 'SUPPORT', 'HR'] as AdminRole[];
    const rolePerms = Object.fromEntries(await Promise.all(roles.map(async (r) => [r, await this.perms.rolePermissions(r)])));
    return {
      permissions: ALL_PERMISSIONS.map((key) => ({ key, ...PERMISSIONS[key], adminOnly: ADMIN_ONLY_PERMISSIONS.includes(key), critical: CRITICAL_PERMISSIONS.includes(key), implies: IMPLIED[key] ?? [], mine: actor.permissions.includes(key) })),
      roles: rolePerms,
      adminRoles: Object.fromEntries(await Promise.all(limited.map(async (r) => [r, await this.perms.adminRolePermissions(r)]))),
      grantable: await this.grantable(actor),
      superAdmin: actor.adminRole === 'SUPER',
      locked: LOCKED_ADMIN_PERMISSIONS,
    };
  }

  /** لا يمنح أحد ما لا يملكه، والصلاحيات الحرجة منحاً ونزعاً للمدير الأعلى وحده */
  private assertChange(actor: AuthUser, added: string[], removed: string[]) {
    if (actor.adminRole === 'SUPER') return;
    if ([...added, ...removed].some((p) => CRITICAL_PERMISSIONS.includes(p as Permission))) throw new ForbiddenException('صلاحيات إدارة المدراء وسجل العمليات لا يغيّرها إلا المدير الأعلى');
    if (added.some((p) => !actor.permissions.includes(p))) throw new ForbiddenException('لا يمكنك منح صلاحية لا تملكها');
  }

  async setRolePermissions(actor: AuthUser, role: Role, permissions: string[]) {
    const valid = permissions.filter((p) => (ALL_PERMISSIONS as string[]).includes(p)) as Permission[];
    const final = [...new Set(role === 'ADMIN' ? [...valid, ...LOCKED_ADMIN_PERMISSIONS] : valid.filter((p) => !ADMIN_ONLY_PERMISSIONS.includes(p)))];
    const before = await this.perms.rolePermissions(role);
    this.assertChange(actor, role === 'ADMIN' ? final.filter((p) => !before.includes(p)) : [], role === 'ADMIN' ? before.filter((p) => !(final as string[]).includes(p)) : []);
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { role } });
      await tx.rolePermission.createMany({ data: final.map((permission) => ({ role, permission })) });
      await this.audit.log({ userId: actor.id, action: 'ROLE_PERMISSIONS_CHANGED', entity: 'Role', entityId: role, before: { permissions: before }, after: { permissions: final } }, tx);
    });
    this.perms.invalidate();
    return { role, permissions: final };
  }
  async setAdminRolePermissions(actor: AuthUser, adminRole: AdminRole, permissions: string[]) {
    if (adminRole === 'SUPER') throw new BadRequestException('للمدير الأعلى كل الصلاحيات دائماً');
    if (adminRole === 'ADMIN') return this.setRolePermissions(actor, 'ADMIN', permissions);
    const final = [...new Set(permissions.filter((p) => (ALL_PERMISSIONS as string[]).includes(p)))], before = await this.perms.adminRolePermissions(adminRole);
    if (!final.length) throw new BadRequestException('اختر صلاحية واحدة على الأقل');
    this.assertChange(actor, final.filter((p) => !before.includes(p)), before.filter((p) => !final.includes(p)));
    await this.prisma.$transaction(async (tx) => {
      await tx.adminRolePermission.deleteMany({ where: { adminRole } });
      await tx.adminRolePermission.createMany({ data: final.map((permission) => ({ adminRole, permission })) });
      await this.audit.log({ userId: actor.id, action: 'ROLE_PERMISSIONS_CHANGED', entity: 'Role', entityId: adminRole, before: { permissions: before }, after: { permissions: final } }, tx);
    });
    this.perms.invalidate();
    return { adminRole, permissions: final };
  }

  async userPermissions(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { permissionOverrides: true } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    return {
      user: { id: user.id, fullName: user.fullName, role: user.role, adminRole: user.role === 'ADMIN' ? (user.adminRole ?? 'ADMIN') : null },
      rolePermissions: await this.perms.effective({ ...user, permissionOverrides: [] }),
      overrides: user.permissionOverrides.map((o) => ({ permission: o.permission, granted: o.granted })),
      effective: await this.perms.effective(user),
    };
  }

  async setUserPermissions(actor: AuthUser, id: string, overrides: { permission: string; granted: boolean }[]) {
    const user = await this.target(actor, id, 'edit');
    const clean = [...new Map(overrides.filter((o) => (ALL_PERMISSIONS as string[]).includes(o.permission)).map((o) => [o.permission, { permission: o.permission, granted: o.granted }])).values()];
    if (user.role !== 'ADMIN' && clean.some((o) => o.granted && ADMIN_ONLY_PERMISSIONS.includes(o.permission as Permission))) throw new BadRequestException('لا يمكن منح صلاحيات إدارية لحساب غير إداري');
    if (user.adminRole === 'SUPER' && clean.length) throw new BadRequestException('للمدير الأعلى كل الصلاحيات دائماً');
    if (user.role === 'ADMIN' && id === actor.id && clean.some((o) => !o.granted && LOCKED_ADMIN_PERMISSIONS.includes(o.permission as Permission))) throw new BadRequestException('لا يمكنك نزع صلاحيات إدارة الحسابات عن نفسك');
    const before = await this.perms.effective(user), after = await this.perms.effective({ ...user, permissionOverrides: clean });
    const added = after.filter((p) => !before.includes(p));
    if (id === actor.id && added.length) throw new ForbiddenException('لا يمكنك توسيع صلاحياتك بنفسك');
    if (user.role === 'ADMIN') this.assertChange(actor, added, before.filter((p) => !after.includes(p)));
    await this.prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({ where: { userId: id } });
      if (clean.length) await tx.userPermission.createMany({ data: clean.map((o) => ({ userId: id, ...o })) });
      await this.audit.log({ userId: actor.id, action: 'USER_PERMISSIONS_CHANGED', entity: 'User', entityId: id, before: { overrides: user.permissionOverrides.map((o) => ({ permission: o.permission, granted: o.granted })) }, after: { overrides: clean } }, tx);
    });
    return this.userPermissions(id);
  }

  /**
   * أول مدير أعلى يعيّنه مالك المنصة وحده، من متغير البيئة SUPER_ADMIN_USERNAME.
   * يعمل فقط ما دام لا مدير أعلى في القاعدة، ثم يُهمل المتغير.
   */
  async firstSuperAdmin(username = process.env.SUPER_ADMIN_USERNAME) {
    if (!username || (await this.prisma.user.count({ where: { adminRole: 'SUPER' } }))) return false;
    const u = await this.prisma.user.findUnique({ where: { username: username.trim().toLowerCase() } });
    if (!u || u.role !== 'ADMIN' || !u.isActive) return false;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: u.id }, data: { adminRole: 'SUPER' } });
      await this.audit.log({ action: 'SUPER_ADMIN_SET_BY_OWNER', entity: 'User', entityId: u.id, before: { adminRole: u.adminRole ?? 'ADMIN' }, after: { adminRole: 'SUPER' } }, tx);
    });
    return true;
  }
}
