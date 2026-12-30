'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Copy, MessageCircle } from 'lucide-react';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fmtMoney } from '@/lib/money';
import { StudentCredits } from '@/components/credits';
import { useFeedback } from '@/components/feedback';
import { Invoice, InvoiceModal, InvoiceState, Money, Subscription, SubState } from '@/components/finance';
import { ProofForm } from '@/components/payments';
import { Badge, Button, Card, DataState, Empty, Input, PageHeader } from '@/components/ui';

interface Mine { subscriptions: Subscription[]; invoices: (Invoice & { proof: { status: string; rejectReason: string | null; kind: string } | null })[]; creditMinor: number; credits: { id: string; amountMinor: number; reason: string; createdAt: string }[]; currency: string; paymentInstructions: string | null; referral: { code: string; rewardMinor: number; minPaidMinor: number; items: { id: string; status: string; rewardMinor: number | null; createdAt: string }[] } | null }
const REF: Record<string, [string, 'amber' | 'green' | 'gray']> = { PENDING: [tx('بانتظار أول دفعة'), 'amber'], QUALIFIED: [tx('استُحقت المكافأة'), 'green'], REJECTED: [tx('غير محتسبة'), 'gray'] };

export default function BillingPage() {
  const fb = useFeedback();
  const q = useApi<Mine>('/finance/my');
  const [open, setOpen] = useState<string | null>(null), [pay, setPay] = useState<{ id: string; number: string; currency: string; dueMinor: number } | null>(null);
  return (
    <div>
      <PageHeader title={tx('الاشتراك والفواتير')} />
      <DataState {...q}>
        {(d) => {
          const due = d.invoices.filter((i) => i.status === 'OPEN');
          const link = d.referral && `${window.location.origin}/join?ref=${d.referral.code}`;
          return (
            <div className="space-y-5">
              {!!due.length && (
                <Card title={tx('بانتظار الدفع')}>
                  <p className="text-sm text-slate-600">{tx('المبلغ المستحق')}: <Money v={due.reduce((a, i) => a + i.dueMinor, 0)} c={d.currency} className="text-lg font-bold text-slate-900" /></p>
                  {d.paymentInstructions && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{d.paymentInstructions}</p>}
                  <ul className="mt-3 space-y-2">{due.map((i) => (
                    <li key={i.id}>
                      {i.proof?.status === 'REJECTED' && <p className="mb-2 rounded-lg bg-red-50 p-3 text-sm text-red-800">{i.proof.kind === 'CASH' ? tx('لم تؤكد الإدارة الاستلام') : tx('رُفض الإثبات')}: {tr(i.proof.rejectReason ?? '')}</p>}
                      {i.proof?.status === 'PENDING' ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{i.proof.kind === 'CASH' ? tx('بانتظار تأكيد الإدارة استلام المبلغ نقداً') : tx('إثباتك قيد المراجعة')} · <bdi>{i.number}</bdi></p> : <Button onClick={() => setPay(i)}>{tx('دفع الفاتورة {0}', i.number)}</Button>}
                    </li>
                  ))}</ul>
                </Card>
              )}
              <Card title={tx('الاشتراكات')} padded={false}>
                {d.subscriptions.length ? (
                  <ul className="divide-y divide-slate-100">
                    {d.subscriptions.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm"><div className="min-w-44 flex-1"><b className="font-semibold">{s.plan.name}</b><div className="text-slate-500">{s.student.fullName}</div></div><span className="tabular text-slate-600">{fmtDate(s.startsOn)} – {fmtDate(s.endsOn)}</span><SubState state={s.state} /></li>)}
                  </ul>
                ) : <Empty text={tx('لا اشتراكات بعد')} />}
              </Card>
              {[...new Map(d.subscriptions.map((s) => [s.student.id, s.student])).values()].map((s) => <StudentCredits key={s.id} studentId={s.id} name={s.fullName} />)}
              <Card title={tx('الفواتير')} padded={false}>
                {d.invoices.length ? (
                  <ul className="divide-y divide-slate-100">
                    {d.invoices.map((i) => <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm"><div className="min-w-36 flex-1"><b dir="ltr" className="font-semibold">{i.number}</b><div className="text-slate-500">{fmtDate(i.issuedOn)}</div></div><Money v={i.totalMinor} c={i.currency} className="font-semibold" /><InvoiceState i={i} /><Button size="sm" variant="secondary" onClick={() => setOpen(i.id)}>{tx('عرض')}</Button></li>)}
                  </ul>
                ) : <Empty text={tx('لا فواتير بعد')} />}
              </Card>
              {!!d.credits.length && (
                <Card title={<>{tx('رصيد الحساب')}: <Money v={d.creditMinor} c={d.currency} /></>}>
                  <p className="mb-2 text-sm text-slate-600">{tx('يُستعمل الرصيد في سداد فواتيرك القادمة. اطلب ذلك من الإدارة.')}</p>
                  <ul className="divide-y divide-slate-100 text-sm">{d.credits.map((c) => <li key={c.id} className="flex justify-between gap-3 py-2"><span>{tr(c.reason)} <span className="text-slate-500">· {fmtDate(c.createdAt)}</span></span><Money v={c.amountMinor} c={d.currency} /></li>)}</ul>
                </Card>
              )}
              {d.referral && link && (
                <Card title={tx('ادعُ عائلة أخرى')}>
                  <p className="text-sm text-slate-600">{d.referral.minPaidMinor ? tx('إذا سجّلت عائلة برابطك ودفعت {0} على الأقل، يُضاف {1} إلى رصيدك.', fmtMoney(d.referral.minPaidMinor, d.currency), fmtMoney(d.referral.rewardMinor, d.currency)) : tx('إذا سجّلت عائلة برابطك ودفعت أول فاتورة، يُضاف {0} إلى رصيدك.', fmtMoney(d.referral.rewardMinor, d.currency))}</p>
                  <div className="mt-3 flex max-w-xl gap-2" dir="ltr"><Input readOnly aria-label={tx('رابط الدعوة')} value={link} onFocus={(e) => e.target.select()} /><Button variant="secondary" onClick={() => navigator.clipboard.writeText(link).then(() => fb.success(tx('نُسخ الرابط')), fb.error)}><Copy className="h-4 w-4" /> {tx('نسخ')}</Button></div>
                  <a href={`https://wa.me/?text=${encodeURIComponent(`${tx('جرّبوا منصة حرف التعليمية لأطفالكم من 6 إلى 9 سنوات. هذا رابط التسجيل:')}\n${link}`)}`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#25D366] px-5 font-medium text-ink hover:bg-[#1fc05b]"><MessageCircle className="h-5 w-5" aria-hidden /> {tx('أرسل الدعوة عبر واتساب')}</a>
                  {!!d.referral.items.length && <ul className="mt-4 divide-y divide-slate-100 text-sm">{d.referral.items.map((r) => <li key={r.id} className="flex items-center justify-between py-2"><span>{fmtDate(r.createdAt)}</span><Badge color={REF[r.status][1]}>{REF[r.status][0]}</Badge></li>)}</ul>}
                </Card>
              )}
            </div>
          );
        }}
      </DataState>
      {open && <InvoiceModal id={open} onClose={() => setOpen(null)} onPay={(i) => { setOpen(null); setPay(i); }} />}
      {pay && <ProofForm invoice={pay} onClose={() => setPay(null)} onSent={q.reload} />}
    </div>
  );
}
