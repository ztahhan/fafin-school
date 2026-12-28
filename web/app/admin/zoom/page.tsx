'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useAction } from '@/components/learning/action';
import { Badge, Button, Card, DataState, Input, PageHeader } from '@/components/ui';

interface Status { enabled: boolean; upcoming: number; hosts: { id: string; email: string; isActive: boolean; _count: { meetings: number } }[] }
export default function ZoomPage() {
  const a = useAction();
  const q = useApi<Status>('/zoom');
  const [email, setEmail] = useState('');
  return (
    <div className="max-w-3xl">
      <PageHeader title={tx('الحصص المباشرة عبر Zoom')} />
      <DataState {...q}>
        {(d) => (
          <div className="space-y-5">
            <Card title={<>{tx('الربط')} <Badge color={d.enabled ? 'green' : 'amber'}>{d.enabled ? tx('مفعّل') : tx('غير مفعّل')}</Badge></>}>
              {d.enabled ? <p className="text-sm text-slate-700">{tx('يُنشأ الاجتماع عند أول دخول إلى الحصة، ويظهر زر الدخول قبل بدايتها بربع ساعة. لا يُسجَّل أي اجتماع. الاجتماعات القادمة: {0}', d.upcoming)}</p> : (
                <div className="space-y-2 text-sm text-slate-700"><p>{tx('لتفعيله أنشئ في حساب Zoom المدفوع تطبيق Server-to-Server OAuth، ثم أضف هذه المتغيرات في إعدادات الخادم:')}</p><ul dir="ltr" className="font-mono text-xs leading-6">{['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_WEBHOOK_SECRET'].map((x) => <li key={x}>{x}</li>)}</ul><p>{tx('لا تكتب هذه القيم في المنصة ولا ترسلها إلى أحد.')}</p></div>
              )}
            </Card>
            <Card title={tx('الحسابات المضيفة')}>
              <p className="mb-3 text-sm text-slate-600">{tx('كل حساب مرخّص في Zoom يستضيف حصة واحدة في الوقت نفسه. أضف عدداً يكفي حصصك المتزامنة.')}</p>
              <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); a.run(() => api.post('/zoom/hosts', { email }), tx('أُضيف الحساب'), () => { setEmail(''); q.reload(); }); }}><Input type="email" dir="ltr" required aria-label={tx('بريد الحساب المضيف')} placeholder="host@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit">{tx('إضافة')}</Button></form>
              <ul className="divide-y divide-slate-100">{d.hosts.map((h) => <li key={h.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm"><span dir="ltr" className="flex-1 text-start">{h.email}</span><Badge color={h.isActive ? 'green' : 'gray'}>{h.isActive ? tx('فعّال') : tx('متوقف')}</Badge><Button size="sm" variant="secondary" onClick={() => a.run(() => api.patch(`/zoom/hosts/${h.id}`, { isActive: !h.isActive }), tx('تم الحفظ'), q.reload)}>{h.isActive ? tx('إيقاف') : tx('تفعيل')}</Button>{!h._count.meetings && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={async () => (await a.confirm({ title: tx('حذف الحساب المضيف'), message: h.email, danger: true, confirmText: tx('حذف') })) && a.run(() => api.del(`/zoom/hosts/${h.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-4 w-4" /></Button>}</li>)}</ul>
              {!d.hosts.length && <p className="text-sm text-slate-600">{tx('لا حسابات بعد')}</p>}
            </Card>
          </div>
        )}
      </DataState>
    </div>
  );
}
