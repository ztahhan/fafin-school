'use client';
import { tr, tx } from '@/lib/i18n';
import { AlertTriangle, CheckCircle2, Clock3, Copy, Video } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { Button, Card, cn, Input } from './ui';

export const PLATFORM_NAMES: Record<string, string> = { GOOGLE: 'Google Meet', ZOOM: 'Zoom', CENTRAL: 'Zoom', LINK: tx('رابط ثابت') };
interface Options { default: string | null; providers: { id: string; name: string; ready: boolean; maxMinutes: number | null }[] }

/** أيقونة بسيطة بلون يميز المنصة، بلا شعارات مقلدة */
export function PlatformIcon({ id, className }: { id: string; className?: string }) {
  return <span aria-hidden className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white', id === 'GOOGLE' ? 'bg-emerald-600' : id === 'LINK' ? 'bg-slate-500' : 'bg-blue-600', className)}><Video className="h-5 w-5" /></span>;
}

/** منصة الحصة. value فارغة: المعتاد للمعلم. المنصة غير المربوطة تُختار أيضاً، ويُنشأ رابطها بعد الربط */
export function PlatformSelect({ teacherId, minutes, value, onChange }: { teacherId?: string; minutes: number; value: string | null; onChange: (v: string) => void }) {
  const q = useApi<Options>(`/meetings/options${qs({ teacherId })}`), d = q.data;
  if (!d) return q.error ? <p className="text-sm text-red-700">{q.error}</p> : <div className="h-20 animate-pulse rounded-xl bg-slate-100" />;
  if (!d.providers.length) return null;
  const now = value ?? d.default, picked = d.providers.find((p) => p.id === now);
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium text-slate-700">{tx('منصة الاجتماع')}</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {d.providers.map((p) => (
          <label key={p.id} className={cn('flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 focus-within:ring-2 focus-within:ring-brand-500', now === p.id ? 'border-brand-700 bg-brand-50' : 'border-slate-200 bg-white hover:border-brand-300')}>
            <input type="radio" name="platform" className="sr-only" checked={now === p.id} onChange={() => onChange(p.id)} />
            <PlatformIcon id={p.id} />
            <span className="min-w-0 flex-1 text-sm">
              <bdi className="font-bold text-slate-800">{p.name}</bdi>
              <span className={cn('block text-xs', p.ready ? 'text-slate-600' : 'text-amber-800')}>{!p.ready ? tx('غير مربوطة بعد') : p.maxMinutes ? tx('جاهزة، حتى {0} دقيقة للحصة', p.maxMinutes) : tx('جاهزة')}</span>
            </span>
            {now === p.id && <CheckCircle2 aria-hidden className="h-5 w-5 text-brand-700" />}
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {d.default === 'LINK' && !value ? tx('لهذا المعلم رابط ثابت يُستعمل ما لم تختر منصة.') : picked && !picked.ready ? tx('تُحفظ الحصة الآن، ويُنشأ رابطها تلقائياً بعد ربط حساب {0}.', picked.name) : picked?.maxMinutes && minutes > picked.maxMinutes ? tx('مدة الحصة أطول من حد الحساب ({0} دقيقة)، فقد ينقطع الاجتماع قبل نهايتها.', picked.maxMinutes) : tx('يُنشأ الرابط تلقائياً، ويتغيّر أو يُلغى مع الحصة.')}
      </p>
    </fieldset>
  );
}

/** رابط الحصة لأهلها ومعلمها والإدارة. لا يظهر رابط إلا بعد إنشاء الاجتماع فعلاً */
export function MeetingLink({ lessonId, version }: { lessonId: string; version: string }) {
  const q = useApi<{ provider: string; ready: boolean; url: string | null; password: string | null }>(`/zoom/lessons/${lessonId}/link?v=${encodeURIComponent(version)}`), fb = useFeedback(), d = q.data;
  if (!d) return null;
  const copy = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => fb.success(done), fb.error);
  return (
    <Card title={tx('رابط الحصة المباشرة')} className="lg:col-span-2">
      <div className="flex flex-wrap items-center gap-3">
        <PlatformIcon id={d.provider} />
        <div className="min-w-0 flex-1 text-sm">
          <bdi className="font-bold">{PLATFORM_NAMES[d.provider]}</bdi>
          {!d.ready && <p className="flex items-center gap-1.5 text-slate-600"><Clock3 className="h-4 w-4" /> {tx('الرابط لم يُنشأ بعد. يظهر هنا وحده حين يجهز، وقبل موعد الحصة.')}</p>}
        </div>
        {d.password && <button type="button" className="tabular rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:border-brand-400" title={tx('نسخ {0}', tx('رمز الدخول'))} onClick={() => copy(d.password!, tx('نُسخ رمز الدخول'))}>{tx('رمز الدخول')}: <bdi className="font-bold">{d.password}</bdi></button>}
      </div>
      {d.url && (
        <>
          <div className="mt-3 flex max-w-xl gap-2" dir="ltr"><Input readOnly aria-label={tx('رابط الحصة المباشرة')} value={d.url} onFocus={(e) => e.target.select()} /><Button variant="secondary" onClick={() => copy(d.url!, tx('نُسخ الرابط'))}><Copy className="h-4 w-4" /> {tx('نسخ')}</Button></div>
          <p className="mt-2 text-xs text-slate-500">{tx('الرابط خاص بأهل هذه الحصة. لا تنشره في مجموعات عامة.')}</p>
        </>
      )}
    </Card>
  );
}

export interface Sync { provider: string; state: string; operation: string; attempts: number; nextAttemptAt: string | null; lastError: string | null; lastSyncAt: string | null }
export const SYNC: Record<string, { label: string; color: 'green' | 'red' | 'amber' | 'blue' | 'gray' }> = {
  SYNCED: { label: tx('متزامن'), color: 'green' }, PENDING: { label: tx('بالانتظار'), color: 'amber' }, PROCESSING: { label: tx('قيد التنفيذ'), color: 'blue' }, FAILED: { label: tx('فشل'), color: 'red' }, CANCELLED: { label: tx('أُلغي'), color: 'gray' },
};
export const OPERATION: Record<string, string> = { CREATE: tx('إنشاء الاجتماع'), UPDATE: tx('تحديث الموعد'), CANCEL: tx('إلغاء الاجتماع'), CONNECT: tx('ربط حساب'), DISCONNECT: tx('فصل حساب'), CHECK: tx('فحص حساب') };
/** سبب التعثر ومتى تُعاد المحاولة */
export function SyncNote({ s }: { s: Sync | null }) {
  if (!s || s.state === 'SYNCED' || s.state === 'CANCELLED' || !s.lastError) return null;
  const failed = s.state === 'FAILED';
  return (
    <p className={cn('flex items-start gap-2 rounded-lg p-3 text-sm', failed ? 'bg-red-50 text-red-900' : 'bg-[#fff6da] text-ink')}>
      {failed ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Clock3 className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{tr(s.lastError)}{failed && s.nextAttemptAt && <span className="block text-xs">{tx('المحاولة التالية: {0}. عدد المحاولات {1}', new Date(s.nextAttemptAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), s.attempts)}</span>}</span>
    </p>
  );
}
