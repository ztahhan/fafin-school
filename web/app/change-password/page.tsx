'use client';
import { tx } from '@/lib/i18n';
import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { homeFor, Me } from '@/lib/session';
import { Button, Field, Input, Loading } from '@/components/ui';
import { useFeedback } from '@/components/feedback';
import { SiteFooter } from '@/components/site-footer';

export default function ChangePasswordPage() {
  const router = useRouter();
  const { success } = useFeedback();
  const [me, setMe] = useState<Me | null>(null);
  const [current, setCurrent] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get<Me>('/auth/me').then(setMe).catch(() => router.replace('/login'));
  }, [router]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (pw !== pw2) return setError(tx('كلمتا المرور غير متطابقتين'));
    if (pw.length < 8 || !/\d/.test(pw)) return setError(tx('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على أرقام وحروف'));
    setLoading(true);
    try {
      await api.post('/auth/change-password', { currentPassword: current, newPassword: pw });
      success(tx('تم تغيير كلمة المرور بنجاح'));
      router.replace(homeFor(me!.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : tx('حدث خطأ'));
      setLoading(false);
    }
  };

  if (!me) return <Loading />;
  return (
    <div className="platform flex min-h-screen flex-col bg-canvas">
      <div className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <KeyRound className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold">{tx('تغيير كلمة المرور')}</h1>
            <p className="text-sm text-slate-500">{me.mustChangePassword ? tx('يجب تعيين كلمة مرور جديدة قبل المتابعة') : me.fullName}</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label={tx('كلمة المرور الحالية')} required>
            <Input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} dir="ltr" autoComplete="current-password" required />
          </Field>
          <Field label={tx('كلمة المرور الجديدة')} required hint={tx('8 أحرف على الأقل، تحتوي على حروف وأرقام')}>
            <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} dir="ltr" autoComplete="new-password" required />
          </Field>
          <Field label={tx('تأكيد كلمة المرور الجديدة')} required>
            <Input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} dir="ltr" autoComplete="new-password" required />
          </Field>
          {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <div className="flex gap-2">
            <Button type="submit" loading={loading}>
              {tx('حفظ كلمة المرور')}
            </Button>
            {!me.mustChangePassword && (
              <Button type="button" variant="secondary" onClick={() => router.back()}>
                {tx('إلغاء')}
              </Button>
            )}
          </div>
        </form>
      </div>
      </div>
      <SiteFooter className="bg-white/50" />
    </div>
  );
}
