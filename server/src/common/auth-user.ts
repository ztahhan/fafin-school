import { ForbiddenException } from '@nestjs/common';
import { AdminRole, Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  /** لحسابات الإدارة فقط */
  adminRole?: AdminRole;
  /** الجلسة الحالية. تغيب في الرموز الصادرة قبل حفظ الجلسات */
  sessionId?: string;
  /** أكّد كلمة مروره حديثاً */
  recentPassword?: boolean;
  teacherId?: string;
  guardianId?: string;
  mustChangePassword: boolean;
  permissions: string[];
}

export function assertRecentPassword(user: AuthUser) {
  if (!user.recentPassword) throw new ForbiddenException({ message: 'أكّد كلمة مرورك للمتابعة', code: 'PASSWORD_REQUIRED' });
}

export function hasPermission(user: AuthUser, perm: string) {
  return user.permissions.includes(perm);
}
