'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { fmtMoney, fromMinor, toMinor } from '@/lib/money';
import { useFeedback } from './feedback';
import { PhoneText } from './phone';
import { PrintSheets } from './print';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, SearchInput, Select, Textarea } from './ui';

export interface Invoice {
  id: string; number: string; status: 'OPEN' | 'PAID' | 'VOID'; billTo: string; currency: string; issuedOn: string; dueOn: string; overdue: boolean;
  subtotalMinor: number; discountMinor: number; totalMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number; voidReason: string | null; lines: { text: string; amountMinor: number }[];
  guardian: { id: string; fullName: string; phone: string | null; email: string | null };
}
interface InvoiceFull extends Invoice {
  payments: { id: string; kind: 'PAYMENT' | 'REFUND' | 'FAILED'; method: string; amountMinor: number; receivedOn: string; reference: string | null; note: string | null; account?: { name: string } | null }[];
  proofs?: { id: string; status: string; amountMinor: number; paidOn: string; reference: string | null; rejectReason: string | null; account: { name: string; kind: string } }[];
  discounts?: { label: string; percent: number | null; amountMinor: number }[] | null;
  subscription?: { student: { fullName: string }; plan: { name: string } } | null;
  redemption: { code: { code: string } } | null; paymentInstructions: string | null; creditMinor: number;
  school: { schoolName: string; address: string | null; phone: string | null; email: string | null } | null;
}
export interface FinanceSettings { currency: string; invoicePrefix: string; invoiceDueDays: number; paymentInstructions: string | null; referralEnabled: boolean; referralRewardMinor: number; referralMinPaidMinor: number; teachersSeeEarnings: boolean; maxDiscountPercent: number; trialEnabled: boolean; payAllAbsentPercent: number; payCancelledPercent: number }
export interface Subscription { id: string; state: string; startsOn: string; endsOn: string; priceMinor: number; cancelReason: string | null; plan: { id: string; name: string; months: number; weeks: number | null; kind: string }; student: { id: string; fullName: string }; guardian: { id: string; user: { fullName: string } }; invoices: { id: string; number: string; status: string }[]; renewal: { id: string } | null }

export const METHODS: Record<string, string> = { CASH: tx('نقداً'), TRANSFER: tx('حوالة بنكية'), CARD: tx('بطاقة'), CREDIT: tx('من رصيد الحساب'), OTHER: tx('أخرى') };
const SUB_STATES: Record<string, [string, 'green' | 'amber' | 'red' | 'blue' | 'gray']> = { PENDING: [tx('بانتظار الدفع'), 'amber'], ACTIVE: [tx('فعّال'), 'green'], UPCOMING: [tx('يبدأ لاحقاً'), 'blue'], EXPIRED: [tx('منتهٍ'), 'gray'], CANCELLED: [tx('ملغى'), 'red'] };
export const SubState = ({ state }: { state: string }) => <Badge color={SUB_STATES[state]?.[1]}>{SUB_STATES[state]?.[0] ?? state}</Badge>;
export function InvoiceState({ i }: { i: Pick<Invoice, 'status' | 'overdue' | 'paidMinor' | 'refundedMinor' | 'totalMinor'> }) {
  if (i.status === 'VOID') return <Badge color="gray">{tx('ملغاة')}</Badge>;
  if (i.status === 'PAID') return <Badge color={i.refundedMinor ? 'amber' : 'green'}>{!i.refundedMinor ? tx('مدفوعة') : i.refundedMinor === i.paidMinor ? tx('مستردّة') : tx('مستردّة جزئياً')}</Badge>;
  if (i.overdue) return <Badge color="red">{tx('متأخرة')}</Badge>;
  return <Badge color="amber">{i.paidMinor ? tx('مدفوعة جزئياً') : tx('بانتظار الدفع')}</Badge>;
}
export const Money = ({ v, c, className }: { v: number; c: string; className?: string }) => <span dir="ltr" className={`tabular whitespace-nowrap ${className ?? ''}`}>{fmtMoney(v, c)}</span>;
export function MoneyInput({ value, onChange, currency, ...rest }: { value: string; onChange: (v: string) => void; currency: string; placeholder?: string }) {
  return (
    <div className="relative" dir="ltr">
      <Input {...rest} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(',', '.'))} className="pe-14" />
      <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-slate-500">{currency}</span>
    </div>
  );
}

function Totals({ i }: { i: InvoiceFull }) {
  const row = (label: string, v: number, strong = false) => <div className={`flex justify-between gap-6 py-1 ${strong ? 'border-t border-slate-200 font-bold text-slate-900' : 'text-slate-600'}`}><span>{label}</span><Money v={v} c={i.currency} /></div>;
  return (
    <div className="ms-auto w-full max-w-xs text-sm">
      {!!i.discountMinor && row(tx('المجموع'), i.subtotalMinor)}
      {i.discounts?.length ? i.discounts.map((d) => <div key={d.label}>{row(`${tr(d.label)}${d.percent ? ` (${d.percent}%)` : ''}`, -d.amountMinor)}</div>) : !!i.discountMinor && row(i.redemption ? tx('خصم {0}', i.redemption.code.code) : tx('خصم'), -i.discountMinor)}
      {row(tx('الإجمالي'), i.totalMinor, true)}
      {!!i.paidMinor && row(tx('المدفوع'), i.paidMinor)}
      {!!i.refundedMinor && row(tx('المسترد'), i.refundedMinor)}
      {i.status === 'OPEN' && row(tx('المتبقي'), i.dueMinor, true)}
    </div>
  );
}

function InvoiceSheet({ i, onDone }: { i: InvoiceFull; onDone: () => void }) {
  return (
    <PrintSheets fileName={i.number} onDone={onDone}>
      <section>
        <header className="flex items-start justify-between border-b-2 border-brand-700 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{tx('فاتورة')}</h1>
            <p dir="ltr" className="tabular mt-1 text-start text-lg font-semibold text-slate-700 rtl:text-right">{i.number}</p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-14 w-auto" />
        </header>
        <div className="mt-6 grid grid-cols-2 gap-6 text-sm">
          <div><div className="text-slate-500">{tx('إلى')}</div><div className="font-semibold">{i.billTo}</div></div>
          <div className="space-y-1">
            <div><span className="text-slate-500">{tx('تاريخ الإصدار')}: </span>{fmtDate(i.issuedOn)}</div>
            <div><span className="text-slate-500">{tx('تاريخ الاستحقاق')}: </span>{fmtDate(i.dueOn)}</div>
            <div><InvoiceState i={i} /></div>
          </div>
        </div>
        <table className="mt-8 w-full text-sm">
          <thead><tr className="border-b border-slate-300 text-slate-600"><th className="py-2 text-start">{tx('البند')}</th><th className="w-40 py-2 text-end">{tx('المبلغ')}</th></tr></thead>
          <tbody>{i.lines.map((l, k) => <tr key={k} className="border-b border-slate-200"><td className="py-2.5">{l.text}</td><td className="py-2.5 text-end"><Money v={l.amountMinor} c={i.currency} /></td></tr>)}</tbody>
        </table>
        <div className="mt-4"><Totals i={i} /></div>
        {i.status === 'OPEN' && i.paymentInstructions && <div className="mt-8 text-sm"><h2 className="font-semibold text-slate-600">{tx('طريقة الدفع')}</h2><p className="mt-1 whitespace-pre-line">{i.paymentInstructions}</p></div>}
        <footer className="mt-10 border-t border-slate-200 pt-3 text-xs text-slate-500">
          {[i.school && tr(i.school.schoolName), i.school?.address?.replace(/\s*\n\s*/g, ' · '), i.school?.email ?? 'info@harfp.online', 'harfp.online'].filter(Boolean).join(' · ')}
        </footer>
      </section>
    </PrintSheets>
  );
}

/** سند قبض لدفعة واحدة، نقداً كانت أو حوالة */
function ReceiptSheet({ i, p, onDone }: { i: InvoiceFull; p: InvoiceFull['payments'][number]; onDone: () => void }) {
  const row = (label: string, v: React.ReactNode) => <div className="flex justify-between gap-6 border-b border-slate-200 py-2.5"><dt className="text-slate-500">{label}</dt><dd className="font-semibold">{v}</dd></div>;
  return (
    <PrintSheets fileName={`${tx('سند قبض')} ${i.number}`} onDone={onDone}>
      <section>
        <header className="flex items-start justify-between border-b-2 border-brand-700 pb-4">
          <div><h1 className="text-2xl font-bold text-slate-900">{p.kind === 'REFUND' ? tx('سند استرداد') : tx('سند قبض')}</h1><p dir="ltr" className="tabular mt-1 text-start text-lg font-semibold text-slate-700 rtl:text-right">{i.number}-{p.id.slice(0, 6).toUpperCase()}</p></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-14 w-auto" />
        </header>
        <p className="mt-8 text-center text-3xl font-bold"><Money v={p.amountMinor} c={i.currency} /></p>
        <dl className="mx-auto mt-6 max-w-lg text-sm">
          {row(p.kind === 'REFUND' ? tx('أُعيد إلى') : tx('استلمنا من'), i.billTo)}{i.subscription && row(tx('عن الطالب'), i.subscription.student.fullName)}{row(tx('عن الفاتورة'), <bdi>{i.number}</bdi>)}{row(tx('الطريقة'), [METHODS[p.method], p.account?.name].filter(Boolean).join(' · '))}{row(tx('التاريخ'), fmtDate(p.receivedOn))}{p.reference && row(tx('رقم العملية'), <bdi>{p.reference}</bdi>)}{row(tx('المتبقي على الفاتورة'), <Money v={Math.max(0, i.dueMinor)} c={i.currency} />)}
        </dl>
        <div className="mt-16 flex justify-between px-8 text-sm text-slate-600"><span>{tx('توقيع المستلم')}: ........................</span><span>{tx('تاريخ الإصدار')}: {fmtDate(isoDate())}</span></div>
        <footer className="mt-16 border-t border-slate-200 pt-3 text-xs text-slate-500">{tx('منصة حرف التعليمية')} · harfp.online · info@harfp.online</footer>
      </section>
    </PrintSheets>
  );
}

const CASH_TEXT: Record<string, string> = { PENDING: tx('بانتظار تأكيد الاستلام'), APPROVED: tx('استُلم نقداً'), REJECTED: tx('لم تؤكد الإدارة الاستلام') };
const PROOF_TEXT: Record<string, [string, 'amber' | 'green' | 'red']> = { PENDING: [tx('إثباتك قيد المراجعة'), 'amber'], APPROVED: [tx('اعتُمد الإثبات'), 'green'], REJECTED: [tx('رُفض الإثبات'), 'red'] };
type Act = 'pay' | 'refund' | null;
/** تفاصيل فاتورة. manage: تسجيل الدفعات والاسترداد والإلغاء */
export function InvoiceModal({ id, manage, onClose, onChanged, onPay }: { id: string; manage?: boolean; onClose: () => void; onChanged?: () => void; onPay?: (i: { id: string; number: string; currency: string; dueMinor: number }) => void }) {
  const fb = useFeedback();
  const q = useApi<InvoiceFull>(`/finance/invoices/${id}`);
  const [act, setAct] = useState<Act>(null);
  const [printing, setPrinting] = useState(false), [receipt, setReceipt] = useState<InvoiceFull['payments'][number] | null>(null);
  const update = (i: InvoiceFull) => { q.setData(i); setAct(null); onChanged?.(); };
  const voidIt = async () => {
    const r = await fb.confirm({ title: tx('إلغاء الفاتورة'), message: tx('تبقى الفاتورة في السجل بحالة ملغاة، ويُلغى الاشتراك المرتبط بها.'), danger: true, confirmText: tx('إلغاء الفاتورة'), reason: { label: tx('السبب'), minLength: 3 } });
    if (!r) return;
    try { update(await api.post(`/finance/invoices/${id}/void`, { reason: r.reason })); fb.success(tx('أُلغيت الفاتورة')); } catch (e) { fb.error(e); }
  };
  return (
    <Modal open onClose={onClose} size="lg" title={q.data ? tx('الفاتورة {0}', q.data.number) : tx('فاتورة')}>
      <DataState {...q}>
        {(i) => (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-slate-600">
              <InvoiceState i={i} />
              <span>{i.billTo}</span>
              {manage && i.guardian.phone && <PhoneText value={i.guardian.phone} />}
              <span>{tx('الإصدار')}: {fmtDate(i.issuedOn)}</span>
              <span>{tx('الاستحقاق')}: {fmtDate(i.dueOn)}</span>
            </div>
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 text-sm">
              {i.lines.map((l, k) => <li key={k} className="flex justify-between gap-4 px-3 py-2.5"><span>{l.text}</span><Money v={l.amountMinor} c={i.currency} /></li>)}
            </ul>
            <Totals i={i} />
            {i.voidReason && <p className="text-sm text-slate-600">{tx('سبب الإلغاء: {0}', i.voidReason)}</p>}
            {!!i.payments.length && (
              <div>
                <h4 className="mb-2 text-sm font-semibold text-slate-700">{tx('سجل الدفعات')}</h4>
                <ul className="divide-y divide-slate-100 text-sm">
                  {i.payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <Badge color={p.kind === 'PAYMENT' ? 'green' : p.kind === 'REFUND' ? 'amber' : 'red'}>{p.kind === 'PAYMENT' ? tx('دفعة') : p.kind === 'REFUND' ? tx('استرداد') : tx('دفعة فاشلة')}</Badge>
                      <Money v={p.amountMinor} c={i.currency} className="font-semibold" />
                      <span className="text-slate-500">{METHODS[p.method]} · {fmtDate(p.receivedOn)}{p.reference && <> · <bdi>{p.reference}</bdi></>}</span>
                      {p.kind !== 'FAILED' && <button type="button" className="ms-auto text-xs font-medium text-brand-700 hover:underline" onClick={() => setReceipt(p)}>{p.kind === 'REFUND' ? tx('سند استرداد') : tx('سند قبض')}</button>}
                      {p.note && <span className="w-full text-xs text-slate-500">{tr(p.note)}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!!i.proofs?.length && (
              <ul className="space-y-2 text-sm">{i.proofs.map((p) => <li key={p.id} className="rounded-lg border border-slate-200 px-3 py-2"><Badge color={PROOF_TEXT[p.status]?.[1]}>{p.account.kind === 'CASH' ? CASH_TEXT[p.status] : PROOF_TEXT[p.status]?.[0]}</Badge> <Money v={p.amountMinor} c={i.currency} className="font-semibold" /> <span className="text-slate-500">{tr(p.account.name)} · {fmtDate(p.paidOn)}</span>{p.rejectReason && <div className="mt-1 text-red-700">{tx('سبب الرفض')}: {p.rejectReason}</div>}</li>)}</ul>
            )}
            {i.status === 'OPEN' && i.paymentInstructions && <div className="rounded-lg bg-slate-50 p-3 text-sm"><b>{tx('طريقة الدفع')}</b><p className="mt-1 whitespace-pre-line text-slate-600">{i.paymentInstructions}</p></div>}
            {act ? (
              <PayForm i={i} act={act} onCancel={() => setAct(null)} onSaved={update} />
            ) : (
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {manage && i.status === 'OPEN' && <Button onClick={() => setAct('pay')}>{tx('تسجيل دفعة')}</Button>}
                {onPay && i.status === 'OPEN' && !i.proofs?.some((p) => p.status === 'PENDING') && <Button onClick={() => onPay(i)}>{tx('ادفع الفاتورة')}</Button>}
                <Button variant="secondary" onClick={() => setPrinting(true)}><FileDown className="h-4 w-4" /> {tx('تنزيل PDF')}</Button>
                {manage && i.paidMinor > i.refundedMinor && <Button variant="secondary" onClick={() => setAct('refund')}>{tx('استرداد')}</Button>}
                {manage && i.status !== 'VOID' && i.paidMinor === i.refundedMinor && <Button variant="ghost" className="text-red-600" onClick={voidIt}>{tx('إلغاء الفاتورة')}</Button>}
              </div>
            )}
            {printing && <InvoiceSheet i={i} onDone={() => setPrinting(false)} />}
            {receipt && <ReceiptSheet i={i} p={receipt} onDone={() => setReceipt(null)} />}
          </div>
        )}
      </DataState>
    </Modal>
  );
}

function PayForm({ i, act, onCancel, onSaved }: { i: InvoiceFull; act: 'pay' | 'refund'; onCancel: () => void; onSaved: (i: InvoiceFull) => void }) {
  const fb = useFeedback();
  // الرقم نفسه مع كل محاولة: ضغطتان أو إعادة إرسال لا تسجلان دفعتين
  const [requestId] = useState(() => crypto.randomUUID());
  const [f, setF] = useState({ amount: fromMinor(act === 'pay' ? i.dueMinor : i.paidMinor - i.refundedMinor), method: 'TRANSFER', receivedOn: isoDate(), reference: '', note: '', failed: false });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const amountMinor = toMinor(f.amount);
    if (!amountMinor) return fb.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    try {
      const { amount: _, failed, ...rest } = f;
      onSaved(await api.post(`/finance/invoices/${i.id}/${act}`, { ...rest, requestId, amountMinor, ...(act === 'pay' && failed ? { failed } : {}) }));
      fb.success(act === 'refund' ? tx('سُجل الاسترداد') : f.failed ? tx('سُجلت المحاولة الفاشلة') : tx('سُجلت الدفعة'));
    } catch (e) { fb.error(e); } finally { setSaving(false); }
  };
  const methods = Object.entries(METHODS).filter(([k]) => k !== 'CREDIT' || act === 'refund' || i.creditMinor > 0);
  return (
    <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
      <h4 className="font-semibold text-slate-800">{act === 'pay' ? tx('تسجيل دفعة') : tx('تسجيل استرداد')}</h4>
      <p className="text-xs text-slate-600">{act === 'pay' ? tx('سجّل الدفعة بعد وصول المبلغ فعلاً. المنصة لا تسحب المال بنفسها.') : tx('سجّل الاسترداد بعد إعادة المبلغ فعلاً، أو أضفه إلى رصيد الحساب.')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('المبلغ')} required><MoneyInput value={f.amount} onChange={(amount) => setF({ ...f, amount })} currency={i.currency} /></Field>
        <Field label={tx('الطريقة')} required hint={f.method === 'CREDIT' && act === 'pay' ? tx('الرصيد المتاح: {0}', fmtMoney(i.creditMinor, i.currency)) : undefined}><Select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })} options={methods.map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('التاريخ')} required><Input type="date" max={isoDate()} value={f.receivedOn} onChange={(e) => setF({ ...f, receivedOn: e.target.value })} /></Field>
        <Field label={tx('رقم العملية')}><Input dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
      </div>
      <Field label={act === 'refund' ? tx('السبب') : tx('ملاحظة')} required={act === 'refund'}><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      {act === 'pay' && <Checkbox label={tx('فشلت هذه الدفعة (تُسجل للمتابعة ولا تُحتسب)')} checked={f.failed} onChange={(failed) => setF({ ...f, failed })} />}
      <div className="flex gap-2"><Button loading={saving} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onCancel}>{tx('تراجع')}</Button></div>
    </div>
  );
}

export function GuardianPicker({ value, onPick }: { value: { id: string; fullName: string } | null; onPick: (g: { id: string; fullName: string } | null) => void }) {
  const [s, setS] = useState('');
  const d = useDebounced(s);
  const q = useApi<{ items: { id: string; user: { fullName: string } }[] }>(d.trim().length > 1 ? `/guardians${qs({ search: d, pageSize: 8 })}` : null);
  if (value) return <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">{value.fullName}<button type="button" className="text-brand-700" onClick={() => onPick(null)}>{tx('تغيير')}</button></div>;
  return (
    <div>
      <SearchInput value={s} onChange={setS} placeholder={tx('ابحث باسم ولي الأمر')} />
      {d.trim().length > 1 && q.data?.items.map((g) => <button key={g.id} type="button" className="block w-full rounded px-3 py-2 text-start text-sm hover:bg-brand-50" onClick={() => onPick({ id: g.id, fullName: g.user.fullName })}>{g.user.fullName}</button>)}
    </div>
  );
}

export function StudentBilling({ studentId }: { studentId: string }) {
  const q = useApi<{ items: Subscription[] }>(`/finance/subscriptions?studentId=${studentId}`);
  const s = useApi<FinanceSettings>('/finance/settings');
  const [open, setOpen] = useState<string | null>(null);
  return (
    <Card padded={false} title={tx('الاشتراكات')}>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => <ul className="divide-y divide-slate-100">{d.items.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"><div className="min-w-44 flex-1"><b className="font-semibold">{x.plan.name}</b><div className="text-slate-500">{x.guardian.user.fullName}</div></div><span className="tabular text-slate-600">{fmtDate(x.startsOn)} – {fmtDate(x.endsOn)}</span><Money v={x.priceMinor} c={s.data?.currency ?? ''} /><SubState state={x.state} />{x.invoices.map((i) => <Button key={i.id} size="sm" variant="secondary" onClick={() => setOpen(i.id)}><span dir="ltr">{i.number}</span></Button>)}</li>)}</ul>}
      </DataState>
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
