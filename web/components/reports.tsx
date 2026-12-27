'use client';
import { tx, tr } from '@/lib/i18n';
import { ReactNode, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { downloadFile, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { ATTENDANCE_LABELS, fmtDate, fmtNum, GENDER_LABELS, isoDate, scoreColor, STAGE_LABELS } from '@/lib/format';
import { useFeedback } from './feedback';
import { sectionLabel, SectionSelect, StudentPicker } from './pickers';
import { Badge, Button, Card, DataState, Empty, Field, Input, PageHeader, StatCard, Table, Tabs, Td, Th, cn } from './ui';

function ReportActions({ excel, name }: { excel?: string; name: string }) {
  const { can } = useSession();
  const fb = useFeedback();
  const [busy, setBusy] = useState(false);
  return (
    <div className="no-print flex gap-2">
      <Button variant="secondary" size="sm" onClick={() => window.print()}>
        <Printer className="h-4 w-4" /> {tx('طباعة / حفظ PDF')}
      </Button>
      {excel && can('reports.export') && (
        <Button
          variant="secondary"
          size="sm"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await downloadFile(excel, `${name}.xlsx`);
              fb.success(tx('تم تنزيل ملف Excel'));
            } catch (e) {
              fb.error(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <FileSpreadsheet className="h-4 w-4" /> {tx('تصدير Excel')}
        </Button>
      )}
    </div>
  );
}

function PrintHeader({ title, sub }: { title: string; sub?: ReactNode }) {
  const { me } = useSession();
  return (
    <div className="mb-4 flex items-center gap-4 border-b-2 border-brand-700 pb-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/harf/logo.svg" alt={tx('شعار حرف')} width={640} height={366} className="h-16 w-auto shrink-0 print:h-20" />
      <div className="flex-1 text-center">
        <div className="text-lg font-bold text-brand-800">{tr(me.school.name)}</div>
        <div className="text-base font-semibold">{title}</div>
        {sub && <div className="text-sm text-slate-500">{sub}</div>}
        <div className="print-only text-xs text-slate-400">{tx('تاريخ الطباعة: {0}', fmtDate(new Date()))}</div>
      </div>
      <div className="h-16 w-16 shrink-0 print:h-20 print:w-20" aria-hidden />
    </div>
  );
}

// =============================================================== كشف علامات الطالب
interface Transcript {
  school: { name: string; principal: string | null };
  student: { id: string; fullName: string; studentNumber: string; gender: string; birthDate: string | null; motherName: string | null };
  year: { name: string } | null;
  enrollment: { section: { name: string; gradeLevel: { name: string } } } | null;
  terms: { id: string; name: string; weight: number }[];
  passMark: number;
  approvedOnly: boolean;
  result: { subjects: { sectionSubjectId: string; subjectName: string; coefficient: number; terms: Record<string, number | null>; year: number | null }[]; termOverall: Record<string, number | null>; yearOverall: number | null; rank?: number; passed: boolean | null } | null;
  classSize: number;
  attendance: Record<string, number>;
}
export function TranscriptReport({ studentId }: { studentId: string }) {
  const q = useApi<Transcript>(`/reports/student/${studentId}/transcript`);
  return (
    <DataState {...q}>
      {(t) => (
        <Card className="print-area" title={tx('كشف علامات الطالب')} actions={<ReportActions excel={`/reports/student/${studentId}/transcript?format=xlsx`} name={tx('كشف-{0}', t.student.fullName)} />}>
          <PrintHeader title={tx('كشف علامات الطالب')} sub={t.year?.name} />
          {!t.enrollment ? (
            <Empty text={tx('الطالب غير مسجل في السنة الحالية')} />
          ) : (
            <>
              <div className="mb-4 grid gap-2 text-sm sm:grid-cols-3">
                <div>
                  {tx('الاسم:')} <b>{t.student.fullName}</b>
                </div>
                <div>
                  {tx('رقم الطالب:')} <b>{t.student.studentNumber}</b>
                </div>
                <div>
                  {tx('الصف والشعبة:')} <b>{sectionLabel(t.enrollment.section)}</b>
                </div>
                <div>{tx('اسم الأم: {0}', t.student.motherName ?? '—')}</div>
                <div>{tx('الجنس: {0}', GENDER_LABELS[t.student.gender])}</div>
                <div>{tx('تاريخ الميلاد: {0}', fmtDate(t.student.birthDate))}</div>
              </div>
              <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-brand-700 text-white">
                    <th className="border border-brand-800 p-2 text-start">{tx('المادة')}</th>
                    <th className="border border-brand-800 p-2">{tx('المعامل')}</th>
                    {t.terms.map((x) => (
                      <th key={x.id} className="border border-brand-800 p-2">
                        {x.name}
                      </th>
                    ))}
                    <th className="border border-brand-800 p-2">{tx('المعدل السنوي')}</th>
                  </tr>
                </thead>
                <tbody>
                  {t.result?.subjects.map((s) => (
                    <tr key={s.sectionSubjectId}>
                      <td className="border border-slate-300 p-2 font-medium">{s.subjectName}</td>
                      <td className="border border-slate-300 p-2 text-center tabular">{s.coefficient}</td>
                      {t.terms.map((x) => (
                        <td key={x.id} className={cn('border border-slate-300 p-2 text-center tabular', scoreColor(s.terms[x.id], t.passMark))}>
                          {fmtNum(s.terms[x.id])}
                        </td>
                      ))}
                      <td className={cn('border border-slate-300 p-2 text-center font-bold tabular', scoreColor(s.year, t.passMark))}>{fmtNum(s.year)}</td>
                    </tr>
                  ))}
                  <tr className="bg-brand-50 font-bold">
                    <td className="border border-slate-300 p-2" colSpan={2}>
                      {tx('المعدل العام')}
                    </td>
                    {t.terms.map((x) => (
                      <td key={x.id} className="border border-slate-300 p-2 text-center tabular">
                        {fmtNum(t.result?.termOverall[x.id])}
                      </td>
                    ))}
                    <td className="border border-slate-300 p-2 text-center tabular">{fmtNum(t.result?.yearOverall)}</td>
                  </tr>
                </tbody>
              </table>
              </div>
              <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
                <div>
                  {tx('الترتيب في الشعبة:')} <b>{t.result?.rank ? tx('{0} من {1}', t.result.rank, t.classSize) : '—'}</b>
                </div>
                <div>
                  {tx('النتيجة:')} {t.result?.passed == null ? '—' : t.result.passed ? <Badge color="green">{tx('ناجح')}</Badge> : <Badge color="red">{tx('دون الحد المطلوب')}</Badge>}
                </div>
                <div>
                  {tx('الغياب: {0} · التأخر: {1} · المبرر: {2}', t.attendance.ABSENT ?? 0, t.attendance.LATE ?? 0, t.attendance.EXCUSED ?? 0)}
                </div>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                {tx('علامة النجاح: {0}. {1}', t.passMark, t.approvedOnly ? tx('يعتمد الكشف على العلامات المعتمدة فقط.') : tx('يشمل الكشف جميع العلامات المسجلة (بما فيها غير المعتمدة).'))}
              </p>
              <div className="mt-10 hidden justify-between text-sm print:flex">
                <div>{tx('توقيع مربي الصف: ................')}</div>
                <div>{tx('المدير: {0}', t.school.principal ?? '................')}</div>
              </div>
            </>
          )}
        </Card>
      )}
    </DataState>
  );
}

// =============================================================== نتائج الشعبة
interface SectionReportData {
  section: { name: string; gradeLevel: { name: string }; year: { name: string } };
  terms: { id: string; name: string }[];
  passMark: number;
  subjects: { id: string; name: string; coefficient: number }[];
  results: { studentId: string; fullName: string; studentNumber: string; subjects: { sectionSubjectId: string; year: number | null }[]; yearOverall: number | null; rank?: number; passed: boolean | null }[];
  stats: { students: number; average: number | null; passed: number; failed: number; subjects: { sectionSubjectId: string; subject: string; average: number | null; passRate: number | null; max: number | null; min: number | null }[] };
}
export function SectionReport({ sectionId }: { sectionId: string }) {
  const { me } = useSession();
  const [approvedOnly, setApprovedOnly] = useState(true);
  const q = useApi<SectionReportData>(`/reports/section/${sectionId}/grades${qs({ approvedOnly: me.role === 'ADMIN' ? approvedOnly : undefined })}`);
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label={tx('عدد الطلاب')} value={d.stats.students} />
            <StatCard label={tx('متوسط الشعبة')} value={fmtNum(d.stats.average)} />
            <StatCard label={tx('ناجحون')} value={d.stats.passed} color="green" />
            <StatCard label={tx('دون الحد')} value={d.stats.failed} color="red" />
          </div>
          <Card
            padded={false}
            title={tx('نتائج الطلاب')}
            actions={
              <>
                {me.role === 'ADMIN' && (
                  <label className="flex items-center gap-1 text-xs">
                    <input type="checkbox" checked={approvedOnly} onChange={(e) => setApprovedOnly(e.target.checked)} /> {tx('المعتمدة فقط')}
                  </label>
                )}
                <ReportActions excel={`/reports/section/${sectionId}/grades?format=xlsx&approvedOnly=${approvedOnly}`} name={tx('نتائج-الشعبة')} />
              </>
            }
          >
            <div className="p-4">
              <PrintHeader title={tx('نتائج {0}', sectionLabel(d.section))} sub={d.section.year.name} />
            </div>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الترتيب')}</Th>
                  <Th>{tx('الطالب')}</Th>
                  {d.subjects.map((s) => (
                    <Th key={s.id} className="text-center">
                      {s.name}
                    </Th>
                  ))}
                  <Th className="bg-brand-50 text-center">{tx('المعدل')}</Th>
                  <Th>{tx('النتيجة')}</Th>
                </tr>
              </thead>
              <tbody>
                {d.results
                  .slice()
                  .sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999))
                  .map((r) => (
                    <tr key={r.studentId} className="hover:bg-slate-50">
                      <Td className="tabular">{r.rank ?? '—'}</Td>
                      <Td className="font-medium">{r.fullName}</Td>
                      {d.subjects.map((s) => {
                        const v = r.subjects.find((x) => x.sectionSubjectId === s.id)?.year ?? null;
                        return (
                          <Td key={s.id} className={cn('text-center tabular', scoreColor(v, d.passMark))}>
                            {fmtNum(v, 1)}
                          </Td>
                        );
                      })}
                      <Td className={cn('bg-brand-50/50 text-center font-bold tabular', scoreColor(r.yearOverall, d.passMark))}>{fmtNum(r.yearOverall)}</Td>
                      <Td>{r.passed == null ? '—' : r.passed ? <Badge color="green">{tx('ناجح')}</Badge> : <Badge color="red">{tx('راسب')}</Badge>}</Td>
                    </tr>
                  ))}
              </tbody>
            </Table>
          </Card>
          <Card padded={false} title={tx('إحصائيات المواد')}>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('المادة')}</Th>
                  <Th>{tx('المتوسط')}</Th>
                  <Th>{tx('نسبة النجاح')}</Th>
                  <Th>{tx('الأعلى')}</Th>
                  <Th>{tx('الأدنى')}</Th>
                </tr>
              </thead>
              <tbody>
                {d.stats.subjects.map((s) => (
                  <tr key={s.sectionSubjectId}>
                    <Td className="font-medium">{s.subject}</Td>
                    <Td className="tabular">{fmtNum(s.average)}</Td>
                    <Td>
                      <Bar value={s.passRate} />
                    </Td>
                    <Td className="tabular">{fmtNum(s.max)}</Td>
                    <Td className="tabular">{fmtNum(s.min)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}
    </DataState>
  );
}

function Bar({ value }: { value: number | null }) {
  if (value == null) return <span className="text-slate-400">—</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-28 overflow-hidden rounded-full bg-slate-100">
        <div className={cn('h-full rounded-full', value >= 75 ? 'bg-emerald-500' : value >= 50 ? 'bg-amber-500' : 'bg-red-500')} style={{ width: `${Math.min(100, value)}%` }} />
      </div>
      <span className="text-xs tabular">{value}%</span>
    </div>
  );
}

// =============================================================== الحضور
interface AttendanceReportData {
  from: string;
  to: string;
  rows: { studentId: string; fullName: string; studentNumber: string; section: string; present: number; absent: number; late: number; excused: number; total: number; rate: number | null }[];
  totals: { present: number; absent: number; late: number; excused: number; rate: number | null };
}
export function AttendanceReport() {
  const [sectionId, setSectionId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState(isoDate());
  const params = qs({ sectionId, from, to });
  const q = useApi<AttendanceReportData>(`/reports/attendance${params}`);
  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tx('الشعبة')}>
            <SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل الشعب ضمن صلاحياتك')} />
          </Field>
          <Field label={tx('من تاريخ')}>
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label={tx('إلى تاريخ')}>
            <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
      </Card>
      <DataState {...q}>
        {(d) => (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <StatCard label={tx('نسبة الحضور')} value={d.totals.rate != null ? `${d.totals.rate}%` : '—'} color="green" />
              {(['present', 'absent', 'late', 'excused'] as const).map((k) => (
                <StatCard key={k} label={ATTENDANCE_LABELS[k.toUpperCase()]} value={d.totals[k]} color={k === 'absent' ? 'red' : k === 'late' ? 'amber' : 'brand'} />
              ))}
            </div>
            <Card padded={false} title={tx('تفاصيل الطلاب')} actions={<ReportActions excel={`/reports/attendance${params}${params ? '&' : '?'}format=xlsx`} name={tx('تقرير-الحضور')} />}>
              <div className="p-4 pb-0">
                <PrintHeader title={tx('تقرير الحضور والغياب')} sub={`${fmtDate(d.from)} — ${fmtDate(d.to)}`} />
              </div>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('الطالب')}</Th>
                    <Th>{tx('الشعبة')}</Th>
                    <Th>{tx('حضور')}</Th>
                    <Th>{tx('غياب')}</Th>
                    <Th>{tx('تأخر')}</Th>
                    <Th>{tx('مبرر')}</Th>
                    <Th>{tx('نسبة الحضور')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.rows
                    .slice()
                    .sort((a, b) => b.absent - a.absent)
                    .map((r) => (
                      <tr key={r.studentId}>
                        <Td className="font-medium">{r.fullName}</Td>
                        <Td>{r.section}</Td>
                        <Td className="tabular">{r.present}</Td>
                        <Td className={cn('tabular', r.absent > 3 && 'font-bold text-red-600')}>{r.absent}</Td>
                        <Td className="tabular">{r.late}</Td>
                        <Td className="tabular">{r.excused}</Td>
                        <Td>
                          <Bar value={r.rate} />
                        </Td>
                      </tr>
                    ))}
                </tbody>
              </Table>
            </Card>
          </>
        )}
      </DataState>
    </div>
  );
}

// =============================================================== الواجبات
export function HomeworkReport() {
  const [sectionId, setSectionId] = useState('');
  const q = useApi<{ id: string; title: string; subject: string; section: string; teacher: string; dueDate: string; students: number; submitted: number; late: number; missing: number; completion: number | null }[]>(`/reports/homework${qs({ sectionId })}`);
  return (
    <Card padded={false} title={tx('تقرير الواجبات')} actions={<><SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل الشعب')} className="w-52" /><ReportActions excel={`/reports/homework${qs({ sectionId, format: 'xlsx' })}`} name={tx('تقرير-الواجبات')} /></>}>
      <DataState {...q} empty={(d) => d.length === 0}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('الواجب')}</Th>
                <Th>{tx('المادة')}</Th>
                <Th>{tx('الشعبة')}</Th>
                <Th>{tx('الأستاذ')}</Th>
                <Th>{tx('التسليم')}</Th>
                <Th>{tx('سلّموا')}</Th>
                <Th>{tx('لم يسلّم')}</Th>
                <Th>{tx('نسبة الإنجاز')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <Td className="font-medium">{r.title}</Td>
                  <Td>{r.subject}</Td>
                  <Td>{r.section}</Td>
                  <Td className="text-slate-500">{r.teacher}</Td>
                  <Td>{fmtDate(r.dueDate)}</Td>
                  <Td className="tabular">
                    {r.submitted}/{r.students}
                  </Td>
                  <Td className="tabular text-red-600">{r.missing}</Td>
                  <Td>
                    <Bar value={r.completion} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}

// =============================================================== أداء الأساتذة والمواد (للإدارة)
export function TeachersReport() {
  const q = useApi<{ teacherId: string; fullName: string; specialization: string | null; assignments: number; weeklyPeriods: number; assessmentsDraft: number; assessmentsSubmitted: number; assessmentsApproved: number; homework: number; attendanceSessions: number; studentsAverage: number | null }[]>('/reports/teachers');
  return (
    <Card padded={false} title={tx('أداء الأساتذة')} actions={<ReportActions excel="/reports/teachers?format=xlsx" name={tx('أداء-الأساتذة')} />}>
      <DataState {...q}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('الأستاذ')}</Th>
                <Th>{tx('الاختصاص')}</Th>
                <Th>{tx('الإسنادات')}</Th>
                <Th>{tx('حصص/أسبوع')}</Th>
                <Th>{tx('مسودات')}</Th>
                <Th>{tx('بانتظار الاعتماد')}</Th>
                <Th>{tx('معتمدة')}</Th>
                <Th>{tx('واجبات')}</Th>
                <Th>{tx('جلسات حضور')}</Th>
                <Th>{tx('متوسط الطلاب')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.teacherId}>
                  <Td className="font-medium">{r.fullName}</Td>
                  <Td>{r.specialization ?? '—'}</Td>
                  <Td className="tabular">{r.assignments}</Td>
                  <Td className="tabular">{r.weeklyPeriods}</Td>
                  <Td className="tabular">{r.assessmentsDraft}</Td>
                  <Td className="tabular text-amber-600">{r.assessmentsSubmitted}</Td>
                  <Td className="tabular text-emerald-700">{r.assessmentsApproved}</Td>
                  <Td className="tabular">{r.homework}</Td>
                  <Td className="tabular">{r.attendanceSessions}</Td>
                  <Td className="tabular">{fmtNum(r.studentsAverage)}%</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}

export function SubjectsReport() {
  const q = useApi<{ subject: string; students: number; average: number | null; passRate: number | null; sections: { section: string; average: number | null; passRate: number | null }[] }[]>('/reports/subjects');
  return (
    <Card padded={false} title={tx('أداء المواد (العلامات المعتمدة)')} actions={<ReportActions excel="/reports/subjects?format=xlsx" name={tx('أداء-المواد')} />}>
      <DataState {...q}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('المادة')}</Th>
                <Th>{tx('عدد الطلاب')}</Th>
                <Th>{tx('المتوسط العام')}</Th>
                <Th>{tx('نسبة النجاح')}</Th>
                <Th>{tx('حسب الشعب')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.subject} className="align-top">
                  <Td className="font-medium">{r.subject}</Td>
                  <Td className="tabular">{r.students}</Td>
                  <Td className="tabular">{fmtNum(r.average)}</Td>
                  <Td>
                    <Bar value={r.passRate} />
                  </Td>
                  <Td>
                    <div className="flex max-w-xl flex-wrap gap-1">
                      {r.sections.map((s) => (
                        <span key={s.section} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                          {s.section}: <b className="tabular">{fmtNum(s.average, 1)}</b>
                        </span>
                      ))}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}

export function AdminSummaryReport() {
  const q = useApi<{
    year: { name: string };
    students: Record<string, number>;
    gender: Record<string, number>;
    teachers: number;
    guardians: number;
    pendingApprovals: number;
    unassignedSubjects: number;
    sections: { id: string; name: string; stage: string; students: number; capacity: number; subjects: number; homeroom: string | null }[];
    topAbsentees: { studentId: string; fullName: string; absences: number }[];
  }>('/reports/admin-summary');
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <Card title={tx('التقرير الإداري — {0}', d.year.name)} actions={<ReportActions excel="/reports/admin-summary?format=xlsx" name={tx('التقرير-الإداري')} />}>
            <PrintHeader title={tx('التقرير الإداري العام')} sub={d.year.name} />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label={tx('طلاب فعّالون')} value={d.students.ACTIVE ?? 0} />
              <StatCard label={tx('ذكور / إناث')} value={`${d.gender.MALE ?? 0} / ${d.gender.FEMALE ?? 0}`} />
              <StatCard label={tx('الأساتذة')} value={d.teachers} />
              <StatCard label={tx('أولياء الأمور')} value={d.guardians} />
              <StatCard label={tx('طلاب مؤرشفون/منقولون')} value={(d.students.ARCHIVED ?? 0) + (d.students.TRANSFERRED ?? 0) + (d.students.GRADUATED ?? 0)} color="purple" />
              <StatCard label={tx('علامات بانتظار الاعتماد')} value={d.pendingApprovals} color="amber" />
              <StatCard label={tx('مواد بلا أستاذ')} value={d.unassignedSubjects} color="red" />
              <StatCard label={tx('عدد الشعب')} value={d.sections.length} color="blue" />
            </div>
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Card padded={false} title={tx('الشعب')} className="lg:col-span-2">
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('الشعبة')}</Th>
                    <Th>{tx('الحلقة')}</Th>
                    <Th>{tx('الطلاب / السعة')}</Th>
                    <Th>{tx('المواد')}</Th>
                    <Th>{tx('مربي الصف')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.sections.map((s) => (
                    <tr key={s.id}>
                      <Td className="font-medium">{s.name}</Td>
                      <Td>{STAGE_LABELS[s.stage]}</Td>
                      <Td className="tabular">
                        {s.students} / {s.capacity}
                      </Td>
                      <Td className="tabular">{s.subjects}</Td>
                      <Td className="text-slate-500">{s.homeroom ?? '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
            <Card padded={false} title={tx('الأكثر غياباً')}>
              <Table>
                <tbody>
                  {d.topAbsentees.map((s) => (
                    <tr key={s.studentId}>
                      <Td>{s.fullName}</Td>
                      <Td className="tabular font-bold text-red-600">{s.absences}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>
        </div>
      )}
    </DataState>
  );
}

// =============================================================== صفحة التقارير
export function ReportsView() {
  const { me } = useSession();
  const isAdmin = me.role === 'ADMIN';
  const [tab, setTab] = useState('transcript');
  const [student, setStudent] = useState<{ id: string; fullName: string } | null>(null);
  const [sectionId, setSectionId] = useState('');
  const tabs = [
    { value: 'transcript', label: tx('كشف علامات طالب') },
    { value: 'section', label: tx('نتائج الشعب') },
    { value: 'attendance', label: tx('الحضور والغياب') },
    { value: 'homework', label: tx('الواجبات') },
    ...(isAdmin
      ? [
          { value: 'teachers', label: tx('أداء الأساتذة') },
          { value: 'subjects', label: tx('أداء المواد') },
          { value: 'admin', label: tx('التقرير الإداري') },
        ]
      : []),
  ];
  return (
    <div>
      <PageHeader title={tx('التقارير وكشوف العلامات')} subtitle={tx('جميع التقارير قابلة للطباعة والحفظ PDF والتصدير إلى Excel')} />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'transcript' && (
        <div className="space-y-4">
          <Card className="no-print">
            <Field label={tx('اختر الطالب')}>
              <StudentPicker onPick={(s) => setStudent(s)} />
            </Field>
            {student && <p className="mt-2 text-sm">{tx('الطالب المختار:')} <b>{student.fullName}</b></p>}
          </Card>
          {student && <TranscriptReport studentId={student.id} />}
        </div>
      )}
      {tab === 'section' && (
        <div className="space-y-4">
          <Card className="no-print">
            <Field label={tx('اختر الشعبة')}>
              <SectionSelect value={sectionId} onChange={setSectionId} />
            </Field>
            {!isAdmin && <p className="mt-2 text-xs text-slate-500">{tx('يرى مربي الصف جميع المواد، ويرى الأستاذ مواده فقط (العلامات المعتمدة).')}</p>}
          </Card>
          {sectionId && <SectionReport sectionId={sectionId} />}
        </div>
      )}
      {tab === 'attendance' && <AttendanceReport />}
      {tab === 'homework' && <HomeworkReport />}
      {tab === 'teachers' && <TeachersReport />}
      {tab === 'subjects' && <SubjectsReport />}
      {tab === 'admin' && <AdminSummaryReport />}
    </div>
  );
}
