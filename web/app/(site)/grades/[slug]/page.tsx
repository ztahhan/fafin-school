import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@/components/site/link';
import { JoinBand, JsonLd, PageHead, Weekly } from '@/components/site/parts';
import { getLang, getT } from '@/lib/i18n-server';
import { courseLd, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { GRADES, liveSubject, SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';

type P = { params: Promise<{ slug: string }> };
const find = async (p: P['params']) => { const { slug } = await p; return GRADES.find((g) => g.slug === slug) ?? notFound(); };
const DOTS = ['bg-dot', 'bg-mint', 'bg-brand-700', 'bg-sun'];

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const [g, lang] = await Promise.all([find(params), getLang()]);
  return seo(`/grades/${g.slug}`, { title: g.title[lang], description: g.description[lang] });
}

export default async function GradePage({ params }: P) {
  const [g, lang, t, d] = await Promise.all([find(params), getLang(), getT(), getSite()]), live = d?.grades.find((x) => x.age === g.age);
  const join = live ? `/join?grade=${live.id}` : '/join', near = [GRADES[g.number - 2], GRADES[g.number]].filter(Boolean);
  return (
    <>
      <JsonLd data={courseLd(lang, `/grades/${g.slug}`, g.h1[lang], g.description[lang], g.age)} />
      <PageHead crumbs={[[t('مرحلة بناء'), '/stages/binaa'], [g.name[lang], `/grades/${g.slug}`]]} title={g.h1[lang]} intro={g.intro[lang]}>
        <Link href={join} className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل في هذا الصف')}</Link>
      </PageHead>

      <section className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:grid-cols-[1fr_1.4fr] md:gap-16 md:py-20">
        <h2 className="site-h2">{t('طفلك في عمر {0} سنوات', g.age)}</h2>
        <p className="text-xl leading-relaxed">{g.child[lang]}</p>
      </section>

      <section className="bg-brand-50">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="site-h2">{t('ماذا يدرس في {0}؟', g.name[lang])}</h2>
          <div className="mt-12 grid gap-x-14 gap-y-12 md:grid-cols-2">
            {SUBJECT_KEYS.map((k, i) => {
              const s = liveSubject(live, k);
              return (
                <article key={k}>
                  <h3 className="flex items-center gap-3 font-display text-2xl font-bold"><span aria-hidden className={`h-4 w-4 rounded-full ${DOTS[i]}`} /><Link href={`/subjects/${k}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{SUBJECTS[k].name[lang]}</Link></h3>
                  {s && <Weekly n={s.weeklyPeriods} minutes={s.minutes} className="mt-2 font-medium text-brand-700" />}
                  <dl className="mt-5 space-y-4">
                    {g.plan[k].map(([a, c]) => <div key={a.ar}><dt className="font-semibold">{a[lang]}</dt><dd className="mt-1 leading-relaxed text-slate-600">{c[lang]}</dd></div>)}
                  </dl>
                </article>
              );
            })}
          </div>
          <p className="mt-12 max-w-2xl text-slate-600">{t('هذه محاور خطة منصة حرف الداخلية، وليست منهجاً صادراً عن جهة تعليمية رسمية. يرتّبها المعلم بحسب مستوى الشعبة.')}</p>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-14 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('قبل أن يبدأ')}</h2>
          <ul className="mt-7 space-y-5">{g.ready.map((h) => <li key={h.ar} className="flex gap-3 text-lg leading-relaxed"><span aria-hidden className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-dot" />{h[lang]}</li>)}</ul>
        </div>
        <div>
          {!!live?.sections.length && (
            <>
              <h2 className="font-display text-3xl font-extrabold">{t('الشعب المتاحة الآن')}</h2>
              <ul className="mt-7 space-y-3 text-lg">
                {live.sections.map((s) => <li key={s.name} className="flex flex-wrap gap-x-3"><span className="font-semibold">{s.shift === 'EVENING' ? t('مساءً') : s.shift === 'MORNING' ? t('صباحاً') : s.name}</span>{s.startTime && <span className="text-slate-600">{t('تبدأ الحصص الساعة {0} بتوقيت دمشق', s.startTime)}</span>}{s.full && <span className="font-medium text-red-700">{t('مكتملة')}</span>}</li>)}
              </ul>
            </>
          )}
          <h2 className="mt-10 font-display text-2xl font-bold">{t('صفوف أخرى في مرحلة بناء')}</h2>
          <ul className="mt-4 flex flex-wrap gap-3">{near.map((x) => <li key={x.slug}><Link href={`/grades/${x.slug}`} className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{x.name[lang]} · {t('عمر {0}', x.age)}</Link></li>)}</ul>
        </div>
      </section>
      <JoinBand href={join} title={t('هل يناسب هذا الصف طفلك؟')} text={t('أرسل طلباً، وتتصل بك الإدارة على رقمك لتتفقا على الشعبة والمواد وموعد الحصة التجريبية.')} />
    </>
  );
}
