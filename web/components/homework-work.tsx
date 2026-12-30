'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Star } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime, HOMEWORK_STATUS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { useAction } from './learning/action';
import { FilePreview } from './payments';
import { Badge, Button, cn, DataState, Field, Input, Modal, Textarea } from './ui';

interface F { id: string; originalName: string; size: number; mimeType: string }
export interface Submission { id: string; number: number; text: string | null; late: boolean; status: string; score: number | null; stars: number | null; feedback: string | null; submittedAt: string; attachments: F[] }
interface Detail { id: string; title: string; description: string | null; dueDate: string; maxScore: number | null; allowLate: boolean; allowResubmit: boolean; attachments: F[]; children?: { id: string; fullName: string; state: string; canSubmit: boolean; submissions: Submission[] }[] }

const COLORS: Record<string, 'gray' | 'green' | 'red' | 'amber' | 'blue' | 'purple'> = { PENDING: 'gray', SUBMITTED: 'blue', LATE: 'amber', MISSING: 'red', REVIEWING: 'purple', GRADED: 'green', RESUBMIT: 'amber' };
export const HomeworkState = ({ state }: { state: string }) => <Badge color={COLORS[state] ?? 'gray'}>{HOMEWORK_STATUS[state] ?? state}</Badge>;
export function Stars({ n }: { n: number }) {
  return <span className="inline-flex" role="img" aria-label={tx('{0} من 5 نجوم', n)}>{[1, 2, 3, 4, 5].map((i) => <Star key={i} className={cn('h-4 w-4', i <= n ? 'fill-sun text-amber-500' : 'text-slate-300')} />)}</span>;
}

/** تسليم واحد: نصه وصوره وتصحيحه */
export function SubmissionView({ s, max }: { s: Submission; max: number | null }) {
  return (
    <article className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><b className="text-slate-700">{tx('التسليم {0}', s.number)}</b> {fmtDateTime(s.submittedAt)} {s.late && <Badge color="amber">{tx('متأخر')}</Badge>}</div>
      {s.text && <p className="mt-2 whitespace-pre-line text-sm">{s.text}</p>}
      {!!s.attachments.length && <div className="mt-3 flex flex-wrap items-start gap-3">{s.attachments.map((f) => <FilePreview key={f.id} file={f} className="max-h-56 rounded-lg border border-slate-200 object-contain" />)}</div>}
      {(s.feedback || s.score !== null || s.stars) && (
        <div className="mt-3 space-y-1 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-950">
          <div className="flex flex-wrap items-center gap-3">{s.score !== null && <b>{tx('العلامة')}: <bdi>{s.score}{max ? ` / ${max}` : ''}</bdi></b>}{!!s.stars && <Stars n={s.stars} />}</div>
          {s.feedback && <p className="whitespace-pre-line">{s.feedback}</p>}
        </div>
      )}
    </article>
  );
}

/** ولي الأمر: تفاصيل الواجب وتسليم حل ابنه من الكاميرا أو المعرض أو الملفات */
export function HomeworkSubmit({ id, studentId, onClose, onSaved }: { id: string; studentId: string; onClose: () => void; onSaved: () => void }) {
  const q = useApi<Detail>(`/homework/${id}`), a = useAction(), up = useUploadsHook();
  const [text, setText] = useState(''), [saving, setSaving] = useState(false);
  const child = q.data?.children?.find((c) => c.id === studentId);
  const send = async () => {
    setSaving(true);
    await a.run(() => api.post(`/homework/${id}/submissions`, { studentId, text: text.trim() || undefined, attachmentIds: up.files.map((f) => f.id) }), tx('سُلّم الواجب ووصل إلى المعلم'), () => { onSaved(); onClose(); });
    setSaving(false);
  };
  return (
    <Modal open size="lg" onClose={onClose} title={q.data?.title ?? tx('الواجب')} footer={<>{child?.canSubmit && <Button loading={saving} disabled={up.busy || (!text.trim() && !up.files.length)} onClick={send}>{child.submissions.length ? tx('تسليم حل جديد') : tx('تسليم الواجب')}</Button>}<Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <DataState {...q}>
        {(h) => (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">{child && <HomeworkState state={child.state} />} {tx('موعد التسليم:')} <b className="text-slate-800">{fmtDateTime(h.dueDate)}</b>{h.maxScore && <span>· {tx('من {0}', h.maxScore)}</span>}</div>
            {h.description && <p className="whitespace-pre-line text-sm leading-7">{h.description}</p>}
            {!!h.attachments.length && <div className="flex flex-wrap gap-3">{h.attachments.map((f) => <FilePreview key={f.id} file={f} className="max-h-40 rounded-lg border border-slate-200 object-contain" />)}</div>}
            {child?.submissions.map((s) => <SubmissionView key={s.id} s={s} max={h.maxScore} />)}
            {child?.canSubmit ? (
              <div className="space-y-3 rounded-xl bg-brand-50 p-4">
                <h3 className="font-bold text-brand-900">{child.state === 'RESUBMIT' ? tx('طلب المعلم إعادة الحل') : tx('حل {0}', child.fullName)}</h3>
                <div className="flex flex-wrap gap-2"><UploadButton camera label={tx('تصوير الحل')} onFiles={up.add} busy={up.busy} /><UploadButton label={tx('صور من المعرض')} accept="image/png,image/jpeg,image/webp" onFiles={up.add} busy={up.busy} /><UploadButton label={tx('ملف')} onFiles={up.add} busy={up.busy} /></div>
                <FileChips files={up.files} onRemove={(x) => up.setFiles(up.files.filter((f) => f.id !== x))} />
                <Field label={tx('ملاحظة أو حل مكتوب')} hint={tx('اختياري عند إرفاق صورة')}><Textarea rows={3} maxLength={5000} value={text} onChange={(e) => setText(e.target.value)} /></Field>
              </div>
            ) : child && !child.submissions.length && <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{tx('انتهى موعد التسليم. راسل المعلم إن احتجت إلى تمديده.')}</p>}
          </div>
        )}
      </DataState>
    </Modal>
  );
}

/** المعلم: مراجعة تسليمات طالب */
export function ReviewSubmissions({ student, maxScore, editable, onClose, onSaved }: { student: { fullName: string; submissions: Submission[] }; maxScore: number | null; editable: boolean; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), last = student.submissions[0];
  const [f, setF] = useState({ score: last?.score != null ? String(last.score) : '', stars: last?.stars ?? 0, feedback: last?.feedback ?? '' }), [busy, setBusy] = useState('');
  const send = async (status: string, ok: string) => {
    setBusy(status);
    await a.run(() => api.post(`/homework/submissions/${last.id}/review`, { status, score: maxScore && f.score !== '' ? Number(f.score) : null, stars: f.stars || null, feedback: f.feedback }), ok, () => { onSaved(); onClose(); });
    setBusy('');
  };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('حل {0}', student.fullName)} footer={<>{editable && <><Button loading={busy === 'GRADED'} disabled={!!busy || (!!maxScore && f.score === '')} onClick={() => send('GRADED', tx('حُفظ التصحيح وأُشعر ولي الأمر'))}>{tx('حفظ التصحيح')}</Button><Button variant="secondary" loading={busy === 'RESUBMIT'} disabled={!!busy || f.feedback.trim().length < 3} onClick={() => send('RESUBMIT', tx('طُلبت إعادة الحل'))}>{tx('طلب إعادة الحل')}</Button>{last.status === 'SUBMITTED' && <Button variant="ghost" loading={busy === 'REVIEWING'} disabled={!!busy} onClick={() => send('REVIEWING', tx('أصبح الواجب قيد المراجعة'))}>{tx('قيد المراجعة')}</Button>}</>}<Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-4">
        {student.submissions.map((s) => <SubmissionView key={s.id} s={s} max={maxScore} />)}
        {editable && (
          <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
            {maxScore ? <Field label={tx('العلامة من {0}', maxScore)} required><Input type="number" min={0} max={maxScore} step="0.5" value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} /></Field> : <span className="hidden sm:block" />}
            <div><div className="mb-1 text-sm font-medium">{tx('نجوم التشجيع')}</div><div className="flex">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={tx('{0} من 5 نجوم', n)} aria-pressed={f.stars === n} onClick={() => setF({ ...f, stars: f.stars === n ? 0 : n })} className="p-1"><Star className={cn('h-7 w-7', n <= f.stars ? 'fill-sun text-amber-500' : 'text-slate-300')} /></button>)}</div></div>
            <Field className="sm:col-span-2" label={tx('ملاحظة المعلم')} hint={tx('مطلوبة عند طلب إعادة الحل')}><Textarea rows={3} maxLength={2000} value={f.feedback} onChange={(e) => setF({ ...f, feedback: e.target.value })} /></Field>
          </div>
        )}
      </div>
    </Modal>
  );
}
