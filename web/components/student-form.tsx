'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { api } from '@/lib/api';
import { withConfirm } from '@/lib/confirm-codes';
import { useApi } from '@/lib/hooks';
import { GENDER_LABELS } from '@/lib/format';
import { useFeedback } from './feedback';
import { SectionSelect, useCurrentYear } from './pickers';
import type { StudentFull } from './student';
import { PhoneInput } from './phone';
import { inputCls, Button, Field, Input, Modal, Select, Textarea } from './ui';

export function StudentForm({ initial, onClose, onSaved }: { initial?: StudentFull | null; onClose: () => void; onSaved: (id: string) => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({
    studentNumber: initial?.studentNumber ?? '',
    firstName: initial?.firstName ?? '',
    fatherName: initial?.fatherName ?? '',
    lastName: initial?.lastName ?? '',
    motherName: initial?.motherName ?? '',
    gender: initial?.gender ?? '',
    birthDate: initial?.birthDate?.slice(0, 10) ?? '',
    birthPlace: initial?.birthPlace ?? '',
    nationality: initial?.nationality ?? '',
    nationalId: initial?.nationalId ?? '',
    address: initial?.address ?? '',
    phone: initial?.phone ?? '',
    healthNotes: initial?.healthNotes ?? '',
    sectionId: '',
  });
  // الصف المناسب للعمر في السنة الدراسية، وأول شعبة مفتوحة فيها مكان
  const levels = useApi<{ age: number | null; isOpen: boolean; sections: { id: string; isActive: boolean; capacity: number; _count: { enrollments: number } }[] }[]>(initial ? null : '/grade-levels');
  const year = useCurrentYear();
  const forAge = (birthDate: string) => {
    if (!birthDate || !year || !levels.data) return '';
    const age = Number(year.startDate.slice(0, 4)) - Number(birthDate.slice(0, 4));
    const free = (l: { sections: { id: string; isActive: boolean; capacity: number; _count: { enrollments: number } }[] }) => l.sections.find((s) => s.isActive && s._count.enrollments < s.capacity);
    const fit = levels.data.find((l) => l.isOpen && l.age === age);
    return (fit && free(fit)?.id) ?? '';
  };
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    if (!f.firstName || !f.fatherName || !f.lastName || !f.gender) return fb.error(new Error(tx('يرجى تعبئة الحقول الإلزامية')));
    setSaving(true);
    try {
      const body: Record<string, string | null | undefined> = {};
      for (const [k, v] of Object.entries(f)) body[k] = v === '' ? (initial && k !== 'studentNumber' ? null : undefined) : v;
      if (initial) {
        delete body.sectionId;
        await api.patch(`/students/${initial.id}`, body);
        fb.success(tx('تم حفظ تعديلات الطالب'));
        onSaved(initial.id);
      } else {
        const r = await withConfirm(fb.confirm, (flags) => api.post<{ id: string; studentNumber: string }>('/students', { ...body, ...flags }));
        if (!r) return;
        fb.success(tx('تمت إضافة الطالب برقم {0}', r.studentNumber));
        onSaved(r.id);
      }
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={initial ? tx('تعديل بيانات الطالب') : tx('إضافة طالب جديد')}
      size="lg"
      footer={
        <>
          <Button onClick={save} loading={saving}>
            {tx('حفظ')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('إلغاء')}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tx('الاسم الأول')} required>
          <Input value={f.firstName} onChange={set('firstName')} />
        </Field>
        <Field label={tx('اسم الأب')} required>
          <Input value={f.fatherName} onChange={set('fatherName')} />
        </Field>
        <Field label={tx('الكنية')} required>
          <Input value={f.lastName} onChange={set('lastName')} />
        </Field>
        <Field label={tx('اسم الأم')}>
          <Input value={f.motherName} onChange={set('motherName')} />
        </Field>
        <Field label={tx('الجنس')} required>
          <Select value={f.gender} onChange={set('gender')} placeholder={tx('اختر')} options={Object.entries(GENDER_LABELS).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label={tx('تاريخ الميلاد')}>
          <Input type="date" value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value, sectionId: forAge(e.target.value) || f.sectionId })} />
        </Field>
        <Field label={tx('مكان الميلاد')}>
          <Input value={f.birthPlace} onChange={set('birthPlace')} />
        </Field>
        <Field label={tx('الجنسية')}>
          <Input value={f.nationality} onChange={set('nationality')} />
        </Field>
        <Field label={tx('الرقم الوطني')}>
          <Input value={f.nationalId} onChange={set('nationalId')} dir="ltr" />
        </Field>
        <Field label={tx('الهاتف')}>
          <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
        </Field>
        <Field label={tx('العنوان')} className="sm:col-span-2">
          <Input value={f.address} onChange={set('address')} />
        </Field>
        <Field label={tx('رقم الطالب')} hint={initial ? undefined : tx('يُولّد تلقائياً إن تُرك فارغاً')}>
          <Input value={f.studentNumber} onChange={set('studentNumber')} dir="ltr" />
        </Field>
        {!initial && (
          <Field label={tx('الصف والشعبة (السنة الحالية)')} hint={tx('يُختار تلقائياً حسب العمر، ويمكنك تغييره')} className="sm:col-span-2">
            <SectionSelect value={f.sectionId} onChange={(v) => setF({ ...f, sectionId: v })} placeholder={tx('بدون — يمكن التسجيل لاحقاً')} />
          </Field>
        )}
        <Field label={tx('ملاحظات صحية')} className="sm:col-span-3">
          <Textarea rows={2} value={f.healthNotes} onChange={set('healthNotes')} />
        </Field>
      </div>
    </Modal>
  );
}
