'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { Button, Field, Input, Modal, Select } from './ui';

interface TeacherOpt {
  id: string;
  user: { fullName: string };
}

/** قائمة الأساتذة غير المؤرشفين كخيارات */
export function useTeacherOptions() {
  const q = useApi<TeacherOpt[]>('/teachers');
  return (q.data ?? []).map((t) => ({ value: t.id, label: t.user.fullName }));
}

export interface SectionEdit {
  id?: string;
  gradeLevelId: string;
  name: string;
  capacity: number;
  room: string | null;
  homeroomTeacherId: string | null;
}

export function SectionForm({ initial, grades, yearId, onClose, onSaved }: { initial: SectionEdit; grades?: { id: string; name: string }[]; yearId?: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const teachers = useTeacherOptions();
  const [f, setF] = useState({ ...initial, room: initial.room ?? '', homeroomTeacherId: initial.homeroomTeacherId ?? '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const body = { name: f.name, capacity: Number(f.capacity), room: f.room || undefined, homeroomTeacherId: f.homeroomTeacherId || null };
      if (initial.id) {
        await api.patch(`/sections/${initial.id}`, body);
        fb.success(tx('تم حفظ الشعبة'));
      } else {
        await api.post('/sections', { ...body, gradeLevelId: f.gradeLevelId, yearId });
        fb.success(tx('تم إنشاء الشعبة ونسخ مواد منهاج الصف إليها'));
      }
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={initial.id ? tx('تعديل الشعبة') : tx('شعبة جديدة')} footer={<><Button onClick={save} loading={saving}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!initial.id && grades && (
          <Field label={tx('الصف')} required className="sm:col-span-2">
            <Select value={f.gradeLevelId} onChange={(e) => setF({ ...f, gradeLevelId: e.target.value })} placeholder={tx('اختر الصف')} options={grades.map((g) => ({ value: g.id, label: g.name }))} />
          </Field>
        )}
        <Field label={tx('اسم الشعبة')} required>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={tx('أ')} />
        </Field>
        <Field label={tx('السعة')}>
          <Input type="number" min={1} max={100} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
        </Field>
        <Field label={tx('القاعة')}>
          <Input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} />
        </Field>
        <Field label={tx('مربي الصف')}>
          <Select value={f.homeroomTeacherId} onChange={(e) => setF({ ...f, homeroomTeacherId: e.target.value })} placeholder={tx('— بدون —')} options={teachers} />
        </Field>
      </div>
    </Modal>
  );
}
