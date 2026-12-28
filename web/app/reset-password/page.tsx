'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { useT } from '@/lib/lang';
import { AuthFrame } from '@/components/auth-frame';
import { Button, Field, Input } from '@/components/ui';

export default function ResetPage() {
  const t = useT();
  const [token, setToken] = useState<string | null>(null), [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [done, setDone] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  // الرمز بعد # ثم يُزال من شريط العنوان
  useEffect(() => { const h = window.location.hash.slice(1); if (h) window.history.replaceState(null, '', window.location.pathname); setToken((x) => x || h); }, []);
  const submit = async (e: FormEvent) => { e.preventDefault(); setError(''); if (pw !== pw2) return setError(t('كلمتا المرور غير متطابقتين')); setBusy(true); try { setDone((await api.post<{ message: string }>('/auth/reset', { token, password: pw })).message); } catch (x) { setError(x instanceof ApiError ? x.message : t('حدث خطأ')); } finally { setBusy(false); } };
  return (
    <AuthFrame title={t('كلمة مرور جديدة')}>
      {done ? <p role="status" className="text-slate-700">{tr(done)}</p> : token === '' ? <p className="text-slate-700">{t('افتح الرابط من رسالة البريد كاملاً، أو')} <Link href="/forgot" className="font-semibold underline">{t('اطلب رابطاً جديداً')}</Link></p> : (
        <form onSubmit={submit} className="space-y-4">
          <Field label={t('كلمة المرور الجديدة')} required hint={t('8 أحرف على الأقل، تحتوي على حروف وأرقام')}><Input type="password" dir="ltr" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label={t('تأكيد كلمة المرور الجديدة')} required><Input type="password" dir="ltr" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" loading={busy} disabled={!token} className="w-full py-2.5">{t('حفظ كلمة المرور')}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
