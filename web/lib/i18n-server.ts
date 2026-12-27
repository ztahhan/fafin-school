import { cookies } from 'next/headers';
import { Lang, LANG_COOKIE, T, translate } from './i18n';

export async function getLang(): Promise<Lang> {
  return (await cookies()).get(LANG_COOKIE)?.value === 'en' ? 'en' : 'ar';
}
export async function getT(): Promise<T> {
  const lang = await getLang();
  return (key, ...args) => translate(lang, key, ...args);
}
