'use client';
import { MessageCircle, PhoneCall } from 'lucide-react';
import { ReactNode, useState } from 'react';
import Link from '@/components/site/link';
import { useLang, useT } from '@/lib/lang';
import { NuqtaFace } from './letter-play';

/** علامة استفهام تنقصها نقطتها: تقفز «نقطة» إلى مكانها حين يختار الزائر مادة، ويحمل زر التواصل اختياره */
export function PriceAsk({ subjects, whatsapp, email, children }: { subjects: { id: string; name: string }[]; whatsapp?: string; email: string | null; children: ReactNode }) {
  const t = useT(), lang = useLang(), [picked, setPicked] = useState<string[]>([]);
  const names = subjects.filter((s) => picked.includes(s.id)).map((s) => s.name), ready = !subjects.length || names.length > 0;
  const text = names.length ? t('مرحباً، أريد معرفة أسعار: {0}', names.join(lang === 'en' ? ', ' : '، ')) : t('مرحباً، أريد معرفة أسعار منصة حرف التعليمية');
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  // العربية تكتبها مقلوبة، فتبتعد النقطة إلى الجهة الأخرى
  const flip = lang === 'en' ? undefined : 'translate(240 0) scale(-1 1)', rest = lang === 'en' ? 34 : 206;
  return (
    <div className="grid items-center gap-8 rounded-[2.5rem] bg-brand-700 p-7 text-white sm:p-10 md:grid-cols-[15rem_1fr] md:gap-14 lg:grid-cols-[19rem_1fr] lg:p-14">
      <svg viewBox="0 0 240 340" className="mx-auto h-44 w-auto overflow-visible md:h-auto md:w-full" aria-hidden>
        <path d="M58 104 C54 14 196 14 188 108 C184 164 120 156 120 214" transform={flip} fill="none" stroke="var(--color-sun)" strokeWidth="46" strokeLinecap="round" strokeLinejoin="round" />
        <g className="nuqta" style={{ transform: `translate(${ready ? 120 : rest}px, 296px)` }}><NuqtaFace /></g>
      </svg>
      <div>
        <h2 className="site-h2">{t('السعر عندنا يبدأ بسؤال')}</h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed text-brand-50">{t('اختر ما يحتاجه طفلك وراسلنا، فنخبرك بالسعر والعروض المتاحة له.')}</p>
        {!!subjects.length && (
          <div role="group" aria-label={t('المواد التي تهمك')} className="mt-7 flex flex-wrap gap-2.5">
            {subjects.map((s) => (
              <button key={s.id} type="button" aria-pressed={picked.includes(s.id)} onClick={() => toggle(s.id)} className="site-btn bg-white/15 text-white hover:bg-white/25 aria-pressed:bg-white aria-pressed:text-ink">
                {s.name}
              </button>
            ))}
          </div>
        )}
        <div className="mt-8 flex flex-wrap gap-3">
          {whatsapp && <a href={`${whatsapp}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="site-btn site-btn-lg bg-sun text-ink hover:bg-white"><MessageCircle className="me-2 h-5 w-5" aria-hidden /> {t('اسأل عبر واتساب')}</a>}
          <Link href={`/join?ask=prices${picked.length ? `&s=${picked.join(',')}` : ''}`} rel="nofollow" className="site-btn site-btn-lg text-white ring-2 ring-inset ring-white/60 hover:bg-white/10"><PhoneCall className="me-2 h-5 w-5" aria-hidden /> {t('اترك رقمك لنتصل بك')}</Link>
        </div>
        {email && <p className="mt-5 text-brand-50">{t('أو راسلنا على')} <a href={`mailto:${email}?subject=${encodeURIComponent(t('الاستفسار عن الأسعار'))}&body=${encodeURIComponent(text)}`} className="font-semibold text-white underline underline-offset-4"><bdi dir="ltr">{email}</bdi></a></p>}
        {children}
      </div>
    </div>
  );
}
