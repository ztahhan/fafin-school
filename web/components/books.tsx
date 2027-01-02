'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Paperclip, Plus } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fromMinor, toMinor } from '@/lib/money';
import { useSession } from '@/lib/session';
import { downloadCsv, TimeChart } from './charts';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { GuardianPicker, Money, MoneyInput } from './finance';
import { useAction } from './learning/action';
import { Badge, Button, Card, Checkbox, cn, DataState, Field, Input, Modal, Pagination, Select, StatCard, Table, Td, Textarea, Th } from './ui';

export const EXPENSES: Record<string, string> = { HOSTING: tx('استضافة ونطاق'), SOFTWARE: tx('برامج واشتراكات'), MARKETING: tx('تسويق وإعلان'), CONTENT: tx('محتوى تعليمي'), EQUIPMENT: tx('أجهزة ومعدات'), FEES: tx('رسوم تحويل وخدمات'), OFFICE: tx('إدارة ومكتب'), TAX: tx('ضرائب ورسوم رسمية'), OTHER: tx('أخرى') };
export interface NetReport { from: string; to: string; currency: string; collectedMinor: number; refundedMinor: number; expensesMinor: number; payrollMinor: number; campaignsMinor: number; netMinor: number; byCategory: Record<string, number>; pendingPayroll: string[]; days: { date: string; collectedMinor: number; costMinor: number }[] }

const day = (d: Date) => isoDate(d);
export const RANGES = () => {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate();
  return { today: [day(n), day(n)], week: [day(new Date(y, m, d - 6)), day(n)], month: [day(new Date(y, m, 1)), day(n)], last: [day(new Date(y, m - 1, 1)), day(new Date(y, m, 0))], year: [day(new Date(y, 0, 1)), day(n)] } as Record<string, [string, string]>;
};
/** المدة: أزرار جاهزة وتاريخان */
export function RangePicker({ value, onChange }: { value: { from: string; to: string }; onChange: (v: { from: string; to: string }) => void }) {
  const names: Record<string, string> = { today: tx('اليوم'), week: tx('آخر 7 أيام'), month: tx('هذا الشهر'), last: tx('الشهر الماضي'), year: tx('هذه السنة') }, r = RANGES();
  return (
    <div className="no-print flex flex-wrap items-end gap-2">
      <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
        {Object.entries(names).map(([k, label]) => { const on = r[k][0] === value.from && r[k][1] === value.to; return <button key={k} type="button" aria-pressed={on} onClick={() => onChange({ from: r[k][0], to: r[k][1] })} className={cn('rounded-lg px-3 py-1.5 text-sm font-medium', on ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>{label}</button>; })}
      </div>
      <Input type="date" aria-label={tx('من')} className="w-40" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} />
      <Input type="date" aria-label={tx('إلى')} className="w-40" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} />
    </div>
  );
}

/** يجمع الأيام أسابيع أو شهوراً عندما تطول المدة */
function group(days: NetReport['days']) {
  const key = (d: string) => (days.length <= 31 ? d : days.length <= 120 ? days[Math.floor(days.findIndex((x) => x.date === d) / 7) * 7].date : d.slice(0, 7));
  const m = new Map<string, { a: number; b: number }>();
  for (const x of days) { const k = key(x.date), v = m.get(k) ?? { a: 0, b: 0 }; v.a += x.collectedMinor; v.b += x.costMinor; m.set(k, v); }
  return [...m].map(([k, v]) => ({ k, ...v }));
}

export function NetView({ currency }: { currency: string }) {
  const [r, setR] = useState(() => { const [from, to] = RANGES().month; return { from, to }; });
  const q = useApi<Omit<NetReport, 'currency'>>(`/finance/net${qs(r)}`);
  return (
    <div className="space-y-5">
      <RangePicker value={r} onChange={setR} />
      <p className="print-only text-sm"><bdi>{r.from}</bdi> – <bdi>{r.to}</bdi></p>
      <DataState {...q}>
        {(x) => {
          const d: NetReport = { ...x, currency }, g = group(d.days), line = (label: string, v: number, strong?: boolean) => <div className={cn('flex justify-between gap-4 py-2 text-sm', strong ? 'border-t border-slate-300 text-base font-bold' : 'text-slate-700')}><dt>{label}</dt><dd><Money v={v} c={d.currency} /></dd></div>;
          return (
            <>
              <div className="grid gap-3 sm:grid-cols-3">
                <StatCard color="green" label={tx('الإيرادات المحصّلة')} value={<Money v={d.collectedMinor - d.refundedMinor} c={d.currency} />} hint={tx('مال وصل فعلاً بعد طرح المسترد')} />
                <StatCard color="amber" label={tx('كل المصروفات')} value={<Money v={d.expensesMinor + d.payrollMinor + d.campaignsMinor} c={d.currency} />} />
                <StatCard label={tx('صافي الربح')} value={<Money v={d.netMinor} c={d.currency} className={d.netMinor < 0 ? 'text-red-700' : 'text-emerald-800'} />} />
              </div>
              {!!d.pendingPayroll.length && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{tx('رواتب هذه الأشهر غير معتمدة، فليست ضمن الصافي بعد: {0}', d.pendingPayroll.join('، '))}</p>}
              {g.length > 1 && <Card title={tx('المحصّل والمصروف')}><TimeChart title={tx('المحصّل والمصروف')} months={g.map((x) => x.k)} series={[{ name: tx('المحصّل'), values: g.map((x) => x.a / 100) }, { name: tx('المصروف'), values: g.map((x) => x.b / 100) }]} /></Card>}
              <div className="grid gap-5 lg:grid-cols-2">
                <Card title={tx('كيف حُسب الصافي')} actions={<Button size="sm" variant="secondary" onClick={() => downloadCsv(`harf-net-${d.from}-${d.to}`, [[tx('التاريخ'), tx('المحصّل'), tx('المصروف')], ...d.days.map((x) => [x.date, x.collectedMinor / 100, x.costMinor / 100])])}>CSV</Button>}>
                  <dl>{line(tx('المدفوعات المستلمة'), d.collectedMinor)}{!!d.refundedMinor && line(tx('المسترد'), -d.refundedMinor)}{line(tx('المصروفات المسجلة'), 0 - d.expensesMinor)}{line(tx('رواتب المعلمين المعتمدة'), 0 - d.payrollMinor)}{line(tx('كلفة الحملات'), 0 - d.campaignsMinor)}{line(tx('صافي الربح'), d.netMinor, true)}</dl>
                  <p className="mt-2 text-xs text-slate-500">{tx('السداد من رصيد الحساب لا يُحسب إيراداً لأنه ليس مالاً جديداً. حصص الأرباح توزَّع بعد الصافي ولا تُطرح منه.')}</p>
                </Card>
                <Card title={tx('المصروفات حسب النوع')}>
                  {Object.keys(d.byCategory).length ? <dl>{Object.entries(d.byCategory).sort((a, b) => b[1] - a[1]).map(([k, v]) => <div key={k}>{line(EXPENSES[k] ?? k, v)}</div>)}</dl> : <p className="text-sm text-slate-500">{tx('لا مصروفات في هذه المدة')}</p>}
                </Card>
              </div>
            </>
          );
        }}
      </DataState>
    </div>
  );
}

interface Expense { id: string; category: string; title: string; amountMinor: number; spentOn: string; vendor: string | null; note: string | null; voidedAt: string | null; voidReason: string | null; receipt: { id: string; originalName: string; mimeType: string } | null }
export function ExpensesView({ currency }: { currency: string }) {
  const a = useAction(), manage = useSession().can('expenses.manage');
  const [category, setCategory] = useState(''), [page, setPage] = useState(1), [adding, setAdding] = useState(false), [r, setR] = useState(() => { const [from, to] = RANGES().year; return { from, to }; });
  const q = useApi<{ items: Expense[]; total: number; totalMinor: number; page: number; pageSize: number }>(`/finance/expenses${qs({ ...r, category, page })}`);
  const voidIt = async (x: Expense) => {
    const c = await a.confirm({ title: tx('إلغاء المصروف'), message: tx('يبقى «{0}» في السجل ملغى ولا يُحسب.', x.title), danger: true, confirmText: tx('إلغاء المصروف'), reason: { label: tx('السبب'), minLength: 3 } });
    if (c) a.run(() => api.post(`/finance/expenses/${x.id}/void`, { reason: c.reason }), tx('أُلغي المصروف'), q.reload);
  };
  return (
    <div className="space-y-4">
      <RangePicker value={r} onChange={(v) => { setR(v); setPage(1); }} />
      <Card padded={false} title={<>{tx('المصروفات')}{q.data && <> · <Money v={q.data.totalMinor} c={currency} /></>}</>} actions={<><Select aria-label={tx('كل الأنواع')} className="w-44" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} placeholder={tx('كل الأنواع')} options={Object.entries(EXPENSES).map(([value, label]) => ({ value, label }))} />{manage && <Button size="sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> {tx('مصروف جديد')}</Button>}</>}>
        <DataState {...q} empty={(d) => !d.items.length}>
          {(d) => (
            <>
              <Table>
                <thead><tr><Th>{tx('التاريخ')}</Th><Th>{tx('الوصف')}</Th><Th>{tx('النوع')}</Th><Th>{tx('المبلغ')}</Th><Th /></tr></thead>
                <tbody>{d.items.map((x) => (
                  <tr key={x.id} className={x.voidedAt ? 'text-slate-400' : ''}>
                    <Td className="tabular">{fmtDate(x.spentOn)}</Td>
                    <Td><div className={cn('font-medium', x.voidedAt && 'line-through')}>{x.title}</div><div className="text-xs text-slate-500">{[x.vendor, x.note, x.voidReason && tx('أُلغي: {0}', x.voidReason)].filter(Boolean).join(' · ')}</div>{x.receipt && <a className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline" href={`/api/files/${x.receipt.id}`} target="_blank" rel="noreferrer"><Paperclip className="h-3 w-3" /> {tx('الإيصال')}</a>}</Td>
                    <Td>{EXPENSES[x.category] ?? x.category}</Td><Td><Money v={x.amountMinor} c={currency} /></Td>
                    <Td>{manage && !x.voidedAt && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => voidIt(x)}>{tx('إلغاء')}</Button>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
              <Pagination {...d} onChange={setPage} />
            </>
          )}
        </DataState>
      </Card>
      {adding && <ExpenseForm currency={currency} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); q.reload(); }} />}
    </div>
  );
}
function ExpenseForm({ currency, onClose, onSaved }: { currency: string; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), up = useUploadsHook();
  const [requestId] = useState(() => crypto.randomUUID()), [saving, setSaving] = useState(false);
  const [f, setF] = useState({ category: 'SOFTWARE', title: '', amount: '', spentOn: isoDate(), vendor: '', note: '' });
  const save = async () => {
    const amountMinor = toMinor(f.amount);
    if (!amountMinor) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    const { amount: _, ...rest } = f;
    await a.run(() => api.post('/finance/expenses', { ...rest, requestId, amountMinor, receiptId: up.files[up.files.length - 1]?.id }), tx('سُجل المصروف'), onSaved);
    setSaving(false);
  };
  return (
    <Modal open onClose={onClose} title={tx('مصروف جديد')} footer={<><Button loading={saving} disabled={!f.title.trim() || up.busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" label={tx('الوصف')} required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={tx('المبلغ')} required><MoneyInput currency={currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>
        <Field label={tx('النوع')}><Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} options={Object.entries(EXPENSES).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('تاريخ الدفع')} required><Input type="date" max={isoDate()} value={f.spentOn} onChange={(e) => setF({ ...f, spentOn: e.target.value })} /></Field>
        <Field label={tx('الجهة المستلمة')}><Input value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('ملاحظة')}><Textarea rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2"><UploadButton label={tx('صورة الإيصال')} multiple={false} accept=".png,.jpg,.jpeg,.webp,.pdf" onFiles={up.add} busy={up.busy} /><FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((x) => x.id !== id))} /></div>
      </div>
      <p className="mt-3 text-xs text-slate-500">{tx('لا تسجّل رواتب المعلمين ولا كلفة الحملات هنا: تدخلان في الصافي من صفحتيهما.')}</p>
    </Modal>
  );
}

// ------------------------------------------------------------ الخصومات التلقائية
export interface Rule { id: string; kind: string; name: string; nameEn: string | null; description: string | null; descriptionEn: string | null; percent: number | null; amountMinor: number | null; maxMinor: number | null; siblingNo: number | null; guardianId: string | null; planIds: string[]; gradeLevelIds: string[]; startsOn: string | null; endsOn: string | null; firstInvoiceOnly: boolean; stackable: boolean; isActive: boolean; showOnSite: boolean; sortOrder: number }
const KINDS: Record<string, string> = { SIBLING: tx('خصم الإخوة'), OFFER: tx('عرض أو موسم'), SPECIAL: tx('خصم لعائلة محددة') };
const ruleState = (r: Rule): [string, 'green' | 'gray' | 'amber'] => { const t = isoDate(); return !r.isActive ? [tx('متوقف'), 'gray'] : r.endsOn && r.endsOn.slice(0, 10) < t ? [tx('انتهى'), 'gray'] : r.startsOn && r.startsOn.slice(0, 10) > t ? [tx('يبدأ لاحقاً'), 'amber'] : [tx('يعمل الآن'), 'green']; };
export function RulesView({ currency }: { currency: string }) {
  const a = useAction();
  const q = useApi<Rule[]>('/finance/pricing/rules');
  const [edit, setEdit] = useState<Rule | 'new' | null>(null);
  const del = async (r: Rule) => { if (await a.confirm({ title: tx('حذف الخصم'), message: tx('حذف «{0}»؟ الفواتير السابقة لا تتغير.', r.name), danger: true })) a.run(() => api.del(`/finance/pricing/rules/${r.id}`), tx('حُذف الخصم'), q.reload); };
  const toggle = (r: Rule) => { const { id, ...rest } = r; a.run(() => api.put(`/finance/pricing/rules/${id}`, body({ ...rest, isActive: !r.isActive })), r.isActive ? tx('توقف الخصم') : tx('بدأ الخصم يعمل'), q.reload); };
  return (
    <Card padded={false} title={tx('الخصومات والعروض')} actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('خصم جديد')}</Button>}>
      <p className="px-4 pt-4 text-sm text-slate-600">{tx('تُطبَّق وحدها على الفواتير الجديدة. القابلة للجمع تُجمع، وغيرها يؤخذ الأنفع للعائلة، ولا يتجاوز المجموع الحد الأعلى في إعدادات المالية.')}</p>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table className="mt-3">
            <thead><tr><Th>{tx('الخصم')}</Th><Th>{tx('القيمة')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((r) => { const [label, color] = ruleState(r); return (
              <tr key={r.id}>
                <Td><b className="font-medium">{tr(r.name)}</b><div className="text-xs text-slate-500">{[KINDS[r.kind], r.siblingNo && tx('من الطفل رقم {0}', r.siblingNo), r.firstInvoiceOnly && tx('أول فاتورة فقط'), r.stackable ? tx('يُجمع مع غيره') : tx('لا يُجمع'), r.showOnSite && tx('يظهر في الموقع')].filter(Boolean).join(' · ')}</div></Td>
                <Td>{r.percent !== null ? `${r.percent}%` : <Money v={r.amountMinor!} c={currency} />}{r.maxMinor !== null && <div className="text-xs text-slate-500">{tx('بحد أقصى')} <Money v={r.maxMinor} c={currency} /></div>}</Td>
                <Td className="tabular text-xs">{r.startsOn || r.endsOn ? `${r.startsOn ? fmtDate(r.startsOn) : '…'} – ${r.endsOn ? fmtDate(r.endsOn) : '…'}` : tx('دائم')}</Td>
                <Td><Badge color={color}>{label}</Badge></Td>
                <Td><div className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => toggle(r)}>{r.isActive ? tx('إيقاف') : tx('تشغيل')}</Button><Button size="sm" variant="secondary" onClick={() => setEdit(r)}>{tx('تعديل')}</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => del(r)}>{tx('حذف')}</Button></div></Td>
              </tr>
            ); })}</tbody>
          </Table>
        )}
      </DataState>
      {edit && <RuleForm r={edit === 'new' ? null : edit} currency={currency} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}
/** ما يقبله الخادم من القاعدة، بلا التواريخ الفارغة */
const body = (r: Omit<Rule, 'id'>) => ({
  kind: r.kind, name: r.name, nameEn: r.nameEn ?? '', description: r.description ?? '', descriptionEn: r.descriptionEn ?? '', percent: r.percent, amountMinor: r.amountMinor, maxMinor: r.maxMinor, siblingNo: r.siblingNo, guardianId: r.guardianId, planIds: r.planIds, gradeLevelIds: r.gradeLevelIds,
  ...(r.startsOn ? { startsOn: r.startsOn.slice(0, 10) } : {}), ...(r.endsOn ? { endsOn: r.endsOn.slice(0, 10) } : {}), firstInvoiceOnly: r.firstInvoiceOnly, stackable: r.stackable, isActive: r.isActive, showOnSite: r.showOnSite, sortOrder: r.sortOrder,
});
function RuleForm({ r, currency, onClose, onSaved }: { r: Rule | null; currency: string; onClose: () => void; onSaved: () => void }) {
  const a = useAction();
  const plans = useApi<{ id: string; name: string; kind: string }[]>('/finance/plans'), grades = useApi<{ id: string; name: string }[]>('/grade-levels');
  const [f, setF] = useState<Omit<Rule, 'id'>>(r ?? { kind: 'OFFER', name: '', nameEn: '', description: '', descriptionEn: '', percent: 10, amountMinor: null, maxMinor: null, siblingNo: null, guardianId: null, planIds: [], gradeLevelIds: [], startsOn: isoDate(), endsOn: null, firstInvoiceOnly: false, stackable: false, isActive: true, showOnSite: true, sortOrder: 0 });
  const [by, setBy] = useState(r?.amountMinor != null ? 'amount' : 'percent'), [amount, setAmount] = useState(r?.amountMinor != null ? fromMinor(r.amountMinor) : ''), [max, setMax] = useState(r?.maxMinor != null ? fromMinor(r.maxMinor) : '');
  const [guardian, setGuardian] = useState<{ id: string; fullName: string } | null>(r?.guardianId ? { id: r.guardianId, fullName: tx('العائلة المختارة') } : null), [saving, setSaving] = useState(false);
  const flip = (k: 'planIds' | 'gradeLevelIds', id: string) => setF({ ...f, [k]: f[k].includes(id) ? f[k].filter((x) => x !== id) : [...f[k], id] });
  const save = async () => {
    const amountMinor = by === 'amount' ? toMinor(amount) : null, maxMinor = max ? toMinor(max) : null;
    if ((by === 'amount' && !amountMinor) || (max && !maxMinor)) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setSaving(true);
    const d = body({ ...f, percent: by === 'percent' ? Number(f.percent) : null, amountMinor, maxMinor, siblingNo: f.kind === 'SIBLING' ? Number(f.siblingNo ?? 2) : null, guardianId: f.kind === 'SPECIAL' ? (guardian?.id ?? null) : null, showOnSite: f.kind !== 'SPECIAL' && f.showOnSite });
    await a.run(() => (r ? api.put(`/finance/pricing/rules/${r.id}`, d) : api.post('/finance/pricing/rules', d)), tx('حُفظ الخصم'), onSaved);
    setSaving(false);
  };
  return (
    <Modal open size="lg" onClose={onClose} title={r ? tx('تعديل الخصم') : tx('خصم جديد')} footer={<><Button loading={saving} disabled={!f.name.trim()} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('النوع')}><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} /></Field>
        {f.kind === 'SIBLING' && <Field label={tx('يبدأ من الطفل رقم')}><Input type="number" min={2} max={10} value={f.siblingNo ?? 2} onChange={(e) => setF({ ...f, siblingNo: Number(e.target.value) })} /></Field>}
        {f.kind === 'SPECIAL' && <Field label={tx('ولي الأمر')} required><GuardianPicker value={guardian} onPick={setGuardian} /></Field>}
        <Field label={tx('الاسم')} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('الاسم بالإنكليزية')}><Input dir="ltr" value={f.nameEn ?? ''} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={tx('طريقة الخصم')}><Select value={by} onChange={(e) => setBy(e.target.value)} options={[{ value: 'percent', label: tx('نسبة مئوية') }, { value: 'amount', label: tx('مبلغ ثابت') }]} /></Field>
        {by === 'percent' ? <Field label={tx('النسبة (٪)')} required><Input type="number" min={1} max={100} value={f.percent ?? ''} onChange={(e) => setF({ ...f, percent: Number(e.target.value) })} /></Field> : <Field label={tx('المبلغ')} required><MoneyInput currency={currency} value={amount} onChange={setAmount} /></Field>}
        <Field label={tx('الحد الأقصى للخصم')} hint={tx('فارغ: بلا حد خاص')}><MoneyInput currency={currency} value={max} onChange={setMax} /></Field>
        <span className="hidden sm:block" />
        <Field label={tx('يبدأ في')}><Input type="date" value={f.startsOn?.slice(0, 10) ?? ''} onChange={(e) => setF({ ...f, startsOn: e.target.value || null })} /></Field>
        <Field label={tx('ينتهي في')}><Input type="date" value={f.endsOn?.slice(0, 10) ?? ''} onChange={(e) => setF({ ...f, endsOn: e.target.value || null })} /></Field>
        <Field className="sm:col-span-2" label={tx('الوصف في الموقع')}><Textarea rows={2} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('الوصف بالإنكليزية')}><Textarea rows={2} dir="ltr" value={f.descriptionEn ?? ''} onChange={(e) => setF({ ...f, descriptionEn: e.target.value })} /></Field>
      </div>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('الباقات التي يشملها (بلا اختيار: كلها)')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{plans.data?.map((p) => <Checkbox key={p.id} label={p.name} checked={f.planIds.includes(p.id)} onChange={() => flip('planIds', p.id)} />)}</div></fieldset>
      <fieldset className="mt-4"><legend className="mb-2 text-sm font-medium">{tx('الصفوف التي يشملها (بلا اختيار: كلها)')}</legend><div className="flex flex-wrap gap-x-5 gap-y-2">{grades.data?.map((p) => <Checkbox key={p.id} label={p.name} checked={f.gradeLevelIds.includes(p.id)} onChange={() => flip('gradeLevelIds', p.id)} />)}</div></fieldset>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <Checkbox label={tx('يُجمع مع خصومات أخرى')} checked={f.stackable} onChange={(stackable) => setF({ ...f, stackable })} />
        <Checkbox label={tx('لأول فاتورة مدفوعة فقط')} checked={f.firstInvoiceOnly} onChange={(firstInvoiceOnly) => setF({ ...f, firstInvoiceOnly })} />
        {f.kind !== 'SPECIAL' && <Checkbox label={tx('يُذكر في الموقع أثناء مدته بلا نسبة أو مبلغ')} checked={f.showOnSite} onChange={(showOnSite) => setF({ ...f, showOnSite })} />}
        <Checkbox label={tx('يعمل')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
      </div>
    </Modal>
  );
}
