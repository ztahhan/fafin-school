'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { AUDIT_ACTIONS, fmtDate, fmtDateTime, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fromMinor, toMinor } from '@/lib/money';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { Money, MoneyInput } from './finance';
import { useAction } from './learning/action';
import { FilePreview } from './payments';
import { sectionLabel, useSections } from './pickers';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select, Table, Td, Textarea, Th } from './ui';

export interface Contract {
  id: string; number: string | null; title: string; status: string; state: string; currency: string; startsOn: string; endsOn: string | null; payModel: string; monthlyMinor: number | null; rateMinor: number | null; rateUnit: string | null; weeklyHours: number | null; weeklyLessons: number | null; terms: string | null; endReason?: string | null;
  teacher: { id: string; fullName: string }; subjects: { id: string; name: string }[]; sections: { id: string; name: string }[]; file: { id: string; originalName: string; mimeType: string; size: number } | null;
  history?: { id: string; action: string; createdAt: string; user: { fullName: string } | null }[];
}
const STATES: Record<string, [string, 'green' | 'amber' | 'red' | 'gray' | 'blue']> = { DRAFT: [tx('مسودة'), 'gray'], ACTIVE: [tx('ساري'), 'green'], UPCOMING: [tx('يبدأ لاحقاً'), 'blue'], EXPIRING: [tx('ينتهي قريباً'), 'amber'], EXPIRED: [tx('منتهٍ'), 'red'], ENDED: [tx('أُنهي'), 'gray'] };
const PAY: Record<string, string> = { MONTHLY: tx('راتب شهري ثابت'), PER_LESSON: tx('مبلغ لكل حصة'), PER_HOUR: tx('مبلغ لكل ساعة'), MIXED: tx('راتب ثابت مع أجر الحصص') };
const State = ({ s }: { s: string }) => <Badge color={STATES[s]?.[1]}>{STATES[s]?.[0] ?? s}</Badge>;
const PayText = ({ c }: { c: Contract }) => <>{(c.payModel === 'MONTHLY' || c.payModel === 'MIXED') && <Money v={c.monthlyMinor ?? 0} c={c.currency} />}{c.payModel === 'MIXED' && ' + '}{c.payModel !== 'MONTHLY' && <><Money v={c.rateMinor ?? 0} c={c.currency} /> {(c.payModel === 'PER_HOUR' || c.rateUnit === 'PER_HOUR') ? tx('للساعة') : tx('للحصة')}</>}</>;

/** عقود المعلمين. manage: الإدارة تنشئ وتفعّل وتنهي؛ وبدونها المعلم يقرأ عقوده */
export function ContractsView({ manage }: { manage?: boolean }) {
  const teachers = useTeacherOptions(!!manage);
  const [teacherId, setTeacherId] = useState(''), [open, setOpen] = useState<Contract | null>(null), [edit, setEdit] = useState<Contract | 'new' | null>(null);
  const q = useApi<Contract[]>(`/contracts${qs({ teacherId })}`);
  return (
    <Card padded={false} title={tx('العقود')} actions={manage && <><Select className="w-52" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('كل المعلمين')} options={teachers} /><Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('عقد جديد')}</Button></>}>
      <DataState {...q}>
        {(d) => !d.length ? <Empty text={tx('لا عقود بعد')} /> : (
          <Table>
            <thead><tr><Th>{tx('العقد')}</Th>{manage && <Th>{tx('المعلم')}</Th>}<Th>{tx('المدة')}</Th><Th>{tx('الأجر')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((c) => <tr key={c.id}><Td><b className="font-medium">{c.title}</b><div dir="ltr" className="text-xs text-slate-500 rtl:text-right">{c.number}</div></Td>{manage && <Td>{c.teacher.fullName}</Td>}<Td className="tabular">{fmtDate(c.startsOn)} – {c.endsOn ? fmtDate(c.endsOn) : tx('مفتوح')}</Td><Td><PayText c={c} /></Td><Td><State s={c.state} /></Td><Td><Button size="sm" variant="secondary" onClick={() => setOpen(c)}>{tx('التفاصيل')}</Button></Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
      {open && <ContractModal c={open} manage={manage} onClose={() => setOpen(null)} onEdit={(c) => { setOpen(null); setEdit(c); }} onChanged={() => { setOpen(null); q.reload(); }} />}
      {edit && <ContractForm c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}

function ContractModal({ c: row, manage, onClose, onEdit, onChanged }: { c: Contract; manage?: boolean; onClose: () => void; onEdit: (c: Contract) => void; onChanged: () => void }) {
  const a = useAction();
  const full = useApi<Contract>(manage ? `/contracts/${row.id}` : null), c = full.data ?? row;
  const [ending, setEnding] = useState<{ endsOn: string; reason: string } | null>(null);
  const activate = async () => { if (await a.confirm({ title: tx('تفعيل العقد'), message: tx('بعد التفعيل تُحسب رواتب المعلم من أجر هذا العقد، ويصل إليه إشعار. لا يُحذف العقد المفعّل، بل يُنهى بتاريخ.'), confirmText: tx('تفعيل') })) a.run(() => api.post(`/contracts/${c.id}/activate`), tx('أصبح العقد سارياً'), onChanged); };
  const remove = async () => { if (await a.confirm({ title: tx('حذف المسودة'), message: c.title, danger: true, confirmText: tx('حذف') })) a.run(() => api.del(`/contracts/${c.id}`), tx('حُذفت المسودة'), onChanged); };
  const line = (label: string, v: React.ReactNode) => <div className="flex justify-between gap-6 py-2"><dt className="text-slate-500">{label}</dt><dd className="text-end font-medium">{v}</dd></div>;
  return (
    <Modal open size="lg" onClose={onClose} title={c.title} footer={manage && !ending ? <>{c.status === 'DRAFT' && <Button onClick={activate}>{tx('تفعيل العقد')}</Button>}<Button variant="secondary" onClick={() => onEdit(c)}>{tx('تعديل')}</Button>{c.status === 'ACTIVE' && <Button variant="secondary" className="text-red-700" onClick={() => setEnding({ endsOn: isoDate(), reason: '' })}>{tx('إنهاء العقد')}</Button>}{c.status === 'DRAFT' && <Button variant="ghost" className="text-red-600" onClick={remove}>{tx('حذف')}</Button>}</> : undefined}>
      <div className="space-y-5 text-sm">
        <dl className="divide-y divide-slate-100">
          {line(tx('رقم العقد'), <bdi>{c.number ?? '—'}</bdi>)}{line(tx('المعلم'), c.teacher.fullName)}{line(tx('الحالة'), <State s={c.state} />)}{line(tx('المدة'), `${fmtDate(c.startsOn)} – ${c.endsOn ? fmtDate(c.endsOn) : tx('مفتوح')}`)}{line(tx('طريقة الأجر'), PAY[c.payModel])}{line(tx('الأجر'), <PayText c={c} />)}
          {c.weeklyHours !== null && line(tx('الساعات الأسبوعية'), c.weeklyHours)}{c.weeklyLessons !== null && line(tx('الحصص الأسبوعية'), c.weeklyLessons)}{!!c.subjects.length && line(tx('المواد'), c.subjects.map((x) => x.name).join('، '))}{!!c.sections.length && line(tx('الشعب'), c.sections.map((x) => x.name).join('، '))}{c.endReason && line(tx('سبب الإنهاء'), c.endReason)}
        </dl>
        {c.terms && <div><h4 className="mb-1 font-semibold">{tx('الشروط')}</h4><p className="whitespace-pre-line rounded-lg bg-slate-50 p-3 leading-7">{c.terms}</p></div>}
        {c.file && <div><h4 className="mb-2 font-semibold">{tx('نسخة العقد')}</h4><FilePreview file={c.file} /></div>}
        {ending && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4"><Field label={tx('آخر يوم في العقد')} required><Input type="date" value={ending.endsOn} onChange={(e) => setEnding({ ...ending, endsOn: e.target.value })} /></Field><Field label={tx('السبب')} required><Textarea rows={2} value={ending.reason} onChange={(e) => setEnding({ ...ending, reason: e.target.value })} /></Field><div className="flex gap-2"><Button variant="danger" disabled={ending.reason.trim().length < 3} onClick={() => a.run(() => api.post(`/contracts/${c.id}/end`, ending), tx('سُجلت نهاية العقد'), onChanged)}>{tx('إنهاء العقد')}</Button><Button variant="secondary" onClick={() => setEnding(null)}>{tx('تراجع')}</Button></div></div>}
        {!!full.data?.history?.length && <div><h4 className="mb-1 font-semibold">{tx('سجل التعديلات')}</h4><ul className="divide-y divide-slate-100">{full.data.history.map((h) => <li key={h.id} className="flex justify-between gap-4 py-2"><span>{AUDIT_ACTIONS[h.action] ?? h.action}</span><span className="text-slate-500">{h.user?.fullName} · {fmtDateTime(h.createdAt)}</span></li>)}</ul></div>}
      </div>
    </Modal>
  );
}

function ContractForm({ c, onClose, onSaved }: { c: Contract | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), up = useUploadsHook(), teachers = useTeacherOptions();
  const subjects = useApi<{ id: string; name: string }[]>('/subjects'), sections = useSections(), money = useApi<{ currency: string }>('/finance/settings');
  const [f, setF] = useState({ teacherId: c?.teacher.id ?? '', title: c?.title ?? tx('عقد تدريس'), startsOn: c?.startsOn.slice(0, 10) ?? isoDate(), endsOn: c?.endsOn?.slice(0, 10) ?? '', payModel: c?.payModel ?? 'PER_LESSON', monthly: c?.monthlyMinor ? fromMinor(c.monthlyMinor) : '', rate: c?.rateMinor ? fromMinor(c.rateMinor) : '', rateUnit: c?.rateUnit ?? 'PER_LESSON', weeklyHours: c?.weeklyHours?.toString() ?? '', weeklyLessons: c?.weeklyLessons?.toString() ?? '', subjectIds: c?.subjects.map((x) => x.id) ?? [], sectionIds: c?.sections.map((x) => x.id) ?? [], terms: c?.terms ?? '' });
  const [saving, setSaving] = useState(false), currency = money.data?.currency ?? c?.currency ?? '';
  const flip = (k: 'subjectIds' | 'sectionIds', id: string) => setF({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] });
  const fixed = ['MONTHLY', 'MIXED'].includes(f.payModel), rated = f.payModel !== 'MONTHLY', paid = !!c && c.status !== 'DRAFT';
  const save = async () => {
    const monthlyMinor = fixed ? toMinor(f.monthly) : 0, rateMinor = rated ? toMinor(f.rate) : 0;
    if (monthlyMinor === null || rateMinor === null) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    const d = { teacherId: f.teacherId, title: f.title, startsOn: f.startsOn, endsOn: f.endsOn || null, payModel: f.payModel, monthlyMinor, rateMinor, rateUnit: f.payModel === 'MIXED' ? f.rateUnit : rated ? f.payModel : null, weeklyHours: f.weeklyHours ? Number(f.weeklyHours) : null, weeklyLessons: f.weeklyLessons ? Number(f.weeklyLessons) : null, subjectIds: f.subjectIds, sectionIds: f.sectionIds, terms: f.terms, fileId: up.files[up.files.length - 1]?.id ?? c?.file?.id ?? null };
    await a.run(() => (c ? api.put(`/contracts/${c.id}`, d) : api.post('/contracts', d)), tx('حُفظ العقد'), onSaved);
    setSaving(false);
  };
  return (
    <Modal open size="xl" onClose={onClose} title={c ? tx('تعديل العقد') : tx('عقد جديد')} footer={<><Button loading={saving} disabled={!f.teacherId || !f.title.trim() || up.busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      {paid && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('هذا العقد مفعّل: كل تعديل يُحفظ في سجله. لتغيير الأجر أنهِ العقد وأنشئ عقداً جديداً من اليوم التالي.')}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('المعلم')} required><Select value={f.teacherId} disabled={!!c} onChange={(e) => setF({ ...f, teacherId: e.target.value })} placeholder={tx('اختر المعلم')} options={teachers} /></Field>
        <Field label={tx('عنوان العقد')} required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={tx('يبدأ في')} required><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></Field>
        <Field label={tx('ينتهي في')} hint={tx('فارغ: عقد مفتوح. نذكّرك قبل النهاية')}><Input type="date" min={f.startsOn} value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></Field>
        <Field label={tx('طريقة الأجر')} required><Select value={f.payModel} onChange={(e) => setF({ ...f, payModel: e.target.value })} options={Object.entries(PAY).map(([value, label]) => ({ value, label }))} /></Field>
        {fixed && <Field label={tx('الراتب الشهري الثابت')} required><MoneyInput currency={currency} value={f.monthly} onChange={(monthly) => setF({ ...f, monthly })} /></Field>}
        {rated && <Field label={f.payModel === 'PER_HOUR' ? tx('أجر الساعة') : tx('أجر الحصة')} required><MoneyInput currency={currency} value={f.rate} onChange={(rate) => setF({ ...f, rate })} /></Field>}
        {f.payModel === 'MIXED' && <Field label={tx('يُحسب الأجر المتغير')}><Select value={f.rateUnit} onChange={(e) => setF({ ...f, rateUnit: e.target.value })} options={[{ value: 'PER_LESSON', label: tx('لكل حصة') }, { value: 'PER_HOUR', label: tx('لكل ساعة') }]} /></Field>}
        <Field label={tx('الساعات الأسبوعية')}><Input type="number" min={0} max={100} value={f.weeklyHours} onChange={(e) => setF({ ...f, weeklyHours: e.target.value })} /></Field>
        <Field label={tx('الحصص الأسبوعية')}><Input type="number" min={0} max={100} value={f.weeklyLessons} onChange={(e) => setF({ ...f, weeklyLessons: e.target.value })} /></Field>
      </div>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('المواد')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{subjects.data?.map((x) => <Checkbox key={x.id} label={x.name} checked={f.subjectIds.includes(x.id)} onChange={() => flip('subjectIds', x.id)} />)}</div></fieldset>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('الشعب')}</legend><div className="grid gap-2 sm:grid-cols-2">{sections.data?.map((x) => <Checkbox key={x.id} label={sectionLabel(x)} checked={f.sectionIds.includes(x.id)} onChange={() => flip('sectionIds', x.id)} />)}</div></fieldset>
      <Field className="mt-4" label={tx('الشروط')}><Textarea rows={5} value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></Field>
      <div className="mt-4 flex flex-wrap items-center gap-2"><UploadButton label={tx('نسخة العقد الموقّعة')} multiple={false} accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onFiles={up.add} busy={up.busy} /><FileChips files={up.files.length ? up.files.slice(-1) : c?.file ? [c.file] : []} onRemove={() => up.setFiles([])} /></div>
    </Modal>
  );
}
