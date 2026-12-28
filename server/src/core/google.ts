import { createSign } from 'node:crypto';

interface Account { client_email: string; private_key: string; project_id: string }
const b64 = (s: string) => Buffer.from(s).toString('base64url');
const cache = new Map<string, { token: string; until: number }>();

/** ملف حساب خدمة Google من متغير بيئة، نصاً أو Base64. null إن لم يُضبط أو كان تالفاً */
export function serviceAccount(env: string): Account | null {
  const raw = process.env[env]?.trim();
  if (!raw) return null;
  try {
    const a = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString()) as Account;
    return a.client_email && a.private_key && a.project_id ? a : null;
  } catch {
    return null;
  }
}

export async function googleToken(a: Account, scope: string): Promise<string> {
  const key = `${a.client_email} ${scope}`, hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.token;
  const now = Math.floor(Date.now() / 1000);
  const head = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iss: a.client_email, scope, aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }))}`;
  const assertion = `${head}.${createSign('RSA-SHA256').update(head).sign(a.private_key, 'base64url')}`;
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(), signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`Google OAuth ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  cache.set(key, { token: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 });
  return j.access_token;
}
