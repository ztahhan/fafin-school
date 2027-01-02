import type { ReactNode } from 'react';
import Link from './link';
import { mathText } from './math-text';
import { getLang, getT } from '@/lib/i18n-server';
import { crumbsLd } from '@/lib/seo';
import type { L } from '@/lib/site-content';

export const JsonLd = ({ data }: { data: object }) => <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;

/** مسار الصفحة: للزائر ولمحركات البحث معاً */
export async function Crumbs({ items }: { items: [string, string][] }) {
  const [t, lang] = await Promise.all([getT(), getLang()]), all: [string, string][] = [[t('الرئيسية'), '/'], ...items];
  return (
    <nav aria-label={t('مسار الصفحة')} className="text-sm font-medium text-ink/75">
      <ol className="flex flex-wrap gap-x-2 gap-y-1">
        {all.map(([label, href], i) => (
          <li key={href} className="flex gap-2">
            {i < all.length - 1 ? <Link href={href} className="-my-1 py-1 underline underline-offset-4 hover:text-ink">{label}</Link> : <span aria-current="page">{label}</span>}
            {i < all.length - 1 && <span aria-hidden>·</span>}
          </li>
        ))}
      </ol>
      <JsonLd data={crumbsLd(lang, all)} />
    </nav>
  );
}

/** رأس صفحة داخلية */
export const PageHead = ({ crumbs, title, intro, tone = 'bg-sun', children }: { crumbs: [string, string][]; title: string; intro: string; tone?: string; children?: ReactNode }) => (
  <section className={`${tone} text-ink`}>
    <div className="mx-auto max-w-6xl px-5 pb-14 pt-6 md:pb-20 md:pt-8">
      <Crumbs items={crumbs} />
      <h1 className="site-h2 mt-8 max-w-4xl">{title}</h1>
      <p className="mt-5 max-w-2xl text-xl leading-relaxed">{intro}</p>
      {children && <div className="mt-8 flex flex-wrap gap-3">{children}</div>}
    </div>
  </section>
);

export async function JoinBand({ href = '/join', title, text }: { href?: string; title: string; text: string }) {
  const t = await getT();
  return (
    <section className="bg-mint text-ink">
      <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        <h2 className="site-h2 max-w-3xl">{title}</h2>
        <p className="mt-4 max-w-xl text-lg leading-relaxed">{text}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href={href} className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>
          <Link href="/contact" className="site-btn site-btn-lg bg-white text-ink hover:bg-brand-50">{t('اسألنا أولاً')}</Link>
        </div>
      </div>
    </section>
  );
}

/** سؤال وجوابه: قائمة تُفتح بالضغط، أو ظاهرة كلها في صفحة الأسئلة */
export async function Questions({ items, open }: { items: [L, L][]; open?: boolean }) {
  const lang = await getLang();
  if (open) return <div className="space-y-10">{items.map(([q, a]) => <div key={q.ar}><h2 className="font-display text-2xl font-bold">{q[lang]}</h2><p className="mt-3 text-lg leading-relaxed text-slate-600">{mathText(a[lang])}</p></div>)}</div>;
  return (
    <div className="divide-y-2 divide-brand-100">
      {items.map(([q, a]) => (
        <details key={q.ar} className="group py-5 first:pt-0">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-xl font-bold text-ink [&::-webkit-details-marker]:hidden">
            {q[lang]}
            <span className="h-4 w-4 shrink-0 rounded-full bg-brand-200 transition group-open:scale-150 group-open:bg-dot" aria-hidden />
          </summary>
          <p className="mt-3 max-w-xl leading-relaxed text-slate-600">{mathText(a[lang])}</p>
        </details>
      ))}
    </div>
  );
}

/** «حصتان في الأسبوع، مدة كل منها 45 دقيقة» */
export async function Weekly({ n, minutes, className }: { n: number; minutes: number | null; className: string }) {
  const t = await getT(), count = n === 1 ? t('حصة واحدة') : n === 2 ? t('حصتان') : n <= 10 ? t('{0} حصص', n) : t('{0} حصة', n);
  return <p className={className}>{minutes ? t('الآن: {0} في الأسبوع، مدة الحصة {1} دقيقة', count, minutes) : t('الآن: {0} في الأسبوع', count)}</p>;
}
