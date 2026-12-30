import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { scheduleSettings } from '../schedule/settings';
import { MeetingsService } from '../meetings/meetings.service';

const MIN = 60_000, HOUR = 60 * MIN;
const LICENSED = 2;
const lessonInclude = { teacher: true, meeting: true, zoom: { include: { host: true } }, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } satisfies Prisma.ScheduledLessonInclude;
type Lesson = Prisma.ScheduledLessonGetPayload<{ include: typeof lessonInclude }>;
type Tx = Prisma.TransactionClient;
interface ZoomApiMeeting { id: number; uuid?: string; join_url: string; password?: string; start_url: string; status?: string; start_time?: string }
interface Hook { event: string; event_ts?: number; payload: { plainToken?: string; object?: { id?: string | number; uuid?: string; participant?: { user_name?: string; user_id?: string; participant_uuid?: string; join_time?: string; leave_time?: string } } } }

class ZoomError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

/**
 * حساب زوم مركزي واحد للمنصة (Server-to-Server OAuth). المفاتيح في متغيرات البيئة فقط ولا تُحفظ في قاعدة البيانات.
 * الاجتماع يُنشأ عند إضافة الحصة أو قبل موعدها بمدة تحددها الإدارة، وإلا فعند أول دخول.
 */
@Injectable()
export class ZoomService {
  private logger = new Logger('Zoom');
  private token: { value: string; until: number } | null = null;
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private scope: ScopeService, private meetings: MeetingsService) {}

  /** هل للمعلم اجتماعات مباشرة: حسابه المرتبط، أو رابطه الثابت، أو زوم المركزي */
  live(t: { meetingProvider: string | null; meetingAccountId: string | null; meetingLink: string | null }) {
    return !!this.meetings.mode(t) || this.enabled || !!t.meetingLink;
  }

  get enabled() {
    return !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
  }

  private async bearer() {
    if (this.token && this.token.until > Date.now()) return this.token.value;
    const base = process.env.ZOOM_OAUTH_URL || 'https://zoom.us/oauth/token';
    const r = await fetch(`${base}?grant_type=account_credentials&account_id=${encodeURIComponent(process.env.ZOOM_ACCOUNT_ID!)}`, {
      method: 'POST', headers: { Authorization: `Basic ${Buffer.from(`${process.env.ZOOM_CLIENT_ID}:${process.env.ZOOM_CLIENT_SECRET}`).toString('base64')}` }, signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) throw new ZoomError(401, `oauth ${r.status}`);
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
    if (!r.ok) throw new ZoomError(r.status, `${method} ${path.replace(/\d{6,}/, ':id').replace(/\/users\/[^/]+/, '/users/:host')} ${((await r.json().catch(() => ({}))) as { message?: string }).message ?? ''}`);
    return (r.status === 204 ? undefined : await r.json()) as T;
  }

  private fail(e: unknown): never {
    if (e instanceof HttpException) throw e;
    this.logger.error((e as Error).message);
    if (e instanceof ZoomError && e.status === 429) throw new ServiceUnavailableException('بلغ حساب زوم حد الاجتماعات اليومي. تواصل مع الإدارة');
    if (e instanceof ZoomError && e.status === 401) throw new ServiceUnavailableException('رفض زوم مفاتيح الربط. على الإدارة مراجعتها في إعدادات الخادم');
    throw new ServiceUnavailableException('تعذر الاتصال بزوم. حاول بعد قليل');
  }
  private isGone = (e: unknown) => e instanceof ZoomError && e.status === 404;

  // ------------------------------------------------------------ المضيفون
  async status() {
    const now = new Date(), week = new Date(+now + 7 * 24 * HOUR);
    const [hosts, upcoming, meetings, lessons, failed] = await Promise.all([
      this.prisma.zoomHost.findMany({ orderBy: { createdAt: 'asc' }, include: { _count: { select: { meetings: true } } } }),
      this.prisma.zoomMeeting.count({ where: { endsAt: { gt: now } } }),
      this.prisma.zoomMeeting.findMany({ where: { endsAt: { gt: now } }, orderBy: { startsAt: 'asc' }, select: { hostId: true, startsAt: true, endsAt: true } }),
      this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', online: true, endsAt: { gt: now }, startsAt: { lt: week } }, select: { startsAt: true, endsAt: true } }),
      this.prisma.scheduledLesson.count({ where: { status: 'SCHEDULED', zoomError: { not: null }, endsAt: { gt: now } } }),
    ]);
    // أعلى عدد من الحصص المباشرة في اللحظة نفسها خلال أسبوع: هو عدد المضيفين اللازم
    let open = 0, peak = 0;
    for (const x of lessons.flatMap((l) => [[+l.startsAt, 1], [+l.endsAt, -1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1])) peak = Math.max(peak, (open += x[1]));
    return {
      enabled: this.enabled, webhook: !!process.env.ZOOM_WEBHOOK_SECRET, upcoming, failed, peak,
      hosts: hosts.map((h) => {
        const own = meetings.filter((m) => m.hostId === h.id);
        return { ...h, usable: h.isActive && (h.licenseType === null || h.licenseType === LICENSED), busyNow: own.some((m) => m.startsAt <= now), upcoming: own.length, conflicts: own.filter((m, i) => i > 0 && m.startsAt < own[i - 1].endsAt).length };
      }),
    };
  }

  /** يسأل زوم عن المستخدم ورخصته. لا نفترض أن أحداً مرخّص */
  private async license(email: string) {
    try {
      const z = await this.call<{ id?: string; type: number }>('GET', `/users/${encodeURIComponent(email)}`);
      return { zoomUserId: z.id ?? null, licenseType: z.type, checkedAt: new Date(), checkError: z.type === LICENSED ? null : 'هذا المستخدم بلا رخصة في زوم، واجتماعاته محدودة بأربعين دقيقة' };
    } catch (e) {
      if (this.isGone(e)) return { zoomUserId: null, licenseType: 0, checkedAt: new Date(), checkError: 'هذا البريد ليس مستخدماً في حساب زوم المركزي' };
      this.fail(e);
    }
  }
  async addHost(user: AuthUser, d: { email: string; name?: string }) {
    const email = d.email.trim().toLowerCase();
    const info = this.enabled ? await this.license(email) : {};
    if ('checkError' in info && info.checkError) throw new BadRequestException(info.checkError);
    const h = await this.prisma.zoomHost.create({ data: { email, name: d.name || null, ...info } });
    await this.audit.log({ userId: user.id, action: 'ZOOM_HOST_ADDED', entity: 'ZoomHost', entityId: h.id, details: { email } });
    return h;
  }
  async checkHost(id: string) {
    const h = await this.prisma.zoomHost.findUnique({ where: { id } });
    if (!h) throw new NotFoundException('المضيف غير موجود');
    if (!this.enabled) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    return this.prisma.zoomHost.update({ where: { id }, data: await this.license(h.email) });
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
  private async lesson(id: string) {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id }, include: lessonInclude });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    return l;
  }

  /** الرابط لا يظهر في أي قائمة: يُطلب عند الضغط، لصاحب الحق وفي وقت الحصة فقط */
  async join(user: AuthUser, lessonId: string, again = true): Promise<{ url: string; password: string | null }> {
    const l = await this.lesson(lessonId);
    await this.scope.assertLessonAccess(user, l);
    if (l.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
    if (!l.online) throw new BadRequestException('هذه الحصة ليست مباشرة');
    const s = await scheduleSettings(this.prisma), now = Date.now();
    if (now < +l.startsAt - s.joinBefore * MIN) throw new BadRequestException(`يُفتح الدخول قبل الحصة بـ ${s.joinBefore} دقيقة`);
    if (now > +l.endsAt + s.joinAfter * MIN) throw new BadRequestException('انتهت هذه الحصة');
    if (!this.live(l.teacher)) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    const mode = this.meetings.mode(l.teacher), log = () => this.audit.log({ userId: user.id, action: 'LESSON_JOINED', entity: 'ScheduledLesson', entityId: l.id });
    if (mode === 'LINK' || (!mode && !this.enabled)) {
      await log();
      return { url: l.teacher.meetingLink!, password: null };
    }
    if (mode) {
      try {
        const m = l.meeting ?? (await this.own(l)), r = await this.meetings.url(user, m);
        if (!r) {
          // حُذف الاجتماع عند المزوّد
          await this.meetings.forget(m.id);
          if (again) return this.join(user, lessonId, false);
          throw new ServiceUnavailableException('تعذر الاتصال بخدمة الاجتماعات. حاول بعد قليل');
        }
        await log();
        return r;
      } catch (e) {
        // الرابط الثابت احتياط، فلا تضيع حصة لأن المزوّد لا يجيب. ولي الأمر والمعلم يصلان إلى الغرفة نفسها ما لم يُنشأ اجتماع
        if (!l.teacher.meetingLink || l.meeting) throw e;
        await log();
        return { url: l.teacher.meetingLink, password: null };
      }
    }
    const m = l.zoom ?? (await this.ensure(l));
    await log();
    if (user.role === 'PARENT') return { url: m.joinUrl, password: m.password };
    try {
      // رابط المضيف يعمل ساعتين فقط، فيُطلب من زوم كل مرة ولا يُحفظ
      return { url: (await this.call<ZoomApiMeeting>('GET', `/meetings/${m.zoomId}`)).start_url, password: m.password };
    } catch (e) {
      if (this.isGone(e) && again) {
        await this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } });
        return this.join(user, lessonId, false);
      }
      this.fail(e);
    }
  }

  // ------------------------------------------------------------ إنشاء الاجتماعات وتوزيع المضيفين
  private topic = (l: Lesson) => `${l.title ?? l.sectionSubject.subject.name} — ${groupName(l.section)}`.slice(0, 200);
  private times = (l: { startsAt: Date; endsAt: Date }) => ({ start_time: l.startsAt.toISOString().replace(/\.\d+Z$/, 'Z'), timezone: 'UTC', duration: Math.max(1, Math.round((+l.endsAt - +l.startsAt) / MIN)) });

  /** مضيف فعّال لا اجتماع له في وقت الحصة، ومعها مدة الدخول المبكر والمتأخر. كل مضيف مرخّص: اجتماع واحد في الوقت نفسه */
  private async freeHost(tx: Tx, l: { startsAt: Date; endsAt: Date }, o: { hostId?: string; exceptMeeting?: string } = {}) {
    const s = await scheduleSettings(this.prisma), pad = Math.max(s.joinBefore, s.joinAfter) * MIN;
    return tx.zoomHost.findFirst({
      where: { id: o.hostId, isActive: true, OR: [{ licenseType: null }, { licenseType: LICENSED }], meetings: { none: { id: { not: o.exceptMeeting }, startsAt: { lt: new Date(+l.endsAt + pad) }, endsAt: { gt: new Date(+l.startsAt - pad) } } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async create(l: Lesson, hostId?: string) {
    // معاملة بقفل واحد: ولي أمر ومعلم يدخلان معاً لا ينشئان اجتماعين، ومضيف واحد لا يأخذ حصتين متزامنتين
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
      const have = await tx.zoomMeeting.findUnique({ where: { lessonId: l.id } });
      if (have) return have;
      // قد تكون الحصة تغيّرت أو أُلغيت قبل الوصول إلى هنا
      const now = await tx.scheduledLesson.findUniqueOrThrow({ where: { id: l.id }, include: lessonInclude });
      if (now.status === 'CANCELLED' || !now.online) throw new BadRequestException('أُلغيت هذه الحصة');
      const host = await this.freeHost(tx, now, { hostId });
      if (!host) throw new ConflictException(hostId ? 'هذا المضيف مشغول أو متوقف في وقت الحصة' : 'كل مضيفي زوم مشغولون في هذا الوقت. تواصل مع الإدارة');
      try {
        const z = await this.call<ZoomApiMeeting>('POST', `/users/${encodeURIComponent(host.email)}/meetings`, {
          topic: this.topic(now), type: 2, ...this.times(now), password: String(randomInt(100_000, 1_000_000)),
          settings: { waiting_room: true, join_before_host: false, auto_recording: 'none', mute_upon_entry: true, participant_video: false },
        });
        await tx.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = NULL WHERE "id" = ${l.id}`;
        return await tx.zoomMeeting.create({ data: { lessonId: l.id, hostId: host.id, zoomId: String(z.id), uuid: z.uuid ?? null, joinUrl: z.join_url, password: z.password ?? null, startsAt: now.startsAt, endsAt: now.endsAt, syncedAt: new Date() } });
      } catch (e) {
        this.fail(e);
      }
    }, { timeout: 30_000, maxWait: 30_000 });
  }

  /** ينشئ الاجتماع إن لم يوجد. عند الفشل يُحفظ السبب على الحصة وتُنبَّه الإدارة مرة واحدة */
  private ensure = (l: Lesson, o: { hostId?: string; quiet?: boolean } = {}) => this.guard(l, () => this.create(l, o.hostId), o.quiet);
  /** اجتماع على حساب المعلم المرتبط */
  private own = (l: Lesson, quiet?: boolean) => this.guard(l, () => this.meetings.create(l.id), quiet);
  private async guard<T>(l: Lesson, make: () => Promise<T>, quiet?: boolean): Promise<T> {
    try {
      return await make();
    } catch (e) {
      const reason = e instanceof HttpException ? e.message : 'تعذر الاتصال بزوم. حاول بعد قليل';
      if (!(e instanceof HttpException)) this.logger.error((e as Error).message);
      const first = await this.prisma.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = ${reason} WHERE "id" = ${l.id} AND "zoomError" IS NULL`;
      if (first && !quiet) await this.warnAdmins(1, reason);
      throw e instanceof HttpException ? e : new ServiceUnavailableException(reason);
    }
  }
  private async warnAdmins(n: number, reason: string) {
    await this.notify.notify(await this.notify.adminUserIds('zoom.manage'), { type: 'ZOOM', title: 'حصص بلا اجتماع مباشر', body: `تعذر إنشاء اجتماع لعدد من الحصص: ${n}. ${reason}`, link: '/admin/zoom' });
  }

  /** بعد إضافة حصص: لا يرمي خطأ، فالحصة محفوظة والاجتماع يُعاد إنشاؤه تلقائياً. يعيد سبب الفشل إن وُجد */
  async prepareLessons(ids: string[], o: { quiet?: boolean; notifyReady?: boolean } = {}): Promise<string | null> {
    let error: string | null = null, central = this.enabled;
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: ids }, online: true, status: 'SCHEDULED', zoom: null, meeting: null }, include: lessonInclude, orderBy: { startsAt: 'asc' } })) {
      const mode = this.meetings.mode(l.teacher);
      if (mode === 'LINK' || (!mode && !central)) continue;
      try {
        if (mode) await this.own(l, o.quiet);
        else await this.ensure(l, o);
        if (o.notifyReady) await this.ready(l);
      } catch (e) {
        error = (e as Error).message;
        // زوم المركزي لا يجيب: لا فائدة من المحاولة مع بقية حصصه، وتبقى حصص الحسابات الأخرى
        if (!mode && e instanceof ServiceUnavailableException) central = false;
      }
    }
    return error;
  }
  private async ready(l: Lesson) {
    if (!(await scheduleSettings(this.prisma)).events.includes('ZOOM_READY')) return;
    await this.notify.notify(await this.notify.lessonGuardianUserIds(l), { type: 'LESSON', title: 'الحصة المباشرة جاهزة', body: `${l.sectionSubject.subject.name} (${groupName(l.section)})`, link: '/parent/timetable' });
  }

  /** مهمة دورية: اجتماعات الحصص القريبة، والحذف المعلّق، وفحص الرخص */
  async maintain(now = new Date()) {
    if (this.enabled) await this.cleanup();
    const s = await scheduleSettings(this.prisma);
    const rows = await this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', online: true, zoom: null, meeting: null, ...(this.enabled ? {} : { teacher: { meetingProvider: { in: ['GOOGLE', 'ZOOM'] } } }), startsAt: { gt: now, lte: new Date(+now + s.zoomAheadHours * HOUR) } }, select: { id: true, zoomError: true }, orderBy: { startsAt: 'asc' }, take: 40 });
    const error = await this.prepareLessons(rows.map((r) => r.id), { quiet: true, notifyReady: true });
    if (error) {
      const fresh = await this.prisma.scheduledLesson.count({ where: { id: { in: rows.filter((r) => !r.zoomError).map((r) => r.id) }, zoomError: { not: null } } });
      if (fresh) await this.warnAdmins(fresh, error);
    }
    if (this.enabled) for (const h of await this.prisma.zoomHost.findMany({ where: { isActive: true, OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(+now - 24 * HOUR) } }] } })) await this.checkHost(h.id).catch(() => undefined);
    return rows.length;
  }
  private async cleanup() {
    for (const { zoomId } of await this.prisma.zoomCleanup.findMany({ orderBy: { createdAt: 'asc' }, take: 20 })) {
      try {
        await this.call('DELETE', `/meetings/${zoomId}`);
      } catch (e) {
        if (!this.isGone(e)) return this.logger.error(`لم يُحذف الاجتماع من زوم: ${(e as Error).message}`);
      }
      await this.prisma.zoomCleanup.deleteMany({ where: { zoomId } });
    }
  }

  /** عند إلغاء حصة أو إسقاطها من الجدول: يُحذف اجتماعها. فشل زوم لا يوقف التعديل، والحذف يُعاد لاحقاً */
  async release(lessonIds: string[]) {
    await this.meetings.release(lessonIds);
    for (const m of await this.prisma.zoomMeeting.findMany({ where: { lessonId: { in: lessonIds } } })) await this.drop(m);
  }
  private async drop(m: { id: string; zoomId: string }) {
    await this.prisma.$transaction([this.prisma.zoomCleanup.createMany({ data: { zoomId: m.zoomId }, skipDuplicates: true }), this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } })]);
    if (!this.enabled) return;
    try {
      await this.call('DELETE', `/meetings/${m.zoomId}`);
    } catch (e) {
      if (!this.isGone(e)) return this.logger.error(`لم يُحذف الاجتماع من زوم: ${(e as Error).message}`);
    }
    await this.prisma.zoomCleanup.deleteMany({ where: { zoomId: m.zoomId } });
  }

  /** بعد تغيير موعد أو تفاصيل: يبقى الاجتماع نفسه إن كان مضيفه متاحاً في الوقت الجديد، وإلا يُنشأ غيره */
  async reschedule(lessonIds: string[]) {
    const again = await this.meetings.reschedule(lessonIds);
    if (again.length) await this.prepareLessons(again);
    const rows = await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, zoom: { isNot: null } }, include: lessonInclude });
    for (const l of rows) {
      const m = l.zoom!;
      const kept = this.enabled && !this.meetings.mode(l.teacher) && l.status === 'SCHEDULED' && l.online && (await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
        if (!(await this.freeHost(tx, l, { hostId: m.hostId, exceptMeeting: m.id }))) return false;
        await this.call('PATCH', `/meetings/${m.zoomId}`, { topic: this.topic(l), ...this.times(l) });
        await tx.zoomMeeting.updateMany({ where: { id: m.id }, data: { startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
        return true;
      }, { timeout: 30_000, maxWait: 30_000 }).catch((e) => { this.logger.error((e as Error).message); return false; }));
      if (kept) continue;
      await this.drop(m);
      await this.prepareLessons([l.id]);
    }
  }

  // ------------------------------------------------------------ إدارة اجتماع حصة
  private async managed(user: AuthUser, lessonId: string) {
    const l = await this.lesson(lessonId);
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertLessonAccess(user, l);
    return l;
  }

  /** للإدارة ومعلم الحصة. لا يحوي رابط المضيف */
  async meeting(user: AuthUser, lessonId: string) {
    const l = await this.managed(user, lessonId);
    const m = await this.prisma.zoomMeeting.findUnique({ where: { lessonId }, include: { host: true, participants: { orderBy: { joinedAt: 'asc' } } } });
    const own = l.meeting, account = own && (await this.prisma.meetingAccount.findUnique({ where: { id: own.accountId } }));
    if (own)
      return {
        enabled: true, online: l.online, error: l.zoomError, provider: own.provider,
        meeting: {
          zoomId: own.externalId.replace('spaces/', ''), uuid: null, password: own.password, joinUrl: own.joinUrl, status: own.status, startsAt: own.startsAt, endsAt: own.endsAt, syncedAt: own.syncedAt,
          host: user.role === 'ADMIN' && account ? { id: account.id, email: account.email, name: account.name } : null,
          participants: ((own.attendance ?? []) as unknown as { name: string; joinedAt: string; leftAt: string | null }[]).map((p) => ({ name: p.name, joinedAt: p.joinedAt, leftAt: p.leftAt })),
        },
      };
    return {
      enabled: this.live(l.teacher), online: l.online, error: l.zoomError, provider: this.meetings.mode(l.teacher) ?? (this.enabled ? 'CENTRAL' : 'LINK'),
      meeting: m && {
        zoomId: m.zoomId, uuid: m.uuid, password: m.password, joinUrl: m.joinUrl, status: m.status, startsAt: m.startsAt, endsAt: m.endsAt, syncedAt: m.syncedAt,
        host: user.role === 'ADMIN' ? { id: m.hostId, email: m.host.email, name: m.host.name } : null,
        participants: m.participants.map((p) => ({ name: p.name, joinedAt: p.joinedAt, leftAt: p.leftAt })),
      },
    };
  }

  /** إنشاء الاجتماع الآن، أو نقله إلى مضيف آخر (للإدارة) */
  async setMeeting(user: AuthUser, lessonId: string, hostId?: string) {
    const l = await this.managed(user, lessonId);
    if (hostId && user.role !== 'ADMIN') throw new BadRequestException('اختيار المضيف للإدارة فقط');
    if (l.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
    if (!l.online) throw new BadRequestException('هذه الحصة ليست مباشرة');
    if (l.endsAt <= new Date()) throw new BadRequestException('انتهت هذه الحصة');
    const mode = this.meetings.mode(l.teacher);
    if (mode === 'LINK') return { message: 'لهذا المعلم رابط اجتماع ثابت' };
    if (mode) {
      if (hostId) throw new BadRequestException('حصص هذا المعلم على حسابه المرتبط. غيّر طريقة اجتماعاته من حسابات الاجتماعات');
      if (l.meeting) return { message: 'الاجتماع موجود' };
      await this.own(l, true);
      await this.audit.log({ userId: user.id, action: 'ZOOM_MEETING_CREATED', entity: 'ScheduledLesson', entityId: l.id });
      return { message: 'أُنشئ الاجتماع' };
    }
    if (!this.enabled) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    const old = l.zoom;
    if (old && (!hostId || hostId === old.hostId)) return { message: 'الاجتماع موجود' };
    if (old) {
      if (old.status === 'STARTED') throw new BadRequestException('بدأ الاجتماع، فلا يمكن تغيير مضيفه');
      // التحقق قبل الحذف: لا نفقد اجتماعاً صالحاً لمضيف مشغول
      if (!(await this.freeHost(this.prisma, l, { hostId }))) throw new ConflictException('هذا المضيف مشغول أو متوقف في وقت الحصة');
      await this.drop(old);
    }
    await this.ensure(l, { hostId, quiet: true });
    await this.audit.log({ userId: user.id, action: old ? 'ZOOM_MEETING_REPLACED' : 'ZOOM_MEETING_CREATED', entity: 'ScheduledLesson', entityId: l.id });
    if (old && (await scheduleSettings(this.prisma)).events.includes('ZOOM_CHANGED')) await this.notify.notify(await this.notify.lessonGuardianUserIds(l), { type: 'LESSON', title: 'تغيّر رابط الحصة المباشرة', body: `${l.sectionSubject.subject.name} (${groupName(l.section)}). ادخل من زر «دخول الحصة» في المنصة`, link: '/parent/timetable' });
    return { message: old ? 'نُقل الاجتماع إلى المضيف الجديد' : 'أُنشئ الاجتماع' };
  }

  async removeMeeting(user: AuthUser, lessonId: string) {
    const l = await this.managed(user, lessonId);
    if (l.meeting) {
      if (l.meeting.status === 'STARTED') throw new BadRequestException('بدأ الاجتماع، فلا يمكن حذفه');
      await this.meetings.release([lessonId]);
      await this.audit.log({ userId: user.id, action: 'ZOOM_MEETING_REMOVED', entity: 'ScheduledLesson', entityId: l.id });
      return { message: 'حُذف الاجتماع' };
    }
    if (!l.zoom) throw new NotFoundException('لا اجتماع لهذه الحصة');
    if (l.zoom.status === 'STARTED') throw new BadRequestException('بدأ الاجتماع، فلا يمكن حذفه');
    await this.drop(l.zoom);
    await this.audit.log({ userId: user.id, action: 'ZOOM_MEETING_REMOVED', entity: 'ScheduledLesson', entityId: l.id });
    return { message: 'حُذف الاجتماع' };
  }

  /** يقارن الاجتماع بما في زوم: المحذوف يُنشأ من جديد، والمختلف في موعده يُصحَّح */
  async sync(user: AuthUser, lessonId: string) {
    const l = await this.managed(user, lessonId), m = l.zoom;
    if (l.meeting) {
      for (const id of await this.meetings.reschedule([lessonId])) await this.own(await this.lesson(id), true);
      return { message: 'الاجتماع مطابق لموعد الحصة' };
    }
    if (!m) throw new NotFoundException('لا اجتماع لهذه الحصة');
    if (!this.enabled) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    try {
      const z = await this.call<ZoomApiMeeting>('GET', `/meetings/${m.zoomId}`);
      const off = !!z.start_time && +new Date(z.start_time) !== +l.startsAt && l.startsAt > new Date();
      if (off) await this.call('PATCH', `/meetings/${m.zoomId}`, this.times(l));
      await this.prisma.zoomMeeting.updateMany({ where: { id: m.id }, data: { uuid: z.uuid ?? m.uuid, joinUrl: z.join_url ?? m.joinUrl, status: z.status === 'started' ? 'STARTED' : m.status === 'STARTED' ? 'ENDED' : m.status, syncedAt: new Date() } });
      return { message: off ? 'كان موعد الاجتماع في زوم مختلفاً، فصُحّح' : 'الاجتماع مطابق لما في زوم' };
    } catch (e) {
      if (!this.isGone(e)) this.fail(e);
      await this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } });
      if (l.endsAt <= new Date()) return { message: 'الاجتماع محذوف من زوم' };
      await this.ensure(l, { quiet: true });
      return { message: 'كان الاجتماع محذوفاً من زوم، فأُنشئ غيره' };
    }
  }

  // ------------------------------------------------------------ أحداث زوم
  async webhook(raw: Buffer | undefined, signature?: string, timestamp?: string) {
    const secret = process.env.ZOOM_WEBHOOK_SECRET;
    if (!secret || !raw || !signature || !timestamp || !(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) throw new UnauthorizedException();
    const want = Buffer.from(`v0=${createHmac('sha256', secret).update(`v0:${timestamp}:${raw.toString('utf8')}`).digest('hex')}`), got = Buffer.from(signature);
    if (want.length !== got.length || !timingSafeEqual(want, got)) throw new UnauthorizedException();
    const b = JSON.parse(raw.toString('utf8')) as Hook;
    if (b.event === 'endpoint.url_validation') return { plainToken: b.payload.plainToken, encryptedToken: createHmac('sha256', secret).update(b.payload.plainToken ?? '').digest('hex') };
    const key = createHash('sha256').update(raw).digest('hex');
    // البصمة والأثر في معاملة واحدة: إن فشلت المعالجة يعيد زوم الإرسال فتُعالج، وإن نجحت فالتكرار لا يغيّر شيئاً
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.zoomEvent.createMany({ data: { id: key }, skipDuplicates: true })).count) return;
      await this.apply(tx, b);
    });
    return { ok: true };
  }

  private async apply(tx: Tx, b: Hook) {
    const o = b.payload.object, m = o?.id !== undefined && (await tx.zoomMeeting.findUnique({ where: { zoomId: String(o.id) } }));
    if (!m) return;
    const at = b.event_ts ? new Date(b.event_ts) : new Date();
    if (b.event === 'meeting.deleted') return void (await tx.zoomMeeting.deleteMany({ where: { id: m.id } }));
    const status = { 'meeting.started': 'STARTED', 'meeting.ended': 'ENDED' }[b.event];
    if (status) {
      await tx.zoomMeeting.updateMany({ where: { id: m.id, OR: [{ lastEventAt: null }, { lastEventAt: { lte: at } }] }, data: { status, lastEventAt: at, uuid: o!.uuid ?? undefined } });
      if (status === 'ENDED') await tx.zoomParticipant.updateMany({ where: { meetingId: m.id, leftAt: null, joinedAt: { lte: at } }, data: { leftAt: at } });
      return;
    }
    const p = o!.participant;
    if (!p) return;
    const key = String(p.participant_uuid ?? p.user_id ?? p.user_name ?? '');
    if (b.event === 'meeting.participant_joined') await tx.zoomParticipant.createMany({ data: { meetingId: m.id, key, name: (p.user_name ?? '').slice(0, 100), joinedAt: p.join_time ? new Date(p.join_time) : at }, skipDuplicates: true });
    if (b.event === 'meeting.participant_left') {
      const open = await tx.zoomParticipant.findFirst({ where: { meetingId: m.id, key, leftAt: null }, orderBy: { joinedAt: 'desc' } });
      if (open) await tx.zoomParticipant.update({ where: { id: open.id }, data: { leftAt: p.leave_time ? new Date(p.leave_time) : at } });
    }
  }
}
