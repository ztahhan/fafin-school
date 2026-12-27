'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { AlertTriangle, BookOpen, ClipboardCheck, GraduationCap, Layers, Library, UserX, Users, UsersRound } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { AUDIT_ACTIONS, fmtDateTime, STAGE_LABELS } from '@/lib/format';
import { Badge, Card, DataState, Empty, LinkButton, PageHeader, StatCard, Table, Td, Th } from '@/components/ui';

interface AdminDash {
  year: { name: string; terms: { name: string; isCurrent: boolean }[] } | null;
  counts: {
    students: number;
    teachers: number;
    guardians: number;
    sections: number;
    subjects: number;
    sectionSubjects: number;
    uncovered: number;
    subjectsShort: number;
    teachersWithoutSubjects: number;
    pendingApprovals: number;
    todaySessions: number;
    todayAbsent: number;
    homeworkWeek: number;
    unenrolled: number;
  };
  pending: { id: string; title: string; submittedAt: string; sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } }; teacher: { user: { fullName: string } } | null }[];
  recentAudit: { id: string; action: string; createdAt: string; user: { fullName: string } | null }[];
  byGrade: { name: string; stage: string; students: number; sections: number; defaultSections: number }[];
}

export default function AdminDashboard() {
  const q = useApi<AdminDash>('/dashboard/admin');
  return (
    <DataState {...q}>
      {(d) => {
        const max = Math.max(1, ...d.byGrade.map((g) => g.students));
        return (
          <div className="space-y-5">
            <PageHeader
              title={tx('لوحة تحكم الإدارة')}
              subtitle={d.year ? tx('السنة الدراسية {0} — {1}', d.year.name, d.year.terms.find((t) => t.isCurrent)?.name ?? '') : tx('لم تُحدد السنة الدراسية الحالية بعد')}
            />
            {!d.year && (
              <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                <AlertTriangle className="h-5 w-5" /> {tx('ابدأ بإنشاء السنة الدراسية والفصول من')}
                <Link href="/admin/settings" className="font-bold underline">
                  {tx('الإعدادات')}
                </Link>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard label={tx('إجمالي الشعب')} value={d.counts.sections} icon={<Layers />} color="green" href="/admin/classes" hint={tx('المعتمد {0} شعبة', d.byGrade.reduce((a, g) => a + g.defaultSections, 0))} />
              <StatCard label={tx('إجمالي المواد')} value={d.counts.subjects} icon={<Library />} color="blue" href="/admin/subjects" hint={d.counts.subjectsShort ? tx('{0} مادة ينقصها معلمون', d.counts.subjectsShort) : tx('{0} مادة مقررة في الشعب', d.counts.sectionSubjects)} />
              <StatCard label={tx('إجمالي المعلمين')} value={d.counts.teachers} icon={<Users />} color="purple" href="/admin/teachers" hint={d.counts.teachersWithoutSubjects ? tx('{0} بلا مواد مرتبطة', d.counts.teachersWithoutSubjects) : undefined} />
              <StatCard label={tx('مواد في الشعب بلا معلم')} value={d.counts.uncovered} icon={<AlertTriangle />} color={d.counts.uncovered ? 'red' : 'green'} href="/admin/assignments" />
              <StatCard label={tx('الطلاب الفعّالون')} value={d.counts.students} icon={<GraduationCap />} href="/admin/students" />
              <StatCard label={tx('أولياء الأمور')} value={d.counts.guardians} icon={<UsersRound />} color="purple" href="/admin/parents" />
              <StatCard label={tx('علامات بانتظار الاعتماد')} value={d.counts.pendingApprovals} icon={<ClipboardCheck />} color="amber" href="/admin/grades" />
              <StatCard label={tx('غياب اليوم')} value={d.counts.todayAbsent} icon={<UserX />} color="red" hint={tx('{0} حصة مسجلة اليوم', d.counts.todaySessions)} href="/admin/attendance" />
              <StatCard label={tx('واجبات خلال 7 أيام')} value={d.counts.homeworkWeek} icon={<BookOpen />} color="blue" href="/admin/homework" />
              <StatCard label={tx('طلاب غير مسجلين في شعبة')} value={d.counts.unenrolled} icon={<AlertTriangle />} color={d.counts.unenrolled ? 'red' : 'green'} href="/admin/students?unassigned=true" />
            </div>
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
              <Card title={tx('علامات بانتظار الاعتماد')} className="lg:col-span-2" padded={false} actions={<LinkButton href="/admin/grades" size="sm">{tx('عرض الكل')}</LinkButton>}>
                {d.pending.length === 0 ? (
                  <Empty text={tx('لا توجد علامات بانتظار الاعتماد')} />
                ) : (
                  <Table>
                    <thead>
                      <tr>
                        <Th>{tx('التقييم')}</Th>
                        <Th>{tx('المادة')}</Th>
                        <Th>{tx('الشعبة')}</Th>
                        <Th>{tx('الأستاذ')}</Th>
                        <Th>{tx('أُرسل')}</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.pending.map((a) => (
                        <tr key={a.id} className="hover:bg-slate-50">
                          <Td>
                            <Link href={`/admin/grades/${a.id}`} className="font-medium text-brand-700 hover:underline">
                              {a.title}
                            </Link>
                          </Td>
                          <Td>{a.sectionSubject.subject.name}</Td>
                          <Td>
                            {a.sectionSubject.section.gradeLevel.name} {a.sectionSubject.section.name}
                          </Td>
                          <Td className="text-slate-500">{a.teacher?.user.fullName}</Td>
                          <Td className="text-xs text-slate-500">{fmtDateTime(a.submittedAt)}</Td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                )}
              </Card>
              <Card title={tx('الطلاب والشعب حسب الصفوف')}>
                <div className="space-y-2">
                  {d.byGrade.map((g) => (
                    <div key={g.name} className="flex items-center gap-2 text-sm">
                      <span className="w-24 shrink-0 truncate">{g.name}</span>
                      <span
                        className={`w-10 shrink-0 rounded text-center text-xs tabular ${g.sections === g.defaultSections ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'}`}
                        title={tx('{0} شعبة من {1} معتمدة', g.sections, g.defaultSections)}
                      >
                        {tx('{0} ش', g.sections)}
                      </span>
                      <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className={g.stage === 'CYCLE1' ? 'h-full bg-brand-500' : 'h-full bg-sun'} style={{ width: `${(g.students / max) * 100}%` }} />
                      </div>
                      <span className="w-8 text-end text-xs tabular">{g.students}</span>
                    </div>
                  ))}
                  <div className="flex gap-3 pt-2 text-xs text-slate-500">
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-brand-500" /> {STAGE_LABELS.CYCLE1}
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-sun" /> {STAGE_LABELS.CYCLE2}
                    </span>
                  </div>
                </div>
              </Card>
            </div>
            <Card title={tx('آخر العمليات')} padded={false} actions={<LinkButton href="/admin/audit" size="sm">{tx('سجل العمليات')}</LinkButton>}>
              <ul className="divide-y divide-slate-100">
                {d.recentAudit.map((l) => (
                  <li key={l.id} className="flex items-center justify-between px-4 py-2 text-sm">
                    <span>
                      <Badge>{AUDIT_ACTIONS[l.action] ?? l.action}</Badge> <span className="text-slate-600">{l.user?.fullName ?? tx('النظام')}</span>
                    </span>
                    <span className="text-xs text-slate-400">{fmtDateTime(l.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        );
      }}
    </DataState>
  );
}
