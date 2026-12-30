import { ProviderError, Tokens } from './types';

export const env = (k: string) => process.env[k]?.trim() || '';
export const redirectUri = () => `${process.env.PUBLIC_URL || 'https://harfp.online'}/meetings/callback`;
export const isoTime = (d: Date) => d.toISOString().replace(/\.\d+Z$/, 'Z');

/** ثوانٍ، أو تاريخ */
export function retryAfter(h: string | null): number | undefined {
  if (!h) return undefined;
  const s = /^\d+$/.test(h) ? Number(h) : Math.ceil((Date.parse(h) - Date.now()) / 1000);
  return s > 0 ? Math.min(s, 86_400) : undefined;
}

/** انقطاع الشبكة أو تجاوز المهلة خطأ مؤقت برقم صفر، لا خطأ مجهول */
async function send(url: string, init: RequestInit) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  } catch (e) {
    throw new ProviderError(0, `${init.method} ${new URL(url).host} ${(e as Error).name}`);
  }
}

export async function call<T>(token: string, method: string, url: string, body?: object): Promise<T> {
  const r = await send(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) {
    const j = (await r.json().catch(() => ({}))) as { message?: string; error?: { message?: string; errors?: { reason?: string }[] } }, reason = j.error?.errors?.[0]?.reason ?? '';
    // Google يعيد حد الطلبات أحياناً برقم 403
    const limited = r.status === 429 || /rateLimitExceeded/i.test(reason);
    throw new ProviderError(limited ? 429 : r.status, `${method} ${new URL(url).pathname.replace(/\d{6,}/, ':id').replace(/\/events\/.+/, '/events/:id')} ${r.status} ${reason} ${j.message ?? j.error?.message ?? ''}`.slice(0, 300), { retryAfter: retryAfter(r.headers.get('retry-after')) });
  }
  const text = await r.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function oauth(url: string, body: Record<string, string>, headers: Record<string, string> = {}): Promise<Tokens> {
  const r = await send(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string };
  // لا يُسجَّل جواب المزوّد كاملاً: قد يحوي مفاتيح. وخطأ مفاتيح الخادم لا يعني أن المستخدم سحب الربط
  if (!r.ok || !j.access_token) throw new ProviderError(r.status, `oauth ${r.status} ${j.error ?? ''}`, { revoked: (r.status === 400 || r.status === 401) && j.error !== 'invalid_client' });
  return { accessToken: j.access_token, refreshToken: j.refresh_token ?? null, expiresAt: new Date(Date.now() + ((j.expires_in ?? 3600) - 60) * 1000), scope: j.scope ?? null };
}
export async function post(url: string, body: Record<string, string>, headers: Record<string, string> = {}) {
  await send(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...headers }, body: new URLSearchParams(body).toString() });
}
