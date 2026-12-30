'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { AlertTriangle, FileDown, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fmtMoney, fromMinor, toMinor } from '@/lib/money';
import { downloadCsv } from '@/components/charts';
import { useFeedback } from '@/components/feedback';
import { FinanceSettings, Money, MoneyInput } from '@/components/finance';
import { MODELS, monthName, PayItem, PayrollDetails } from '@/components/payroll';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

interface Run { id: string; year: number; month: number; status: 'DRAFT' | 'APPROVED'; currency: string; approvedAt: string | null; teachers: number; totalMinor: number; paidMinor: number }
interface Agreement { id: string; model: string; rateMinor: number; monthlyMinor?: number | null; percent: number | null; note: string | null; effectiveFrom: string; endsOn: string | null }
type FullRun = Omit<Run, 'teachers' | 'totalMinor' | 'paidMinor'> & { items: PayItem[] };

export default function PayrollPage() {
  const [tab, setTab] = useState('runs');
  const [open, setOpen] = useState<string | null>(null);
  if (open) return <RunView id={open} onBack={() => setOpen(null)} />;
  return (
    <div>
      <PageHeader title={tx('رواتب المعلمين')} subtitle={tx('تُحسب من الحصص التي سُجل حضورها، ثم تعتمدها الإدارة')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'runs', label: tx('الكشوف الشهرية') }, { value: 'agreements', label: tx('اتفاقات الأجر') }]} />
      {tab === 'runs' ? <Runs onOpen={setOpen} /> : <Agreements />}
    </div>
  );
}

function Runs({ onOpen }: { onOpen: (id: string) => void }) {
  const fb = useFeedback();
  const q = useApi<Run[]>('/payroll/runs');
  const [month, setMonth] = useState(isoDate().slice(0, 7));
  const [busy, setBusy] = useState(false);
  const prepare = async () => { setBusy(true); try { const [y, m] = month.split('-').map(Number); onOpen((await api.post<{ id: string }>('/payroll/runs', { year: y, month: m })).id); } catch (e) { fb.error(e); } finally { setBusy(false); } };
  return (
    <Card padded={false} title={tx('الكشوف الشهرية')} actions={<div className="flex items-center gap-2"><Input type="month" aria-label={tx('الشهر')} className="w-44" value={month} max={isoDate().slice(0, 7)} onChange={(e) => setMonth(e.target.value)} /><Button loading={busy} disabled={!month} onClick={prepare}>{tx('إعداد الكشف')}</Button></div>}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table>
            <thead><tr><Th>{tx('الشهر')}</Th><Th>{tx('المعلمون')}</Th><Th>{tx('الإجمالي')}</Th><Th>{tx('المدفوع')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((r) => <tr key={r.id}><Td className="font-medium">{monthName(r.year, r.month)}</Td><Td>{r.teachers}</Td><Td><Money v={r.totalMinor} c={r.currency} /></Td><Td><Money v={r.paidMinor} c={r.currency} /></Td><Td><Badge color={r.status === 'APPROVED' ? 'green' : 'amber'}>{r.status === 'APPROVED' ? tx('معتمد') : tx('مسودة')}</Badge></Td><Td><Button size="sm" variant="secondary" onClick={() => onOpen(r.id)}>{tx('فتح')}</Button></Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}

function RunView({ id, onBack }: { id: string; onBack: () => void }) {
  const fb = useFeedback();
  const q = useApi<FullRun>(`/payroll/runs/${id}`);
  const [item, setItem] = useState<string | null>(null);
  const run = async (path: string, body: object, ok: string) => { try { q.setData(await api.post<FullRun>(path, body)); fb.success(ok); } catch (e) { fb.error(e); } };
  return (
    <DataState {...q}>
      {(r) => {
        const over = new Date(Date.UTC(r.year, r.month, 1)) <= new Date();
        const total = r.items.reduce((a, i) => a + i.totalMinor, 0);
        const cur = r.items.find((i) => i.id === item);
        return (
          <div>
            <PageHeader
              title={tx('رواتب {0}', monthName(r.year, r.month))}
              subtitle={<><Badge color={r.status === 'APPROVED' ? 'green' : 'amber'}>{r.status === 'APPROVED' ? tx('معتمد') : tx('مسودة')}</Badge> <span className="ms-2">{tx('الإجمالي')}: <Money v={total} c={r.currency} className="font-semibold" /></span></>}
              actions={
                <>
                  <Button variant="secondary" onClick={onBack}>{tx('كل الكشوف')}</Button>
                  <Button variant="secondary" onClick={() => downloadCsv(`harf-payroll-${r.year}-${r.month}`, [[tx('المعلم'), tx('الأساس'), tx('مكافآت وخصومات'), tx('الإجمالي'), tx('المدفوع'), tx('المتبقي'), tx('العملة')], ...r.items.map((i) => [i.teacher.fullName, i.baseMinor / 100, i.adjustmentMinor / 100, i.totalMinor / 100, i.paidMinor / 100, i.dueMinor / 100, r.currency])])}><FileDown className="h-4 w-4" /> CSV</Button>
                  <Button variant="secondary" onClick={() => window.print()}><FileDown className="h-4 w-4" /> {tx('تنزيل PDF')}</Button>
                  {r.status === 'DRAFT' && <Button variant="secondary" onClick={() => run('/payroll/runs', { year: r.year, month: r.month }, tx('أُعيد الحساب'))}>{tx('إعادة الحساب')}</Button>}
                  {r.status === 'DRAFT' && <Button variant="success" disabled={!over} title={over ? undefined : tx('يُعتمد الكشف بعد انتهاء الشهر')} onClick={async () => { if (await fb.confirm({ title: tx('اعتماد الكشف'), message: tx('بعد الاعتماد لا تتغير الأرقام، وأي تصحيح يُضاف إلى الشهر التالي.'), confirmText: tx('اعتماد') })) run(`/payroll/runs/${id}/approve`, {}, tx('اعتُمد الكشف')); }}>{tx('اعتماد')}</Button>}
                </>
              }
            />
            {r.status === 'DRAFT' && !over && <p className="mb-4 text-sm text-slate-600">{tx('الشهر لم ينته بعد، فالأرقام أولية ويُعتمد الكشف بعد انتهائه.')}</p>}
            <Card padded={false}>
              {r.items.length ? (
                <Table>
                  <thead><tr><Th>{tx('المعلم')}</Th><Th>{tx('الأساس')}</Th><Th>{tx('مكافآت وخصومات')}</Th><Th>{tx('الإجمالي')}</Th><Th>{tx('المدفوع')}</Th><Th>{tx('المتبقي')}</Th><Th /></tr></thead>
                  <tbody>
                    {r.items.map((i) => (
                      <tr key={i.id}>
                        <Td><div className="font-medium">{i.teacher.fullName}</div>{i.details.warnings.map((w) => <div key={w} className="mt-0.5 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3.5 w-3.5" /> {tr(w)}</div>)}</Td>
                        <Td><Money v={i.baseMinor} c={r.currency} /></Td><Td><Money v={i.adjustmentMinor} c={r.currency} /></Td><Td><Money v={i.totalMinor} c={r.currency} className="font-semibold" /></Td><Td><Money v={i.paidMinor} c={r.currency} /></Td><Td><Money v={i.dueMinor} c={r.currency} /></Td>
                        <Td><Button size="sm" variant="secondary" className="no-print" onClick={() => setItem(i.id)}>{tx('التفاصيل')}</Button></Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              ) : <p className="p-6 text-center text-sm text-slate-600">{tx('لا اتفاقات أجر سارية في هذا الشهر. أضفها من تبويب «اتفاقات الأجر».')}</p>}
            </Card>
            {cur && <ItemModal i={cur} approved={r.status === 'APPROVED'} onClose={() => setItem(null)} onChanged={q.reload} onRun={q.setData} />}
          </div>
        );
      }}
    </DataState>
  );
}

function ItemModal({ i, approved, onClose, onChanged, onRun }: { i: PayItem; approved: boolean; onClose: () => void; onChanged: () => void; onRun: (r: FullRun) => void }) {
  const fb = useFeedback();
  const [adj, setAdj] = useState({ sign: '1', amount: '', reason: '' });
  const [pay, setPay] = useState({ requestId: crypto.randomUUID(), amount: fromMinor(i.dueMinor), paidOn: isoDate(), reference: '' });
  const [busy, setBusy] = useState(false);
  const [lesson, setLesson] = useState<{ id: string; percent: string; note: string } | null>(null);
  const act = async (fn: () => Promise<unknown>) => { setBusy(true); try { await fn(); onChanged(); return true; } catch (e) { fb.error(e); return false; } finally { setBusy(false); } };
  const addAdj = async () => { const v = toMinor(adj.amount); if (!v) return fb.error(new Error(tx('اكتب مبلغاً صحيحاً'))); if (await act(() => api.post(`/payroll/items/${i.id}/adjust`, { amountMinor: v * Number(adj.sign), reason: adj.reason }))) setAdj({ sign: '1', amount: '', reason: '' }); };
  const doPay = async () => { const v = toMinor(pay.amount); if (!v) return fb.error(new Error(tx('اكتب مبلغاً صحيحاً'))); if (await act(() => api.post(`/payroll/items/${i.id}/pay`, { requestId: pay.requestId, amountMinor: v, paidOn: pay.paidOn, ...(pay.reference ? { reference: pay.reference } : {}) }))) { fb.success(tx('سُجلت الدفعة')); onClose(); } };
  const saveLesson = async (percent: number | null) => { setBusy(true); try { onRun(await api.put<FullRun>(`/payroll/lessons/${lesson!.id}`, { percent, note: lesson!.note })); setLesson(null); } catch (e) { fb.error(e); } finally { setBusy(false); } };
  return (
    <Modal open onClose={onClose} size="xl" title={`${i.teacher.fullName} — ${monthName(i.run.year, i.run.month)}`}>
      <div className="space-y-5">
        <PayrollDetails i={i} onLesson={approved ? undefined : (l) => setLesson({ id: l.lessonId, percent: String(l.percent), note: l.note ?? '' })} onRemoveAdjustment={approved ? undefined : (id) => act(() => api.del(`/payroll/adjustments/${id}`))} />
        {!approved ? (
          <div className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-4">
            <Field label={tx('إضافة')}><Select value={adj.sign} onChange={(e) => setAdj({ ...adj, sign: e.target.value })} options={[{ value: '1', label: tx('مكافأة') }, { value: '-1', label: tx('خصم') }]} /></Field>
            <Field label={tx('المبلغ')} className="w-40"><MoneyInput currency={i.run.currency} value={adj.amount} onChange={(amount) => setAdj({ ...adj, amount })} /></Field>
            <Field label={tx('السبب')} className="min-w-48 flex-1"><Input value={adj.reason} onChange={(e) => setAdj({ ...adj, reason: e.target.value })} /></Field>
            <Button variant="secondary" loading={busy} disabled={adj.reason.trim().length < 3} onClick={addAdj}>{tx('إضافة')}</Button>
          </div>
        ) : i.dueMinor > 0 && (
          <div className="flex flex-wrap items-end gap-3 rounded-lg bg-slate-50 p-4">
            <Field label={tx('المبلغ المدفوع')} className="w-40"><MoneyInput currency={i.run.currency} value={pay.amount} onChange={(amount) => setPay({ ...pay, amount })} /></Field>
            <Field label={tx('التاريخ')}><Input type="date" max={isoDate()} value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} /></Field>
            <Field label={tx('رقم العملية')} className="flex-1"><Input dir="ltr" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></Field>
            <Button loading={busy} onClick={doPay}>{tx('تسجيل الدفع')}</Button>
          </div>
        )}
      </div>
      {lesson && (
        <Modal open size="sm" onClose={() => setLesson(null)} title={tx('أجر هذه الحصة')} footer={<><Button loading={busy} onClick={() => saveLesson(Math.max(0, Math.min(100, Number(lesson.percent) || 0)))}>{tx('حفظ')}</Button><Button variant="secondary" onClick={() => saveLesson(null)}>{tx('العودة إلى القاعدة العامة')}</Button></>}>
          <div className="space-y-3">
            <Field label={tx('النسبة المدفوعة (٪)')} hint={tx('0 لغياب المعلم، 50 لحصة غير مكتملة مثلاً')}><Input type="number" min={0} max={100} value={lesson.percent} onChange={(e) => setLesson({ ...lesson, percent: e.target.value })} /></Field>
            <Field label={tx('ملاحظة')}><Input value={lesson.note} onChange={(e) => setLesson({ ...lesson, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function Agreements() {
  const fb = useFeedback();
  const q = useApi<{ id: string; fullName: string; agreements: Agreement[] }[]>('/payroll/agreements');
  const s = useApi<FinanceSettings>('/finance/settings');
  const [add, setAdd] = useState<{ id: string; fullName: string } | null>(null);
  const cur = s.data?.currency ?? '';
  const t = isoDate();
  const text = (a: Agreement) => (a.model === 'REVENUE_PERCENT' ? `${MODELS[a.model]}: ${a.percent}%` : a.model === 'CUSTOM' ? `${MODELS[a.model]}: ${a.note}` : `${MODELS[a.model]}: ${fmtMoney(a.rateMinor, cur)}${a.monthlyMinor ? ` + ${tx('راتب ثابت')} ${fmtMoney(a.monthlyMinor, cur)}` : ''}`);
  const end = async (a: Agreement) => { if (!(await fb.confirm({ title: tx('إنهاء الاتفاق'), message: tx('ينتهي الاتفاق اليوم، وتبقى أيامه السابقة محسوبة.') }))) return; try { await api.post(`/payroll/agreements/${a.id}/end`, { endsOn: t }); q.reload(); } catch (e) { fb.error(e); } };
  return (
    <Card padded={false} title={tx('اتفاقات الأجر')}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <ul className="divide-y divide-slate-100">
            {d.map((x) => {
              const now = x.agreements.find((a) => a.effectiveFrom.slice(0, 10) <= t && (!a.endsOn || a.endsOn.slice(0, 10) >= t));
              return (
                <li key={x.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-48 flex-1">
                    <div className="font-medium text-slate-800">{x.fullName}</div>
                    <div className="text-sm text-slate-600">{now ? text(now) : tx('لا اتفاق سارٍ')}</div>
                    {x.agreements.filter((a) => a !== now).map((a) => <div key={a.id} className="text-xs text-slate-500">{text(a)} ({fmtDate(a.effectiveFrom)} – {a.endsOn ? fmtDate(a.endsOn) : '…'})</div>)}
                  </div>
                  {now && !now.endsOn && <Button size="sm" variant="ghost" onClick={() => end(now)}>{tx('إنهاء')}</Button>}
                  <Button size="sm" variant="secondary" onClick={() => setAdd(x)}><Plus className="h-4 w-4" /> {now ? tx('اتفاق بديل') : tx('إضافة اتفاق')}</Button>
                </li>
              );
            })}
          </ul>
        )}
      </DataState>
      {add && <AgreementForm t={add} currency={cur} onClose={() => setAdd(null)} onSaved={() => { setAdd(null); q.reload(); }} />}
    </Card>
  );
}

function AgreementForm({ t, currency, onClose, onSaved }: { t: { id: string; fullName: string }; currency: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ model: 'PER_LESSON', rate: '', monthly: '', percent: '', note: '', effectiveFrom: isoDate() });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const rateMinor = toMinor(f.rate);
    setBusy(true);
    try {
      await api.post('/payroll/agreements', { teacherId: t.id, model: f.model, effectiveFrom: f.effectiveFrom, note: f.note, ...(f.model === 'REVENUE_PERCENT' ? { percent: Number(f.percent) } : f.model === 'CUSTOM' ? {} : { rateMinor: rateMinor ?? 0, ...(f.monthly && ['PER_LESSON', 'PER_HOUR'].includes(f.model) ? { monthlyMinor: toMinor(f.monthly) ?? 0 } : {}) }) });
      fb.success(tx('تم الحفظ')); onSaved();
    } catch (e) { fb.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={tx('اتفاق أجر: {0}', t.fullName)} footer={<><Button loading={busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <Field label={tx('طريقة الأجر')} required><Select value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} options={Object.entries(MODELS).map(([value, label]) => ({ value, label }))} /></Field>
        {f.model === 'REVENUE_PERCENT' ? <Field label={tx('النسبة (٪)')} required hint={tx('من المبلغ المحصّل فعلاً من اشتراكات طلاب حصصه')}><Input type="number" min={1} max={100} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field> : f.model !== 'CUSTOM' && <Field label={tx('المبلغ')} required><MoneyInput currency={currency} value={f.rate} onChange={(rate) => setF({ ...f, rate })} /></Field>}
        {['PER_LESSON', 'PER_HOUR'].includes(f.model) && <Field label={tx('راتب شهري ثابت معه')} hint={tx('للاتفاق المختلط فقط')}><MoneyInput currency={currency} value={f.monthly} onChange={(monthly) => setF({ ...f, monthly })} /></Field>}
        <Field label={f.model === 'CUSTOM' ? tx('نص الاتفاق') : tx('ملاحظة')} required={f.model === 'CUSTOM'}><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        <Field label={tx('يبدأ من')} required hint={tx('ينتهي الاتفاق السابق في اليوم الذي قبله')}><Input type="date" value={f.effectiveFrom} onChange={(e) => setF({ ...f, effectiveFrom: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
