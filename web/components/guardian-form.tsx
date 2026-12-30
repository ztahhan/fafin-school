'use client';
import { useState } from 'react';
import { X } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useAction } from './learning/action';
import { CredentialsModal } from './credentials';
import { StudentPicker } from './pickers';
import { PhoneInput } from './phone';
import { FirstLogin, LANGUAGE_OPTIONS, Sent } from './users';
import { Button, Checkbox, Field, Input, inputCls, Modal, Select } from './ui';

export interface GuardianLink { relation: string; isPrimary: boolean; authorized: boolean; authNote: string | null; student: { id: string; fullName: string; studentNumber: string; status: string } }
export interface Guardian {
  id: string; nationalId: string | null; occupation: string | null; address: string | null; country: string | null;
  user: { id: string; username: string; fullName: string; phone: string | null; email: string | null; isActive: boolean; pendingInvite: boolean; language: string | null; lastLoginAt: string | null };
  students: GuardianLink[];
}
interface Child { studentId: string; fullName: string; relation: string; isPrimary: boolean; authorized: boolean; authNote: string }
const RELATIONS = ['الأب', 'الأم', 'الجد', 'الجدة', 'الأخ', 'الأخت', 'العم', 'الخال', 'وصي قانوني'];

/** صلة ولي الأمر بالطالب وما يراه */
export function LinkFields({ v, onChange }: { v: Pick<Child, 'relation' | 'isPrimary' | 'authorized' | 'authNote'>; onChange: (v: Pick<Child, 'relation' | 'isPrimary' | 'authorized' | 'authNote'>) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={tx('صلة القرابة')} required><Select value={v.relation} onChange={(e) => onChange({ ...v, relation: e.target.value })} options={[...new Set([...RELATIONS, v.relation])].map((value) => ({ value, label: tx(value) }))} /></Field>
      <div className="flex flex-col justify-end gap-2">
        <Checkbox label={tx('ولي الأمر الأساسي')} checked={v.isPrimary} onChange={(isPrimary) => onChange({ ...v, isPrimary })} />
        <Checkbox label={tx('مخوّل بمتابعة الطالب')} checked={v.authorized} onChange={(authorized) => onChange({ ...v, authorized })} />
      </div>
      {!v.authorized && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 sm:col-span-2">{tx('يبقى مسجلاً قريباً للطالب، ولا يرى شيئاً من بياناته ولا تصله إشعاراته.')}</p>}
      <Field label={tx('ملاحظة التخويل')} className="sm:col-span-2" hint={tx('للإدارة فقط، مثل رقم الوثيقة أو سبب المنع')}><Input maxLength={300} value={v.authNote} onChange={(e) => onChange({ ...v, authNote: e.target.value })} /></Field>
    </div>
  );
}

export function GuardianForm({ initial, onClose, onSaved }: { initial?: Guardian | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), u = initial?.user;
  const [f, setF] = useState({ fullName: u?.fullName ?? '', username: '', phone: u?.phone ?? '', email: u?.email ?? '', country: initial?.country ?? '', language: u?.language ?? 'ar', nationalId: initial?.nationalId ?? '', occupation: initial?.occupation ?? '', address: initial?.address ?? '' });
  const [children, setChildren] = useState<Child[]>([]), [invite, setInvite] = useState(false), [saving, setSaving] = useState(false);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.fullName.trim()) return a.error(new Error(tx('يرجى تعبئة الحقول الإلزامية')));
    setSaving(true);
    try {
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => initial || v !== '').map(([k, v]) => [k, v || null]));
      if (initial) {
        delete body.username;
        await api.patch(`/guardians/${initial.id}`, body);
        a.success(tx('تم حفظ بيانات ولي الأمر')); onSaved(); onClose();
      } else {
        const r = await api.post<{ credentials: { username: string; tempPassword?: string }; invitation: Sent }>('/guardians', { ...body, invite, children: children.map(({ fullName: _n, authNote, ...c }) => ({ ...c, ...(authNote ? { authNote } : {}) })) });
        onSaved();
        if (r.invitation) { if (r.invitation.sent) a.success(r.invitation.message); else a.error(new Error(r.invitation.message)); onClose(); }
        else { a.success(tx('تمت إضافة ولي الأمر وإنشاء حسابه')); setCreds(r.credentials); }
      }
    } catch (e) { a.error(e); } finally { setSaving(false); }
  };
  if (creds) return <CredentialsModal creds={creds} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title={initial ? tx('تعديل ولي الأمر') : tx('إضافة ولي أمر')} size="lg" footer={<><Button onClick={save} loading={saving} disabled={!initial && invite && !f.email}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required><Input value={f.fullName} onChange={set('fullName')} /></Field>
        {!initial && <Field label={tx('اسم المستخدم')} hint={tx('يُولّد تلقائياً إن تُرك فارغاً')}><Input value={f.username} onChange={set('username')} dir="ltr" /></Field>}
        <Field label={tx('الهاتف')}><PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} /></Field>
        <Field label={tx('البريد الإلكتروني')} required={!initial && invite}><Input type="email" value={f.email} onChange={set('email')} dir="ltr" /></Field>
        <Field label={tx('بلد الإقامة')}><Input value={f.country} onChange={set('country')} /></Field>
        <Field label={tx('لغة التواصل')}><Select value={f.language} onChange={set('language')} options={LANGUAGE_OPTIONS} /></Field>
        <Field label={tx('الرقم الوطني')} hint={tx('اختياري')}><Input value={f.nationalId} onChange={set('nationalId')} dir="ltr" /></Field>
        <Field label={tx('المهنة')} hint={tx('اختياري')}><Input value={f.occupation} onChange={set('occupation')} /></Field>
        <Field label={tx('العنوان')} className="sm:col-span-2" hint={tx('اختياري')}><Input value={f.address} onChange={set('address')} /></Field>
        {!initial && <FirstLogin invite={invite} onChange={setInvite} />}
      </div>
      {!initial && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
          <h4 className="text-sm font-semibold text-slate-700">{tx('الأبناء')}</h4>
          {children.map((c, i) => (
            <div key={c.studentId} className="rounded-lg border border-slate-200 p-3">
              <div className="mb-2 flex items-center justify-between"><b className="text-sm">{c.fullName}</b><button type="button" onClick={async () => { if (await a.confirm({ title: tx('تأكيد الحذف'), message: tx('إزالة {0} من هذا الحساب؟', c.fullName), danger: true, confirmText: tx('إزالة') })) setChildren(children.filter((_, j) => j !== i)); }} className="p-1 text-red-600" aria-label={tx('إزالة')}><X className="h-4 w-4" /></button></div>
              <LinkFields v={c} onChange={(v) => setChildren(children.map((x, j) => (j === i ? { ...x, ...v } : x)))} />
            </div>
          ))}
          <StudentPicker exclude={children.map((c) => c.studentId)} onPick={(s) => setChildren([...children, { studentId: s.id, fullName: s.fullName, relation: 'الأب', isPrimary: !children.length, authorized: true, authNote: '' }])} />
        </div>
      )}
    </Modal>
  );
}
