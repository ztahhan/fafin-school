'use client';
import { createContext, ReactNode, useContext } from 'react';
import { usePathname } from 'next/navigation';
import { Languages } from 'lucide-react';
import { Lang, LANG_COOKIE, T, translate } from './i18n';
import { langHref } from './site-paths';

const LangContext = createContext<Lang>('ar');
export const LangProvider = ({ lang, children }: { lang: Lang; children: ReactNode }) => <LangContext.Provider value={lang}>{children}</LangContext.Provider>;
export const useLang = () => useContext(LangContext);
export function useT(): T {
  const lang = useLang();
  return (key, ...args) => translate(lang, key, ...args);
}

/** يحفظ اللغة سنة ثم يعيد تحميل الصفحة: كل النصوص والاتجاه يتبدلان معاً */
export function LangSwitch({ className }: { className: string }) {
  const lang = useLang();
  const next: Lang = lang === 'en' ? 'ar' : 'en';
  const href = langHref(usePathname(), next);
  const save = () => void (document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`);
  const look = `inline-flex items-center gap-1.5 whitespace-nowrap ${className}`, label = <><Languages className="h-4 w-4" aria-hidden /> {next === 'en' ? 'English' : 'العربية'}</>;
  // الموقع العام له رابط لكل لغة
  if (href) return <a href={href} hrefLang={next} lang={next} className={look} onClick={(e) => { save(); e.currentTarget.href = href + window.location.search; }}>{label}</a>;
  const change = () => {
    save();
    window.location.reload();
  };
  return (
    <button type="button" onClick={change} lang={next} className={look} aria-label={next === 'en' ? 'Switch to English' : 'التبديل إلى العربية'}>
      {label}
    </button>
  );
}
