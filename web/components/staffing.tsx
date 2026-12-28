'use client';
import { tx } from '@/lib/i18n';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { Badge, Button, Checkbox, Empty, Loading, Modal, SearchInput } from './ui';

export interface SubjectWithTeachers {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  requiredTeachers: number | null;
  _count: { sectionSubjects: number; gradeSubjects: number };
  teachers: { teacherId: string; teacher: { id: string; archivedAt: string | null; user: { fullName: string } } }[];
  stats: { sections: number; covered: number; weeklyPeriods: number; linkedTeachers: number; assignedTeachers: number; shortage: number };
}

interface TeacherRow {
  id: string;
  user: { fullName: string };
  specialization: string | null;
}

/** خريطة: معرّف المادة ← معرّفات المعلمين المعتمدين لها (لتصفية خيارات الإسناد) */
export function useSubjectTeacherMap(enabled = true) {
  const q = useApi<SubjectWithTeachers[]>(enabled ? '/subjects?all=true' : null);
  const map = useMemo(() => {
    const m = new Map<string, Set<string>>();
    for (const s of q.data ?? []) m.set(s.id, new Set(s.teachers.map((t) => t.teacherId)));
    return m;
  }, [q.data]);
  return { map, reload: q.reload, loading: q.loading };
}

/** شارة نقص/اكتمال عدد المعلمين المطلوب */
export function StaffingBadge({ required, linked }: { required: number | null; linked: number }) {
  if (required == null) return <span className="text-xs text-slate-400">{tx('غير محدد')}</span>;
  if (linked < required) return <Badge color="red">{tx('ينقص {0}', required - linked)}</Badge>;
  return <Badge color="green">{tx('مكتمل')}</Badge>;
}

/** تحديد معلمي مادة (معلم أو أكثر) */
export function SubjectTeachersModal({ subject, onClose, onSaved }: { subject: SubjectWithTeachers; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const teachers = useApi<TeacherRow[]>('/teachers');
  const [picked, setPicked] = useState<Set<string>>(() => new Set(subject.teachers.map((t) => t.teacherId)));
  const [search, setSearch] = useState('');
  const [saving, setSaving] = useState(false);
  const list = (teachers.data ?? []).filter((t) => !search || t.user.fullName.includes(search) || (t.specialization ?? '').includes(search));
  // معلمون مرتبطون ومؤرشفون لا تظهرهم قائمة /teachers: نُبقيهم كما هم
  const archivedLinked = subject.teachers.filter((t) => t.teacher.archivedAt);

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.put<{ message: string }>(`/subjects/${subject.id}/teachers`, { teacherIds: [...picked] });
      fb.success(r.message);
      onSaved();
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
      title={tx('معلمو مادة {0}', subject.name)}
      size="lg"
      footer={
        <>
          <Button onClick={save} loading={saving}>{tx('حفظ ({0} معلم)', picked.size)}</Button>
          <Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500">
        {tx('حدّد المعلمين المعتمدين لتدريس هذه المادة. لا يمكن إسناد المادة في أي مستوى إلا لمعلم معتمد لها، ولا يُلغى اعتماد معلم ما دام مسنداً للمادة في السنة الحالية.')}
        {subject.requiredTeachers != null && <> {tx('العدد المطلوب:')} <b>{subject.requiredTeachers}</b>.</>}
      </p>
      <SearchInput value={search} onChange={setSearch} placeholder={tx('بحث بالاسم أو الاختصاص…')} className="mb-3" />
      {teachers.loading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty text={tx('لا يوجد معلمون')} />
      ) : (
        <div className="grid max-h-96 gap-1 overflow-y-auto sm:grid-cols-2">
          {list.map((t) => (
            <label key={t.id} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${picked.has(t.id) ? 'border-brand-300 bg-brand-50' : 'border-slate-200'}`}>
              <Checkbox
                label=""
                checked={picked.has(t.id)}
                onChange={(v) => {
                  const n = new Set(picked);
                  if (v) n.add(t.id);
                  else n.delete(t.id);
                  setPicked(n);
                }}
              />
              <span className="flex-1">{t.user.fullName}</span>
              {t.specialization && <span className="text-xs text-slate-400">{t.specialization}</span>}
            </label>
          ))}
        </div>
      )}
      {archivedLinked.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">{tx('معلمون مؤرشفون مرتبطون بالمادة: {0}', archivedLinked.map((t) => t.teacher.user.fullName).join(tx('، ')))}</p>
      )}
    </Modal>
  );
}

/** تحديد المواد التي يدرّسها معلم */
export function TeacherSubjectsModal({ teacherId, teacherName, onClose, onSaved }: { teacherId: string; teacherName: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const subjects = useApi<SubjectWithTeachers[]>('/subjects');
  const current = useApi<{ id: string }[]>(`/teachers/${teacherId}/subjects`);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (current.data && !picked) setPicked(new Set(current.data.map((s) => s.id)));
  }, [current.data, picked]);

  const save = async () => {
    if (!picked) return;
    setSaving(true);
    try {
      await api.put(`/teachers/${teacherId}/subjects`, { subjectIds: [...picked] });
      fb.success(tx('تم تحديث مواد المعلم'));
      onSaved();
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
      title={tx('مواد {0}', teacherName)}
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={!picked}>{tx('حفظ')}</Button>
          <Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500">{tx('المواد التي يمكن إسنادها لهذا المعلم في المستويات.')}</p>
      {!picked || subjects.loading ? (
        <Loading />
      ) : (
        <div className="grid gap-1 sm:grid-cols-2">
          {(subjects.data ?? []).map((s) => (
            <label key={s.id} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${picked.has(s.id) ? 'border-brand-300 bg-brand-50' : 'border-slate-200'}`}>
              <Checkbox
                label=""
                checked={picked.has(s.id)}
                onChange={(v) => {
                  const n = new Set(picked);
                  if (v) n.add(s.id);
                  else n.delete(s.id);
                  setPicked(n);
                }}
              />
              <span className="flex-1">{s.name}</span>
              <span className="text-xs text-slate-400">{tx('{0} معلم', s.stats.linkedTeachers)}</span>
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
