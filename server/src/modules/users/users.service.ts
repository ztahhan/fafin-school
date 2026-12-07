import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { PermissionsService } from '../../core/permissions.service';
import { ADMIN_ONLY_PERMISSIONS, ALL_PERMISSIONS, LOCKED_ADMIN_PERMISSIONS, PERMISSIONS, Permission } from '../../common/permissions';
import type { AuthUser } from '../../common/auth-user';
import { paginate } from '../../common/utils';
import { validatePasswordStrength } from '../auth/auth.module';

export interface AccountInput {
  username?: string;
  password?: string;
  fullName: string;
  role: Role;
  phone?: string | null;
  email?: string | null;
}

const USER_SELECT = {
  id: true,
  username: true,
  fullName: true,
  role: true,
  phone: true,
  email: true,
  isActive: true,
  mustChangePassword: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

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
    const tempPassword = input.password ? undefined : generateTempPassword();
    if (input.password) validatePasswordStrength(input.password);
    const user = await tx.user.create({
      data: {
        username,
        fullName: input.fullName.trim(),
        role: input.role,
        phone: input.phone || null,
        email: input.email || null,
        passwordHash: await bcrypt.hash(input.password ?? tempPassword!, 10),
        mustChangePassword: true,
      },
      select: USER_SELECT,
    });
    return { user, tempPassword };
  }

  async list(q: { role?: Role; search?: string; page?: number; pageSize?: number; active?: string }) {
    const { skip, take, page, pageSize } = paginate(q.page, q.pageSize);
    const where: Prisma.UserWhereInput = {
      ...(q.role ? { role: q.role } : {}),
      ...(q.active === 'true' ? { isActive: true } : q.active === 'false' ? { isActive: false } : {}),
      ...(q.search
        ? { OR: [{ fullName: { contains: q.search, mode: 'insensitive' } }, { username: { contains: q.search, mode: 'insensitive' } }] }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.user.findMany({ where, select: USER_SELECT, orderBy: { createdAt: 'desc' }, skip, take }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page, pageSize };
  }

  async createAdmin(actor: AuthUser, dto: AccountInput) {
    const result = await this.prisma.$transaction(async (tx) => {
      const r = await this.createAccount(tx, { ...dto, role: 'ADMIN' });
      await this.audit.log({ userId: actor.id, action: 'USER_CREATED', entity: 'User', entityId: r.user.id, details: { role: 'ADMIN', username: r.user.username } }, tx);
      return r;
    });
    return result;
  }

  async update(actor: AuthUser, id: string, dto: { fullName?: string; phone?: string; email?: string; isActive?: boolean; username?: string }) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('المستخدم غير موجود');
    if (dto.isActive === false && id === actor.id) throw new ForbiddenException('لا يمكنك إيقاف حسابك الشخصي');
    if (dto.isActive === false && target.role === 'ADMIN') {
      const activeAdmins = await this.prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
      if (activeAdmins <= 1) throw new ForbiddenException('لا يمكن إيقاف آخر حساب إداري فعال');
    }
    let username: string | undefined;
    if (dto.username && dto.username.toLowerCase() !== target.username) {
      username = dto.username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new BadRequestException('اسم المستخدم غير صالح');
      if (await this.prisma.user.findUnique({ where: { username } })) throw new ConflictException('اسم المستخدم مستخدم مسبقاً');
    }
    const updated = await this.prisma.user.update({
      where: { id },
      data: {
        fullName: dto.fullName,
        phone: dto.phone,
        email: dto.email,
        username,
        isActive: dto.isActive,
        // إيقاف الحساب يُنهي جلساته فوراً
        ...(dto.isActive === false ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: USER_SELECT,
    });
    await this.audit.log({ userId: actor.id, action: 'USER_UPDATED', entity: 'User', entityId: id, details: { ...dto } });
    return updated;
  }

  async resetPassword(actor: AuthUser, id: string, newPassword?: string) {
    const target = await this.prisma.user.findUnique({ where: { id } });
    if (!target) throw new NotFoundException('المستخدم غير موجود');
    const pw = newPassword || generateTempPassword();
    if (newPassword) validatePasswordStrength(newPassword);
    await this.prisma.user.update({
      where: { id },
      data: { passwordHash: await bcrypt.hash(pw, 10), mustChangePassword: true, tokenVersion: { increment: 1 } },
    });
    await this.audit.log({ userId: actor.id, action: 'PASSWORD_RESET', entity: 'User', entityId: id });
    return { username: target.username, tempPassword: pw, message: 'تم تعيين كلمة مرور مؤقتة، سيُطلب من المستخدم تغييرها عند الدخول' };
  }

  async revokeSessions(actor: AuthUser, id: string) {
    await this.prisma.user.update({ where: { id }, data: { tokenVersion: { increment: 1 } } });
    await this.audit.log({ userId: actor.id, action: 'SESSIONS_REVOKED', entity: 'User', entityId: id });
    return { message: 'تم إنهاء جميع جلسات المستخدم' };
  }

  // -------------------------------------------------- الصلاحيات

  async catalog() {
    const roles: Role[] = ['ADMIN', 'TEACHER', 'PARENT'];
    const rolePerms = Object.fromEntries(await Promise.all(roles.map(async (r) => [r, await this.perms.rolePermissions(r)])));
    return {
      permissions: ALL_PERMISSIONS.map((key) => ({ key, ...PERMISSIONS[key], adminOnly: ADMIN_ONLY_PERMISSIONS.includes(key) })),
      roles: rolePerms,
      locked: LOCKED_ADMIN_PERMISSIONS,
    };
  }

  async setRolePermissions(actor: AuthUser, role: Role, permissions: string[]) {
    const valid = permissions.filter((p) => (ALL_PERMISSIONS as string[]).includes(p)) as Permission[];
    let final = valid;
    if (role === 'ADMIN') final = [...new Set([...valid, ...LOCKED_ADMIN_PERMISSIONS])];
    else final = valid.filter((p) => !ADMIN_ONLY_PERMISSIONS.includes(p));
    const before = await this.perms.rolePermissions(role);
    await this.prisma.$transaction(async (tx) => {
      await tx.rolePermission.deleteMany({ where: { role } });
      await tx.rolePermission.createMany({ data: final.map((permission) => ({ role, permission })) });
      await this.audit.log({ userId: actor.id, action: 'ROLE_PERMISSIONS_CHANGED', entity: 'Role', entityId: role, details: { before, after: final } }, tx);
    });
    this.perms.invalidate();
    return { role, permissions: final };
  }

  async userPermissions(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, include: { permissionOverrides: true } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    return {
      user: { id: user.id, fullName: user.fullName, role: user.role },
      rolePermissions: await this.perms.rolePermissions(user.role),
      overrides: user.permissionOverrides.map((o) => ({ permission: o.permission, granted: o.granted })),
      effective: await this.perms.effective(user.role, user.permissionOverrides),
    };
  }

  async setUserPermissions(actor: AuthUser, id: string, overrides: { permission: string; granted: boolean }[]) {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('المستخدم غير موجود');
    const clean = overrides.filter((o) => (ALL_PERMISSIONS as string[]).includes(o.permission));
    if (user.role !== 'ADMIN' && clean.some((o) => o.granted && ADMIN_ONLY_PERMISSIONS.includes(o.permission as Permission))) {
      throw new BadRequestException('لا يمكن منح صلاحيات إدارية لحساب غير إداري');
    }
    if (user.role === 'ADMIN' && clean.some((o) => !o.granted && LOCKED_ADMIN_PERMISSIONS.includes(o.permission as Permission)) && id === actor.id) {
      throw new BadRequestException('لا يمكنك نزع صلاحيات إدارة الحسابات عن نفسك');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.userPermission.deleteMany({ where: { userId: id } });
      if (clean.length) await tx.userPermission.createMany({ data: clean.map((o) => ({ userId: id, ...o })) });
      await this.audit.log({ userId: actor.id, action: 'USER_PERMISSIONS_CHANGED', entity: 'User', entityId: id, details: { overrides: clean } }, tx);
    });
    return this.userPermissions(id);
  }
}
