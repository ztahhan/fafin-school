'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useFeedback } from './feedback';
import { CredentialsModal } from './credentials';
import { PhoneInput } from './phone';
import { inputCls, Button, Field, Input, Modal } from './ui';

export interface TeacherRow {
  id: string;
  employeeNumber: string | null;
  specialization: string | null;
  qualification: string | null;
  hireDate: string | null;
  archivedAt: string | null;
  user: { id: string; username: string; fullName: string; phone: string | null; email: string | null; isActive: boolean; lastLoginAt: string | null };
  assignments: { id: string; sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } } }[];
}

export function TeacherForm({ initial, onClose, onSaved }: { initial?: TeacherRow | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({
    fullName: initial?.user.fullName ?? '',
    username: '',
    phone: initial?.user.phone ?? '',
    email: initial?.user.email ?? '',
    employeeNumber: initial?.employeeNumber ?? '',
    specialization: initial?.specialization ?? '',
    qualification: initial?.qualification ?? '',
    hireDate: initial?.hireDate?.slice(0, 10) ?? '',
  });
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.fullName.trim()) return fb.error(new Error(tx('يرجى تعبئة الحقول الإلزامية')));
    setSaving(true);
    try {
      // في التعديل يُرسل الحقل الممسوح فارغاً حتى يُمسح فعلاً
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => initial || v !== '').map(([k, v]) => [k, v || null]));
      if (initial) {
        delete body.username;
        await api.patch(`/teachers/${initial.id}`, body);
        fb.success(tx('تم حفظ بيانات الأستاذ'));
        onSaved();
        onClose();
      } else {
        const r = await api.post<{ credentials: { username: string; tempPassword?: string } }>('/teachers', body);
        fb.success(tx('تمت إضافة الأستاذ وإنشاء حسابه'));
        onSaved();
        setCreds(r.credentials);
      }
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  if (creds) return <CredentialsModal creds={creds} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title={initial ? tx('تعديل بيانات الأستاذ') : tx('إضافة أستاذ')} size="lg" footer={<><Button onClick={save} loading={saving}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required>
          <Input value={f.fullName} onChange={set('fullName')} />
        </Field>
        {!initial && (
          <Field label={tx('اسم المستخدم')} hint={tx('أحرف لاتينية/أرقام. يُولّد تلقائياً إن تُرك فارغاً')}>
            <Input value={f.username} onChange={set('username')} dir="ltr" />
          </Field>
        )}
        <Field label={tx('الاختصاص')}>
          <Input value={f.specialization} onChange={set('specialization')} />
        </Field>
        <Field label={tx('المؤهل العلمي')}>
          <Input value={f.qualification} onChange={set('qualification')} />
        </Field>
        <Field label={tx('الرقم الوظيفي')}>
          <Input value={f.employeeNumber} onChange={set('employeeNumber')} dir="ltr" />
        </Field>
        <Field label={tx('تاريخ التعيين')}>
          <Input type="date" value={f.hireDate} onChange={set('hireDate')} />
        </Field>
        <Field label={tx('الهاتف')}>
          <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
        </Field>
        <Field label={tx('البريد الإلكتروني')}>
          <Input type="email" value={f.email} onChange={set('email')} dir="ltr" />
        </Field>
      </div>
    </Modal>
  );
}

