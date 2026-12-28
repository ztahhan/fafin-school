'use client';
import { FormEvent, useEffect, useRef, useState } from 'react';
import { tx } from '@/lib/i18n';
import { api, ApiError, passwordPrompt } from '@/lib/api';
import { Button, Field, Input, Modal } from './ui';

/** تطلب كلمة المرور حين يشترطها الخادم لعملية حساسة، ثم تُعاد العملية نفسها. تسري عشر دقائق */
export function PasswordPrompt() {
  const [open, setOpen] = useState(false), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const done = useRef<(ok: boolean) => void>(undefined);
  useEffect(() => {
    passwordPrompt.ask = () => { done.current?.(false); setPassword(''); setError(''); setOpen(true); return new Promise((r) => (done.current = r)); };
    return () => { passwordPrompt.ask = undefined; };
  }, []);
  const close = (ok: boolean) => { setOpen(false); setPassword(''); done.current?.(ok); done.current = undefined; };
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api.post('/auth/confirm-password', { password }); close(true); }
    catch (x) { setError(x instanceof ApiError ? x.message : tx('حدث خطأ')); }
    finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={() => close(false)} title={tx('أكّد أنك أنت')} size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">{tx('هذه عملية حساسة. أدخل كلمة مرورك للمتابعة، ولن نسألك مرة أخرى خلال عشر دقائق.')}</p>
        <Field label={tx('كلمة المرور الحالية')} required error={error || undefined}><Input type="password" dir="ltr" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <div className="flex gap-2"><Button type="submit" loading={busy}>{tx('متابعة')}</Button><Button type="button" variant="secondary" onClick={() => close(false)}>{tx('إلغاء')}</Button></div>
      </form>
    </Modal>
  );
}
