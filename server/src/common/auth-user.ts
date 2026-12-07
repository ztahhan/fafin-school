import { Role } from '@prisma/client';

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  teacherId?: string;
  guardianId?: string;
  mustChangePassword: boolean;
  permissions: string[];
}

export function hasPermission(user: AuthUser, perm: string) {
  return user.permissions.includes(perm);
}
