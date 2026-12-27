'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { Star, Users } from 'lucide-react';
import { useMyTeaching } from '@/components/teaching';
import { Badge, Card, DataState, Empty, PageHeader } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

export default function TeacherClassesPage() {
  const q = useMyTeaching();
  return (
    <div>
      <PageHeader title={tx('مستوياتي وموادي')} subtitle={tx('المواد والمستويات المسندة إليك في السنة الحالية')} />
      <DataState {...q}>
        {(t) => (
          <div className="space-y-5">
            {t.homeroom.length > 0 && (
              <Card title={<span className="flex items-center gap-2"><Star className="h-4 w-4 text-amber-500" /> {tx('أنت مشرف مستوى')}</span>}>
                <div className="flex flex-wrap gap-2">
                  {t.homeroom.map((h) => (
                    <Link key={h.id} href={`/teacher/students?section=${h.id}`} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-900 hover:bg-amber-100">
                      {sectionLabel(h)}
                    </Link>
                  ))}
                </div>
              </Card>
            )}
            {t.sectionSubjects.length === 0 ? (
              <Empty text={tx('لم تُسند إليك أي مادة بعد. تواصل مع الإدارة.')} />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {t.sectionSubjects.map((s) => (
                  <Link key={s.id} href={`/teacher/classes/${s.id}`} className="group rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300 hover:shadow">
                    <div className="mb-2 flex items-start justify-between">
                      <div className="text-lg font-bold text-slate-800 group-hover:text-brand-700">{s.subject.name}</div>
                      <Badge color="brand">{tx('{0} حصص/أسبوع', s.weeklyPeriods)}</Badge>
                    </div>
                    <div className="text-sm text-slate-600">{sectionLabel(s.section)}</div>
                    <div className="mt-3 flex items-center gap-1 text-xs text-slate-500">
                      <Users className="h-3.5 w-3.5" /> {tx('{0} طالب · المعامل {1}', s.section._count.enrollments, s.coefficient)}
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </DataState>
    </div>
  );
}
