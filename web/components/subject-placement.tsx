'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { AssignOptions, STAGES } from './teacher-assign';
import { Button, Checkbox, Loading, Modal, Tabs } from './ui';

interface GradeLevelLite {
  id: string;
  name: string;
  stage: 'CYCLE1' | 'CYCLE2';
  subjects: { subjectId: string }[];
}

/**
 * أين تُدرَّس المادة:
 * - «الصفوف»: منهاج الصف (يُطبَّق على الشعب الجديدة).
 * - «الشعب»: الشعب الفعلية في السنة الحالية التي تُدرَّس فيها المادة.
 */
export function SubjectPlacementModal({ subject, onClose, onSaved }: { subject: { id: string; name: string }; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [tab, setTab] = useState('grades');
  const levels = useApi<GradeLevelLite[]>('/grade-levels');
  const opts = useApi<AssignOptions>('/assignment-options');
  const [grades, setGrades] = useState<Set<string>>(new Set());
  const [sections, setSections] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (levels.data) setGrades(new Set(levels.data.filter((l) => l.subjects.some((s) => s.subjectId === subject.id)).map((l) => l.id)));
  }, [levels.data, subject.id]);
  useEffect(() => {
    if (opts.data) setSections(new Set(opts.data.grades.flatMap((g) => g.sections.filter((s) => s.subjects.some((x) => x.subjectId === subject.id)).map((s) => s.id))));
  }, [opts.data, subject.id]);

  const flip = (set: Set<string>, id: string, on: boolean) => {
    const n = new Set(set);
    if (on) n.add(id);
    else n.delete(id);
    return n;
  };

  // الشعب التي ستُزال منها المادة ولها معلمون مسندون: تنبيه قبل الحفظ
  const removing = (opts.data?.grades ?? []).flatMap((g) =>
    g.sections
      .filter((s) => !sections.has(s.id))
      .map((s) => ({ label: `${g.name} ${s.name}`, ss: s.subjects.find((x) => x.subjectId === subject.id) }))
      .filter((x) => x.ss),
  );
  const removingStaffed = removing.filter((x) => x.ss!.teachers.length);

  const save = async () => {
    setSaving(true);
    try {
      if (tab === 'grades') {
        const r = await api.put<{ message: string }>(`/subjects/${subject.id}/grades`, { gradeLevelIds: [...grades] });
        fb.success(r.message);
        levels.reload();
      } else {
        if (
          removingStaffed.length &&
          !(await fb.confirm({
            title: 'إزالة المادة من شعب لها معلمون',
            message: `ستُزال المادة وإسناداتها وحصصها في الجدول من: ${removingStaffed.map((x) => x.label).join('، ')}. متابعة؟`,
            danger: true,
            confirmText: 'متابعة',
          }))
        )
          return;
        const r = await api.put<{ message: string }>(`/subjects/${subject.id}/sections`, { yearId: opts.data?.yearId, sectionIds: [...sections] });
        fb.success(r.message);
        opts.reload();
      }
      onSaved();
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
      title={`أين تُدرَّس مادة ${subject.name}`}
      footer={
        <>
          <Button onClick={save} loading={saving}>حفظ {tab === 'grades' ? 'الصفوف' : 'الشعب'}</Button>
          <Button variant="secondary" onClick={onClose}>إغلاق</Button>
        </>
      }
    >
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'grades', label: 'الصفوف (المنهاج)' }, { value: 'sections', label: 'الشعب في السنة الحالية' }]} />
      <div className="mt-3">
        {tab === 'grades' ? (
          levels.loading ? (
            <Loading />
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">تُضاف المادة إلى منهاج الصفوف المختارة (بحصتين أسبوعياً افتراضياً، تُعدَّل من «منهاج الصفوف») وتُطبَّق على الشعب الجديدة.</p>
              {STAGES.map((st) => (
                <div key={st.value}>
                  <div className="mb-1 text-sm font-semibold text-slate-700">{st.label}</div>
                  <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                    {(levels.data ?? [])
                      .filter((l) => l.stage === st.value)
                      .map((l) => (
                        <Checkbox key={l.id} label={l.name} checked={grades.has(l.id)} onChange={(v) => setGrades(flip(grades, l.id, v))} />
                      ))}
                  </div>
                </div>
              ))}
            </div>
          )
        ) : opts.loading ? (
          <Loading />
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-slate-500">الشعب المختارة تتضمن المادة في السنة الحالية. لا تُزال المادة من شعبة سُجّلت فيها تقييمات أو واجبات أو حضور.</p>
            {(opts.data?.grades ?? []).map((g) => {
              const all = g.sections.length > 0 && g.sections.every((s) => sections.has(s.id));
              return (
                <div key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-slate-50 pb-1">
                  <span className="w-28 text-sm font-medium text-slate-600">{g.name}</span>
                  {g.sections.map((s) => {
                    const ss = s.subjects.find((x) => x.subjectId === subject.id);
                    return (
                      <Checkbox
                        key={s.id}
                        label={
                          <span>
                            {s.name}
                            {ss?.teachers.length ? <span className="text-xs text-slate-400"> ({ss.teachers.map((t) => t.fullName).join('، ')})</span> : null}
                          </span>
                        }
                        checked={sections.has(s.id)}
                        onChange={(v) => setSections(flip(sections, s.id, v))}
                      />
                    );
                  })}
                  {g.sections.length > 0 && (
                    <button
                      type="button"
                      className="text-xs text-brand-700 hover:underline"
                      onClick={() => {
                        let n = new Set(sections);
                        for (const s of g.sections) n = flip(n, s.id, !all);
                        setSections(n);
                      }}
                    >
                      {all ? 'إلغاء الكل' : 'الكل'}
                    </button>
                  )}
                </div>
              );
            })}
            {removingStaffed.length > 0 && (
              <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">ستُزال المادة من شعب لها معلمون مسندون: {removingStaffed.map((x) => x.label).join('، ')}</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
