import { Body, Controller, Delete, Get, HttpCode, HttpException, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, UnauthorizedException, BadRequestException, ForbiddenException } from '@nestjs/common';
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
import { AUTH_COOKIE, JwtPayload } from '../../core/auth.guard';
import { FAILURE_WINDOW, loginAttempts, MAX_FAILURES } from '../../core/login-attempts';
import { NotifyService } from '../../core/notify.service';
import { AllowPendingPassword, CurrentUser, Public } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { PERMISSIONS } from '../../common/permissions';
import { findByLogin, loginKey } from '../../common/login-id';
import type { Role, User } from '@prisma/client';

class LoginDto {
  /** اسم المستخدم أو الهاتف أو البريد. بقي اسم الحقل كما هو للتطبيقات الصادرة */
  @IsString() @IsNotEmpty({ message: 'اسم المستخدم مطلوب' }) @MaxLength(150)
  username: string;
  @IsString() @IsNotEmpty({ message: 'كلمة المرور مطلوبة' }) @MaxLength(200)
  password: string;
}

class ConfirmPasswordDto {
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

/** بعد تأكيد كلمة المرور تُسمح العمليات الحساسة هذه المدة */
const RECENT = 10 * 60_000;
/** بصمة لا تطابق أي كلمة مرور: يُقارن بها حين لا يوجد الحساب، فلا يكشف زمن الرد أسماء المستخدمين */
const NO_USER_HASH = bcrypt.hashSync(randomBytes(32).toString('base64url'), 10);

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService, private jwt: JwtService, private audit: AuditService, private notify: NotifyService) {}

  private failures = loginAttempts;

  /** محاولات فاشلة كثيرة لهذا الحساب، أو لهذا الاسم إن لم يكن له حساب */
  private blocked(key: string, now: number) {
    const f = this.failures.get(key);
    if (f && f.until <= now) this.failures.delete(key);
    return !!f && f.until > now && f.count >= MAX_FAILURES;
  }
  private fail(key: string, now: number) {
    const cur = this.failures.get(key), count = (cur?.count ?? 0) + 1;
    this.failures.set(key, { count, until: cur?.until ?? now + FAILURE_WINDOW });
    return count >= MAX_FAILURES;
  }

  /**
   * يتحقق من بيانات الدخول، ويسجل كل محاولة فاشلة. المحاولات تُعد على الحساب نفسه،
   * فلا تتضاعف بتبديل اسم المستخدم والهاتف والبريد. only: حساب معروف مسبقاً (تأكيد كلمة المرور)
   */
  private async verify(dto: LoginDto, ip?: string, client?: string, role?: Role | null, only?: User) {
    const tooMany = () => new HttpException('محاولات كثيرة، يرجى الانتظار قليلاً', 429);
    const now = Date.now(), found = only ? [only] : await findByLogin(this.prisma, dto.username), unknown = `?${loginKey(dto.username)}`;
    const open = found.filter((u) => !this.blocked(u.id, now));
    if (found.length ? !open.length : this.blocked(unknown, now)) throw tooMany();

    // الهاتف والبريد: مقارنتان على الأقل، فلا يكشف زمن الرد أن للرقم حسابين
    const least = only || /^[^@]*[a-z][^@]*$/i.test(dto.username) ? 1 : 2, hits: User[] = [];
    for (let i = 0; i < Math.max(open.length, least); i++) if ((await bcrypt.compare(dto.password, open[i]?.passwordHash ?? NO_USER_HASH)) && open[i]) hits.push(open[i]);

    // القفل محفوظ في القاعدة، فلا يزول بإعادة تشغيل الخادم. الرد نفسه لمن لا حساب له
    const free = (u: User) => !u.lockedUntil || u.lockedUntil <= new Date();
    const tried = open.filter(free);
    if (hits.length ? !hits.some(free) : open.length && !tried.length) throw tooMany();
    if (!hits.length) {
      if (this.failures.size > 5000) for (const [k, v] of this.failures) if (v.until <= now) this.failures.delete(k);
      const one = tried.length === 1 ? tried[0] : undefined;
      await this.audit.log({ userId: one?.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: one?.username ?? dto.username, ...(client ? { client } : {}) }, ip });
      if (!found.length) this.fail(unknown, now);
      for (const u of tried) {
        if (!this.fail(u.id, now)) continue;
        await this.prisma.user.update({ where: { id: u.id }, data: { lockedUntil: new Date(now + FAILURE_WINDOW) } });
        await this.audit.log({ userId: u.id, action: 'ACCOUNT_LOCKED', entity: 'User', entityId: u.id, ip });
        await this.notify.notify([u.id], { type: 'SECURITY', title: 'محاولات دخول كثيرة إلى حسابك', body: 'أُوقف الدخول مؤقتاً. إن لم تكن أنت، فغيّر كلمة مرورك وراجع جلساتك', link: '/account' });
      }
      throw new UnauthorizedException('اسم المستخدم أو كلمة المرور غير صحيحة');
    }
    // حسابان بالهاتف نفسه وكلمة المرور نفسها: ما يناسب التطبيق أولاً، ثم الحساب الفعال
    let fits = hits.filter(free);
    for (const want of [(u: User) => !role || u.role === role, (u: User) => u.isActive]) if (fits.some(want)) fits = fits.filter(want);
    const user = fits.length === 1 ? fits[0] : fits.find((u) => u.username === dto.username.trim().toLowerCase());
    if (!user) throw new UnauthorizedException('لهذا الهاتف أو البريد أكثر من حساب بكلمة المرور نفسها. ادخل باسم المستخدم');
    this.failures.delete(user.id);
    return user;
  }

  /** جلسة جديدة ورمزها. الدخول الآن تأكيد حديث لكلمة المرور */
  private async open(user: { id: string; tokenVersion: number }, client: string, from: From, expiresIn?: `${number}d`) {
    const s = await this.prisma.userSession.create({ data: { userId: user.id, client, ip: from.ip, userAgent: from.agent?.slice(0, 200), elevatedUntil: new Date(Date.now() + RECENT) } });
    return this.jwt.signAsync({ sub: user.id, ver: user.tokenVersion, sid: s.id }, expiresIn ? { expiresIn } : {});
  }

  /** تأكيد كلمة المرور قبل عملية حساسة. الرمز القديم بلا جلسة يُستبدل بجلسة */
  async confirmPassword(user: AuthUser, password: string, from: From) {
    const u = await this.verify({ username: user.username, password }, from.ip, undefined, null, await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }));
    await this.audit.log({ userId: user.id, action: 'PASSWORD_CONFIRMED', entity: 'User', entityId: user.id, ip: from.ip });
    if (!user.sessionId) return this.open(u, 'web', from);
    await this.prisma.userSession.update({ where: { id: user.sessionId }, data: { elevatedUntil: new Date(Date.now() + RECENT) } });
    return null;
  }

  sessions(user: AuthUser) {
    return this.prisma.userSession.findMany({ where: { userId: user.id, revokedAt: null, lastSeenAt: { gt: new Date(Date.now() - 31 * 86_400_000) } }, orderBy: { lastSeenAt: 'desc' }, take: 30, select: { id: true, client: true, userAgent: true, createdAt: true, lastSeenAt: true } });
  }
  async endSession(user: AuthUser, id: string) {
    const r = await this.prisma.userSession.updateMany({ where: { id, userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (!r.count) throw new NotFoundException('الجلسة غير موجودة');
    await this.audit.log({ userId: user.id, action: 'SESSION_ENDED', entity: 'User', entityId: user.id });
    return { message: 'أُنهيت الجلسة' };
  }

  async login(dto: LoginDto, from: From) {
    const ip = from.ip;
    const user = await this.verify(dto, ip);
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة الإدارة');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, ip });
    const token = await this.open(user, 'web', from);
    return { token, user: { id: user.id, fullName: user.fullName, role: user.role, mustChangePassword: user.mustChangePassword } };
  }

  /**
   * دخول تطبيق أولياء الأمور (Android): لحسابات أولياء الأمور فقط، ويصدر رمزاً أطول عمراً
   * (MOBILE_TOKEN_TTL، افتراضياً 30 يوماً) كي تعمل الإشعارات في الخلفية. يبقى الإبطال ممكناً
   * عبر tokenVersion (تغيير كلمة المرور أو "إنهاء الجلسات" من الإدارة).
   */
  mobileLogin(dto: LoginDto, from: From) {
    return this.roleMobileLogin(dto, 'PARENT', 'هذا التطبيق مخصص لأولياء الأمور فقط. يرجى استخدام منصة الويب لحسابات الإدارة والأساتذة', from);
  }

  /** دخول تطبيق المعلمين (Android): حسابات المعلمين فقط، بنفس قواعد الرمز أعلاه */
  teacherMobileLogin(dto: LoginDto, from: From) {
    return this.roleMobileLogin(dto, 'TEACHER', 'هذا التطبيق مخصص للمعلمين فقط. يستخدم أولياء الأمور تطبيقهم الخاص، وتستخدم الإدارة منصة الويب', from);
  }

  /** التطبيق الموحد القادم: الأدوار الثلاثة، ويختار التطبيق واجهته من role */
  appLogin(dto: LoginDto, from: From) {
    return this.roleMobileLogin(dto, null, '', from);
  }

  /** رمز جديد بمدة كاملة قبل انتهاء القديم، ما دام الحساب فعالاً ولم تُنه جلساته */
  async refresh(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    return { accessToken: await this.jwt.signAsync({ sub: u.id, ver: u.tokenVersion, sid: user.sessionId }, { expiresIn: (process.env.MOBILE_TOKEN_TTL || '30d') as `${number}d` }) };
  }

  private async roleMobileLogin(dto: LoginDto, role: 'PARENT' | 'TEACHER' | null, denied: string, from: From) {
    const ip = from.ip;
    const client = role === 'PARENT' ? 'mobile' : role ? 'mobile-teacher' : 'app';
    const user = await this.verify(dto, ip, client, role);
    if (role && user.role !== role) {
      await this.audit.log({ userId: user.id, action: 'LOGIN_FAILED', entity: 'User', details: { username: user.username, client, reason: role === 'PARENT' ? 'not-parent' : 'not-teacher' }, ip });
      throw new ForbiddenException(denied);
    }
    if (!user.isActive) throw new UnauthorizedException('هذا الحساب موقوف. يرجى مراجعة الإدارة');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'LOGIN', entity: 'User', entityId: user.id, details: { client }, ip });
    const expiresIn = (process.env.MOBILE_TOKEN_TTL || '30d') as `${number}d`;
    const token = await this.open(user, client, from, expiresIn);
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
    await this.prisma.userSession.updateMany({ where: { userId: user.id, revokedAt: null, id: { not: user.sessionId ?? '' } }, data: { revokedAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'PASSWORD_CHANGED', entity: 'User', entityId: user.id });
    return this.jwt.signAsync({ sub: updated.id, ver: updated.tokenVersion, sid: user.sessionId });
  }
}

/** من أين جاء الطلب، لقائمة الجلسات */
interface From { ip?: string; agent?: string }
const from = (req: Request): From => ({ ip: req.ip, agent: req.header('user-agent') });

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
  constructor(private auth: AuthService, private prisma: PrismaService, private jwt: JwtService) {}

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, from(req));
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
    return this.auth.mobileLogin(dto, from(req));
  }

  /** تطبيق المعلمين: يُرفض الإداريون وأولياء الأمور من الخادم، ولا يضع ملف تعريف ارتباط */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('teacher-mobile-login')
  @HttpCode(200)
  teacherMobileLogin(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.teacherMobileLogin(dto, from(req));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('app-login')
  @HttpCode(200)
  appLogin(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.appLogin(dto, from(req));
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
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    // إنهاء الجلسة في الخادم أيضاً: نسخة مسروقة من الرمز لا تعمل بعد الخروج
    const token = req.header('authorization')?.replace(/^Bearer /, '') || (req.cookies as Record<string, string> | undefined)?.[AUTH_COOKIE];
    const sid = token ? (await this.jwt.verifyAsync<JwtPayload>(token).catch(() => null))?.sid : undefined;
    if (sid) await this.prisma.userSession.updateMany({ where: { id: sid, revokedAt: null }, data: { revokedAt: new Date() } });
    return { message: 'تم تسجيل الخروج' };
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('confirm-password')
  @HttpCode(200)
  async confirmPassword(@CurrentUser() user: AuthUser, @Body() dto: ConfirmPasswordDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = await this.auth.confirmPassword(user, dto.password, from(req));
    if (token) setCookie(res, token);
    return { message: 'تم التأكيد' };
  }
  @Get('sessions')
  async sessions(@CurrentUser() user: AuthUser) {
    return (await this.auth.sessions(user)).map((s) => ({ ...s, current: s.id === user.sessionId }));
  }
  @Delete('sessions/:id')
  endSession(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.auth.endSession(user, id);
  }

  @AllowPendingPassword()
  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    const [settings, demo] = [await this.prisma.schoolSettings.findUnique({ where: { id: 1 } }), isDemo()];
    let children: { id: string; fullName: string }[] = [];
    if (user.role === 'PARENT') {
      const rows = await this.prisma.studentGuardian.findMany({
        where: { guardianId: user.guardianId, authorized: true, student: { status: { not: 'ARCHIVED' } } },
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
