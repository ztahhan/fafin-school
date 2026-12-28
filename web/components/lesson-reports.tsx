'use client';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ATTENDANCE_COLORS, ATTENDANCE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { dayTitle, time } from './lessons';
import { Badge, Button, Card, DataState, Empty, Field, Modal, Textarea } from './ui';

export interface Report {
  topics: string | null; skills: string | null; understanding: number | null; strengths: string | null; improvements: string | null; homework: string | null; nextSteps: string | null;
  parentNote: string | null; privateNote?: string | null; publishedAt: string | null;
}
interface Row { student: { id: string; fullName: string }; attendance: string | null; report: Report | null }
const FIELDS = [
  ['topics', tx('ما تناولته الحصة')], ['skills', tx('المهارات التي تدرّب عليها')], ['strengths', tx('ما أحسنه الطالب')], ['improvements', tx('ما يحتاج إلى تدريب')],
  ['homework', tx('الواجب')], ['nextSteps', tx('الخطوة التالية')], ['parentNote', tx('رسالة إلى ولي الأمر')],
] as const;
const LEVELS = ['', tx('يحتاج إلى إعادة الشرح'), tx('فهم جزئي'), tx('فهم جيد'), tx('فهم جيد جداً'), tx('أتقن الموضوع')];

export function ReportView({ r, staff }: { r: Report; staff?: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      {r.understanding && <p className="flex items-center gap-2"><span className="flex" aria-hidden>{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={n <= r.understanding! ? 'h-4 w-4 fill-amber-400 text-amber-500' : 'h-4 w-4 text-slate-300'} />)}</span><b>{LEVELS[r.understanding]}</b></p>}
      <dl className="grid gap-3 sm:grid-cols-2">{FIELDS.filter(([k]) => r[k]).map(([k, label]) => <div key={k}><dt className="text-xs text-slate-500">{label}</dt><dd className="whitespace-pre-line text-slate-800">{r[k]}</dd></div>)}</dl>
      {staff && r.privateNote && <p className="rounded-lg bg-slate-100 p-3 text-slate-700">{tx('ملاحظة خاصة بالمعلم والإدارة: {0}', r.privateNote)}</p>}
    </div>
  );
}

/** تقارير حصة: يكتبها المعلم لكل طالب، ويرى ولي الأمر المنشور لابنه */
export function LessonReports({ lessonId, parent, editable }: { lessonId: string; parent: boolean; editable: boolean }) {
  const q = useApi<Row[]>(`/schedule/${lessonId}/reports`), [edit, setEdit] = useState<Row | null>(null), a = useAction();
  if (parent && (!q.data?.length)) return null;
  const drafts = (q.data ?? []).filter((r) => r.report && !r.report.publishedAt).length;
  return (
    <Card title={parent ? tx('تقرير الحصة') : tx('تقارير الطلاب')} className="lg:col-span-2" padded={parent}
      actions={editable && drafts > 0 && <Button size="sm" onClick={async () => { if (await a.confirm({ title: tx('نشر التقارير'), message: tx('تظهر {0} من التقارير لأولياء الأمور ويصلهم إشعار.', drafts) })) a.run(() => api.put(`/schedule/${lessonId}/reports`, { publish: true, items: q.data!.filter((r) => r.report && !r.report.publishedAt).map((r) => item(r.student.id, r.report!)) }), tx('نُشرت التقارير'), q.reload); }}>{tx('نشر المسودات ({0})', drafts)}</Button>}>
      <DataState {...q}>
        {(rows) => parent ? <div className="space-y-5">{rows.map((r) => <div key={r.student.id}><h3 className="mb-2 font-semibold">{r.student.fullName}</h3><ReportView r={r.report!} /></div>)}</div> : !rows.length ? <Empty text={tx('لا يوجد طلاب في هذه الحصة')} /> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.student.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2"><b className="text-sm">{r.student.fullName}</b>{r.attendance && <Badge color={ATTENDANCE_COLORS[r.attendance]}>{ATTENDANCE_LABELS[r.attendance]}</Badge>}{r.report && <Badge color={r.report.publishedAt ? 'green' : 'amber'}>{r.report.publishedAt ? tx('منشور') : tx('مسودة')}</Badge>}
                  {editable && <Button size="sm" variant="secondary" className="ms-auto" onClick={() => setEdit(r)}>{r.report ? tx('تعديل التقرير') : tx('كتابة التقرير')}</Button>}</div>
                {r.report && <details className="mt-2"><summary className="cursor-pointer text-xs font-medium text-brand-700">{tx('عرض')}</summary><div className="mt-2"><ReportView r={r.report} staff /></div></details>}
              </li>
            ))}
          </ul>
        )}
      </DataState>
      {edit && <Editor lessonId={lessonId} row={edit} rows={q.data ?? []} onClose={() => setEdit(null)} onSaved={q.reload} />}
    </Card>
  );
}
const item = (studentId: string, r: Partial<Report>) => ({ studentId, understanding: r.understanding ?? null, ...Object.fromEntries([...FIELDS.map(([k]) => k), 'privateNote' as const].map((k) => [k, r[k] ?? ''])) });

function Editor({ lessonId, row, rows, onClose, onSaved }: { lessonId: string; row: Row; rows: Row[]; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), [f, setF] = useState<Partial<Report>>(row.report ?? {}), [busy, setBusy] = useState(false);
  // موضوع الحصة واحد غالباً: يُنقل من تقرير كُتب قبله
  const other = rows.find((r) => r.student.id !== row.student.id && r.report?.topics)?.report;
  const save = async (publish: boolean) => { setBusy(true); await a.run(() => api.put(`/schedule/${lessonId}/reports`, { publish, items: [item(row.student.id, f)] }), publish ? tx('نُشر التقرير') : tx('تم الحفظ'), () => { onSaved(); onClose(); }); setBusy(false); };
  const published = !!row.report?.publishedAt;
  return (
    <Modal open size="lg" onClose={onClose} title={tx('تقرير {0}', row.student.fullName)} footer={<><Button loading={busy} onClick={() => save(true)}>{published ? tx('حفظ التعديل') : tx('حفظ ونشر لولي الأمر')}</Button>{!published && <Button variant="secondary" disabled={busy} onClick={() => save(false)}>{tx('حفظ كمسودة')}</Button>}<Button variant="ghost" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        {!row.report && other && !f.topics && <Button size="sm" variant="secondary" onClick={() => setF({ ...f, topics: other.topics, skills: other.skills, homework: other.homework })}>{tx('نسخ موضوع الحصة وواجبها من تقرير سابق')}</Button>}
        <fieldset><legend className="mb-1 text-sm font-medium text-slate-700">{tx('مدى فهم الطالب')}</legend>
          <div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-pressed={f.understanding === n} onClick={() => setF({ ...f, understanding: f.understanding === n ? null : n })} className={`rounded-lg border px-3 py-1.5 text-sm ${f.understanding === n ? 'border-brand-700 bg-brand-50 font-semibold text-brand-900' : 'border-slate-200 hover:border-brand-400'}`}>{LEVELS[n]}</button>)}</div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">{FIELDS.map(([k, label]) => <Field key={k} label={label} className={k === 'parentNote' ? 'sm:col-span-2' : undefined}><Textarea rows={2} maxLength={1000} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>)}</div>
        <Field label={tx('ملاحظة خاصة')} hint={tx('للمعلم والإدارة فقط، ولا يراها ولي الأمر')}><Textarea rows={2} maxLength={1000} value={f.privateNote ?? ''} onChange={(e) => setF({ ...f, privateNote: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** تقارير حصص طالب عبر الزمن */
export function StudentReports({ studentId }: { studentId: string }) {
  const q = useApi<(Report & { id: string; lesson: { id: string; startsAt: string; subject: string; teacher: string } })[]>(`/schedule/students/${studentId}/reports`);
  return (
    <Card title={tx('تقارير الحصص')} padded={false}>
      <DataState {...q}>
        {(rows) => !rows.length ? <Empty text={tx('لم يُنشر تقرير بعد')} /> : (
          <ul className="divide-y divide-slate-100">{rows.map((r, i) => <li key={r.id}><details open={i === 0} className="px-4 py-3"><summary className="cursor-pointer text-sm"><b>{r.lesson.subject}</b> <span className="text-slate-500">· {dayTitle(new Date(r.lesson.startsAt))}، {time(r.lesson.startsAt)} · {r.lesson.teacher}</span></summary><div className="mt-3"><ReportView r={r} staff /></div></details></li>)}</ul>
        )}
      </DataState>
    </Card>
  );
}
