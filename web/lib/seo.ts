import type { Metadata } from 'next';
import { getLang } from './i18n-server';
import { arabicOnly, siteHref } from './site-paths';
import type { SiteData } from './site';

/** العنوان الرسمي الوحيد للموقع. نسخة الاستضافة تشير إليه */
export const SITE_URL = 'https://harfp.online';
export const BRAND = { ar: 'منصة حرف التعليمية', en: 'HARF Educational Platform' };
export const abs = (path: string) => SITE_URL + (path === '/' ? '' : path);

export async function seo(path: string, m: { title: string; description: string; image?: string | null; index?: boolean; article?: { publishedTime?: string; modifiedTime?: string; authors?: string[]; tags?: string[] } }): Promise<Metadata> {
  const lang = await getLang(), url = abs(siteHref(lang, path)), images = [m.image ? { url: m.image } : { url: '/brand/harf/og.png', width: 1200, height: 630, alt: BRAND[lang] }];
  return {
    title: { absolute: m.title },
    description: m.description,
    alternates: { canonical: url, languages: arabicOnly(path) ? undefined : { ar: abs(path), en: abs(siteHref('en', path)), 'x-default': abs(path) } },
    openGraph: { title: m.title, description: m.description, url, siteName: BRAND[lang], locale: lang === 'en' ? 'en_US' : 'ar_AR', images, ...(m.article ? { type: 'article', ...m.article } : { type: 'website' }) },
    twitter: { card: 'summary_large_image', title: m.title, description: m.description, images: images.map((i) => i.url) },
    robots: m.index === false ? { index: false, follow: true } : undefined,
  };
}

// -------------------------------------------------- البيانات المنظمة (schema.org): ما هو ظاهر في الموقع فعلاً فقط
export const ORG_ID = `${SITE_URL}/#organization`;
export function organization(s: SiteData['school'] | undefined, lang: 'ar' | 'en') {
  return {
    '@context': 'https://schema.org', '@type': 'EducationalOrganization', '@id': ORG_ID, name: BRAND[lang], alternateName: [BRAND[lang === 'ar' ? 'en' : 'ar'], 'Harf Learning Platform', 'حرف', 'HARF'], url: SITE_URL,
    logo: { '@type': 'ImageObject', url: abs('/brand/harf/logo-720.png'), width: 720, height: 720 },
    description: lang === 'en' ? 'Live online lessons for children aged 4 to 12 in mathematics, Arabic, English and the Holy Quran, with follow-up for parents.' : 'حصص مباشرة عبر الإنترنت للأطفال من عمر 4 إلى 12 سنة في الرياضيات واللغة العربية واللغة الإنجليزية والقرآن الكريم، مع متابعة للأهل.',
    slogan: s?.slogan ?? undefined, email: s?.email ?? undefined, telephone: s?.phone ?? undefined,
    contactPoint: s?.phone || s?.email ? { '@type': 'ContactPoint', contactType: 'customer support', telephone: s.phone ?? undefined, email: s.supportEmail ?? s.email ?? undefined, availableLanguage: ['ar', 'en'] } : undefined,
    sameAs: [s?.facebookUrl, s?.instagramUrl, s?.youtubeUrl, s?.tiktokUrl].filter(Boolean),
  };
}
export const website = (lang: 'ar' | 'en') => ({ '@context': 'https://schema.org', '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: SITE_URL, name: BRAND[lang], alternateName: [BRAND[lang === 'ar' ? 'en' : 'ar'], 'حرف', 'HARF'], inLanguage: ['ar', 'en'], publisher: { '@id': ORG_ID } });
export const crumbsLd = (lang: 'ar' | 'en', items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(siteHref(lang, path)) })) });
export const courseLd = (lang: 'ar' | 'en', path: string, name: string, description: string, age?: number) => ({
  '@context': 'https://schema.org', '@type': 'Course', name, description, url: abs(siteHref(lang, path)), inLanguage: lang, provider: { '@type': 'EducationalOrganization', '@id': ORG_ID, name: BRAND[lang], sameAs: SITE_URL },
  audience: { '@type': 'EducationalAudience', educationalRole: 'student', audienceType: age ? (lang === 'en' ? `Children aged ${age}` : `أطفال بعمر ${age} سنوات`) : lang === 'en' ? 'Children aged 4 to 12' : 'أطفال من 4 إلى 12 سنة' },
});
