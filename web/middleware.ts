import { NextResponse, type NextRequest } from 'next/server';
import { arabicOnly, isSitePath, stripLang } from '@/lib/site-paths';

/** لغة صفحات الموقع العام من الرابط، وما لا يخص الزوار لا يُفهرس */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl, host = req.headers.get('host') ?? req.nextUrl.host;
  const path = stripLang(pathname), en = path !== pathname, site = isSitePath(path), saved = req.cookies.get('harf_lang')?.value;
  const headers = new Headers(req.headers);
  headers.delete('x-harf-lang');
  const to = (p: string, status: number) => NextResponse.redirect(`${req.headers.get('x-forwarded-proto')?.split(',')[0] ?? req.nextUrl.protocol.replace(':', '')}://${host}${p}${search}`, status);
  let res: NextResponse;
  if (!site) res = NextResponse.next({ request: { headers } });
  else if (en && arabicOnly(path)) return to(path, 308);
  // من اختار الإنجليزية من قبل يبقى عليها
  else if (!en && saved === 'en' && !arabicOnly(path)) return to(`/en${path === '/' ? '' : path}`, 307);
  else {
    headers.set('x-harf-lang', en ? 'en' : 'ar');
    if (en) {
      const url = req.nextUrl.clone();
      url.pathname = path;
      res = NextResponse.rewrite(url, { request: { headers } });
      // صفحة الدخول ورسائل النماذج تقرأ اللغة من هنا
      if (!saved && req.headers.get('sec-fetch-dest') === 'document') res.cookies.set('harf_lang', 'en', { path: '/', maxAge: 31536000, sameSite: 'lax' });
    } else res = NextResponse.next({ request: { headers } });
  }
  // صفحة الشهادة فيها اسم طفل. وعنوان الاستضافة نسخة ثانية من الموقع نفسه
  if (!site || path.startsWith('/verify/') || host.endsWith('.onrender.com')) res.headers.set('X-Robots-Tag', 'noindex');
  return res;
}

export const config = { matcher: ['/((?!api/|_next/|brand/|.*\\.[a-z0-9]+$).*)'] };
