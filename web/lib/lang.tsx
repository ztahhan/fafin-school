'use client';
import { createContext, ReactNode, useContext } from 'react';
import { Languages } from 'lucide-react';
import { Lang, LANG_COOKIE, T, translate } from './i18n';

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
  const change = () => {
    document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    window.location.reload();
  };
  return (
    <button type="button" onClick={change} lang={next} className={`inline-flex items-center gap-1.5 whitespace-nowrap ${className}`} aria-label={next === 'en' ? 'Switch to English' : 'التبديل إلى العربية'}>
      <Languages className="h-4 w-4" aria-hidden /> {next === 'en' ? 'English' : 'العربية'}
    </button>
  );
}
