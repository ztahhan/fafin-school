import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { DeletionStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsEmail, IsEnum, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { MailService } from '../../core/mail.service';
import { NotifyService } from '../../core/notify.service';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { MeetingsService } from '../meetings/meetings.service';
import { MeetingSwitch } from '../meetings/meetings.module';
import { validatePasswordStrength } from '../auth/auth.module';
import { cleanUsername, findByLogin } from '../../common/login-id';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
const siteUrl = () => process.env.PUBLIC_URL || 'https://harfp.online';
/** الأنواع التي يستطيع المستخدم إيقافها */
export const MUTABLE_TYPES = ['LESSON', 'REMINDER', 'MESSAGE', 'ANNOUNCEMENT', 'ATTENDANCE', 'GRADES', 'HOMEWORK', 'NOTE', 'LEARNING', 'EXAM', 'REPORT', 'ACHIEVEMENT', 'CERTIFICATE', 'BILLING', 'WORK', 'MARKETING'];

class ForgotDto {
  @Trim() @IsString() @MaxLength(150) login: string;
}
class ResetDto {
  @IsString() @MaxLength(100) token: string;
  @IsString() @MaxLength(200) password: string;
}
class TokenDto {
  @IsString() @MaxLength(100) token: string;
}
class EmailDto {
  @Trim() @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email: string;
  @IsString() @MaxLength(200) password: string;
}
class UsernameDto {
  @IsString() @MaxLength(100) username: string;
  @IsString() @MaxLength(200) password: string;
}
class PrefsDto {
  @IsArray() @ArrayMaxSize(30) @IsIn(MUTABLE_TYPES, { each: true }) mutedTypes: string[];
  @IsBoolean() email: boolean;
  @IsBoolean() reminders: boolean;
  @IsOptional() @IsBoolean() marketing?: boolean;
}
class DeletionDto {
  @IsString() @MaxLength(200) password: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) reason?: string;
}
class HandleDto {
  @IsIn(['DONE', 'REJECTED']) status: 'DONE' | 'REJECTED';
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
  /** اسم المستخدم مكتوباً بيد المدير، لأن المحو لا يُسترجع */
  @IsOptional() @Trim() @IsString() @MaxLength(100) confirm?: string;
}
class DeletionQuery {
  @IsOptional() @IsEnum(DeletionStatus) status?: DeletionStatus;
}

@Injectable()
export class AccountService {
  constructor(private prisma: PrismaService, private audit: AuditService, private mail: MailService, private notify: NotifyService, private meetings: MeetingsService, private moved: MeetingSwitch) {}

  // ------------------------------------------------------------ كلمة المرور والبريد
  private async link(user: { id: string; fullName: string }, email: string, purpose: 'RESET' | 'VERIFY', lang: 'ar' | 'en') {
    const token = randomBytes(32).toString('base64url');
    const row = await this.prisma.passwordReset.create({ data: { userId: user.id, tokenHash: hash(token), purpose, email, expiresAt: new Date(Date.now() + (purpose === 'RESET' ? 30 : 24 * 60) * 60_000) } });
    const ar = lang === 'ar', reset = purpose === 'RESET';
    const title = reset ? (ar ? 'إعادة تعيين كلمة المرور' : 'Reset your password') : ar ? 'تأكيد بريدك الإلكتروني' : 'Confirm your email';
    const body = reset
      ? ar ? 'وصلنا طلب لتعيين كلمة مرور جديدة لحسابك. يعمل الزر مرة واحدة خلال 30 دقيقة.\n\nإن لم تطلب ذلك فتجاهل الرسالة، ولن يتغير شيء.' : 'We received a request to set a new password for your account. The button works once, within 30 minutes.\n\nIf you did not ask for this, ignore this email and nothing will change.'
      : ar ? 'اضغط الزر لتأكيد أن هذا البريد لك. يعمل خلال 24 ساعة.' : 'Press the button to confirm this email is yours. It works for 24 hours.';
    // الرمز بعد # فلا يصل إلى سجلات الخوادم ولا إلى ترويسة Referer
    return this.mail.send(email, title, { lang, from: 'no-reply', title, body, button: { text: title, url: `${siteUrl()}/${reset ? 'reset-password' : 'verify-email'}#${token}` }, closing: ar ? 'فريق منصة حرف التعليمية' : 'The Harf team' }, row.id);
  }

  async forgot(login: string, lang: 'ar' | 'en', ip?: string) {
    // الرد نفسه دائماً، والعمل بعد الرد: لا يُعرف من هنا إن كان الحساب موجوداً
    void this.sendReset(login, lang, ip).catch(() => undefined);
    return { message: 'إن كان للحساب بريد مسجل، فستصلك رسالة خلال دقائق. وإن لم تصل فتواصل مع الإدارة' };
  }
  async sendReset(login: string, lang: 'ar' | 'en', ip?: string) {
    const users = await findByLogin(this.prisma, login, { isActive: true, email: { not: null } });
    for (const u of users) {
      if ((await this.prisma.passwordReset.count({ where: { userId: u.id, purpose: 'RESET', createdAt: { gt: new Date(Date.now() - 3600_000) } } })) >= 3) continue;
      await this.audit.log({ userId: u.id, action: 'PASSWORD_RESET_REQUESTED', entity: 'User', entityId: u.id, ip });
      await this.link(u, u.email!, 'RESET', lang);
    }
  }

  /** رابط استعادة يطلبه مدير لصاحب الحساب. لا يرى المدير الرابط ولا كلمة المرور */
  async recover(actor: AuthUser, u: { id: string; fullName: string; email: string | null; language: string | null }) {
    if ((await this.prisma.passwordReset.count({ where: { userId: u.id, purpose: 'RESET', createdAt: { gt: new Date(Date.now() - 3600_000) } } })) >= 3) throw new BadRequestException('طلبات كثيرة. حاول بعد ساعة');
    const error = await this.link(u, u.email!, 'RESET', u.language === 'en' ? 'en' : 'ar');
    await this.audit.log({ userId: actor.id, action: 'RECOVERY_EMAIL_SENT', entity: 'User', entityId: u.id, details: { delivered: !error } });
    if (error) throw new BadRequestException(`لم تُرسل الرسالة: ${error}`);
    return { message: 'أُرسل رابط تعيين كلمة المرور إلى بريد صاحب الحساب' };
  }

  private async use(token: string, purpose: string) {
    const r = await this.prisma.passwordReset.findUnique({ where: { tokenHash: hash(token) }, include: { user: true } });
    const bad = new BadRequestException('الرابط غير صالح أو انتهت مدته. اطلب رابطاً جديداً');
    if (!r || r.purpose !== purpose || r.usedAt || r.expiresAt < new Date() || !r.user.isActive || r.user.email?.toLowerCase() !== r.email.toLowerCase()) throw bad;
    return { r, claim: async () => { if (!(await this.prisma.passwordReset.updateMany({ where: { id: r.id, usedAt: null }, data: { usedAt: new Date() } })).count) throw bad; } };
  }

  async reset(d: ResetDto, ip?: string) {
    const { r, claim } = await this.use(d.token, 'RESET');
    validatePasswordStrength(d.password);
    const passwordHash = await bcrypt.hash(d.password, 10);
    await claim();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: r.userId }, data: { passwordHash, mustChangePassword: false, lockedUntil: null, tokenVersion: { increment: 1 }, emailVerifiedAt: new Date() } }),
      this.prisma.passwordReset.updateMany({ where: { userId: r.userId, usedAt: null }, data: { usedAt: new Date() } }),
      this.prisma.userSession.updateMany({ where: { userId: r.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ userId: r.userId, action: 'PASSWORD_RESET', entity: 'User', entityId: r.userId, ip });
    return { message: 'تم تعيين كلمة المرور. سجّل الدخول بها' };
  }

  private async assertPassword(userId: string, password: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(password, u.passwordHash))) throw new BadRequestException('كلمة المرور غير صحيحة');
    return u;
  }

  async setEmail(user: AuthUser, d: EmailDto, lang: 'ar' | 'en') {
    const u = await this.assertPassword(user.id, d.password);
    const email = d.email.toLowerCase();
    if ((await this.prisma.passwordReset.count({ where: { userId: u.id, purpose: 'VERIFY', createdAt: { gt: new Date(Date.now() - 3600_000) } } })) >= 5) throw new BadRequestException('طلبات كثيرة. حاول بعد ساعة');
    if (email !== u.email?.toLowerCase()) await this.prisma.user.update({ where: { id: u.id }, data: { email, emailVerifiedAt: null } });
    await this.audit.log({ userId: u.id, action: 'EMAIL_CHANGED', entity: 'User', entityId: u.id });
    const error = await this.link(u, email, 'VERIFY', lang);
    return { message: error ? 'حُفظ البريد، لكن تعذر إرسال رسالة التأكيد' : 'أرسلنا رسالة تأكيد إلى بريدك' };
  }
  /** الجلسات تبقى: الرمز مربوط بالحساب لا باسمه */
  async setUsername(user: AuthUser, d: UsernameDto) {
    const u = await this.assertPassword(user.id, d.password), username = cleanUsername(d.username);
    if (username === u.username) throw new BadRequestException('هذا هو اسم المستخدم الحالي');
    if (await this.prisma.user.findUnique({ where: { username }, select: { id: true } })) throw new ConflictException('اسم المستخدم مستخدم مسبقاً');
    await this.prisma.user.update({ where: { id: u.id }, data: { username } });
    await this.audit.log({ userId: u.id, action: 'USERNAME_CHANGED', entity: 'User', entityId: u.id, before: { username: u.username }, after: { username } });
    return { message: 'تغيّر اسم المستخدم. ادخل به من الآن', username };
  }
  async verifyEmail(token: string) {
    const { r, claim } = await this.use(token, 'VERIFY');
    await claim();
    await this.prisma.user.update({ where: { id: r.userId }, data: { emailVerifiedAt: new Date() } });
    return { message: 'تم تأكيد بريدك' };
  }

  // ------------------------------------------------------------ التفضيلات
  async prefs(user: AuthUser) {
    const [p, u] = await Promise.all([this.prisma.notifyPreference.findUnique({ where: { userId: user.id } }), this.prisma.user.findUniqueOrThrow({ where: { id: user.id } })]);
    return { mutedTypes: p?.mutedTypes ?? [], email: p?.email ?? false, reminders: p?.reminders ?? true, marketing: !!u.marketingConsentAt, phone: u.phone, address: u.email, emailVerified: !!u.emailVerifiedAt, mailEnabled: this.mail.enabled, types: MUTABLE_TYPES };
  }
  async setPrefs(user: AuthUser, { marketing, ...d }: PrefsDto) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (d.email && !u.emailVerifiedAt) throw new BadRequestException('أكّد بريدك الإلكتروني أولاً');
    await this.prisma.notifyPreference.upsert({ where: { userId: user.id }, update: d, create: { userId: user.id, ...d } });
    if (marketing !== undefined && marketing !== !!u.marketingConsentAt) await this.prisma.user.update({ where: { id: user.id }, data: { marketingConsentAt: marketing ? new Date() : null } });
    return this.prefs(user);
  }

  // ------------------------------------------------------------ نسخة من البيانات
  async export(user: AuthUser) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      select: {
        username: true, fullName: true, role: true, phone: true, email: true, emailVerifiedAt: true, marketingConsentAt: true, timezone: true, createdAt: true, lastLoginAt: true, notifyPrefs: { select: { mutedTypes: true, email: true, reminders: true } },
        messages: { select: { body: true, createdAt: true }, orderBy: { createdAt: 'asc' } },
        teacher: { select: { employeeNumber: true, specialization: true, qualification: true, hireDate: true, availability: { select: { day: true, startTime: true, endTime: true, timezone: true } } } },
        guardian: {
          select: {
            nationalId: true, occupation: true, address: true, referralCode: true,
            invoices: { select: { number: true, issuedOn: true, dueOn: true, totalMinor: true, paidMinor: true, refundedMinor: true, currency: true, status: true, lines: true } }, credits: { select: { amountMinor: true, reason: true, createdAt: true } },
            students: {
              select: {
                relation: true,
                student: {
                  select: {
                    studentNumber: true, fullName: true, motherName: true, gender: true, birthDate: true, birthPlace: true, nationality: true, nationalId: true, address: true, phone: true, healthNotes: true, enrollmentDate: true,
                    scores: { where: { assessment: { status: 'APPROVED' } }, select: { value: true, absent: true, comment: true, assessment: { select: { title: true, maxScore: true, date: true } } } },
                    attendance: { select: { status: true, note: true, session: { select: { date: true, periodNo: true } } } }, lessonProgress: { select: { bestPercent: true, masteredAt: true, lesson: { select: { title: true } } } },
                    certificates: { select: { serial: true, title: true, course: true, issuedOn: true, status: true } }, examAttempts: { where: { status: 'GRADED' }, select: { exam: { select: { title: true } }, percent: true, submittedAt: true } },
                    consents: { select: { type: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    await this.audit.log({ userId: user.id, action: 'DATA_EXPORTED', entity: 'User', entityId: user.id });
    return { exportedAt: new Date(), account: u };
  }

  // ------------------------------------------------------------ حذف الحساب
  myDeletion(user: AuthUser) {
    return this.prisma.deletionRequest.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, select: { id: true, status: true, reason: true, note: true, createdAt: true } });
  }
  async requestDeletion(user: AuthUser, d: DeletionDto) {
    if (user.role === 'ADMIN') throw new BadRequestException('حسابات الإدارة تُدار من صفحة المستخدمين');
    await this.assertPassword(user.id, d.password);
    if (await this.prisma.deletionRequest.count({ where: { userId: user.id, status: 'PENDING' } })) throw new ConflictException('طلبك السابق قيد المراجعة');
    const r = await this.prisma.deletionRequest.create({ data: { userId: user.id, reason: d.reason || null } });
    await this.audit.log({ userId: user.id, action: 'DELETION_REQUESTED', entity: 'User', entityId: user.id });
    await this.notify.notify(await this.notify.adminUserIds('privacy.manage'), { type: 'PRIVACY', title: 'طلب حذف حساب', body: user.fullName, link: '/admin/privacy' });
    return r;
  }
  async withdraw(user: AuthUser) {
    const r = await this.prisma.deletionRequest.updateMany({ where: { userId: user.id, status: 'PENDING' }, data: { status: 'WITHDRAWN', handledAt: new Date() } });
    if (!r.count) throw new NotFoundException('لا يوجد طلب قيد المراجعة');
    return { message: 'سُحب الطلب' };
  }

  async deletions(status?: DeletionStatus) {
    const rows = await this.prisma.deletionRequest.findMany({
      where: { status }, orderBy: { createdAt: 'desc' }, take: 200,
      include: { user: { select: { id: true, username: true, fullName: true, role: true, guardian: { select: { invoices: { where: { status: 'OPEN' }, select: { id: true } }, students: { select: { student: { select: { id: true, fullName: true, _count: { select: { guardians: true } } } } } } } } } } },
    });
    return rows.map(({ user: { guardian, ...u }, ...r }) => ({ ...r, user: u, openInvoices: guardian?.invoices.length ?? 0, children: (guardian?.students ?? []).map((s) => ({ fullName: s.student.fullName, erased: s.student._count.guardians === 1 })) }));
  }

  /**
   * المحو: تُزال البيانات الشخصية ويبقى السجل المالي والدراسي بلا هوية، لأن الفواتير يجب حفظها قانوناً.
   * الطفل الذي له ولي أمر آخر لا تُمس بياناته.
   */
  async handleDeletion(admin: AuthUser, id: string, d: HandleDto) {
    const r = await this.prisma.deletionRequest.findUnique({ where: { id }, include: { user: { include: { teacher: true, guardian: { include: { students: { include: { student: { include: { _count: { select: { guardians: true } } } } } } } } } } } });
    if (!r) throw new NotFoundException('الطلب غير موجود');
    if (r.status !== 'PENDING') throw new BadRequestException('عولج هذا الطلب من قبل');
    if (r.user.role === 'ADMIN') throw new BadRequestException('حسابات الإدارة تُدار من صفحة المستخدمين');
    if (d.status === 'REJECTED') {
      if (!d.note) throw new BadRequestException('اكتب سبب الرفض ليظهر لصاحب الطلب');
      await this.prisma.deletionRequest.update({ where: { id }, data: { status: 'REJECTED', note: d.note, handledById: admin.id, handledAt: new Date() } });
      await this.audit.log({ userId: admin.id, action: 'DELETION_REJECTED', entity: 'User', entityId: r.userId, details: { note: d.note } });
      await this.notify.notify([r.userId], { type: 'PRIVACY', title: 'رُدّ على طلب حذف الحساب', body: d.note, link: '/account' });
      return { message: 'تم رفض الطلب وإشعار صاحبه' };
    }
    if (d.confirm !== r.user.username) throw new BadRequestException('اكتب اسم المستخدم كما هو للتأكيد');
    const kids = (r.user.guardian?.students ?? []).filter((s) => s.student._count.guardians === 1).map((s) => s.student);
    const gone = `deleted-${r.userId.slice(0, 8)}`, passwordHash = await bcrypt.hash(randomBytes(32).toString('base64url'), 10);
    const lessons = r.user.teacher ? await this.meetings.erase(admin, r.userId) : [];
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: r.userId }, data: { username: gone, fullName: 'حساب محذوف', phone: null, email: null, emailVerifiedAt: null, marketingConsentAt: null, isActive: false, pendingInvite: false, closedAt: new Date(), passwordHash, tokenVersion: { increment: 1 } } });
      await tx.notification.deleteMany({ where: { userId: r.userId } });
      await tx.pushDevice.deleteMany({ where: { userId: r.userId } });
      await tx.passwordReset.deleteMany({ where: { userId: r.userId } });
      // بريد وعناوين أجهزة: بيانات شخصية لا سجل
      await tx.invitation.deleteMany({ where: { userId: r.userId } });
      await tx.userSession.deleteMany({ where: { userId: r.userId } });
      if (r.user.teacher) {
        await tx.teacher.update({ where: { id: r.user.teacher.id }, data: { archivedAt: r.user.teacher.archivedAt ?? new Date(), qualification: null, employeeNumber: null } });
        await tx.availabilitySlot.deleteMany({ where: { teacherId: r.user.teacher.id } });
      }
      if (r.user.guardian) {
        await tx.guardian.update({ where: { id: r.user.guardian.id }, data: { nationalId: null, occupation: null, address: null, referralCode: null } });
        for (const s of kids) {
          const voices = await tx.recitationSubmission.findMany({ where: { studentId: s.id }, select: { attachmentId: true } });
          await tx.recitationSubmission.deleteMany({ where: { studentId: s.id } });
          await tx.attachment.deleteMany({ where: { id: { in: voices.map((v) => v.attachmentId).filter((x): x is string => !!x) } } });
          await tx.studentNote.deleteMany({ where: { studentId: s.id } });
          await tx.availabilitySlot.deleteMany({ where: { studentId: s.id } });
          await tx.certificate.updateMany({ where: { studentId: s.id }, data: { studentName: 'محذوف', body: '' } });
          await tx.student.update({ where: { id: s.id }, data: { firstName: 'طالب', fatherName: '', lastName: 'محذوف', fullName: 'طالب محذوف', motherName: null, birthDate: null, birthPlace: null, nationality: null, nationalId: null, address: null, phone: null, healthNotes: null, status: 'ARCHIVED', archivedAt: new Date(), archiveReason: 'حذف الحساب بطلب صاحبه' } });
        }
      }
      await tx.deletionRequest.update({ where: { id }, data: { status: 'DONE', reason: null, note: d.note || null, handledById: admin.id, handledAt: new Date() } });
      await this.audit.log({ userId: admin.id, action: 'ACCOUNT_ERASED', entity: 'User', entityId: r.userId, details: { children: kids.length } }, tx);
    });
    // حصصه القادمة تنتقل إلى حساب المنصة
    await this.moved.after([], lessons);
    return { message: 'حُذفت البيانات الشخصية وأُغلق الحساب' };
  }
}

/** الموقع يرسل لغته في ملف الارتباط، والتطبيق في ترويسة */
const lang = (req: Request): 'ar' | 'en' => ((req.header('x-harf-lang') ?? req.cookies?.harf_lang) === 'en' ? 'en' : 'ar');

@ApiTags('الحساب والخصوصية')
@Controller()
export class AccountController {
  constructor(private s: AccountService) {}
  @Public() @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('auth/forgot') @HttpCode(200) forgot(@Body() d: ForgotDto, @Req() req: Request) { return this.s.forgot(d.login, lang(req), req.ip); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('auth/reset') @HttpCode(200) reset(@Body() d: ResetDto, @Req() req: Request) { return this.s.reset(d, req.ip); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('auth/verify-email') @HttpCode(200) verify(@Body() d: TokenDto) { return this.s.verifyEmail(d.token); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('account/email') @HttpCode(200) email(@CurrentUser() u: AuthUser, @Body() d: EmailDto, @Req() req: Request) { return this.s.setEmail(u, d, lang(req)); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('account/username') @HttpCode(200) username(@CurrentUser() u: AuthUser, @Body() d: UsernameDto) { return this.s.setUsername(u, d); }
  @Get('account/preferences') prefs(@CurrentUser() u: AuthUser) { return this.s.prefs(u); }
  @Put('account/preferences') setPrefs(@CurrentUser() u: AuthUser, @Body() d: PrefsDto) { return this.s.setPrefs(u, d); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Get('account/export') export(@CurrentUser() u: AuthUser) { return this.s.export(u); }
  @Get('account/deletion') deletion(@CurrentUser() u: AuthUser) { return this.s.myDeletion(u); }
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) @Post('account/deletion') request(@CurrentUser() u: AuthUser, @Body() d: DeletionDto) { return this.s.requestDeletion(u, d); }
  @Delete('account/deletion') withdraw(@CurrentUser() u: AuthUser) { return this.s.withdraw(u); }
  @Get('privacy/deletions') @RequirePermissions('privacy.manage') deletions(@Query() q: DeletionQuery) { return this.s.deletions(q.status); }
  @Patch('privacy/deletions/:id') @RequirePermissions('privacy.manage') handle(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: HandleDto) { return this.s.handleDeletion(u, id, d); }
}

@Module({ controllers: [AccountController], providers: [AccountService], exports: [AccountService] })
export class AccountModule {}
