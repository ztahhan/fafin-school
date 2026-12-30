'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Check, Copy, Pencil, Plus, Trash2, X } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { fromMinor, toMinor } from '@/lib/money';
import { useSession } from '@/lib/session';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { useAction } from './learning/action';
import { InvoiceModal, Money, MoneyInput } from './finance';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Pagination, Select, Textarea } from './ui';

export interface PayAccount { id: string; kind: 'SHAM_CASH' | 'BANK'; name: string; holder: string | null; number: string | null; bankName: string | null; iban: string | null; swift: string | null; currency: string | null; instructions: string | null; qrId: string | null; isActive: boolean; sortOrder: number }
export const ACCOUNT_KINDS: Record<string, string> = { SHAM_CASH: tx('شام كاش'), BANK: tx('حوالة بنكية') };
export interface Proof {
  id: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; amountMinor: number; paidOn: string; reference: string | null; note: string | null; rejectReason: string | null; createdAt: string;
  invoice?: { id: string; number: string; currency: string; totalMinor: number; paidMinor: number; status: string; subscription: { student: { fullName: string }; plan: { name: string } } | null };
  guardian?: { user: { fullName: string; phone: string | null } }; account: { name: string; kind: string }; attachment: { id: string; originalName: string; mimeType: string } | null;
}
const PROOF: Record<string, [string, 'amber' | 'green' | 'red']> = { PENDING: [tx('قيد المراجعة'), 'amber'], APPROVED: [tx('معتمد'), 'green'], REJECTED: [tx('مرفوض'), 'red'] };
export const ProofState = ({ s }: { s: string }) => <Badge color={PROOF[s]?.[1]}>{PROOF[s]?.[0] ?? s}</Badge>;

/** صورة أو رابط لملف محفوظ. الخادم يتحقق من حق المشاهدة في كل طلب */
export function FilePreview({ file, className }: { file: { id: string; originalName: string; mimeType: string }; className?: string }) {
  const url = `/api/files/${file.id}`;
  // eslint-disable-next-line @next/next/no-img-element
  if (file.mimeType.startsWith('image/')) return <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={file.originalName} loading="lazy" className={className ?? 'max-h-80 rounded-lg border border-slate-200 object-contain'} /></a>;
  return <a href={url} target="_blank" rel="noreferrer" className="inline-block rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-brand-700">📎 {file.originalName}</a>;
}

function CopyLine({ label, value }: { label: string; value: string | null }) {
  const a = useAction();
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="text-slate-500">{label}</span>
      <span className="flex items-center gap-1 font-medium"><bdi className="break-all">{value}</bdi>
        <button type="button" className="rounded p-1.5 text-brand-700 hover:bg-brand-50" aria-label={tx('نسخ {0}', label)} onClick={() => a.run(() => navigator.clipboard.writeText(value), tx('نُسخ'))}><Copy className="h-4 w-4" /></button>
      </span>
    </div>
  );
}

/** بيانات الحساب كما يراها ولي الأمر */
export function AccountCard({ x }: { x: PayAccount }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="mb-2 flex items-center justify-between gap-2"><b>{x.name}</b><Badge color="brand">{ACCOUNT_KINDS[x.kind]}</Badge></div>
      <div className="divide-y divide-slate-200">
        <CopyLine label={tx('صاحب الحساب')} value={x.holder} /><CopyLine label={x.kind === 'SHAM_CASH' ? tx('رقم الحساب أو الرمز') : tx('رقم الحساب')} value={x.number} /><CopyLine label={tx('البنك')} value={x.bankName} /><CopyLine label="IBAN" value={x.iban} /><CopyLine label="SWIFT" value={x.swift} /><CopyLine label={tx('العملة')} value={x.currency} />
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {x.qrId && <img src={`/api/files/${x.qrId}`} alt={tx('رمز الدفع')} className="mx-auto mt-3 h-44 w-44 rounded-lg bg-white object-contain p-2" />}
      {x.instructions && <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{x.instructions}</p>}
    </div>
  );
}

/** ولي الأمر يدفع فاتورة: يحوّل ثم يرفق الإثبات */
export function ProofForm({ invoice, onClose, onSent }: { invoice: { id: string; number: string; currency: string; dueMinor: number }; onClose: () => void; onSent: () => void }) {
  const a = useAction(), up = useUploadsHook();
  const q = useApi<PayAccount[]>('/finance/accounts');
  const [f, setF] = useState({ accountId: '', amount: fromMinor(invoice.dueMinor), paidOn: isoDate(), reference: '', note: '' });
  const [saving, setSaving] = useState(false);
  const chosen = q.data?.find((x) => x.id === f.accountId) ?? (q.data?.length === 1 ? q.data[0] : undefined);
  const send = async () => {
    const amountMinor = toMinor(f.amount);
    if (!amountMinor) return a.error(new Error(tx('اكتب مبلغاً صحيحاً')));
    if (!up.files.length) return a.error(new Error(tx('أرفق صورة الإثبات')));
    setSaving(true);
    await a.run(() => api.post(`/finance/invoices/${invoice.id}/proof`, { accountId: chosen!.id, amountMinor, paidOn: f.paidOn, reference: f.reference, note: f.note, attachmentId: up.files[up.files.length - 1].id }), tx('وصل إثبات الدفع. سنخبرك بعد مراجعته'), () => { onSent(); onClose(); });
    setSaving(false);
  };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('دفع الفاتورة {0}', invoice.number)} footer={<><Button loading={saving} disabled={!chosen || up.busy} onClick={send}>{tx('إرسال الإثبات')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <DataState {...q}>
        {(accounts) => !accounts.length ? <Empty text={tx('لم تُضف الإدارة حساب دفع بعد. تواصل معها لمعرفة طريقة الدفع.')} /> : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">{tx('المبلغ المستحق')}: <Money v={invoice.dueMinor} c={invoice.currency} className="text-lg font-bold text-slate-900" /></p>
            {accounts.length > 1 && <div className="flex flex-wrap gap-2">{accounts.map((x) => <Button key={x.id} variant={x.id === f.accountId ? 'primary' : 'secondary'} onClick={() => setF({ ...f, accountId: x.id })}>{x.name}</Button>)}</div>}
            {chosen && (
              <>
                <h4 className="font-semibold">{tx('1. حوّل المبلغ إلى هذا الحساب')}</h4>
                <AccountCard x={chosen} />
                <h4 className="font-semibold">{tx('2. أرفق صورة الإثبات')}</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={tx('المبلغ الذي حوّلته')} required><MoneyInput currency={invoice.currency} value={f.amount} onChange={(amount) => setF({ ...f, amount })} /></Field>
                  <Field label={tx('تاريخ التحويل')} required><Input type="date" max={isoDate()} value={f.paidOn} onChange={(e) => setF({ ...f, paidOn: e.target.value })} /></Field>
                  <Field label={tx('رقم العملية')}><Input dir="ltr" value={f.reference} onChange={(e) => setF({ ...f, reference: e.target.value })} /></Field>
                  <Field label={tx('ملاحظة')}><Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
                </div>
                <div className="flex flex-wrap items-center gap-2"><UploadButton label={tx('صورة الإثبات')} multiple={false} accept=".png,.jpg,.jpeg,.webp,.pdf" onFiles={up.add} busy={up.busy} /><FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((x) => x.id !== id))} /></div>
              </>
            )}
          </div>
        )}
      </DataState>
    </Modal>
  );
}

/** إثباتات الدفع التي تنتظر الإدارة */
export function ProofsAdmin() {
  const a = useAction(), canApprove = useSession().can('payments.approve');
  const [status, setStatus] = useState('PENDING'), [page, setPage] = useState(1), [invoice, setInvoice] = useState<string | null>(null);
  const q = useApi<{ items: Proof[]; total: number; pending: number; page: number; pageSize: number }>(`/finance/proofs${qs({ status, page })}`);
  const approve = async (p: Proof) => {
    if (!(await a.confirm({ title: tx('اعتماد الدفعة'), message: tx('تأكد أن {0} وصل فعلاً إلى حساب «{1}». تُسجل دفعة على الفاتورة {2} ويصل إشعار إلى ولي الأمر.', `${fromMinor(p.amountMinor)} ${p.invoice!.currency}`, p.account.name, p.invoice!.number), confirmText: tx('وصل المبلغ، اعتمد') }))) return;
    a.run(() => api.post(`/finance/proofs/${p.id}/approve`), tx('اعتُمدت الدفعة'), q.reload);
  };
  const reject = async (p: Proof) => {
    const r = await a.confirm({ title: tx('رفض الإثبات'), message: tx('يصل السبب إلى ولي الأمر، ويمكنه إرسال إثبات آخر.'), danger: true, confirmText: tx('رفض'), reason: { label: tx('سبب الرفض'), minLength: 3 } });
    if (r) a.run(() => api.post(`/finance/proofs/${p.id}/reject`, { reason: r.reason }), tx('رُفض الإثبات'), q.reload);
  };
  return (
    <Card padded={false} title={tx('إثباتات الدفع')} actions={<Select className="w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={Object.entries(PROOF).map(([value, [label]]) => ({ value, label }))} />}>
      <DataState {...q}>
        {(d) => !d.items.length ? <Empty text={status === 'PENDING' ? tx('لا إثباتات تنتظر المراجعة') : undefined} /> : (
          <>
            <ul className="divide-y divide-slate-100">
              {d.items.map((p) => (
                <li key={p.id} className="flex flex-wrap items-start gap-4 p-4">
                  {p.attachment && <FilePreview file={p.attachment} className="h-28 w-28 rounded-lg border border-slate-200 object-cover" />}
                  <div className="min-w-56 flex-1 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2"><Money v={p.amountMinor} c={p.invoice!.currency} className="text-lg font-bold" /><ProofState s={p.status} /></div>
                    <div>{p.guardian!.user.fullName} · <button type="button" dir="ltr" className="text-brand-700 hover:underline" onClick={() => setInvoice(p.invoice!.id)}>{p.invoice!.number}</button></div>
                    {p.invoice!.subscription && <div className="text-slate-600">{p.invoice!.subscription.student.fullName} · {p.invoice!.subscription.plan.name}</div>}
                    <div className="text-slate-600">{p.account.name} · {fmtDate(p.paidOn)}{p.reference && <> · <bdi>{p.reference}</bdi></>}</div>
                    {p.amountMinor !== p.invoice!.totalMinor - p.invoice!.paidMinor && p.status === 'PENDING' && <div className="text-amber-800">{tx('المتبقي على الفاتورة')}: <Money v={p.invoice!.totalMinor - p.invoice!.paidMinor} c={p.invoice!.currency} /></div>}
                    {p.note && <div className="text-slate-600">{p.note}</div>}
                    {p.rejectReason && <div className="text-red-700">{tx('سبب الرفض')}: {tr(p.rejectReason)}</div>}
                  </div>
                  {canApprove && p.status === 'PENDING' && <div className="flex gap-2"><Button variant="success" onClick={() => approve(p)}><Check className="h-4 w-4" /> {tx('اعتماد')}</Button><Button variant="secondary" className="text-red-700" onClick={() => reject(p)}><X className="h-4 w-4" /> {tx('رفض')}</Button></div>}
                </li>
              ))}
            </ul>
            <Pagination {...d} onChange={setPage} />
          </>
        )}
      </DataState>
      {invoice && <InvoiceModal id={invoice} onClose={() => setInvoice(null)} />}
    </Card>
  );
}

/** حسابات استقبال المال: شام كاش والبنوك */
export function AccountsAdmin({ manage }: { manage: boolean }) {
  const a = useAction();
  const q = useApi<PayAccount[]>('/finance/accounts');
  const [edit, setEdit] = useState<PayAccount | 'new' | null>(null);
  const del = async (x: PayAccount) => { if (await a.confirm({ title: tx('حذف الحساب'), message: tx('حذف «{0}»؟ الحساب الذي عليه مدفوعات لا يُحذف، ويمكنك إيقافه.', x.name), danger: true })) a.run(() => api.del(`/finance/accounts/${x.id}`), tx('حُذف الحساب'), q.reload); };
  return (
    <Card title={tx('حسابات الدفع')} actions={manage && <Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('حساب جديد')}</Button>}>
      <p className="mb-4 text-sm text-slate-600">{tx('تظهر الحسابات المفعّلة لولي الأمر عند دفع الفاتورة، ومعها رفع صورة الإثبات. الدفع النقدي تسجله من الفاتورة نفسها.')}</p>
      <DataState {...q}>
        {(d) => !d.length ? <Empty text={tx('أضف حساب شام كاش أو البنك ليظهر لأولياء الأمور')} /> : (
          <div className="grid gap-4 md:grid-cols-2">
            {d.map((x) => (
              <div key={x.id} className={x.isActive ? '' : 'opacity-60'}>
                <AccountCard x={x} />
                {manage && <div className="mt-2 flex items-center gap-2">{!x.isActive && <Badge>{tx('متوقف')}</Badge>}<Button size="sm" variant="secondary" onClick={() => setEdit(x)}><Pencil className="h-3.5 w-3.5" /> {tx('تعديل')}</Button><Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={() => del(x)}><Trash2 className="h-3.5 w-3.5" /></Button></div>}
              </div>
            ))}
          </div>
        )}
      </DataState>
      {edit && <AccountForm x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}
function AccountForm({ x, onClose, onSaved }: { x: PayAccount | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), up = useUploadsHook();
  const [f, setF] = useState({ kind: x?.kind ?? 'SHAM_CASH', name: x?.name ?? '', holder: x?.holder ?? '', number: x?.number ?? '', bankName: x?.bankName ?? '', iban: x?.iban ?? '', swift: x?.swift ?? '', currency: x?.currency ?? '', instructions: x?.instructions ?? '', isActive: x?.isActive ?? true });
  const [qr, setQr] = useState(x?.qrId ?? null), [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF({ ...f, [k]: v });
  const bank = f.kind === 'BANK', qrId = up.files[up.files.length - 1]?.id ?? qr;
  const save = async () => {
    setSaving(true);
    const body = { ...f, currency: f.currency || undefined, qrId, sortOrder: x?.sortOrder ?? 0 };
    await a.run(() => (x ? api.put(`/finance/accounts/${x.id}`, body) : api.post('/finance/accounts', body)), tx('حُفظ الحساب'), onSaved);
    setSaving(false);
  };
  return (
    <Modal open size="lg" onClose={onClose} title={x ? tx('تعديل الحساب') : tx('حساب جديد')} footer={<><Button loading={saving} disabled={!f.name.trim() || up.busy} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('النوع')}><Select value={f.kind} onChange={(e) => set('kind', e.target.value)} options={Object.entries(ACCOUNT_KINDS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('الاسم الظاهر')} required><Input value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label={tx('صاحب الحساب')}><Input value={f.holder} onChange={(e) => set('holder', e.target.value)} /></Field>
        <Field label={bank ? tx('رقم الحساب') : tx('رقم الحساب أو الرمز')}><Input dir="ltr" value={f.number} onChange={(e) => set('number', e.target.value)} /></Field>
        {bank && <><Field label={tx('البنك')}><Input value={f.bankName} onChange={(e) => set('bankName', e.target.value)} /></Field><Field label="IBAN"><Input dir="ltr" value={f.iban} onChange={(e) => set('iban', e.target.value)} /></Field><Field label="SWIFT"><Input dir="ltr" value={f.swift} onChange={(e) => set('swift', e.target.value)} /></Field></>}
        <Field label={tx('العملة')} hint={tx('مثل USD، ويمكن تركها فارغة')}><Input dir="ltr" maxLength={3} value={f.currency} onChange={(e) => set('currency', e.target.value.toUpperCase())} /></Field>
        <Field className="sm:col-span-2" label={tx('تعليمات التحويل')}><Textarea value={f.instructions} onChange={(e) => set('instructions', e.target.value)} /></Field>
        <div className="space-y-2 sm:col-span-2">
          {qrId && <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/files/${qrId}`} alt={tx('رمز الدفع')} className="h-28 w-28 rounded-lg border border-slate-200 object-contain" /><Button size="sm" variant="ghost" className="text-red-600" onClick={() => { up.setFiles([]); setQr(null); }}>{tx('إزالة')}</Button></div>}
          <UploadButton label={tx('صورة رمز الدفع (QR)')} multiple={false} accept=".png,.jpg,.jpeg,.webp" onFiles={up.add} busy={up.busy} />
        </div>
        <Checkbox label={tx('يظهر لأولياء الأمور')} checked={f.isActive} onChange={(v) => set('isActive', v)} />
      </div>
    </Modal>
  );
}
