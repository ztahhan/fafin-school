import { getLang, getT } from '@/lib/i18n-server';
import Link from '@/components/site/link';
import { MessageCircle } from 'lucide-react';
import { SiteHeader } from '@/components/site/header';
import { SiteFooter } from '@/components/site-footer';
import { Contacts, Social, whatsappHref } from '@/components/site/contacts';
import { LangSwitch } from '@/lib/lang';
import { Measure } from '@/components/site/measure';
import { JsonLd } from '@/components/site/parts';
import { getArticles } from '@/lib/articles';
import { GA_ID } from '@/lib/measure';
import { BRAND, organization, website } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { GRADES, SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';

export const dynamic = 'force-dynamic';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [d, t, lang, articles] = await Promise.all([getSite(), getT(), getLang(), getArticles()]);
  const s = d?.school, waHref = await whatsappHref(s);
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <JsonLd data={organization(s, lang)} />
      <JsonLd data={website(lang)} />
      <SiteHeader hasPrograms={!!d?.programs.length} hasPrices={!!d?.pricing?.plans.length} hasBlog={!!articles.length} />
      <main className="flex-1">{children}</main>
      <SiteFooter dark className={`bg-ink text-white ${waHref ? 'pb-20 sm:pb-0' : ''}`}>
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/harf/logo-white.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} loading="lazy" className="h-20 w-auto" />
            <p className="mt-4 text-slate-300">{lang === 'ar' && s?.slogan ? s.slogan : t('حرف... لكل طفل موهبة تستحق أن تنمو')}</p>
            {/* الاسم الظاهر في شاشة ربط حساب Google، ويجب أن يبقى في الصفحة الرئيسية */}
            <p lang="en" dir="ltr" className="mt-2 text-sm text-slate-300 rtl:text-right">{BRAND.en} (Harf Learning Platform)</p>
            <div className="mt-5"><Social s={s} dark /></div>
          </div>
          <nav className="flex flex-col gap-2.5" aria-label={t('الصفوف والمواد')}>
            <Link href="/stages/binaa" className="font-semibold hover:underline">{t('مرحلة بناء')}</Link>
            {GRADES.map((g) => <Link key={g.slug} href={`/grades/${g.slug}`} className="hover:underline">{g.name[lang]}</Link>)}
            {SUBJECT_KEYS.map((k) => <Link key={k} href={`/subjects/${k}`} className="hover:underline">{SUBJECTS[k].name[lang]}</Link>)}
          </nav>
          <nav className="flex flex-col gap-2.5" aria-label={t('روابط الموقع')}>
            <Link href="/about" className="hover:underline">{t('من نحن')}</Link>
            <Link href="/teachers" className="hover:underline">{t('المعلمون')}</Link>
            {!!articles.length && <Link href="/blog" className="hover:underline">{t('المدونة')}</Link>}
            <Link href="/worksheets" className="hover:underline">{t('أوراق عمل مجانية')}</Link>
            <Link href="/abroad" className="hover:underline">{t('العربية في الخارج')}</Link>
            <Link href="/faq" className="hover:underline">{t('أسئلة شائعة')}</Link>
            <Link href="/contact" className="hover:underline">{t('اتصل بنا')}</Link>
            <Link href="/join" className="hover:underline">{t('طلب تسجيل')}</Link>
            <Link href="/teach" className="hover:underline">{t('انضم كمعلم')}</Link>
            <Link href="/login" className="hover:underline">{t('دخول المنصة')}</Link>
            <Link href="/verify" className="hover:underline">{t('التحقق من شهادة')}</Link>
          </nav>
          <div>
            <Contacts s={s} dark />
            <div className="mt-6 flex flex-col gap-2.5">
              <Link href="/privacy" className="hover:underline">{t('سياسة الخصوصية')}</Link>
              <Link href="/terms" className="hover:underline">{t('شروط الاستخدام')}</Link>
              <LangSwitch className="hover:underline" />
            </div>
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
