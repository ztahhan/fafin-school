import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { JoinBand, PageHead } from '@/components/site/parts';
import { getLang, getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { GRADES, liveSubject, SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/stages/binaa', { title: t('مرحلة بناء: تعليم الأطفال عن بعد من 6 إلى 9 سنوات | منصة حرف'), description: t('مرحلة بناء في منصة حرف: أربعة صفوف لأطفال من 6 إلى 9 سنوات، وأربع مواد في حصص مباشرة عبر الإنترنت: الرياضيات والعربية والإنجليزية والقرآن الكريم.') });
}

export default async function BinaaPage() {
  const [lang, t, d] = await Promise.all([getLang(), getT(), getSite()]);
  const week = GRADES.map((g) => ({ g, cells: SUBJECT_KEYS.map((k) => liveSubject(d?.grades.find((x) => x.age === g.age), k)) }));
  return (
    <>
      <PageHead crumbs={[[t('مرحلة بناء'), '/stages/binaa']]} title={t('مرحلة بناء: تعليم عن بعد لأطفال من 6 إلى 9 سنوات')} intro={t('أربع سنوات يبني فيها الطفل ما يحتاجه لاحقاً: يقرأ ويفهم، ويحسب ويفسّر، ويتكلم لغة ثانية، ويقرأ القرآن قراءة صحيحة.')} />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('أربعة صفوف، بحسب العمر')}</h2>
        <ol className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
          {GRADES.map((g) => (
            <li key={g.slug} className="flex gap-5">
              <span aria-hidden className="grid h-20 w-20 shrink-0 place-items-center rounded-3xl bg-sun font-display text-4xl font-extrabold">{g.age}</span>
              <div>
                <h3 className="font-display text-2xl font-bold"><Link href={`/grades/${g.slug}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{g.name[lang]} · {t('عمر {0}', g.age)}</Link></h3>
                <p className="mt-3 leading-relaxed text-slate-600">{g.intro[lang]}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      {week.some((w) => w.cells.some(Boolean)) && (
        <section className="bg-brand-700 text-white">
          <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
            <h2 className="site-h2">{t('عدد الحصص في الأسبوع')}</h2>
            <p className="mt-4 max-w-xl text-lg text-brand-50">{t('من الخطة الدراسية الحالية مباشرة. تختار مادة أو أكثر، ولا يلزم أخذها كلها.')}</p>
            <div className="mt-10 overflow-x-auto" tabIndex={0} role="region" aria-label={t('عدد الحصص في الأسبوع')}>
              <table className="w-full min-w-[34rem] text-start text-lg">
                <thead><tr className="border-b-2 border-white/30"><th scope="col" className="py-3 text-start font-semibold">{t('الصف')}</th>{SUBJECT_KEYS.map((k) => <th key={k} scope="col" className="py-3 text-start font-semibold"><Link href={`/subjects/${k}`} className="underline underline-offset-4">{SUBJECTS[k].name[lang]}</Link></th>)}</tr></thead>
                <tbody>{week.map(({ g, cells }) => <tr key={g.slug} className="border-b border-white/20"><th scope="row" className="py-4 text-start font-semibold">{g.name[lang]}</th>{cells.map((c, i) => <td key={i} className="tabular py-4">{c?.weeklyPeriods ?? '—'}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
        </section>
      )}
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('المواد الأربع')}</h2>
        <ul className="mt-10 divide-y-2 divide-brand-100">
          {SUBJECT_KEYS.map((k) => <li key={k} className="grid gap-2 py-6 first:pt-0 md:grid-cols-[13rem_1fr] md:gap-8"><h3 className="font-display text-2xl font-bold"><Link href={`/subjects/${k}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{SUBJECTS[k].name[lang]}</Link></h3><p className="max-w-2xl text-lg leading-relaxed text-slate-600">{SUBJECTS[k].intro[lang]}</p></li>)}
        </ul>
      </section>
      <JoinBand title={t('لا تعرف أي صف يناسبه؟')} text={t('اكتب عمر طفلك وما يقلقك في دراسته، ونساعدك على اختيار الصف قبل أي التزام.')} />
    </>
  );
}
