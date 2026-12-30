export type Provider = 'GOOGLE' | 'ZOOM';

export interface Tokens { accessToken: string; refreshToken: string | null; expiresAt: Date; scope: string | null }
export interface Identity { externalId: string; email: string; name: string | null; planType: string | null; maxMinutes: number | null }
/** ما يختاره المدير من إعدادات الحماية. لا خيار للتسجيل */
export interface Security { waitingRoom: boolean; passcode: boolean; muteOnEntry: boolean }
export interface Slot { topic: string; startsAt: Date; endsAt: Date; maxMinutes: number | null; security: Security }
/** ما يعرّف الاجتماع عند مزوّده */
export interface Ref { externalId: string; eventId: string | null; calendarId: string | null; joinUrl: string }
export interface Created extends Ref { uuid: string | null; password: string | null; metadata: Record<string, string | number | boolean | null> }
export interface Presence { key: string; name: string; joinedAt: string; leftAt: string | null }

interface ErrorInfo { revoked?: boolean; retryAfter?: number; transient?: boolean }
export class ProviderError extends Error {
  /** الربط نفسه انتهى أو سُحب */
  readonly revoked: boolean;
  /** ثوانٍ يطلب المزوّد انتظارها */
  readonly retryAfter?: number;
  /** عطل مؤقت: انقطاع أو ضغط أو تأخر، فتفيد إعادة المحاولة */
  readonly transient: boolean;
  /** status صفر: لم يصل جواب */
  constructor(readonly status: number, message: string, o: ErrorInfo = {}) {
    super(message);
    this.revoked = !!o.revoked;
    this.retryAfter = o.retryAfter;
    this.transient = o.transient ?? (!this.revoked && (status === 0 || status === 408 || status === 429 || status >= 500));
  }
}

/**
 * منصة اجتماعات. إضافة منصة أخرى: صنف يحقق هذه الواجهة، ثم سطر في السجل providers/index.ts.
 * كل صنف مستقل عن غيره، ولا يعرف شيئاً عن الحصص ولا عن قاعدة البيانات.
 */
export interface MeetingProvider {
  readonly id: Provider;
  readonly name: string;
  readonly configured: boolean;
  authorizeUrl(state: string): string;
  exchange(code: string): Promise<Tokens>;
  refresh(refreshToken: string): Promise<Tokens>;
  revoke(token: string): Promise<void>;
  identity(t: Tokens): Promise<Identity>;
  /** key: مفتاح الطلب. resumed: سبق إرساله بلا جواب مؤكد، فيُبحث عن اجتماعه قبل إنشاء غيره */
  create(token: string, s: Slot, o: { key: string; resumed: boolean }): Promise<Created>;
  /** null: حُذف عند المزوّد */
  find(token: string, r: Ref): Promise<{ joinUrl: string; startsAt: Date | null } | null>;
  move(token: string, r: Ref, s: Slot): Promise<void>;
  remove(token: string, r: Ref): Promise<void>;
  /** رابط دخول المعلم مضيفاً */
  hostUrl(token: string, r: Ref): Promise<string>;
  /** من حضر ومتى. null: لم يُسجَّل اجتماع بعد. فارغة: لا يتيحها المزوّد */
  presence(token: string, r: Ref, scope: string | null): Promise<Presence[] | null>;
}
