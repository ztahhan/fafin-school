'use client';
import { useT } from '@/lib/lang';
import Link from 'next/link';
import { useState } from 'react';
import type { T } from '@/lib/i18n';
import type { SiteGrade } from '@/lib/site';

const periodsLabel = (n: number, t: T) => (n === 1 ? t('حصة واحدة') : n === 2 ? t('حصتان') : n <= 10 ? t('{0} حصص', n) : t('{0} حصة', n));

const BARS = ['bg-brand-700', 'bg-dot', 'bg-sun', 'bg-mint'];

/** مراحل المنصة ومستوياتها حسب العمر، ومواد كل مستوى كما هي في منهاج المنصة الآن */
export function GradeExplorer({ grades }: { grades: SiteGrade[] }) {
  const t = useT();
  const [id, setId] = useState(grades[0].id);
  const g = grades.find((x) => x.id === id)!;
  const max = Math.max(1, ...g.subjects.map((s) => s.weeklyPeriods));
  return (
    <div className="grid gap-10 lg:grid-cols-[300px_1fr] lg:gap-16">
      <div className="space-y-6">
        {[...new Map(grades.map((x) => [x.stage.name, x.stage])).values()].map((stage) => (
          <div key={stage.name} role="group" aria-label={stage.name}>
            <h3 className="mb-3 font-display text-xl font-bold text-ink">
              {stage.name} <span className="text-base font-medium text-slate-600">{t(stage.maxAge > 10 ? 'من {0} إلى {1} سنة' : 'من {0} إلى {1} سنوات', stage.minAge, stage.maxAge)}</span>
            </h3>
            <div className="grid grid-cols-3 gap-2">
              {grades.filter((x) => x.stage.name === stage.name).map((x) => (
                <button key={x.id} type="button" onClick={() => setId(x.id)} aria-pressed={x.id === id} aria-label={`${x.name}، ${t('عمر {0}', x.age)}`} className={`rounded-2xl py-3 text-center font-display transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink ${x.id === id ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-800 hover:bg-brand-100'}`}>
                  <span className="block text-3xl font-extrabold leading-none tabular">{x.age}</span>
                  <span className="mt-1 block text-sm font-medium">{t(x.age > 10 ? 'سنة' : 'سنوات')}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-3xl font-extrabold text-ink">{g.name}</h3>
          <Link href={`/join?grade=${g.id}`} className="site-btn bg-brand-700 text-white hover:bg-brand-800">{t('سجّل في هذا المستوى')}</Link>
        </div>
        <ul className="mt-6 space-y-3" aria-live="polite">
          {g.subjects.map((s, n) => (
            <li key={s.name} className="grid grid-cols-[8.5rem_1fr] items-center gap-3 sm:grid-cols-[11rem_1fr]">
              <span className="font-medium text-ink">{s.name}</span>
              <span className="flex items-center gap-3">
                <span className={`h-5 rounded-full transition-[width] duration-500 ${BARS[n % BARS.length]}`} style={{ width: `${(s.weeklyPeriods / max) * 68}%` }} />
                <span className="whitespace-nowrap text-sm text-slate-600">{periodsLabel(s.weeklyPeriods, t)}</span>
              </span>
            </li>
          ))}
        </ul>
        {!g.subjects.length && <p className="mt-6 text-slate-600">{t('لم تُحدَّد مواد هذا المستوى بعد.')}</p>}
      </div>
    </div>
  );
}
