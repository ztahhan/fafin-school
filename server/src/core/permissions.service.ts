import { Injectable } from '@nestjs/common';
import { AdminRole, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_ONLY_PERMISSIONS, ALL_PERMISSIONS, DEFAULT_ADMIN_ROLE_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS, IMPLIED, LimitedAdminRole, Permission } from '../common/permissions';

export interface Holder {
  role: Role;
  adminRole?: AdminRole | null;
  permissionOverrides: { permission: string; granted: boolean }[];
}

@Injectable()
export class PermissionsService {
  private cache = new Map<string, string[]>();

  constructor(private prisma: PrismaService) {}

  async rolePermissions(role: Role): Promise<string[]> {
    const cached = this.cache.get(role);
    if (cached) return cached;
    const rows = await this.prisma.rolePermission.findMany({ where: { role } });
    const perms = rows.length ? rows.map((r) => r.permission) : [...DEFAULT_ROLE_PERMISSIONS[role]];
    this.cache.set(role, perms);
    return perms;
  }

  /** صلاحيات نوع المدير. «مدير» يأخذ صلاحيات دور الإدارة كما كانت، والمدير الأعلى كل شيء */
  async adminRolePermissions(r: AdminRole): Promise<string[]> {
    if (r === 'SUPER') return [...ALL_PERMISSIONS];
    if (r === 'ADMIN') return this.rolePermissions('ADMIN');
    const key = `admin:${r}`, cached = this.cache.get(key);
    if (cached) return cached;
    const rows = await this.prisma.adminRolePermission.findMany({ where: { adminRole: r } });
    const perms = rows.length ? rows.map((x) => x.permission) : [...DEFAULT_ADMIN_ROLE_PERMISSIONS[r as LimitedAdminRole]];
    this.cache.set(key, perms);
    return perms;
  }

  invalidate() {
    this.cache.clear();
  }

  base(h: Pick<Holder, 'role' | 'adminRole'>) {
    return h.role === 'ADMIN' ? this.adminRolePermissions(h.adminRole ?? 'ADMIN') : this.rolePermissions(h.role);
  }

  /** الصلاحيات الفعلية = صلاحيات الدور + استثناءات الحساب + ما تشمله الصلاحيات العامة */
  async effective(h: Holder) {
    // المدير الأعلى لا تنقص صلاحياته باستثناء: لا يُغلق النظام على صاحبه
    if (h.role === 'ADMIN' && h.adminRole === 'SUPER') return [...ALL_PERMISSIONS] as string[];
    const set = new Set(await this.base(h)), denied = new Set(h.permissionOverrides.filter((o) => !o.granted).map((o) => o.permission));
    for (const o of h.permissionOverrides) if (o.granted) set.add(o.permission);
    for (const d of denied) set.delete(d);
    for (const p of [...set]) for (const q of IMPLIED[p as Permission] ?? []) if (!denied.has(q)) set.add(q);
    // حماية: لا تُمنح صلاحيات إدارية لغير الإدارة حتى لو وُجدت في قاعدة البيانات
    if (h.role !== 'ADMIN') for (const p of ADMIN_ONLY_PERMISSIONS) set.delete(p);
    return [...set].filter((p) => (ALL_PERMISSIONS as string[]).includes(p));
  }
}
