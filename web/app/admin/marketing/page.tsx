'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Copy, Pencil, Plus } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fmtMoney, fromMinor, toMinor } from '@/lib/money';
import { useSession } from '@/lib/session';
import { useFeedback } from '@/components/feedback';
import { Money, MoneyInput } from '@/components/finance';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Select, StatCard, Table, Tabs, Td, Th } from '@/components/ui';

interface Code { id: string; code: string; percent: number | null; amountMinor: number | null; startsOn: string | null; endsOn: string | null; maxUses: number | null; maxPerGuardian: number; planIds: string[]; firstPaymentOnly: boolean; isActive: boolean; campaignId: string | null; campaign: { name: string } | null; used: number; discountMinor: number }
interface Campaign { id: string; name: string; slug: string; channel: string; costMinor: number; startsOn: string | null; endsOn: string | null; isActive: boolean; inquiries: number; enrolled: number; redemptions: number; discountMinor: number; revenueMinor: number }
interface Ref { id: string; status: string; rewardMinor: number | null; rejectReason: string | null; createdAt: string; referrer: { user: { fullName: string } }; referred: { user: { fullName: string } } }
type Cur = { currency: string };

export default function MarketingPage() {
  const { can } = useSession();
  const [tab, setTab] = useState('campaigns');
  // العملة من إعدادات المالية. من يدير التسويق بلا صلاحية المالية يرى المبالغ بلا رمز
  const s = useApi<{ currency: string }>(can('finance.view') ? '/finance/settings' : null);
  const currency = s.data?.currency ?? '';
  return (
    <div>
      <PageHeader title={tx('التسويق والخصومات')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'campaigns', label: tx('الحملات') }, { value: 'codes', label: tx('رموز الخصم') }, { value: 'referrals', label: tx('الإحالات') }]} />
      {tab === 'campaigns' ? <Campaigns currency={currency} /> : tab === 'codes' ? <Codes currency={currency} /> : <Referrals currency={currency} />}
    </div>
  );
}
const period = (a: string | null, b: string | null) => (a || b ? `${a ? fmtDate(a) : '…'} – ${b ? fmtDate(b) : '…'}` : tx('بلا حد'));

function Campaigns({ currency }: Cur) {
  const fb = useFeedback();
  const q = useApi<Campaign[]>('/marketing/campaigns');
  const src = useApi<{ total: number; referral: number; campaign: number; direct: number; enrolled: number }>('/marketing/sources');
  const [edit, setEdit] = useState<Campaign | 'new' | null>(null);
  const copy = (slug: string) => navigator.clipboard.writeText(`https://harfp.online/join?c=${slug}`).then(() => fb.success(tx('نُسخ الرابط')), fb.error);
  return (
    <div className="space-y-5">
      {src.data && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label={tx('كل طلبات التسجيل')} value={src.data.total} hint={tx('سجّل منها: {0}', src.data.enrolled)} /><StatCard label={tx('من الحملات')} value={src.data.campaign} /><StatCard label={tx('من الإحالات')} value={src.data.referral} /><StatCard label={tx('مباشرة')} value={src.data.direct} /></div>}
      <Card padded={false} title={tx('الحملات')} actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('حملة جديدة')}</Button>}>
        <DataState {...q} empty={(d) => !d.length}>
          {(d) => (
            <Table>
              <thead><tr><Th>{tx('الحملة')}</Th><Th>{tx('الطلبات')}</Th><Th>{tx('سجّلوا')}</Th><Th>{tx('الكلفة')}</Th><Th>{tx('الخصومات')}</Th><Th>{tx('المحصّل برموزها')}</Th><Th /></tr></thead>
              <tbody>{d.map((c) => <tr key={c.id}><Td><b className="font-medium">{c.name}</b> {!c.isActive && <Badge>{tx('متوقفة')}</Badge>}<div className="text-xs text-slate-500">{c.channel} · {period(c.startsOn, c.endsOn)}</div></Td><Td>{c.inquiries}</Td><Td>{c.enrolled}</Td><Td><Money v={c.costMinor} c={currency} /></Td><Td><Money v={c.discountMinor} c={currency} /></Td><Td><Money v={c.revenueMinor} c={currency} /></Td><Td><div className="flex gap-1"><Button size="sm" variant="secondary" onClick={() => copy(c.slug)}><Copy className="h-3.5 w-3.5" /> {tx('نسخ الرابط')}</Button><Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button></div></Td></tr>)}</tbody>
            </Table>
          )}
        </DataState>
      </Card>
      {edit && <CampaignForm c={edit === 'new' ? null : edit} currency={currency} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </div>
  );
}
const day = (v: string | null) => v?.slice(0, 10) ?? '';
function CampaignForm({ c, currency, onClose, onSaved }: Cur & { c: Campaign | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ name: c?.name ?? '', slug: c?.slug ?? '', channel: c?.channel ?? '', cost: fromMinor(c?.costMinor ?? 0), startsOn: day(c?.startsOn ?? null), endsOn: day(c?.endsOn ?? null), isActive: c?.isActive ?? true });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const costMinor = toMinor(f.cost || '0');
    if (costMinor === null) return fb.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    setBusy(true);
    try { const { cost: _, startsOn, endsOn, ...rest } = f; const body = { ...rest, costMinor, ...(startsOn ? { startsOn } : {}), ...(endsOn ? { endsOn } : {}) }; await (c ? api.put(`/marketing/campaigns/${c.id}`, body) : api.post('/marketing/campaigns', body)); fb.success(tx('تم الحفظ')); onSaved(); } catch (e) { fb.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={c ? tx('تعديل الحملة') : tx('حملة جديدة')} footer={<><Button loading={busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('الاسم')} required><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('القناة')} required hint={tx('مثل فيسبوك أو إنستغرام')}><Input value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })} /></Field>
        <Field label={tx('اسم الرابط')} required hint={tx('أحرف إنكليزية صغيرة وأرقام وشرطات')}><Input dir="ltr" value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} /></Field>
        <Field label={tx('الكلفة')}><MoneyInput currency={currency} value={f.cost} onChange={(cost) => setF({ ...f, cost })} /></Field>
        <Field label={tx('البداية')}><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></Field>
        <Field label={tx('النهاية')}><Input type="date" value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></Field>
        <Checkbox label={tx('فعّالة')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
      </div>
    </Modal>
  );
}

function Codes({ currency }: Cur) {
  const q = useApi<Code[]>('/marketing/codes');
  const [edit, setEdit] = useState<Code | 'new' | null>(null);
  return (
    <Card padded={false} title={tx('رموز الخصم')} actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('رمز جديد')}</Button>}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table>
            <thead><tr><Th>{tx('الرمز')}</Th><Th>{tx('الخصم')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الاستعمال')}</Th><Th>{tx('مجموع الخصم')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>{d.map((c) => <tr key={c.id}><Td><b dir="ltr" className="font-mono">{c.code}</b>{c.campaign && <div className="text-xs text-slate-500">{c.campaign.name}</div>}</Td><Td>{c.percent ? `${c.percent}%` : <Money v={c.amountMinor!} c={currency} />}{c.firstPaymentOnly && <div className="text-xs text-slate-500">{tx('الدفعة الأولى فقط')}</div>}</Td><Td>{period(c.startsOn, c.endsOn)}</Td><Td className="tabular">{c.maxUses ? tx('{0} من {1}', c.used, c.maxUses) : c.used}</Td><Td><Money v={c.discountMinor} c={currency} /></Td><Td><Badge color={c.isActive ? 'green' : 'gray'}>{c.isActive ? tx('فعّال') : tx('متوقف')}</Badge></Td><Td><Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /></Button></Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
      {edit && <CodeForm c={edit === 'new' ? null : edit} currency={currency} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}
function CodeForm({ c, currency, onClose, onSaved }: Cur & { c: Code | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const { can } = useSession();
  const plans = useApi<{ id: string; name: string }[]>(can('finance.view') ? '/finance/plans' : null);
  const camps = useApi<Campaign[]>('/marketing/campaigns');
  const [f, setF] = useState({ code: c?.code ?? '', kind: c?.amountMinor ? 'amount' : 'percent', percent: String(c?.percent ?? ''), amount: c?.amountMinor ? fromMinor(c.amountMinor) : '', startsOn: day(c?.startsOn ?? null), endsOn: day(c?.endsOn ?? null), maxUses: String(c?.maxUses ?? ''), maxPerGuardian: String(c?.maxPerGuardian ?? 1), planIds: c?.planIds ?? [], firstPaymentOnly: c?.firstPaymentOnly ?? false, isActive: c?.isActive ?? true, campaignId: c?.campaignId ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const amountMinor = f.kind === 'amount' ? toMinor(f.amount) : null, percent = f.kind === 'percent' ? Number(f.percent) || null : null;
    if (!amountMinor && !percent) return fb.error(new Error(tx('اكتب قيمة الخصم')));
    setBusy(true);
    try {
      const body = { code: f.code, percent, amountMinor, ...(f.startsOn ? { startsOn: f.startsOn } : {}), ...(f.endsOn ? { endsOn: f.endsOn } : {}), maxUses: f.maxUses ? Number(f.maxUses) : null, maxPerGuardian: Number(f.maxPerGuardian) || 1, planIds: f.planIds, firstPaymentOnly: f.firstPaymentOnly, isActive: f.isActive, campaignId: f.campaignId || null };
      await (c ? api.put(`/marketing/codes/${c.id}`, body) : api.post('/marketing/codes', body));
      fb.success(tx('تم الحفظ')); onSaved();
    } catch (e) { fb.error(e); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={c ? tx('تعديل الرمز') : tx('رمز خصم جديد')} footer={<><Button loading={busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('الرمز')} required><Input dir="ltr" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>
        <Field label={tx('نوع الخصم')}><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'percent', label: tx('نسبة مئوية') }, { value: 'amount', label: tx('مبلغ ثابت') }]} /></Field>
        {f.kind === 'percent' ? <Field label={tx('النسبة (٪)')} required><Input type="number" min={1} max={100} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field> : <Field label={tx('المبلغ')} required><MoneyInput currency={currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>}
        <Field label={tx('الحملة')}><Select value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })} placeholder={tx('بلا حملة')} options={(camps.data ?? []).map((x) => ({ value: x.id, label: x.name }))} /></Field>
        <Field label={tx('البداية')}><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></Field>
        <Field label={tx('النهاية')}><Input type="date" value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></Field>
        <Field label={tx('أقصى عدد استعمالات')} hint={tx('فارغ يعني بلا حد')}><Input type="number" min={1} value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></Field>
        <Field label={tx('لكل ولي أمر')}><Input type="number" min={1} value={f.maxPerGuardian} onChange={(e) => setF({ ...f, maxPerGuardian: e.target.value })} /></Field>
        {!!plans.data?.length && <div className="sm:col-span-2"><div className="mb-1 text-sm font-medium text-slate-700">{tx('الباقات المشمولة (بلا تحديد: كلها)')}</div><div className="flex flex-wrap gap-4">{plans.data.map((p) => <Checkbox key={p.id} label={p.name} checked={f.planIds.includes(p.id)} onChange={(v) => setF({ ...f, planIds: v ? [...f.planIds, p.id] : f.planIds.filter((x) => x !== p.id) })} />)}</div></div>}
        <Checkbox label={tx('للدفعة الأولى فقط')} checked={f.firstPaymentOnly} onChange={(firstPaymentOnly) => setF({ ...f, firstPaymentOnly })} />
        <Checkbox label={tx('فعّال')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
      </div>
    </Modal>
  );
}

const REF: Record<string, [string, 'amber' | 'green' | 'gray']> = { PENDING: [tx('بانتظار أول دفعة'), 'amber'], QUALIFIED: [tx('استُحقت المكافأة'), 'green'], REJECTED: [tx('غير محتسبة'), 'gray'] };
function Referrals({ currency }: Cur) {
  const fb = useFeedback();
  const q = useApi<Ref[]>('/marketing/referrals');
  const reject = async (r: Ref) => { const c = await fb.confirm({ title: tx('رفض الإحالة'), message: tx('لن تُستحق مكافأة لهذه الإحالة.'), danger: true, reason: { label: tx('السبب'), minLength: 3 } }); if (!c) return; try { await api.post(`/marketing/referrals/${r.id}/reject`, { reason: c.reason }); q.reload(); } catch (e) { fb.error(e); } };
  return (
    <Card padded={false} title={tx('الإحالات')}>
      <p className="px-4 pt-4 text-sm text-slate-600">{tx('تُسجل الإحالة تلقائياً عند أول اشتراك لعائلة وصل طلبها من رابط دعوة، وتُستحق المكافأة بعد دفعها. التفعيل والمبلغ من إعدادات المالية.')}</p>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table className="mt-3">
            <thead><tr><Th>{tx('صاحب الدعوة')}</Th><Th>{tx('العائلة الجديدة')}</Th><Th>{tx('التاريخ')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('المكافأة')}</Th><Th /></tr></thead>
            <tbody>{d.map((r) => <tr key={r.id}><Td>{r.referrer.user.fullName}</Td><Td>{r.referred.user.fullName}</Td><Td>{fmtDate(r.createdAt)}</Td><Td><Badge color={REF[r.status][1]}>{REF[r.status][0]}</Badge>{r.rejectReason && <div className="text-xs text-slate-500">{tr(r.rejectReason)}</div>}</Td><Td>{r.rewardMinor ? <span dir="ltr">{fmtMoney(r.rewardMinor, currency)}</span> : '—'}</Td><Td>{r.status === 'PENDING' && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => reject(r)}>{tx('رفض')}</Button>}</Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
    </Card>
  );
}
