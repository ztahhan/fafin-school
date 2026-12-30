/** صفحات الموقع العام. لغتها من الرابط وحده: العربية في «/…» والإنجليزية في «/en/…» */
const PAGES = ['', 'about', 'contact', 'faq', 'teachers', 'stages', 'grades', 'subjects', 'blog', 'worksheets', 'abroad', 'join', 'teach', 'programs', 'privacy', 'terms', 'delete-account', 'verify'];
export const isSitePath = (path: string) => PAGES.includes(path.split('/')[1] ?? '');
/** مقالات المدونة تُكتب بالعربية، فلا نسخة إنجليزية لها */
export const arabicOnly = (path: string) => path === '/blog' || path.startsWith('/blog/');
export const stripLang = (path: string) => path.replace(/^\/en(?=\/|$)/, '') || '/';

/** رابط داخلي بلغة الصفحة. ما ليس من الموقع العام (الدخول واللوحات) لا يتغير */
export function siteHref(lang: 'ar' | 'en', href: string) {
  if (lang !== 'en' || !href.startsWith('/')) return href;
  const [, path, rest] = /^([^?#]*)(.*)$/.exec(href)!;
  return !isSitePath(path) || arabicOnly(path) ? href : `/en${path === '/' ? '' : path}${rest}`;
}

/** الصفحة نفسها باللغة الأخرى، أو null خارج الموقع العام */
export function langHref(pathname: string, to: 'ar' | 'en') {
  const path = stripLang(pathname);
  return !isSitePath(path) ? null : to === 'ar' ? path : siteHref('en', arabicOnly(path) ? '/' : path);
}
