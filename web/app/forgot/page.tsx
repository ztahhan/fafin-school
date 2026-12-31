'use client';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { useT } from '@/lib/lang';
import { AuthFrame } from '@/components/auth-frame';
import { Button, Field, Input } from '@/components/ui';

export default function ForgotPage() {
  const t = useT();
  const [login, setLogin] = useState(''), [done, setDone] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setError(''); try { setDone((await api.post<{ message: string }>('/auth/forgot', { login })).message); } catch (x) { setError(x instanceof ApiError ? x.message : t('حدث خطأ')); } finally { setBusy(false); } };
  return (
    <AuthFrame title={t('استعادة كلمة المرور')}>
      {done ? <p role="status" className="text-slate-700">{tr(done)}</p> : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-600">{t('اكتب اسم المستخدم أو الهاتف أو البريد المسجل في حسابك، ونرسل إلى بريدك رابطاً لتعيين كلمة مرور جديدة.')}</p>
          <Field label={t('اسم المستخدم أو الهاتف أو البريد')} required><Input dir="ltr" autoComplete="username" required maxLength={150} value={login} onChange={(e) => setLogin(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" loading={busy} className="w-full py-2.5">{t('إرسال الرابط')}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
