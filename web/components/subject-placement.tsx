'use client';
import { tx } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { AssignOptions, stagesOf } from './teacher-assign';
import { Button, Checkbox, DataState, Modal } from './ui';

/** المستويات التي تُدرَّس فيها المادة: تُحفظ في خطة المستوى وتُطبَّق على السنة الحالية معاً */
export function SubjectPlacementModal({ subject, onClose, onSaved }: { subject: { id: string; name: string }; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const opts = useApi<AssignOptions>('/assignment-options');
  const [levels, setLevels] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (opts.data) setLevels(new Set(opts.data.grades.filter((g) => g.curriculum.includes(subject.id)).map((g) => g.id)));
  }, [opts.data, subject.id]);

  const flip = (id: string, on: boolean) => {
    const n = new Set(levels);
    if (on) n.add(id);
    else n.delete(id);
    setLevels(n);
  };
  // مستويات ستُزال منها المادة ولها فيها معلمون: تنبيه قبل الحفظ
  const staffed = (opts.data?.grades ?? []).filter((g) => !levels.has(g.id) && g.sections.some((s) => s.subjects.some((x) => x.subjectId === subject.id && x.teachers.length))).map((g) => g.name).join(tx('، '));

  const save = async () => {
    if (staffed && !(await fb.confirm({ title: tx('إزالة المادة من مستويات لها معلمون'), message: tx('ستُزال المادة وإسناداتها وحصصها في الجدول من: {0}. متابعة؟', staffed), danger: true, confirmText: tx('متابعة') }))) return;
    setSaving(true);
    try {
      const r = await api.put<{ message: string }>(`/subjects/${subject.id}/grades`, { gradeLevelIds: [...levels] });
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
      size="lg"
      title={tx('أين تُدرَّس مادة {0}', subject.name)}
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={!opts.data}>{tx('حفظ')}</Button>
          <Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button>
        </>
      }
    >
      <DataState {...opts}>
        {(o) => (
          <div className="space-y-3">
            <p className="text-xs text-slate-500">{tx('تُطبَّق على السنة الحالية مباشرة. تبقى المادة في المستوى إن سُجّلت لها فيه علامات أو واجبات أو حضور.')}</p>
            {stagesOf(o.grades).map((st) => (
              <div key={st.value}>
                <div className="mb-1 text-sm font-semibold text-slate-700">{st.label}</div>
                <div className="grid gap-1 sm:grid-cols-3">
                  {o.grades.filter((l) => l.stage === st.value).map((l) => (
                    <Checkbox key={l.id} label={l.name} checked={levels.has(l.id)} onChange={(v) => flip(l.id, v)} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </DataState>
    </Modal>
  );
}
