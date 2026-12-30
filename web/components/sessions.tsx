'use client';
import { Monitor, Smartphone } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { Badge, Button, Card, DataState } from './ui';

export interface Session { id: string; client: string; userAgent: string | null; createdAt: string; lastSeenAt: string; current?: boolean }

/** وصف مختصر للجهاز من هوية المتصفح */
export function deviceName(s: Session) {
  const ua = s.userAgent ?? '', os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : '';
  const app = s.client !== 'web' ? tx('تطبيق حرف') : /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : tx('متصفح');
  return os ? `${app} · ${os}` : app;
}
export function SessionList({ items, onEnd }: { items: Session[]; onEnd?: (s: Session) => void }) {
  return (
    <ul className="divide-y divide-slate-100">
      {items.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
          {s.client === 'web' ? <Monitor className="h-5 w-5 text-slate-400" /> : <Smartphone className="h-5 w-5 text-slate-400" />}
          <div className="min-w-0 flex-1">
            <div className="font-medium text-slate-700"><bdi>{deviceName(s)}</bdi> {s.current && <Badge color="green">{tx('هذا الجهاز')}</Badge>}</div>
            <div className="text-xs text-slate-500">{tx('آخر نشاط: {0}', fmtDateTime(s.lastSeenAt))}</div>
          </div>
          {onEnd && !s.current && <Button size="sm" variant="secondary" onClick={() => onEnd(s)}>{tx('إنهاء')}</Button>}
        </li>
      ))}
    </ul>
  );
}
export function MySessions() {
  const q = useApi<Session[]>('/auth/sessions'), a = useAction();
  return (
    <Card title={tx('الأجهزة التي دخلت منها')}>
      <p className="mb-2 text-sm text-slate-600">{tx('إن رأيت جهازاً لا تعرفه فأنهِ جلسته ثم غيّر كلمة مرورك.')}</p>
      <DataState {...q} empty={(d) => !d.length}>{(d) => <SessionList items={d} onEnd={async (s) => { if (await a.confirm({ title: tx('إنهاء الجلسة'), message: tx('يخرج الحساب من «{0}»، ويلزم الدخول من جديد عليه.', deviceName(s)), danger: true, confirmText: tx('إنهاء') })) a.run(() => api.del(`/auth/sessions/${s.id}`), tx('أُنهيت الجلسة'), q.reload); }} />}</DataState>
    </Card>
  );
}
