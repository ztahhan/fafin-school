import { randomInt } from 'node:crypto';

export type Provider = 'GOOGLE' | 'ZOOM';
export const PROVIDERS: Provider[] = ['GOOGLE', 'ZOOM'];
export const PROVIDER_NAMES: Record<Provider, string> = { GOOGLE: 'Google Meet', ZOOM: 'Zoom' };
/** حد الاجتماع في حساب زوم المجاني كما في توثيق زوم. يعدّله المدير لكل حساب */
export const ZOOM_BASIC_MINUTES = 40;

export interface Tokens { accessToken: string; refreshToken: string | null; expiresAt: Date; scope: string | null }
export interface Identity { externalId: string; email: string; name: string | null; planType: string | null; maxMinutes: number | null }
export interface Slot { topic: string; startsAt: Date; endsAt: Date; maxMinutes: number | null }
export interface Created { externalId: string; joinUrl: string; password: string | null }
export interface Presence { key: string; name: string; joinedAt: string; leftAt: string | null }

export class ProviderError extends Error {
  constructor(readonly status: number, message: string, /** الربط نفسه انتهى أو سُحب */ readonly revoked = false) { super(message); }
}

const env = (k: string) => process.env[k]?.trim() || '';
const conf = (p: Provider) =>
  p === 'GOOGLE'
    ? { id: env('GOOGLE_OAUTH_CLIENT_ID'), secret: env('GOOGLE_OAUTH_CLIENT_SECRET'), authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: env('GOOGLE_TOKEN_URL') || 'https://oauth2.googleapis.com/token', revoke: env('GOOGLE_REVOKE_URL') || 'https://oauth2.googleapis.com/revoke' }
    : { id: env('ZOOM_OAUTH_CLIENT_ID'), secret: env('ZOOM_OAUTH_CLIENT_SECRET'), authorize: 'https://zoom.us/oauth/authorize', token: env('ZOOM_USER_TOKEN_URL') || 'https://zoom.us/oauth/token', revoke: env('ZOOM_USER_REVOKE_URL') || 'https://zoom.us/oauth/revoke' };
export const configured = (p: Provider) => !!(conf(p).id && conf(p).secret);
export const redirectUri = () => `${process.env.PUBLIC_URL || 'https://harfp.online'}/meetings/callback`;

const MEET_SCOPE = 'https://www.googleapis.com/auth/meetings.space.created';
const MEET = () => env('MEET_API_URL') || 'https://meet.googleapis.com/v2';
const ZOOM = () => env('ZOOM_API_URL') || 'https://api.zoom.us/v2';

export function authorizeUrl(p: Provider, state: string) {
  const c = conf(p), q = new URLSearchParams({ response_type: 'code', client_id: c.id, redirect_uri: redirectUri(), state });
  // offline و consent: بهما وحدهما يعيد Google مفتاح تجديد في كل ربط
  if (p === 'GOOGLE') Object.entries({ scope: `openid email profile ${MEET_SCOPE}`, access_type: 'offline', prompt: 'consent select_account', include_granted_scopes: 'false' }).forEach(([k, v]) => q.set(k, v));
  return `${c.authorize}?${q}`;
}

async function tokenCall(p: Provider, body: Record<string, string>): Promise<Tokens> {
  const c = conf(p), headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (p === 'ZOOM') headers.Authorization = `Basic ${Buffer.from(`${c.id}:${c.secret}`).toString('base64')}`;
  else Object.assign(body, { client_id: c.id, client_secret: c.secret });
  const r = await fetch(c.token, { method: 'POST', headers, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(10_000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string; reason?: string };
  // لا يُسجَّل جواب المزوّد كاملاً: قد يحوي مفاتيح
  if (!r.ok || !j.access_token) throw new ProviderError(r.status, `oauth ${r.status} ${j.error ?? ''}`, r.status === 400 || r.status === 401);
  return { accessToken: j.access_token, refreshToken: j.refresh_token ?? null, expiresAt: new Date(Date.now() + ((j.expires_in ?? 3600) - 60) * 1000), scope: j.scope ?? null };
}
export const exchange = (p: Provider, code: string) => tokenCall(p, { grant_type: 'authorization_code', code, redirect_uri: redirectUri() });
export const refresh = (p: Provider, refreshToken: string) => tokenCall(p, { grant_type: 'refresh_token', refresh_token: refreshToken });
export async function revoke(p: Provider, token: string) {
  const c = conf(p);
  const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded', ...(p === 'ZOOM' ? { Authorization: `Basic ${Buffer.from(`${c.id}:${c.secret}`).toString('base64')}` } : {}) };
  await fetch(c.revoke, { method: 'POST', headers, body: new URLSearchParams({ token }).toString(), signal: AbortSignal.timeout(10_000) });
}

export async function api<T>(token: string, method: string, url: string, body?: object): Promise<T> {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { message?: string; error?: { message?: string } };
    throw new ProviderError(r.status, `${method} ${new URL(url).pathname.replace(/\d{6,}/, ':id')} ${r.status} ${j.message ?? j.error?.message ?? ''}`);
  }
  return (r.status === 204 ? undefined : await r.json()) as T;
}

export async function identity(p: Provider, t: Tokens): Promise<Identity> {
  if (p === 'GOOGLE') {
    // Google يتيح للمستخدم رفض صلاحية دون أخرى
    if (t.scope && !t.scope.split(' ').includes(MEET_SCOPE)) throw new ProviderError(403, 'scope');
    const u = await api<{ sub: string; email: string; name?: string }>(t.accessToken, 'GET', env('GOOGLE_USERINFO_URL') || 'https://openidconnect.googleapis.com/v1/userinfo');
    return { externalId: u.sub, email: u.email, name: u.name ?? null, planType: null, maxMinutes: null };
  }
  const u = await api<{ id: string; email: string; display_name?: string; first_name?: string; type?: number }>(t.accessToken, 'GET', `${ZOOM()}/users/me`);
  return { externalId: u.id, email: u.email, name: u.display_name ?? u.first_name ?? null, planType: u.type === 1 ? 'BASIC' : u.type === 2 ? 'LICENSED' : null, maxMinutes: u.type === 2 ? null : ZOOM_BASIC_MINUTES };
}

const zoomTimes = (s: Slot) => {
  const m = Math.max(1, Math.round((+s.endsAt - +s.startsAt) / 60_000));
  return { start_time: s.startsAt.toISOString().replace(/\.\d+Z$/, 'Z'), timezone: 'UTC', duration: s.maxMinutes ? Math.min(m, s.maxMinutes) : m };
};
export async function createMeeting(p: Provider, token: string, s: Slot): Promise<Created> {
  if (p === 'GOOGLE') {
    // TRUSTED: من ليس من المؤسسة يطرق الباب، فيقبله المعلم
    const g = await api<{ name: string; meetingUri: string }>(token, 'POST', `${MEET()}/spaces`, { config: { accessType: 'TRUSTED', entryPointAccess: 'ALL' } });
    return { externalId: g.name, joinUrl: g.meetingUri, password: null };
  }
  const z = await api<{ id: number; join_url: string; password?: string }>(token, 'POST', `${ZOOM()}/users/me/meetings`, {
    topic: s.topic, type: 2, ...zoomTimes(s), password: String(randomInt(100_000, 1_000_000)),
    settings: { waiting_room: true, join_before_host: false, auto_recording: 'none', mute_upon_entry: true, participant_video: false },
  });
  return { externalId: String(z.id), joinUrl: z.join_url, password: z.password ?? null };
}
/** غرفة Google بلا موعد، فلا يلزمها تعديل */
export const moveMeeting = (p: Provider, token: string, id: string, s: Slot) => (p === 'GOOGLE' ? Promise.resolve() : api<void>(token, 'PATCH', `${ZOOM()}/meetings/${id}`, { topic: s.topic, ...zoomTimes(s) }));
/** لا يتيح Google حذف الغرفة: نُنهي الاجتماع الجاري فيها فقط */
export const deleteMeeting = (p: Provider, token: string, id: string) => (p === 'GOOGLE' ? api<unknown>(token, 'POST', `${MEET()}/${id}:endActiveConference`, {}).then(() => undefined) : api<void>(token, 'DELETE', `${ZOOM()}/meetings/${id}`));
/** رابط المضيف في زوم قصير العمر فيُطلب كل مرة. في Google يدخل المعلم بالرابط نفسه من حسابه المالك */
export const hostUrl = async (p: Provider, token: string, m: Created) => (p === 'GOOGLE' ? m.joinUrl : (await api<{ start_url: string }>(token, 'GET', `${ZOOM()}/meetings/${m.externalId}`)).start_url);

/** من حضر ومتى كما سجله المزوّد. null: لم يسجل اجتماعاً بعد. يرمي خطأ إن كانت الخدمة غير متاحة للحساب */
export async function presence(p: Provider, token: string, id: string): Promise<Presence[] | null> {
  const out: Presence[] = [];
  if (p === 'ZOOM') {
    const r = await api<{ participants?: { id?: string; user_id?: string; name?: string; join_time: string; leave_time?: string }[] }>(token, 'GET', `${ZOOM()}/past_meetings/${id}/participants?page_size=100`);
    for (const x of r.participants ?? []) out.push({ key: x.id || x.user_id || x.name || '', name: (x.name ?? '').slice(0, 100), joinedAt: x.join_time, leftAt: x.leave_time ?? null });
    return out;
  }
  type P = { name: string; signedinUser?: { displayName?: string }; anonymousUser?: { displayName?: string }; phoneUser?: { displayName?: string } };
  const records = (await api<{ conferenceRecords?: { name: string; endTime?: string }[] }>(token, 'GET', `${MEET()}/conferenceRecords?${new URLSearchParams({ filter: `space.name = "${id}"` })}`)).conferenceRecords ?? [];
  if (!records.length || records.some((r) => !r.endTime)) return null;
  for (const r of records)
    for (const x of (await api<{ participants?: P[] }>(token, 'GET', `${MEET()}/${r.name}/participants?pageSize=250`)).participants ?? [])
      for (const s of (await api<{ participantSessions?: { startTime: string; endTime?: string }[] }>(token, 'GET', `${MEET()}/${x.name}/participantSessions?pageSize=250`)).participantSessions ?? [])
        out.push({ key: x.name, name: (x.signedinUser ?? x.anonymousUser ?? x.phoneUser)?.displayName?.slice(0, 100) ?? '', joinedAt: s.startTime, leftAt: s.endTime ?? null });
  return out;
}
