import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from './permissions.service';
import { ALLOW_PENDING_PASSWORD, IS_PUBLIC, PERMS_KEY, ROLES_KEY } from '../common/decorators';
import type { AuthUser } from '../common/auth-user';

export const AUTH_COOKIE = 'fafin_token';

export interface JwtPayload {
  sub: string;
  ver: number;
}

/**
 * الحارس العام: يتحقق من رمز JWT (من ملف تعريف الارتباط httpOnly أو ترويسة Authorization)،
 * ثم يتحقق من الدور والصلاحيات المطلوبة لكل مسار.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwt: JwtService,
    private prisma: PrismaService,
    private perms: PermissionsService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = this.extractToken(req);
    if (!token) throw new UnauthorizedException('يرجى تسجيل الدخول');

    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException('انتهت الجلسة، يرجى تسجيل الدخول مجدداً');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { teacher: true, guardian: true, permissionOverrides: true },
    });
    if (!user || !user.isActive || user.tokenVersion !== payload.ver) {
      throw new UnauthorizedException('انتهت الجلسة، يرجى تسجيل الدخول مجدداً');
    }

    const authUser: AuthUser = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      teacherId: user.teacher?.id,
      guardianId: user.guardian?.id,
      mustChangePassword: user.mustChangePassword,
      permissions: await this.perms.effective(user.role, user.permissionOverrides),
    };
    req.user = authUser;

    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, targets);
    if (authUser.mustChangePassword && !allowPending) {
      throw new ForbiddenException('يجب تغيير كلمة المرور قبل المتابعة');
    }

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets);
    if (roles?.length && !roles.includes(authUser.role)) {
      throw new ForbiddenException('هذه الصفحة غير متاحة لنوع حسابك');
    }

    const required = this.reflector.getAllAndOverride<string[]>(PERMS_KEY, targets);
    if (required?.length) {
      const missing = required.filter((p) => !authUser.permissions.includes(p));
      if (missing.length) throw new ForbiddenException('ليس لديك صلاحية لتنفيذ هذه العملية');
    }
    return true;
  }

  /**
   * ترويسة Authorization الصريحة لها الأولوية (تطبيق أولياء الأمور وSwagger)، ثم ملف تعريف الارتباط
   * (منصة الويب لا ترسل الترويسة فلا يتغير سلوكها). هذا يمنع ملف ارتباط قديم من تجاوز رمز التطبيق.
   */
  private extractToken(req: Request): string | undefined {
    const h = req.headers.authorization;
    if (h?.startsWith('Bearer ')) return h.slice(7);
    return (req as Request & { cookies?: Record<string, string> }).cookies?.[AUTH_COOKIE] || undefined;
  }
}
