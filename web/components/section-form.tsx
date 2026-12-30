'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { CalendarPlus } from 'lucide-react';
import { api } from '@/lib/api';
import { DAY_NAMES } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { Button, Checkbox, cn, Field, Input, Modal, Select } from './ui';

interface TeacherOpt {
  id: string;
  user: { fullName: string };
}

/** قائمة الأساتذة غير المؤرشفين كخيارات */
export function useTeacherOptions(enabled = true) {
  const q = useApi<TeacherOpt[]>(enabled ? '/teachers' : null);
  return (q.data ?? []).map((t) => ({ value: t.id, label: t.user.fullName }));
}

export interface SectionEdit {
  id: string;
  name: string;
  capacity: number;
  room: string | null;
  homeroomTeacherId: string | null;
  shift: string | null;
  startTime: string | null;
  weekdays: number[];
  isActive: boolean;
}
export const SHIFTS: Record<string, string> = { MORNING: tx('صباحية'), EVENING: tx('مسائية') };

/** بيانات الشعبة: الاسم والفترة والوقت والأيام والسعة والمشرف. بلا initial تُنشأ شعبة جديدة في الصف */
export function SectionForm({ initial, level, onClose, onSaved }: { initial?: SectionEdit; level?: { id: string; name: string }; onClose: () => void; onSaved: () => void }) {
  const a = useAction();
  const teachers = useTeacherOptions();
  const [f, setF] = useState({ name: initial?.name ?? '', shift: initial?.shift ?? '', startTime: initial?.startTime ?? '', weekdays: initial?.weekdays ?? [], isActive: initial?.isActive ?? true, capacity: initial?.capacity ?? 6, room: initial?.room ?? '', homeroomTeacherId: initial?.homeroomTeacherId ?? '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    const body = { name: f.name.trim(), shift: f.shift || null, startTime: f.startTime || null, weekdays: f.weekdays, isActive: f.isActive, capacity: Number(f.capacity), room: f.room, homeroomTeacherId: f.homeroomTeacherId || null };
    await a.run(() => (initial ? api.patch(`/sections/${initial.id}`, body) : api.post('/sections', { ...body, gradeLevelId: level!.id })), initial ? tx('تم حفظ الشعبة') : tx('أُضيفت الشعبة'), () => { onSaved(); onClose(); });
    setSaving(false);
  };
  return (
    <Modal open onClose={onClose} title={initial ? tx('تعديل الشعبة') : tx('شعبة جديدة في {0}', level?.name ?? '')} footer={<><Button onClick={save} loading={saving} disabled={!initial && !f.name.trim()}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('اسم الشعبة')} required hint={tx('مثل: الصباحية، أو أ')}><Input maxLength={30} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('الفترة')}><Select value={f.shift} onChange={(e) => setF({ ...f, shift: e.target.value })} placeholder={tx('غير محددة')} options={Object.entries(SHIFTS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('وقت البداية')}><Input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label={tx('السعة')} required><Input type="number" min={1} max={1000} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} /></Field>
        <Field label={tx('المشرف')}><Select value={f.homeroomTeacherId} onChange={(e) => setF({ ...f, homeroomTeacherId: e.target.value })} placeholder={tx('— بدون —')} options={teachers} /></Field>
        <Field label={tx('القاعة')} hint={tx('اختياري')}><Input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
      </div>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('أيام الدراسة (بلا اختيار: كل أيام الدوام)')}</legend>
        <div className="flex flex-wrap gap-2">{DAY_NAMES.map((d, i) => { const on = f.weekdays.includes(i); return <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, weekdays: on ? f.weekdays.filter((x) => x !== i) : [...f.weekdays, i].sort() })} className={cn('rounded-lg border px-3 py-1.5 text-sm', on ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-300 text-slate-700')}>{d}</button>; })}</div>
      </fieldset>
      <div className="mt-4"><Checkbox label={tx('مفتوحة للتسجيل')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /></div>
    </Modal>
  );
}

interface Plan { placed: { day: number; periodNo: number; subject: string; teacher: string }[]; problems: string[]; applied: boolean }
/** يقترح جدولاً للشعبة بلا تعارض، ولا يُحفظ قبل موافقة الإدارة */
export function GenerateTimetable({ sectionId, onDone }: { sectionId: string; onDone: () => void }) {
  const a = useAction();
  const [plan, setPlan] = useState<Plan | null>(null), [busy, setBusy] = useState(false);
  const run = async (apply: boolean) => {
    setBusy(true);
    try {
      const r = await api.post<Plan>(`/timetable/section/${sectionId}/generate`, { apply });
      if (r.applied) { a.success(tx('أُضيفت الحصص إلى الجدول: {0}', r.placed.length)); setPlan(null); onDone(); } else setPlan(r);
    } catch (e) { a.error(e); } finally { setBusy(false); }
  };
  return (
    <>
      <Button size="sm" loading={busy && !plan} onClick={() => run(false)}><CalendarPlus className="h-4 w-4" /> {tx('توليد الجدول')}</Button>
      {plan && (
        <Modal open size="lg" onClose={() => setPlan(null)} title={tx('الجدول المقترح')} footer={<><Button loading={busy} disabled={!plan.placed.length} onClick={() => run(true)}>{tx('اعتماد وإضافة إلى الجدول')}</Button><Button variant="secondary" onClick={() => setPlan(null)}>{tx('إلغاء')}</Button></>}>
          {!!plan.problems.length && <ul className="mb-4 list-inside list-disc rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{plan.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
          {plan.placed.length ? <ul className="divide-y divide-slate-100 text-sm">{plan.placed.map((p) => <li key={`${p.day}-${p.periodNo}`} className="flex flex-wrap justify-between gap-2 py-2"><b className="font-medium">{DAY_NAMES[p.day]} · {tx('الحصة {0}', p.periodNo)}</b><span>{p.subject} — {p.teacher}</span></li>)}</ul> : <p className="text-sm text-slate-600">{plan.problems.length ? tx('لا حصص يمكن إضافتها الآن.') : tx('الجدول مكتمل: كل المواد وصلت إلى عدد حصصها الأسبوعي.')}</p>}
        </Modal>
      )}
    </>
  );
}
