import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Global, HttpCode, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, RawBodyRequest, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { IsBoolean, IsEmail, IsOptional, IsString, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS } from '../../core/scope.service';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';

/** يُفتح الدخول قبل الحصة وبعدها بربع ساعة */
const WINDOW = 15 * 60_000;
class HostDto {
  @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email: string;
  @IsOptional() @IsString() @MaxLength(100) name?: string;
}
class HostUpdateDto {
  @IsBoolean() isActive: boolean;
}
const lessonInclude = { zoom: { include: { host: true } }, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } satisfies Prisma.ScheduledLessonInclude;
type Lesson = Prisma.ScheduledLessonGetPayload<{ include: typeof lessonInclude }>;

class ZoomError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/**
 * حساب زوم مركزي واحد للمنصة (Server-to-Server OAuth). المفاتيح في متغيرات البيئة فقط ولا تُحفظ في قاعدة البيانات.
 * الاجتماع يُنشأ عند أول دخول إلى الحصة في وقتها، فلا تُستهلك حدود زوم اليومية في حصص قد تتغير.
 */
@Injectable()
export class ZoomService {
  private logger = new Logger('Zoom');
  private token: { value: string; until: number } | null = null;
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  get enabled() {
    return !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
  }

  private async bearer() {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const base = process.env.ZOOM_OAUTH_URL || 'https://zoom.us/oauth/token';
    const r = await fetch(`${base}?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID!)}`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString('base64')}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new ZoomError(r.status, 'oauth');
    const j = (await r.json()) as { access_token: string; expires_in: number };
    this.token = { value: j.access_token, until: Date.now() + (j.expires_in - 60) * 1000 };
    return j.access_token;
  }

  private async call<T>(method: string, path: string, body?: object, retry = true): Promise<T> {
    const r = await fetch(`${process.env.ZOOM_API_URL || 'https://api.zoom.us/v2'}${path}`, { method, headers: { Authorization: `Bearer ${await this.bearer()}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    if (r.status === 401 && retry) {
      this.token = null;
      return this.call(method, path, body, false);
    }
    if (!r.ok) throw new ZoomError(r.status, `${method} ${path.replace(/\d{6,}/, ':id')} ${((await r.json().catch(() => ({}))) as { message?: string }).message ?? ''}`);
    return (r.status === 204 ? undefined : await r.json()) as T;
  }

  private fail(e: unknown): never {
    this.logger.error((e as Error).message);
    if (e instanceof ZoomError && e.status === 429) throw new ServiceUnavailableException('بلغ حساب زوم حد الاجتماعات اليومي. تواصل مع الإدارة');
    throw new ServiceUnavailableException('تعذر الاتصال بزوم. حاول بعد قليل');
  }

  // ------------------------------------------------------------ المضيفون
  async status() {
    return { enabled: this.enabled, hosts: await this.prisma.zoomHost.findMany({ orderBy: { createdAt: 'asc' }, include: { _count: { select: { meetings: true } } } }), upcoming: await this.prisma.zoomMeeting.count({ where: { endsAt: { gt: new Date() } } }) };
  }
  async addHost(user: AuthUser, d: HostDto) {
    const email = d.email.trim().toLowerCase();
    if (this.enabled) {
      try {
        const z = await this.call<{ type: number }>('GET', `/users/${encodeURIComponent(email)}`);
        if (z.type !== 2) throw new BadRequestException('هذا المستخدم بلا رخصة في زوم، واجتماعاته محدودة بأربعين دقيقة');
      } catch (e) {
        if (e instanceof BadRequestException) throw e;
        if (e instanceof ZoomError && e.status === 404) throw new BadRequestException('هذا البريد ليس مستخدماً في حساب زوم المركزي');
        this.fail(e);
      }
    }
    const h = await this.prisma.zoomHost.create({ data: { email, name: d.name || null } });
    await this.audit.log({ userId: user.id, action: 'ZOOM_HOST_ADDED', entity: 'ZoomHost', entityId: h.id, details: { email } });
    return h;
  }
  async setHost(user: AuthUser, id: string, isActive: boolean) {
    const h = await this.prisma.zoomHost.update({ where: { id }, data: { isActive } });
    await this.audit.log({ userId: user.id, action: 'ZOOM_HOST_UPDATED', entity: 'ZoomHost', entityId: id, details: { isActive } });
    return h;
  }
  async removeHost(user: AuthUser, id: string) {
    if (await this.prisma.zoomMeeting.count({ where: { hostId: id } })) throw new BadRequestException('للمضيف اجتماعات مسجلة. أوقفه بدل حذفه');
    await this.prisma.zoomHost.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'ZOOM_HOST_REMOVED', entity: 'ZoomHost', entityId: id });
    return { message: 'تم حذف المضيف' };
  }

  // ------------------------------------------------------------ الدخول إلى الحصة
  private async assertLesson(user: AuthUser, l: Lesson) {
    if (user.role === 'ADMIN') return;
    if (user.role === 'TEACHER' && l.teacherId === user.teacherId) return;
    if (user.role === 'PARENT' && (await this.prisma.enrollment.count({ where: { sectionId: l.sectionId, student: { status: 'ACTIVE', guardians: { some: { guardianId: user.guardianId } } } } }))) return;
    throw new ForbiddenException(NO_ACCESS);
  }

  /** الرابط لا يظهر في أي قائمة: يُطلب عند الضغط، لصاحب الحق وفي وقت الحصة فقط */
  async join(user: AuthUser, lessonId: string): Promise<{ url: string; password: string | null }> {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id: lessonId }, include: lessonInclude });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    await this.assertLesson(user, l);
    if (l.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
    const now = Date.now();
    if (now < +l.startsAt - WINDOW) throw new BadRequestException('يُفتح الدخول قبل الحصة بربع ساعة');
    if (now > +l.endsAt + WINDOW) throw new BadRequestException('انتهت هذه الحصة');
    if (!this.enabled) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    const m = l.zoom ?? (await this.create(l));
    await this.audit.log({ userId: user.id, action: 'LESSON_JOINED', entity: 'ScheduledLesson', entityId: l.id });
    if (user.role === 'PARENT') return { url: m.joinUrl, password: m.password };
    try {
      // رابط المضيف يعمل ساعتين فقط، فيُطلب من زوم كل مرة ولا يُحفظ
      return { url: (await this.call<{ start_url: string }>('GET', `/meetings/${m.zoomId}`)).start_url, password: m.password };
    } catch (e) {
      if (e instanceof ZoomError && e.status === 404) {
        await this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } });
        return this.join(user, lessonId);
      }
      this.fail(e);
    }
  }

  private async create(l: Lesson) {
    // معاملة بقفل واحد: ولي أمر ومعلم يدخلان معاً لا ينشئان اجتماعين، ومضيف واحد لا يأخذ حصتين متزامنتين
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
      const have = await tx.zoomMeeting.findUnique({ where: { lessonId: l.id } });
      if (have) return have;
      const from = new Date(+l.startsAt - WINDOW), to = new Date(+l.endsAt + WINDOW);
      const host = await tx.zoomHost.findFirst({ where: { isActive: true, meetings: { none: { startsAt: { lt: to }, endsAt: { gt: from } } } }, orderBy: { createdAt: 'asc' } });
      if (!host) throw new ConflictException('كل مضيفي زوم مشغولون في هذا الوقت. تواصل مع الإدارة');
      try {
        const z = await this.call<{ id: number; join_url: string; password?: string }>('POST', `/users/${encodeURIComponent(host.email)}/meetings`, {
          topic: `${l.sectionSubject.subject.name} — ${groupName(l.section)}`, type: 2, start_time: l.startsAt.toISOString().replace(/\.\d+Z$/, 'Z'), timezone: 'UTC', duration: Math.max(1, Math.round((+l.endsAt - +l.startsAt) / 60_000)),
          password: String(randomInt(100_000, 1_000_000)), settings: { waiting_room: true, join_before_host: false, auto_recording: 'none', mute_upon_entry: true, participant_video: false },
        });
        return await tx.zoomMeeting.create({ data: { lessonId: l.id, hostId: host.id, zoomId: String(z.id), joinUrl: z.join_url, password: z.password ?? null, startsAt: l.startsAt, endsAt: l.endsAt } });
      } catch (e) {
        this.fail(e);
      }
    }, { timeout: 30_000, maxWait: 30_000 });
  }

  /** عند تأجيل حصة أو إلغائها أو إسقاطها من الجدول: يُحذف اجتماعها ويُنشأ غيره وقت الحاجة. فشل زوم لا يوقف التعديل */
  async release(lessonIds: string[]) {
    const rows = await this.prisma.zoomMeeting.findMany({ where: { lessonId: { in: lessonIds } } });
    for (const m of rows) {
      if (this.enabled) await this.call('DELETE', `/meetings/${m.zoomId}`).catch((e) => { if (!(e instanceof ZoomError && e.status === 404)) this.logger.error(`لم يُحذف الاجتماع من زوم: ${(e as Error).message}`); });
      await this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } });
    }
  }

  // ------------------------------------------------------------ إشعارات زوم
  async webhook(raw: Buffer | undefined, signature?: string, timestamp?: string) {
    const secret = process.env.ZOOM_WEBHOOK_SECRET;
    if (!secret || !raw || !signature || !timestamp || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) throw new UnauthorizedException();
    const want = Buffer.from(`v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${raw.toString('utf8')}`).digest('hex')}`), got = Buffer.from(signature);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw new UnauthorizedException();
    const b = JSON.parse(raw.toString('utf8')) as { event: string; payload: { plainToken?: string; object?: { id?: string | number } } };
    if (b.event === 'endpoint.url_validation') return { plainToken: b.payload.plainToken, encryptedToken: createHmac('sha256', secret).update(b.payload.plainToken ?? '').digest('hex') };
    const id = String(b.payload.object?.id ?? '');
    if (b.event === 'meeting.deleted') await this.prisma.zoomMeeting.deleteMany({ where: { zoomId: id } });
    const status = { 'meeting.started': 'STARTED', 'meeting.ended': 'ENDED' }[b.event];
    if (status) await this.prisma.zoomMeeting.updateMany({ where: { zoomId: id }, data: { status } });
    return { ok: true };
  }
}

@ApiTags('زوم')
@Controller()
export class ZoomController {
  constructor(private s: ZoomService) {}
  @Get('zoom') @RequirePermissions('zoom.manage') status() { return this.s.status(); }
  @Post('zoom/hosts') @RequirePermissions('zoom.manage') add(@CurrentUser() u: AuthUser, @Body() d: HostDto) { return this.s.addHost(u, d); }
  @Patch('zoom/hosts/:id') @RequirePermissions('zoom.manage') set(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: HostUpdateDto) { return this.s.setHost(u, id, d.isActive); }
  @Delete('zoom/hosts/:id') @RequirePermissions('zoom.manage') del(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeHost(u, id); }
  @Post('zoom/lessons/:id/join') @HttpCode(200) @RequirePermissions('timetable.view') join(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.join(u, id); }
  @Public() @Post('public/zoom/webhook') @HttpCode(200)
  hook(@Req() req: RawBodyRequest<Request>) { return this.s.webhook(req.rawBody, req.header('x-zm-signature'), req.header('x-zm-request-timestamp')); }
}

@Global()
@Module({ controllers: [ZoomController], providers: [ZoomService], exports: [ZoomService] })
export class ZoomModule {}
