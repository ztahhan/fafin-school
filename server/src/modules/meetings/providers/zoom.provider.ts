import { randomInt } from 'node:crypto';
import { call, env, isoTime, oauth, post, redirectUri } from './http';
import { Created, Identity, MeetingProvider, Presence, ProviderError, Ref, Security, Slot, Tokens } from './types';

/** حد الاجتماع في حساب زوم المجاني كما في توثيق زوم. يعدّله المدير لكل حساب */
export const ZOOM_BASIC_MINUTES = 40;

export interface ZoomMeetingJson { id: number; uuid?: string; join_url: string; password?: string; start_url: string; status?: string; start_time?: string; agenda?: string }
/** علامة قصيرة في وصف الاجتماع نعرفه بها إن انقطع الاتصال قبل وصول الجواب. لا تحوي بيانات أحد */
export const zoomMark = (key: string) => `HARF ${key.slice(-12)}`;
export const zoomTimes = (s: { startsAt: Date; endsAt: Date; maxMinutes?: number | null }) => {
  const m = Math.max(1, Math.round((+s.endsAt - +s.startsAt) / 60_000));
  return { start_time: isoTime(s.startsAt), timezone: 'UTC', duration: s.maxMinutes ? Math.min(m, s.maxMinutes) : m };
};
/** لا يدخل أحد قبل المعلم، ولا يُسجَّل الاجتماع، مهما كانت الإعدادات */
export const zoomBody = (s: Omit<Slot, 'maxMinutes'> & { maxMinutes?: number | null }, key: string) => ({
  topic: s.topic, type: 2, agenda: zoomMark(key), ...zoomTimes(s), ...(s.security.passcode ? { password: String(randomInt(100_000, 1_000_000)) } : {}),
  settings: { waiting_room: s.security.waitingRoom, join_before_host: false, auto_recording: 'none', mute_upon_entry: s.security.muteOnEntry, participant_video: false, host_video: false },
});
/** اجتماع أُنشئ في محاولة سابقة لم يصل جوابها */
export async function zoomResume(get: <T>(path: string) => Promise<T>, user: string, key: string): Promise<ZoomMeetingJson | null> {
  try {
    const r = await get<{ meetings?: ZoomMeetingJson[] }>(`/users/${user}/meetings?type=scheduled&page_size=300`);
    const m = r.meetings?.find((x) => x.agenda?.startsWith(zoomMark(key)));
    return m ? await get<ZoomMeetingJson>(`/meetings/${m.id}`) : null;
  } catch (e) {
    // بلا صلاحية القائمة لا يُعرف. العطل المؤقت يوقف المحاولة حتى لا يتكرر الاجتماع
    if (e instanceof ProviderError && !e.transient && e.status !== 401) return null;
    throw e;
  }
}

/** حساب Zoom مرتبط عبر OAuth، مجاني أو مرخّص */
export class ZoomProvider implements MeetingProvider {
  readonly id = 'ZOOM' as const;
  readonly name = 'Zoom';
  private get basic() { return { Authorization: `Basic ${Buffer.from(`${env('ZOOM_OAUTH_CLIENT_ID')}:${env('ZOOM_OAUTH_CLIENT_SECRET')}`).toString('base64')}` }; }
  get configured() { return !!(env('ZOOM_OAUTH_CLIENT_ID') && env('ZOOM_OAUTH_CLIENT_SECRET')); }
  private get tokenUrl() { return env('ZOOM_USER_TOKEN_URL') || 'https://zoom.us/oauth/token'; }
  private get base() { return env('ZOOM_API_URL') || 'https://api.zoom.us/v2'; }

  authorizeUrl(state: string) { return `${env('ZOOM_AUTHORIZE_URL') || 'https://zoom.us/oauth/authorize'}?${new URLSearchParams({ response_type: 'code', client_id: env('ZOOM_OAUTH_CLIENT_ID'), redirect_uri: redirectUri(), state })}`; }
  exchange(code: string) { return oauth(this.tokenUrl, { grant_type: 'authorization_code', code, redirect_uri: redirectUri() }, this.basic); }
  refresh(refreshToken: string) { return oauth(this.tokenUrl, { grant_type: 'refresh_token', refresh_token: refreshToken }, this.basic); }
  revoke(token: string) { return post(env('ZOOM_USER_REVOKE_URL') || 'https://zoom.us/oauth/revoke', { token }, this.basic); }
  async identity(t: Tokens): Promise<Identity> {
    const u = await call<{ id: string; email: string; display_name?: string; first_name?: string; type?: number }>(t.accessToken, 'GET', `${this.base}/users/me`);
    return { externalId: u.id, email: u.email, name: u.display_name ?? u.first_name ?? null, planType: u.type === 1 ? 'BASIC' : u.type === 2 ? 'LICENSED' : null, maxMinutes: u.type === 2 ? null : ZOOM_BASIC_MINUTES };
  }

  async create(token: string, s: Slot, o: { key: string; resumed: boolean }): Promise<Created> {
    let z = o.resumed ? await zoomResume((path) => call(token, 'GET', this.base + path), 'me', o.key) : null;
    if (z?.start_time && +new Date(z.start_time) !== +s.startsAt) await call<void>(token, 'PATCH', `${this.base}/meetings/${z.id}`, zoomTimes(s));
    z ??= await call<ZoomMeetingJson>(token, 'POST', `${this.base}/users/me/meetings`, zoomBody(s, o.key));
    if (!z.join_url) throw new ProviderError(502, 'no join url');
    return { externalId: String(z.id), uuid: z.uuid ?? null, eventId: null, calendarId: null, joinUrl: z.join_url, password: z.password ?? null, metadata: { duration: zoomTimes(s).duration, waitingRoom: s.security.waitingRoom } };
  }
  async find(token: string, r: Ref) {
    try {
      const z = await call<ZoomMeetingJson>(token, 'GET', `${this.base}/meetings/${r.externalId}`);
      return { joinUrl: z.join_url ?? r.joinUrl, startsAt: z.start_time ? new Date(z.start_time) : null };
    } catch (e) {
      if (e instanceof ProviderError && e.status === 404) return null;
      throw e;
    }
  }
  move(token: string, r: Ref, s: Slot) { return call<void>(token, 'PATCH', `${this.base}/meetings/${r.externalId}`, { topic: s.topic, ...zoomTimes(s) }); }
  /** مفتاح طلب بدل رقم: يُبحث عن اجتماعه أولاً */
  async remove(token: string, r: Ref) {
    const id = /^\d+$/.test(r.externalId) ? r.externalId : (await zoomResume((path) => call(token, 'GET', this.base + path), 'me', r.externalId))?.id;
    if (id) await call<void>(token, 'DELETE', `${this.base}/meetings/${id}`);
  }
  /** رابط المضيف قصير العمر، فيُطلب كل مرة ولا يُحفظ */
  async hostUrl(token: string, r: Ref) { return (await call<ZoomMeetingJson>(token, 'GET', `${this.base}/meetings/${r.externalId}`)).start_url; }
  async presence(token: string, r: Ref): Promise<Presence[]> {
    const x = await call<{ participants?: { id?: string; user_id?: string; name?: string; join_time: string; leave_time?: string }[] }>(token, 'GET', `${this.base}/past_meetings/${r.externalId}/participants?page_size=100`);
    return (x.participants ?? []).map((p) => ({ key: p.id || p.user_id || p.name || '', name: (p.name ?? '').slice(0, 100), joinedAt: p.join_time, leftAt: p.leave_time ?? null }));
  }
}
