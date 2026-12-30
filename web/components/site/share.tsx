'use client';
import { useState } from 'react';
import { Check, Copy, Facebook, MessageCircle } from 'lucide-react';
import { useT } from '@/lib/lang';
import { track } from '@/lib/measure';

/** أزرار المشاركة. تفتح تطبيق الزائر برابط الصفحة، ولا تحمّل شيئاً من فيسبوك أو واتساب داخل الموقع */
export function Share({ url, title, label }: { url: string; title: string; label?: string }) {
  const t = useT(), [done, setDone] = useState(false);
  const from = (s: string) => `${url}?utm_source=${s}&utm_medium=share`;
  const copy = () => navigator.clipboard.writeText(url).then(() => { setDone(true); track('share', { method: 'copy' }); setTimeout(() => setDone(false), 2500); }, () => window.prompt(t('انسخ الرابط'), url));
  const look = 'site-btn gap-2 bg-brand-50 text-ink hover:bg-brand-100';
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="font-medium">{label ?? t('شاركها مع من تفيده')}</p>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${from('whatsapp')}`)}`} target="_blank" rel="noopener noreferrer" className="site-btn gap-2 bg-[#25D366] text-ink hover:bg-[#1fc05b]"><MessageCircle className="h-5 w-5" aria-hidden /> {t('واتساب')}</a>
      <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(from('facebook'))}`} target="_blank" rel="noopener noreferrer" className={look}><Facebook className="h-5 w-5" aria-hidden /> {t('فيسبوك')}</a>
      <button type="button" onClick={copy} className={look} aria-live="polite">{done ? <Check className="h-5 w-5" aria-hidden /> : <Copy className="h-5 w-5" aria-hidden />} {done ? t('نُسخ الرابط') : t('نسخ الرابط')}</button>
    </div>
  );
}
