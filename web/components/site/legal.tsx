import { LEGAL } from '@/lib/legal';
import { MeasureChoice } from '@/components/site/measure-choice';
import { getLang, getT } from '@/lib/i18n-server';
import { GA_ID } from '@/lib/measure';

export async function Legal({ doc }: { doc: keyof typeof LEGAL }) {
  const [lang, t] = await Promise.all([getLang(), getT()]), d = LEGAL[doc][lang];
  return (
    <article className="mx-auto max-w-3xl px-5 py-14 md:py-20">
      <h1 className="site-h2">{d.title}</h1>
      <p className="mt-5 text-lg leading-relaxed text-slate-600">{d.intro}</p>
      {d.sections.map(([title, items]) => (
        <section key={title} className="mt-9">
          <h2 className="text-xl font-semibold text-ink">{title}</h2>
          {items.map((x) => <p key={x} className="mt-2.5 leading-relaxed text-slate-700">{x}</p>)}
        </section>
      ))}
      <p className="mt-10 text-sm text-slate-500">{t('آخر تحديث: {0}', d.updated)}</p>
      {doc === 'privacy' && GA_ID && <MeasureChoice id={GA_ID} />}
    </article>
  );
}
