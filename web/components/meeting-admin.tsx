'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { OPERATION, PLATFORM_NAMES, PlatformIcon, SYNC, Sync } from './meeting-platform';
import { Badge, Button, Card, Checkbox, cn, DataState, Empty, Select, Table, Td, Th } from './ui';

interface Row extends Sync { lessonId: string; subject: string; section: string; teacher: string; startsAt: string; lessonStatus: string; account: string | null; error: string | null }
interface List { total: number; counts: Record<string, number>; rows: Row[] }

/** كل اجتماعات الحصص القادمة وحال كل منها */
export function MeetingList({ first }: { first?: string }) {
  const [f, setF] = useState({ provider: '', state: first && SYNC[first] ? first : '' }), a = useAction(), [busy, setBusy] = useState('');
  const q = useApi<List>(`/meetings/sync${qs(f)}`);
  const retry = async (id: string) => {
    setBusy(id);
    try { a.success(tr((await api.post<{ message: string }>(`/meetings/sync/${id}/retry`)).message)); } catch (e) { a.error(e); } finally { setBusy(''); q.reload(); }
  };
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label={tx('حالة المزامنة')}>
            {['', ...Object.keys(SYNC)].map((s) => <button key={s} type="button" aria-pressed={f.state === s} onClick={() => setF({ ...f, state: s })} className={cn('rounded-full border px-4 py-1.5 text-sm font-medium', f.state === s ? 'border-brand-700 bg-brand-700 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-brand-400')}>{s ? SYNC[s].label : tx('الكل')} <span className="tabular opacity-80">{s ? d.counts[s] : Object.values(d.counts).reduce((x, y) => x + y, 0)}</span></button>)}
            <Select className="w-44" aria-label={tx('المنصة')} value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} options={[{ value: '', label: tx('كل المنصات') }, { value: 'ZOOM', label: 'Zoom' }, { value: 'GOOGLE', label: 'Google Meet' }]} />
            <Button variant="secondary" size="sm" onClick={q.reload}><RefreshCw className="h-4 w-4" /> {tx('تحديث')}</Button>
          </div>
          <Card padded={false}>
            {!d.rows.length ? <Empty text={tx('لا اجتماعات بهذا الاختيار')} /> : (
              <ul className="divide-y divide-slate-100">
                {d.rows.map((r) => (
                  <li key={r.lessonId} className="flex flex-wrap items-center gap-3 p-4 text-sm">
                    <PlatformIcon id={r.provider} />
                    <div className="min-w-56 flex-1">
                      <Link className="font-semibold text-slate-800 hover:text-brand-700 hover:underline" href={`/admin/timetable/${r.lessonId}`}>{r.subject} · {tr(r.section)}</Link>
                      <div className="text-xs text-slate-600">{[r.teacher, fmtDateTime(r.startsAt), PLATFORM_NAMES[r.provider]].join(' · ')}{r.lessonStatus === 'CANCELLED' && ` · ${tx('الحصة ملغاة')}`}</div>
                      {r.account && <div className="text-xs text-slate-500"><bdi className="break-all">{r.account}</bdi></div>}
                      {r.error && r.state !== 'SYNCED' && <div className={cn('mt-1 text-xs', r.state === 'FAILED' ? 'text-red-700' : 'text-amber-800')}>{tr(r.error)}{r.state === 'FAILED' && r.nextAttemptAt && ` · ${tx('المحاولة التالية: {0}. عدد المحاولات {1}', fmtDateTime(r.nextAttemptAt), r.attempts)}`}</div>}
                    </div>
                    <div className="text-end"><Badge color={SYNC[r.state].color}>{SYNC[r.state].label}</Badge>{r.state !== 'SYNCED' && r.state !== 'CANCELLED' && <div className="mt-1 text-xs text-slate-500">{OPERATION[r.operation]}</div>}{r.lastSyncAt && r.state === 'SYNCED' && <div className="mt-1 text-xs text-slate-500">{fmtDateTime(r.lastSyncAt)}</div>}</div>
                    {(r.state === 'FAILED' || r.state === 'PENDING') && <Button size="sm" variant="secondary" loading={busy === r.lessonId} disabled={!!busy} onClick={() => retry(r.lessonId)}><RefreshCw className="h-4 w-4" /> {tx('إعادة المحاولة')}</Button>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {d.total > d.rows.length && <p className="text-sm text-slate-600">{tx('يظهر أقرب {0} من {1}. استعمل التصفية لعرض غيرها.', d.rows.length, d.total)}</p>}
        </div>
      )}
    </DataState>
  );
}

interface Log { id: string; provider: string; action: string; ok: boolean; message: string | null; attempt: number | null; createdAt: string; account: string | null; lesson: { id: string; name: string; startsAt: string } | null }
export function MeetingLog() {
  const [failed, setFailed] = useState(false), q = useApi<Log[]>(`/meetings/log${qs({ failed: failed || undefined })}`);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4"><Checkbox label={tx('الأخطاء فقط')} checked={failed} onChange={setFailed} /><Button variant="secondary" size="sm" onClick={q.reload}><RefreshCw className="h-4 w-4" /> {tx('تحديث')}</Button></div>
      <DataState {...q}>
        {(rows) => (
          <Card padded={false}>
            {!rows.length ? <Empty text={tx('لا سجلات بعد')} /> : (
              <Table>
                <thead><tr><Th>{tx('الوقت')}</Th><Th>{tx('العملية')}</Th><Th>{tx('الحصة أو الحساب')}</Th><Th>{tx('النتيجة')}</Th></tr></thead>
                <tbody>{rows.map((r) => (
                  <tr key={r.id}>
                    <Td className="tabular whitespace-nowrap">{fmtDateTime(r.createdAt)}</Td>
                    <Td>{OPERATION[r.action] ?? r.action}<span className="block text-xs text-slate-500">{PLATFORM_NAMES[r.provider]}</span></Td>
                    <Td>{r.lesson ? <Link className="text-brand-700 hover:underline" href={`/admin/timetable/${r.lesson.id}`}>{r.lesson.name}</Link> : null}{r.account && <bdi className="block break-all text-xs text-slate-500">{r.account}</bdi>}</Td>
                    <Td><Badge color={r.ok ? 'green' : 'red'}>{r.ok ? tx('نجحت') : tx('فشلت')}</Badge>{(r.attempt ?? 1) > 1 && <span className="ms-2 text-xs text-slate-500">{tx('المحاولة {0}', r.attempt!)}</span>}{r.message && <span className="mt-1 block text-xs text-slate-600">{tr(r.message)}</span>}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            )}
          </Card>
        )}
      </DataState>
      <p className="text-xs text-slate-500">{tx('يُحفظ السجل 90 يوماً، ولا يحوي مفاتيح ولا روابط ولا أسماء طلاب.')}</p>
    </div>
  );
}

interface Settings { zoomEnabled: boolean; googleEnabled: boolean; defaultProvider: string; autoCreate: boolean; autoReschedule: boolean; autoCancel: boolean; autoNotify: boolean; waitingRoom: boolean; passcode: boolean; muteOnEntry: boolean }
export function MeetingSettings() {
  const q = useApi<Settings>('/meetings/settings');
  return <DataState {...q}>{(d) => <SettingsForm key={JSON.stringify(d)} d={d} reload={q.reload} />}</DataState>;
}
function SettingsForm({ d, reload }: { d: Settings; reload: () => void }) {
  const [f, setF] = useState(d), a = useAction();
  const box = (k: keyof Settings, label: string, hint: string) => <div key={k}><Checkbox label={<b className="font-semibold">{label}</b>} checked={f[k] as boolean} onChange={(on) => setF({ ...f, [k]: on })} /><p className="ms-6 text-xs text-slate-600">{hint}</p></div>;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={tx('المنصات')}>
          <div className="space-y-4">
            {box('zoomEnabled', tx('تفعيل Zoom'), tx('تختاره الحصص الجديدة.'))}
            {box('googleEnabled', tx('تفعيل Google Meet'), tx('تختاره الحصص الجديدة.'))}
            <label className="block text-sm font-medium text-slate-700">{tx('المنصة الافتراضية')}<Select className="mt-1" value={f.defaultProvider} onChange={(e) => setF({ ...f, defaultProvider: e.target.value })} options={[{ value: 'ZOOM', label: 'Zoom' }, { value: 'GOOGLE', label: 'Google Meet' }]} /></label>
            <p className="text-xs text-slate-600">{tx('لمن لم يختر منصة. إيقاف منصة لا يحذف اجتماعاتها القائمة.')}</p>
          </div>
        </Card>
        <Card title={tx('العمل التلقائي')}>
          <div className="space-y-4">
            {box('autoCreate', tx('إنشاء الاجتماع'), tx('عند اعتماد الحصة، أو قبل موعدها لحصص الجدول.'))}
            {box('autoReschedule', tx('تحديث الموعد'), tx('يبقى الرابط نفسه ما أمكن.'))}
            {box('autoCancel', tx('إلغاء الاجتماع'), tx('عند إلغاء الحصة.'))}
            {box('autoNotify', tx('إشعار الأهل والمعلم'), tx('عند جاهزية الرابط أو تغيّره.'))}
          </div>
        </Card>
        <Card title={tx('الحماية في Zoom')}>
          <div className="space-y-4">
            {box('waitingRoom', tx('غرفة انتظار'), tx('يُدخل المعلم كل طالب بنفسه.'))}
            {box('passcode', tx('رمز دخول'), tx('يظهر لأهل الحصة مع الرابط.'))}
            {box('muteOnEntry', tx('كتم الصوت عند الدخول'), tx('يفتح الطالب صوته حين يطلب المعلم.'))}
            <p className="rounded-lg bg-[#fff6da] p-3 text-xs text-ink">{tx('لا تشغّل المنصة تسجيل أي اجتماع. في Zoom لا يدخل أحد قبل المعلم، وفي Google Meet يقبل صاحب الحساب دخول الطلاب.')}</p>
          </div>
        </Card>
      </div>
      <Button disabled={JSON.stringify(f) === JSON.stringify(d)} onClick={() => a.run(() => api.put('/meetings/settings', f), tx('حُفظت إعدادات الاجتماعات'), reload)}>{tx('حفظ')}</Button>
    </div>
  );
}
