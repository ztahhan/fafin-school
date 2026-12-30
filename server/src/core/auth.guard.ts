import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { PermissionsService } from './permissions.service';
import { ALLOW_PENDING_PASSWORD, IS_PUBLIC, PERMS_KEY, RECENT_PASSWORD, ROLES_KEY } from '../common/decorators';
import { assertRecentPassword, type AuthUser } from '../common/auth-user';

export const AUTH_COOKIE = 'fafin_token';

export interface JwtPayload {
  sub: string;
  ver: number;
  /** الجلسة. تغيب في الرموز الأقدم */
  sid?: string;
}
const SEEN_EVERY = 5 * 60_000;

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
      include: { teacher: true, guardian: true, permissionOverrides: true, sessions: { where: { id: payload.sid ?? '' } } },
    });
    const session = user?.sessions[0];
    if (!user || !user.isActive || user.tokenVersion !== payload.ver || (payload.sid && (!session || session.revokedAt))) {
      throw new UnauthorizedException('انتهت الجلسة، يرجى تسجيل الدخول مجدداً');
    }

    if (session && Date.now() - +session.lastSeenAt > SEEN_EVERY) await this.prisma.userSession.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } });

    const authUser: AuthUser = {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      role: user.role,
      adminRole: user.role === 'ADMIN' ? (user.adminRole ?? 'ADMIN') : undefined,
      sessionId: session?.id,
      recentPassword: !!session?.elevatedUntil && session.elevatedUntil > new Date(),
      teacherId: user.teacher?.id,
      guardianId: user.guardian?.id,
      mustChangePassword: user.mustChangePassword,
      permissions: await this.perms.effective(user),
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
    // الحذف صلاحية مستقلة للإدارة. ما لا يطلب صلاحية ولا دوراً يخص صاحبه وحده: جلسته وجهازه وطلبه
    if (req.method === 'DELETE' && authUser.role === 'ADMIN' && (required?.length || roles?.length) && !authUser.permissions.includes('records.delete')) {
      throw new ForbiddenException('الحذف غير مسموح لحسابك');
    }
    // بعد فحص الصلاحية: من لا يملكها لا يُسأل عن كلمة مروره
    if (this.reflector.getAllAndOverride<boolean>(RECENT_PASSWORD, targets)) assertRecentPassword(authUser);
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
