'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { GENDER_LABELS } from '@/lib/format';
import { useFeedback } from './feedback';
import { SectionSelect } from './pickers';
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
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const save = async () => {
    if (!f.firstName || !f.fatherName || !f.lastName || !f.gender) return fb.error(new Error('يرجى تعبئة الحقول الإلزامية'));
    setSaving(true);
    try {
      const body: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(f)) body[k] = v === '' ? undefined : v;
      if (initial) {
        delete body.sectionId;
        await api.patch(`/students/${initial.id}`, body);
        fb.success('تم حفظ تعديلات الطالب');
        onSaved(initial.id);
      } else {
        const r = await api.post<{ id: string; studentNumber: string }>('/students', body);
        fb.success(`تمت إضافة الطالب برقم ${r.studentNumber}`);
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
      title={initial ? 'تعديل بيانات الطالب' : 'إضافة طالب جديد'}
      size="lg"
      footer={
        <>
          <Button onClick={save} loading={saving}>
            حفظ
          </Button>
          <Button variant="secondary" onClick={onClose}>
            إلغاء
          </Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="الاسم الأول" required>
          <Input value={f.firstName} onChange={set('firstName')} />
        </Field>
        <Field label="اسم الأب" required>
          <Input value={f.fatherName} onChange={set('fatherName')} />
        </Field>
        <Field label="الكنية" required>
          <Input value={f.lastName} onChange={set('lastName')} />
        </Field>
        <Field label="اسم الأم">
          <Input value={f.motherName} onChange={set('motherName')} />
        </Field>
        <Field label="الجنس" required>
          <Select value={f.gender} onChange={set('gender')} placeholder="اختر" options={Object.entries(GENDER_LABELS).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="تاريخ الميلاد">
          <Input type="date" value={f.birthDate} onChange={set('birthDate')} />
        </Field>
        <Field label="مكان الميلاد">
          <Input value={f.birthPlace} onChange={set('birthPlace')} />
        </Field>
        <Field label="الجنسية">
          <Input value={f.nationality} onChange={set('nationality')} />
        </Field>
        <Field label="الرقم الوطني">
          <Input value={f.nationalId} onChange={set('nationalId')} dir="ltr" />
        </Field>
        <Field label="الهاتف">
          <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
        </Field>
        <Field label="العنوان" className="sm:col-span-2">
          <Input value={f.address} onChange={set('address')} />
        </Field>
        <Field label="رقم الطالب" hint={initial ? undefined : 'يُولّد تلقائياً إن تُرك فارغاً'}>
          <Input value={f.studentNumber} onChange={set('studentNumber')} dir="ltr" />
        </Field>
        {!initial && (
          <Field label="الشعبة (السنة الحالية)" className="sm:col-span-2">
            <SectionSelect value={f.sectionId} onChange={(v) => setF({ ...f, sectionId: v })} placeholder="بدون — يمكن التسجيل لاحقاً" />
          </Field>
        )}
        <Field label="ملاحظات صحية" className="sm:col-span-3">
          <Textarea rows={2} value={f.healthNotes} onChange={set('healthNotes')} />
        </Field>
      </div>
    </Modal>
  );
}
