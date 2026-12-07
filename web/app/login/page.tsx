'use client';
import { FormEvent, Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { homeFor, Role } from '@/lib/session';
import { Button, Field, Input } from '@/components/ui';
import { SiteFooter } from '@/components/site-footer';

function LoginForm() {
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
      setError(err instanceof ApiError ? err.message : 'تعذر تسجيل الدخول');
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="اسم المستخدم">
        <Input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" dir="ltr" className="text-left" required autoFocus />
      </Field>
      <Field label="كلمة المرور">
        <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" dir="ltr" className="text-left" required />
      </Field>
      {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
      <Button type="submit" loading={loading} className="w-full py-2.5">
        <LogIn className="h-4 w-4" /> تسجيل الدخول
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-brand-50 via-white to-sky-50">
      <div className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/logo-vertical.png" alt="شعار مدرسة فافين — الحلقة الأولى والثانية" width={640} height={608} className="mx-auto -my-4 h-auto w-64 mix-blend-multiply" />
          <h1 className="sr-only">مدرسة فافين</h1>
          <p className="text-sm text-slate-500">منصة الإدارة المدرسية</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <Suspense>
            <LoginForm />
          </Suspense>
        </div>
        <p className="mt-4 text-center text-xs text-slate-400">للحصول على حساب أو استعادة كلمة المرور يرجى مراجعة إدارة المدرسة</p>
      </div>
      </div>
      <SiteFooter className="bg-white/50" />
    </div>
  );
}
