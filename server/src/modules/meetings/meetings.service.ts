import { BadRequestException, ConflictException, ForbiddenException, HttpException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MeetingAccount, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import * as api from './providers';
import { configured, Presence, Provider, PROVIDER_NAMES, ProviderError, PROVIDERS } from './providers';
import { open, readState, seal, signState } from './vault';

const MIN = 60_000, HOUR = 60 * MIN;
type Tx = Prisma.TransactionClient;
export const meetingInclude = { teacher: true, section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } }, meeting: true } satisfies Prisma.ScheduledLessonInclude;
export type MeetingLesson = Prisma.ScheduledLessonGetPayload<{ include: typeof meetingInclude }>;
/** اختيار المعلم: حساب مرتبط، أو رابط ثابت، أو زوم المركزي */
type Choice = { meetingProvider: string | null; meetingAccountId: string | null; meetingLink: string | null };
const isProvider = (p: string | null): p is Provider => PROVIDERS.includes(p as Provider);
const safe = (a: MeetingAccount) => ({ id: a.id, provider: a.provider, email: a.email, name: a.name, status: a.status, lastError: a.lastError, planType: a.planType, maxMinutes: a.maxMinutes, breakMinutes: a.breakMinutes, isActive: a.isActive, checkedAt: a.checkedAt, createdAt: a.createdAt });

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
export class MeetingsService {
  private logger = new Logger('Meetings');
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService) {}

  // ------------------------------------------------------------ الربط
  connect(user: AuthUser, p: Provider) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    if (!configured(p)) throw new ServiceUnavailableException(`لم تُضبط بيانات ربط ${PROVIDER_NAMES[p]} على الخادم بعد`);
    return { url: api.authorizeUrl(p, signState({ p, u: user.id, exp: Date.now() + 10 * MIN })) };
  }

  /** يعود المستخدم من المزوّد إلى صفحة المنصة، وهي ترسل الرمز بجلسته: لا يُربط حساب أحد باسم غيره */
  async callback(user: AuthUser, code: string, state: string) {
    const s = readState<{ p: Provider; u: string; exp: number }>(state);
    if (!s || s.u !== user.id || s.exp < Date.now() || user.role === 'PARENT') throw new BadRequestException('انتهت محاولة الربط. ابدأها من جديد');
    let tokens: api.Tokens, who: api.Identity;
    try {
      tokens = await api.exchange(s.p, code);
      who = await api.identity(s.p, tokens);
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
    await this.audit.log({ userId: user.id, action: 'MEETING_ACCOUNT_CONNECTED', entity: 'MeetingAccount', entityId: a.id, details: { provider: s.p, email: a.email } });
    return { message: `تم ربط حساب ${PROVIDER_NAMES[s.p]}`, account: safe(a) };
  }

  /** مفتاح صالح. التجديد داخل قفل الحساب: زوم يبطل المفتاح السابق عند كل تجديد */
  private async token(id: string, force = false): Promise<string> {
    const a = await this.prisma.meetingAccount.findUniqueOrThrow({ where: { id } }), now = () => new Date(Date.now() + MIN);
    const have = !force && a.expiresAt && a.expiresAt > now() ? open(a.accessToken) : null;
    if (have) return have;
    if (a.status !== 'CONNECTED') throw new ProviderError(401, 'expired', true);
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "MeetingAccount" WHERE "id" = ${id} FOR UPDATE`;
        const b = await tx.meetingAccount.findUniqueOrThrow({ where: { id } });
        // جدّده طلب آخر أثناء انتظار القفل
        const ready = b.accessToken !== a.accessToken && b.expiresAt && b.expiresAt > now() ? open(b.accessToken) : null;
        if (ready) return ready;
        const r = open(b.refreshToken);
        if (!r) throw new ProviderError(401, 'expired', true);
        const t = await api.refresh(b.provider as Provider, r);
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
    const a = await this.prisma.meetingAccount.findUniqueOrThrow({ where: { id }, include: { teachers: { select: { userId: true } } } });
    await this.notify.notify(await this.notify.adminUserIds('zoom.manage'), { type: 'ZOOM', title: 'انتهى ربط حساب اجتماعات', body: `${PROVIDER_NAMES[a.provider as Provider]}: ${a.email}. أعد ربطه حتى تُنشأ روابط الحصص`, link: '/admin/zoom' });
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
    if (e instanceof ProviderError && e.status === 429) throw new ServiceUnavailableException(`بلغ حساب ${name} حد الاجتماعات. حاول لاحقاً`);
    if (e instanceof ProviderError && e.status === 403) throw new ServiceUnavailableException(`لا يسمح ${name} لهذا الحساب بإنشاء الاجتماعات`);
    throw new ServiceUnavailableException(`تعذر الاتصال بـ ${name}. حاول بعد قليل`);
  }

  // ------------------------------------------------------------ الحسابات
  async overview() {
    const now = new Date();
    const [accounts, teachers, upcoming] = await Promise.all([
      this.prisma.meetingAccount.findMany({ orderBy: { createdAt: 'asc' }, include: { teachers: { select: { id: true, user: { select: { fullName: true } } } } } }),
      this.prisma.teacher.findMany({ where: { user: { isActive: true } }, orderBy: { user: { fullName: 'asc' } }, select: { id: true, meetingProvider: true, meetingAccountId: true, meetingLink: true, user: { select: { fullName: true } } } }),
      this.prisma.lessonMeeting.groupBy({ by: ['accountId'], where: { endsAt: { gt: now } }, _count: true }),
    ]);
    return {
      providers: PROVIDERS.map((p) => ({ id: p, name: PROVIDER_NAMES[p], ready: configured(p) })), redirectUri: api.redirectUri(),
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
    return safe(a);
  }
  /** فحص حي: يجدد المفتاح ويسأل المزوّد عن صاحب الحساب */
  async check(id: string) {
    const a = await this.prisma.meetingAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('الحساب غير موجود');
    const p = a.provider as Provider;
    try {
      const who = await this.withToken(id, (accessToken) => api.identity(p, { accessToken, refreshToken: null, expiresAt: new Date(), scope: null }));
      return safe(await this.prisma.meetingAccount.update({ where: { id }, data: { email: who.email, planType: who.planType, lastError: null, checkedAt: new Date() } }));
    } catch (e) {
      this.fail(p, e);
    }
  }
  /** المعلم يفصل حسابه، والإدارة أي حساب. السجل يبقى لأن حصصاً سابقة مرتبطة به */
  async disconnect(user: AuthUser, id: string) {
    const a = await this.prisma.meetingAccount.findUnique({ where: { id }, include: { teachers: { select: { id: true } } } });
    if (!a) throw new NotFoundException('الحساب غير موجود');
    if (user.role !== 'ADMIN' && a.connectedBy !== user.id) throw new ForbiddenException(NO_ACCESS);
    const t = open(a.refreshToken) ?? open(a.accessToken);
    await this.prisma.$transaction([
      this.prisma.teacher.updateMany({ where: { meetingAccountId: id }, data: { meetingAccountId: null, meetingProvider: null } }),
      this.prisma.meetingAccount.update({ where: { id }, data: { accessToken: null, refreshToken: null, status: 'EXPIRED', isActive: false, lastError: 'فُصل الحساب' } }),
    ]);
    if (t) await api.revoke(a.provider as Provider, t).catch((e) => this.logger.warn((e as Error).message));
    await this.audit.log({ userId: user.id, action: 'MEETING_ACCOUNT_REMOVED', entity: 'MeetingAccount', entityId: id, details: { provider: a.provider, email: a.email } });
    return { message: 'فُصل الحساب', teacherIds: a.teachers.map((x) => x.id) };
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
        if (!a) throw new BadRequestException(`لا حساب ${PROVIDER_NAMES[d.provider]} مرتبطاً وفعّالاً. اربطه أولاً`);
        accountId = a.id;
      } else if (!(await this.prisma.meetingAccount.count({ where }))) throw new BadRequestException(`لا حساب ${PROVIDER_NAMES[d.provider]} مرتبطاً وفعّالاً. اربطه أولاً`);
    }
    await this.prisma.teacher.update({ where: { id: teacherId }, data: { meetingProvider: d.provider === 'CENTRAL' ? null : d.provider, meetingAccountId: accountId, meetingLink: link } });
    await this.audit.log({ userId: user.id, action: 'MEETING_PROVIDER_SET', entity: 'Teacher', entityId: teacherId, details: { provider: d.provider, accountId } });
    return { message: 'حُفظت طريقة الاجتماعات' };
  }

  // ------------------------------------------------------------ اجتماعات الحصص
  /** GOOGLE أو ZOOM: حساب مرتبط. LINK: رابط ثابت. null: زوم المركزي */
  mode(t: Choice): Provider | 'LINK' | null {
    return isProvider(t.meetingProvider) ? t.meetingProvider : t.meetingProvider === 'LINK' && t.meetingLink ? 'LINK' : null;
  }

  /** حساب فعّال لا اجتماع له في وقت الحصة مع الفاصل. حساب المعلم المحدد، وإلا أي حساب من المزوّد نفسه */
  async free(tx: Tx, t: Choice, l: { id?: string; startsAt: Date; endsAt: Date }) {
    const rows = await tx.meetingAccount.findMany({ where: { provider: t.meetingProvider!, id: t.meetingAccountId ?? undefined, isActive: true, status: 'CONNECTED' }, orderBy: { createdAt: 'asc' } });
    for (const a of rows) {
      const gap = a.breakMinutes * MIN;
      if (!(await tx.lessonMeeting.count({ where: { accountId: a.id, lessonId: { not: l.id }, startsAt: { lt: new Date(+l.endsAt + gap) }, endsAt: { gt: new Date(+l.startsAt - gap) } } }))) return a;
    }
    return null;
  }
  private slot = (l: MeetingLesson, maxMinutes: number | null) => ({ topic: `${l.title ?? l.sectionSubject.subject.name} — ${groupName(l.section)}`.slice(0, 200), startsAt: l.startsAt, endsAt: l.endsAt, maxMinutes });

  async create(id: string) {
    return this.prisma.$transaction(async (tx) => {
      // القفل نفسه الذي يوزع مضيفي زوم: دخولان معاً لا ينشئان اجتماعين
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
      const l = await tx.scheduledLesson.findUniqueOrThrow({ where: { id }, include: meetingInclude });
      if (l.meeting) return l.meeting;
      if (l.status === 'CANCELLED' || !l.online) throw new BadRequestException('أُلغيت هذه الحصة');
      const a = await this.free(tx, l.teacher, l);
      if (!a) throw new ConflictException('لا حساب اجتماعات متاحاً في هذا الوقت. راجع حسابات الاجتماعات');
      try {
        const m = await this.withToken(a.id, (t) => api.createMeeting(a.provider as Provider, t, this.slot(l, a.maxMinutes)));
        await tx.$executeRaw`UPDATE "ScheduledLesson" SET "zoomError" = NULL WHERE "id" = ${id}`;
        return await tx.lessonMeeting.create({ data: { lessonId: id, accountId: a.id, provider: a.provider, ...m, startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
      } catch (e) {
        this.fail(a.provider, e);
      }
    }, { timeout: 40_000, maxWait: 30_000 });
  }

  /** رابط الدخول بعد أن تحقق المستدعي من الصلاحية والوقت */
  async url(user: AuthUser, m: { accountId: string; provider: string; externalId: string; joinUrl: string; password: string | null }) {
    if (user.role === 'PARENT') return { url: m.joinUrl, password: m.password };
    try {
      return { url: await this.withToken(m.accountId, (t) => api.hostUrl(m.provider as Provider, t, m)), password: m.password };
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return null;
      this.fail(m.provider, e);
    }
  }
  forget(id: string) { return this.prisma.lessonMeeting.deleteMany({ where: { id } }); }

  /** فشل المزوّد لا يوقف إلغاء الحصة أو تعديلها */
  async release(lessonIds: string[]) {
    for (const m of await this.prisma.lessonMeeting.findMany({ where: { lessonId: { in: lessonIds }, status: { not: 'ENDED' } } })) {
      await this.forget(m.id);
      await this.withToken(m.accountId, (t) => api.deleteMeeting(m.provider as Provider, t, m.externalId)).catch((e) => { if (!(e instanceof ProviderError && [400, 404].includes(e.status))) this.logger.warn((e as Error).message); });
    }
  }

  /** يعيد الحصص التي يلزمها اجتماع جديد */
  async reschedule(lessonIds: string[]): Promise<string[]> {
    const again: string[] = [];
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { id: { in: lessonIds }, meeting: { isNot: null } }, include: meetingInclude })) {
      const m = l.meeting!;
      const kept = l.status === 'SCHEDULED' && l.online && (await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(727001)`;
        const a = await this.free(tx, { ...l.teacher, meetingAccountId: m.accountId, meetingProvider: m.provider }, l);
        // انتقلت الحصة إلى معلم بحساب آخر
        if (!a || l.teacher.meetingProvider !== m.provider || (l.teacher.meetingAccountId && l.teacher.meetingAccountId !== m.accountId)) return false;
        await this.withToken(a.id, (t) => api.moveMeeting(m.provider as Provider, t, m.externalId, this.slot(l, a.maxMinutes)));
        await tx.lessonMeeting.update({ where: { id: m.id }, data: { startsAt: l.startsAt, endsAt: l.endsAt, syncedAt: new Date() } });
        return true;
      }, { timeout: 40_000, maxWait: 30_000 }).catch((e) => { this.logger.error((e as Error).message); return false; }));
      if (kept) continue;
      await this.release([l.id]);
      again.push(l.id);
    }
    return again;
  }

  /** تنبيهات قبل حفظ الحصة: تزامن على الحساب نفسه، أو مدة أطول من حد الحساب */
  async warnings(teacherId: string, spans: { startsAt: Date; endsAt: Date }[], except: string[] = []): Promise<string[]> {
    const t = await this.prisma.teacher.findUniqueOrThrow({ where: { id: teacherId } });
    if (!isProvider(t.meetingProvider)) return spans.map(() => '');
    const accounts = await this.prisma.meetingAccount.findMany({ where: { provider: t.meetingProvider, id: t.meetingAccountId ?? undefined, isActive: true, status: 'CONNECTED' } });
    if (!accounts.length) return spans.map(() => 'لا حساب اجتماعات فعّالاً لهذا المعلم. أعد ربط حسابه');
    const gap = Math.max(...accounts.map((a) => a.breakMinutes)) * MIN, name = PROVIDER_NAMES[t.meetingProvider];
    // كل حصص من يستعملون الحسابات نفسها، لأن الاجتماعات تُنشأ لاحقاً
    const busy = await this.prisma.scheduledLesson.findMany({ where: { id: { notIn: except }, status: 'SCHEDULED', online: true, teacher: { meetingProvider: t.meetingProvider, meetingAccountId: t.meetingAccountId }, startsAt: { lt: new Date(Math.max(...spans.map((s) => +s.endsAt)) + gap) }, endsAt: { gt: new Date(Math.min(...spans.map((s) => +s.startsAt)) - gap) } }, select: { startsAt: true, endsAt: true } });
    const max = accounts.some((a) => a.maxMinutes === null) ? null : Math.max(...accounts.map((a) => a.maxMinutes!));
    return spans.map((s) => {
      if (busy.filter((b) => +b.startsAt < +s.endsAt + gap && +b.endsAt > +s.startsAt - gap).length >= accounts.length) return `كل حسابات ${name} المتاحة مشغولة في هذا الوقت أو قبله بأقل من الفاصل المطلوب`;
      return max !== null && (+s.endsAt - +s.startsAt) / MIN > max ? `مدة الحصة أطول من حد حساب ${name} (${max} دقيقة)، فقد ينقطع الاجتماع قبل نهايتها` : '';
    });
  }

  /** بعد انتهاء الحصة: من حضر ومتى، إن أتاحه المزوّد. لا يغيّر حضور أحد، بل يقترحه على المعلم */
  async collect(now = new Date()) {
    const rows = await this.prisma.lessonMeeting.findMany({ where: { attendance: { equals: Prisma.DbNull }, endsAt: { lt: new Date(+now - 10 * MIN), gt: new Date(+now - 72 * HOUR) }, account: { status: 'CONNECTED' }, OR: [{ syncedAt: null }, { syncedAt: { lt: new Date(+now - 30 * MIN) } }] }, orderBy: { endsAt: 'asc' }, take: 20 });
    let n = 0;
    for (const m of rows) {
      let list: Presence[] | null = null, done = +m.endsAt < +now - 24 * HOUR;
      try {
        list = await this.withToken(m.accountId, (t) => api.presence(m.provider as Provider, t, m.externalId));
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
