'use client';
import { useT } from '@/lib/lang';
import Link from '@/components/site/link';
import { FormEvent, ReactNode, useState } from 'react';
import { api, ApiError } from '@/lib/api';

/** نموذج عام في الموقع: يرسل الحقول المعبأة إلى مسار عام ثم يعرض تأكيد الاستلام */
export function PublicForm({ path, children }: { path: string; children: ReactNode }) {
  const t = useT();
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setState('sending');
    // الحقول الاختيارية الفارغة لا تُرسل
    const data = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries([...data].filter(([, v]) => String(v).trim() !== ''));
    if (body.subjectIds) body.subjectIds = data.getAll('subjectIds');
    if (body.wantsTrial) body.wantsTrial = true;
    // عمر لا صف مفتوحاً له
    if (String(body.gradeLevelId).startsWith('age:')) {
      body.childAge = Number(String(body.gradeLevelId).slice(4));
      delete body.gradeLevelId;
    }
    try {
      await api.post(path, body);
      setState('done');
      // للقياس إن وافق الزائر: اسم الحدث فقط، بلا أي حقل من النموذج
      const sent = (name: string) => window.dispatchEvent(new CustomEvent('harf:sent', { detail: name }));
      sent(path.includes('inquiries') ? 'submit_registration' : 'submit_teacher');
      if (body.wantsTrial) sent('request_trial');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('تعذر إرسال الطلب، حاول مجدداً'));
      setState('idle');
    }
  };

  if (state === 'done')
    return (
      <div className="rounded-[2rem] bg-sun p-8 md:p-12" role="status">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="h-20 w-20" />
        <h2 className="mt-6 font-display text-4xl font-extrabold text-ink">{t('وصلنا طلبك')}</h2>
        <p className="mt-3 text-lg text-ink">{t('ستتصل بك الإدارة على الرقم الذي كتبته.')}</p>
        <Link href="/" className="site-btn mt-8 bg-ink text-white hover:bg-brand-800">{t('العودة إلى الرئيسية')}</Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-5 rounded-[2rem] bg-brand-50 p-6 md:p-9">
      {children}
      <div className="hidden" aria-hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
      {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
      <button type="submit" disabled={state === 'sending'} className="site-btn site-btn-lg w-full bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-60">{state === 'sending' ? t('جارٍ الإرسال…') : t('أرسل الطلب')}</button>
    </form>
  );
}
