'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, CircleAlert } from 'lucide-react';
import { tr, tx } from '@/lib/i18n';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from './learning/action';
import { dayTitle, Lesson, lessonTitle, Saved, time, useSaveLesson } from './lessons';
import { sectionLabel, useStageLabels } from './pickers';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select } from './ui';

interface Replacement { id: string; status: string; reason: string; automatic: boolean; createdAt: string; resolvedAt: string | null; resolvedBy: string | null; from: string; to: string | null; lesson: Lesson }
interface Candidate { teacherId: string; fullName: string; eligible: boolean; reasons: string[]; sameLevel: boolean; preferred: boolean; knowsLevel: boolean; weekMinutes: number }
const STATUS: Record<string, { label: string; color: 'amber' | 'green' | 'gray' | 'red' }> = { PENDING: { label: tx('بانتظار بديل'), color: 'amber' }, ASSIGNED: { label: tx('عُيّن بديل'), color: 'green' }, DISMISSED: { label: tx('أُغلق الطلب'), color: 'gray' }, EXPIRED: { label: tx('مضى موعدها بلا بديل'), color: 'red' } };
const hours = (m: number) => tx('{0} ساعة', Math.round((m / 60) * 10) / 10);

/** حصص غاب معلمها: مرشحون مرتبون بأسبابهم، والقرار للإدارة */
export function Replacements() {
  const [status, setStatus] = useState('PENDING'), [open, setOpen] = useState<Replacement | null>(null), a = useAction();
  const q = useApi<Replacement[]>(`/schedule/replacements${qs({ status })}`);
  return (
    <Card padded={false} title={tx('بدلاء المعلمين')} actions={<Select aria-label={tx('الحالة')} className="!w-48" value={status} onChange={(e) => setStatus(e.target.value)} placeholder={tx('كل الطلبات')} options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} />}>
      <DataState {...q}>
        {(rows) => !rows.length ? <Empty text={tx('لا حصص تحتاج إلى بديل')} /> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <div className="min-w-60 flex-1">
                  <Link href={`/admin/timetable/${r.lesson.id}`} className="font-medium text-brand-700 hover:underline">{lessonTitle(r.lesson)}</Link> · {sectionLabel(r.lesson.section)}
                  <div className="text-slate-700">{dayTitle(new Date(r.lesson.startsAt))}، {time(r.lesson.startsAt)}</div>
                  <div className="text-xs text-slate-500">{r.to ? tx('من {0} إلى {1}', r.from, r.to) : tx('المعلم الغائب: {0}', r.from)} · {r.reason}</div>
                  {r.resolvedAt && r.status !== 'EXPIRED' && <div className="text-xs text-slate-500">{r.automatic ? tx('عيّنه النظام تلقائياً') : r.resolvedBy} · {fmtDateTime(r.resolvedAt)}</div>}
                </div>
                <Badge color={STATUS[r.status].color}>{STATUS[r.status].label}</Badge>
                {r.status === 'PENDING' && <><Button size="sm" onClick={() => setOpen(r)}>{tx('اختيار بديل')}</Button><Button size="sm" variant="ghost" onClick={async () => { if (await a.confirm({ title: tx('إغلاق الطلب'), message: tx('تبقى الحصة مع {0}. أغلقه إن عاد المعلم أو سويت الأمر بطريقة أخرى.', r.from) })) a.run(() => api.post(`/schedule/replacements/${r.id}/dismiss`), tx('أُغلق الطلب'), q.reload); }}>{tx('إغلاق الطلب')}</Button></>}
              </li>
            ))}
          </ul>
        )}
      </DataState>
      {open && <Pick r={open} onClose={() => setOpen(null)} onDone={q.reload} />}
    </Card>
  );
}
function Pick({ r, onClose, onDone }: { r: Replacement; onClose: () => void; onDone: () => void }) {
  const q = useApi<Candidate[]>(`/schedule/replacements/${r.id}/candidates`), { save, saving } = useSaveLesson();
  const pick = async (c: Candidate) => { if (await save(`/schedule/replacements/${r.id}/assign`, { teacherId: c.teacherId })) { onDone(); onClose(); } };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('بديل لحصة {0}', lessonTitle(r.lesson))}>
      <p className="mb-3 text-sm text-slate-600">{tx('يظهر هنا كل من يدرّس هذه المادة، الأنسب أولاً. بعد الاختيار يُبلّغ المعلمان وأولياء الأمور.')}</p>
      <DataState {...q}>
        {(rows) => !rows.length ? <Empty text={tx('لا معلم آخر يدرّس هذه المادة. يمكنك تغيير موعد الحصة من صفحتها.')} /> : (
          <ul className="space-y-2">{rows.map((c, i) => (
            <li key={c.teacherId} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              {c.eligible ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <CircleAlert className="h-5 w-5 text-amber-600" />}
              <div className="min-w-48 flex-1">
                <b>{c.fullName}</b> {i === 0 && c.eligible && <Badge color="green">{tx('الأنسب')}</Badge>}
                <div className="text-xs text-slate-600">{[c.sameLevel && tx('يدرّس المادة نفسها لهذا الصف'), c.preferred && tx('المادة من مواده المفضلة'), c.knowsLevel && tx('يعرف طلاب الصف'), tx('حصصه هذا الأسبوع: {0}', hours(c.weekMinutes))].filter(Boolean).join(' · ')}</div>
                {c.reasons.map((x) => <div key={x} className="text-xs text-amber-800">{tr(x)}</div>)}
              </div>
              <Button size="sm" variant={c.eligible ? 'primary' : 'secondary'} loading={saving} disabled={c.reasons.some((x) => x.startsWith('تعارض'))} onClick={() => pick(c)}>{tx('تعيين')}</Button>
            </li>
          ))}</ul>
        )}
      </DataState>
    </Modal>
  );
}

/** من درّس الحصة ومن ناب عنه */
export function ReplacementHistory({ lessonId }: { lessonId: string }) {
  const q = useApi<{ id: string; status: string; reason: string; automatic: boolean; createdAt: string; fromTeacher: { user: { fullName: string } }; toTeacher: { user: { fullName: string } } | null }[]>(`/schedule/${lessonId}/history`);
  if (!q.data?.length) return null;
  return <Card title={tx('تغيّر معلم الحصة')}><ul className="space-y-2 text-sm">{q.data.map((r) => <li key={r.id}><Badge color={STATUS[r.status].color}>{STATUS[r.status].label}</Badge> <b>{r.fromTeacher.user.fullName}</b>{r.toTeacher && <> {tx('ثم')} <b>{r.toTeacher.user.fullName}</b></>}<div className="text-xs text-slate-500">{r.reason} · {fmtDateTime(r.createdAt)}{r.automatic && ` · ${tx('عيّنه النظام تلقائياً')}`}</div></li>)}</ul></Card>;
}

interface Limits { maxDailyMinutes: number | null; maxWeeklyMinutes: number | null; stages: string[]; canSubstitute: boolean; weekMinutes: number; subjects: { id: string; name: string; preferred: boolean }[] }
/** حدود تدريس المعلم ومواده المفضلة. المراحل وقبول الإنابة تحددهما الإدارة */
export function TeacherLimits({ teacherId }: { teacherId?: string }) {
  const path = `/schedule/limits${qs({ teacherId })}`, q = useApi<Limits>(path);
  return <DataState {...q}>{(d) => <LimitsForm key={JSON.stringify(d)} d={d} path={path} reload={q.reload} />}</DataState>;
}
function LimitsForm({ d, path, reload }: { d: Limits; path: string; reload: () => void }) {
  const stageLabels = useStageLabels();
  const { me, can } = useSession(), admin = me.role === 'ADMIN', a = useAction(), h = (m: number | null) => (m === null ? '' : String(m / 60));
  const [f, setF] = useState({ day: h(d.maxDailyMinutes), week: h(d.maxWeeklyMinutes), stages: d.stages, sub: d.canSubstitute, preferred: d.subjects.filter((s) => s.preferred).map((s) => s.id) });
  const flip = (l: string[], v: string, on: boolean) => (on ? [...l, v] : l.filter((x) => x !== v)), min = (v: string) => (v === '' ? null : Math.round(Number(v) * 60)), off = admin && !can('timetable.manage');
  const save = () => a.run(() => api.put<Saved>(path, { maxDailyMinutes: min(f.day), maxWeeklyMinutes: min(f.week), preferred: f.preferred, ...(admin ? { stages: f.stages, canSubstitute: f.sub } : {}) }), tx('حُفظت حدود التدريس'), reload);
  return (
    <Card title={tx('حدود التدريس')}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{tx('حصص هذا الأسبوع: {0}', hours(d.weekMinutes))}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('أكثر ساعات التدريس في اليوم')} hint={tx('اتركه فارغاً بلا حد')}><Input type="number" min={0.5} max={24} step={0.5} disabled={off} value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} /></Field>
          <Field label={tx('أكثر ساعات التدريس في الأسبوع')} hint={tx('اتركه فارغاً بلا حد')}><Input type="number" min={0.5} max={168} step={0.5} disabled={off} value={f.week} onChange={(e) => setF({ ...f, week: e.target.value })} /></Field>
        </div>
        {!!d.subjects.length && <div><div className="mb-1 text-sm font-medium text-slate-700">{tx('المواد المفضلة')}</div><div className="flex flex-wrap gap-x-5 gap-y-2">{d.subjects.map((s) => <Checkbox key={s.id} disabled={off} label={s.name} checked={f.preferred.includes(s.id)} onChange={(on) => setF({ ...f, preferred: flip(f.preferred, s.id, on) })} />)}</div></div>}
        {admin && <><div><div className="mb-1 text-sm font-medium text-slate-700">{tx('الأعمار التي يدرّسها')}</div><div className="flex flex-wrap gap-x-5 gap-y-2">{Object.entries(stageLabels).map(([k, l]) => <Checkbox key={k} disabled={off} label={l} checked={f.stages.includes(k)} onChange={(on) => setF({ ...f, stages: flip(f.stages, k, on) })} />)}</div><p className="mt-1 text-xs text-slate-500">{tx('بلا اختيار: كل الأعمار')}</p></div>
          <Checkbox disabled={off} label={tx('يقبل أن ينوب عن معلم غائب')} checked={f.sub} onChange={(sub) => setF({ ...f, sub })} /></>}
        {!off && <Button onClick={save}>{tx('حفظ')}</Button>}
      </div>
    </Card>
  );
}

export const CRITERIA: Record<string, string> = { SAME_LEVEL: tx('يدرّس المادة نفسها لهذا الصف'), PREFERRED: tx('المادة من مواده المفضلة'), KNOWS_LEVEL: tx('يعرف طلاب الصف'), LOW_LOAD: tx('حصصه أقل هذا الأسبوع') };
/** ترتيب الأولويات بأزرار، يعمل باللوحة واللمس */
export function Order({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const move = (i: number, n: number) => { const v = [...value]; [v[i], v[i + n]] = [v[i + n], v[i]]; onChange(v); };
  return <ol className="divide-y divide-slate-100 rounded-lg border border-slate-200">{value.map((k, i) => <li key={k} className="flex items-center gap-2 px-3 py-2 text-sm"><span className="tabular text-slate-500">{i + 1}</span><span className="flex-1">{CRITERIA[k]}</span><button type="button" disabled={!i} aria-label={tx('أعلى')} onClick={() => move(i, -1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button><button type="button" disabled={i === value.length - 1} aria-label={tx('أسفل')} onClick={() => move(i, 1)} className="rounded p-1 hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button></li>)}</ol>;
}
