'use client';
import { tx } from '@/lib/i18n';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2 } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { isoDate } from '@/lib/format';
import { AttendancePage } from '@/components/attendance-page';
import { Loading, cn } from '@/components/ui';
import { time } from '@/components/lessons';
import { sectionLabel } from '@/components/pickers';

interface TodayEntry {
  id: string;
  periodNo: number;
  startsAt?: string | null;
  sectionId: string;
  recorded: boolean;
  section: { name: string; gradeLevel: { name: string } };
  sectionSubject: { subject: { name: string } };
}

export default function TeacherAttendancePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const params = useSearchParams();
  const today = useApi<TodayEntry[]>('/attendance/my-today');
  const [initial, setInitial] = useState(() => {
    const section = params.get('section');
    return section ? { sectionId: section, date: params.get('date') ?? isoDate(), periodNo: Number(params.get('period') ?? 1) } : undefined;
  });
  const [k, setK] = useState(0);
  const strip =
    today.data && today.data.length > 0 ? (
      <div className="no-print mb-4">
        <div className="mb-2 text-sm font-semibold text-slate-600">{tx('حصصك اليوم — اختر حصة لفتح ورقة الحضور')}</div>
        <div className="flex flex-wrap gap-2">
          {today.data.map((e) => {
            const active = initial?.sectionId === e.sectionId && initial?.periodNo === e.periodNo && initial?.date === isoDate();
            return (
              <button
                key={e.id}
                onClick={() => {
                  setInitial({ sectionId: e.sectionId, date: isoDate(), periodNo: e.periodNo });
                  setK((x) => x + 1);
                }}
                className={cn('rounded-lg border px-3 py-2 text-start text-sm transition', active ? 'border-brand-600 bg-brand-50' : 'border-slate-200 bg-white hover:border-brand-300')}
              >
                <div className="font-semibold">
                  {e.startsAt ? `${time(e.startsAt)} · ${e.sectionSubject.subject.name}` : tx('الحصة {0}: {1}', e.periodNo, e.sectionSubject.subject.name)} {e.recorded && <CheckCircle2 className="inline h-4 w-4 text-emerald-600" />}
                </div>
                <div className="text-xs text-slate-500">{sectionLabel(e.section)}</div>
              </button>
            );
          })}
        </div>
      </div>
    ) : null;
  return <AttendancePage key={k} initial={initial} extra={strip} />;
}
