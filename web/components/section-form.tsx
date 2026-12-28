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
export function useTeacherOptions(enabled = true) {
  const q = useApi<TeacherOpt[]>(enabled ? '/teachers' : null);
  return (q.data ?? []).map((t) => ({ value: t.id, label: t.user.fullName }));
}

export interface SectionEdit {
  id: string;
  capacity: number;
  room: string | null;
  homeroomTeacherId: string | null;
}

/** بيانات المستوى في السنة: المشرف والقاعة والسعة */
export function SectionForm({ initial, onClose, onSaved }: { initial: SectionEdit; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const teachers = useTeacherOptions();
  const [f, setF] = useState({ capacity: initial.capacity, room: initial.room ?? '', homeroomTeacherId: initial.homeroomTeacherId ?? '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/sections/${initial.id}`, { capacity: Number(f.capacity), room: f.room, homeroomTeacherId: f.homeroomTeacherId || null });
      fb.success(tx('تم حفظ المستوى'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('تعديل المشرف والقاعة')} footer={<><Button onClick={save} loading={saving}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('السعة')}>
          <Input type="number" min={1} max={1000} value={f.capacity} onChange={(e) => setF({ ...f, capacity: Number(e.target.value) })} />
        </Field>
        <Field label={tx('القاعة')}>
          <Input value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} />
        </Field>
        <Field label={tx('المشرف')}>
          <Select value={f.homeroomTeacherId} onChange={(e) => setF({ ...f, homeroomTeacherId: e.target.value })} placeholder={tx('— بدون —')} options={teachers} />
        </Field>
      </div>
    </Modal>
  );
}
