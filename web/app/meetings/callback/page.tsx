'use client';
import { tr, tx } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { homeFor, Me } from '@/lib/session';
import { LinkButton, Loading } from '@/components/ui';

/** العودة من صفحة موافقة Google أو Zoom */
export default function Callback() {
  const [r, setR] = useState<{ ok: boolean; text: string } | null>(null), [back, setBack] = useState('/'), once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const p = new URLSearchParams(window.location.search), code = p.get('code'), state = p.get('state');
    // الرمز لا يبقى في عنوان المتصفح ولا في سجله
    window.history.replaceState(null, '', '/meetings/callback');
    api.get<Me>('/auth/me').then((m) => setBack(m.role === 'ADMIN' ? '/admin/zoom' : `${homeFor(m.role)}/account`)).catch(() => {});
    if (!code || !state) return setR({ ok: false, text: tx('أُلغي الربط ولم يتغيّر شيء.') });
    api.post<{ message: string }>('/meetings/callback', { code, state }).then((x) => setR({ ok: true, text: tr(x.message) })).catch((e: Error) => setR({ ok: false, text: e.message }));
  }, []);
  return (
    <main className="platform flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        {!r ? <><Loading /><p className="mt-3 text-sm text-slate-600">{tx('نكمل ربط الحساب…')}</p></> : <><div aria-hidden className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full text-2xl ${r.ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{r.ok ? '✓' : '!'}</div><h1 className="text-lg font-bold">{r.text}</h1><LinkButton className="mt-6" variant="primary" href={back}>{tx('متابعة')}</LinkButton></>}
      </div>
    </main>
  );
}
