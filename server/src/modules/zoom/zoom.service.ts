import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { scheduleSettings } from '../schedule/settings';
import { MeetingsService, Picked } from '../meetings/meetings.service';
import { PROVIDER_NAMES, ProviderError } from '../meetings/providers';
import { zoomBody, ZoomMeetingJson as ZoomApiMeeting, zoomResume, zoomTimes } from '../meetings/providers/zoom.provider';
import { retryAfter } from '../meetings/providers/http';
import { MeetingOutage, SyncProvider } from '../meetings/sync.service';

const MIN = 60_000, HOUR = 60 * MIN;
const LICENSED = 2;
const lessonInclude = { teacher: true, meeting: true, zoom: { include: { host: true } }, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } satisfies Prisma.ScheduledLessonInclude;
type Lesson = Prisma.ScheduledLessonGetPayload<{ include: typeof lessonInclude }>;
type Tx = Prisma.TransactionClient;
interface Hook { event: string; event_ts?: number; payload: { plainToken?: string; user_id?: string; object?: { id?: string | number; uuid?: string; participant?: { user_name?: string; user_id?: string; participant_uuid?: string; join_time?: string; leave_time?: string } } } }

class ZoomError extends ProviderError {}
interface Quiet { quiet?: boolean; notifyReady?: boolean }

/**
 * حساب زوم مركزي واحد للمنصة (Server-to-Server OAuth). المفاتيح في متغيرات البيئة فقط ولا تُحفظ في قاعدة البيانات.
 * الاجتماع يُنشأ عند إضافة الحصة أو قبل موعدها بمدة تحددها الإدارة، وإلا فعند أول دخول.
 */
@Injectable()
export class ZoomService {
  private logger = new Logger('Zoom');
  private token: { value: string; until: number } | null = null;
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private scope: ScopeService, private meetings: MeetingsService) {}

  /** هل للحصة اجتماع مباشر: على منصتها المختارة أو حساب معلمها أو رابطه الثابت أو زوم المركزي */
  live(l: Picked) { return this.meetings.live(l); }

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
    const auth = await this.bearer();
    const r = await fetch(`${process.env.ZOOM_API_URL || 'https://api.zoom.us/v2'}${path}`, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) }).catch((e: Error) => { throw new ZoomError(0, `${method} ${e.name}`); });
    if (r.status === 401 && retry) {
      this.token = null;
      return this.call(method, path, body, false);
    }
    if (!r.ok) throw new ZoomError(r.status, `${method} ${path.replace(/\d{6,}/, ':id').replace(/\/users\/[^/]+/, '/users/:host')} ${((await r.json().catch(() => ({}))) as { message?: string }).message ?? ''}`, { retryAfter: retryAfter(r.headers.get('retry-after')) });
    return (r.status === 204 ? undefined : await r.json()) as T;
  }

  private fail(e: unknown): never {
    if (e instanceof HttpException) throw e;
    this.logger.error((e as Error).message);
    if (e instanceof ZoomError && e.status === 429) throw new MeetingOutage('بلغ حساب زوم حد الاجتماعات اليومي. تواصل مع الإدارة', e.retryAfter);
    if (e instanceof ZoomError && e.status === 401) throw new ServiceUnavailableException('رفض زوم مفاتيح الربط. على الإدارة مراجعتها في إعدادات الخادم');
    throw new MeetingOutage('تعذر الاتصال بزوم. حاول بعد قليل', e instanceof ZoomError ? e.retryAfter : undefined);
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
    if (!l.confirmedAt) throw new BadRequestException('لم تُعتمد هذه الحصة بعد');
    await this.meetings.options();
    if (!l.meeting && !l.zoom && !this.live(l)) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    // اجتماع أُنشئ يبقى طريق الدخول، ولو تغيّرت الإعدادات بعده
    const picked = this.meetings.mode(l), mode = l.meeting ? (l.meeting.provider as 'GOOGLE') : l.zoom ? null : picked === 'OFF' || (picked && picked !== 'LINK' && !this.meetings.ready(l, picked)) ? 'LINK' : picked, log = () => this.audit.log({ userId: user.id, action: 'LESSON_JOINED', entity: 'ScheduledLesson', entityId: l.id });
    if (mode === 'LINK' || (!mode && !l.zoom && !this.enabled)) {
      await log();
      return { url: l.teacher.meetingLink!, password: null };
    }
    if (mode) {
      try {
        const m = l.meeting ?? (await this.own(l, mode)), r = await this.meetings.url(user, m);
        if (!r) {
          // حُذف الاجتماع عند المزوّد
          await this.meetings.forget(m);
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
  /** المادة والصف فقط: عنوان الحصة قد يحوي اسم طالب */
  private topic = (l: Lesson) => `${l.sectionSubject.subject.name} — ${groupName(l.section)}`.slice(0, 200);

  /** مضيف فعّال لا اجتماع له في وقت الحصة، ومعها مدة الدخول المبكر والمتأخر. كل مضيف مرخّص: اجتماع واحد في الوقت نفسه */
  private async freeHost(tx: Tx, l: { startsAt: Date; endsAt: Date }, o: { hostId?: string; exceptMeeting?: string } = {}) {
    const s = await scheduleSettings(this.prisma), pad = Math.max(s.joinBefore, s.joinAfter) * MIN;
    return tx.zoomHost.findFirst({
      where: { id: o.hostId, isActive: true, OR: [{ licenseType: null }, { licenseType: LICENSED }], meetings: { none: { id: { not: o.exceptMeeting }, startsAt: { lt: new Date(+l.endsAt + pad) }, endsAt: { gt: new Date(+l.startsAt - pad) } } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  private async create(l: Lesson, hostId?: string) {
    const security = await this.meetings.options(), sync = await this.meetings.sync.begin(l.id, 'CENTRAL', 'CREATE');
    // معاملة بقفل واحد: ولي أمر ومعلم يدخلان معاً لا ينشئان اجتماعين، ومضيف واحد لا يأخذ حصتين متزامنتين
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
      const have = await tx.zoomMeeting.findUnique({ where: { lessonId: l.id } });
      if (have) return { meeting: have, fresh: false };
      // قد تكون الحصة تغيّرت أو أُلغيت قبل الوصول إلى هنا
      const now = await tx.scheduledLesson.findUniqueOrThrow({ where: { id: l.id }, include: lessonInclude });
      if (now.status === 'CANCELLED' || !now.online) throw new BadRequestException('أُلغيت هذه الحصة');
      const host = await this.freeHost(tx, now, { hostId });
      if (!host) throw new ConflictException(hostId ? 'هذا المضيف مشغول أو متوقف في وقت الحصة' : 'كل مضيفي زوم مشغولون في هذا الوقت. تواصل مع الإدارة');
      try {
        const user = encodeURIComponent(host.email);
        let z = sync.resumed ? await zoomResume((path) => this.call('GET', path), user, sync.key) : null;
        if (z?.start_time && +new Date(z.start_time) !== +now.startsAt) await this.call('PATCH', `/meetings/${z.id}`, zoomTimes(now));
        z ??= await this.call<ZoomApiMeeting>('POST', `/users/${user}/meetings`, zoomBody({ topic: this.topic(now), startsAt: now.startsAt, endsAt: now.endsAt, security }, sync.key));
        await tx.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = NULL WHERE "id" = ${l.id}`;
        return { meeting: await tx.zoomMeeting.create({ data: { lessonId: l.id, hostId: host.id, zoomId: String(z.id), uuid: z.uuid ?? null, joinUrl: z.join_url, password: z.password ?? null, startsAt: now.startsAt, endsAt: now.endsAt, syncedAt: new Date() } }), fresh: true };
      } catch (e) {
        this.fail(e);
      }
    }, { timeout: 30_000, maxWait: 30_000 });
  }

  /** ينشئ الاجتماع إن لم يوجد. عند الفشل يُحفظ السبب على الحصة وتُعاد المحاولة وحدها، وتُنبَّه الإدارة مرة واحدة إن لزم */
  private ensure = (l: Lesson, o: Quiet & { hostId?: string } = {}) => this.guard(l, 'CENTRAL', () => this.create(l, o.hostId), o);
  /** اجتماع على حساب مربوط */
  private own = (l: Lesson, p: 'GOOGLE' | 'ZOOM', o: Quiet = {}) => this.guard(l, p, () => this.meetings.create(l.id, p), o);
  private async guard<T>(l: Lesson, p: SyncProvider, make: () => Promise<{ meeting: T; fresh: boolean }>, o: Quiet): Promise<T> {
    const sync = this.meetings.sync;
    try {
      const r = await make();
      if (r.fresh) {
        const recovered = await sync.done(l.id, p, 'CREATE', (r.meeting as { accountId?: string }).accountId ?? null);
        // الحصة أُعلنت بلا رابط ثم صار لها رابط: يُبلَّغ أهلها مرة واحدة
        if (recovered || o.notifyReady) await this.ready(l, recovered).catch((e: Error) => this.logger.warn(e.message));
      } else await this.prisma.meetingSync.updateMany({ where: { lessonId: l.id, state: 'PROCESSING' }, data: { state: 'SYNCED', nextAttemptAt: null } });
      return r.meeting;
    } catch (e) {
      const reason = e instanceof HttpException ? e.message : 'تعذر الاتصال بزوم. حاول بعد قليل';
      if (!(e instanceof HttpException)) this.logger.error((e as Error).message);
      await this.prisma.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = ${reason} WHERE "id" = ${l.id}`;
      this.retrySoon(await sync.failed(l.id, p, 'CREATE', reason, { transient: e instanceof MeetingOutage || !(e instanceof HttpException), retryAfter: e instanceof MeetingOutage ? e.retryAfter : undefined }));
      if (!o.quiet) await this.alert([l.id]);
      throw e instanceof HttpException ? e : new ServiceUnavailableException(reason);
    }
  }
  private async alert(lessonIds: string[]) {
    const { count: n, reason } = await this.meetings.sync.claimAlerts(lessonIds);
    if (n) await this.notify.notify(await this.notify.adminUserIds('zoom.manage'), { type: 'ZOOM', title: 'حصص بلا اجتماع مباشر', body: `تعذر إنشاء اجتماع لعدد من الحصص: ${n}. ${reason}`, link: '/admin/zoom?tab=meetings&state=FAILED' });
  }
  private timer?: NodeJS.Timeout;
  /** المهمة الدورية كل خمس دقائق. وما موعده أقرب يُعاد في وقته */
  private retrySoon(wait: number) {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID || this.timer || wait > 5 * MIN) return;
    this.timer = setTimeout(() => { this.timer = undefined; void this.maintain().catch((e: Error) => this.logger.error(e.message)); }, wait + 500);
    this.timer.unref();
  }

  /** بعد إضافة حصص: لا يرمي خطأ، فالحصة محفوظة والاجتماع يُعاد إنشاؤه تلقائياً. يعيد سبب الفشل إن وُجد */
  async prepareLessons(ids: string[], o: Quiet = {}): Promise<string | null> {
    let error: string | null = null, central = this.enabled;
    if (!(await this.meetings.options()).autoCreate) return null;
    // لا اجتماع قبل اعتماد الحصة
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: ids }, online: true, status: 'SCHEDULED', confirmedAt: { not: null }, endsAt: { gt: new Date() }, zoom: null, meeting: null }, include: lessonInclude, orderBy: { startsAt: 'asc' } })) {
      const mode = this.meetings.mode(l);
      if (mode === 'LINK' || mode === 'OFF' || (!mode && !central)) continue;
      if (mode && !this.meetings.ready(l, mode)) {
        // المنصة لم تُربط بعد: لا خطأ ولا تنبيه، ويُنشأ الاجتماع عند الربط
        if (!l.meetingProvider) continue;
        error ??= `لم يُربط حساب ${PROVIDER_NAMES[mode]} بعد. يُنشأ الاجتماع تلقائياً بعد الربط`;
        await this.meetings.sync.waiting(l.id, mode, 'CREATE', `لم يُربط حساب ${PROVIDER_NAMES[mode]} بعد. يُنشأ الاجتماع تلقائياً بعد الربط`);
        await this.prisma.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = NULL WHERE "id" = ${l.id}`;
        continue;
      }
      try {
        if (mode) await this.own(l, mode, o);
        else await this.ensure(l, o);
      } catch (e) {
        error = (e as Error).message;
        // زوم المركزي لا يجيب: لا فائدة من المحاولة مع بقية حصصه، وتبقى حصص الحسابات الأخرى
        if (!mode && e instanceof ServiceUnavailableException) central = false;
      }
    }
    return error;
  }
  private async ready(l: Lesson, recovered: boolean) {
    if (!(await this.meetings.options()).autoNotify || !(recovered || (await scheduleSettings(this.prisma)).events.includes('ZOOM_READY'))) return;
    const n = { type: 'LESSON', title: 'الحصة المباشرة جاهزة', body: `${l.sectionSubject.subject.name} (${groupName(l.section)})` };
    await this.notify.notify(await this.notify.lessonGuardianUserIds(l), { ...n, link: `/parent/timetable/${l.id}` });
    if (recovered) await this.notify.notify([l.teacher.userId], { ...n, link: `/teacher/timetable/${l.id}` });
  }

  /** مهمة دورية: اجتماعات الحصص القريبة، والحذف المعلّق، وفحص الرخص */
  async maintain(now = new Date()) {
    if (this.enabled) await this.cleanup();
    await this.meetings.cleanup(now);
    await this.meetings.load();
    const s = await scheduleSettings(this.prisma), due = { OR: [{ meetingSync: null }, { meetingSync: { nextAttemptAt: null } }, { meetingSync: { nextAttemptAt: { lte: now } } }] };
    const near = await this.prisma.scheduledLesson.findMany({
      where: { status: 'SCHEDULED', online: true, confirmedAt: { not: null }, zoom: null, meeting: null, startsAt: { gt: now }, AND: [due, { OR: [{ startsAt: { lte: new Date(+now + s.zoomAheadHours * HOUR) } }, { meetingSync: { state: { in: ['FAILED', 'PROCESSING'] } } }, { meetingSync: { state: 'PENDING', operation: 'CREATE' } }] }] },
      select: { id: true, meetingProvider: true, teacher: true }, orderBy: { startsAt: 'asc' }, take: 500,
    });
    // ما لا منصة له الآن لا يحجز مكان غيره
    const rows = near.filter((l) => { const m = this.meetings.mode(l); return m === null ? this.enabled : (m === 'GOOGLE' || m === 'ZOOM') && this.meetings.ready(l, m); }).slice(0, 40);
    await this.prepareLessons(rows.map((r) => r.id), { quiet: true, notifyReady: true });
    // مواعيد تغيّرت ولم تصل إلى المزوّد
    const late = await this.prisma.meetingSync.findMany({ where: { operation: 'UPDATE', state: { in: ['FAILED', 'PROCESSING'] }, OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }], lesson: { status: 'SCHEDULED', startsAt: { gt: now } } }, select: { lessonId: true }, take: 40 });
    if (late.length) await this.reschedule(late.map((x) => x.lessonId), true);
    await this.alert([...rows.map((r) => r.id), ...late.map((x) => x.lessonId)]);
    if (this.enabled) for (const h of await this.prisma.zoomHost.findMany({ where: { isActive: true, OR: [{ checkedAt: null }, { checkedAt: { lt: new Date(+now - 24 * HOUR) } }] } })) await this.checkHost(h.id).catch(() => undefined);
    return rows.length;
  }
  private async cleanup() {
    for (const { zoomId, lessonId } of await this.prisma.zoomCleanup.findMany({ orderBy: { createdAt: 'asc' }, take: 20 })) {
      try {
        await this.call('DELETE', `/meetings/${zoomId}`);
      } catch (e) {
        if (!this.isGone(e)) return this.logger.error(`لم يُحذف الاجتماع من زوم: ${(e as Error).message}`);
      }
      await this.prisma.zoomCleanup.deleteMany({ where: { zoomId } });
      await this.meetings.sync.cleaned(lessonId);
    }
  }

  /** عند إلغاء حصة أو إسقاطها من الجدول: يُحذف اجتماعها. فشل زوم لا يوقف التعديل، والحذف يُعاد لاحقاً */
  async release(lessonIds: string[]) {
    await this.meetings.release(lessonIds);
    for (const m of await this.prisma.zoomMeeting.findMany({ where: { lessonId: { in: lessonIds } } })) await this.drop(m);
  }
  /** الحصة أُلغيت. إن أوقفت الإدارة الإلغاء التلقائي يبقى الاجتماع عند المزوّد، ويُخفى رابطه */
  async cancelled(lessonIds: string[]) {
    if ((await this.meetings.options()).autoCancel) return this.release(lessonIds);
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, OR: [{ meeting: { isNot: null } }, { zoom: { isNot: null } }] }, include: { meeting: true } }))
      await this.meetings.sync.waiting(l.id, (l.meeting?.provider as 'GOOGLE') ?? 'CENTRAL', 'CANCEL', 'الإلغاء التلقائي متوقف. اضغط «إعادة المحاولة» لحذف الاجتماع');
  }
  /** عادت حصة ملغاة: اجتماعها القديم إن بقي صالحاً، وإلا جديد */
  async restored(lessonId: string, quiet = false) {
    await this.reschedule([lessonId], true);
    const l = await this.lesson(lessonId);
    // حصص الجدول والسلاسل يُنشأ اجتماعها حين يقترب موعدها
    return (l.timetableEntryId || l.seriesId) && +l.startsAt > (await this.soon()) ? null : this.prepareLessons([lessonId], { quiet });
  }
  private async soon() { return Date.now() + (await scheduleSettings(this.prisma)).zoomAheadHours * HOUR; }
  /** تغيّرت المنصة أو المعلم: يُترك ما لم يعد مناسباً، ويُنشأ البديل */
  async moved(lessonIds: string[], actor?: AuthUser) {
    await this.meetings.options();
    const rows = await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds } }, include: lessonInclude });
    // محاولة ناقصة على المنصة السابقة لا تُستأنف على غيرها
    await this.meetings.release(rows.filter((l) => !l.meeting && !l.zoom).map((l) => l.id));
    await this.reschedule(rows.filter((l) => l.meeting || l.zoom).map((l) => l.id), true);
    const soon = await this.soon();
    const error = await this.prepareLessons(rows.filter((l) => l.meeting || l.zoom || (actor && rows.length === 1) || +l.startsAt <= soon).map((l) => l.id));
    // إشعار واحد مهما كان عدد الحصص
    if (actor) for (const l of rows) {
      const m = await this.prisma.scheduledLesson.findUnique({ where: { id: l.id }, select: { meeting: { select: { joinUrl: true } }, zoom: { select: { joinUrl: true } } } }), was = (l.meeting ?? l.zoom)?.joinUrl, now = (m?.meeting ?? m?.zoom)?.joinUrl;
      if (was && was !== now) { await this.changed(actor, l); break; }
    }
    return error;
  }
  private async drop(m: { id: string; zoomId: string; lessonId: string }) {
    await this.prisma.$transaction([this.prisma.zoomCleanup.createMany({ data: { zoomId: m.zoomId, lessonId: m.lessonId }, skipDuplicates: true }), this.prisma.zoomMeeting.deleteMany({ where: { id: m.id } })]);
    const late = 'لم يُحذف الاجتماع من Zoom بعد. تُعاد المحاولة تلقائياً';
    await this.meetings.sync.ended(m.lessonId, 'CENTRAL', true, late);
    if (!this.enabled) return;
    try {
      await this.call('DELETE', `/meetings/${m.zoomId}`);
    } catch (e) {
      if (!this.isGone(e)) {
        await this.meetings.sync.log({ lessonId: m.lessonId, provider: 'CENTRAL', action: 'CANCEL', ok: false, message: late });
        return this.logger.error(`لم يُحذف الاجتماع من زوم: ${(e as Error).message}`);
      }
    }
    await this.prisma.zoomCleanup.deleteMany({ where: { zoomId: m.zoomId } });
    await this.meetings.sync.cleaned(m.lessonId);
    await this.meetings.sync.log({ lessonId: m.lessonId, provider: 'CENTRAL', action: 'CANCEL', ok: true });
  }

  /** بعد تغيير موعد أو تفاصيل: يبقى الاجتماع نفسه إن كان مضيفه متاحاً في الوقت الجديد، وإلا يُنشأ غيره */
  async reschedule(lessonIds: string[], check = false) {
    if (!(await this.meetings.options()).autoReschedule && !check) return this.held(lessonIds);
    const again = await this.meetings.reschedule(lessonIds, check);
    if (again.length) await this.prepareLessons(again);
    const rows = await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, zoom: { isNot: null } }, include: lessonInclude });
    for (const l of rows) {
      const m = l.zoom!;
      let kept = false;
      if (this.enabled && this.meetings.mode(l) === null && l.status === 'SCHEDULED' && l.online) {
        await this.meetings.sync.begin(l.id, 'CENTRAL', 'UPDATE');
        kept = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
        if (!(await this.freeHost(tx, l, { hostId: m.hostId, exceptMeeting: m.id }))) return false;
        await this.call('PATCH', `/meetings/${m.zoomId}`, { topic: this.topic(l), ...zoomTimes(l) });
        await tx.zoomMeeting.updateMany({ where: { id: m.id }, data: { startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
        return true;
        }, { timeout: 30_000, maxWait: 30_000 }).then(async (ok) => { if (ok) await this.meetings.sync.done(l.id, 'CENTRAL', 'UPDATE'); return ok; }).catch(async (e) => {
          this.logger.error((e as Error).message);
          if (!(e instanceof ProviderError && e.transient)) return false;
          // الرابط ما زال يعمل. يبقى، ويُعاد تحديث موعده وحده
          await this.prisma.zoomMeeting.updateMany({ where: { id: m.id }, data: { startsAt: l.startsAt, endsAt: l.endsAt } });
          await this.meetings.sync.failed(l.id, 'CENTRAL', 'UPDATE', 'لم يُحدَّث الموعد في Zoom بعد. الرابط يعمل، وتُعاد المحاولة تلقائياً', { transient: true, retryAfter: e.retryAfter });
          return true;
        });
      }
      if (kept) continue;
      await this.drop(m);
      await this.prepareLessons([l.id]);
    }
  }
  /** أوقفت الإدارة التحديث التلقائي */
  private async held(lessonIds: string[]) {
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, OR: [{ meeting: { isNot: null } }, { zoom: { isNot: null } }] }, include: { meeting: true } }))
      await this.meetings.sync.waiting(l.id, (l.meeting?.provider as 'GOOGLE') ?? 'CENTRAL', 'UPDATE', 'التحديث التلقائي متوقف. اضغط «إعادة المحاولة» ليأخذ الاجتماع الموعد الجديد');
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
    await this.meetings.options();
    const shown = this.meetings.mode(l), sync = await this.prisma.meetingSync.findUnique({ where: { lessonId }, select: { provider: true, state: true, operation: true, attempts: true, nextAttemptAt: true, lastError: true, lastSyncAt: true } });
    const own = l.meeting, account = own && (await this.prisma.meetingAccount.findUnique({ where: { id: own.accountId } }));
    if (own)
      return {
        enabled: true, online: l.online, error: l.zoomError, provider: own.provider, sync,
        meeting: {
          zoomId: own.externalId.replace('spaces/', ''), uuid: own.uuid, password: own.password, joinUrl: own.joinUrl, status: own.status, startsAt: own.startsAt, endsAt: own.endsAt, syncedAt: own.syncedAt,
          host: user.role === 'ADMIN' && account ? { id: account.id, email: account.email, name: account.name } : null,
          participants: ((own.attendance ?? []) as unknown as { name: string; joinedAt: string; leftAt: string | null }[]).map((p) => ({ name: p.name, joinedAt: p.joinedAt, leftAt: p.leftAt })),
        },
      };
    return {
      enabled: !!m || this.live(l), online: l.online, error: l.zoomError, provider: m ? 'CENTRAL' : shown === 'OFF' ? 'LINK' : (shown ?? 'CENTRAL'), sync,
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
    if (!l.confirmedAt) throw new BadRequestException('لم تُعتمد هذه الحصة بعد');
    await this.meetings.options();
    const mode = l.meeting ? (l.meeting.provider as 'GOOGLE') : l.zoom ? null : this.meetings.mode(l);
    if (mode === 'LINK') return { message: 'لهذا المعلم رابط اجتماع ثابت' };
    if (mode === 'OFF') throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    if (mode && !this.meetings.ready(l, mode)) throw new BadRequestException(`لم يُربط حساب ${PROVIDER_NAMES[mode]} بعد. اربطه من تكاملات الاجتماعات`);
    if (mode) {
      if (hostId) throw new BadRequestException('حصص هذا المعلم على حسابه المرتبط. غيّر طريقة اجتماعاته من حسابات الاجتماعات');
      if (l.meeting) return { message: 'الاجتماع موجود' };
      await this.own(l, mode, { quiet: true });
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
    if (old) await this.changed(user, l);
    return { message: old ? 'نُقل الاجتماع إلى المضيف الجديد' : 'أُنشئ الاجتماع' };
  }

  /** رابط جديد لحصة قائمة. لا يُرسل الرابط نفسه في الإشعار */
  async changed(actor: AuthUser | null, l: Lesson) {
    if (!(await this.meetings.options()).autoNotify || !(await scheduleSettings(this.prisma)).events.includes('ZOOM_CHANGED')) return;
    const n = { type: 'LESSON', title: 'تغيّر رابط الحصة المباشرة', body: `${l.sectionSubject.subject.name} (${groupName(l.section)}). ادخل من زر «دخول الحصة» في المنصة` };
    await this.notify.notify(await this.notify.lessonGuardianUserIds(l), { ...n, link: '/parent/timetable' });
    if (actor?.id !== l.teacher.userId) await this.notify.notify([l.teacher.userId], { ...n, link: '/teacher/timetable' });
  }

  /** رابط الدخول للنسخ: لأهل الحصة ومعلمها والإدارة، بعد اعتمادها وقبل انتهائها. لا رابط إلا بعد إنشاء الاجتماع فعلاً */
  async link(user: AuthUser, lessonId: string) {
    const l = await this.lesson(lessonId);
    await this.scope.assertLessonAccess(user, l);
    await this.meetings.options();
    const m = l.meeting ?? l.zoom, mode = this.meetings.mode(l), open = l.status === 'SCHEDULED' && l.online && !!l.confirmedAt && l.endsAt > new Date();
    const fixed = !m && l.teacher.meetingLink && (mode === 'LINK' || mode === 'OFF' || (mode === null && !this.enabled)) ? l.teacher.meetingLink : null;
    return {
      provider: l.meeting?.provider ?? (l.zoom || mode === null ? 'ZOOM' : mode === 'OFF' ? 'LINK' : mode),
      ready: open && !!(m || fixed), url: open ? (m?.joinUrl ?? fixed) : null, password: open ? (m?.password ?? null) : null,
    };
  }

  /** زر «أعد المحاولة» للإدارة: يكمل العملية التي توقفت */
  async retry(user: AuthUser, lessonId: string) {
    const l = await this.lesson(lessonId), s = await this.prisma.meetingSync.findUnique({ where: { lessonId } });
    await this.audit.log({ userId: user.id, action: 'MEETING_SYNC_RETRIED', entity: 'ScheduledLesson', entityId: lessonId, details: { operation: s?.operation } });
    if (l.status === 'CANCELLED' || !l.online) {
      await this.release([lessonId]);
      await this.prisma.meetingCleanup.updateMany({ where: { lessonId }, data: { nextAttemptAt: null } });
      await this.meetings.cleanup();
      if (this.enabled) await this.cleanup();
      const left = (await this.prisma.meetingCleanup.count({ where: { lessonId } })) + (await this.prisma.zoomCleanup.count({ where: { lessonId } }));
      if (left) throw new ServiceUnavailableException('لم يُحذف الاجتماع بعد. تُعاد المحاولة تلقائياً');
      return { message: 'حُذف الاجتماع' };
    }
    return l.meeting || l.zoom ? this.sync(user, lessonId) : this.setMeeting(user, lessonId);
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
      const p = l.meeting.provider as 'GOOGLE', again = await this.meetings.reschedule([lessonId], true);
      if (!again.length) return { message: (await this.prisma.meetingSync.count({ where: { lessonId, state: 'FAILED' } })) ? 'لم يستجب المزوّد. الرابط الحالي باقٍ وتُعاد المحاولة تلقائياً' : 'الاجتماع مطابق لموعد الحصة' };
      if (l.endsAt <= new Date()) return { message: 'الاجتماع محذوف عند المزوّد' };
      const mode = this.meetings.mode(l);
      if (mode === null) await this.ensure(await this.lesson(lessonId), { quiet: true });
      else if (mode === 'GOOGLE' || mode === 'ZOOM') await this.own(await this.lesson(lessonId), mode, { quiet: true });
      await this.changed(user, l);
      return { message: mode === p ? 'لم يعد الاجتماع صالحاً، فأُنشئ غيره' : 'انتقلت الحصة إلى المنصة الجديدة' };
    }
    if (!m) throw new NotFoundException('لا اجتماع لهذه الحصة');
    if (!this.enabled) throw new ServiceUnavailableException('الحصص المباشرة غير مفعّلة بعد');
    try {
      const z = await this.call<ZoomApiMeeting>('GET', `/meetings/${m.zoomId}`);
      const off = !!z.start_time && +new Date(z.start_time) !== +l.startsAt && l.startsAt > new Date();
      if (off) await this.call('PATCH', `/meetings/${m.zoomId}`, zoomTimes(l));
      await this.prisma.zoomMeeting.updateMany({ where: { id: m.id }, data: { uuid: z.uuid ?? m.uuid, joinUrl: z.join_url ?? m.joinUrl, status: z.status === 'started' ? 'STARTED' : m.status === 'STARTED' ? 'ENDED' : m.status, startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
      await this.meetings.sync.begin(l.id, 'CENTRAL', 'UPDATE');
      await this.meetings.sync.done(l.id, 'CENTRAL', 'UPDATE');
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
    // تطبيق الحساب المركزي وتطبيق ربط المعلمين لكل منهما سره
    const secrets = [process.env.ZOOM_WEBHOOK_SECRET, process.env.ZOOM_OAUTH_WEBHOOK_SECRET].filter((x): x is string => !!x);
    if (!secrets.length || !raw || !signature || !timestamp || !(Math.abs(Date.now() / 1000 - Number(timestamp)) <= 300)) throw new UnauthorizedException();
    const got = Buffer.from(signature), secret = secrets.find((x) => {
      const want = Buffer.from(`v0=${createHmac('sha256', x).update(`v0:${timestamp}:${raw.toString('utf8')}`).digest('hex')}`);
      return want.length === got.length && timingSafeEqual(want, got);
    });
    if (!secret) throw new UnauthorizedException();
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
    if (b.event === 'app_deauthorized') return this.meetings.deauthorized(tx, b.payload.user_id);
    const o = b.payload.object, m = o?.id !== undefined && (await tx.zoomMeeting.findUnique({ where: { zoomId: String(o.id) } })), at = b.event_ts ? new Date(b.event_ts) : new Date();
    if (!m) return o?.id === undefined ? undefined : this.meetings.event(tx, b.event, String(o.id), at, o.uuid);
    if (b.event === 'meeting.deleted') {
      await tx.zoomMeeting.deleteMany({ where: { id: m.id } });
      return void (await tx.meetingSync.updateMany({ where: { lessonId: m.lessonId }, data: { state: 'PENDING', operation: 'CREATE', idempotencyKey: null, nextAttemptAt: null } }));
    }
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
