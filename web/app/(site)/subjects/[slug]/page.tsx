import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@/components/site/link';
import { JoinBand, JsonLd, PageHead, Questions, Weekly } from '@/components/site/parts';
import { getLang, getT } from '@/lib/i18n-server';
import { courseLd, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { SHEET_KEYS, SHEETS } from '@/lib/worksheets';
import { GRADES, liveSubject, SUBJECT_KEYS, SUBJECTS, type SubjectKey } from '@/lib/site-content';

type P = { params: Promise<{ slug: string }> };
const find = async (p: P['params']) => { const { slug } = await p; return SUBJECT_KEYS.includes(slug as SubjectKey) ? (slug as SubjectKey) : notFound(); };

export async function generateMetadata({ params }: P): Promise<Metadata> {
  const [k, lang] = await Promise.all([find(params), getLang()]);
  return seo(`/subjects/${k}`, { title: SUBJECTS[k].title[lang], description: SUBJECTS[k].description[lang] });
}

export default async function SubjectPage({ params }: P) {
  const [k, lang, t, d] = await Promise.all([find(params), getLang(), getT(), getSite()]), s = SUBJECTS[k], name = s.name[lang];
  return (
    <>
      <JsonLd data={courseLd(lang, `/subjects/${k}`, s.h1[lang], s.description[lang])} />
      <PageHead crumbs={[[t('المواد'), '/stages/binaa'], [name, `/subjects/${k}`]]} title={s.h1[lang]} intro={s.intro[lang]} tone={s.tone}>
        <Link href="/join" className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>
      </PageHead>

      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('كيف نعلّم هذه المادة؟')}</h2>
        <ul className="mt-10 grid gap-8 md:grid-cols-3">
          {s.why.map((w) => <li key={w.ar} className="border-t-4 border-dot pt-5 text-lg leading-relaxed">{w[lang]}</li>)}
        </ul>
      </section>

      <section className="bg-brand-50">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="site-h2">{t('ماذا يتعلم في كل عمر؟')}</h2>
          <ol className="mt-10 divide-y-2 divide-brand-100">
            {GRADES.map((g, i) => {
              const live = liveSubject(d?.grades.find((x) => x.age === g.age), k);
              return (
                <li key={g.slug} className="grid gap-3 py-7 first:pt-0 md:grid-cols-[13rem_1fr] md:gap-8">
                  <div>
                    <h3 className="font-display text-2xl font-bold"><Link href={`/grades/${g.slug}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{g.name[lang]}</Link></h3>
                    <p className="mt-2 text-slate-600">{t('عمر {0}', g.age)}</p>
                  </div>
                  <div>
                    <p className="max-w-2xl text-lg leading-relaxed">{s.perGrade[i][lang]}</p>
                    {live && <Weekly n={live.weeklyPeriods} minutes={live.minutes} className="mt-2 font-medium text-brand-700" />}
                  </div>
                </li>
              );
            })}
          </ol>
          <p className="mt-6 max-w-2xl text-slate-600">{t('هذه محاور خطة منصة حرف الداخلية، وليست منهجاً صادراً عن جهة تعليمية رسمية. يرتّبها المعلم بحسب مستوى الشعبة.')}</p>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-14 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('كيف تسير الحصة؟')}</h2>
          <ol className="mt-7 space-y-6">
            {s.lesson.map(([a, c], i) => (
              <li key={a.ar} className="flex gap-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-700 font-display text-xl font-bold text-white">{i + 1}</span>
                <div><h3 className="font-display text-xl font-bold">{a[lang]}</h3><p className="mt-1 leading-relaxed text-slate-600">{c[lang]}</p></div>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('كيف تساعده في البيت؟')}</h2>
          <ul className="mt-7 space-y-5">
            {s.home.map((h) => <li key={h.ar} className="flex gap-3 text-lg leading-relaxed"><span aria-hidden className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-dot" />{h[lang]}</li>)}
          </ul>
          {SHEET_KEYS.some((x) => SHEETS[x].subject === k) && <p className="mt-8 text-lg">{t('أوراق مجانية للطباعة:')} {SHEET_KEYS.filter((x) => SHEETS[x].subject === k).map((x, i) => <span key={x}>{i > 0 && ' · '}<Link href={`/worksheets/${x}`} className="font-medium underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{SHEETS[x].name[lang]}</Link></span>)}</p>}
          {k === 'arabic' && <p className="mt-4 text-lg">{t('تعيشون خارج البلاد العربية؟')} <Link href="/abroad" className="font-medium underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{t('العربية لأطفالنا في الخارج')}</Link></p>}
        </div>
      </section>

      <section className="border-t-2 border-brand-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.6fr] md:py-20">
          <h2 className="site-h2">{t('يسألنا الأهل')}</h2>
          <Questions items={s.faq} />
        </div>
        <nav className="mx-auto max-w-6xl px-5 pb-16" aria-label={t('مواد أخرى')}>
          <h2 className="font-display text-2xl font-bold">{t('مواد أخرى')}</h2>
          <ul className="mt-4 flex flex-wrap gap-3">
            {SUBJECT_KEYS.filter((x) => x !== k).map((x) => <li key={x}><Link href={`/subjects/${x}`} className="site-btn bg-brand-50 text-ink hover:bg-brand-100">{SUBJECTS[x].name[lang]}</Link></li>)}
          </ul>
        </nav>
      </section>
      <JoinBand title={t('جرّبوا حصة قبل أن تقرروا')} text={t('أرسل طلباً، وتتصل بك الإدارة على رقمك لتتفقا على الشعبة والمواد وموعد الحصة التجريبية.')} />
    </>
  );
}
