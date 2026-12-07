import { Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ADMIN_ONLY_PERMISSIONS, ALL_PERMISSIONS, DEFAULT_ROLE_PERMISSIONS } from '../common/permissions';

@Injectable()
export class PermissionsService {
  private cache = new Map<Role, string[]>();

  constructor(private prisma: PrismaService) {}

  async rolePermissions(role: Role): Promise<string[]> {
    const cached = this.cache.get(role);
    if (cached) return cached;
    const rows = await this.prisma.rolePermission.findMany({ where: { role } });
    const perms = rows.length ? rows.map((r) => r.permission) : [...DEFAULT_ROLE_PERMISSIONS[role]];
    this.cache.set(role, perms);
    return perms;
  }

  invalidate() {
    this.cache.clear();
  }

  /** الصلاحيات الفعلية = صلاحيات الدور + الاستثناءات الخاصة بالمستخدم */
  async effective(role: Role, overrides: { permission: string; granted: boolean }[]) {
    const set = new Set(await this.rolePermissions(role));
    for (const o of overrides) {
      if (o.granted) set.add(o.permission);
      else set.delete(o.permission);
    }
    // حماية: لا تُمنح صلاحيات إدارية لغير الإدارة حتى لو وُجدت في قاعدة البيانات
    if (role !== 'ADMIN') for (const p of ADMIN_ONLY_PERMISSIONS) set.delete(p);
    return [...set].filter((p) => (ALL_PERMISSIONS as string[]).includes(p));
  }
}
