'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { FileDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { fmtMoney, fromMinor, toMinor } from '@/lib/money';
import { useSession } from '@/lib/session';
import { BarList, downloadCsv, TimeChart } from '@/components/charts';
import { CreditRules, CreditsAdmin, PlanCreditFields, PlanCredits } from '@/components/credits';
import { useFeedback } from '@/components/feedback';
import { FinanceSettings, GuardianPicker, Invoice, InvoiceModal, InvoiceState, Money, MoneyInput, Subscription, SubState } from '@/components/finance';
import { ExpensesView, NetView, RulesView } from '@/components/books';
import { AccountsAdmin, ProofsAdmin } from '@/components/payments';
import { StudentPicker } from '@/components/pickers';
import { planSpan } from '@/lib/plans';
import { emptySubscription, subscriptionBody, SubscriptionPicker, usePlans } from '@/components/subscription-picker';
import { Badge, Button, Card, Checkbox, cn, DataState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, StatCard, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

interface Plan { id: string; name: string; description: string | null; note: string | null; noteEn: string | null; priceMinor: number; months: number; weeks: number | null; period: string; kind: string; subjectIds: string[]; gradeLevelIds: string[]; showOnSite: boolean; sortOrder: number; isActive: boolean; playProductId: string | null; lessonCredits: number | null; creditPeriod: string; creditKinds: string[]; creditRules: CreditRules | null; _count: { subscriptions: number } }
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };

export default function FinancePage() {
  const { can } = useSession(), manage = can('finance.manage');
  const [tab, setTab] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')) ?? 'report');
  const s = useApi<FinanceSettings>('/finance/settings');
  const currency = s.data?.currency ?? '';
  return (
    <div>
      <PageHeader title={tx('المالية والاشتراكات')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'report', label: tx('الملخص') }, { value: 'subs', label: tx('الاشتراكات') }, { value: 'invoices', label: tx('الفواتير') }, { value: 'proofs', label: tx('إثباتات الدفع') }, { value: 'expenses', label: tx('المصروفات') }, { value: 'net', label: tx('صافي الربح') }, { value: 'plans', label: tx('الباقات') }, ...(can('marketing.manage') ? [{ value: 'rules', label: tx('الخصومات والعروض') }] : []), { value: 'accounts', label: tx('طرق الدفع') }, { value: 'credits', label: tx('رصيد الحصص') }, ...(manage ? [{ value: 'settings', label: tx('إعدادات المالية') }] : [])]} />
      <DataState {...s}>
        {(d) => tab === 'report' ? <Report /> : tab === 'subs' ? <Subs manage={manage} currency={currency} /> : tab === 'invoices' ? <Invoices manage={manage} currency={currency} /> : tab === 'proofs' ? <ProofsAdmin /> : tab === 'expenses' ? <ExpensesView currency={currency} /> : tab === 'net' ? <NetView currency={currency} /> : tab === 'rules' ? <RulesView currency={currency} /> : tab === 'accounts' ? <AccountsAdmin manage={manage} /> : tab === 'credits' ? <CreditsAdmin /> : tab === 'plans' ? <Plans manage={manage} currency={currency} /> : <Settings d={d} onSaved={s.setData} />}
      </DataState>
    </div>
  );
}

// ------------------------------------------------------------------ الملخص
interface Rep { currency: string; from: string; to: string; invoicedMinor: number; collectedMinor: number; refundedMinor: number; outstandingMinor: number; overdueMinor: number; discountMinor: number; referralRewardsMinor: number; marketingCostMinor: number; payrollDueMinor: number; subscriptions: { active: number; expired: number; pending: number }; months: { month: string; invoicedMinor: number; collectedMinor: number }[]; plans: { name: string; count: number; invoicedMinor: number }[] }
function Report() {
  const now = new Date();
  const [r, setR] = useState({ from: isoDate(new Date(now.getFullYear(), now.getMonth() - 5, 1)), to: isoDate() });
  const q = useApi<Rep>(`/finance/report${qs(r)}`);
  return (
    <div className="space-y-5">
      <p className="print-only text-sm text-slate-600"><bdi>{r.from}</bdi> – <bdi>{r.to}</bdi></p>
      <div className="no-print flex flex-wrap items-end gap-3">
        <Field label={tx('من')}><Input type="date" value={r.from} max={r.to} onChange={(e) => e.target.value && setR({ ...r, from: e.target.value })} /></Field>
        <Field label={tx('إلى')}><Input type="date" value={r.to} min={r.from} onChange={(e) => e.target.value && setR({ ...r, to: e.target.value })} /></Field>
        {q.data && <Button variant="secondary" onClick={() => downloadCsv(`harf-finance-${r.from}-${r.to}`, [[tx('الشهر'), tx('المفوتر'), tx('المحصّل'), tx('العملة')], ...q.data!.months.map((m) => [m.month, m.invoicedMinor / 100, m.collectedMinor / 100, q.data!.currency])])}><FileDown className="h-4 w-4" /> CSV</Button>}
        <Button variant="secondary" onClick={() => window.print()}><FileDown className="h-4 w-4" /> {tx('تنزيل PDF')}</Button>
      </div>
      <DataState {...q}>
        {(d) => {
          const m = (v: number) => <span dir="ltr">{fmtMoney(v, d.currency)}</span>;
          return (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <StatCard label={tx('المفوتر في المدة')} value={m(d.invoicedMinor)} hint={tx('قيمة الفواتير الصادرة، دُفعت أم لا')} />
                <StatCard color="green" label={tx('المحصّل في المدة')} value={m(d.collectedMinor)} hint={tx('مال وصل فعلاً بعد طرح المسترد')} />
                <StatCard color="amber" label={tx('مستحق لم يُدفع')} value={m(d.outstandingMinor)} hint={d.overdueMinor ? tx('منه متأخر: {0}', fmtMoney(d.overdueMinor, d.currency)) : undefined} />
                <StatCard color="purple" label={tx('مستحقات المعلمين')} value={m(d.payrollDueMinor)} hint={tx('كشوف معتمدة لم تُدفع')} />
              </div>
              <Card title={tx('المفوتر والمحصّل شهرياً')}><TimeChart title={tx('المفوتر والمحصّل شهرياً')} months={d.months.map((x) => x.month)} series={[{ name: tx('المفوتر'), values: d.months.map((x) => x.invoicedMinor / 100) }, { name: tx('المحصّل'), values: d.months.map((x) => x.collectedMinor / 100) }]} format={(n) => n.toLocaleString('en-US')} /></Card>
              <div className="grid gap-5 lg:grid-cols-2">
                <Card title={tx('المفوتر حسب الباقة')}><BarList rows={d.plans.map((p) => ({ name: p.name, value: p.invoicedMinor / 100, hint: tx('{0} فاتورة', p.count) }))} format={(n) => fmtMoney(n * 100, d.currency)} /></Card>
                <Card title={tx('تفاصيل')}>
                  <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm text-slate-600">
                    {([[tx('اشتراكات فعّالة'), d.subscriptions.active], [tx('اشتراكات بانتظار الدفع'), d.subscriptions.pending], [tx('اشتراكات منتهية'), d.subscriptions.expired], [tx('المسترد'), m(d.refundedMinor)], [tx('الخصومات الممنوحة'), m(d.discountMinor)], [tx('مكافآت الإحالة'), m(d.referralRewardsMinor)], [tx('كلفة الحملات'), m(d.marketingCostMinor)]] as const).map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd className="tabular font-semibold text-slate-800">{v}</dd></div>)}
                  </dl>
                </Card>
              </div>
            </div>
          );
        }}
      </DataState>
    </div>
  );
}

// ------------------------------------------------------------------ الاشتراكات
function Subs({ manage, currency }: { manage: boolean; currency: string }) {
  const fb = useFeedback();
  const [state, setState] = useState(''), [search, setSearch] = useState(''), [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false), [open, setOpen] = useState<string | null>(null);
  const q = useApi<Page<Subscription>>(`/finance/subscriptions${qs({ state, search: useDebounced(search), page })}`);
  const renew = async (s: Subscription) => {
    if (!(await fb.confirm({ title: tx('تجديد الاشتراك'), message: tx('تجديد «{0}» للطالب {1} وإصدار فاتورة جديدة بالسعر الحالي للباقة؟', s.plan.name, s.student.fullName), confirmText: tx('تجديد') }))) return;
    try { const i = await api.post<Invoice>(`/finance/subscriptions/${s.id}/renew`); q.reload(); setOpen(i.id); } catch (e) { fb.error(e); }
  };
  const cancel = async (s: Subscription) => {
    const r = await fb.confirm({ title: tx('إلغاء الاشتراك'), message: tx('الفاتورة غير المدفوعة تُلغى معه. وإن دُفع منها شيء فسجّل الاسترداد من الفاتورة إن لزم.'), danger: true, confirmText: tx('إلغاء الاشتراك'), reason: { label: tx('السبب'), minLength: 3 } });
    if (!r) return;
    try { await api.post(`/finance/subscriptions/${s.id}/cancel`, { reason: r.reason }); fb.success(tx('أُلغي الاشتراك')); q.reload(); } catch (e) { fb.error(e); }
  };
  return (
    <Card padded={false} title={tx('الاشتراكات')} actions={manage && <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {tx('اشتراك جديد')}</Button>}>
      <div className="flex flex-wrap gap-3 p-4">
        <SearchInput className="w-64" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('اسم الطالب أو ولي الأمر')} />
        <Select className="w-48" value={state} onChange={(e) => { setState(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={[{ value: 'PENDING', label: tx('بانتظار الدفع') }, { value: 'ACTIVE', label: tx('فعّال') }, { value: 'ENDING', label: tx('ينتهي خلال أسبوعين') }, { value: 'UPCOMING', label: tx('يبدأ لاحقاً') }, { value: 'EXPIRED', label: tx('منتهٍ') }, { value: 'CANCELLED', label: tx('ملغى') }]} />
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('الطالب')}</Th><Th>{tx('الباقة')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('الفاتورة')}</Th><Th /></tr></thead>
              <tbody>
                {d.items.map((s) => (
                  <tr key={s.id}>
                    <Td><div className="font-medium">{s.student.fullName}</div><div className="text-xs text-slate-500">{s.guardian.user.fullName}</div></Td>
                    <Td>{s.plan.name}<div className="text-xs text-slate-500"><Money v={s.priceMinor} c={currency} /></div></Td>
                    <Td className="tabular">{fmtDate(s.startsOn)} – {fmtDate(s.endsOn)}</Td>
                    <Td><SubState state={s.state} />{s.cancelReason && <div className="mt-1 max-w-48 text-xs text-slate-500">{s.cancelReason}</div>}</Td>
                    <Td>{s.invoices.map((i) => <button key={i.id} dir="ltr" className="block text-brand-700 hover:underline" onClick={() => setOpen(i.id)}>{i.number}</button>)}</Td>
                    <Td>{manage && <div className="flex gap-1">{['ACTIVE', 'EXPIRED'].includes(s.state) && !s.renewal && <Button size="sm" variant="secondary" onClick={() => renew(s)}>{tx('تجديد')}</Button>}{['ACTIVE', 'PENDING', 'UPCOMING'].includes(s.state) && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => cancel(s)}>{tx('إلغاء')}</Button>}</div>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination {...d} onChange={setPage} />
          </>
        )}
      </DataState>
      {adding && <NewSub onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); q.reload(); setOpen(id); }} />}
      {open && <InvoiceModal id={open} manage={manage} onClose={() => setOpen(null)} onChanged={q.reload} />}
    </Card>
  );
}

function NewSub({ onClose, onSaved }: { onClose: () => void; onSaved: (invoiceId: string) => void }) {
  const fb = useFeedback();
  const plans = usePlans();
  const [st, setSt] = useState<{ id: string; fullName: string } | null>(null);
  const info = useApi<{ guardians: { isPrimary: boolean; guardian: { id: string; user: { fullName: string } } }[] }>(st && `/students/${st.id}`);
  const [payer, setPayer] = useState(''), [v, setV] = useState(emptySubscription), [ready, setReady] = useState(false), [saving, setSaving] = useState(false);
  const gs = info.data?.guardians ?? [], guardianId = payer || (gs.find((g) => g.isPrimary) ?? gs[0])?.guardian.id;
  const save = async () => {
    setSaving(true);
    try { onSaved((await api.post<Invoice>('/finance/subscriptions', { studentId: st!.id, guardianId, startsOn: v.startsOn, ...subscriptionBody(v, plans.data?.find((p) => p.id === v.planId)) })).id); fb.success(tx('أُنشئ الاشتراك وصدرت فاتورته')); } catch (e) { fb.error(e); } finally { setSaving(false); }
  };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('اشتراك جديد')} footer={<><Button loading={saving} disabled={!st || !guardianId || !ready} onClick={save}>{tx('إنشاء وإصدار الفاتورة')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <Field label={tx('الطالب')} required>{st ? <div className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm">{st.fullName}<button type="button" className="text-brand-700" onClick={() => { setSt(null); setPayer(''); }}>{tx('تغيير')}</button></div> : <StudentPicker onPick={setSt} />}</Field>
        {info.data && !gs.length && <p className="text-sm text-red-600">{tx('اربط الطالب بحساب ولي أمر أولاً')}</p>}
        {gs.length > 1 && <Field label={tx('ولي الأمر الذي يدفع')}><Select value={guardianId} onChange={(e) => setPayer(e.target.value)} options={gs.map((g) => ({ value: g.guardian.id, label: g.guardian.user.fullName }))} /></Field>}
        {st && guardianId && <SubscriptionPicker value={v} onChange={setV} who={{ studentId: st.id, guardianId }} onReady={setReady} />}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ الفواتير
function Invoices({ manage, currency }: { manage: boolean; currency: string }) {
  const [state, setState] = useState(''), [search, setSearch] = useState(''), [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null), [adding, setAdding] = useState(false);
  const q = useApi<Page<Invoice>>(`/finance/invoices${qs({ state, search: useDebounced(search), page })}`);
  return (
    <Card padded={false} title={tx('الفواتير')} actions={manage && <Button size="sm" variant="secondary" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {tx('فاتورة بلا اشتراك')}</Button>}>
      <div className="flex flex-wrap gap-3 p-4">
        <SearchInput className="w-64" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('رقم الفاتورة أو الاسم')} />
        <Select className="w-48" value={state} onChange={(e) => { setState(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={[{ value: 'OPEN', label: tx('غير مدفوعة') }, { value: 'OVERDUE', label: tx('متأخرة') }, { value: 'PAID', label: tx('مدفوعة') }, { value: 'VOID', label: tx('ملغاة') }]} />
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('الرقم')}</Th><Th>{tx('ولي الأمر')}</Th><Th>{tx('الإصدار')}</Th><Th>{tx('الاستحقاق')}</Th><Th>{tx('الإجمالي')}</Th><Th>{tx('المتبقي')}</Th><Th>{tx('الحالة')}</Th></tr></thead>
              <tbody>{d.items.map((i) => <tr key={i.id}><Td><button dir="ltr" className="font-medium text-brand-700 hover:underline" onClick={() => setOpen(i.id)}>{i.number}</button></Td><Td>{i.billTo}</Td><Td>{fmtDate(i.issuedOn)}</Td><Td>{fmtDate(i.dueOn)}</Td><Td><Money v={i.totalMinor} c={i.currency} /></Td><Td><Money v={i.dueMinor} c={i.currency} /></Td><Td><InvoiceState i={i} /></Td></tr>)}</tbody>
            </Table>
            <Pagination {...d} onChange={setPage} />
          </>
        )}
      </DataState>
      {open && <InvoiceModal id={open} manage={manage} onClose={() => setOpen(null)} onChanged={q.reload} />}
      {adding && <NewInvoice currency={currency} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); q.reload(); setOpen(id); }} />}
    </Card>
  );
}

function NewInvoice({ currency, onClose, onSaved }: { currency: string; onClose: () => void; onSaved: (id: string) => void }) {
  const fb = useFeedback();
  const [g, setG] = useState<{ id: string; fullName: string } | null>(null);
  const [lines, setLines] = useState([{ text: '', amount: '' }]);
  const [saving, setSaving] = useState(false);
  const set = (i: number, x: object) => setLines(lines.map((l, k) => (k === i ? { ...l, ...x } : l)));
  const ok = g && lines.every((l) => l.text.trim() && toMinor(l.amount));
  const save = async () => { setSaving(true); try { onSaved((await api.post<Invoice>('/finance/invoices', { guardianId: g!.id, lines: lines.map((l) => ({ text: l.text, amountMinor: toMinor(l.amount) })) })).id); } catch (e) { fb.error(e); } finally { setSaving(false); } };
  return (
    <Modal open onClose={onClose} title={tx('فاتورة بلا اشتراك')} footer={<><Button loading={saving} disabled={!ok} onClick={save}>{tx('إصدار الفاتورة')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <Field label={tx('ولي الأمر')} required><GuardianPicker value={g} onPick={setG} /></Field>
        {lines.map((l, i) => (
          <div key={i} className="flex items-end gap-2">
            <Field className="flex-1" label={tx('البند')} required><Input value={l.text} onChange={(e) => set(i, { text: e.target.value })} /></Field>
            <Field className="w-40" label={tx('المبلغ')} required><MoneyInput currency={currency} value={l.amount} onChange={(amount) => set(i, { amount })} /></Field>
            {lines.length > 1 && <Button variant="ghost" aria-label={tx('حذف البند')} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></Button>}
          </div>
        ))}
        <Button size="sm" variant="secondary" onClick={() => setLines([...lines, { text: '', amount: '' }])}><Plus className="h-4 w-4" /> {tx('بند آخر')}</Button>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ الباقات
function Plans({ manage, currency }: { manage: boolean; currency: string }) {
  const fb = useFeedback();
  const q = useApi<Plan[]>('/finance/plans');
  const [edit, setEdit] = useState<Plan | 'new' | null>(null), credits = useSession().can('subscriptions.manage');
  const grant = async (p: Plan) => { if (!(await fb.confirm({ title: tx('منح الرصيد للمشتركين'), message: tx('يُضاف رصيد «{0}» إلى الاشتراكات الفعّالة التي بدأت قبل عدّ الحصص. من لديه رصيد لا يُضاف له ثانية.', p.name) }))) return; try { fb.success((await api.post<{ message: string }>(`/credits/plans/${p.id}/grant`)).message); } catch (e) { fb.error(e); } };
  const del = async (p: Plan) => { if (!(await fb.confirm({ title: tx('حذف الباقة'), message: tx('حذف «{0}»؟', p.name), danger: true }))) return; try { await api.del(`/finance/plans/${p.id}`); q.reload(); } catch (e) { fb.error(e); } };
  return (
    <Card padded={false} title={tx('الباقات والأسعار')} actions={manage && <Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('باقة جديدة')}</Button>}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table>
            <thead><tr><Th>{tx('الباقة')}</Th><Th>{tx('السعر')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الاشتراكات')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((p) => <tr key={p.id}><Td><b className="font-medium">{p.name}</b>{p.note && <span className="ms-2 rounded-full bg-sun px-2 py-0.5 text-xs font-bold text-ink">{p.note}</span>}{p.description && <div className="max-w-md whitespace-normal text-xs text-slate-500">{p.description}</div>}</Td><Td><Money v={p.priceMinor} c={currency} /></Td><Td>{planSpan(p)}<div className="text-xs text-slate-500">{PLAN_KINDS[p.kind]}{p.showOnSite && ` · ${tx('يظهر في الموقع')}`}</div>{p.lessonCredits && <div className="text-xs text-slate-500">{p.creditPeriod === 'MONTH' ? tx('{0} حصة كل شهر', p.lessonCredits) : tx('{0} حصة', p.lessonCredits)}</div>}</Td><Td>{p._count.subscriptions}</Td><Td><Badge color={p.isActive ? 'green' : 'gray'}>{p.isActive ? tx('متاحة') : tx('متوقفة')}</Badge></Td><Td>{manage && <div className="flex gap-1">{p.lessonCredits && p._count.subscriptions > 0 && credits && <Button size="sm" variant="secondary" onClick={() => grant(p)}>{tx('منح الرصيد للمشتركين')}</Button>}<Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(p)}><Pencil className="h-4 w-4" /></Button>{!p._count.subscriptions && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={() => del(p)}><Trash2 className="h-4 w-4" /></Button>}</div>}</Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
      {edit && <PlanForm p={edit === 'new' ? null : edit} currency={currency} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}
const PLAN_KINDS: Record<string, string> = { GENERAL: tx('باقة عامة'), SUBJECT: tx('سعر مادة واحدة'), BUNDLE: tx('مجموعة مواد'), CUSTOM: tx('مواد مختارة') };
function PlanForm({ p, currency, onClose, onSaved }: { p: Plan | null; currency: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ name: p?.name ?? '', description: p?.description ?? '', price: p ? fromMinor(p.priceMinor) : '', months: String(p?.months ?? 1), weeks: String(p?.weeks ?? 1), note: p?.note ?? '', noteEn: p?.noteEn ?? '', period: p ? (p.weeks ? p.period : 'MONTH') : 'WEEK', kind: p?.kind ?? 'SUBJECT', subjectIds: p?.subjectIds ?? [], gradeLevelIds: p?.gradeLevelIds ?? [], showOnSite: p?.showOnSite ?? true, sortOrder: p?.sortOrder ?? 0, isActive: p?.isActive ?? true, playProductId: p?.playProductId ?? '' });
  const [cr, setCr] = useState<PlanCredits>({ lessonCredits: p?.lessonCredits ?? null, creditPeriod: p?.creditPeriod ?? 'TOTAL', creditKinds: p?.creditKinds ?? ['INDIVIDUAL', 'GROUP'], creditRules: p?.creditRules ?? null });
  const [saving, setSaving] = useState(false);
  const subjects = useApi<{ id: string; name: string }[]>('/subjects'), grades = useApi<{ id: string; name: string }[]>('/grade-levels');
  const flip = (k: 'subjectIds' | 'gradeLevelIds', id: string, one?: boolean) => setF({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : one ? [id] : [...f[k], id] });
  const save = async () => {
    const priceMinor = toMinor(f.price);
    if (!f.name.trim() || priceMinor === null) return fb.error(new Error(tx('اكتب اسم الباقة وسعرها')));
    setSaving(true);
    try { const body = { name: f.name, description: f.description, priceMinor, period: f.period, months: f.period === 'MONTH' ? Number(f.months) : 1, weeks: f.period === 'WEEK' ? Number(f.weeks) : null, note: f.note, noteEn: f.noteEn, kind: f.kind, subjectIds: f.kind === 'GENERAL' ? [] : f.subjectIds, gradeLevelIds: f.gradeLevelIds, showOnSite: f.showOnSite, sortOrder: Number(f.sortOrder), isActive: f.isActive, playProductId: f.playProductId.trim(), ...cr, creditRules: cr.creditRules ?? undefined }; await (p ? api.put(`/finance/plans/${p.id}`, body) : api.post('/finance/plans', body)); fb.success(tx('تم الحفظ')); onSaved(); } catch (e) { fb.error(e); } finally { setSaving(false); }
  };
  return (
    <Modal open size="lg" onClose={onClose} title={p ? tx('تعديل الباقة') : tx('باقة جديدة')} footer={<><Button loading={saving} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <Field label={tx('الاسم')} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <fieldset><legend className="mb-2 text-sm font-medium">{tx('السعر')} <span className="text-red-500">*</span></legend><div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([['WEEK', tx('أسبوعي')], ['MONTH', tx('شهري')], ['YEAR', tx('سنوي')]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={f.period === k} onClick={() => setF({ ...f, period: k, weeks: '1', months: '1' })} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-medium', f.period === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600')}>{label}</button>)}</div></fieldset>
        <div className="grid grid-cols-2 gap-3">
          <Field label={tx('المبلغ')} required hint={p ? tx('السعر الجديد للاشتراكات القادمة فقط') : undefined}><MoneyInput currency={currency} value={f.price} onChange={(price) => setF({ ...f, price })} /></Field>
          <Field label={f.period === 'WEEK' ? tx('عدد الأسابيع') : tx('عدد الأشهر')} hint={f.period === 'MONTH' ? tx('الشهر أربعة أسابيع: مدة الاشتراك {0} أسابيع', Number(f.months) * 4) : f.period === 'YEAR' ? tx('السنة 52 أسبوعاً') : undefined} required><Input type="number" min={1} max={f.period === 'WEEK' ? 52 : 12} disabled={f.period === 'YEAR'} value={f.period === 'YEAR' ? 12 : f.period === 'WEEK' ? f.weeks : f.months} onChange={(e) => setF({ ...f, [f.period === 'WEEK' ? 'weeks' : 'months']: e.target.value })} /></Field>
          <Field label={tx('نوع الباقة')}><Select value={f.kind} disabled={f.kind === 'CUSTOM'} onChange={(e) => setF({ ...f, kind: e.target.value })} options={Object.entries(PLAN_KINDS).filter(([k]) => k !== 'CUSTOM' || f.kind === 'CUSTOM').map(([value, label]) => ({ value, label }))} /></Field>
          <Field label={tx('الترتيب')}><Input type="number" min={0} value={f.sortOrder} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
        </div>
        <div className="rounded-xl bg-[#fff6da] p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('ملاحظة تظهر على إعلان الباقة')} hint={tx('مثل: وفّر 20%، أو عرض محدود. تحل محل نسبة التوفير المحسوبة')}><Input maxLength={60} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
            <Field label={tx('الملاحظة بالإنجليزية')} hint={tx('اختياري، تظهر في الموقع الإنجليزي')}><Input dir="ltr" maxLength={60} value={f.noteEn} onChange={(e) => setF({ ...f, noteEn: e.target.value })} /></Field>
          </div>
          {f.note.trim() && <p className="mt-2 text-sm text-slate-700">{tx('كما تظهر في الموقع')}: <span className="inline-block rounded-full bg-sun px-3 py-1 font-bold text-ink">{f.note.trim()}</span></p>}
        </div>
        <Field label={tx('الوصف')}><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {['SUBJECT', 'BUNDLE'].includes(f.kind) && <fieldset><legend className="mb-2 text-sm font-medium">{f.kind === 'SUBJECT' ? tx('المادة') : tx('المواد')} <span className="text-red-500">*</span></legend><div className="flex flex-wrap gap-x-5 gap-y-2">{subjects.data?.map((x) => <Checkbox key={x.id} label={x.name} checked={f.subjectIds.includes(x.id)} onChange={() => flip('subjectIds', x.id, f.kind === 'SUBJECT')} />)}</div></fieldset>}
        <fieldset><legend className="mb-2 text-sm font-medium">{tx('الصفوف التي تشملها (بلا اختيار: كلها)')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{grades.data?.map((x) => <Checkbox key={x.id} label={x.name} checked={f.gradeLevelIds.includes(x.id)} onChange={() => flip('gradeLevelIds', x.id)} />)}</div></fieldset>
        <PlanCreditFields v={cr} onChange={setCr} />
        <Field label={tx('رمز المنتج في Google Play')} hint={tx('يُترك فارغاً ما لم تُفعّل الشراء داخل التطبيق')}><Input dir="ltr" maxLength={100} value={f.playProductId} onChange={(e) => setF({ ...f, playProductId: e.target.value })} /></Field>
        <div className="flex flex-wrap gap-5"><Checkbox label={tx('متاحة للاشتراك')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /><Checkbox label={tx('تظهر في الموقع')} checked={f.showOnSite} onChange={(showOnSite) => setF({ ...f, showOnSite })} /></div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ الإعدادات
function Settings({ d, onSaved }: { d: FinanceSettings; onSaved: (d: FinanceSettings) => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ ...d, paymentInstructions: d.paymentInstructions ?? '', reward: fromMinor(d.referralRewardMinor), min: fromMinor(d.referralMinPaidMinor) });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    const referralRewardMinor = toMinor(f.reward), referralMinPaidMinor = toMinor(f.min);
    if (referralRewardMinor === null || referralMinPaidMinor === null) return fb.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    try {
      onSaved(await api.patch('/finance/settings', { currency: f.currency, invoicePrefix: f.invoicePrefix, invoiceDueDays: Number(f.invoiceDueDays), paymentInstructions: f.paymentInstructions, referralEnabled: f.referralEnabled, referralRewardMinor, referralMinPaidMinor, teachersSeeEarnings: f.teachersSeeEarnings, payAllAbsentPercent: Number(f.payAllAbsentPercent), payCancelledPercent: Number(f.payCancelledPercent), maxDiscountPercent: Number(f.maxDiscountPercent), trialEnabled: f.trialEnabled }));
      fb.success(tx('تم الحفظ'));
    } catch (e) { fb.error(e); } finally { setSaving(false); }
  };
  return (
    <div className="max-w-3xl space-y-5">
      <Card title={tx('الفواتير')}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={tx('العملة')} hint={tx('لا تتغير بعد أول فاتورة')}><Input dir="ltr" maxLength={3} value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value.toUpperCase() })} /></Field>
          <Field label={tx('بادئة رقم الفاتورة')}><Input dir="ltr" value={f.invoicePrefix} onChange={(e) => setF({ ...f, invoicePrefix: e.target.value.toUpperCase() })} /></Field>
          <Field label={tx('مهلة الدفع بالأيام')}><Input type="number" min={0} max={120} value={f.invoiceDueDays} onChange={(e) => setF({ ...f, invoiceDueDays: Number(e.target.value) })} /></Field>
        </div>
        <Field className="mt-4" label={tx('طريقة الدفع التي تظهر لولي الأمر')} hint={tx('مثل رقم الحساب البنكي واسم صاحبه')}><Textarea value={f.paymentInstructions} onChange={(e) => setF({ ...f, paymentInstructions: e.target.value })} /></Field>
      </Card>
      <Card title={tx('الخصومات والتجربة')}>
        <div className="grid items-end gap-4 sm:grid-cols-2">
          <Field label={tx('الحد الأعلى لمجموع الخصومات (٪)')} hint={tx('لا تتجاوزه العروض مهما اجتمعت')}><Input type="number" min={0} max={100} value={f.maxDiscountPercent} onChange={(e) => setF({ ...f, maxDiscountPercent: Number(e.target.value) })} /></Field>
          <div className="pb-6"><Checkbox label={tx('الحصة التجريبية الأولى مجانية (تظهر في الموقع)')} checked={f.trialEnabled} onChange={(trialEnabled) => setF({ ...f, trialEnabled })} /></div>
        </div>
      </Card>
      <Card title={tx('برنامج الإحالة')}>
        <Checkbox label={tx('تفعيل الإحالة: يظهر لكل ولي أمر رابط يدعو به غيره')} checked={f.referralEnabled} onChange={(referralEnabled) => setF({ ...f, referralEnabled })} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label={tx('المكافأة')} hint={tx('تُضاف إلى رصيد صاحب الرابط')}><MoneyInput currency={f.currency} value={f.reward} onChange={(reward) => setF({ ...f, reward })} /></Field>
          <Field label={tx('أقل مبلغ يدفعه المدعو')} hint={tx('لا مكافأة قبل دفع حقيقي')}><MoneyInput currency={f.currency} value={f.min} onChange={(min) => setF({ ...f, min })} /></Field>
        </div>
      </Card>
      <Card title={tx('رواتب المعلمين')}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('أجر حصة غاب عنها كل الطلاب (٪)')}><Input type="number" min={0} max={100} value={f.payAllAbsentPercent} onChange={(e) => setF({ ...f, payAllAbsentPercent: Number(e.target.value) })} /></Field>
          <Field label={tx('أجر حصة ملغاة (٪)')}><Input type="number" min={0} max={100} value={f.payCancelledPercent} onChange={(e) => setF({ ...f, payCancelledPercent: Number(e.target.value) })} /></Field>
        </div>
        <div className="mt-4"><Checkbox label={tx('يرى المعلم كشوف مستحقاته المعتمدة')} checked={f.teachersSeeEarnings} onChange={(teachersSeeEarnings) => setF({ ...f, teachersSeeEarnings })} /></div>
      </Card>
      <Button loading={saving} onClick={save}>{tx('حفظ الإعدادات')}</Button>
    </div>
  );
}
