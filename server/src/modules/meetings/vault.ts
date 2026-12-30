import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from 'node:crypto';

/** مفاتيح الحسابات المرتبطة تُحفظ مشفّرة. المفتاح مشتق من سر الخادم، فلا تفيد نسخة قاعدة البيانات وحدها */
const key = (use: string) => Buffer.from(hkdfSync('sha256', process.env.JWT_SECRET!, 'harf', use, 32));

export function seal(text: string) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key('meeting-tokens'), iv), body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url')}`;
}
/** null إن تغيّر سر الخادم أو تلف النص: يُعاد ربط الحساب */
export function open(sealed: string | null): string | null {
  if (!sealed?.startsWith('v1.')) return null;
  try {
    const b = Buffer.from(sealed.slice(3), 'base64url'), d = createDecipheriv('aes-256-gcm', key('meeting-tokens'), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

/** حالة الربط: موقّعة ولمدة قصيرة، ولصاحب الجلسة نفسه */
export function signState(v: object) {
  const body = Buffer.from(JSON.stringify(v)).toString('base64url');
  return `${body}.${createHmac('sha256', key('meeting-state')).update(body).digest('base64url')}`;
}
export function readState<T>(s: string): T | null {
  const [body, sig] = s.split('.');
  if (!body || !sig) return null;
  const want = createHmac('sha256', key('meeting-state')).update(body).digest(), got = Buffer.from(sig, 'base64url');
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as T;
  } catch {
    return null;
  }
}
