'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fromMinor, toMinor } from '@/lib/money';
import type { NetReport } from '@/components/books';
import { Money, MoneyInput } from '@/components/finance';
import { useAction } from '@/components/learning/action';
import { useTeacherOptions } from '@/components/section-form';
import { Badge, Button, Card, DataState, Empty, Field, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th } from '@/components/ui';

interface Partner { id: string; name: string; teacherId: string | null; teacherName: string | null; shareBp: number; startsOn: string; endsOn: string | null; cadence: string; conditions: string | null; earnedMinor: number; paidMinor: number; dueMinor: number }
interface Share { id: string; name: string; shareBp: number; days: number; totalDays: number; amountMinor: number; paidMinor: number; dueMinor: number; payments: { id: string; amountMinor: number; paidOn: string; reference: string | null }[] }
interface Period { id: string; cadence: string; from: string; to: string; status: 'DRAFT' | 'APPROVED'; currency: string; netMinor: number; details: Omit<NetReport, 'days' | 'currency'>; approvedAt: string | null; shares: Share[] }
const CADENCE: Record<string, string> = { MONTHLY: tx('شهرياً'), QUARTERLY: tx('كل ربع سنة'), YEARLY: tx('سنوياً') };
const pct = (bp: number) => `${bp / 100}%`;

/** بداية آخر مدة منتهية بهذه الدورية */
const lastPeriod = (cadence: string) => { const n = new Date(), y = n.getFullYear(), m = n.getMonth(); return isoDate(cadence === 'YEARLY' ? new Date(y - 1, 0, 1) : cadence === 'QUARTERLY' ? new Date(y, Math.floor(m / 3) * 3 - 3, 1) : new Date(y, m - 1, 1)); };

export default function ProfitsPage() {
  const a = useAction();
  const q = useApi<{ partners: Partner[]; periods: Period[] }>('/profits'), money = useApi<{ currency: string }>('/finance/settings');
  const [edit, setEdit] = useState<Partner | 'new' | null>(null), [pay, setPay] = useState<{ s: Share; currency: string } | null>(null), [f, setF] = useState({ cadence: 'MONTHLY', from: lastPeriod('MONTHLY') });
  const cur = money.data?.currency ?? '';
  const approve = async (p: Period) => { if (await a.confirm({ title: tx('اعتماد التوزيع'), message: tx('تُثبَّت الحصص ولا يُعاد حسابها بعد ذلك. تأكد من تسجيل كل المصروفات واعتماد رواتب المدة أولاً.'), confirmText: tx('اعتماد') })) a.run(() => api.post(`/profits/periods/${p.id}/approve`), tx('اعتُمد التوزيع'), q.reload); };
  return (
    <div>
      <PageHeader title={tx('حصص الأرباح')} subtitle={tx('تُحسب من صافي ربح المنصة كلها بعد المصروفات والرواتب، وهي منفصلة عن الرواتب')} />
      <DataState {...q}>
        {(d) => (
          <div className="space-y-6">
            <Card padded={false} title={tx('المستفيدون')} actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('مستفيد جديد')}</Button>}>
              {!d.partners.length ? <Empty text={tx('أضف من له حصة من الأرباح. ليس لكل معلم حصة.')} /> : (
                <Table>
                  <thead><tr><Th>{tx('المستفيد')}</Th><Th>{tx('النسبة')}</Th><Th>{tx('المدة')}</Th><Th>{tx('المستحق')}</Th><Th>{tx('المدفوع')}</Th><Th>{tx('المتبقي')}</Th><Th /></tr></thead>
                  <tbody>{d.partners.map((p) => <tr key={p.id}><Td><b className="font-medium">{p.name}</b><div className="text-xs text-slate-500">{[p.teacherName, CADENCE[p.cadence], p.conditions].filter(Boolean).join(' · ')}</div></Td><Td>{pct(p.shareBp)}</Td><Td className="tabular text-xs">{fmtDate(p.startsOn)} – {p.endsOn ? fmtDate(p.endsOn) : tx('مفتوح')}</Td><Td><Money v={p.earnedMinor} c={cur} /></Td><Td><Money v={p.paidMinor} c={cur} /></Td><Td><Money v={p.dueMinor} c={cur} className="font-semibold" /></Td><Td><Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></Button></Td></tr>)}</tbody>
                </Table>
              )}
            </Card>
            {!!d.partners.length && (
              <Card title={tx('حساب مدة')}>
                <div className="flex flex-wrap items-end gap-3">
                  <Field label={tx('الدورية')}><Select value={f.cadence} onChange={(e) => setF({ cadence: e.target.value, from: lastPeriod(e.target.value) })} options={Object.entries(CADENCE).map(([value, label]) => ({ value, label }))} /></Field>
                  <Field label={tx('تبدأ في')}><Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
                  <Button onClick={() => a.run(() => api.post('/profits/periods', f), tx('حُسب التوزيع. راجعه ثم اعتمده'), q.reload)}>{tx('احسب')}</Button>
                </div>
                <p className="mt-2 text-xs text-slate-500">{tx('المدة يجب أن تكون قد انتهت. يمكن إعادة الحساب ما دام مسودة.')}</p>
              </Card>
            )}
            {d.periods.map((p) => (
              <Card key={p.id} padded={false} title={<><bdi>{fmtDate(p.from)} – {fmtDate(p.to)}</bdi> <Badge color={p.status === 'APPROVED' ? 'green' : 'amber'}>{p.status === 'APPROVED' ? tx('معتمد') : tx('مسودة')}</Badge></>} actions={p.status === 'DRAFT' && <><Button size="sm" variant="secondary" onClick={() => a.run(() => api.post('/profits/periods', { cadence: p.cadence, from: p.from.slice(0, 10) }), tx('أُعيد الحساب'), q.reload)}>{tx('إعادة الحساب')}</Button><Button size="sm" onClick={() => approve(p)}>{tx('اعتماد')}</Button></>}>
                <div className="grid gap-x-8 gap-y-1 px-4 py-3 text-sm sm:grid-cols-3">
                  <div>{tx('المحصّل')}: <Money v={p.details.collectedMinor - p.details.refundedMinor} c={p.currency} /></div><div>{tx('كل المصروفات')}: <Money v={p.details.expensesMinor + p.details.payrollMinor + p.details.campaignsMinor} c={p.currency} /></div><div className="font-bold">{tx('صافي الربح')}: <Money v={p.netMinor} c={p.currency} /></div>
                </div>
                {!!p.details.pendingPayroll?.length && <p className="mx-4 mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('رواتب هذه الأشهر غير معتمدة، فليست ضمن الصافي بعد: {0}', p.details.pendingPayroll.join('، '))}</p>}
                {p.netMinor <= 0 && <p className="mx-4 mb-3 text-sm text-slate-600">{tx('لا ربح في هذه المدة، فلا توزيع.')}</p>}
                <Table>
                  <thead><tr><Th>{tx('المستفيد')}</Th><Th>{tx('النسبة')}</Th><Th>{tx('الأيام')}</Th><Th>{tx('الحصة')}</Th><Th>{tx('المدفوع')}</Th><Th>{tx('المتبقي')}</Th><Th /></tr></thead>
                  <tbody>{p.shares.map((s) => <tr key={s.id}><Td className="font-medium">{s.name}{s.payments.map((x) => <div key={x.id} className="text-xs font-normal text-slate-500">{fmtDate(x.paidOn)} · <Money v={x.amountMinor} c={p.currency} />{x.reference && <> · <bdi>{x.reference}</bdi></>}</div>)}</Td><Td>{pct(s.shareBp)}</Td><Td className="tabular">{s.days} / {s.totalDays}</Td><Td><Money v={s.amountMinor} c={p.currency} /></Td><Td><Money v={s.paidMinor} c={p.currency} /></Td><Td><Money v={s.dueMinor} c={p.currency} className="font-semibold" /></Td><Td>{p.status === 'APPROVED' && s.dueMinor > 0 && <Button size="sm" onClick={() => setPay({ s, currency: p.currency })}>{tx('تسجيل دفعة')}</Button>}</Td></tr>)}</tbody>
                </Table>
              </Card>
            ))}
          </div>
        )}
      </DataState>
      {edit && <PartnerForm p={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
      {pay && <PayShare {...pay} onClose={() => setPay(null)} onSaved={() => { setPay(null); q.reload(); }} />}
    </div>
  );
}

function PartnerForm({ p, onClose, onSaved }: { p: Partner | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), teachers = useTeacherOptions();
  const [f, setF] = useState({ name: p?.name ?? '', teacherId: p?.teacherId ?? '', percent: p ? String(p.shareBp / 100) : '', startsOn: p?.startsOn.slice(0, 10) ?? isoDate(), endsOn: p?.endsOn?.slice(0, 10) ?? '', cadence: p?.cadence ?? 'MONTHLY', conditions: p?.conditions ?? '' }), [busy, setBusy] = useState(false);
  const save = async () => {
    const shareBp = Math.round(Number(f.percent) * 100);
    if (!(shareBp >= 1 && shareBp <= 10_000)) return a.error(new Error(tx('اكتب نسبة بين 0.01 و100')));
    setBusy(true);
    const d = { name: f.name, teacherId: f.teacherId || null, shareBp, startsOn: f.startsOn, endsOn: f.endsOn || null, cadence: f.cadence, conditions: f.conditions };
    await a.run(() => (p ? api.put(`/profits/partners/${p.id}`, d) : api.post('/profits/partners', d)), tx('تم الحفظ'), onSaved);
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title={p ? tx('تعديل المستفيد') : tx('مستفيد جديد')} footer={<><Button loading={busy} disabled={!f.name.trim()} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم')} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('حسابه إن كان معلماً')}><Select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })} placeholder={tx('ليس معلماً')} options={teachers} /></Field>
        <Field label={tx('النسبة من صافي الربح (٪)')} required><Input type="number" step="0.01" min={0.01} max={100} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field>
        <Field label={tx('الدورية')}><Select value={f.cadence} onChange={(e) => setF({ ...f, cadence: e.target.value })} options={Object.entries(CADENCE).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('يبدأ في')} required><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></Field>
        <Field label={tx('ينتهي في')}><Input type="date" value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('الشروط')}><Textarea value={f.conditions} onChange={(e) => setF({ ...f, conditions: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function PayShare({ s, currency, onClose, onSaved }: { s: Share; currency: string; onClose: () => void; onSaved: () => void }) {
  const a = useAction();
  const [requestId] = useState(() => crypto.randomUUID()), [f, setF] = useState({ amount: fromMinor(s.dueMinor), paidOn: isoDate(), reference: '' }), [busy, setBusy] = useState(false);
  const save = async () => {
    const amountMinor = toMinor(f.amount);
    if (!amountMinor) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setBusy(true);
    await a.run(() => api.post(`/profits/shares/${s.id}/pay`, { requestId, amountMinor, paidOn: f.paidOn, reference: f.reference }), tx('سُجلت الدفعة'), onSaved);
    setBusy(false);
  };
  return (
    <Modal open onClose={onClose} title={tx('دفعة إلى {0}', s.name)} footer={<><Button loading={busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{tx('سجّل الدفعة بعد إرسال المبلغ فعلاً. المنصة لا تحوّل المال بنفسها.')}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tx('المبلغ')} required><MoneyInput currency={currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>
        <Field label={tx('التاريخ')} required><Input type="date" max={isoDate()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></Field>
        <Field label={tx('رقم العملية')}><Input dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
