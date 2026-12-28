'use client';
import Link from 'next/link';
import { useState } from 'react';
import { tr, tx } from '@/lib/i18n';
import { api, qs } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from './learning/action';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Pagination, SearchInput, Select, Table, Td, Th } from './ui';

type Outcome = 'CONSUME' | 'REFUND';
export interface CreditRules { absent?: Outcome; excused?: Outcome; platformCancel?: Outcome; familyCancelEarly?: Outcome; familyCancelLate?: Outcome; cancelHours?: number; unused?: 'EXPIRE' | 'CARRY' }
export interface PlanCredits { lessonCredits: number | null; creditPeriod: string; creditKinds: string[]; creditRules: CreditRules | null }
interface Entry { id: string; type: string; quantity: number; balanceBefore: number; balanceAfter: number; reason: string | null; createdAt: string; actor: string | null; lesson: { id: string; subject: string; startsAt: string } | null; student?: { id: string; fullName: string } }

export const CREDIT_TYPES: Record<string, { label: string; color: 'green' | 'red' | 'amber' | 'blue' | 'gray' | 'purple' }> = {
  GRANTED: { label: tx('إضافة رصيد الباقة'), color: 'green' }, RESERVED: { label: tx('حجز لحصة'), color: 'blue' }, COMPLETED: { label: tx('حُسمت بعد الحضور'), color: 'gray' }, CONSUMED: { label: tx('حُسمت'), color: 'red' },
  REFUNDED: { label: tx('أُعيدت'), color: 'green' }, CANCELLED: { label: tx('أُعيدت بعد الإلغاء'), color: 'green' }, RESCHEDULED: { label: tx('تغيّر الموعد'), color: 'blue' }, REPLACED: { label: tx('تغيّر المعلم'), color: 'blue' },
  REVIEW: { label: tx('تنتظر قراراً'), color: 'amber' }, ADJUSTED: { label: tx('تعديل الإدارة'), color: 'purple' }, CARRIED: { label: tx('نُقلت إلى المدة التالية'), color: 'blue' }, EXPIRED: { label: tx('انتهت مدتها'), color: 'gray' },
};
const RULES: [keyof CreditRules, string][] = [
  ['absent', tx('غاب الطالب بلا عذر')], ['excused', tx('غاب الطالب بعذر')], ['platformCancel', tx('ألغت المنصة أو المعلم الحصة')],
  ['familyCancelEarly', tx('ألغى الأهل قبل المهلة')], ['familyCancelLate', tx('ألغى الأهل بعد المهلة')], ['cancelHours', tx('مهلة إلغاء الأهل')], ['unused', tx('حصص لم تُستعمل في مدتها')],
];
const label = (k: string) => RULES.find(([x]) => x === k)?.[1] ?? k;
const Signed = ({ n }: { n: number }) => <span dir="ltr" className={`tabular font-semibold ${n > 0 ? 'text-emerald-700' : n < 0 ? 'text-red-700' : 'text-slate-500'}`}>{n > 0 ? `+${n}` : n}</span>;

/** حقول رصيد الحصص داخل نموذج الباقة */
export function PlanCreditFields({ v, onChange }: { v: PlanCredits; onChange: (v: PlanCredits) => void }) {
  const r = v.creditRules ?? {}, rule = (k: keyof CreditRules, x: string) => onChange({ ...v, creditRules: { ...r, [k]: x === '' ? undefined : k === 'cancelHours' ? Number(x) : x } });
  return (
    <fieldset className="space-y-4 rounded-lg border border-slate-200 p-4">
      <legend className="px-1 text-sm font-semibold text-slate-800">{tx('رصيد الحصص')}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('عدد الحصص')} hint={tx('اتركه فارغاً إن كانت الباقة لا تعدّ الحصص')}><Input type="number" min={1} max={500} value={v.lessonCredits ?? ''} onChange={(e) => onChange({ ...v, lessonCredits: e.target.value ? Number(e.target.value) : null })} /></Field>
        <Field label={tx('يُضاف')}><Select value={v.creditPeriod} onChange={(e) => onChange({ ...v, creditPeriod: e.target.value })} options={[{ value: 'TOTAL', label: tx('مرة واحدة لكل المدة') }, { value: 'MONTH', label: tx('كل شهر من الاشتراك') }]} /></Field>
      </div>
      {v.lessonCredits && (
        <>
          <div><div className="mb-1 text-sm font-medium text-slate-700">{tx('الحصص التي تُحسم من الرصيد')}</div><div className="flex flex-wrap gap-x-5 gap-y-2">{[['INDIVIDUAL', tx('فردية')], ['GROUP', tx('مجموعة مختارة')], ['CLASS', tx('المستوى كله')]].map(([k, l]) => <Checkbox key={k} label={l} checked={v.creditKinds.includes(k)} onChange={(on) => onChange({ ...v, creditKinds: on ? [...v.creditKinds, k] : v.creditKinds.filter((x) => x !== k) })} />)}</div></div>
          <div className="space-y-3">
            <p className="text-xs text-slate-600">{tx('ما تتركه بلا قرار لا تحسمه المنصة من نفسها، بل يظهر في «قرارات الرصيد» لتقرر كل حالة.')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {RULES.map(([k, l]) => <Field key={k} label={l}>{k === 'cancelHours' ? <Input type="number" min={0} max={168} placeholder={tx('بالساعات قبل الحصة')} value={r.cancelHours ?? ''} onChange={(e) => rule(k, e.target.value)} /> : <Select value={(r[k] as string) ?? ''} onChange={(e) => rule(k, e.target.value)} placeholder={tx('لم يُقرر بعد')} options={k === 'unused' ? [{ value: 'EXPIRE', label: tx('تنتهي') }, { value: 'CARRY', label: tx('تُنقل إلى المدة التالية') }] : [{ value: 'CONSUME', label: tx('تُحسم الحصة') }, { value: 'REFUND', label: tx('تعود إلى الرصيد') }]} />}</Field>)}
            </div>
          </div>
        </>
      )}
    </fieldset>
  );
}

function Entries({ rows }: { rows: Entry[] }) {
  return (
    <Table>
      <thead><tr>{rows[0]?.student && <Th>{tx('الطالب')}</Th>}<Th>{tx('الحركة')}</Th><Th>{tx('العدد')}</Th><Th>{tx('الرصيد بعدها')}</Th><Th>{tx('الحصة')}</Th><Th>{tx('التاريخ')}</Th></tr></thead>
      <tbody>{rows.map((e) => (
        <tr key={e.id}>
          {e.student && <Td className="font-medium">{e.student.fullName}</Td>}
          <Td><Badge color={CREDIT_TYPES[e.type]?.color}>{CREDIT_TYPES[e.type]?.label ?? e.type}</Badge>{e.reason && <div className="mt-1 max-w-xs whitespace-normal text-xs text-slate-500">{tr(e.reason)}</div>}</Td>
          <Td><Signed n={e.quantity} /></Td><Td className="tabular">{e.balanceAfter}</Td>
          <Td>{e.lesson ? <>{e.lesson.subject}<div className="text-xs text-slate-500">{fmtDateTime(e.lesson.startsAt)}</div></> : '—'}</Td>
          <Td>{fmtDateTime(e.createdAt)}{e.actor && <div className="text-xs text-slate-500">{e.actor}</div>}</Td>
        </tr>
      ))}</tbody>
    </Table>
  );
}

interface Balance { available: number; counted: boolean; buckets: { id: string; plan: string; startsOn: string; endsOn: string; granted: number; balance: number; reserved: number; current: boolean; closed: boolean }[]; entries: Entry[] }
/** رصيد حصص طالب: لولي الأمر عرضاً، وللإدارة مع التعديل */
export function StudentCredits({ studentId, name }: { studentId: string; name?: string }) {
  const { me, can } = useSession(), q = useApi<Balance>(`/credits/students/${studentId}`), [edit, setEdit] = useState<string | null>(null);
  const manage = me.role === 'ADMIN' && can('subscriptions.manage');
  if (me.role === 'PARENT' && !q.data?.buckets.length) return null;
  return (
    <Card padded={false} title={name ? tx('رصيد حصص {0}', name) : tx('رصيد الحصص')}>
      <DataState {...q}>
        {(d) => !d.buckets.length ? <Empty text={tx('لا اشتراك يعدّ الحصص لهذا الطالب')} /> : (
          <>
            <ul className="divide-y divide-slate-100">
              {d.buckets.map((b) => (
                <li key={b.id} className={`flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 text-sm ${b.current ? '' : 'text-slate-500'}`}>
                  <div className="min-w-44 flex-1"><b className="font-semibold">{b.plan}</b> {b.current && <Badge color="green">{tx('الحالية')}</Badge>}<div className="tabular text-xs text-slate-500">{fmtDate(b.startsOn)} – {fmtDate(b.endsOn)}</div></div>
                  <span>{tx('متاح: {0} من {1}', b.balance, b.granted)}</span>{b.reserved > 0 && <span>{tx('محجوز: {0}', b.reserved)}</span>}
                  {manage && !b.closed && <Button size="sm" variant="secondary" onClick={() => setEdit(b.id)}>{tx('تعديل الرصيد')}</Button>}
                </li>
              ))}
            </ul>
            {!!d.entries.length && <details className="border-t border-slate-100"><summary className="cursor-pointer px-4 py-3 text-sm font-medium text-brand-700">{tx('سجل الحركات ({0})', d.entries.length)}</summary><Entries rows={d.entries} /></details>}
          </>
        )}
      </DataState>
      {edit && <Adjust id={edit} onClose={() => setEdit(null)} onSaved={q.reload} />}
    </Card>
  );
}
function Adjust({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  // الرقم نفسه مع كل محاولة: ضغطتان لا تضيفان مرتين
  const [requestId] = useState(() => crypto.randomUUID()), [n, setN] = useState('1'), [reason, setReason] = useState(''), a = useAction();
  return (
    <Modal open size="sm" onClose={onClose} title={tx('تعديل رصيد الحصص')} footer={<><Button disabled={!Number(n) || reason.trim().length < 3} onClick={() => a.run(() => api.post(`/credits/buckets/${id}/adjust`, { requestId, quantity: Number(n), reason }), tx('عُدّل رصيد الحصص'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4"><Field label={tx('عدد الحصص')} hint={tx('رقم سالب للإنقاص، مثل ‎-1')}><Input dir="ltr" type="number" min={-500} max={500} value={n} onChange={(e) => setN(e.target.value)} /></Field><Field label={tx('السبب')} required><Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></div>
    </Modal>
  );
}

interface Decisions {
  uses: { id: string; student: { id: string; fullName: string }; note: string; held: boolean; plan: string; balance: number; lesson: { id: string; startsAt: string; subject: string; section: string } }[];
  unused: { id: string; student: { id: string; fullName: string }; plan: string; balance: number; endsOn: string; waiting: boolean }[]; plans: { id: string; name: string; missing: string[] }[];
}
/** تبويب الرصيد في المالية: ما ينتظر قراراً ثم دفتر الحركات */
export function CreditsAdmin() {
  const manage = useSession().can('subscriptions.manage'), a = useAction(), d = useApi<Decisions>('/credits/decisions');
  const [page, setPage] = useState(1), [type, setType] = useState(''), [search, setSearch] = useState('');
  const l = useApi<{ items: Entry[]; total: number; page: number; pageSize: number }>(`/credits/ledger${qs({ page, type, search: useDebounced(search) })}`);
  const done = () => { d.reload(); l.reload(); };
  const decide = async (u: Decisions['uses'][number], action: Outcome) => {
    const r = await a.confirm({ title: action === 'CONSUME' ? tx('حسم الحصة') : tx('إعادة الحصة إلى الرصيد'), message: `${u.student.fullName} · ${u.lesson.subject} · ${fmtDateTime(u.lesson.startsAt)}`, reason: { label: tx('السبب'), minLength: 3 } });
    if (r) a.run(() => api.post(`/credits/uses/${u.id}/decide`, { action, reason: r.reason }), tx('نُفّذ القرار'), done);
  };
  const unused = (id: string, action: string) => a.run(() => api.post(`/credits/buckets/${id}/unused`, { action }), tx('نُفّذ القرار'), done);
  return (
    <div className="space-y-5">
      <Card padded={false} title={tx('قرارات الرصيد')}>
        <DataState {...d}>
          {(x) => !x.uses.length && !x.unused.length && !x.plans.length ? <Empty text={tx('لا شيء ينتظر قراراً')} /> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {x.plans.map((p) => <li key={p.id} className="bg-amber-50 px-4 py-3 text-amber-950">{tx('باقة «{0}» تنقصها قواعد:', p.name)} {p.missing.map(label).join('، ')}. {tx('حددها من تبويب «الباقات».')}</li>)}
              {x.uses.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-60 flex-1"><b>{u.student.fullName}</b> · {tr(u.note)}<div className="text-xs text-slate-500"><Link className="text-brand-700 hover:underline" href={`/admin/timetable/${u.lesson.id}`}>{u.lesson.subject}، {fmtDateTime(u.lesson.startsAt)}</Link> · {u.plan} · {tx('المتاح الآن: {0}', u.balance)}</div></div>
                  {manage && <><Button size="sm" variant="secondary" disabled={!u.held && u.balance < 1} onClick={() => decide(u, 'CONSUME')}>{tx('حسم الحصة')}</Button><Button size="sm" variant="secondary" onClick={() => decide(u, 'REFUND')}>{u.held ? tx('إعادتها') : tx('بلا حسم')}</Button></>}
                </li>
              ))}
              {x.unused.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-60 flex-1"><b>{b.student.fullName}</b> · {tx('بقي {0} من حصص مدة انتهت في {1}', b.balance, fmtDate(b.endsOn))}<div className="text-xs text-slate-500">{b.plan}{b.waiting && ` · ${tx('تُنقل عند التجديد')}`}</div></div>
                  {manage && <><Button size="sm" variant="secondary" onClick={() => unused(b.id, 'CARRY')}>{tx('نقلها إلى المدة التالية')}</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={async () => { if (await a.confirm({ title: tx('إنهاء الحصص الباقية'), message: tx('تُشطب {0} من حصص {1} نهائياً.', b.balance, b.student.fullName), danger: true })) unused(b.id, 'EXPIRE'); }}>{tx('إنهاؤها')}</Button></>}
                </li>
              ))}
            </ul>
          )}
        </DataState>
      </Card>
      <Card padded={false} title={tx('دفتر حركات الرصيد')}>
        <div className="flex flex-wrap gap-3 p-4"><SearchInput className="w-64" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('اسم الطالب')} /><Select aria-label={tx('الحركة')} className="!w-52" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} placeholder={tx('كل الحركات')} options={Object.entries(CREDIT_TYPES).filter(([k]) => k !== 'REVIEW').map(([value, t]) => ({ value, label: t.label }))} /></div>
        <DataState {...l} empty={(x) => !x.items.length}>{(x) => <><Entries rows={x.items} /><Pagination {...x} onChange={setPage} /></>}</DataState>
      </Card>
    </div>
  );
}
