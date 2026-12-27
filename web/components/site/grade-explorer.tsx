'use client';
import Link from 'next/link';
import { useState } from 'react';
import { STAGE_LABELS } from '@/lib/format';
import { periodsLabel, type SiteGrade } from '@/lib/site';

const BARS = ['bg-brand-700', 'bg-dot', 'bg-sun', 'bg-mint'];

/** مواد كل صف كما هي في منهاج المنصة الآن */
export function GradeExplorer({ grades }: { grades: SiteGrade[] }) {
  const [id, setId] = useState(grades[0].id);
  const g = grades.find((x) => x.id === id)!;
  const max = Math.max(1, ...g.subjects.map((s) => s.weeklyPeriods));
  return (
    <div className="grid gap-10 lg:grid-cols-[300px_1fr] lg:gap-16">
      <div className="space-y-6">
        {(['CYCLE1', 'CYCLE2'] as const).map((stage) => (
          <div key={stage} role="group" aria-label={STAGE_LABELS[stage]}>
            <h3 className="mb-3 font-display text-xl font-bold text-ink">{STAGE_LABELS[stage]}</h3>
            <div className="grid grid-cols-6 gap-2 lg:grid-cols-4">
              {grades.filter((x) => x.stage === stage).map((x) => (
                <button key={x.id} type="button" onClick={() => setId(x.id)} aria-pressed={x.id === id} aria-label={x.name} className={`aspect-square rounded-2xl font-display text-2xl font-extrabold tabular transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink ${x.id === id ? 'bg-brand-700 text-white' : 'bg-brand-50 text-brand-800 hover:bg-brand-100'}`}>
                  {x.number}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-3xl font-extrabold text-ink">{g.name}</h3>
          <Link href={`/join?grade=${g.id}`} className="site-btn bg-brand-700 text-white hover:bg-brand-800">سجّل في هذا الصف</Link>
        </div>
        <ul className="mt-6 space-y-3" aria-live="polite">
          {g.subjects.map((s, n) => (
            <li key={s.name} className="grid grid-cols-[8.5rem_1fr] items-center gap-3 sm:grid-cols-[11rem_1fr]">
              <span className="font-medium text-ink">{s.name}</span>
              <span className="flex items-center gap-3">
                <span className={`h-5 rounded-full transition-[width] duration-500 ${BARS[n % BARS.length]}`} style={{ width: `${(s.weeklyPeriods / max) * 68}%` }} />
                <span className="whitespace-nowrap text-sm text-slate-600">{periodsLabel(s.weeklyPeriods)}</span>
              </span>
            </li>
          ))}
        </ul>
        {!g.subjects.length && <p className="mt-6 text-slate-600">لم تُحدَّد مواد هذا الصف بعد.</p>}
      </div>
    </div>
  );
}
