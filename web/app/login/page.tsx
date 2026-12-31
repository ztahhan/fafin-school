'use client';
import { LangSwitch, useT } from '@/lib/lang';
import { FormEvent, Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { homeFor, Role } from '@/lib/session';
import { Button, Field, Input } from '@/components/ui';
import { SiteFooter } from '@/components/site-footer';

function LoginForm() {
  const t = useT();
  const router = useRouter();
  const params = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const r = await api.post<{ user: { role: Role; mustChangePassword: boolean } }>('/auth/login', { username, password });
      if (r.user.mustChangePassword) return router.replace('/change-password');
      const next = params.get('next');
      const home = homeFor(r.user.role);
      router.replace(next && next.startsWith(home) ? next : home);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('تعذر تسجيل الدخول'));
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={t('اسم المستخدم أو الهاتف أو البريد')} hint={t('اكتب رقم الهاتف مع رمز البلد أو بدونه')}>
        <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" dir="ltr" className="text-left" required autoFocus />
      </Field>
      <Field label={t('كلمة المرور')}>
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" className="text-left" required />
      </Field>
      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      <Button type="submit" loading={loading} className="w-full py-2.5">
        <LogIn className="h-4 w-4" /> {t('تسجيل الدخول')}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  const t = useT();
  return (
    <div className="flex min-h-screen flex-col bg-sun">
      <div className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt="" width={640} height={366} className="mx-auto mb-4 h-auto w-52" />
          <h1 className="font-display text-2xl font-bold text-ink">{t('منصة حرف التعليمية')}</h1>
        </div>
        <div className="rounded-3xl bg-white p-6">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-sm text-ink"><Link href="/forgot" className="font-semibold underline underline-offset-4">{t('نسيت كلمة المرور؟')}</Link></p>
        <p className="mt-2 text-center text-sm text-ink">{t('للحصول على حساب يرجى مراجعة الإدارة')}</p>
        <p className="mt-2 text-center text-sm"><Link href="/" className="font-semibold text-ink underline underline-offset-4">{t('العودة إلى الموقع')}</Link></p>
        <p className="mt-3 text-center text-sm"><LangSwitch className="rounded-lg px-3 py-2 font-semibold text-ink hover:underline" /></p>
      </div>
      </div>
      <SiteFooter className="bg-white" />
    </div>
  );
}
