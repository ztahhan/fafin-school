import { Body, Controller, Get, HttpCode, Injectable, Module, Post, Req, Res, UnauthorizedException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsString, MinLength, MaxLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import type { Request, Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { AUTH_COOKIE } from '../../core/auth.guard';
import { AllowPendingPassword, CurrentUser, Public } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { PERMISSIONS } from '../../common/permissions';

class LoginDto {
  @IsString() @IsNotEmpty({ message: 'اسم المستخدم مطلوب' }) @MaxLength(100)
  username: string;
  @IsString() @IsNotEmpty({ message: 'كلمة المرور مطلوبة' }) @MaxLength(200)
  password: string;
}

class ChangePasswordDto {
  @IsString() @IsNotEmpty()
  currentPassword: string;
  @IsString() @MinLength(8, { message: 'يجب ألا تقل كلمة المرور عن 8 أحرف' }) @MaxLength(200)
  newPassword: string;
}

export function validatePasswordStrength(pw: string) {
  if (pw.length < 8 || !/[A-Za-z؀-ۿ]/.test(pw) || !/\d/.test(pw)) {
    throw new BadRequestException('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على حروف وأرقام');
  }
}

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService, private audit: AuditService) {}

  async login(dto: LoginDto, ip?: string) {
    const user = await this.prisma.user.findUnique({ where: { username: dto.username.trim().toLowerCase() } });
    const ok = user && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!user || !ok) {
      await this.audit.log({ userId: user?.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: dto.username }, ip });
      throw new UnauthorizedException('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة إدارة المدرسة');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ip });
    const token = await this.jwt.signAsync({ sub: user.id, ver: user.tokenVersion });
    return { token, user: { id: user.id, fullName: user.fullName, role: user.role, mustChangePassword: user.mustChangePassword } };
  }

  /**
   * دخول تطبيق أولياء الأمور (Android): لحسابات أولياء الأمور فقط، ويصدر رمزاً أطول عمراً
   * (MOBILE_TOKEN_TTL، افتراضياً 30 يوماً) كي تعمل الإشعارات في الخلفية. يبقى الإبطال ممكناً
   * عبر tokenVersion (تغيير كلمة المرور أو "إنهاء الجلسات" من الإدارة).
   */
  mobileLogin(dto: LoginDto, ip?: string) {
    return this.roleMobileLogin(dto, 'PARENT', 'هذا التطبيق مخصص لأولياء الأمور فقط. يرجى استخدام منصة الويب لحسابات الإدارة والأساتذة', ip);
  }

  /** دخول تطبيق المعلمين (Android): حسابات المعلمين فقط، بنفس قواعد الرمز أعلاه */
  teacherMobileLogin(dto: LoginDto, ip?: string) {
    return this.roleMobileLogin(dto, 'TEACHER', 'هذا التطبيق مخصص للمعلمين فقط. يستخدم أولياء الأمور تطبيقهم الخاص، وتستخدم الإدارة منصة الويب', ip);
  }

  private async roleMobileLogin(dto: LoginDto, role: 'PARENT' | 'TEACHER', denied: string, ip?: string) {
    const client = role === 'PARENT' ? 'mobile' : 'mobile-teacher';
    const user = await this.prisma.user.findUnique({ where: { username: dto.username.trim().toLowerCase() } });
    const ok = user && (await bcrypt.compare(dto.password, user.passwordHash));
    if (!user || !ok) {
      await this.audit.log({ userId: user?.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: dto.username, client }, ip });
      throw new UnauthorizedException('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    if (user.role !== role) {
      await this.audit.log({ userId: user.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: dto.username, client, reason: role === 'PARENT' ? 'not-parent' : 'not-teacher' }, ip });
      throw new ForbiddenException(denied);
    }
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة إدارة المدرسة');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, details: { client }, ip });
    const expiresIn = (process.env.MOBILE_TOKEN_TTL || '30d') as `${number}d`;
    const token = await this.jwt.signAsync({ sub: user.id, ver: user.tokenVersion }, { expiresIn });
    return { accessToken: token, user: { id: user.id, fullName: user.fullName, role: user.role, mustChangePassword: user.mustChangePassword } };
  }

  async changePassword(user: AuthUser, dto: ChangePasswordDto) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (!(await bcrypt.compare(dto.currentPassword, u.passwordHash))) {
      throw new BadRequestException('كلمة المرور الحالية غير صحيحة');
    }
    validatePasswordStrength(dto.newPassword);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await bcrypt.hash(dto.newPassword, 10),
        mustChangePassword: false,
        tokenVersion: { increment: 1 }, // إنهاء الجلسات الأخرى
      },
    });
    await this.audit.log({ userId: user.id, action: 'PASSWORD_CHANGED', entity: 'User', entityId: user.id });
    return this.jwt.signAsync({ sub: updated.id, ver: updated.tokenVersion });
  }
}

function setCookie(res: Response, token: string) {
  res.cookie(AUTH_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  });
}

@ApiTags('المصادقة')
@Controller('auth')
export class AuthController {
  constructor(private auth: AuthService, private prisma: PrismaService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, req.ip);
    setCookie(res, result.token);
    // يُعاد الرمز أيضاً لاستخدامه في Swagger أو تطبيقات أخرى عبر ترويسة Authorization
    return { accessToken: result.token, user: result.user };
  }

  /** تطبيق أولياء الأمور: لا يضع ملف تعريف ارتباط، ويعيد الرمز للاستخدام عبر ترويسة Authorization */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('mobile-login')
  @HttpCode(200)
  mobileLogin(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.mobileLogin(dto, req.ip);
  }

  /** تطبيق المعلمين: يُرفض الإداريون وأولياء الأمور من الخادم، ولا يضع ملف تعريف ارتباط */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('teacher-mobile-login')
  @HttpCode(200)
  teacherMobileLogin(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.teacherMobileLogin(dto, req.ip);
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  logout(@Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    return { message: 'تم تسجيل الخروج' };
  }

  @AllowPendingPassword()
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const [settings, demo] = [await this.prisma.schoolSettings.findUnique({ where: { id: 1 } }), process.env.DEMO_MODE === 'true'];
    let children: { id: string; fullName: string }[] = [];
    if (user.role === 'PARENT') {
      const rows = await this.prisma.studentGuardian.findMany({
        where: { guardianId: user.guardianId, student: { status: { not: 'ARCHIVED' } } },
        include: { student: { select: { id: true, fullName: true } } },
      });
      children = rows.map((r) => r.student);
    }
    return {
      ...user,
      children,
      permissionLabels: Object.fromEntries(user.permissions.map((p) => [p, PERMISSIONS[p as keyof typeof PERMISSIONS]?.label])),
      school: { name: settings?.schoolName ?? 'مدرسة فافين' },
      demoMode: demo,
    };
  }

  @AllowPendingPassword()
  @Post('change-password')
  @HttpCode(200)
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto, @Res({ passthrough: true }) res: Response) {
    const token = await this.auth.changePassword(user, dto);
    setCookie(res, token);
    return { message: 'تم تغيير كلمة المرور بنجاح' };
  }
}

@Module({ controllers: [AuthController], providers: [AuthService] })
export class AuthModule {}
