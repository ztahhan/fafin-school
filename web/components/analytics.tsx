'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { qs } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { BarList, downloadCsv, TimeChart } from './charts';
import { SectionSelect } from './pickers';
import { Badge, Button, Card, DataState, Field, Input, StatCard, Table, Td, Th } from './ui';

type Months = { month: string; value: number | null }[];
type Subjects = { name: string; average: number | null; count: number }[];
const p = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${v}%`);
const pc = (n: number) => `${n}%`;
type Range = { from: string; to: string };

/** المدة والتصدير في سطر واحد فوق الأرقام */
function Bar({ r, set, onCsv, children }: { r: Range; set: (r: Range) => void; onCsv?: () => void; children?: React.ReactNode }) {
  return (
    <div className="no-print mb-5 flex flex-wrap items-end gap-3">
      <Field label={tx('من')}><Input type="date" value={r.from} max={r.to || undefined} onChange={(e) => set({ ...r, from: e.target.value })} /></Field>
      <Field label={tx('إلى')}><Input type="date" value={r.to} min={r.from || undefined} onChange={(e) => set({ ...r, to: e.target.value })} /></Field>
      {children}
      <div className="ms-auto flex gap-2"><Button variant="secondary" disabled={!onCsv} onClick={onCsv}><FileDown className="h-4 w-4" /> CSV</Button><Button variant="secondary" onClick={() => window.print()}><FileDown className="h-4 w-4" /> PDF</Button></div>
    </div>
  );
}
const line = (title: string, m: Months, name: string) => <><h3 className="mb-2 font-bold text-slate-800">{title}</h3><TimeChart title={title} kind="line" max={100} format={pc} months={m.map((x) => x.month)} series={[{ name, values: m.map((x) => x.value) }]} /></>;
const subjectsList = (s: Subjects) => <BarList max={100} format={pc} rows={s.map((x) => ({ name: x.name, value: x.average, hint: tx('من {0} علامة', x.count) }))} />;
const monthRows = (a: Months, b: Months) => [[tx('الشهر'), tx('الحضور %'), tx('متوسط العلامات %')], ...a.map((x, i) => [x.month, x.value, b[i]?.value ?? null])];

interface StudentA { student: { fullName: string }; from: string; to: string; attendance: { rate: number | null; total: number; absent: number; excused: number; late: number; months: Months }; average: number | null; subjects: Subjects; needsWork: string[]; scoreMonths: Months; learning: { started: number; mastered: number; objectives: number; review: string[] }; exams: { title: string; percent: number; passed: boolean; date: string }[]; certificates: number }
export function StudentAnalytics({ id }: { id: string }) {
  const [r, set] = useState<Range>({ from: '', to: '' });
  const q = useApi<StudentA>(`/analytics/students/${id}${qs({ ...r })}`);
  const d = q.data;
  return (
    <div>
      <Bar r={r} set={set} onCsv={d ? () => downloadCsv('harf-student-progress', [[d.student.fullName, d.from, d.to], [], ...monthRows(d.attendance.months, d.scoreMonths), [], [tx('المادة'), tx('المتوسط %'), tx('عدد العلامات')], ...d.subjects.map((s) => [s.name, s.average, s.count])]) : undefined} />
      <DataState {...q}>
        {(a) => (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">{a.student.fullName} · {fmtDate(a.from)} – {fmtDate(a.to)}</p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label={tx('الحضور')} value={p(a.attendance.rate)} hint={tx('من {0} حصة مسجلة، غاب {1}', a.attendance.total, a.attendance.absent)} />
              <StatCard label={tx('متوسط العلامات')} value={p(a.average)} hint={tx('العلامات المعتمدة فقط')} color="blue" />
              <StatCard label={tx('دروس أتقنها')} value={a.learning.mastered} hint={tx('من {0} درس بدأه', a.learning.started)} color="green" />
              <StatCard label={tx('الشهادات')} value={a.certificates} color="amber" />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <Card>{line(tx('الحضور كل شهر'), a.attendance.months, tx('الحضور'))}</Card>
              <Card>{line(tx('متوسط العلامات كل شهر'), a.scoreMonths, tx('المتوسط'))}</Card>
              <Card title={tx('المواد')}>{subjectsList(a.subjects)}{!!a.needsWork.length && <p className="mt-4 text-sm text-slate-700">{tx('تحتاج إلى دعم: {0}', a.needsWork.join('، '))}</p>}</Card>
              <Card title={tx('الاختبارات')}>{a.exams.length ? <ul className="divide-y divide-slate-100 text-sm">{a.exams.map((e, i) => <li key={i} className="flex items-center justify-between gap-3 py-2"><span>{e.title} <span className="text-slate-500">· {fmtDate(e.date)}</span></span><span className="tabular">{e.percent}% <Badge color={e.passed ? 'green' : 'amber'}>{e.passed ? tx('ناجح') : tx('يحتاج إلى مراجعة')}</Badge></span></li>)}</ul> : <p className="text-sm text-slate-600">{tx('لا اختبارات مصححة في هذه المدة')}</p>}{!!a.learning.review.length && <p className="mt-4 text-sm text-slate-700">{tx('دروس تحتاج إلى مراجعة: {0}', a.learning.review.join('، '))}</p>}</Card>
            </div>
          </div>
        )}
      </DataState>
    </div>
  );
}

interface TeacherA { teacher: { fullName: string }; from: string; to: string; students: number; lessons: { due: number; recorded: number; recordedRate: number | null; cancelled: number; moved: number }; assessments: number; scoreCount: number; studentAverage: number | null; scoreMonths: Months; messagesSent: number }
export function TeacherAnalytics({ id }: { id?: string }) {
  const [r, set] = useState<Range>({ from: '', to: '' });
  const q = useApi<TeacherA>(`/analytics/${id ? `teachers/${id}` : 'me'}${qs({ ...r })}`);
  const d = q.data;
  return (
    <div>
      <Bar r={r} set={set} onCsv={d ? () => downloadCsv('harf-teacher', [[d.teacher.fullName, d.from, d.to], [tx('الطلاب'), d.students], [tx('حصص مضت'), d.lessons.due], [tx('سُجل حضورها'), d.lessons.recorded], [tx('حصص ملغاة'), d.lessons.cancelled], [tx('حصص تغيّر موعدها'), d.lessons.moved], [tx('التقييمات'), d.assessments], [tx('الرسائل المرسلة'), d.messagesSent], [], [tx('الشهر'), tx('متوسط العلامات %')], ...d.scoreMonths.map((m) => [m.month, m.value])]) : undefined} />
      <DataState {...q}>
        {(a) => (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">{a.teacher.fullName} · {fmtDate(a.from)} – {fmtDate(a.to)}</p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label={tx('الطلاب')} value={a.students} /><StatCard label={tx('حصص مضت')} value={a.lessons.due} color="blue" hint={tx('أُلغي {0} وتغيّر موعد {1}', a.lessons.cancelled, a.lessons.moved)} />
              <StatCard label={tx('حصص سُجل حضورها')} value={p(a.lessons.recordedRate)} color="green" hint={tx('{0} من {1}', a.lessons.recorded, a.lessons.due)} /><StatCard label={tx('التقييمات')} value={a.assessments} color="amber" hint={tx('الرسائل المرسلة: {0}', a.messagesSent)} />
            </div>
            <Card>{line(tx('متوسط علامات الطلاب كل شهر'), a.scoreMonths, tx('المتوسط'))}<p className="mt-3 text-sm text-slate-600">{tx('متوسط المدة {0} من {1} علامة. يتأثر بمستوى الطلاب وصعوبة الاختبارات، فلا يكفي وحده للحكم على المعلم.', p(a.studentAverage), a.scoreCount)}</p></Card>
          </div>
        )}
      </DataState>
    </div>
  );
}

interface PlatformA { from: string; to: string; students: { active: number; joined: number; left: number; retention: number | null }; enrolment: Months; attendance: { rate: number | null; months: Months }; scores: { average: number | null; months: Months; subjects: Subjects }; sections: { id: string; name: string; students: number; attendance: number | null; average: number | null }[]; learning: { lessonsMastered: number; activeLearners: number }; lessons: Record<string, number>; exams: { graded: number; passRate: number | null }; certificates: number; inquiries: Record<string, number> }
export function PlatformAnalytics() {
  const [r, set] = useState<Range>({ from: '', to: '' }), [sectionId, setSection] = useState('');
  const q = useApi<PlatformA>(`/analytics/platform${qs({ ...r, sectionId })}`);
  const d = q.data;
  return (
    <div>
      <Bar r={r} set={set} onCsv={d ? () => downloadCsv('harf-analytics', [[d.from, d.to], [], ...monthRows(d.attendance.months, d.scores.months), [], [tx('المستوى'), tx('الطلاب'), tx('الحضور %'), tx('متوسط العلامات %')], ...d.sections.map((s) => [s.name, s.students, s.attendance, s.average])]) : undefined}><Field label={tx('المستوى')}><SectionSelect value={sectionId} onChange={setSection} placeholder={tx('كل المستويات')} className="w-56" /></Field></Bar>
      <DataState {...q}>
        {(a) => (
          <div className="space-y-5">
            <p className="text-sm text-slate-600">{fmtDate(a.from)} – {fmtDate(a.to)}</p>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label={tx('الطلاب الفعّالون')} value={a.students.active} hint={tx('انضم {0} وغادر {1}', a.students.joined, a.students.left)} />
              <StatCard label={tx('الاستمرار')} value={p(a.students.retention)} color="green" hint={tx('الباقون من مجموع الباقين والمغادرين')} />
              <StatCard label={tx('الحضور')} value={p(a.attendance.rate)} color="blue" /><StatCard label={tx('متوسط العلامات')} value={p(a.scores.average)} color="purple" />
              <StatCard label={tx('حصص مضت')} value={a.lessons.SCHEDULED ?? 0} hint={tx('أُلغي {0}', a.lessons.CANCELLED ?? 0)} /><StatCard label={tx('دروس أُتقنت')} value={a.learning.lessonsMastered} color="green" hint={tx('عند {0} طالب', a.learning.activeLearners)} />
              <StatCard label={tx('محاولات اختبار مصححة')} value={a.exams.graded} color="amber" hint={tx('نسبة النجاح {0}', p(a.exams.passRate))} /><StatCard label={tx('طلبات التسجيل')} value={Object.values(a.inquiries).reduce((x, y) => x + y, 0)} color="blue" hint={tx('الشهادات الصادرة: {0}', a.certificates)} />
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              <Card><h3 className="mb-2 font-bold text-slate-800">{tx('الطلاب الجدد كل شهر')}</h3><TimeChart title={tx('الطلاب الجدد كل شهر')} months={a.enrolment.map((m) => m.month)} series={[{ name: tx('طلاب جدد'), values: a.enrolment.map((m) => m.value) }]} /></Card>
              <Card>{line(tx('الحضور كل شهر'), a.attendance.months, tx('الحضور'))}</Card>
              <Card>{line(tx('متوسط العلامات كل شهر'), a.scores.months, tx('المتوسط'))}</Card>
              <Card title={tx('متوسط العلامات حسب المادة')}>{subjectsList(a.scores.subjects)}</Card>
            </div>
            <Card padded={false} title={tx('المستويات')}><Table><thead><tr><Th>{tx('المستوى')}</Th><Th>{tx('الطلاب')}</Th><Th>{tx('الحضور')}</Th><Th>{tx('متوسط العلامات')}</Th></tr></thead><tbody>{a.sections.map((s) => <tr key={s.id}><Td>{s.name}</Td><Td>{s.students}</Td><Td>{p(s.attendance)}</Td><Td>{p(s.average)}</Td></tr>)}</tbody></Table></Card>
          </div>
        )}
      </DataState>
    </div>
  );
}
