'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from './feedback';
import { dayTitle, Lesson, lessonTitle, Saved, time } from './lessons';
import { sectionLabel } from './pickers';
import { Order } from './replacements';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select } from './ui';

interface Leave { id: string; startsAt: string; endsAt: string; note: string | null; status: 'PENDING' | 'APPROVED' | 'REJECTED'; teacher: { user: { fullName: string } } }
const LEAVE = { PENDING: { label: tx('بانتظار الموافقة'), color: 'amber' }, APPROVED: { label: tx('معتمد'), color: 'green' }, REJECTED: { label: tx('مرفوض'), color: 'red' } } as const;

/** غياب المعلمين: المعلم يطلب، والإدارة تضيف وتعتمد. المعتمد يمنع الحصص في وقته */
export function Leaves() {
  const { me, can } = useSession(), admin = me.role === 'ADMIN', decide = admin && can('timetable.manage');
  const fb = useFeedback();
  const q = useApi<Leave[]>('/schedule/leaves');
  const [add, setAdd] = useState(false), [busy, setBusy] = useState('');
  const run = async (id: string, fn: () => Promise<Saved>) => {
    setBusy(id);
    try {
      const r = await fn();
      fb.success(tr(r.message!));
      if (r.affected) fb.toast(tx('في هذه المدة {0} من الحصص القائمة. غيّر موعدها أو معلمها من صفحة التعارضات.', r.affected));
      q.reload();
    } catch (e) { fb.error(e); } finally { setBusy(''); }
  };
  return (
    <Card padded={false} title={admin ? tx('غياب المعلمين') : tx('غيابي')} actions={(!admin || decide) && <Button size="sm" onClick={() => setAdd(true)}><Plus className="h-4 w-4" /> {admin ? tx('إضافة غياب') : tx('طلب غياب')}</Button>}>
      <DataState {...q}>
        {(rows) => rows.length === 0 ? <Empty text={tx('لا غياب مسجل')} /> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <div className="min-w-52 flex-1">
                  {admin && <div className="font-medium">{r.teacher.user.fullName}</div>}
                  <div className="text-slate-700">{fmtDateTime(r.startsAt)} – {fmtDateTime(r.endsAt)}</div>
                  {r.note && <div className="text-xs text-slate-500">{r.note}</div>}
                </div>
                <Badge color={LEAVE[r.status].color}>{LEAVE[r.status].label}</Badge>
                {decide && r.status !== 'APPROVED' && <Button size="sm" loading={busy === r.id} onClick={() => run(r.id, () => api.patch(`/schedule/leaves/${r.id}`, { status: 'APPROVED' }))}>{tx('اعتماد')}</Button>}
                {decide && r.status === 'PENDING' && <Button size="sm" variant="secondary" disabled={busy === r.id} onClick={async () => { if (await fb.confirm({ title: tx('رفض الغياب'), message: tx('رفض غياب {0}؟', r.teacher.user.fullName), danger: true, confirmText: tx('رفض') })) run(r.id, () => api.patch(`/schedule/leaves/${r.id}`, { status: 'REJECTED' })); }}>{tx('رفض')}</Button>}
                {(decide || (!admin && r.status !== 'APPROVED')) && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={async () => { if (await fb.confirm({ title: tx('حذف الغياب'), message: tx('يُحذف هذا الغياب، ويصبح وقته متاحاً للحصص.'), danger: true, confirmText: tx('حذف') })) run(r.id, () => api.del(`/schedule/leaves/${r.id}`)); }}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
          </ul>
        )}
      </DataState>
      {add && <AddLeave admin={admin} onClose={() => setAdd(false)} onSave={async (b) => { await run('new', () => api.post('/schedule/leaves', b)); setAdd(false); }} />}
    </Card>
  );
}

function AddLeave({ admin, onClose, onSave }: { admin: boolean; onClose: () => void; onSave: (b: object) => Promise<void> }) {
  const [f, setF] = useState({ teacherId: '', from: '', to: '', note: '' }), [saving, setSaving] = useState(false);
  const save = async () => { setSaving(true); await onSave({ teacherId: f.teacherId || undefined, startsAt: new Date(f.from).toISOString(), endsAt: new Date(f.to).toISOString(), note: f.note || undefined }); setSaving(false); };
  return (
    <Modal open onClose={onClose} title={admin ? tx('إضافة غياب') : tx('طلب غياب')} footer={<><Button loading={saving} disabled={!f.from || !f.to || (admin && !f.teacherId)} onClick={save}>{admin ? tx('حفظ') : tx('إرسال الطلب')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {admin && <TeacherField value={f.teacherId} onChange={(teacherId) => setF({ ...f, teacherId })} />}
        <Field label={tx('من')} required><Input type="datetime-local" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to || e.target.value })} /></Field>
        <Field label={tx('إلى')} required><Input type="datetime-local" min={f.from} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('ملاحظة')} hint={admin ? undefined : tx('تراها الإدارة فقط')}><Input maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
function TeacherField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <Field className="sm:col-span-2" label={tx('المعلم')} required><Select value={value} onChange={(e) => onChange(e.target.value)} placeholder={tx('اختر المعلم')} options={useTeacherOptions()} /></Field>;
}

const CONFLICT = { TEACHER: tx('المعلم في حصتين معاً'), STUDENT: tx('الطالب في حصتين معاً'), LEAVE: tx('المعلم غائب'), ZOOM: tx('لا اجتماع Zoom لهذه الحصة') };
export function Conflicts() {
  const q = useApi<{ kind: keyof typeof CONFLICT; lessons: Lesson[] }[]>('/schedule/conflicts');
  return (
    <Card padded={false} title={tx('التعارضات القادمة')}>
      <DataState {...q}>
        {(rows) => rows.length === 0 ? <Empty text={tx('لا تعارضات في الحصص القادمة')} /> : (
          <ul className="divide-y divide-slate-100">
            {rows.map((c, i) => (
              <li key={i} className="flex flex-wrap items-start gap-3 px-4 py-3 text-sm">
                <Badge color={c.kind === 'ZOOM' ? 'amber' : 'red'}>{CONFLICT[c.kind]}</Badge>
                <div className="min-w-60 flex-1 space-y-1">
                  {c.lessons.map((l) => <div key={l.id}><Link href={`/admin/timetable/${l.id}`} className="font-medium text-brand-700 hover:underline">{lessonTitle(l)}</Link> · {sectionLabel(l.section)} · {l.teacher.fullName} · {dayTitle(new Date(l.startsAt))} {time(l.startsAt)}</div>)}
                  {c.kind === 'ZOOM' && c.lessons[0].zoomError && <div className="text-xs text-slate-600">{tr(c.lessons[0].zoomError)}</div>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </DataState>
    </Card>
  );
}

interface Settings { joinBefore: number; joinAfter: number; reminders: number[]; breakMinutes: number; zoomAheadHours: number; events: string[]; replacementMode: string; replacementOrder: string[]; mandatoryChecks: string[]; requireSubscription: boolean }
const EVENTS: Record<string, string> = {
  CREATED: tx('حصة جديدة'), CONFIRMED: tx('تأكيد الموعد'), MOVED: tx('تغيير الموعد'), CANCELLED: tx('إلغاء الحصة'), TEACHER: tx('تغيير المعلم'),
  ZOOM_READY: tx('إنشاء اجتماع Zoom'), ZOOM_CHANGED: tx('تغيّر رابط Zoom'), COMPLETED: tx('انتهاء الحصة وتسجيل حضورها'),
};
const CHECKS: Record<string, string> = { TEACHER_TIME: tx('الموعد ضمن أوقات المعلم'), STUDENT_TIME: tx('الموعد ضمن أوقات الطالب'), BREAK: tx('راحة المعلم بين الحصص'), LOAD: tx('حد ساعات المعلم'), ZOOM: tx('حساب Zoom خالٍ في الموعد'), CREDIT: tx('رصيد حصص يكفي') };
const REMINDERS = [2880, 1440, 180, 60, 30, 15, 5];
const before = (m: number) => (m % 1440 === 0 ? tx('قبل {0} ساعة', m / 60) : m % 60 === 0 && m > 60 ? tx('قبل {0} ساعات', m / 60) : m === 60 ? tx('قبل ساعة') : tx('قبل {0} دقيقة', m));

export function LessonSettings() {
  const q = useApi<Settings>('/schedule/settings');
  return <DataState {...q}>{(d) => <SettingsForm key={JSON.stringify(d)} d={d} reload={q.reload} />}</DataState>;
}
function SettingsForm({ d, reload }: { d: Settings; reload: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState(d), [saving, setSaving] = useState(false);
  const num = (k: 'joinBefore' | 'joinAfter' | 'breakMinutes' | 'zoomAheadHours', max: number, min = 0) => <Input type="number" min={min} max={max} value={String(f[k])} onChange={(e) => setF({ ...f, [k]: Number(e.target.value) })} />;
  const flip = <T,>(list: T[], v: T, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));
  const save = async () => {
    setSaving(true);
    try { fb.success(tr((await api.put<Saved>('/schedule/settings', f)).message!)); reload(); } catch (e) { fb.error(e); } finally { setSaving(false); }
  };
  return (
    <div className="max-w-3xl space-y-4">
      <Card title={tx('الدخول والمواعيد')}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('يفتح الدخول قبل البداية (بالدقائق)')}>{num('joinBefore', 120)}</Field>
          <Field label={tx('يُغلق الدخول بعد النهاية (بالدقائق)')}>{num('joinAfter', 120)}</Field>
          <Field label={tx('راحة المعلم بين حصتين (بالدقائق)')} hint={tx('ينبّه عند جدولة راحة أقل، ولا يمنع الحفظ')}>{num('breakMinutes', 120)}</Field>
          <Field label={tx('إنشاء اجتماع Zoom قبل الحصة (بالساعات)')} hint={tx('للحصص المتكررة وحصص الجدول الأسبوعي')}>{num('zoomAheadHours', 336, 1)}</Field>
        </div>
      </Card>
      <Card title={tx('تذكير قبل الحصة')}><div className="flex flex-wrap gap-x-6 gap-y-3">{[...new Set([...REMINDERS, ...d.reminders])].sort((a, b) => b - a).map((m) => <Checkbox key={m} label={before(m)} checked={f.reminders.includes(m)} onChange={(on) => setF({ ...f, reminders: flip(f.reminders, m, on) })} />)}</div></Card>
      <Card title={tx('إشعارات الحصص')}><p className="mb-3 text-sm text-slate-600">{tx('تصل إلى المعلم وولي الأمر داخل المنصة، وعلى الهاتف والبريد حيث فُعّلا.')}</p><div className="grid gap-3 sm:grid-cols-2">{Object.entries(EVENTS).map(([k, label]) => <Checkbox key={k} label={label} checked={f.events.includes(k)} onChange={(on) => setF({ ...f, events: flip(f.events, k, on) })} />)}</div></Card>
      <Card title={tx('فحوص الموعد')}>
        <p className="mb-3 text-sm text-slate-600">{tx('المختار يمنع المعلم من حفظ الموعد. أما الإدارة فيصلها تنبيه وتستطيع المتابعة بعد التأكيد. التعارض مع حصة أخرى ممنوع دائماً.')}</p>
        <div className="grid gap-3 sm:grid-cols-2">{Object.entries(CHECKS).map(([k, label]) => <Checkbox key={k} label={label} checked={f.mandatoryChecks.includes(k)} onChange={(on) => setF({ ...f, mandatoryChecks: flip(f.mandatoryChecks, k, on) })} />)}</div>
        <div className="mt-4 border-t border-slate-100 pt-4"><Checkbox label={tx('يُشترط للطالب اشتراك فعّال قبل جدولة حصة له')} checked={f.requireSubscription} onChange={(requireSubscription) => setF({ ...f, requireSubscription })} /></div>
      </Card>
      <Card title={tx('غياب المعلم والبديل')}>
        <div className="space-y-4">
          <Field label={tx('عند غياب معلم')}><Select value={f.replacementMode} onChange={(e) => setF({ ...f, replacementMode: e.target.value })} options={[{ value: 'PROPOSE', label: tx('يقترح النظام بديلاً وتختار الإدارة') }, { value: 'AUTO', label: tx('يعيّن النظام الأنسب تلقائياً') }, { value: 'OFF', label: tx('لا يبحث النظام عن بديل') }]} /></Field>
          {f.replacementMode === 'AUTO' && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('بهذا الخيار تفوّض النظام بالتعيين. لا يعيّن إلا من يدرّس المادة ووقته خالٍ، ويُبلّغك بكل تعيين. وإن لم يجد أحداً رفع الأمر إليك.')}</p>}
          <div><div className="mb-1 text-sm font-medium text-slate-700">{tx('أولوية الاختيار')}</div><Order value={f.replacementOrder} onChange={(replacementOrder) => setF({ ...f, replacementOrder })} /></div>
        </div>
      </Card>
      <Button loading={saving} onClick={save}>{tx('حفظ الإعدادات')}</Button>
    </div>
  );
}
