'use client';
import { tx } from '@/lib/i18n';
import { Copy, KeyRound } from 'lucide-react';
import { useFeedback } from './feedback';
import { Button, Modal } from './ui';

/** يعرض بيانات الدخول المؤقتة مرة واحدة فقط بعد إنشاء الحساب أو إعادة التعيين */
export function CredentialsModal({ creds, onClose }: { creds: { username: string; tempPassword?: string } | null; onClose: () => void }) {
  const fb = useFeedback();
  if (!creds) return null;
  const text = tx('اسم المستخدم: {0}\nكلمة المرور المؤقتة: {1}', creds.username, creds.tempPassword ?? tx('(كما حددتها)'));
  return (
    <Modal open onClose={onClose} title={tx('بيانات الدخول')} size="sm" footer={<Button onClick={onClose}>{tx('تم')}</Button>}>
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-sm text-slate-600">
          <KeyRound className="h-5 w-5 text-brand-600" /> {tx('سلّم هذه البيانات لصاحب الحساب. لن تظهر كلمة المرور مرة أخرى، وسيُطلب منه تغييرها عند أول دخول.')}
        </div>
        <div className="rounded-lg bg-slate-50 p-4 font-mono text-sm" dir="ltr">
          <div>Username: <b>{creds.username}</b></div>
          {creds.tempPassword && <div>Password: <b>{creds.tempPassword}</b></div>}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            navigator.clipboard?.writeText(text);
            fb.success(tx('تم النسخ'));
          }}
        >
          <Copy className="h-4 w-4" /> {tx('نسخ')}
        </Button>
      </div>
    </Modal>
  );
}
