import { cookies, headers } from 'next/headers';
import { Lang, LANG_COOKIE, T, translate } from './i18n';

export async function getLang(): Promise<Lang> {
  // الموقع العام: لغة الرابط (middleware). اللوحات: ما حفظه المستخدم
  const url = (await headers()).get('x-harf-lang');
  if (url === 'ar' || url === 'en') return url;
  return (await cookies()).get(LANG_COOKIE)?.value === 'en' ? 'en' : 'ar';
}
export async function getT(): Promise<T> {
  const lang = await getLang();
  return (key, ...args) => translate(lang, key, ...args);
}
