'use client';
import { tr, tx } from '@/lib/i18n';
import { AlertTriangle, CheckCircle2, Info, Trash2, XCircle } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useRef, useState } from 'react';
import { Button, Field, Modal, Textarea } from './ui';
import { ApiError } from '@/lib/api';

type ToastKind = 'success' | 'error' | 'info';
interface Toast {
  id: number;
  kind: ToastKind;
  text: string;
}
interface ConfirmOpts {
  title: string;
  message: ReactNode;
  confirmText?: string;
  danger?: boolean;
  /** يطلب من المستخدم إدخال سبب (مثلاً لإعادة فتح العلامات) */
  reason?: { label: string; minLength?: number };
}

interface FeedbackCtx {
  toast: (text: string, kind?: ToastKind) => void;
  success: (text: string) => void;
  error: (e: unknown) => void;
  confirm: (o: ConfirmOpts) => Promise<false | { reason?: string }>;
}

const Ctx = createContext<FeedbackCtx | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmOpts | null>(null);
  const [reason, setReason] = useState('');
  const resolver = useRef<(v: false | { reason?: string }) => void>(undefined);
  const nextId = useRef(1);

  const toast = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = nextId.current++;
    setToasts((t) => [...t, { id, kind, text: tr(text) }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 6000 : 3500);
  }, []);
  const success = useCallback((text: string) => toast(text, 'success'), [toast]);
  const error = useCallback((e: unknown) => toast(e instanceof ApiError || e instanceof Error ? e.message : tx('حدث خطأ غير متوقع'), 'error'), [toast]);
  const confirm = useCallback((o: ConfirmOpts) => {
    setReason('');
    setConfirmState(o);
    return new Promise<false | { reason?: string }>((res) => (resolver.current = res));
  }, []);
  const close = (v: false | { reason?: string }) => {
    resolver.current?.(v);
    setConfirmState(null);
  };

  const icons = { success: <CheckCircle2 className="h-5 w-5 text-emerald-600" />, error: <XCircle className="h-5 w-5 text-red-600" />, info: <Info className="h-5 w-5 text-sky-600" /> };
  const minLen = confirmState?.reason?.minLength ?? 0;

  return (
    <Ctx.Provider value={{ toast, success, error, confirm }}>
      {children}
      <div className="no-print fixed bottom-4 end-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="flex items-start gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-lg">
            {icons[t.kind]}
            <span className="flex-1 text-slate-700">{t.text}</span>
          </div>
        ))}
      </div>
      <Modal
        open={!!confirmState}
        onClose={() => close(false)}
        title={confirmState?.title ?? ''}
        size="sm"
        footer={
          <>
            <Button variant={confirmState?.danger ? 'danger' : 'primary'} disabled={reason.trim().length < minLen} onClick={() => close({ reason: reason.trim() || undefined })}>
              {confirmState?.confirmText ?? tx('تأكيد')}
            </Button>
            <Button variant="secondary" autoFocus={!!confirmState?.danger && !confirmState.reason} onClick={() => close(false)}>
              {tx('إلغاء')}
            </Button>
          </>
        }
      >
        <div className="flex items-center gap-3">
          {confirmState?.danger && <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-red-50 text-red-600"><AlertTriangle className="h-7 w-7" aria-hidden /></span>}
          <div className="flex-1 text-sm text-slate-600">{confirmState?.message}</div>
        </div>
        {confirmState?.reason && (
          <Field label={confirmState.reason.label} required className="mt-4" hint={minLen ? tx('{0} أحرف على الأقل', minLen) : undefined}>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
          </Field>
        )}
      </Modal>
    </Ctx.Provider>
  );
}

export function useFeedback() {
  const c = useContext(Ctx);
  if (!c) throw new Error(tx('FeedbackProvider مفقود'));
  return c;
}

/** زر حذف لصف داخل نموذج، ولا يحذف إلا بعد التأكيد */
export function RemoveButton({ what, onRemove }: { what: string; onRemove: () => void }) {
  const { confirm } = useFeedback();
  return (
    <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف {0}', what)} title={tx('حذف')} onClick={async () => { if (await confirm({ title: tx('تأكيد الحذف'), message: tx('حذف «{0}»؟', what), danger: true, confirmText: tx('حذف') })) onRemove(); }}>
      <Trash2 className="h-4 w-4" />
    </Button>
  );
}
