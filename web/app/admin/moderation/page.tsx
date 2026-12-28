'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { api, qs } from '@/lib/api';
import { fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from '@/components/learning/action';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Tabs } from '@/components/ui';

interface Row { id: string; reason: string; snapshot: string; status: 'OPEN' | 'RESOLVED' | 'DISMISSED'; resolution: string | null; createdAt: string; message: { hiddenAt: string | null; createdAt: string; sender: { fullName: string; role: string } | null } | null; reporter: { fullName: string; role: string } | null }
const who = (u: { fullName: string; role: string } | null | undefined) => (u ? `${u.fullName} (${ROLE_LABELS[u.role]})` : '—');

export default function ModerationPage() {
  const a = useAction();
  const [tab, setTab] = useState('OPEN');
  const q = useApi<Row[]>(`/moderation/reports${qs({ status: tab })}`);
  const [act, setAct] = useState<{ r: Row; hide: boolean } | null>(null), [resolution, setRes] = useState('');
  return (
    <div>
      <PageHeader title={tx('بلاغات الرسائل')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'OPEN', label: tx('بانتظار المراجعة') }, { value: 'CLOSED', label: tx('تمت مراجعتها') }]} />
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => <div className="space-y-4">{d.map((r) => (
          <Card key={r.id}>
            <blockquote className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-slate-800">{r.snapshot}</blockquote>
            <p className="mt-2 text-sm text-slate-600">{tx('كتبها {0}', who(r.message?.sender))}{r.message && ` · ${fmtDateTime(r.message.createdAt)}`}</p>
            <p className="mt-1 text-sm">{tx('أبلغ عنها {0}: {1}', who(r.reporter), r.reason)}</p>
            {r.status === 'OPEN' ? <div className="mt-3 flex gap-2"><Button size="sm" variant="danger" onClick={() => { setRes(''); setAct({ r, hide: true }); }}>{tx('إخفاء الرسالة')}</Button><Button size="sm" variant="secondary" onClick={() => { setRes(''); setAct({ r, hide: false }); }}>{tx('لا مخالفة')}</Button></div> : <p className="mt-2 text-sm"><Badge color={r.status === 'RESOLVED' ? 'red' : 'gray'}>{r.status === 'RESOLVED' ? tx('أُخفيت الرسالة') : tx('لا مخالفة')}</Badge> {r.resolution}</p>}
          </Card>))}</div>}
      </DataState>
      {act && <Modal open size="sm" onClose={() => setAct(null)} title={act.hide ? tx('إخفاء الرسالة') : tx('لا مخالفة')} footer={<Button variant={act.hide ? 'danger' : 'primary'} onClick={() => a.run(() => api.patch(`/moderation/reports/${act.r.id}`, { hide: act.hide, ...(resolution ? { resolution } : {}) }), tx('أُغلق البلاغ'), () => { setAct(null); q.reload(); })}>{tx('تأكيد')}</Button>}><p className="mb-3 text-sm text-slate-600">{act.hide ? tx('يرى المشاركون مكانها أن الإدارة أخفتها.') : tx('تبقى الرسالة ويصل المبلِّغ إشعار بالنتيجة.')}</p><Field label={tx('ملاحظة داخلية (اختياري)')}><Input value={resolution} onChange={(e) => setRes(e.target.value)} /></Field></Modal>}
    </div>
  );
}
