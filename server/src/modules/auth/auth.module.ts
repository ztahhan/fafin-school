import { Body, Controller, Get, HttpCode, HttpException, Injectable, Module, Post, Req, Res, UnauthorizedException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { isDemo } from '../../core/demo';
import { ApiTags } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsNotEmpty, IsString, MinLength, MaxLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import type { Request, Response } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { PUBLISHED_PASSWORDS } from '../../core/published-passwords';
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
  if (PUBLISHED_PASSWORDS.includes(pw)) throw new BadRequestException('كلمة المرور هذه معروفة للعامة. اختر كلمة أخرى');
}

/** حد المحاولات الفاشلة على اسم المستخدم الواحد مهما تعددت عناوين المهاجم (حد العنوان الواحد في Throttle) */
const MAX_FAILURES = 20;
const FAILURE_WINDOW = 15 * 60_000;
/** بصمة لا تطابق أي كلمة مرور: يُقارن بها حين لا يوجد الحساب، فلا يكشف زمن الرد أسماء المستخدمين */
const NO_USER_HASH = bcrypt.hashSync(randomBytes(32).toString('base64url'), 10);

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService, private audit: AuditService) {}

  private failures = new Map<string, { count: number; until: number }>();

  /** يتحقق من الاسم وكلمة المرور، ويسجل كل محاولة فاشلة */
  private async verify(dto: LoginDto, ip?: string, client?: string) {
    const username = dto.username.trim().toLowerCase();
    const now = Date.now();
    const f = this.failures.get(username);
    if (f && f.until <= now) this.failures.delete(username);
    else if (f && f.count >= MAX_FAILURES) throw new HttpException('محاولات كثيرة، يرجى الانتظار قليلاً', 429);

    const user = await this.prisma.user.findUnique({ where: { username } });
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? NO_USER_HASH);
    if (!user || !ok) {
      if (this.failures.size > 5000) for (const [k, v] of this.failures) if (v.until <= now) this.failures.delete(k);
      const cur = this.failures.get(username);
      this.failures.set(username, { count: (cur?.count ?? 0) + 1, until: cur?.until ?? now + FAILURE_WINDOW });
      await this.audit.log({ userId: user?.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: dto.username, ...(client ? { client } : {}) }, ip });
      throw new UnauthorizedException('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    this.failures.delete(username);
    return user;
  }

  async login(dto: LoginDto, ip?: string) {
    const user = await this.verify(dto, ip);
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة الإدارة');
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

  /** التطبيق الموحد القادم: الأدوار الثلاثة، ويختار التطبيق واجهته من role */
  appLogin(dto: LoginDto, ip?: string) {
    return this.roleMobileLogin(dto, null, '', ip);
  }

  /** رمز جديد بمدة كاملة قبل انتهاء القديم، ما دام الحساب فعالاً ولم تُنه جلساته */
  async refresh(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { accessToken: await this.jwt.signAsync({ sub: u.id, ver: u.tokenVersion }, { expiresIn: (process.env.MOBILE_TOKEN_TTL || '30d') as `${number}d` }) };
  }

  private async roleMobileLogin(dto: LoginDto, role: 'PARENT' | 'TEACHER' | null, denied: string, ip?: string) {
    const client = role === 'PARENT' ? 'mobile' : role ? 'mobile-teacher' : 'app';
    const user = await this.verify(dto, ip, client);
    if (role && user.role !== role) {
      await this.audit.log({ userId: user.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: dto.username, client, reason: role === 'PARENT' ? 'not-parent' : 'not-teacher' }, ip });
      throw new ForbiddenException(denied);
    }
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة الإدارة');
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
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('app-login')
  @HttpCode(200)
  appLogin(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.appLogin(dto, req.ip);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  refresh(@CurrentUser() user: AuthUser) {
    return this.auth.refresh(user);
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
    const [settings, demo] = [await this.prisma.schoolSettings.findUnique({ where: { id: 1 } }), isDemo()];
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
      school: { name: settings?.schoolName ?? 'منصة حرف التعليمية' },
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
