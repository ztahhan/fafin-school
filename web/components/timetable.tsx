'use client';
import { tx } from '@/lib/i18n';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from './ui';
import { sectionLabel } from './pickers';

export interface TTEntry {
  id: string;
  day: number;
  periodNo: number;
  room?: string | null;
  sectionId: string;
  sectionSubjectId: string;
  teacherId: string;
  sectionSubject: { subject: { name: string } };
  teacher: { user: { fullName: string } };
  section: { name: string; gradeLevel: { name: string } };
}
export interface TTData {
  entries: TTEntry[];
  days: { day: number; name: string }[];
  periods: { number: number; startTime: string; endTime: string }[];
}

const palette = ['bg-teal-50 border-teal-200', 'bg-sky-50 border-sky-200', 'bg-amber-50 border-amber-200', 'bg-violet-50 border-violet-200', 'bg-rose-50 border-rose-200', 'bg-lime-50 border-lime-200', 'bg-orange-50 border-orange-200', 'bg-cyan-50 border-cyan-200', 'bg-fuchsia-50 border-fuchsia-200', 'bg-emerald-50 border-emerald-200'];
const colorFor = (s: string) => palette[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];

/** شبكة الجدول الأسبوعي. mode=section يعرض الأستاذ، mode=teacher يعرض المستوى */
export function TimetableGrid({ data, mode, onAdd, onDelete }: { data: TTData; mode: 'section' | 'teacher'; onAdd?: (day: number, period: number) => void; onDelete?: (e: TTEntry) => void }) {
  const cell = (day: number, p: number) => data.entries.find((e) => e.day === day && e.periodNo === p);
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-separate border-spacing-1 text-sm">
        <thead>
          <tr>
            <th className="w-24 rounded-lg bg-slate-100 p-2 text-xs text-slate-500">{tx('الحصة')}</th>
            {data.days.map((d) => (
              <th key={d.day} className="rounded-lg bg-brand-700 p-2 text-white">
                {d.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.periods.map((p) => (
            <tr key={p.number}>
              <td className="rounded-lg bg-slate-50 p-2 text-center">
                <div className="font-bold text-slate-700">{p.number}</div>
                <div className="text-[11px] text-slate-400" dir="ltr">
                  {p.startTime}–{p.endTime}
                </div>
              </td>
              {data.days.map((d) => {
                const e = cell(d.day, p.number);
                if (!e)
                  return (
                    <td key={d.day} className="h-16 rounded-lg border border-dashed border-slate-200 p-1 text-center align-middle">
                      {onAdd && (
                        <button onClick={() => onAdd(d.day, p.number)} className="no-print inline-flex h-full w-full items-center justify-center rounded text-slate-300 hover:bg-brand-50 hover:text-brand-600" aria-label={tx('إضافة حصة')}>
                          <Plus className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  );
                return (
                  <td key={d.day} className={cn('group relative h-16 rounded-lg border p-2 align-top', colorFor(e.sectionSubject.subject.name))}>
                    <div className="font-semibold text-slate-800">{e.sectionSubject.subject.name}</div>
                    <div className="text-xs text-slate-600">{mode === 'section' ? e.teacher.user.fullName : `${sectionLabel(e.section)}`}</div>
                    {e.room && <div className="text-[11px] text-slate-400">{tx('قاعة {0}', e.room)}</div>}
                    {onDelete && (
                      <button onClick={() => onDelete(e)} className="no-print absolute end-1 top-1 rounded p-1 text-red-500 hover:bg-red-100 lg:hidden lg:group-hover:block" aria-label={tx('حذف الحصة')}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
