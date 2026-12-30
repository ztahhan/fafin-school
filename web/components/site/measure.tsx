'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useLang, useT } from '@/lib/lang';
import { CONSENT_KEY, track } from '@/lib/measure';
import { stripLang } from '@/lib/site-paths';
import Link from './link';

type W = Window & { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void };

/** قياس زيارات الموقع العام فقط، وبعد موافقة الزائر. لا يعمل في صفحة الدخول ولا اللوحات ولا صفحات الشهادات */
export function Measure({ id }: { id: string }) {
  const t = useT(), lang = useLang(), path = stripLang(usePathname());
  const [state, setState] = useState<'yes' | 'no' | 'ask' | null>(null);
  const off = path.startsWith('/verify');

  useEffect(() => {
    let v: string | null = null;
    try { v = localStorage.getItem(CONSENT_KEY); } catch {}
    setState(v === 'yes' || v === 'no' ? v : 'ask');
  }, []);
  const choose = (v: 'yes' | 'no') => {
    try { localStorage.setItem(CONSENT_KEY, v); } catch {}
    setState(v);
  };

  useEffect(() => {
    if (state !== 'yes' || off) return;
    const w = window as W;
    if (!w.gtag) {
      w.dataLayer = [];
      // gtag يقرأ arguments نفسها لا مصفوفة
      w.gtag = function () { w.dataLayer!.push(arguments); }; // eslint-disable-line prefer-rest-params
      w.gtag('js', new Date());
      w.gtag('config', id, { send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
      const s = document.createElement('script');
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
      document.head.appendChild(s);
    }
    // من الرابط تبقى مصادر الحملات وحدها: لا رقم صف ولا رمز دعوة
    const keep = new URLSearchParams([...new URLSearchParams(window.location.search)].filter(([k]) => k.startsWith('utm_'))).toString();
    w.gtag('set', { page_location: window.location.origin + window.location.pathname + (keep && `?${keep}`), page_title: document.title, language: lang });
    track('page_view');
    const [, area, slug] = path.split('/');
    if (path === '/') track('view_home');
    else if (area === 'grades' || area === 'stages') track('view_grade', { item: slug });
    else if (area === 'subjects') track('view_subject', { item: slug });
    else if (area === 'blog' && slug) track('view_article', { item: slug });
  }, [state, path, off, id, lang]);

  useEffect(() => {
    if (state !== 'yes' || off) return;
    const click = (e: MouseEvent) => {
      const href = (e.target as Element | null)?.closest?.('a')?.getAttribute('href');
      if (!href) return;
      // المشاركة ليست رسالة إلينا
      if (href.includes('wa.me/?')) track('share', { method: 'whatsapp' });
      else if (href.includes('/sharer/')) track('share', { method: 'facebook' });
      else if (/^\/worksheets\/.+\.pdf$/.test(href)) track('download_worksheet', { item: href.slice(12, -4) });
      else if (href.includes('wa.me/')) track('click_whatsapp');
      else if (href.startsWith('mailto:')) track('click_email');
      else if (href.startsWith('tel:')) track('click_phone');
      else if (href.includes('play.google.com')) track('click_app');
      else if (/^\/(en\/)?join(\?|$)/.test(href)) track('click_register');
      else if (/facebook|instagram|youtube|tiktok/.test(href)) track('click_social', { network: new URL(href).hostname.replace('www.', '') });
    };
    const sent = (e: Event) => track((e as CustomEvent<string>).detail);
    document.addEventListener('click', click);
    window.addEventListener('harf:sent', sent);
    return () => { document.removeEventListener('click', click); window.removeEventListener('harf:sent', sent); };
  }, [state, off]);

  if (state !== 'ask' || off) return null;
  return (
    <div role="region" aria-label={t('قياس الزيارات')} className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-2xl rounded-3xl bg-ink p-5 text-white shadow-2xl sm:flex sm:items-center sm:gap-5">
      <p className="leading-relaxed">{t('هل تسمح لنا بعدّ زيارات صفحات الموقع عبر Google Analytics لنحسّنها؟ لا يشمل ذلك حسابك ولا بيانات طفلك.')} <Link href="/privacy" className="underline underline-offset-4">{t('التفاصيل')}</Link></p>
      <div className="mt-4 flex shrink-0 gap-2 sm:mt-0">
        <button type="button" onClick={() => choose('no')} className="site-btn bg-white text-ink hover:bg-brand-50">{t('لا')}</button>
        <button type="button" onClick={() => choose('yes')} className="site-btn bg-white text-ink hover:bg-brand-50">{t('نعم')}</button>
      </div>
    </div>
  );
}
