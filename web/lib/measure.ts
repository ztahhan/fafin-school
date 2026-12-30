/** رقم قياس Google Analytics للموقع العام (ليس سراً). يعمل على الخادم الحي وحده. فارغ = لا قياس ولا شريط موافقة */
export const GA_ID = process.env.GA_ID ?? (process.env.RENDER ? 'G-FL52J5NHCX' : '');
export const CONSENT_KEY = 'harf_measure';

/** يسجّل حدثاً إن وافق الزائر. لا تمرّر أبداً اسماً أو رقماً أو عمراً */
export function track(name: string, params: Record<string, string> = {}) {
  const w = window as unknown as { gtag?: (...a: unknown[]) => void };
  w.gtag?.('event', name, params);
}
