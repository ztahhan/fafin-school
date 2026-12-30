'use client';
import { useT } from '@/lib/lang';
import { CONSENT_KEY } from '@/lib/measure';

/** يعيد شريط السؤال، ويمحو ملفات القياس السابقة */
export function MeasureChoice() {
  const t = useT();
  const reset = () => {
    localStorage.removeItem(CONSENT_KEY);
    for (const c of document.cookie.split('; ')) if (c.startsWith('_ga')) for (const d of ['', `; domain=.${location.hostname}`]) document.cookie = `${c.split('=')[0]}=; path=/; max-age=0${d}`;
    location.reload();
  };
  return <button type="button" onClick={reset} className="site-btn mt-8 bg-brand-50 text-ink hover:bg-brand-100">{t('غيّر اختيار قياس الزيارات')}</button>;
}
