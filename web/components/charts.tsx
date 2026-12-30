'use client';
import { clientLang, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Empty } from './ui';

/** لونان مفحوصان لعمى الألوان وللتباين على الأبيض */
export const SERIES = ['#0a8ea3', '#c9741a'];
export interface Series { name: string; values: (number | null)[] }
const rtl = clientLang() === 'ar';
const W = 640, H = 220, L = 52, R = 12, T = 14, B = 28;

const nice = (max: number) => {
  if (max <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((v) => v >= max)!;
};
export const monthLabel = (m: string) => m.length > 7 ? m.slice(5).split('-').reverse().map(Number).join('/') : new Date(`${m}-01T00:00:00Z`).toLocaleDateString(rtl ? 'ar-SY-u-nu-latn' : 'en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** أعمدة للمبالغ والأعداد، وخط للنسب عبر الزمن. الشهر بلا بيانات يبقى فارغاً لا صفراً */
export function TimeChart({ title, months, series, kind = 'column', max, format = String }: { title: string; months: string[]; series: Series[]; kind?: 'column' | 'line'; max?: number; format?: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (!all.length || (kind === 'column' && all.every((v) => v === 0))) return <Empty text={tx('لا بيانات في هذه المدة بعد')} />;
  const top = max ?? nice(Math.max(...all)), low = Math.min(0, ...all);
  const n = months.length, slot = (W - L - R) / n;
  const x = (i: number) => { const v = slot * (i + 0.5); return rtl ? W - L - v : L + v; };
  const y = (v: number) => T + (1 - (v - low) / (top - low)) * (H - T - B);
  const bw = Math.min(24, (slot * 0.7) / series.length);
  const every = Math.ceil(n / 8), ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * top);
  return (
    <figure>
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        {series.length > 1 && series.map((s, i) => <span key={s.name} className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: SERIES[i] }} />{s.name}</span>)}
        <button className="no-print ms-auto text-brand-700 hover:underline" onClick={() => setTable(!table)}>{table ? tx('عرض الرسم') : tx('عرض كجدول')}</button>
      </div>
      {table ? (
        <table className="w-full text-sm">
          <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-1.5 text-start">{tx('الشهر')}</th>{series.map((s) => <th key={s.name} className="py-1.5 text-start">{s.name}</th>)}</tr></thead>
          <tbody>{months.map((m, i) => <tr key={m} className="tabular border-b border-slate-100"><td className="py-1.5">{monthLabel(m)}</td>{series.map((s) => <td key={s.name} dir="ltr" className="py-1.5 text-start rtl:text-right">{s.values[i] === null ? '—' : format(s.values[i]!)}</td>)}</tr>)}</tbody>
        </table>
      ) : (
        <div className="relative">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title} onMouseLeave={() => setAt(null)}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={rtl ? R : L} x2={rtl ? W - L : W - R} y1={y(t)} y2={y(t)} stroke="#e2e8f0" />
                <text x={rtl ? W - L + 6 : L - 6} y={y(t) + 4} textAnchor={rtl ? 'start' : 'end'} direction="ltr" fontSize="11" fill="#4c5b70">{format(t)}</text>
              </g>
            ))}
            {months.map((m, i) => i % every === 0 && <text key={m} x={x(i)} y={H - 8} textAnchor="middle" fontSize="11" fill="#4c5b70">{monthLabel(m)}</text>)}
            {series.map((s, k) => {
              if (kind === 'column')
                return s.values.map((v, i) => {
                  if (!v) return null;
                  const cx = x(i) + (rtl ? -1 : 1) * (k - (series.length - 1) / 2) * (bw + 2), a = Math.min(y(v), y(0)), h = Math.abs(y(v) - y(0)), r = Math.min(4, h);
                  return <path key={i} fill={SERIES[k]} opacity={at === null || at === i ? 1 : 0.45} d={v > 0 ? `M${cx - bw / 2} ${a + h}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}v${h - r}z` : `M${cx - bw / 2} ${a}h${bw}v${h}h${-bw}z`} />;
                });
              const pts = s.values.map((v, i) => (v === null ? null : { i, v }));
              const d = pts.map((p, i) => (p ? `${i && pts[i - 1] ? 'L' : 'M'}${x(p.i)} ${y(p.v)}` : '')).join('');
              return (
                <g key={s.name}>
                  <path d={d} fill="none" stroke={SERIES[k]} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
                  {pts.map((p) => p && <circle key={p.i} cx={x(p.i)} cy={y(p.v)} r={at === p.i ? 6 : 4.5} fill={SERIES[k]} stroke="#fff" strokeWidth="2" />)}
                </g>
              );
            })}
            {at !== null && kind === 'line' && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} stroke="#94a3b8" />}
            {months.map((m, i) => <rect key={m} x={x(i) - slot / 2} y={0} width={slot} height={H} fill="transparent" onMouseEnter={() => setAt(i)} onClick={() => setAt(i)} />)}
          </svg>
          {at !== null && (
            <div className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg" style={{ left: `${Math.min(85, Math.max(15, (x(at) / W) * 100))}%` }}>
              <div className="mb-1 font-semibold text-slate-700">{monthLabel(months[at])}</div>
              {series.map((s, k) => <div key={s.name} className="flex items-center gap-1.5 whitespace-nowrap text-slate-600"><i className="h-2 w-2 rounded-sm" style={{ background: SERIES[k] }} />{s.name}: <b dir="ltr" className="tabular text-slate-800">{s.values[at] === null ? '—' : format(s.values[at]!)}</b></div>)}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

/** مقارنة أفقية: الاسم والشريط والقيمة، فلا يحتاج إلى مفتاح ألوان */
export function BarList({ rows, max, format = String }: { rows: { name: string; value: number | null; hint?: string }[]; max?: number; format?: (n: number) => string }) {
  if (!rows.length) return <Empty text={tx('لا بيانات في هذه المدة بعد')} />;
  const top = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.name} className="grid grid-cols-[minmax(6rem,11rem)_1fr_auto] items-center gap-3 text-sm">
          <span className="text-slate-700">{r.name}{r.hint && <span className="block text-xs text-slate-500">{r.hint}</span>}</span>
          <span className="h-3 rounded bg-slate-100"><span className="block h-3 rounded-e" style={{ width: `${Math.max(0, Math.min(100, ((r.value ?? 0) / top) * 100))}%`, background: SERIES[0] }} /></span>
          <b dir="ltr" className="tabular text-slate-800">{r.value === null ? '—' : format(r.value)}</b>
        </li>
      ))}
    </ul>
  );
}

/** تنزيل CSV يفتح بالعربية في Excel. الخلية التي تبدأ بعلامة صيغة تُحيّد فلا تُنفذ */
export function downloadCsv(name: string, rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  a.download = `${name}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
