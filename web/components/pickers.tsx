'use client';
import { tx } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { STAGE_LABELS } from '@/lib/format';
import { Select, SearchInput, cn } from './ui';

export interface SectionLite {
  id: string;
  name: string;
  capacity: number;
  room?: string | null;
  gradeLevel: { id: string; name: string; number: number; stage: string };
  homeroomTeacher?: { id: string; user: { fullName: string } } | null;
  homeroomTeacherId?: string | null;
  _count?: { enrollments: number; subjects: number };
}
export interface Year {
  id: string;
  name: string;
  isCurrent: boolean;
  status: 'ACTIVE' | 'ARCHIVED';
  startDate: string;
  endDate: string;
  terms: { id: string; name: string; order: number; weight: number; isCurrent: boolean; startDate: string; endDate: string }[];
  _count?: { sections: number; enrollments: number };
}

/** «الشعبة الصباحية» أو «شعبة أ». شعبة بلا اسم تُعرض باسم صفها وحده */
export const groupLabel = (name: string) => (/^(ال|Morning$|Evening$)/.test(name) ? tx('الشعبة {0}', name) : tx('شعبة {0}', name));
export const sectionLabel = (s: { name: string; gradeLevel: { name: string } }) => (s.name ? `${s.gradeLevel.name} — ${groupLabel(s.name)}` : s.gradeLevel.name);

/** المراحل كما ضبطتها الإدارة: الرمز والاسم بالأعمار. قبل وصولها تُعرض الأسماء المعروفة */
export function useStageLabels(): Record<string, string> {
  const q = useApi<{ code: string; name: string; minAge: number; maxAge: number; isActive: boolean }[]>('/curriculum/stages');
  return q.data ? Object.fromEntries(q.data.filter((s) => s.isActive).map((s) => [s.code, `${s.name} (${tx('{0}–{1} سنة', s.minAge, s.maxAge)})`])) : STAGE_LABELS;
}
export function useSections(yearId?: string) {
  return useApi<SectionLite[]>(`/sections${qs({ yearId })}`);
}
export function useYears() {
  return useApi<Year[]>('/years');
}
export function useCurrentYear() {
  const { data } = useYears();
  return data?.find((y) => y.isCurrent) ?? null;
}

export function SectionSelect({ value, onChange, placeholder = tx('اختر الصف'), yearId, className }: { value: string; onChange: (id: string) => void; placeholder?: string; yearId?: string; className?: string }) {
  const { data } = useSections(yearId);
  return <Select aria-label={tx('الصف')} className={className} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} options={(data ?? []).map((s) => ({ value: s.id, label: sectionLabel(s) }))} />;
}

export function TermSelect({ value, onChange, placeholder, className }: { value: string; onChange: (id: string) => void; placeholder?: string; className?: string }) {
  const { data } = useYears();
  const year = data?.find((y) => y.isCurrent);
  useEffect(() => {
    if (!value && year && placeholder === undefined) {
      const t = year.terms.find((x) => x.isCurrent) ?? year.terms[0];
      if (t) onChange(t.id);
    }
  }, [year, value, onChange, placeholder]);
  return <Select aria-label={placeholder ?? tx('الفصل')} className={className} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))} />;
}

interface StudentHit {
  id: string;
  fullName: string;
  studentNumber: string;
  section: { name: string; gradeLevel: { name: string } } | null;
}
/** بحث واختيار طالب (ضمن نطاق المستخدم) */
export function StudentPicker({ onPick, exclude = [], placeholder = tx('ابحث باسم الطالب أو رقمه…') }: { onPick: (s: StudentHit) => void; exclude?: string[]; placeholder?: string }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [hits, setHits] = useState<StudentHit[]>([]);
  useEffect(() => {
    if (dq.trim().length < 2) return setHits([]);
    api.get<{ items: StudentHit[] }>(`/students${qs({ search: dq, pageSize: 10 })}`).then((r) => setHits(r.items)).catch(() => setHits([]));
  }, [dq]);
  return (
    <div className="relative">
      <SearchInput value={q} onChange={setQ} placeholder={placeholder} />
      {hits.length > 0 && (
        <div className="absolute z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {hits
            .filter((h) => !exclude.includes(h.id))
            .map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  onPick(h);
                  setQ('');
                  setHits([]);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-brand-50"
              >
                <span>{h.fullName}</span>
                <span className="text-xs text-slate-400">
                  {h.studentNumber} {h.section ? `· ${sectionLabel(h.section)}` : ''}
                </span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

/** اختيار الابن لولي الأمر */
export function ChildTabs({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { me } = useSession();
  useEffect(() => {
    if (!value && me.children[0]) onChange(me.children[0].id);
  }, [value, me.children, onChange]);
  if (me.children.length <= 1) return null;
  return (
    <div className="no-print mb-4 flex flex-wrap gap-2">
      {me.children.map((c) => (
        <button
          key={c.id}
          onClick={() => onChange(c.id)}
          className={cn('rounded-full border px-4 py-1.5 text-sm font-medium transition', value === c.id ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-brand-400')}
        >
          {c.fullName}
        </button>
      ))}
    </div>
  );
}
