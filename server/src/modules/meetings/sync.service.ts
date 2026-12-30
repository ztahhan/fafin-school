import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { MeetingSettings, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';

const MIN = 60_000, HOUR = 60 * MIN;
export const SYNC_STATES = ['PENDING', 'PROCESSING', 'SYNCED', 'FAILED', 'CANCELLED'] as const;
export type Operation = 'CREATE' | 'UPDATE' | 'CANCEL';
/** CENTRAL: زوم المركزي للمنصة */
export type SyncProvider = 'GOOGLE' | 'ZOOM' | 'CENTRAL';
/** بعد هذا العدد من المحاولات الفاشلة تُنبَّه الإدارة، وتستمر المحاولة */
const ALERT_AFTER = 4;
/** طلب لم يصل جوابه خلال هذه المدة يُعاد */
const LEASE = 5 * MIN;

export const MEETING_DEFAULTS = { zoomEnabled: true, googleEnabled: true, defaultProvider: 'ZOOM', autoCreate: true, autoReschedule: true, autoCancel: true, autoNotify: true, waitingRoom: true, passcode: true, muteOnEntry: true };
export type MeetingOptions = Omit<MeetingSettings, 'id' | 'updatedAt'>;

/** خطأ مؤقت من المزوّد: تفيد إعادة المحاولة */
export class MeetingOutage extends ServiceUnavailableException {
  constructor(message: string, readonly retryAfter?: number) { super(message); }
}

/** 1، 2، 4، 8 … حتى ساعة، مع تفاوت بسيط حتى لا تعود كل الحصص معاً. وما لا تصلحه الإعادة يُجرَّب كل نصف ساعة */
export function backoff(attempts: number, transient: boolean, retryAfter = 0) {
  const base = transient ? Math.min(60, 2 ** Math.min(attempts - 1, 6)) * MIN : 30 * MIN;
  return Math.max(Math.round(base * (0.9 + Math.random() * 0.2)), retryAfter * 1000);
}
/** أحرف يقبلها Google رقماً للحدث: a-v و 0-9 */
const newKey = () => `harf${randomUUID().replace(/-/g, '')}`;

@Injectable()
export class MeetingSyncService {
  private logger = new Logger('MeetingSync');
  constructor(private prisma: PrismaService) {}

  async options(): Promise<MeetingOptions> {
    const s = await this.prisma.meetingSettings.findUnique({ where: { id: 1 } });
    if (!s) return MEETING_DEFAULTS;
    const { id: _, updatedAt: __, ...rest } = s;
    return rest;
  }

  /** يحجز مفتاح الطلب ويحفظه قبل الاتصال بالمزوّد. resumed: للمفتاح طلب سابق لم يُعرف أثره */
  async begin(lessonId: string, provider: SyncProvider, operation: Operation) {
    const lease = new Date(Date.now() + LEASE);
    await this.prisma.meetingSync.createMany({ data: { lessonId, provider, operation }, skipDuplicates: true });
    const old = await this.prisma.meetingSync.findUniqueOrThrow({ where: { lessonId } }), resumed = !!old.idempotencyKey;
    if (!resumed) await this.prisma.meetingSync.updateMany({ where: { lessonId, idempotencyKey: null }, data: { idempotencyKey: newKey() } });
    const s = await this.prisma.meetingSync.update({ where: { lessonId }, data: { provider, operation, state: 'PROCESSING', nextAttemptAt: lease } });
    return { key: s.idempotencyKey!, resumed, accountId: s.accountId };
  }
  async rekey(lessonId: string) {
    return (await this.prisma.meetingSync.update({ where: { lessonId }, data: { idempotencyKey: newKey() } })).idempotencyKey!;
  }
  async account(lessonId: string, accountId: string) {
    await this.prisma.meetingSync.updateMany({ where: { lessonId }, data: { accountId } });
  }

  /** true: نجحت بعد فشل سابق. تُعاد مرة واحدة مهما تزامنت الطلبات، فلا يتكرر الإشعار */
  async done(lessonId: string, provider: SyncProvider, operation: Operation, accountId: string | null = null): Promise<boolean> {
    const now = new Date();
    const [old] = await this.prisma.$queryRaw<{ attempts: number }[]>`
      WITH old AS (SELECT "lessonId", "attempts" FROM "MeetingSync" WHERE "lessonId" = ${lessonId} FOR UPDATE)
      UPDATE "MeetingSync" s SET "state" = 'SYNCED', "provider" = ${provider}, "operation" = ${operation}, "attempts" = 0, "permanent" = false, "nextAttemptAt" = NULL, "lastError" = NULL, "alertedAt" = NULL, "lastSyncAt" = ${now}, "updatedAt" = ${now}
      FROM old WHERE s."lessonId" = old."lessonId" RETURNING old."attempts"`;
    if (accountId) await this.prisma.meetingAccount.updateMany({ where: { id: accountId }, data: { lastSyncAt: now } });
    await this.log({ lessonId, accountId, provider, action: operation, ok: true, attempt: (old?.attempts ?? 0) + 1 });
    return (old?.attempts ?? 0) > 0;
  }

  async failed(lessonId: string, provider: SyncProvider, operation: Operation, message: string, o: { transient: boolean; retryAfter?: number }) {
    const s = await this.prisma.meetingSync.update({ where: { lessonId }, data: { state: 'FAILED', provider, operation, attempts: { increment: 1 }, permanent: !o.transient, lastError: message } });
    const wait = backoff(s.attempts, o.transient, o.retryAfter);
    await this.prisma.meetingSync.update({ where: { lessonId }, data: { nextAttemptAt: new Date(Date.now() + wait) } });
    await this.log({ lessonId, accountId: s.accountId, provider, action: operation, ok: false, message, attempt: s.attempts });
    return wait;
  }

  /** لا شيء يُرسل الآن: لا حساب مربوطاً، أو أوقفت الإدارة العملية التلقائية */
  async waiting(lessonId: string, provider: SyncProvider, operation: Operation, message: string) {
    const data = { provider, operation, state: 'PENDING', lastError: message, nextAttemptAt: null, attempts: 0, permanent: false };
    await this.prisma.meetingSync.upsert({ where: { lessonId }, create: { lessonId, ...data }, update: data });
  }

  /** بعد حذف الاجتماع: المفتاح يُنسى، فأي اجتماع لاحق طلب جديد */
  async ended(lessonId: string, provider: SyncProvider, left: boolean, error?: string) {
    const data = { provider, operation: 'CANCEL', state: left ? 'PENDING' : 'CANCELLED', idempotencyKey: null, accountId: null, attempts: 0, permanent: false, nextAttemptAt: null, alertedAt: null, lastError: left ? (error ?? null) : null, lastSyncAt: left ? undefined : new Date() };
    await this.prisma.meetingSync.upsert({ where: { lessonId }, create: { lessonId, ...data }, update: data }).catch((e) => { if (!(e instanceof Prisma.PrismaClientKnownRequestError)) throw e; });
  }
  /** الحصة الملغاة التي حُذف اجتماعها أخيراً بعد فشل */
  async cleaned(lessonId: string | null) {
    if (lessonId) await this.prisma.meetingSync.updateMany({ where: { lessonId, operation: 'CANCEL', state: 'PENDING' }, data: { state: 'CANCELLED', lastError: null, lastSyncAt: new Date() } });
  }

  /**
   * ما يستحق تنبيه الإدارة ولم تُنبَّه إليه: فشل لا تصلحه الإعادة، أو تكرر، أو قرب موعد حصته.
   * الحجز ذرّي، فلا يصل التنبيه مرتين عن الفشل نفسه.
   */
  async claimAlerts(lessonIds: string[]) {
    if (!lessonIds.length) return { count: 0, reason: '' };
    const where: Prisma.MeetingSyncWhereInput = { lessonId: { in: lessonIds }, state: 'FAILED', alertedAt: null, OR: [{ permanent: true }, { attempts: { gte: ALERT_AFTER } }, { lesson: { startsAt: { lt: new Date(Date.now() + 24 * HOUR) } } }] };
    const first = await this.prisma.meetingSync.findFirst({ where, orderBy: { updatedAt: 'desc' }, select: { lastError: true } });
    if (!first) return { count: 0, reason: '' };
    return { count: (await this.prisma.meetingSync.updateMany({ where, data: { alertedAt: new Date() } })).count, reason: first.lastError ?? '' };
  }

  async log(d: { lessonId?: string | null; accountId?: string | null; provider: SyncProvider; action: string; ok: boolean; message?: string | null; attempt?: number }) {
    await this.prisma.meetingSyncLog.create({ data: { ...d, message: d.message?.slice(0, 500) ?? null } }).catch((e: Error) => this.logger.warn(e.message));
  }
}
