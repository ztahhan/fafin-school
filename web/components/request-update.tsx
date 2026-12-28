'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { hasCountryCode } from '@/lib/phone';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { Button, Checkbox, DataState, Modal, Textarea } from './ui';

export type RequestStatus = 'NEW' | 'CONTACTED' | 'ENROLLED' | 'CLOSED';
export interface RequestEmail { id: string; stage: RequestStatus | null; subject: string; error: string | null; createdAt: string }
/** stage: المرحلة الجديدة. بلا stage: رسالة تكتبها الإدارة */
export interface RequestUpdateTarget { id: string; name: string; stage?: RequestStatus; stageLabel?: string }
interface Info { email: string | null; phone: string; mailEnabled: boolean; text: string }

const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;

/** نافذة تغيير مرحلة الطلب أو مراسلة صاحبه: إيميل آلي، ورسالة واتساب جاهزة تُرسل من الحساب المفتوح على الجهاز */
export function RequestUpdate({ base, target, onClose, onDone }: { base: '/inquiries' | '/applications'; target: RequestUpdateTarget; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const q = useApi<Info>(`${base}/${target.id}/message?stage=${target.stage ?? 'NEW'}`);
  const [text, setText] = useState('');
  const [wantsEmail, setWantsEmail] = useState(true);
  const [busy, setBusy] = useState(false);

  const save = async (d: Info) => {
    setBusy(true);
    try {
      let result: string;
      if (target.stage) result = (await api.patch<{ emailResult: string }>(`${base}/${target.id}`, { status: target.stage, notify: wantsEmail && !!d.email && d.mailEnabled })).emailResult;
      else result = (await api.post<{ email: string }>(`${base}/${target.id}/message`, { text })).email;
      if (result === 'FAILED') fb.error(new Error(target.stage ? tx('تغيّرت الحالة، لكن الإيميل لم يُرسل') : tx('لم يُرسل الإيميل')));
      else fb.success(result === 'SENT' ? tx('أُرسل الإيميل إلى صاحب الطلب') : tx('تم تحديث الحالة'));
      onDone();
    } catch (e) {
      fb.error(e);
      setBusy(false);
    }
  };

  const wa = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400';
  return (
    <Modal open onClose={onClose} title={target.stage ? tx('{0}: نقل الطلب إلى «{1}»', target.name, target.stageLabel) : tx('رسالة إلى صاحب طلب {0}', target.name)}>
      <DataState {...q}>
        {(d) => {
          const message = target.stage ? d.text : text;
          const canEmail = !!d.email && d.mailEnabled;
          return (
            <div className="space-y-4">
              {target.stage ? (
                <div>
                  <div className="mb-1 text-sm font-medium text-slate-700">{tx('الرسالة التي ستصله')}</div>
                  <p dir="auto" className="whitespace-pre-line rounded-lg bg-slate-50 p-3 text-sm leading-relaxed text-slate-700">{message}</p>
                </div>
              ) : (
                <Textarea rows={5} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} aria-label={tx('نص الرسالة')} placeholder={tx('اكتب الرسالة. نضيف التحية واسم المنصة إلى الإيميل تلقائياً')} />
              )}
              {canEmail ? (
                target.stage && <Checkbox label={<span>{tx('أرسلها بالإيميل إلى')} <span dir="ltr">{d.email}</span></span>} checked={wantsEmail} onChange={setWantsEmail} />
              ) : (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{d.email ? tx('إرسال الإيميل غير مفعّل بعد في المنصة. يمكنك إرسال الرسالة على واتساب') : tx('لم يكتب صاحب الطلب بريداً إلكترونياً. يمكنك إرسال الرسالة على واتساب')}</p>
              )}
              <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {target.stage ? (
                  <Button loading={busy} onClick={() => save(d)}>{canEmail && wantsEmail ? tx('حفظ وإرسال الإيميل') : tx('حفظ الحالة')}</Button>
                ) : (
                  canEmail && <Button loading={busy} disabled={!text.trim()} onClick={() => save(d)}><Mail className="h-4 w-4" /> {tx('إرسال بالإيميل')}</Button>
                )}
                {hasCountryCode(d.phone) && !!message.trim() && (
                  <a className={wa} href={waLink(d.phone, message)} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4" /> {tx('فتح واتساب بالرسالة')}</a>
                )}
              </div>
              <p className="text-xs text-slate-500">{tx('تُرسل رسالة واتساب من الحساب المفتوح على هذا الجهاز، فتأكد أنه رقم المنصة.')}</p>
            </div>
          );
        }}
      </DataState>
    </Modal>
  );
}

/** آخر إيميل أُرسل لصاحب الطلب ونتيجته */
export function LastEmail({ emails }: { emails: RequestEmail[] }) {
  const e = emails[0];
  if (!e) return null;
  return (
    <div className={`mt-1 max-w-36 whitespace-normal text-xs ${e.error ? 'text-red-700' : 'text-slate-500'}`} title={emails.map((x) => `${fmtDateTime(x.createdAt)} — ${x.subject}${x.error ? ` (${tx(x.error)})` : ''}`).join('\n')}>
      {e.error ? tx('لم يُرسل آخر إيميل') : tx('آخر إيميل: {0}', fmtDateTime(e.createdAt))}
    </div>
  );
}
