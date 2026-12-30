'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { BookOpen, CalendarX, Megaphone, NotebookPen } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtNum } from '@/lib/format';
import { Card, DataState, Empty, LinkButton, PageHeader } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

interface ParentDash {
  year: { name: string } | null;
  recentAnnouncements: number;
  children: {
    id: string;
    fullName: string;
    studentNumber: string;
    section: { name: string; gradeLevel: { name: string } } | null;
    absences: number;
    upcomingHomework: number;
    notes: number;
    recentScores: { subject: string; title: string; value: number | null; absent: boolean; maxScore: number }[];
  }[];
}

export default function ParentHome() {
  const { me } = useSession();
  const q = useApi<ParentDash>('/dashboard/parent');
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-5">
          <PageHeader hero title={tx('أهلاً {0}', me.fullName)} subtitle={d.year ? tx('متابعة أبنائك في السنة الدراسية {0}', d.year.name) : tx('متابعة أبنائك')} />
          {d.recentAnnouncements > 0 && (
            <Link href="/parent/announcements" className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900 hover:bg-sky-100">
              <Megaphone className="h-5 w-5" /> {tx('لديك {0} إعلان جديد من الإدارة خلال الأسبوعين الماضيين', d.recentAnnouncements)}
            </Link>
          )}
          {d.children.length === 0 ? (
            <Empty text={tx('لا يوجد أبناء مرتبطون بحسابك. تواصل مع الإدارة.')} />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {d.children.map((c) => (
                <Card
                  key={c.id}
                  title={
                    <div>
                      <div className="text-lg">{c.fullName}</div>
                      <div className="text-xs font-normal text-slate-500">{c.section ? sectionLabel(c.section) : tx('غير مسجل في صف')} · {c.studentNumber}</div>
                    </div>
                  }
                  actions={<><LinkButton size="sm" variant="primary" href={`/parent/children/${c.id}?tab=learning`}>{tx('التعلّم')}</LinkButton><LinkButton size="sm" href={`/parent/children/${c.id}`}>{tx('الملف الكامل')}</LinkButton></>}
                >
                  <div className="mb-4 grid grid-cols-3 gap-2 text-center">
                    <Link href="/parent/attendance" className="rounded-lg bg-red-50 p-2 hover:bg-red-100">
                      <CalendarX className="mx-auto h-5 w-5 text-red-600" />
                      <div className="text-lg font-bold text-red-700">{c.absences}</div>
                      <div className="text-xs text-red-800">{tx('غياب')}</div>
                    </Link>
                    <Link href="/parent/homework" className="rounded-lg bg-amber-50 p-2 hover:bg-amber-100">
                      <BookOpen className="mx-auto h-5 w-5 text-amber-600" />
                      <div className="text-lg font-bold text-amber-700">{c.upcomingHomework}</div>
                      <div className="text-xs text-amber-800">{tx('واجبات قادمة')}</div>
                    </Link>
                    <Link href="/parent/notes" className="rounded-lg bg-sky-50 p-2 hover:bg-sky-100">
                      <NotebookPen className="mx-auto h-5 w-5 text-sky-600" />
                      <div className="text-lg font-bold text-sky-700">{c.notes}</div>
                      <div className="text-xs text-sky-800">{tx('ملاحظات')}</div>
                    </Link>
                  </div>
                  <div className="text-sm font-semibold text-slate-600">{tx('آخر العلامات المعتمدة')}</div>
                  {c.recentScores.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-400">{tx('لا توجد علامات معتمدة بعد')}</p>
                  ) : (
                    <ul className="mt-1 divide-y divide-slate-100 text-sm">
                      {c.recentScores.map((s, i) => (
                        <li key={i} className="flex justify-between py-1.5">
                          <span>
                            {s.subject} <span className="text-xs text-slate-400">— {s.title}</span>
                          </span>
                          <span className="font-semibold">{s.absent ? tx('غائب') : `${fmtNum(s.value)} / ${s.maxScore}`}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href="/parent/grades" className="mt-2 inline-block text-xs font-medium text-brand-700 hover:underline">
                    {tx('كل العلامات والمعدلات ←')}
                  </Link>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </DataState>
  );
}
