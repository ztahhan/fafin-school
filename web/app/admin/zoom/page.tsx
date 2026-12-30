'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from '@/components/learning/action';
import { MeetingAccounts } from '@/components/meetings';
import { Badge, Button, Card, DataState, Input, PageHeader } from '@/components/ui';

interface Host { id: string; email: string; isActive: boolean; usable: boolean; busyNow: boolean; upcoming: number; conflicts: number; licenseType: number | null; checkedAt: string | null; checkError: string | null; _count: { meetings: number } }
interface Status { enabled: boolean; webhook: boolean; upcoming: number; failed: number; peak: number; hosts: Host[] }
const state = (h: Host): { label: string; color: 'green' | 'gray' | 'red' | 'amber' | 'purple' } =>
  !h.isActive ? { label: tx('متوقف'), color: 'gray' } : h.licenseType === null ? { label: tx('لم تُفحص الرخصة'), color: 'amber' } : !h.usable ? { label: tx('بلا رخصة'), color: 'red' } : h.busyNow ? { label: tx('في حصة الآن'), color: 'purple' } : { label: tx('مرخّص ومتاح'), color: 'green' };
export default function ZoomPage() {
  const a = useAction();
  const q = useApi<Status>('/zoom');
  const [email, setEmail] = useState('');
  return (
    <div className="max-w-5xl">
      <PageHeader title={tx('الحصص المباشرة')} subtitle={tx('Google Meet وZoom: لكل معلم مزوّده، وتتغيّر بلا تعديل في المنصة')} />
      <div className="mb-6"><MeetingAccounts /></div>
      <h2 className="mb-3 text-lg font-bold text-slate-700">{tx('Zoom المركزي للمنصة')}</h2>
      <DataState {...q}>
        {(d) => (
          <div className="space-y-5">
            <Card title={<>{tx('الربط')} <Badge color={d.enabled ? 'green' : 'amber'}>{d.enabled ? tx('مفعّل') : tx('غير مفعّل')}</Badge></>}>
              {d.enabled ? <p className="text-sm text-slate-700">{tx('يُنشأ الاجتماع مع الحصة أو قبل موعدها، ويحذف أو يتغيّر معها. لا يُسجَّل أي اجتماع. الاجتماعات القادمة: {0}', d.upcoming)}</p> : (
                <div className="space-y-2 text-sm text-slate-700"><p>{tx('لتفعيله أنشئ في حساب Zoom المدفوع تطبيق Server-to-Server OAuth، ثم أضف هذه المتغيرات في إعدادات الخادم:')}</p><ul dir="ltr" className="font-mono text-xs leading-6">{['ZOOM_ACCOUNT_ID', 'ZOOM_CLIENT_ID', 'ZOOM_CLIENT_SECRET', 'ZOOM_WEBHOOK_SECRET'].map((x) => <li key={x}>{x}</li>)}</ul><p>{tx('لا تكتب هذه القيم في المنصة ولا ترسلها إلى أحد.')}</p></div>
              )}
            </Card>
            {d.enabled && !d.webhook && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{tx('لم يُضف ZOOM_WEBHOOK_SECRET، فلن تعرف المنصة متى بدأ الاجتماع أو انتهى. الدخول يعمل دونه.')}</p>}
            {d.enabled && d.failed > 0 && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{tx('حصص قادمة لم يُنشأ اجتماعها: {0}.', d.failed)} <Link className="font-medium underline" href="/admin/timetable?view=conflicts">{tx('عرضها')}</Link></p>}
            {d.peak > d.hosts.filter((h) => h.usable).length && <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{tx('في الأسبوع القادم {0} من الحصص المباشرة في وقت واحد، والمضيفون المتاحون {1}. أضف مضيفاً مرخّصاً أو غيّر موعد بعضها.', d.peak, d.hosts.filter((h) => h.usable).length)}</p>}
            <Card title={tx('الحسابات المضيفة')}>
              <p className="mb-3 text-sm text-slate-600">{tx('كل حساب مرخّص في Zoom يستضيف حصة واحدة في الوقت نفسه. أضف عدداً يكفي حصصك المتزامنة.')}</p>
              <form className="mb-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); a.run(() => api.post('/zoom/hosts', { email }), tx('أُضيف الحساب'), () => { setEmail(''); q.reload(); }); }}><Input type="email" dir="ltr" required aria-label={tx('بريد الحساب المضيف')} placeholder="host@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /><Button type="submit">{tx('إضافة')}</Button></form>
              <ul className="divide-y divide-slate-100">
                {d.hosts.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                    <div className="min-w-48 flex-1">
                      <div dir="ltr" className="break-all text-start font-medium">{h.email}</div>
                      <div className="text-xs text-slate-500">{tx('اجتماعات قادمة: {0}', h.upcoming)}{h.checkedAt && ` · ${tx('فُحص {0}', fmtDateTime(h.checkedAt))}`}</div>
                      {h.checkError && <div className="text-xs text-red-700">{tr(h.checkError)}</div>}
                      {h.conflicts > 0 && <div className="text-xs text-red-700">{tx('اجتماعات متداخلة: {0}', h.conflicts)}</div>}
                    </div>
                    <Badge color={state(h).color}>{state(h).label}</Badge>
                    {d.enabled && <Button size="sm" variant="secondary" onClick={() => a.run(() => api.post(`/zoom/hosts/${h.id}/check`), tx('حُدّثت حالة الحساب'), q.reload)}><RefreshCw className="h-3.5 w-3.5" /> {tx('فحص الرخصة')}</Button>}
                    <Button size="sm" variant="secondary" onClick={() => a.run(() => api.patch(`/zoom/hosts/${h.id}`, { isActive: !h.isActive }), tx('تم الحفظ'), q.reload)}>{h.isActive ? tx('إيقاف') : tx('تفعيل')}</Button>
                    {!h._count.meetings && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={async () => (await a.confirm({ title: tx('حذف الحساب المضيف'), message: h.email, danger: true, confirmText: tx('حذف') })) && a.run(() => api.del(`/zoom/hosts/${h.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-4 w-4" /></Button>}
                  </li>
                ))}
              </ul>
              {!d.hosts.length && <p className="text-sm text-slate-600">{tx('لا حسابات بعد')}</p>}
            </Card>
          </div>
        )}
      </DataState>
    </div>
  );
}
