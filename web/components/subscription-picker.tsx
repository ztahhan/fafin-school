'use client';
import { tr, tx } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { planSpan } from '@/lib/plans';
import { fmtMoney } from '@/lib/money';
import { Money } from './finance';
import { Checkbox, cn, Field, Input, Select } from './ui';

export interface PlanLite { id: string; name: string; description: string | null; priceMinor: number; months: number; weeks: number | null; period: string; note: string | null; kind: string; subjectIds: string[]; gradeLevelIds: string[]; isActive: boolean }
export interface SubscriptionValue { by: 'subjects' | 'plan'; planId: string; subjectIds: string[]; weeks: number; startsOn: string; code: string }
export const emptySubscription = (): SubscriptionValue => ({ by: 'subjects', planId: '', subjectIds: [], weeks: 4, startsOn: isoDate(), code: '' });
/** ما يُرسل إلى الخادم */
export const subscriptionBody = (v: SubscriptionValue, plan?: PlanLite) => ({ ...(v.by === 'plan' ? { planId: v.planId, ...(plan?.weeks ? { weeks: v.weeks } : {}) } : { subjectIds: v.subjectIds, weeks: v.weeks }), ...(v.code.trim() ? { discountCode: v.code.trim() } : {}) });
interface Quote { currency: string; items: { name: string; priceMinor: number; period: string; weeks: number | null; months: number }[]; weeks: number | null; weeklyMinor: number | null; subtotalMinor: number; discountMinor: number; totalMinor: number; capped: boolean; codeIgnored: boolean; discounts: { label: string; percent: number | null; amountMinor: number }[] }

export const usePlans = () => useApi<PlanLite[]>('/finance/plans');

/** اختيار المواد أو الباقة، والسعر يحسبه الخادم فور كل تغيير بالقواعد التي تصدر بها الفاتورة */
export function SubscriptionPicker({ value: v, onChange, who, onReady }: { value: SubscriptionValue; onChange: (v: SubscriptionValue) => void; who: { studentId?: string; guardianId?: string; gradeLevelId?: string; siblingNo?: number }; onReady: (ok: boolean) => void }) {
  const plans = usePlans(), subjects = useApi<{ id: string; name: string }[]>('/subjects');
  const [q, setQ] = useState<Quote | null>(null), [err, setErr] = useState('');
  const active = (plans.data ?? []).filter((p) => p.isActive && p.kind !== 'CUSTOM'), plan = active.find((p) => p.id === v.planId);
  const priced = new Set(active.filter((p) => p.kind === 'SUBJECT').flatMap((p) => p.subjectIds));
  const options = (subjects.data ?? []).filter((s) => priced.has(s.id));
  const ready = v.by === 'plan' ? !!plan : v.subjectIds.length > 0;
  const key = JSON.stringify([v.by, v.planId, v.subjectIds, v.weeks, v.code, who, ready, !!plan?.weeks]);
  useEffect(() => {
    if (!ready || !v.weeks) { setQ(null); setErr(''); onReady(false); return; }
    let live = true;
    const t = setTimeout(() => api.post<Quote>('/finance/pricing/quote', { ...subscriptionBody(v, plan), ...Object.fromEntries(Object.entries(who).filter(([, x]) => x)) })
      .then((r) => { if (live) { setQ(r); setErr(''); onReady(true); } })
      .catch((e: Error) => { if (live) { setQ(null); setErr(e.message); onReady(false); } }), 300);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (x: Partial<SubscriptionValue>) => onChange({ ...v, ...x });
  const row = (label: string, minor: number, cls = '') => <div className={cn('flex justify-between gap-4 py-1', cls)}><span>{label}</span><Money v={minor} c={q!.currency} /></div>;
  return (
    <div className="space-y-4">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
        {([['subjects', tx('حسب المواد')], ['plan', tx('باقة جاهزة')]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={v.by === k} onClick={() => set({ by: k })} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-medium', v.by === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600')}>{label}</button>)}
      </div>
      {v.by === 'subjects' ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-slate-700">{tx('المواد')} <span className="text-red-500">*</span></legend>
          <div className="grid gap-2 sm:grid-cols-2">{options.map((s) => <Checkbox key={s.id} label={s.name} checked={v.subjectIds.includes(s.id)} onChange={(on) => set({ subjectIds: on ? [...v.subjectIds, s.id] : v.subjectIds.filter((x) => x !== s.id) })} />)}</div>
          {plans.data && subjects.data && !options.length && <p className="text-sm text-amber-800">{tx('لا أسعار مواد مفعّلة. أضف باقة لكل مادة من تبويب «الباقات».')}</p>}
        </fieldset>
      ) : (
        <Field label={tx('الباقة')} required><Select value={v.planId} onChange={(e) => { const p = active.find((x) => x.id === e.target.value); set({ planId: e.target.value, ...(p?.weeks ? { weeks: p.weeks } : {}) }); }} placeholder={tx('اختر الباقة')} options={active.map((p) => ({ value: p.id, label: `${p.name} — ${fmtMoney(p.priceMinor, q?.currency ?? '')} / ${planSpan(p)}${p.note ? ` · ${p.note}` : ''}` }))} /></Field>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {v.by === 'plan' && plan?.weeks && plan.period === 'MONTH' && <Field label={tx('عدد الأشهر')} hint={tx('الشهر أربعة أسابيع')} required><Select value={String(v.weeks)} onChange={(e) => set({ weeks: Number(e.target.value) })} options={Array.from({ length: Math.floor(52 / plan.weeks) }, (_, i) => (i + 1) * plan.weeks!).map((w) => ({ value: String(w), label: planSpan(plan, w / plan.weeks!) }))} /></Field>}
        {(v.by === 'subjects' || (plan?.weeks && plan.period === 'WEEK')) && <Field label={tx('عدد الأسابيع')} required><Input type="number" min={1} max={52} value={v.weeks || ''} onChange={(e) => set({ weeks: Math.min(52, Number(e.target.value)) })} /></Field>}
        <Field label={tx('تاريخ البداية')} required><Input type="date" value={v.startsOn} onChange={(e) => set({ startsOn: e.target.value })} /></Field>
        <Field label={tx('رمز خصم')}><Input dir="ltr" value={v.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></Field>
      </div>
      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      {q && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
          {q.items.map((x, i) => <div key={i} className="flex justify-between gap-4 py-1 text-slate-600"><span>{tr(x.name)} / {planSpan(x)}</span><Money v={x.priceMinor} c={q.currency} /></div>)}
          {!!q.weeks && row(tx('مدة الاشتراك: {0}', q.items.every((x) => x.period === 'MONTH') ? planSpan({ period: 'MONTH', months: 1, weeks: q.weeks }) : q.items[0]?.period === 'YEAR' ? planSpan(q.items[0]) : planSpan({ period: 'WEEK', months: 1, weeks: q.weeks })), q.subtotalMinor, 'text-slate-600')}
          {q.discounts.map((d) => row(`${tr(d.label)}${d.percent ? ` (${d.percent}%)` : ''}`, -d.amountMinor, 'text-emerald-800'))}
          {row(tx('المبلغ على الفاتورة'), q.totalMinor, 'mt-1 border-t border-slate-300 pt-2 text-base font-bold text-slate-900')}
          {q.codeIgnored && <p className="mt-1 text-xs text-amber-800">{tx('العرض القائم أنفع من الرمز، فلم يُستعمل الرمز.')}</p>}
          {q.capped && <p className="mt-1 text-xs text-slate-500">{tx('وصل الخصم إلى الحد الأعلى المسموح.')}</p>}
        </div>
      )}
    </div>
  );
}
