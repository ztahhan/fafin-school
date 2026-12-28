'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { BookOpen, CalendarDays, CheckCircle2, ClipboardList, Clock, GraduationCap, Layers, NotebookPen } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { fmtDateTime, isoDate } from '@/lib/format';
import { Badge, Card, DataState, Empty, LinkButton, PageHeader, StatCard } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

interface TeacherDash {
  year: { name: string };
  counts: { classes: number; students: number; drafts: number; notes: number; todayPeriods: number };
  classes: { id: string; subject: { name: string }; section: { name: string; gradeLevel: { name: string }; _count: { enrollments: number } } }[];
  today: { id: string; periodNo: number; sectionId: string; recorded: boolean; section: { name: string; gradeLevel: { name: string } }; sectionSubject: { subject: { name: string } } }[];
  returned: { id: string; title: string; reviewNote: string | null; sectionSubject: { subject: { name: string } } }[];
  homework: { id: string; title: string; dueDate: string; sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } } }[];
}

export default function TeacherDashboard() {
  const q = useApi<TeacherDash>('/dashboard/teacher');
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-5">
          <PageHeader title={tx('لوحة الأستاذ')} subtitle={tx('السنة الدراسية {0}', d.year.name)} />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label={tx('المواد والمستويات')} value={d.counts.classes} icon={<Layers className="h-5 w-5" />} href="/teacher/classes" />
            <StatCard label={tx('طلابي')} value={d.counts.students} icon={<GraduationCap className="h-5 w-5" />} color="blue" href="/teacher/students" />
            <StatCard label={tx('حصص اليوم')} value={d.counts.todayPeriods} icon={<CalendarDays className="h-5 w-5" />} color="purple" href="/teacher/attendance" />
            <StatCard label={tx('تقييمات مسودة')} value={d.counts.drafts} icon={<ClipboardList className="h-5 w-5" />} color="amber" href="/teacher/assessments" />
            <StatCard label={tx('ملاحظاتي')} value={d.counts.notes} icon={<NotebookPen className="h-5 w-5" />} color="green" href="/teacher/notes" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card title={tx('حصص اليوم وتسجيل الحضور')} className="lg:col-span-2" padded={false}>
              {d.today.length === 0 ? (
                <Empty text={tx('لا توجد حصص لك اليوم')} />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {d.today.map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-50 font-bold text-brand-700">{e.periodNo > 100 ? <Clock className="h-4 w-4" /> : e.periodNo}</span>
                      <div className="flex-1">
                        <div className="font-medium">{e.sectionSubject.subject.name}</div>
                        <div className="text-xs text-slate-500">{sectionLabel(e.section)}</div>
                      </div>
                      {e.recorded ? (
                        <Badge color="green"><CheckCircle2 className="me-1 h-3 w-3" /> {tx('سُجّل الحضور')}</Badge>
                      ) : (
                        <LinkButton size="sm" variant="primary" href={`/teacher/attendance?section=${e.sectionId}&period=${e.periodNo}&date=${isoDate()}`}>
                          {tx('تسجيل الحضور')}
                        </LinkButton>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card title={tx('تقييمات أعادتها الإدارة للتعديل')}>
              {d.returned.length === 0 ? (
                <p className="text-sm text-slate-400">{tx('لا يوجد')}</p>
              ) : (
                <ul className="space-y-2 text-sm">
                  {d.returned.map((a) => (
                    <li key={a.id} className="rounded-lg bg-amber-50 p-2">
                      <Link href={`/teacher/assessments/${a.id}`} className="font-medium text-amber-900 hover:underline">
                        {a.sectionSubject.subject.name}: {a.title}
                      </Link>
                      {a.reviewNote && <div className="text-xs text-amber-800">{a.reviewNote}</div>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={tx('موادي ومستوياتي')} padded={false}>
              <ul className="divide-y divide-slate-100">
                {d.classes.map((c) => (
                  <li key={c.id}>
                    <Link href={`/teacher/classes/${c.id}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50">
                      <span className="font-medium">{c.subject.name}</span>
                      <span className="text-sm text-slate-500">{tx('{0} · {1} طالب', sectionLabel(c.section), c.section._count.enrollments)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={tx('واجبات قادمة')} padded={false}>
              {d.homework.length === 0 ? (
                <Empty text={tx('لا توجد واجبات قادمة')} />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {d.homework.map((h) => (
                    <li key={h.id}>
                      <Link href={`/teacher/homework/${h.id}`} className="flex items-center justify-between px-4 py-2.5 hover:bg-slate-50">
                        <span>
                          <BookOpen className="me-1 inline h-4 w-4 text-brand-600" />
                          {h.title} <span className="text-xs text-slate-400">({h.sectionSubject.subject.name} — {sectionLabel(h.sectionSubject.section)})</span>
                        </span>
                        <span className="text-xs text-slate-500">{fmtDateTime(h.dueDate)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </DataState>
  );
}
