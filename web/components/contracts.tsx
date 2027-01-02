'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { FileDown, PenLine, Plus, Send, Sparkles } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { AUDIT_ACTIONS, fmtDate, fmtDateTime, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fromMinor, toMinor } from '@/lib/money';
import { ContractDocument, PartyTable, PAY, PayText, PrintContract, Signing, SignModal, TeacherParty } from './contract-document';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { MoneyInput } from './finance';
import { useAction } from './learning/action';
import { FilePreview } from './payments';
import { sectionLabel, useSections } from './pickers';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select, Table, Td, Textarea, Th } from './ui';

export interface Contract {
  id: string; number: string | null; title: string; status: string; state: string; currency: string; startsOn: string; endsOn: string | null; payModel: string; monthlyMinor: number | null; rateMinor: number | null; rateUnit: string | null; weeklyHours: number | null; weeklyLessons: number | null; terms: string | null; endReason?: string | null;
  teacher: { id: string; fullName: string } & TeacherParty; subjects: { id: string; name: string }[]; sections: { id: string; name: string }[]; file: { id: string; originalName: string; mimeType: string; size: number } | null;
  signing: Signing | null;
  history?: { id: string; action: string; createdAt: string; user: { fullName: string } | null }[];
}
const STATES: Record<string, [string, 'green' | 'amber' | 'red' | 'gray' | 'blue']> = { DRAFT: [tx('مسودة'), 'gray'], ACTIVE: [tx('ساري'), 'green'], UPCOMING: [tx('يبدأ لاحقاً'), 'blue'], EXPIRING: [tx('ينتهي قريباً'), 'amber'], EXPIRED: [tx('منتهٍ'), 'red'], ENDED: [tx('أُنهي'), 'gray'] };
const State = ({ s }: { s: string }) => <Badge color={STATES[s]?.[1]}>{STATES[s]?.[0] ?? s}</Badge>;
/** حال التوقيع بكلمة: من بقي توقيعه */
const SignState = ({ s, manage }: { s: Signing | null; manage?: boolean }) => {
  if (!s) return null;
  if (!s.intact) return <Badge color="red">{tx('نص العقد لا يطابق ما وُقّع')}</Badge>;
  if (s.complete) return <Badge color="green">{tx('موقّع من الطرفين')}</Badge>;
  const teacher = s.signatures.some((x) => x.party === 'TEACHER');
  return <Badge color="amber">{teacher ? tx('ينتظر توقيع المنصة') : manage ? tx('ينتظر توقيع المعلم') : tx('ينتظر توقيعك')}</Badge>;
};
/** بنود مقترحة عامة. ما بين القوسين يكتبه المدير، ولا يُرسل العقد وفيه فراغ */
const SUGGESTED = [
  tx('1. يحضّر المعلم دروسه ويقدّمها في مواعيد الجدول المعتمد، ويبلغ الإدارة قبل أي غياب بوقت كافٍ.'),
  tx('2. تُعقد الحصص عبر المنصة وروابطها المعتمدة، ويبقى التواصل مع الطلاب وأسرهم داخل قنوات المنصة.'),
  tx('3. يحافظ المعلم على خصوصية الطلاب وأسرهم، ولا يصوّر حصة ولا يسجّلها ولا ينشر منها شيئاً دون موافقة مكتوبة من المنصة.'),
  tx('4. يسجّل المعلم الحضور والدروس والواجبات في المنصة، ويُحسب الأجر مما سُجّل واعتُمد فيها.'),
  tx('5. تدفع المنصة الأجر المتفق عليه بعد اعتماد كشف الرواتب، في موعد أقصاه [اليوم] من كل شهر.'),
  tx('6. لأي من الطرفين إنهاء العقد بإشعار مكتوب قبل [عدد الأيام] يوماً، ويُدفع أجر ما نُفّذ من الحصص حتى آخر يوم.'),
  tx('7. يخضع هذا العقد لقانون [البلد]، ويُحل أي خلاف ودياً أولاً.'),
].join('\n');

/** عقود المعلمين. manage: الإدارة تنشئ وتفعّل وتنهي؛ وبدونها المعلم يقرأ عقوده */
export function ContractsView({ manage, teacher, openId, onParams }: { manage?: boolean; /** افتح عقداً جديداً لهذا المعلم */ teacher?: string | null; openId?: string | null; onParams?: () => void }) {
  const teachers = useTeacherOptions(!!manage);
  const [teacherId, setTeacherId] = useState(''), [open, setOpen] = useState<Contract | null>(null), [edit, setEdit] = useState<Contract | 'new' | null>(null);
  useEffect(() => { if (teacher) setEdit('new'); }, [teacher]);
  const q = useApi<Contract[]>(`/contracts${qs({ teacherId })}`);
  useEffect(() => { const c = openId && q.data?.find((x) => x.id === openId); if (c) { setOpen(c); onParams?.(); } }, [openId, q.data, onParams]);
  return (
    <Card padded={false} title={tx('العقود')} actions={manage && <><Select aria-label={tx('كل المعلمين')} className="w-52" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('كل المعلمين')} options={teachers} /><Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('عقد جديد')}</Button></>}>
      <DataState {...q}>
        {(d) => !d.length ? <Empty text={tx('لا عقود بعد')} /> : !manage ? (
          <ul className="grid gap-3 p-4 lg:grid-cols-2">{d.map((c) => {
            const mine = !!c.signing && !c.signing.signatures.some((x) => x.party === 'TEACHER') && c.status !== 'ENDED';
            return (
              <li key={c.id} className={`flex flex-col gap-3 rounded-2xl border p-4 ${mine ? 'border-sun bg-[#fff6da]' : 'border-slate-200 bg-white'}`}>
                <div><b className="font-display text-lg text-ink">{c.title}</b><div className="text-xs text-slate-600"><bdi dir="ltr">{c.number}</bdi> · {fmtDate(c.startsOn)} – {c.endsOn ? fmtDate(c.endsOn) : tx('مفتوح')}</div><div className="mt-1 text-sm"><PayText c={c} /></div></div>
                <div className="flex flex-wrap items-center gap-1.5">{c.state !== 'DRAFT' && <State s={c.state} />}<SignState s={c.signing} /></div>
                <Button className="self-start" variant={mine ? 'primary' : 'secondary'} onClick={() => setOpen(c)}>{mine ? <><PenLine className="h-4 w-4" /> {tx('اقرأ ووقّع')}</> : tx('فتح العقد')}</Button>
              </li>
            );
          })}</ul>
        ) : (
          <Table>
            <thead><tr><Th>{tx('العقد')}</Th><Th>{tx('المعلم')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الأجر')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((c) => <tr key={c.id}><Td><b className="font-medium">{c.title}</b><div dir="ltr" className="text-xs text-slate-500 rtl:text-right">{c.number}</div></Td><Td>{c.teacher.fullName}</Td><Td className="tabular">{fmtDate(c.startsOn)} – {c.endsOn ? fmtDate(c.endsOn) : tx('مفتوح')}</Td><Td><PayText c={c} /></Td><Td><div className="flex flex-wrap gap-1"><State s={c.state} /><SignState s={c.signing} manage={manage} /></div></Td><Td><Button size="sm" variant="secondary" onClick={() => setOpen(c)}>{tx('فتح العقد')}</Button></Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
      {open && <ContractModal c={open} manage={manage} onClose={() => setOpen(null)} onEdit={(c) => { setOpen(null); setEdit(c); }} onChanged={() => { setOpen(null); q.reload(); }} onReload={q.reload} />}
      {edit && <ContractForm c={edit === 'new' ? null : edit} teacher={edit === 'new' ? teacher : null} onClose={() => { setEdit(null); onParams?.(); }} onSaved={(c) => { setEdit(null); onParams?.(); q.reload(); if (edit === 'new') setOpen(c); }} />}
    </Card>
  );
}

function ContractModal({ c: row, manage, onClose, onEdit, onChanged, onReload }: { c: Contract; manage?: boolean; onClose: () => void; onEdit: (c: Contract) => void; onChanged: () => void; onReload: () => void }) {
  const a = useAction();
  const full = useApi<Contract>(manage ? `/contracts/${row.id}` : null), [mine, setMine] = useState<Contract | null>(null), c = mine ?? full.data ?? row;
  const [ending, setEnding] = useState<{ endsOn: string; reason: string } | null>(null), [print, setPrint] = useState(false), [signing, setSigning] = useState(false);
  const s = c.signing, signed = s?.signatures.some((x) => x.party === (manage ? 'PLATFORM' : 'TEACHER')), ended = c.status === 'ENDED';
  const again = () => { full.reload(); onReload(); };
  const send = async () => {
    if (/\[[^\]]*\]/.test(c.terms ?? '')) return a.error(new Error(tx('في الشروط فراغات بين قوسين لم تُكتب. عدّل العقد أولاً')));
    if (await a.confirm({ title: tx('إرسال العقد للتوقيع'), message: tx('يصل إشعار إلى {0} ليقرأ العقد ويوقّعه. نص العقد يُجمّد كما هو الآن، ولتغييره بعد التوقيع تسحب الطلب.', c.teacher.fullName), confirmText: tx('إرسال') })) a.run(() => api.post(`/contracts/${c.id}/send`), tx('أُرسل العقد للتوقيع'), again);
  };
  const withdraw = async () => {
    const r = await a.confirm({ title: manage ? tx('سحب طلب التوقيع') : tx('الاعتذار عن التوقيع'), message: manage ? tx('يُلغى ما وُقّع ويبقى في السجل، ثم تعدّل العقد وترسله من جديد.') : tx('تصل ملاحظتك إلى الإدارة لتعدّل العقد وترسله من جديد.'), danger: true, reason: { label: manage ? tx('السبب') : tx('ملاحظتك'), minLength: 3 } });
    if (r) a.run(() => api.post(`/contracts/${c.id}/withdraw`, { reason: r.reason }), manage ? tx('سُحب طلب التوقيع') : tx('وصلت ملاحظتك إلى الإدارة'), manage ? again : onChanged);
  };
  const activate = async () => { if (await a.confirm({ title: tx('تفعيل العقد'), message: tx('بعد التفعيل تُحسب رواتب المعلم من أجر هذا العقد، ويصل إليه إشعار. لا يُحذف العقد المفعّل، بل يُنهى بتاريخ.'), confirmText: tx('تفعيل') })) a.run(() => api.post(`/contracts/${c.id}/activate`), tx('أصبح العقد سارياً'), onChanged); };
  const remove = async () => { if (await a.confirm({ title: tx('حذف المسودة'), message: c.title, danger: true, confirmText: tx('حذف') })) a.run(() => api.del(`/contracts/${c.id}`), tx('حُذفت المسودة'), onChanged); };
  const footer = <>
    {s && !signed && !ended && <Button onClick={() => setSigning(true)}><PenLine className="h-4 w-4" /> {manage ? tx('التوقيع عن المنصة') : tx('توقيع العقد')}</Button>}
    {manage && !s && !ended && <Button onClick={send}><Send className="h-4 w-4 rtl:-scale-x-100" /> {tx('إرسال للتوقيع')}</Button>}
    {manage && c.status === 'DRAFT' && (!s || s.complete) && <Button variant={s ? 'primary' : 'secondary'} onClick={activate}>{tx('تفعيل العقد')}</Button>}
    <Button variant="secondary" onClick={() => setPrint(true)}><FileDown className="h-4 w-4" /> {tx('طباعة أو حفظ PDF')}</Button>
    {manage && !s?.signatures.length && <Button variant="secondary" onClick={() => onEdit(c)}>{tx('تعديل')}</Button>}
    {s && (manage ? !(s.complete && c.status !== 'DRAFT') : !signed) && <Button variant="ghost" className="text-red-700" onClick={withdraw}>{manage ? tx('سحب طلب التوقيع') : tx('لدي ملاحظة على العقد')}</Button>}
    {manage && c.status === 'ACTIVE' && <Button variant="ghost" className="text-red-700" onClick={() => setEnding({ endsOn: isoDate(), reason: '' })}>{tx('إنهاء العقد')}</Button>}
    {manage && c.status === 'DRAFT' && !s && <Button variant="ghost" className="text-red-600" onClick={remove}>{tx('حذف')}</Button>}
  </>;
  return (
    <>
      <Modal open={!signing} size="xl" onClose={onClose} title={c.title} footer={ending ? undefined : footer}>
        <div className="space-y-5 text-sm">
          <div className="flex flex-wrap items-center gap-2"><State s={c.state} /><SignState s={s} manage={manage} />{s && !s.complete && <span className="text-slate-600">{tx('أُرسل للتوقيع في {0}', fmtDateTime(s.sentAt))}</span>}</div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7"><ContractDocument c={c} /></div>
          {c.file && <div><h4 className="mb-2 font-semibold">{tx('نسخة العقد')}</h4><FilePreview file={c.file} /></div>}
          {ending && <div className="space-y-3 rounded-lg border border-red-200 bg-red-50 p-4"><Field label={tx('آخر يوم في العقد')} required><Input type="date" value={ending.endsOn} onChange={(e) => setEnding({ ...ending, endsOn: e.target.value })} /></Field><Field label={tx('السبب')} required><Textarea rows={2} value={ending.reason} onChange={(e) => setEnding({ ...ending, reason: e.target.value })} /></Field><div className="flex gap-2"><Button variant="danger" disabled={ending.reason.trim().length < 3} onClick={() => a.run(() => api.post(`/contracts/${c.id}/end`, ending), tx('سُجلت نهاية العقد'), onChanged)}>{tx('إنهاء العقد')}</Button><Button variant="secondary" onClick={() => setEnding(null)}>{tx('تراجع')}</Button></div></div>}
          {!!full.data?.history?.length && <div><h4 className="mb-1 font-semibold">{tx('سجل العقد')}</h4><ul className="divide-y divide-slate-100">{full.data.history.map((h) => <li key={h.id} className="flex justify-between gap-4 py-2"><span>{AUDIT_ACTIONS[h.action] ?? h.action}</span><span className="text-slate-500">{h.user?.fullName} · {fmtDateTime(h.createdAt)}</span></li>)}</ul></div>}
        </div>
      </Modal>
      {signing && <SignModal c={c} manage={manage} onClose={() => setSigning(false)} onDone={(r) => { setSigning(false); if (manage) full.reload(); else setMine(r); onReload(); }} />}
      {print && <PrintContract c={c} onDone={() => setPrint(false)} />}
    </>
  );
}

interface Draft { teacher: TeacherParty & { id: string; fullName: string }; startsOn: string; subjectIds: string[]; sectionIds: string[]; weeklyLessons: number | null; pay: { payModel: string; monthlyMinor: number; rateMinor: number; rateUnit: string | null } | null; active: { number: string; endsOn: string | null } | null }
function ContractForm({ c, teacher, onClose, onSaved }: { c: Contract | null; teacher?: string | null; onClose: () => void; onSaved: (c: Contract) => void }) {
  const a = useAction(), up = useUploadsHook(), teachers = useTeacherOptions();
  const subjects = useApi<{ id: string; name: string }[]>('/subjects'), sections = useSections(), money = useApi<{ currency: string }>('/finance/settings');
  const [f, setF] = useState({ teacherId: c?.teacher.id ?? teacher ?? '', title: c?.title ?? tx('عقد تدريس'), startsOn: c?.startsOn.slice(0, 10) ?? isoDate(), endsOn: c?.endsOn?.slice(0, 10) ?? '', payModel: c?.payModel ?? 'PER_LESSON', monthly: c?.monthlyMinor ? fromMinor(c.monthlyMinor) : '', rate: c?.rateMinor ? fromMinor(c.rateMinor) : '', rateUnit: c?.rateUnit ?? 'PER_LESSON', weeklyHours: c?.weeklyHours?.toString() ?? '', weeklyLessons: c?.weeklyLessons?.toString() ?? '', subjectIds: c?.subjects.map((x) => x.id) ?? [], sectionIds: c?.sections.map((x) => x.id) ?? [], terms: c?.terms ?? '' });
  // بيانات المعلم المختار تملأ العقد الجديد. ما يخص الاتفاق نفسه يكتبه المدير
  const draft = useApi<Draft>(!c && f.teacherId ? `/contracts/draft?teacherId=${f.teacherId}` : null), d0 = draft.data?.teacher.id === f.teacherId ? draft.data : null;
  useEffect(() => {
    if (d0) setF((x) => ({ ...x, title: d0.teacher.specialization ? tx('عقد تدريس — {0}', d0.teacher.specialization) : tx('عقد تدريس'), startsOn: d0.startsOn, subjectIds: d0.subjectIds, sectionIds: d0.sectionIds, weeklyLessons: d0.weeklyLessons?.toString() ?? '', terms: x.terms || SUGGESTED, ...(d0.pay ? { payModel: d0.pay.payModel, monthly: d0.pay.monthlyMinor ? fromMinor(d0.pay.monthlyMinor) : '', rate: d0.pay.rateMinor ? fromMinor(d0.pay.rateMinor) : '', rateUnit: d0.pay.rateUnit ?? 'PER_LESSON' } : {}) }));
  }, [d0]);
  const [saving, setSaving] = useState(false), currency = money.data?.currency ?? c?.currency ?? '';
  const flip = (k: 'subjectIds' | 'sectionIds', id: string) => setF({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] });
  const fixed = ['MONTHLY', 'MIXED'].includes(f.payModel), rated = f.payModel !== 'MONTHLY', paid = !!c && c.status !== 'DRAFT';
  const save = async () => {
    const monthlyMinor = fixed ? toMinor(f.monthly) : 0, rateMinor = rated ? toMinor(f.rate) : 0;
    if (monthlyMinor === null || rateMinor === null) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    const d = { teacherId: f.teacherId, title: f.title, startsOn: f.startsOn, endsOn: f.endsOn || null, payModel: f.payModel, monthlyMinor, rateMinor, rateUnit: f.payModel === 'MIXED' ? f.rateUnit : rated ? f.payModel : null, weeklyHours: f.weeklyHours ? Number(f.weeklyHours) : null, weeklyLessons: f.weeklyLessons ? Number(f.weeklyLessons) : null, subjectIds: f.subjectIds, sectionIds: f.sectionIds, terms: f.terms, fileId: up.files[up.files.length - 1]?.id ?? c?.file?.id ?? null };
    let r: Contract | undefined;
    await a.run(async () => { r = await (c ? api.put<Contract>(`/contracts/${c.id}`, d) : api.post<Contract>('/contracts', d)); }, tx('حُفظ العقد'), () => r && onSaved(r));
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
      {d0 && (
        <div className="mt-5 rounded-2xl bg-brand-50 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-brand-800"><Sparkles className="h-4 w-4" aria-hidden /> {tx('مُلئ العقد من ملف المعلم. راجعه وأكمل الأجر والمدة.')}</p>
          <div className="bg-inherit [&_h3]:hidden [&_dl]:mt-3 [&_dl]:bg-white"><PartyTable name={d0.teacher.fullName} p={d0.teacher} /></div>
          {(!d0.teacher.phone || !d0.teacher.email || !d0.teacher.qualification) && <p className="mt-2 text-slate-700">{tx('ينقص الملف')}: {[!d0.teacher.phone && tx('الهاتف'), !d0.teacher.email && tx('البريد الإلكتروني'), !d0.teacher.qualification && tx('المؤهل العلمي')].filter(Boolean).join('، ')}. <Link className="font-medium text-brand-700 underline" href={`/admin/teachers/${d0.teacher.id}`}>{tx('أكمل ملف المعلم')}</Link></p>}
          {d0.active && <p className="mt-2 rounded-lg bg-[#fff6da] px-3 py-2">{d0.active.endsOn ? tx('للمعلم عقد سارٍ {0} ينتهي في {1}، فاقترحنا بداية هذا العقد بعده.', d0.active.number, fmtDate(d0.active.endsOn)) : tx('للمعلم عقد مفتوح سارٍ {0}. أنهِه قبل تفعيل عقد جديد.', d0.active.number)}</p>}
        </div>
      )}
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('المواد')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{subjects.data?.map((x) => <Checkbox key={x.id} label={x.name} checked={f.subjectIds.includes(x.id)} onChange={() => flip('subjectIds', x.id)} />)}</div></fieldset>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('الشعب')}</legend><div className="grid gap-2 sm:grid-cols-2">{sections.data?.map((x) => <Checkbox key={x.id} label={sectionLabel(x)} checked={f.sectionIds.includes(x.id)} onChange={() => flip('sectionIds', x.id)} />)}</div></fieldset>
      {!f.terms && <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl bg-brand-50 p-3 text-sm"><Button size="sm" variant="secondary" onClick={() => setF({ ...f, terms: SUGGESTED })}>{tx('إضافة بنود مقترحة')}</Button><span className="text-slate-700">{tx('نص عام تعدّله كما تشاء وتكمل ما بين القوسين. راجعه مع مختص قانوني قبل اعتماده.')}</span></div>}
      <Field className="mt-4" label={tx('الشروط')} hint={tx('كل سطر بند')}><Textarea rows={8} value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></Field>
      <div className="mt-4 flex flex-wrap items-center gap-2"><UploadButton label={tx('نسخة ورقية موقّعة (اختياري)')} multiple={false} accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onFiles={up.add} busy={up.busy} /><FileChips files={up.files.length ? up.files.slice(-1) : c?.file ? [c.file] : []} onRemove={() => up.setFiles([])} /></div>
    </Modal>
  );
}
