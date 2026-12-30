import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Download } from 'lucide-react';
import Link from '@/components/site/link';
import { JoinBand, JsonLd, PageHead } from '@/components/site/parts';
import { Share } from '@/components/site/share';
import { getLang, getT } from '@/lib/i18n-server';
import { abs, ORG_ID, seo } from '@/lib/seo';
import { SUBJECTS } from '@/lib/site-content';
import { siteHref } from '@/lib/site-paths';
import { file, ITEMS, SHEET_KEYS, SHEETS, type SheetKey } from '@/lib/worksheets';

type P = { params: Promise<{ slug: string }> };
const find = async (p: P['params']) => { const { slug } = await p; return SHEET_KEYS.includes(slug as SheetKey) ? (slug as SheetKey) : notFound(); };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const [k, lang] = await Promise.all([find(params), getLang()]);
  return seo(`/worksheets/${k}`, { title: SHEETS[k].title[lang], description: SHEETS[k].description[lang], image: `/brand/harf/og/worksheets-${k}.jpg` });
}

export default async function SheetPage({ params }: P) {
  const [k, lang, t] = await Promise.all([find(params), getLang(), getT()]), s = SHEETS[k], items = ITEMS[k], url = abs(siteHref(lang, `/worksheets/${k}`));
  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'LearningResource', name: s.h1[lang], description: s.description[lang], url, inLanguage: 'ar', learningResourceType: 'Worksheet', isAccessibleForFree: true, educationalUse: 'Practice', audience: { '@type': 'EducationalAudience', educationalRole: 'student', audienceType: s.age[lang] }, thumbnailUrl: abs(file(k, items[0].id, 'webp')), encoding: { '@type': 'MediaObject', contentUrl: abs(file(k, 'all')), encodingFormat: 'application/pdf' }, provider: { '@id': ORG_ID } }} />
      <PageHead crumbs={[[t('أوراق عمل'), '/worksheets'], [s.name[lang], `/worksheets/${k}`]]} title={s.h1[lang]} intro={s.intro[lang]} tone={s.tone}>
        <a href={file(k, 'all')} target="_blank" rel="noopener" className="site-btn site-btn-lg gap-2 bg-ink text-white hover:bg-brand-800"><Download className="h-5 w-5" aria-hidden /> {t('حمّل الكتيب كاملاً')} ({items.length > 10 ? t('{0} ورقة', items.length) : t('{0} أوراق', items.length)})</a>
      </PageHead>
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('أو اختر ورقة واحدة')}</h2>
        <ul className="mt-10 grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((x, i) => (
            <li key={x.id}>
              <a href={file(k, x.id)} target="_blank" rel="noopener" className="group block">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={file(k, x.id, 'webp')} alt={t('ورقة عمل: {0}', x[lang])} width={480} height={678} loading={i < 4 ? 'eager' : 'lazy'} className="w-full rounded-xl ring-1 ring-ink/15 transition group-hover:ring-ink/40" />
                <span className="mt-3 flex items-center justify-between gap-2 font-display text-lg font-bold underline-offset-4 group-hover:underline">{x[lang]} <Download className="h-4 w-4 shrink-0 text-brand-700" aria-hidden /></span>
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-14 border-t-2 border-brand-50 pt-8"><Share url={url} title={s.h1[lang]} /></div>
      </section>
      <section className="bg-brand-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.6fr] md:py-20">
          <h2 className="site-h2">{t('كيف تستعملها مع طفلك؟')}</h2>
          <ol className="space-y-6">
            {s.use.map((u, i) => <li key={u.ar} className="flex gap-4"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-700 font-display text-xl font-bold text-white">{i + 1}</span><p className="pt-2 text-lg leading-relaxed">{u[lang]}</p></li>)}
          </ol>
        </div>
      </section>
      <nav className="mx-auto max-w-6xl px-5 py-14" aria-label={t('أوراق أخرى')}>
        <h2 className="font-display text-2xl font-bold">{t('أوراق أخرى')}</h2>
        <ul className="mt-4 flex flex-wrap gap-3">
          {SHEET_KEYS.filter((x) => x !== k).map((x) => <li key={x}><Link href={`/worksheets/${x}`} className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{SHEETS[x].name[lang]}</Link></li>)}
          <li><Link href={`/subjects/${s.subject}`} className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{t('كيف ندرّس {0}؟', SUBJECTS[s.subject].name[lang])}</Link></li>
        </ul>
      </nav>
      <JoinBand title={t('بعد الورقة، حصة مع معلم')} text={t('رياضيات وعربية وإنجليزية وقرآن كريم في حصص مباشرة لأطفال من 6 إلى 9 سنوات.')} />
    </>
  );
}
