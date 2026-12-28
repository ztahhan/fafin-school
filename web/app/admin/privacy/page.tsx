'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { api, qs } from '@/lib/api';
import { fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from '@/components/learning/action';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Tabs, Textarea } from '@/components/ui';

interface Row { id: string; status: 'PENDING' | 'DONE' | 'REJECTED' | 'WITHDRAWN'; reason: string | null; note: string | null; createdAt: string; user: { username: string; fullName: string; role: string }; openInvoices: number; children: { fullName: string; erased: boolean }[] }
const ST: Record<string, [string, 'amber' | 'green' | 'red' | 'gray']> = { PENDING: [tx('قيد المراجعة'), 'amber'], DONE: [tx('نُفذ'), 'green'], REJECTED: [tx('مرفوض'), 'red'], WITHDRAWN: [tx('سُحب'), 'gray'] };

export default function PrivacyPage() {
  const a = useAction();
  const [tab, setTab] = useState('PENDING');
  const q = useApi<Row[]>(`/privacy/deletions${qs({ status: tab === 'ALL' ? '' : tab })}`);
  const [act, setAct] = useState<{ r: Row; status: 'DONE' | 'REJECTED' } | null>(null), [f, setF] = useState({ note: '', confirm: '' });
  const open = (r: Row, status: 'DONE' | 'REJECTED') => { setF({ note: '', confirm: '' }); setAct({ r, status }); };
  return (
    <div>
      <PageHeader title={tx('طلبات حذف الحسابات')} subtitle={tx('يحق لصاحب الحساب طلب محو بياناته. راجع الطلب وأجب عنه خلال 30 يوماً')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'PENDING', label: tx('قيد المراجعة') }, { value: 'ALL', label: tx('الكل') }]} />
      <Card padded={false}>
        <DataState {...q} empty={(d) => !d.length}>
          {(d) => <ul className="divide-y divide-slate-100">{d.map((r) => (
            <li key={r.id} className="flex flex-wrap items-start gap-3 px-4 py-4">
              <div className="min-w-60 flex-1 text-sm">
                <div className="font-medium text-slate-800">{r.user.fullName} <Badge>{ROLE_LABELS[r.user.role]}</Badge> <Badge color={ST[r.status][1]}>{ST[r.status][0]}</Badge></div>
                <div className="text-slate-500">{fmtDateTime(r.createdAt)}</div>{r.reason && <p className="mt-1">{r.reason}</p>}{r.note && <p className="mt-1 text-slate-600">{tx('الرد: {0}', r.note)}</p>}
                {r.status === 'PENDING' && !!r.children.length && <p className="mt-1 text-slate-600">{r.children.map((c) => (c.erased ? tx('{0} (تُمحى بياناته)', c.fullName) : tx('{0} (يبقى، له ولي أمر آخر)', c.fullName))).join('، ')}</p>}
                {r.status === 'PENDING' && r.openInvoices > 0 && <p className="mt-1 text-amber-800">{tx('عليه {0} فاتورة غير مدفوعة', r.openInvoices)}</p>}
              </div>
              {r.status === 'PENDING' && <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => open(r, 'REJECTED')}>{tx('رفض')}</Button><Button size="sm" variant="danger" onClick={() => open(r, 'DONE')}>{tx('محو البيانات')}</Button></div>}
            </li>))}</ul>}
        </DataState>
      </Card>
      {act && (
        <Modal open onClose={() => setAct(null)} title={act.status === 'DONE' ? tx('محو بيانات {0}', act.r.user.fullName) : tx('رفض الطلب')} footer={<><Button variant={act.status === 'DONE' ? 'danger' : 'primary'} disabled={act.status === 'DONE' ? f.confirm !== act.r.user.username : f.note.trim().length < 3} onClick={() => a.run(() => api.patch(`/privacy/deletions/${act.r.id}`, { status: act.status, note: f.note, ...(act.status === 'DONE' ? { confirm: f.confirm } : {}) }), act.status === 'DONE' ? tx('مُحيت البيانات') : tx('أُرسل الرد'), () => { setAct(null); q.reload(); })}>{act.status === 'DONE' ? tx('محو نهائي') : tx('إرسال الرفض')}</Button><Button variant="secondary" onClick={() => setAct(null)}>{tx('إلغاء')}</Button></>}>
          <div className="space-y-4">
            {act.status === 'DONE' && <><p className="text-sm text-slate-700">{tx('يُمحى الاسم والهاتف والبريد وبقية البيانات الشخصية، ويُغلق الحساب. لا يمكن التراجع. تبقى الفواتير والسجلات بلا هوية.')}</p><Field label={tx('اكتب اسم المستخدم للتأكيد: {0}', act.r.user.username)} required><Input dir="ltr" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field></>}
            <Field label={act.status === 'DONE' ? tx('ملاحظة داخلية') : tx('سبب الرفض (يظهر لصاحب الطلب)')} required={act.status === 'REJECTED'}><Textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
