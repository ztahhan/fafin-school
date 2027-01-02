import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AbroadTimes } from '@/components/site/abroad-times';
import Link from '@/components/site/link';
import { JoinBand, PageHead, Questions } from '@/components/site/parts';
import { Share } from '@/components/site/share';
import { COUNTRIES } from '@/lib/abroad';
import { getLang, getT } from '@/lib/i18n-server';
import { abs, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { siteHref } from '@/lib/site-paths';

type P = { params: Promise<{ slug: string }> };
const find = async (p: P['params']) => { const { slug } = await p; return COUNTRIES.find((c) => c.slug === slug) ?? notFound(); };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const [c, lang] = await Promise.all([find(params), getLang()]);
  return seo(`/abroad/${c.slug}`, { title: c.title[lang], description: c.description[lang], image: '/brand/harf/og/abroad.jpg' });
}

export default async function CountryPage({ params }: P) {
  const [c, lang, t, d] = await Promise.all([find(params), getLang(), getT(), getSite()]), name = c.name[lang];
  return (
    <>
      <PageHead crumbs={[[t('العربية في الخارج'), '/abroad'], [name, `/abroad/${c.slug}`]]} title={c.h1[lang]} intro={c.intro[lang]} tone="bg-mint">
        <Link href="/join" className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>
      </PageHead>
      <section className="mx-auto grid max-w-6xl gap-14 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('ماذا تقدم المدرسة في {0}؟', name)}</h2>
          <div className="mt-7 space-y-5 text-lg leading-relaxed">{c.school.map((p) => <p key={p.ar}>{p[lang]}</p>)}</div>
          <p className="mt-6 text-slate-600">{t('المصدر')}: {c.sources.map((x, i) => <span key={x.url}>{i > 0 && (lang === 'en' ? ', ' : '، ')}<a href={x.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-ink">{x.label[lang]}</a></span>)}. {t('قد تتغير القواعد، فتأكد من مدرسة طفلك.')}</p>
        </div>
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('ما الذي يسهّل عليه العربية؟')}</h2>
          <ul className="mt-7 space-y-5">{c.sounds.map((x) => <li key={x.ar} className="flex gap-3 text-lg leading-relaxed"><span aria-hidden className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-dot" /><span>{x[lang]}</span></li>)}</ul>
          <p className="mt-7 text-lg"><Link href="/worksheets" className="font-medium underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{t('أوراق عمل مجانية للطباعة')}</Link></p>
        </div>
      </section>
      <section className="bg-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <h2 className="site-h2">{t('متى تبدأ الشعب بتوقيتكم؟')}</h2>
          <p className="mb-8 mt-4 max-w-xl text-lg text-brand-50">{t('إن تعارض الموعد مع مدرسة طفلك، فاكتب الأوقات التي تناسبكم في الطلب، وتخبرك الإدارة بما هو ممكن.')}</p>
          <AbroadTimes d={d} places={[{ name, tz: c.tz }]} />
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.6fr] md:py-20">
        <h2 className="site-h2">{t('يسألنا الأهل')}</h2>
        <Questions items={c.faq} />
      </section>
      <nav className="mx-auto max-w-6xl space-y-8 px-5 pb-14" aria-label={t('بلاد أخرى')}>
        <ul className="flex flex-wrap gap-3">
          {COUNTRIES.filter((x) => x.slug !== c.slug).map((x) => <li key={x.slug}><Link href={`/abroad/${x.slug}`} className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{lang === 'en' ? x.name.en.replace(/^the /, 'The ') : x.name.ar}</Link></li>)}
          <li><Link href="/subjects/arabic" className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{t('كيف ندرّس {0}؟', t('اللغة العربية'))}</Link></li>
        </ul>
        <Share url={abs(siteHref(lang, `/abroad/${c.slug}`))} title={c.h1[lang]} />
      </nav>
      <JoinBand title={t('جرّبوا حصة قبل أن تقرروا')} text={t('أرسل طلباً، وتتصل بك الإدارة على رقمك لتتفقا على الشعبة والمواد وموعد الحصة التجريبية.')} />
    </>
  );
}
