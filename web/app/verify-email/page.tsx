'use client';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import { tr } from '@/lib/i18n';
import { useT } from '@/lib/lang';
import { AuthFrame } from '@/components/auth-frame';

export default function VerifyEmailPage() {
  const t = useT();
  const [msg, setMsg] = useState(''), sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    const token = window.location.hash.slice(1);
    window.history.replaceState(null, '', window.location.pathname);
    if (!token) return setMsg(t('افتح الرابط من رسالة البريد كاملاً'));
    api.post<{ message: string }>('/auth/verify-email', { token }).then((r) => setMsg(tr(r.message))).catch((e) => setMsg(e instanceof ApiError ? e.message : t('حدث خطأ')));
  }, [t]);
  return <AuthFrame title={t('تأكيد البريد الإلكتروني')}><p role="status" className="text-slate-700">{msg || t('جارٍ التأكيد…')}</p></AuthFrame>;
}
