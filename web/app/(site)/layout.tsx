import { cookies } from 'next/headers';
import { getLang, getT } from '@/lib/i18n-server';
import Link from '@/components/site/link';
import { FileDown, GraduationCap, Headset, Info, Link2, MessageCircle, Newspaper } from 'lucide-react';
import { SiteHeader } from '@/components/site/header';
import { SiteFooter } from '@/components/site-footer';
import { FooterSection } from '@/components/site/footer-section';
import { Contacts, Social, whatsappHref } from '@/components/site/contacts';
import { LangSwitch } from '@/lib/lang';
import { Measure } from '@/components/site/measure';
import { JsonLd } from '@/components/site/parts';
import { getArticles } from '@/lib/articles';
import { GA_ID } from '@/lib/measure';
import { BRAND, organization, website } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { GRADES, SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';
import { SHEET_KEYS, SHEETS } from '@/lib/worksheets';

export const dynamic = 'force-dynamic';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [d, t, lang, articles, jar] = await Promise.all([getSite(), getT(), getLang(), getArticles(), cookies()]);
  const s = d?.school, waHref = await whatsappHref(s);
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <JsonLd data={organization(s, lang)} />
      <JsonLd data={website(lang)} />
      <SiteHeader session={jar.has('fafin_token')} hasPrograms={!!d?.programs.length} hasPrices={!!d} hasBlog={!!articles.length} />
      <main className="flex-1">{children}</main>
      <SiteFooter dark className={`bg-ink text-white ${waHref ? 'pb-20 sm:pb-0' : ''}`}>
        <div className="mx-auto grid max-w-6xl gap-8 px-5 py-12 lg:grid-cols-[1fr_2fr] lg:gap-12">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/harf/logo-white.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} loading="lazy" className="h-20 w-auto" />
            <p className="mt-4 text-slate-300">{lang === 'ar' && s?.slogan ? s.slogan : t('حرف... لكل طفل موهبة تستحق أن تنمو')}</p>
            {/* الاسم الظاهر في شاشة ربط حساب Google، ويجب أن يبقى في الصفحة الرئيسية */}
            <p lang="en" dir="ltr" className="mt-2 text-sm text-slate-300 rtl:text-right">{BRAND.en} (Harf Learning Platform)</p>
            <div className="mt-5"><Social s={s} dark /></div>
          </div>
          <div className="grid content-start items-start gap-3 sm:grid-cols-2 lg:gap-4">
            <FooterSection icon={<Info />} title={t('من نحن')}>
              <FooterLinks links={[['/about', t('تعرّف على حرف')], ['/faq', t('أسئلة شائعة')], ['/abroad', t('العربية في الخارج')]]} />
            </FooterSection>
            <FooterSection icon={<GraduationCap />} title={t('المعلمون')}>
              <FooterLinks links={[['/teachers', t('معلمو المنصة')], ['/teach', t('انضم كمعلم')]]} />
            </FooterSection>
            {!!articles.length && (
              <FooterSection icon={<Newspaper />} title={t('المدونة')}>
                {/* المقالات بالعربية وحدها، فلا تظهر عناوينها في الصفحة الإنجليزية */}
                <FooterLinks links={[['/blog', t('كل المقالات')], ...(lang === 'ar' ? articles.slice(0, 3).map((a): [string, string] => [`/blog/${a.slug}`, a.title]) : [])]} />
              </FooterSection>
            )}
            <FooterSection icon={<FileDown />} title={t('أوراق عمل مجانية')}>
              <FooterLinks links={[['/worksheets', t('كل أوراق العمل')], ...SHEET_KEYS.map((k): [string, string] => [`/worksheets/${k}`, SHEETS[k].name[lang]])]} />
            </FooterSection>
            <FooterSection icon={<Headset />} title={t('التواصل معنا')}>
              <Contacts s={s} cards />
              <Link href="/contact" className="mt-3 inline-block py-1.5 font-semibold text-sun hover:underline">{t('اتصل بنا')}</Link>
            </FooterSection>
            <FooterSection icon={<Link2 />} title={t('روابط مهمة')}>
              <div className="grid grid-cols-2 gap-x-4">
                <FooterLinks links={[['/join', t('طلب تسجيل')], ['/login', t('دخول المنصة')], ['/verify', t('التحقق من شهادة')], ['/privacy', t('سياسة الخصوصية')], ['/terms', t('شروط الاستخدام')]]}>
                  <li><LangSwitch className="py-1.5 hover:text-sun hover:underline" /></li>
                </FooterLinks>
                <FooterLinks links={[['/stages/binaa', t('مرحلة بناء')], ...GRADES.map((g): [string, string] => [`/grades/${g.slug}`, g.name[lang]]), ...SUBJECT_KEYS.map((k): [string, string] => [`/subjects/${k}`, SUBJECTS[k].name[lang]])]} />
              </div>
            </FooterSection>
          </div>
        </div>
      </SiteFooter>
      {waHref && (
        <a href={waHref} target="_blank" rel="noopener noreferrer" className="site-btn fixed bottom-5 end-5 z-30 gap-2 bg-[#25D366] text-ink shadow-lg hover:bg-[#1fc05b]">
          <MessageCircle className="h-5 w-5" /> {t('واتساب')}
        </a>
      )}
      {GA_ID && <Measure id={GA_ID} />}
    </div>
  );
}

function FooterLinks({ links, children }: { links: [string, string][]; children?: React.ReactNode }) {
  return (
    <ul>
      {links.map(([href, label]) => <li key={href}><Link href={href} className="block py-1.5 leading-snug hover:text-sun hover:underline">{label}</Link></li>)}
      {children}
    </ul>
  );
}
