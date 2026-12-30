import { call, env, isoTime, oauth, post, redirectUri } from './http';
import { Created, Identity, MeetingProvider, Presence, ProviderError, Ref, Slot, Tokens } from './types';

/** أضيق صلاحية تكفي: أحداث التقاويم التي يملكها المستخدم. لا بريد ولا ملفات ولا جهات اتصال */
const SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';
const ENOUGH = [SCOPE, 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar'];
const CALENDAR = 'primary';
const TRIES = 5;

interface Event {
  id: string; status?: string; hangoutLink?: string; start?: { dateTime?: string };
  conferenceData?: { conferenceId?: string; entryPoints?: { entryPointType: string; uri: string }[]; createRequest?: { status?: { statusCode?: 'pending' | 'success' | 'failure' } } };
}
const link = (e: Event) => e.hangoutLink ?? e.conferenceData?.entryPoints?.find((x) => x.entryPointType === 'video')?.uri ?? null;
const gone = (e: unknown) => e instanceof ProviderError && (e.status === 404 || e.status === 410);

/** Google Meet من حدث في تقويم صاحب الحساب. بلا مدعوين: لا يخرج من المنصة اسم طفل ولا بريد أحد */
export class GoogleProvider implements MeetingProvider {
  readonly id = 'GOOGLE' as const;
  readonly name = 'Google Meet';
  private get client() { return { client_id: env('GOOGLE_OAUTH_CLIENT_ID'), client_secret: env('GOOGLE_OAUTH_CLIENT_SECRET') }; }
  get configured() { return !!(this.client.client_id && this.client.client_secret); }
  private get tokenUrl() { return env('GOOGLE_TOKEN_URL') || 'https://oauth2.googleapis.com/token'; }
  private events(calendar: string | null, id = '') { return `${env('GOOGLE_CALENDAR_URL') || 'https://www.googleapis.com/calendar/v3'}/calendars/${encodeURIComponent(calendar ?? CALENDAR)}/events${id && `/${encodeURIComponent(id)}`}`; }

  authorizeUrl(state: string) {
    // offline و consent: بهما وحدهما يعيد Google مفتاح تجديد في كل ربط
    return `${env('GOOGLE_AUTHORIZE_URL') || 'https://accounts.google.com/o/oauth2/v2/auth'}?${new URLSearchParams({ response_type: 'code', client_id: this.client.client_id, redirect_uri: redirectUri(), state, scope: `openid email ${SCOPE}`, access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'false' })}`;
  }
  exchange(code: string) { return oauth(this.tokenUrl, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(), ...this.client }); }
  refresh(refreshToken: string) { return oauth(this.tokenUrl, { grant_type: 'refresh_token', refresh_token: refreshToken, ...this.client }); }
  revoke(token: string) { return post(env('GOOGLE_REVOKE_URL') || 'https://oauth2.googleapis.com/revoke', { token }); }
  async identity(t: Tokens): Promise<Identity> {
    // Google يتيح للمستخدم رفض صلاحية دون أخرى
    if (t.scope && !t.scope.split(' ').some((s) => ENOUGH.includes(s))) throw new ProviderError(403, 'scope');
    const u = await call<{ sub: string; email: string; name?: string }>(t.accessToken, 'GET', env('GOOGLE_USERINFO_URL') || 'https://openidconnect.googleapis.com/v1/userinfo');
    return { externalId: u.sub, email: u.email, name: u.name ?? null, planType: null, maxMinutes: null };
  }

  private when = (s: Slot) => ({ summary: s.topic, start: { dateTime: isoTime(s.startsAt), timeZone: 'UTC' }, end: { dateTime: isoTime(s.endsAt), timeZone: 'UTC' } });
  private request = (requestId: string) => ({ conferenceData: { createRequest: { requestId, conferenceSolutionKey: { type: 'hangoutsMeet' } } } });

  /** رقم الحدث هو مفتاح الطلب نفسه: إرساله مرتين يعيد 409 بدل حدث ثانٍ، فنأخذ الحدث الموجود */
  async create(token: string, s: Slot, o: { key: string }): Promise<Created> {
    let e: Event;
    try {
      e = await call<Event>(token, 'POST', `${this.events(null)}?conferenceDataVersion=1&sendUpdates=none`, {
        id: o.key, ...this.when(s), ...this.request(o.key), visibility: 'private', reminders: { useDefault: false }, guestsCanInviteOthers: false, guestsCanModify: false, guestsCanSeeOtherGuests: false, extendedProperties: { private: { harf: o.key } },
      });
    } catch (x) {
      if (!(x instanceof ProviderError) || x.status !== 409) throw x;
      e = await call<Event>(token, 'GET', this.events(null, o.key));
      // حُذف من التقويم: الرقم نفسه لا يُستعمل مرة أخرى
      if (e.status === 'cancelled') throw new ProviderError(409, 'stale-key');
      // الموعد قد يكون تغيّر منذ المحاولة السابقة
      if (e.start?.dateTime && +new Date(e.start.dateTime) !== +s.startsAt) e = await call<Event>(token, 'PATCH', `${this.events(null, o.key)}?conferenceDataVersion=1&sendUpdates=none`, this.when(s));
    }
    e = await this.settled(token, e, o.key);
    const url = link(e)!;
    return { externalId: e.conferenceData?.conferenceId ?? new URL(url).pathname.slice(1), uuid: null, eventId: e.id, calendarId: CALENDAR, joinUrl: url, password: null, metadata: { eventStatus: e.status ?? null } };
  }

  /** الحدث وحده ليس اجتماعاً. ننتظر رابط Meet، ونطلب غرفة جديدة مرة واحدة إن فشلت الأولى */
  private async settled(token: string, e: Event, key: string): Promise<Event> {
    const wait = Number(env('GOOGLE_CONFERENCE_WAIT_MS')) || 1000;
    let asked = false;
    for (let i = 0; i < TRIES; i++) {
      if (link(e)) return e;
      if (e.conferenceData?.createRequest?.status?.statusCode !== 'pending') {
        if (asked) throw new ProviderError(502, 'conference-failed');
        asked = true;
        e = await call<Event>(token, 'PATCH', `${this.events(null, key)}?conferenceDataVersion=1&sendUpdates=none`, this.request(`${key}-${Date.now().toString(36)}`));
        if (link(e)) return e;
      }
      await new Promise((r) => setTimeout(r, wait));
      e = await call<Event>(token, 'GET', this.events(null, key));
    }
    if (link(e)) return e;
    throw new ProviderError(502, 'conference-pending');
  }

  async find(token: string, r: Ref) {
    // غرفة قديمة بلا حدث: رابطها دائم
    if (!r.eventId) return { joinUrl: r.joinUrl, startsAt: null };
    try {
      const e = await call<Event>(token, 'GET', this.events(r.calendarId, r.eventId)), url = link(e);
      return e.status === 'cancelled' || !url ? null : { joinUrl: url, startsAt: e.start?.dateTime ? new Date(e.start.dateTime) : null };
    } catch (x) {
      if (gone(x)) return null;
      throw x;
    }
  }
  async move(token: string, r: Ref, s: Slot) {
    if (!r.eventId) return;
    const e = await call<Event>(token, 'PATCH', `${this.events(r.calendarId, r.eventId)}?sendUpdates=none`, this.when(s));
    // التعديل ينجح أحياناً على حدث محذوف
    if (e.status === 'cancelled') throw new ProviderError(410, 'event cancelled');
  }
  async remove(token: string, r: Ref) {
    if (r.eventId) await call<void>(token, 'DELETE', `${this.events(r.calendarId, r.eventId)}?sendUpdates=none`);
  }
  /** يدخل المعلم بالرابط نفسه من حسابه المالك */
  async hostUrl(_: string, r: Ref) { return r.joinUrl; }

  /** قائمة الحضور تحتاج إلى صلاحية أوسع لا نطلبها. تُقرأ فقط إن كانت ممنوحة من قبل */
  async presence(token: string, r: Ref, scope: string | null): Promise<Presence[] | null> {
    if (!scope?.includes('/auth/meetings.space')) return [];
    const base = env('MEET_API_URL') || 'https://meet.googleapis.com/v2', out: Presence[] = [];
    type P = { name: string; signedinUser?: { displayName?: string }; anonymousUser?: { displayName?: string }; phoneUser?: { displayName?: string } };
    const filter = r.externalId.startsWith('spaces/') ? `space.name = "${r.externalId}"` : `space.meeting_code = "${r.externalId}"`;
    const records = (await call<{ conferenceRecords?: { name: string; endTime?: string }[] }>(token, 'GET', `${base}/conferenceRecords?${new URLSearchParams({ filter })}`)).conferenceRecords ?? [];
    if (!records.length || records.some((x) => !x.endTime)) return null;
    for (const c of records)
      for (const x of (await call<{ participants?: P[] }>(token, 'GET', `${base}/${c.name}/participants?pageSize=250`)).participants ?? [])
        for (const s of (await call<{ participantSessions?: { startTime: string; endTime?: string }[] }>(token, 'GET', `${base}/${x.name}/participantSessions?pageSize=250`)).participantSessions ?? [])
          out.push({ key: x.name, name: (x.signedinUser ?? x.anonymousUser ?? x.phoneUser)?.displayName?.slice(0, 100) ?? '', joinedAt: s.startTime, leftAt: s.endTime ?? null });
    return out;
  }
}
