import type { MetadataRoute } from 'next';
import { getArticles } from '@/lib/articles';
import { abs } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { GRADES, SUBJECT_KEYS } from '@/lib/site-content';
import { siteHref } from '@/lib/site-paths';
import { COUNTRIES } from '@/lib/abroad';
import { SHEET_KEYS } from '@/lib/worksheets';

export const dynamic = 'force-dynamic';

/** الصفحات العامة وحدها. الدخول واللوحات وصفحات الشهادات لا تُذكر هنا */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [articles, d] = await Promise.all([getArticles(), getSite()]);
  const paths = ['/', '/stages/binaa', ...GRADES.map((g) => `/grades/${g.slug}`), ...SUBJECT_KEYS.map((k) => `/subjects/${k}`), '/worksheets', ...SHEET_KEYS.map((k) => `/worksheets/${k}`), '/abroad', ...COUNTRIES.map((c) => `/abroad/${c.slug}`), '/about', '/teachers', '/faq', '/contact', '/join', '/teach', ...(d?.programs.length ? ['/programs'] : []), '/verify', '/privacy', '/terms', '/delete-account'];
  const both = paths.flatMap((p) => {
    const languages = { ar: abs(p), en: abs(siteHref('en', p)), 'x-default': abs(p) };
    return [{ url: languages.ar, alternates: { languages } }, { url: languages.en, alternates: { languages } }];
  });
  return [...both, ...(articles.length ? [{ url: abs('/blog'), lastModified: articles.map((a) => a.updatedAt).sort().at(-1) }] : []), ...articles.map((a) => ({ url: abs(`/blog/${a.slug}`), lastModified: a.updatedAt > a.publishAt ? a.updatedAt : a.publishAt, ...(a.coverUrl ? { images: [abs(a.coverUrl)] } : {}) }))];
}
