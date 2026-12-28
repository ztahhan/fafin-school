'use client';
import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';
import { AuthFrame } from '@/components/auth-frame';
import { Button, Field, Input, Loading } from '@/components/ui';

interface Info { fullName: string; username: string; role: string }

/** صفحة الدعوة: يختار صاحب الحساب كلمة مروره. الرمز بعد # فلا يصل إلى سجلات الخوادم */
export default function InvitationPage() {
  const t = useT();
  const [token, setToken] = useState(''), [info, setInfo] = useState<Info | null>(null), [bad, setBad] = useState(''), [done, setDone] = useState(false);
  const [pw, setPw] = useState(''), [pw2, setPw2] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    const h = window.location.hash.slice(1);
    if (!h) { setBad((x) => x || (token ? '' : t('افتح رابط الدعوة كاملاً من رسالة البريد.'))); return; }
    window.history.replaceState(null, '', window.location.pathname);
    setToken(h); setBad('');
    api.post<Info>('/auth/invitation', { token: h }).then(setInfo).catch((e) => setBad(e instanceof ApiError ? e.message : t('حدث خطأ')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (pw !== pw2) return setError(t('كلمتا المرور غير متطابقتين'));
    setBusy(true);
    try { await api.post('/auth/invitation/accept', { token, password: pw }); setDone(true); } catch (x) { setError(x instanceof ApiError ? x.message : t('حدث خطأ')); } finally { setBusy(false); }
  };
  return (
    <AuthFrame title={t('تفعيل حسابك')}>
      {info ? done ? (
        <div role="status" className="space-y-4 text-slate-700"><p>{t('فُعّل حسابك. ادخل باسم المستخدم')} <b dir="ltr">{info.username}</b></p><Link href="/login" className="inline-block rounded-lg bg-brand-700 px-5 py-2.5 font-medium text-white hover:bg-brand-800">{t('تسجيل الدخول')}</Link></div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-slate-700">{t('أهلاً')} <b>{info.fullName}</b>. {t('اختر كلمة مرورك لتبدأ. اسم المستخدم:')} <b dir="ltr">{info.username}</b></p>
          <input type="hidden" autoComplete="username" value={info.username} readOnly />
          <Field label={t('كلمة المرور الجديدة')} required hint={t('8 أحرف على الأقل، تحتوي على حروف وأرقام')}><Input type="password" dir="ltr" autoComplete="new-password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label={t('تأكيد كلمة المرور الجديدة')} required><Input type="password" dir="ltr" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          <Button type="submit" loading={busy} className="w-full py-2.5">{t('تفعيل الحساب')}</Button>
        </form>
      ) : bad ? <p role="alert" className="text-slate-700">{bad}</p> : <Loading />}
    </AuthFrame>
  );
}
