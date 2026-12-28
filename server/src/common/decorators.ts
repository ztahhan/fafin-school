import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';
import type { Permission } from './permissions';
import type { AuthUser } from './auth-user';

export const IS_PUBLIC = 'isPublic';
export const PERMS_KEY = 'requiredPermissions';
export const ROLES_KEY = 'requiredRoles';
export const ALLOW_PENDING_PASSWORD = 'allowPendingPassword';
export const RECENT_PASSWORD = 'recentPassword';

/** مسار عام لا يتطلب تسجيل دخول */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** يتطلب كل الصلاحيات المذكورة */
export const RequirePermissions = (...perms: Permission[]) => SetMetadata(PERMS_KEY, perms);

/** يقصر المسار على أدوار محددة */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** يسمح بالوصول حتى لو كان على المستخدم تغيير كلمة المرور */
export const AllowPendingPassword = () => SetMetadata(ALLOW_PENDING_PASSWORD, true);

/** عملية حساسة: تتطلب كلمة مرور أُكدت خلال آخر عشر دقائق */
export const RecentPassword = () => SetMetadata(RECENT_PASSWORD, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser => ctx.switchToHttp().getRequest().user,
);
