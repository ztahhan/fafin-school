import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { LessonMeeting, MeetingAccount, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { configured, Identity, isProvider, Presence, Provider, provider, PROVIDER_NAMES, ProviderError, PROVIDERS, redirectUri, Ref, Tokens } from './providers';
import { backoff, MEETING_DEFAULTS, MeetingOptions, MeetingOutage, MeetingSyncService, SYNC_STATES } from './sync.service';
import { open, readState, seal, signState } from './vault';

const MIN = 60_000, HOUR = 60 * MIN;
const CLEANUP_ALERT = 6;
type Tx = Prisma.TransactionClient;
export const meetingInclude = { teacher: true, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } }, meeting: true } satisfies Prisma.ScheduledLessonInclude;
export type MeetingLesson = Prisma.ScheduledLessonGetPayload<{ include: typeof meetingInclude }>;
/** اختيار المعلم: حساب مرتبط، أو رابط ثابت، أو الافتراضي للمنصة */
type Choice = { userId: string; meetingProvider: string | null; meetingAccountId: string | null; meetingLink: string | null };
/** الحصة تختار منصتها، وإلا فمنصة معلمها */
export type Picked = { meetingProvider: string | null; teacher: Choice };
/** GOOGLE أو ZOOM: حساب مرتبط. LINK: رابط ثابت. null: زوم المركزي. OFF: لا منصة مفعّلة */
export type Mode = Provider | 'LINK' | 'OFF' | null;
const central = () => !!(process.env.ZOOM_ACCOUNT_ID && process.env.ZOOM_CLIENT_ID && process.env.ZOOM_CLIENT_SECRET);
const ref = (m: { externalId: string; eventId: string | null; calendarId: string | null; joinUrl?: string }): Ref => ({ externalId: m.externalId, eventId: m.eventId, calendarId: m.calendarId, joinUrl: m.joinUrl ?? '' });
/** حُذف عند المزوّد من قبل. 400: اجتماع لم يعد لهذا الحساب */
const gone = (e: unknown) => e instanceof ProviderError && [400, 404, 410].includes(e.status);
const safe = (a: MeetingAccount) => ({ id: a.id, provider: a.provider, email: a.email, name: a.name, status: a.status, lastError: a.lastError, planType: a.planType, maxMinutes: a.maxMinutes, breakMinutes: a.breakMinutes, isActive: a.isActive, checkedAt: a.checkedAt, lastSyncAt: a.lastSyncAt, createdAt: a.createdAt,
  // حال المفتاح لا المفتاح نفسه. AUTO: انتهى مفتاح الدخول القصير ويُجدَّد وحده عند أول استعمال
  token: a.status !== 'CONNECTED' || !a.refreshToken ? 'RECONNECT' : a.expiresAt && a.expiresAt > new Date() ? 'VALID' : 'AUTO' });

/** روابط ثابتة من Google Meet أو Zoom فقط: لا يُرسل طفل إلى عنوان مجهول */
export function safeLink(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new BadRequestException('الرابط غير صحيح'); }
  const ok = u.protocol === 'https:' && !u.username && !u.port && (u.hostname === 'meet.google.com' ? /^\/[a-z]{3,4}-[a-z]{4}-[a-z]{3,4}$/.test(u.pathname) : /^([a-z0-9-]+\.)?zoom\.us$/.test(u.hostname) && /^\/(j|my)\/[\w.-]+$/.test(u.pathname));
  if (!ok) throw new BadRequestException('اكتب رابط اجتماع من Google Meet أو Zoom');
  return u.toString();
}

/**
 * حسابات الاجتماعات المرتبطة عبر OAuth: لكل معلم مزوّده، وعدة حسابات تعمل معاً.
 * المفاتيح مشفّرة في قاعدة البيانات ولا تخرج إلى المتصفح ولا إلى السجلات.
 */
@Injectable()
export class MeetingsService implements OnModuleInit {
  private logger = new Logger('Meetings');
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, readonly sync: MeetingSyncService) {}

  // ------------------------------------------------------------ الإعدادات والمنصات المتاحة
  /** نسخة في الذاكرة لأن عرض الجدول يسأل عنها لكل حصة. تُحدَّث مع كل تغيير، وكل دقيقة احتياطاً */
  private now: { s: MeetingOptions; has: Record<Provider, boolean>; at: number } = { s: MEETING_DEFAULTS, has: { GOOGLE: false, ZOOM: false }, at: 0 };
  async onModuleInit() { await this.load().catch((e: Error) => this.logger.warn(e.message)); }
  async load(): Promise<MeetingOptions> {
    const [s, rows] = await Promise.all([this.sync.options(), this.prisma.meetingAccount.groupBy({ by: ['provider'], where: { isActive: true, status: 'CONNECTED' } })]);
    this.now = { s, has: { GOOGLE: rows.some((r) => r.provider === 'GOOGLE'), ZOOM: rows.some((r) => r.provider === 'ZOOM') }, at: Date.now() };
    return s;
  }
  async options() { return Date.now() - this.now.at > MIN ? this.load() : this.now.s; }
  private enabled = (p: Provider) => (p === 'ZOOM' ? this.now.s.zoomEnabled : this.now.s.googleEnabled);

  /** منصة أوقفتها الإدارة، أو افتراضية لم تُربط بعد، تحل محلها الأخرى، فلا تبقى حصة بلا رابط. الاختيار الصريح لا يُبدَّل ما دام مفعّلاً */
  mode(l: Picked): Mode {
    const t = l.teacher, own = isProvider(t.meetingProvider) ? t.meetingProvider : null;
    if (!l.meetingProvider && t.meetingProvider === 'LINK' && t.meetingLink) return 'LINK';
    const picked = isProvider(l.meetingProvider) ? l.meetingProvider : own, list = [picked ?? (this.now.s.defaultProvider as Provider), ...PROVIDERS].filter(this.enabled);
    const want = picked && list[0] === picked ? picked : (list.find((p) => this.now.has[p] || (p === 'ZOOM' && central())) ?? list[0]);
    if (!want) return 'OFF';
    return want === 'ZOOM' && own !== 'ZOOM' && central() ? null : want;
  }
  /** يمكن إنشاء اجتماعها، أو لمعلمها رابط ثابت */
  live(l: Picked) {
    const m = this.mode(l);
    return m === 'LINK' || !!l.teacher.meetingLink || (m === null ? central() : m !== 'OFF' && this.ready(l, m));
  }
  /** للمنصة حساب مربوط. وحساب المعلم المنتهي يُعد مربوطاً حتى يظهر عطله ولا يضيع */
  ready(l: Picked, m: Provider) { return this.now.has[m] || (l.teacher.meetingProvider === m && !!l.teacher.meetingAccountId); }

  settings() { return this.options(); }
  async saveSettings(user: AuthUser, d: MeetingOptions) {
    if (!d.zoomEnabled && !d.googleEnabled) throw new BadRequestException('أبقِ منصة واحدة مفعّلة على الأقل');
    if (!(d.defaultProvider === 'ZOOM' ? d.zoomEnabled : d.googleEnabled)) throw new BadRequestException('المنصة الافتراضية يجب أن تكون مفعّلة');
    if (!d.waitingRoom && !d.passcode) throw new BadRequestException('أبقِ غرفة الانتظار أو رمز الدخول لحماية الأطفال');
    const before = await this.sync.options();
    await this.prisma.meetingSettings.upsert({ where: { id: 1 }, create: { id: 1, ...d }, update: d });
    await this.load();
    await this.audit.log({ userId: user.id, action: 'MEETING_SETTINGS_UPDATED', entity: 'MeetingSettings', entityId: '1', details: { before, after: d } });
    return { message: 'حُفظت إعدادات الاجتماعات' };
  }

  /** ما يختار منه من يضيف حصة: المنصات المفعّلة، وحال كل منها لهذا المعلم */
  async choices(user: AuthUser, teacherId?: string) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.options();
    const id = user.role === 'TEACHER' ? user.teacherId! : teacherId, t = id ? await this.prisma.teacher.findUnique({ where: { id } }) : null;
    const teacher = t ?? { userId: '', meetingProvider: null, meetingAccountId: null, meetingLink: null }, usual = this.mode({ meetingProvider: null, teacher });
    const providers = await Promise.all(PROVIDERS.filter(this.enabled).map(async (p) => {
      const m = this.mode({ meetingProvider: p, teacher }), rows = m === null ? [] : await this.accounts(this.prisma, teacher, p);
      return { id: p, name: PROVIDER_NAMES[p], ready: m === null || rows.length > 0, maxMinutes: rows.length && rows.every((a) => a.maxMinutes) ? Math.max(...rows.map((a) => a.maxMinutes!)) : null };
    }));
    return { default: usual === null ? 'ZOOM' : usual === 'OFF' ? null : usual, providers };
  }
  /** قبل حفظ اختيار الحصة */
  async assertChoice(p?: string | null) {
    if (!p) return;
    await this.options();
    if (!isProvider(p) || !this.enabled(p)) throw new BadRequestException('أوقفت الإدارة هذه المنصة. اختر غيرها');
  }

  // ------------------------------------------------------------ الربط
  connect(user: AuthUser, p: Provider) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    if (!configured(p)) throw new ServiceUnavailableException(`لم تُضبط بيانات ربط ${PROVIDER_NAMES[p]} على الخادم بعد`);
    return { url: provider(p).authorizeUrl(signState({ p, u: user.id, exp: Date.now() + 10 * MIN })) };
  }

  /** يعود المستخدم من المزوّد إلى صفحة المنصة، وهي ترسل الرمز بجلسته: لا يُربط حساب أحد باسم غيره */
  async callback(user: AuthUser, code: string, state: string) {
    const s = readState<{ p: Provider; u: string; exp: number }>(state);
    if (!s || s.u !== user.id || s.exp < Date.now() || user.role === 'PARENT') throw new BadRequestException('انتهت محاولة الربط. ابدأها من جديد');
    let tokens: Tokens, who: Identity;
    try {
      tokens = await provider(s.p).exchange(code);
      who = await provider(s.p).identity(tokens);
    } catch (e) {
      this.logger.warn((e as Error).message);
      throw new BadRequestException(e instanceof ProviderError && e.message === 'scope' ? 'لم تُمنح صلاحية إنشاء الاجتماعات. أعد الربط ووافق عليها' : `رفض ${PROVIDER_NAMES[s.p]} الربط. ابدأه من جديد`);
    }
    if (!tokens.refreshToken) throw new BadRequestException(`لم يعد ${PROVIDER_NAMES[s.p]} مفتاح التجديد. ألغِ وصول المنصة من حسابك ثم أعد الربط`);
    const key = { provider_externalId: { provider: s.p, externalId: who.externalId } }, old = await this.prisma.meetingAccount.findUnique({ where: key, include: { teachers: { select: { id: true } } } });
    // حساب معلم آخر لا يستولي عليه غيره
    if (old && user.role === 'TEACHER' && old.connectedBy !== user.id && old.isActive && old.status === 'CONNECTED') throw new ConflictException('هذا الحساب مرتبط من قبل باسم مستخدم آخر');
    const fresh = { email: who.email, name: who.name, planType: who.planType, accessToken: seal(tokens.accessToken), refreshToken: seal(tokens.refreshToken), expiresAt: tokens.expiresAt, scope: tokens.scope, status: 'CONNECTED', lastError: null, isActive: true, connectedBy: user.id, checkedAt: new Date() };
    const a = await this.prisma.meetingAccount.upsert({ where: key, update: fresh, create: { ...fresh, provider: s.p, externalId: who.externalId, maxMinutes: who.maxMinutes } });
    if (user.role === 'TEACHER') await this.prisma.teacher.update({ where: { id: user.teacherId! }, data: { meetingProvider: s.p, meetingAccountId: a.id } });
    await this.audit.log({ userId: user.id, action: 'MEETING_ACCOUNT_CONNECTED', entity: 'MeetingAccount', entityId: a.id, details: { provider: s.p } });
    await this.sync.log({ accountId: a.id, provider: s.p, action: 'CONNECT', ok: true });
    // ما فشل قبل الربط يُعاد الآن، لا بعد انتهاء مهلته
    await this.prisma.meetingSync.updateMany({ where: { provider: s.p, state: 'FAILED' }, data: { nextAttemptAt: null } });
    await this.load();
    return { message: `تم ربط حساب ${PROVIDER_NAMES[s.p]}`, account: safe(a) };
  }

  /** مفتاح صالح. التجديد داخل قفل الحساب: زوم يبطل المفتاح السابق عند كل تجديد */
  private async token(id: string, force = false): Promise<string> {
    const a = await this.prisma.meetingAccount.findUniqueOrThrow({ where: { id } }), now = () => new Date(Date.now() + MIN);
    const have = !force && a.expiresAt && a.expiresAt > now() ? open(a.accessToken) : null;
    if (have) return have;
    if (a.status !== 'CONNECTED') throw new ProviderError(401, 'expired', { revoked: true });
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "MeetingAccount" WHERE "id" = ${id} FOR UPDATE`;
        const b = await tx.meetingAccount.findUniqueOrThrow({ where: { id } });
        // جدّده طلب آخر أثناء انتظار القفل
        const ready = b.accessToken !== a.accessToken && b.expiresAt && b.expiresAt > now() ? open(b.accessToken) : null;
        if (ready) return ready;
        const r = open(b.refreshToken);
        if (!r) throw new ProviderError(401, 'expired', { revoked: true });
        const t = await provider(b.provider).refresh(r);
        await tx.meetingAccount.update({ where: { id }, data: { accessToken: seal(t.accessToken), ...(t.refreshToken ? { refreshToken: seal(t.refreshToken) } : {}), expiresAt: t.expiresAt, lastError: null, checkedAt: new Date() } });
        return t.accessToken;
      }, { timeout: 25_000, maxWait: 25_000 });
    } catch (e) {
      if (e instanceof ProviderError && e.revoked) await this.expired(id);
      throw e;
    }
  }
  private async expired(id: string) {
    const first = await this.prisma.meetingAccount.updateMany({ where: { id, status: 'CONNECTED' }, data: { status: 'EXPIRED', lastError: 'انتهى ربط الحساب. أعد ربطه' } });
    if (!first.count) return;
    await this.load();
    const a = await this.prisma.meetingAccount.findUniqueOrThrow({ where: { id }, include: { teachers: { select: { userId: true } } } });
    await this.notify.notify(await this.notify.adminUserIds('zoom.manage'), { type: 'ZOOM', title: 'انتهى ربط حساب اجتماعات', body: `${PROVIDER_NAMES[a.provider as Provider]}: ${a.email}. أعد ربطه حتى تُنشأ روابط الحصص`, link: '/admin/zoom' });
    await this.sync.log({ accountId: id, provider: a.provider as Provider, action: 'CHECK', ok: false, message: 'انتهى ربط الحساب. أعد ربطه' });
    await this.notify.notify(a.teachers.map((t) => t.userId), { type: 'ZOOM', title: 'انتهى ربط حساب اجتماعاتك', body: 'أعد ربطه من صفحة حسابي حتى تُنشأ روابط حصصك', link: '/account' });
  }
  private async withToken<T>(id: string, fn: (token: string) => Promise<T>): Promise<T> {
    try {
      return await fn(await this.token(id));
    } catch (e) {
      if (!(e instanceof ProviderError) || e.status !== 401 || e.revoked) throw e;
      return fn(await this.token(id, true));
    }
  }
  private fail(p: string, e: unknown): never {
    if (e instanceof HttpException) throw e;
    this.logger.error((e as Error).message);
    const name = PROVIDER_NAMES[p as Provider];
    if (e instanceof ProviderError && (e.revoked || e.status === 401)) throw new ServiceUnavailableException(`انتهى ربط حساب ${name}. يلزم إعادة ربطه`);
    if (e instanceof ProviderError && e.status === 429) throw new MeetingOutage(`بلغ حساب ${name} حد الاجتماعات. حاول لاحقاً`, e.retryAfter);
    if (e instanceof ProviderError && e.message.startsWith('conference-')) throw new MeetingOutage('لم يجهّز Google رابط الاجتماع بعد. تُعاد المحاولة تلقائياً');
    if (e instanceof ProviderError && !e.transient && e.status === 400) throw new ServiceUnavailableException(`رفض ${name} بيانات الاجتماع. راجع إعدادات الحساب`);
    if (e instanceof ProviderError && e.status === 403) throw new ServiceUnavailableException(`لا يسمح ${name} لهذا الحساب بإنشاء الاجتماعات`);
    throw new MeetingOutage(`تعذر الاتصال بـ ${name}. حاول بعد قليل`, e instanceof ProviderError ? e.retryAfter : undefined);
  }

  // ------------------------------------------------------------ الحسابات
  async overview() {
    const now = new Date();
    await this.load();
    const [accounts, teachers, upcoming] = await Promise.all([
      this.prisma.meetingAccount.findMany({ orderBy: { createdAt: 'asc' }, include: { teachers: { select: { id: true, user: { select: { fullName: true } } } } } }),
      this.prisma.teacher.findMany({ where: { user: { isActive: true } }, orderBy: { user: { fullName: 'asc' } }, select: { id: true, meetingProvider: true, meetingAccountId: true, meetingLink: true, user: { select: { fullName: true } } } }),
      this.prisma.lessonMeeting.groupBy({ by: ['accountId'], where: { endsAt: { gt: now } }, _count: true }),
    ]);
    return {
      providers: PROVIDERS.map((p) => ({ id: p, name: PROVIDER_NAMES[p], ready: configured(p), enabled: this.enabled(p) })), redirectUri: redirectUri(),
      accounts: accounts.map((a) => ({ ...safe(a), upcoming: upcoming.find((u) => u.accountId === a.id)?._count ?? 0, teachers: a.teachers.map((t) => ({ id: t.id, name: t.user.fullName })) })),
      teachers: teachers.map(({ user, ...t }) => ({ ...t, name: user.fullName })),
    };
  }
  async mine(user: AuthUser) {
    const t = await this.prisma.teacher.findUnique({ where: { id: user.teacherId ?? '' }, include: { meetingAccount: true } });
    if (!t) throw new ForbiddenException(NO_ACCESS);
    return { provider: t.meetingProvider ?? 'CENTRAL', link: t.meetingLink, account: t.meetingAccount && safe(t.meetingAccount), providers: PROVIDERS.map((p) => ({ id: p, name: PROVIDER_NAMES[p], ready: configured(p) })) };
  }
  async saveAccount(user: AuthUser, id: string, d: { maxMinutes?: number | null; breakMinutes?: number; isActive?: boolean }) {
    const old = await this.prisma.meetingAccount.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('الحساب غير موجود');
    const a = await this.prisma.meetingAccount.update({ where: { id }, data: { maxMinutes: d.maxMinutes, breakMinutes: d.breakMinutes, isActive: d.isActive } });
    await this.audit.log({ userId: user.id, action: 'MEETING_ACCOUNT_UPDATED', entity: 'MeetingAccount', entityId: id, details: { ...d } });
    await this.load();
    return safe(a);
  }
  /** فحص حي: يجدد المفتاح ويسأل المزوّد عن صاحب الحساب */
  async check(id: string) {
    const a = await this.prisma.meetingAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('الحساب غير موجود');
    const p = a.provider as Provider;
    try {
      const who = await this.withToken(id, (accessToken) => provider(p).identity({ accessToken, refreshToken: null, expiresAt: new Date(), scope: null }));
      await this.sync.log({ accountId: id, provider: p, action: 'CHECK', ok: true });
      return safe(await this.prisma.meetingAccount.update({ where: { id }, data: { email: who.email, planType: who.planType, lastError: null, checkedAt: new Date() } }));
    } catch (e) {
      await this.sync.log({ accountId: id, provider: p, action: 'CHECK', ok: false, message: (e as Error).message });
      this.fail(p, e);
    }
  }
  /** المعلم يفصل حسابه، والإدارة أي حساب. السجل يبقى لأن حصصاً سابقة مرتبطة به */
  async disconnect(user: AuthUser, id: string) {
    const a = await this.prisma.meetingAccount.findUnique({ where: { id }, include: { teachers: { select: { id: true } } } });
    if (!a) throw new NotFoundException('الحساب غير موجود');
    if (user.role !== 'ADMIN' && a.connectedBy !== user.id) throw new ForbiddenException(NO_ACCESS);
    // اجتماعات الحصص القادمة تُحذف ما دام المفتاح صالحاً
    const lessons = (await this.prisma.lessonMeeting.findMany({ where: { accountId: id, status: { not: 'STARTED' }, startsAt: { gt: new Date(Date.now() + 5 * MIN) } }, select: { lessonId: true } })).map((m) => m.lessonId);
    await this.release(lessons);
    const t = open(a.refreshToken) ?? open(a.accessToken);
    await this.prisma.$transaction([
      this.prisma.teacher.updateMany({ where: { meetingAccountId: id }, data: { meetingAccountId: null, meetingProvider: null } }),
      this.prisma.meetingAccount.update({ where: { id }, data: { accessToken: null, refreshToken: null, status: 'EXPIRED', isActive: false, lastError: 'فُصل الحساب' } }),
    ]);
    if (t) await provider(a.provider).revoke(t).catch((e) => this.logger.warn((e as Error).message));
    await this.audit.log({ userId: user.id, action: 'MEETING_ACCOUNT_REMOVED', entity: 'MeetingAccount', entityId: id, details: { provider: a.provider } });
    await this.load();
    await this.sync.log({ accountId: id, provider: a.provider as Provider, action: 'DISCONNECT', ok: true });
    return { message: 'فُصل الحساب', teacherIds: a.teachers.map((x) => x.id), lessonIds: lessons };
  }

  /** محو حساب معلم: تُفصل حسابات اجتماعاته ويُمحى بريدها واسمها. السجل يبقى بلا هوية */
  async erase(admin: AuthUser, userId: string): Promise<string[]> {
    const lessons: string[] = [];
    for (const a of await this.prisma.meetingAccount.findMany({ where: { connectedBy: userId } })) {
      lessons.push(...(await this.disconnect(admin, a.id)).lessonIds);
      await this.prisma.meetingAccount.update({ where: { id: a.id }, data: { externalId: `erased:${a.id}`, email: 'محذوف', name: null, connectedBy: null } });
    }
    return lessons;
  }

  /** مزوّد اجتماعات المعلم */
  async choose(user: AuthUser, teacherId: string, d: { provider: string; accountId?: string | null; link?: string | null }) {
    if (user.role !== 'ADMIN' && user.teacherId !== teacherId) throw new ForbiddenException(NO_ACCESS);
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId } });
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    const link = d.link === undefined ? t.meetingLink : d.link?.trim() ? safeLink(d.link) : null;
    if (d.provider === 'LINK' && !link) throw new BadRequestException('اكتب رابط الاجتماع الثابت');
    let accountId: string | null = null;
    if (isProvider(d.provider)) {
      const where = { provider: d.provider, isActive: true, status: 'CONNECTED', ...(user.role === 'ADMIN' ? {} : { connectedBy: user.id }) };
      if (d.accountId || user.role !== 'ADMIN') {
        const a = await this.prisma.meetingAccount.findFirst({ where: { ...where, id: d.accountId ?? undefined } });
        // حسابات المنصة المشتركة تخدم من لا حساب له
        const shared = !a && !d.accountId && (await this.accounts(this.prisma, { ...t, meetingProvider: null }, d.provider)).length > 0;
        if (!a && !shared && !(d.provider === 'ZOOM' && central())) throw new BadRequestException(`لا حساب ${PROVIDER_NAMES[d.provider]} مرتبطاً وفعّالاً. اربطه أولاً`);
        accountId = a?.id ?? null;
        // زوم بلا حساب خاص هو زوم المركزي للمنصة
        if (!a && !shared) d = { ...d, provider: 'CENTRAL' };
      } else if (!(await this.prisma.meetingAccount.count({ where }))) throw new BadRequestException(`لا حساب ${PROVIDER_NAMES[d.provider]} مرتبطاً وفعّالاً. اربطه أولاً`);
    }
    await this.prisma.teacher.update({ where: { id: teacherId }, data: { meetingProvider: d.provider === 'CENTRAL' ? null : d.provider, meetingAccountId: accountId, meetingLink: link } });
    await this.audit.log({ userId: user.id, action: 'MEETING_PROVIDER_SET', entity: 'Teacher', entityId: teacherId, details: { provider: d.provider, accountId } });
    return { message: 'حُفظت طريقة الاجتماعات' };
  }

  // ------------------------------------------------------------ اجتماعات الحصص
  /** الحسابات التي تصلح لحصص المعلم: المحدد له، ثم حسابه هو، ثم حسابات المنصة المشتركة. لا يُستعمل حساب معلم لحصص غيره */
  private async accounts(tx: Tx, t: Choice, p: Provider) {
    const rows = await tx.meetingAccount.findMany({ where: { provider: p, isActive: true, status: 'CONNECTED' }, orderBy: { createdAt: 'asc' } });
    if (t.meetingProvider === p && t.meetingAccountId) return rows.filter((a) => a.id === t.meetingAccountId);
    const own = rows.filter((a) => a.connectedBy === t.userId);
    if (own.length) return own;
    // حساب خصصته الإدارة لمعلم آخر لا يُستعمل إلا إن شُغل غيره
    const taken = new Set((await tx.teacher.findMany({ where: { meetingAccountId: { in: rows.map((a) => a.id) } }, select: { meetingAccountId: true } })).map((x) => x.meetingAccountId));
    const teachers = new Set((await tx.user.findMany({ where: { id: { in: rows.flatMap((a) => a.connectedBy ?? []) }, role: 'TEACHER' }, select: { id: true } })).map((u) => u.id));
    return rows.filter((a) => !teachers.has(a.connectedBy ?? '')).sort((x, y) => Number(taken.has(x.id)) - Number(taken.has(y.id)));
  }
  /** حساب لا اجتماع له في وقت الحصة مع الفاصل. الحساب الواحد يستضيف حصة واحدة في الوقت نفسه */
  private async free(tx: Tx, rows: MeetingAccount[], l: { id?: string; startsAt: Date; endsAt: Date }, prefer?: string | null) {
    for (const a of [...rows].sort((x, y) => Number(y.id === prefer) - Number(x.id === prefer))) {
      const gap = a.breakMinutes * MIN;
      if (!(await tx.lessonMeeting.count({ where: { accountId: a.id, lessonId: { not: l.id }, startsAt: { lt: new Date(+l.endsAt + gap) }, endsAt: { gt: new Date(+l.startsAt - gap) } } }))) return a;
    }
    return null;
  }
  /** العنوان: المادة والصف فقط. عنوان الحصة الذي يكتبه المعلم قد يحوي اسم طالب، فلا يخرج إلى المزوّد */
  private slot = (l: MeetingLesson, maxMinutes: number | null) => ({ topic: `${l.sectionSubject.subject.name} — ${groupName(l.section)}`.slice(0, 200), startsAt: l.startsAt, endsAt: l.endsAt, maxMinutes, security: { waitingRoom: this.now.s.waitingRoom, passcode: this.now.s.passcode, muteOnEntry: this.now.s.muteOnEntry } });

  /** fresh: أُنشئ الآن. وإلا فقد أنشأه طلب آخر قبل لحظات */
  async create(id: string, p: Provider): Promise<{ meeting: LessonMeeting; fresh: boolean }> {
    await this.options();
    // المفتاح محفوظ قبل الاتصال بالمزوّد: انقطاع بين الإنشاء والحفظ لا يترك اجتماعين
    const s = await this.sync.begin(id, p, 'CREATE');
    return this.prisma.$transaction(async (tx) => {
      // القفل نفسه الذي يوزع مضيفي زوم: دخولان معاً لا ينشئان اجتماعين
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
      const l = await tx.scheduledLesson.findUniqueOrThrow({ where: { id }, include: meetingInclude });
      if (l.meeting) return { meeting: l.meeting, fresh: false };
      if (l.status === 'CANCELLED' || !l.online) throw new BadRequestException('أُلغيت هذه الحصة');
      const a = await this.free(tx, await this.accounts(tx, l.teacher, p), l, s.accountId);
      if (!a) throw new ConflictException('لا حساب اجتماعات متاحاً في هذا الوقت. راجع حسابات الاجتماعات');
      let key = s.key, resumed = s.resumed;
      if (s.accountId && s.accountId !== a.id) {
        // حساب آخر هذه المرة: ما قد يكون أُنشئ في الأول يُحذف
        await this.orphan(s.accountId, p, id, key);
        key = await this.sync.rekey(id);
        resumed = false;
      }
      await this.sync.account(id, a.id);
      const make = (k: string, r: boolean) => this.withToken(a.id, (t) => provider(p).create(t, this.slot(l, a.maxMinutes), { key: k, resumed: r }));
      try {
        const m = await make(key, resumed).catch(async (e) => {
          if (!(e instanceof ProviderError && e.message === 'stale-key')) throw e;
          return make(await this.sync.rekey(id), false);
        });
        await tx.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = NULL WHERE "id" = ${id}`;
        return { meeting: await tx.lessonMeeting.create({ data: { lessonId: id, accountId: a.id, provider: p, ...m, startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } }), fresh: true };
      } catch (e) {
        this.fail(p, e);
      }
    }, { timeout: 60_000, maxWait: 30_000 });
  }

  /** رابط الدخول بعد أن تحقق المستدعي من الصلاحية والوقت */
  async url(user: AuthUser, m: LessonMeeting) {
    if (user.role === 'PARENT') return { url: m.joinUrl, password: m.password };
    try {
      return { url: await this.withToken(m.accountId, (t) => provider(m.provider).hostUrl(t, ref(m))), password: m.password };
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return null;
      this.fail(m.provider, e);
    }
  }
  /** حُذف عند المزوّد: ننساه، والمفتاح معه */
  async forget(m: { id: string; lessonId: string; provider: string }) {
    await this.prisma.lessonMeeting.deleteMany({ where: { id: m.id } });
    await this.sync.waiting(m.lessonId, m.provider as Provider, 'CREATE', 'حُذف الاجتماع من المنصة، ويُنشأ غيره');
    await this.prisma.meetingSync.updateMany({ where: { lessonId: m.lessonId }, data: { idempotencyKey: null } });
  }

  // ------------------------------------------------------------ الحذف عند المزوّد
  /** طلب لم يُعرف أثره: حدث تقويم بلا رابط، أو اجتماع انقطع الاتصال قبل وصول جوابه. يُحذف إن وُجد */
  private async orphan(accountId: string, p: Provider, lessonId: string, key: string) {
    await this.prisma.meetingCleanup.createMany({ data: { accountId, lessonId, provider: p, externalId: key, eventId: p === 'GOOGLE' ? key : null }, skipDuplicates: true });
  }
  /** يعيد true إن لم يبقَ شيء عند المزوّد */
  private async clean(c: { id: string; accountId: string; lessonId: string | null; provider: string; externalId: string; eventId: string | null; calendarId: string | null; attempts: number }): Promise<string | null> {
    const p = c.provider as Provider, finish = async (message?: string) => {
      await this.prisma.meetingCleanup.deleteMany({ where: { id: c.id } });
      await this.sync.log({ lessonId: c.lessonId, accountId: c.accountId, provider: p, action: 'CANCEL', ok: !message, message, attempt: c.attempts + 1 });
      await this.sync.cleaned(c.lessonId);
      return null;
    };
    // الاجتماع لحصة أخرى ما زالت قائمة: لا يُحذف
    if (await this.prisma.lessonMeeting.count({ where: { provider: p, externalId: c.externalId } })) return finish('الاجتماع مستعمل في حصة أخرى، فلم يُحذف');
    try {
      await this.withToken(c.accountId, (t) => provider(p).remove(t, ref(c)));
      await this.prisma.meetingAccount.updateMany({ where: { id: c.accountId }, data: { lastSyncAt: new Date() } });
      return finish();
    } catch (e) {
      if (gone(e)) return finish();
      if (e instanceof ProviderError && e.revoked) return finish('الحساب غير مرتبط، فلم يُحذف الاجتماع منه');
      this.logger.warn((e as Error).message);
      const attempts = c.attempts + 1, message = `لم يُحذف الاجتماع من ${PROVIDER_NAMES[p]} بعد. تُعاد المحاولة تلقائياً`, info = e instanceof ProviderError ? e : null;
      await this.prisma.meetingCleanup.updateMany({ where: { id: c.id }, data: { attempts, lastError: message, nextAttemptAt: new Date(Date.now() + backoff(attempts, info?.transient ?? true, info?.retryAfter)) } });
      await this.sync.log({ lessonId: c.lessonId, accountId: c.accountId, provider: p, action: 'CANCEL', ok: false, message, attempt: attempts });
      if (attempts === CLEANUP_ALERT) await this.notify.notify(await this.notify.adminUserIds('zoom.manage'), { type: 'ZOOM', title: 'اجتماع لم يُحذف', body: `حصة أُلغيت وبقي اجتماعها في ${PROVIDER_NAMES[p]}. راجع سجل المزامنة`, link: '/admin/zoom?tab=log' });
      return message;
    }
  }
  /** ما بقي من حذف معلّق وحلّ وقته */
  async cleanup(now = new Date()) {
    for (const c of await this.prisma.meetingCleanup.findMany({ where: { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] }, orderBy: { createdAt: 'asc' }, take: 20 })) await this.clean(c);
  }

  /** فشل المزوّد لا يوقف إلغاء الحصة أو تعديلها: الحذف محفوظ ويُعاد */
  async release(lessonIds: string[]) {
    // اجتماع فُتح وأُنهي قبل موعد حصته ما زال قائماً عند المزوّد
    for (const m of await this.prisma.lessonMeeting.findMany({ where: { lessonId: { in: lessonIds }, OR: [{ status: { not: 'ENDED' } }, { endsAt: { gt: new Date() } }] } })) {
      const where = { accountId_externalId: { accountId: m.accountId, externalId: m.externalId } }, data = { accountId: m.accountId, lessonId: m.lessonId, provider: m.provider, externalId: m.externalId, eventId: m.eventId, calendarId: m.calendarId };
      const [c] = await this.prisma.$transaction([this.prisma.meetingCleanup.upsert({ where, create: data, update: {} }), this.prisma.lessonMeeting.deleteMany({ where: { id: m.id } })]);
      const left = await this.clean(c);
      await this.sync.ended(m.lessonId, m.provider as Provider, !!left, left ?? undefined);
    }
    // محاولات لم تكتمل
    for (const s of await this.prisma.meetingSync.findMany({ where: { lessonId: { in: lessonIds }, idempotencyKey: { not: null }, provider: { in: PROVIDERS }, lesson: { meeting: null } } })) {
      if (s.accountId) await this.orphan(s.accountId, s.provider as Provider, s.lessonId, s.idempotencyKey!);
      const c = await this.prisma.meetingCleanup.findFirst({ where: { lessonId: s.lessonId, externalId: s.idempotencyKey! } });
      await this.sync.ended(s.lessonId, s.provider as Provider, !!(c && (await this.clean(c))));
    }
    // وما كان ينتظر الإنشاء لم يعد ينتظر
    await this.prisma.meetingSync.updateMany({ where: { lessonId: { in: lessonIds }, operation: { not: 'CANCEL' }, lesson: { meeting: null, zoom: null } }, data: { operation: 'CANCEL', state: 'CANCELLED', idempotencyKey: null, accountId: null, attempts: 0, permanent: false, nextAttemptAt: null, lastError: null, alertedAt: null } });
  }

  /** يعيد الحصص التي يلزمها اجتماع جديد */
  async reschedule(lessonIds: string[], check = false): Promise<string[]> {
    const again: string[] = [];
    await this.options();
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, meeting: { isNot: null } }, include: meetingInclude })) {
      const m = l.meeting!, p = m.provider as Provider;
      let kept = false;
      if (l.status === 'SCHEDULED' && l.online) {
        await this.sync.begin(l.id, p, 'UPDATE');
        try {
          kept = await this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
            // اختيرت منصة أخرى، أو انتقلت الحصة إلى معلم بحساب آخر، أو انشغل الحساب
            if (this.mode(l) !== p) return false;
            const a = await this.free(tx, (await this.accounts(tx, l.teacher, p)).filter((x) => x.id === m.accountId), l);
            if (!a) return false;
            const found = check ? await this.withToken(a.id, (t) => provider(p).find(t, ref(m))) : { joinUrl: m.joinUrl };
            if (!found) return false;
            await this.withToken(a.id, (t) => provider(p).move(t, ref(m), this.slot(l, a.maxMinutes)));
            await tx.lessonMeeting.update({ where: { id: m.id }, data: { joinUrl: found.joinUrl, startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
            return true;
          }, { timeout: 60_000, maxWait: 30_000 });
          if (kept) await this.sync.done(l.id, p, 'UPDATE', m.accountId);
        } catch (e) {
          this.logger.error((e as Error).message);
          if (e instanceof ProviderError && e.transient) {
            // الرابط ما زال يعمل. يبقى، ويُعاد تحديث موعده وحده
            await this.prisma.lessonMeeting.updateMany({ where: { id: m.id }, data: { startsAt: l.startsAt, endsAt: l.endsAt } });
            await this.sync.failed(l.id, p, 'UPDATE', `لم يُحدَّث الموعد في ${PROVIDER_NAMES[p]} بعد. الرابط يعمل، وتُعاد المحاولة تلقائياً`, { transient: true, retryAfter: e.retryAfter });
            kept = true;
          }
        }
      }
      if (kept) continue;
      await this.release([l.id]);
      again.push(l.id);
    }
    return again;
  }

  /** تنبيهات قبل حفظ الحصة: تزامن على الحساب نفسه، أو مدة أطول من حد الحساب */
  async warnings(l: Picked, spans: { startsAt: Date; endsAt: Date }[], except: string[] = []): Promise<string[]> {
    const p = this.mode(l);
    if (!isProvider(p) || !this.ready(l, p)) return spans.map(() => '');
    const accounts = await this.accounts(this.prisma, l.teacher, p), ids = new Set(accounts.map((a) => a.id));
    if (!accounts.length) return spans.map(() => 'لا حساب اجتماعات فعّالاً لهذا المعلم. أعد ربط حسابه');
    const gap = Math.max(...accounts.map((a) => a.breakMinutes)) * MIN, name = PROVIDER_NAMES[p];
    // كل حصص من يستعملون الحسابات نفسها، لأن الاجتماعات تُنشأ لاحقاً
    const near = await this.prisma.scheduledLesson.findMany({ where: { id: { notIn: except }, status: 'SCHEDULED', online: true, startsAt: { lt: new Date(Math.max(...spans.map((s) => +s.endsAt)) + gap) }, endsAt: { gt: new Date(Math.min(...spans.map((s) => +s.startsAt)) - gap) } }, select: { startsAt: true, endsAt: true, meetingProvider: true, teacher: true, meeting: { select: { accountId: true } } } });
    const pools = new Map<string, Promise<MeetingAccount[]>>(), uses = async (x: (typeof near)[number]) => {
      if (x.meeting) return ids.has(x.meeting.accountId);
      if (this.mode(x) !== p) return false;
      if (!pools.has(x.teacher.id)) pools.set(x.teacher.id, this.accounts(this.prisma, x.teacher, p));
      return (await pools.get(x.teacher.id)!).some((a) => ids.has(a.id));
    };
    const used = await Promise.all(near.map(uses)), busy = near.filter((_, i) => used[i]);
    const max = accounts.some((a) => a.maxMinutes === null) ? null : Math.max(...accounts.map((a) => a.maxMinutes!));
    return spans.map((s) => {
      if (busy.filter((b) => +b.startsAt < +s.endsAt + gap && +b.endsAt > +s.startsAt - gap).length >= accounts.length) return `كل حسابات ${name} المتاحة مشغولة في هذا الوقت أو قبله بأقل من الفاصل المطلوب`;
      return max !== null && (+s.endsAt - +s.startsAt) / MIN > max ? `مدة الحصة أطول من حد حساب ${name} (${max} دقيقة)، فقد ينقطع الاجتماع قبل نهايتها` : '';
    });
  }

  // ------------------------------------------------------------ لوحة المزامنة
  /** حصص مباشرة قادمة أو قريبة وحال اجتماع كل منها. لا يحوي رابطاً ولا اسم طالب */
  async list(q: { provider?: string; state?: string }) {
    const any = { OR: [{ meeting: { isNot: null } }, { zoom: { isNot: null } }, { meetingSync: { isNot: null } }] };
    const zoom: Prisma.ScheduledLessonWhereInput = { OR: [{ zoom: { isNot: null } }, { meeting: { provider: 'ZOOM' } }, { meeting: null, meetingSync: { provider: { in: ['ZOOM', 'CENTRAL'] } } }] };
    const google: Prisma.ScheduledLessonWhereInput = { OR: [{ meeting: { provider: 'GOOGLE' } }, { meeting: null, zoom: null, meetingSync: { provider: 'GOOGLE' } }] };
    // اجتماعات ما قبل سجل المزامنة قائمة وصالحة
    const state = (s: string): Prisma.ScheduledLessonWhereInput => (s === 'SYNCED' ? { OR: [{ meetingSync: { state: 'SYNCED' } }, { meetingSync: null }] } : { meetingSync: { state: s } });
    const base: Prisma.ScheduledLessonWhereInput = { endsAt: { gt: new Date(Date.now() - 24 * HOUR) }, AND: [any, q.provider === 'ZOOM' ? zoom : q.provider === 'GOOGLE' ? google : {}] };
    const where: Prisma.ScheduledLessonWhereInput = { AND: [base, q.state ? state(q.state) : {}] };
    const [rows, total, grouped, legacy] = await Promise.all([
      this.prisma.scheduledLesson.findMany({ where, orderBy: { startsAt: 'asc' }, take: 100, include: { meeting: { select: { provider: true, status: true, account: { select: { email: true } } } }, zoom: { select: { status: true, host: { select: { email: true } } } }, meetingSync: true, teacher: { select: { user: { select: { fullName: true } } } }, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } }),
      this.prisma.scheduledLesson.count({ where }),
      this.prisma.meetingSync.groupBy({ by: ['state'], where: { lesson: base }, _count: true }),
      this.prisma.scheduledLesson.count({ where: { AND: [base, { meetingSync: null }] } }),
    ]);
    const counts = Object.fromEntries(SYNC_STATES.map((s) => [s, (grouped.find((g) => g.state === s)?._count ?? 0) + (s === 'SYNCED' ? legacy : 0)]));
    return {
      total, counts,
      rows: rows.map((l) => ({
        lessonId: l.id, subject: l.sectionSubject.subject.name, section: groupName(l.section), teacher: l.teacher.user.fullName, startsAt: l.startsAt, endsAt: l.endsAt, lessonStatus: l.status,
        provider: l.meeting?.provider ?? (l.zoom ? 'CENTRAL' : l.meetingSync!.provider), account: l.meeting?.account.email ?? l.zoom?.host.email ?? null, meeting: l.meeting?.status ?? l.zoom?.status ?? null,
        state: l.meetingSync?.state ?? 'SYNCED', operation: l.meetingSync?.operation ?? 'CREATE', attempts: l.meetingSync?.attempts ?? 0, nextAttemptAt: l.meetingSync?.nextAttemptAt ?? null, lastSyncAt: l.meetingSync?.lastSyncAt ?? null, error: l.meetingSync?.lastError ?? null,
      })),
    };
  }
  async logs(q: { failed?: boolean }) {
    const rows = await this.prisma.meetingSyncLog.findMany({ where: { ok: q.failed ? false : undefined }, orderBy: { createdAt: 'desc' }, take: 100 });
    const ids = (f: (r: (typeof rows)[number]) => string | null) => [...new Set(rows.flatMap((r) => f(r) ?? []))];
    const [lessons, accounts] = await Promise.all([
      this.prisma.scheduledLesson.findMany({ where: { id: { in: ids((r) => r.lessonId) } }, select: { id: true, startsAt: true, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } }),
      this.prisma.meetingAccount.findMany({ where: { id: { in: ids((r) => r.accountId) } }, select: { id: true, email: true } }),
    ]);
    return rows.map((r) => {
      const l = lessons.find((x) => x.id === r.lessonId);
      return { id: r.id, provider: r.provider, action: r.action, ok: r.ok, message: r.message, attempt: r.attempt, createdAt: r.createdAt, account: accounts.find((a) => a.id === r.accountId)?.email ?? null, lesson: l ? { id: l.id, name: `${l.sectionSubject.subject.name} (${groupName(l.section)})`, startsAt: l.startsAt } : null };
    });
  }

  // ------------------------------------------------------------ أحداث زوم للحسابات المربوطة
  async event(tx: Tx, event: string, externalId: string, at: Date, uuid?: string) {
    const m = await tx.lessonMeeting.findFirst({ where: { provider: 'ZOOM', externalId } });
    if (!m) return;
    if (event === 'meeting.deleted') {
      // حُذف من داخل زوم: تُنشئ المهمة الدورية غيره
      await tx.lessonMeeting.deleteMany({ where: { id: m.id } });
      return void (await tx.meetingSync.updateMany({ where: { lessonId: m.lessonId }, data: { state: 'PENDING', operation: 'CREATE', idempotencyKey: null, nextAttemptAt: null } }));
    }
    const status = { 'meeting.started': 'STARTED', 'meeting.ended': 'ENDED' }[event];
    if (status) await tx.lessonMeeting.updateMany({ where: { id: m.id, OR: [{ lastEventAt: null }, { lastEventAt: { lte: at } }] }, data: { status, lastEventAt: at, uuid } });
  }
  /** أزال صاحب الحساب المنصة من زوم: تُمحى المفاتيح فوراً */
  async deauthorized(tx: Tx, externalId?: string) {
    if (!externalId) return;
    await tx.meetingAccount.updateMany({ where: { provider: 'ZOOM', externalId }, data: { accessToken: null, refreshToken: null, status: 'EXPIRED', lastError: 'أزال صاحب الحساب المنصة من Zoom. أعد الربط' } });
    this.now.at = 0;
  }

  /** بعد انتهاء الحصة: من حضر ومتى، إن أتاحه المزوّد. لا يغيّر حضور أحد، بل يقترحه على المعلم */
  async collect(now = new Date()) {
    const rows = await this.prisma.lessonMeeting.findMany({ where: { attendance: { equals: Prisma.DbNull }, endsAt: { lt: new Date(+now - 10 * MIN), gt: new Date(+now - 72 * HOUR) }, account: { status: 'CONNECTED' }, OR: [{ syncedAt: null }, { syncedAt: { lt: new Date(+now - 30 * MIN) } }] }, include: { account: { select: { scope: true } } }, orderBy: { endsAt: 'asc' }, take: 20 });
    let n = 0;
    for (const m of rows) {
      let list: Presence[] | null = null, done = +m.endsAt < +now - 24 * HOUR;
      try {
        list = await this.withToken(m.accountId, (t) => provider(m.provider).presence(t, ref(m), m.account.scope));
      } catch (e) {
        this.logger.warn((e as Error).message);
        // الحساب المجاني قد لا يتيح قائمة الحضور: تبقى الحصة للتسجيل اليدوي
        done ||= e instanceof ProviderError && [400, 403, 404].includes(e.status) && +m.endsAt < +now - 2 * HOUR;
      }
      await this.prisma.lessonMeeting.updateMany({ where: { id: m.id }, data: { syncedAt: now, status: 'ENDED', ...(list || done ? { attendance: (list ?? []) as unknown as Prisma.InputJsonValue } : {}) } });
      if (list?.length) n++;
    }
    return n;
  }
}
