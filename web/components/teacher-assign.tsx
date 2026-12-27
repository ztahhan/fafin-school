'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Checkbox, DataState, Empty, Field, Loading, Modal, Select, Table, Td, Th } from './ui';

// ------------------------------------------------------------------ الأنواع
type Stage = 'CYCLE1' | 'CYCLE2';
export const STAGES: { value: Stage; label: string }[] = [
  { value: 'CYCLE1', label: tx('الحلقة الأولى') },
  { value: 'CYCLE2', label: tx('الحلقة الثانية') },
];
interface OptSubject {
  sectionSubjectId: string;
  subjectId: string;
  name: string;
  weeklyPeriods: number;
  teachers: { assignmentId: string; teacherId: string; fullName: string }[];
}
interface OptSection {
  id: string;
  name: string;
  subjects: OptSubject[];
}
interface OptGrade {
  id: string;
  number: number;
  name: string;
  stage: Stage;
  stageLabel: string;
  curriculum: string[];
  sections: OptSection[];
}
export interface AssignOptions {
  yearId: string;
  grades: OptGrade[];
}
interface SubjectLite {
  id: string;
  name: string;
  isActive: boolean;
}
export interface AssignmentRow {
  id: string;
  teacherId: string;
  sectionSubjectId: string;
  scheduledPeriods: number;
  teacher: { id: string; user: { fullName: string } };
  sectionSubject: {
    id: string;
    subjectId: string;
    weeklyPeriods: number;
    subject: { id: string; name: string };
    section: { id: string; name: string; gradeLevel: { id: string; name: string; stage: Stage } };
  };
}

function toggle<T>(set: Set<T>, v: T, on: boolean) {
  const n = new Set(set);
  if (on) n.add(v);
  else n.delete(v);
  return n;
}

// ------------------------------------------------------------------ نافذة توزيع المهام
/**
 * توزيع المهام على معلم: الحلقة ← الصف (واحد أو أكثر) ← الشعبة (واحدة أو أكثر) ← المادة (واحدة أو أكثر).
 * تُنشأ إسنادات مستقلة لكل (مادة × شعبة)، ويعرض المعاينة قبل الحفظ.
 */
export function TeacherAssignModal({ teacherId, teacherName, yearId, onClose, onSaved }: { teacherId: string; teacherName: string; yearId?: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const opts = useApi<AssignOptions>(`/assignment-options${yearId ? `?yearId=${yearId}` : ''}`);
  const subjects = useApi<SubjectLite[]>('/subjects');
  const [stages, setStages] = useState<Set<Stage>>(new Set());
  const [grades, setGrades] = useState<Set<string>>(new Set());
  const [sections, setSections] = useState<Set<string>>(new Set());
  const [subjectIds, setSubjectIds] = useState<Set<string>>(new Set());
  const [addMissing, setAddMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const allGrades = opts.data?.grades ?? [];
  const visibleGrades = allGrades.filter((g) => stages.has(g.stage));
  const chosenGrades = visibleGrades.filter((g) => grades.has(g.id));
  const chosenSections = chosenGrades.flatMap((g) => g.sections.filter((s) => sections.has(s.id)).map((s) => ({ ...s, grade: g })));
  const gradesWithoutSection = chosenGrades.filter((g) => !g.sections.some((s) => sections.has(s.id)));

  // عند إلغاء حلقة أو صف تُزال اختياراته التابعة
  const setStage = (st: Stage, on: boolean) => {
    const ns = toggle(stages, st, on);
    setStages(ns);
    if (!on) {
      const keep = allGrades.filter((g) => ns.has(g.stage));
      setGrades(new Set([...grades].filter((id) => keep.some((g) => g.id === id))));
      setSections(new Set([...sections].filter((id) => keep.some((g) => grades.has(g.id) && g.sections.some((s) => s.id === id)))));
    }
  };
  const setGrade = (g: OptGrade, on: boolean) => {
    setGrades(toggle(grades, g.id, on));
    if (!on) setSections(new Set([...sections].filter((id) => !g.sections.some((s) => s.id === id))));
  };

  // معاينة الإسنادات: جديدة / مسندة مسبقاً / المادة غير مقررة في الشعبة
  const preview = useMemo(() => {
    const rows: { key: string; label: string; status: 'new' | 'exists' | 'missing'; others: string[] }[] = [];
    for (const s of chosenSections) {
      for (const subjId of subjectIds) {
        const name = subjects.data?.find((x) => x.id === subjId)?.name ?? '';
        const ss = s.subjects.find((x) => x.subjectId === subjId);
        const label = `${name} — ${s.grade.name} ${s.name}`;
        if (!ss) rows.push({ key: `${s.id}:${subjId}`, label, status: 'missing', others: [] });
        else
          rows.push({
            key: ss.sectionSubjectId,
            label,
            status: ss.teachers.some((t) => t.teacherId === teacherId) ? 'exists' : 'new',
            others: ss.teachers.filter((t) => t.teacherId !== teacherId).map((t) => t.fullName),
          });
      }
    }
    return rows;
  }, [chosenSections, subjectIds, subjects.data, teacherId]);
  const counts = {
    new: preview.filter((p) => p.status === 'new').length + (addMissing ? preview.filter((p) => p.status === 'missing').length : 0),
    exists: preview.filter((p) => p.status === 'exists').length,
    missing: preview.filter((p) => p.status === 'missing').length,
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.post<{ message: string }>(`/teachers/${teacherId}/assignments`, {
        yearId: opts.data?.yearId,
        stages: [...stages],
        gradeLevelIds: chosenGrades.map((g) => g.id),
        sectionIds: chosenSections.map((s) => s.id),
        subjectIds: [...subjectIds],
        addMissingSubjects: addMissing,
      });
      fb.success(r.message);
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  const step = 'rounded-xl border border-slate-200 p-3';
  const stepTitle = (n: number, t: string, hint?: string) => (
    <div className="mb-2 flex items-baseline gap-2">
      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-700 text-[11px] font-bold text-white">{n}</span>
      <span className="text-sm font-semibold text-slate-700">{t}</span>
      {hint && <span className="text-xs text-slate-400">{hint}</span>}
    </div>
  );

  return (
    <Modal
      open
      onClose={onClose}
      title={tx('توزيع المهام — {0}', teacherName)}
      size="xl"
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={counts.new === 0 || gradesWithoutSection.length > 0}>
            {tx('إسناد {0} مهمة', counts.new)}
          </Button>
          <Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button>
        </>
      }
    >
      {opts.loading || subjects.loading ? (
        <Loading />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            <div className={step}>
              {stepTitle(1, tx('الحلقة'), tx('يمكن اختيار الحلقتين'))}
              <div className="flex flex-wrap gap-4">
                {STAGES.map((s) => (
                  <Checkbox key={s.value} label={s.label} checked={stages.has(s.value)} onChange={(v) => setStage(s.value, v)} />
                ))}
              </div>
            </div>
            <div className={step}>
              {stepTitle(2, tx('الصف'), tx('صف واحد أو أكثر'))}
              {visibleGrades.length === 0 ? (
                <p className="text-xs text-slate-400">{tx('اختر الحلقة أولاً')}</p>
              ) : (
                <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                  {visibleGrades.map((g) => (
                    <Checkbox key={g.id} label={<span>{g.name} <span className="text-xs text-slate-400">{tx('({0} ش)', g.sections.length)}</span></span>} checked={grades.has(g.id)} onChange={(v) => setGrade(g, v)} disabled={!g.sections.length} />
                  ))}
                </div>
              )}
            </div>
            <div className={step}>
              {stepTitle(3, tx('الشعبة'), tx('شعبة واحدة أو أكثر'))}
              {chosenGrades.length === 0 ? (
                <p className="text-xs text-slate-400">{tx('اختر صفاً أولاً')}</p>
              ) : (
                <div className="space-y-2">
                  {chosenGrades.map((g) => {
                    const all = g.sections.every((s) => sections.has(s.id));
                    return (
                      <div key={g.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span className="w-28 text-sm font-medium text-slate-600">{g.name}</span>
                        {g.sections.map((s) => (
                          <Checkbox key={s.id} label={tx('الشعبة {0}', s.name)} checked={sections.has(s.id)} onChange={(v) => setSections(toggle(sections, s.id, v))} />
                        ))}
                        <button
                          type="button"
                          className="text-xs text-brand-700 hover:underline"
                          onClick={() =>
                            setSections((prev) => {
                              let n = new Set(prev);
                              for (const s of g.sections) n = toggle(n, s.id, !all);
                              return n;
                            })
                          }
                        >
                          {all ? tx('إلغاء الكل') : tx('الكل')}
                        </button>
                      </div>
                    );
                  })}
                  {gradesWithoutSection.length > 0 && (
                    <p className="text-xs text-amber-700">{tx('اختر شعبة واحدة على الأقل من: {0} (أو ألغِ اختيار الصف)', gradesWithoutSection.map((g) => g.name).join(tx('، ')))}</p>
                  )}
                </div>
              )}
            </div>
            <div className={step}>
              {stepTitle(4, tx('المادة'), tx('مادة واحدة أو أكثر'))}
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {(subjects.data ?? []).map((s) => {
                  const inChosen = chosenSections.filter((sec) => sec.subjects.some((x) => x.subjectId === s.id)).length;
                  return (
                    <Checkbox
                      key={s.id}
                      label={
                        <span>
                          {s.name}
                          {chosenSections.length > 0 && <span className={`text-xs ${inChosen ? 'text-slate-400' : 'text-amber-600'}`}> ({inChosen}/{chosenSections.length})</span>}
                        </span>
                      }
                      checked={subjectIds.has(s.id)}
                      onChange={(v) => setSubjectIds(toggle(subjectIds, s.id, v))}
                    />
                  );
                })}
              </div>
              {chosenSections.length > 0 && <p className="mt-2 text-xs text-slate-400">{tx('الرقم بين القوسين: عدد الشعب المختارة المقررة فيها المادة.')}</p>}
            </div>
          </div>
          <div className={step}>
            {stepTitle(5, tx('المعاينة'))}
            {preview.length === 0 ? (
              <Empty text={tx('اختر الحلقة والصف والشعبة والمادة لعرض الإسنادات')} />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap gap-2 text-xs">
                  <Badge color="green">{tx('جديدة: {0}', counts.new)}</Badge>
                  {counts.exists > 0 && <Badge color="gray">{tx('مسندة مسبقاً: {0}', counts.exists)}</Badge>}
                  {counts.missing > 0 && <Badge color="amber">{tx('المادة غير مقررة: {0}', counts.missing)}</Badge>}
                </div>
                {counts.missing > 0 && (
                  <div className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                    <Checkbox label={tx('إضافة المادة إلى الشعب التي لا تتضمنها ثم الإسناد')} checked={addMissing} onChange={setAddMissing} />
                    <p className="mt-1">{tx('وإلا تُتخطّى هذه الشعب. تُضاف المادة بعدد حصص منهاج الصف (أو حصتين).')}</p>
                  </div>
                )}
                <ul className="max-h-[26rem] divide-y divide-slate-100 overflow-y-auto text-sm">
                  {preview.map((p) => (
                    <li key={p.key} className="flex items-center gap-2 py-1.5">
                      <span className="flex-1">{p.label}</span>
                      {p.others.length > 0 && <span className="text-xs text-slate-400">{tx('مع: {0}', p.others.join(tx('، ')))}</span>}
                      {p.status === 'new' && <Badge color="green">{tx('جديد')}</Badge>}
                      {p.status === 'exists' && <Badge>{tx('مسند')}</Badge>}
                      {p.status === 'missing' && <Badge color={addMissing ? 'green' : 'amber'}>{addMissing ? tx('إضافة وإسناد') : tx('تُتخطّى')}</Badge>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ تعديل إسناد منفرد
export function AssignmentEditModal({ assignment, onClose, onSaved }: { assignment: AssignmentRow; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const opts = useApi<AssignOptions>('/assignment-options');
  const teachers = useTeacherOptions();
  const ss = assignment.sectionSubject;
  const [teacherId, setTeacherId] = useState(assignment.teacherId);
  const [gradeId, setGradeId] = useState(ss.section.gradeLevel.id);
  const [sectionId, setSectionId] = useState(ss.section.id);
  const [ssId, setSsId] = useState(ss.id);
  const [saving, setSaving] = useState(false);
  const grade = opts.data?.grades.find((g) => g.id === gradeId);
  const section = grade?.sections.find((s) => s.id === sectionId);
  const moved = ssId !== ss.id;

  const save = async () => {
    setSaving(true);
    try {
      const r = await api.patch<{ message: string }>(`/assignments/${assignment.id}`, { teacherId, sectionSubjectId: ssId });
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
      title={tx('تعديل الإسناد')}
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={!ssId || (teacherId === assignment.teacherId && !moved)}>{tx('حفظ')}</Button>
          <Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-slate-500">
        {tx('الحالي:')} <b>{ss.subject.name}</b> — {ss.section.gradeLevel.name} {ss.section.name} — {assignment.teacher.user.fullName}
      </p>
      {opts.loading ? (
        <Loading />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('المعلم')} className="sm:col-span-2" hint={assignment.scheduledPeriods ? tx('تنتقل حصص الإسناد في الجدول ({0}) إلى المعلم الجديد إن لم تتعارض مع حصصه', assignment.scheduledPeriods) : undefined}>
            <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} options={teachers} />
          </Field>
          <Field label={tx('الصف')}>
            <Select
              value={gradeId}
              onChange={(e) => {
                setGradeId(e.target.value);
                setSectionId('');
                setSsId('');
              }}
              options={(opts.data?.grades ?? []).map((g) => ({ value: g.id, label: `${g.name} (${g.stageLabel})` }))}
            />
          </Field>
          <Field label={tx('الشعبة')}>
            <Select
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setSsId('');
              }}
              placeholder={tx('اختر الشعبة')}
              options={(grade?.sections ?? []).map((s) => ({ value: s.id, label: tx('الشعبة {0}', s.name) }))}
            />
          </Field>
          <Field label={tx('المادة')} className="sm:col-span-2">
            <Select value={ssId} onChange={(e) => setSsId(e.target.value)} placeholder={tx('اختر المادة')} options={(section?.subjects ?? []).map((s) => ({ value: s.sectionSubjectId, label: s.name }))} />
          </Field>
          {moved && assignment.scheduledPeriods > 0 && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 sm:col-span-2">{tx('لهذا الإسناد {0} حصة في الجدول؛ لا يمكن تغيير المادة أو الشعبة قبل حذفها من الجدول.', assignment.scheduledPeriods)}</p>
          )}
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ حذف إسناد منفرد
export function useDeleteAssignment(onDone: () => void) {
  const fb = useFeedback();
  return async (a: AssignmentRow) => {
    const label = `${a.sectionSubject.subject.name} — ${a.sectionSubject.section.gradeLevel.name} ${a.sectionSubject.section.name} (${a.teacher.user.fullName})`;
    const extra = a.scheduledPeriods ? tx(' سيُحذف معه {0} حصة من الجدول.', a.scheduledPeriods) : '';
    if (!(await fb.confirm({ title: tx('حذف الإسناد'), message: tx('حذف إسناد {0}؟{1} بيانات المعلم وبقية إسناداته والعلامات والواجبات السابقة تبقى كما هي.', label, extra), danger: true, confirmText: tx('حذف الإسناد') }))) return;
    try {
      const r = await api.del<{ message: string }>(`/assignments/${a.id}${a.scheduledPeriods ? '?removePeriods=true' : ''}`);
      fb.success(r.message);
      onDone();
    } catch (e) {
      fb.error(e);
    }
  };
}

// ------------------------------------------------------------------ جدول الإسنادات
export function AssignmentsTable({ rows, showTeacher = true, editable, onChanged }: { rows: AssignmentRow[]; showTeacher?: boolean; editable: boolean; onChanged: () => void }) {
  const [editing, setEditing] = useState<AssignmentRow | null>(null);
  const del = useDeleteAssignment(onChanged);
  if (!rows.length) return <Empty text={tx('لا توجد إسنادات مطابقة')} />;
  return (
    <>
      <Table>
        <thead>
          <tr>
            {showTeacher && <Th>{tx('المعلم')}</Th>}
            <Th>{tx('المادة')}</Th>
            <Th>{tx('الحلقة')}</Th>
            <Th>{tx('الصف')}</Th>
            <Th>{tx('الشعبة')}</Th>
            <Th>{tx('الحصص (في الجدول / المقررة)')}</Th>
            {editable && <Th />}
          </tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const s = a.sectionSubject;
            return (
              <tr key={a.id} className="hover:bg-slate-50">
                {showTeacher && (
                  <Td>
                    <Link href={`/admin/teachers/${a.teacherId}`} className="font-medium text-brand-700 hover:underline">
                      {a.teacher.user.fullName}
                    </Link>
                  </Td>
                )}
                <Td className="font-medium">{s.subject.name}</Td>
                <Td className="text-xs text-slate-500">{STAGES.find((x) => x.value === s.section.gradeLevel.stage)?.label}</Td>
                <Td>{s.section.gradeLevel.name}</Td>
                <Td>
                  <Link href={`/admin/classes/${s.section.id}`} className="text-brand-700 hover:underline">
                    {s.section.name}
                  </Link>
                </Td>
                <Td className="tabular">
                  <span className={a.scheduledPeriods < s.weeklyPeriods ? 'text-amber-700' : ''}>
                    {a.scheduledPeriods} / {s.weeklyPeriods}
                  </span>
                </Td>
                {editable && (
                  <Td>
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setEditing(a)} aria-label={tx('تعديل الإسناد')} title={tx('تعديل الإسناد')}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => del(a)} aria-label={tx('حذف الإسناد')} title={tx('حذف الإسناد')}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Td>
                )}
              </tr>
            );
          })}
        </tbody>
      </Table>
      {editing && <AssignmentEditModal assignment={editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </>
  );
}

/** إسنادات معلم في السنة الحالية مع أدوات التعديل */
export function TeacherAssignments({ teacherId, editable }: { teacherId: string; editable: boolean }) {
  const q = useApi<AssignmentRow[]>(`/assignments?teacherId=${teacherId}`);
  return <DataState {...q}>{(rows) => <AssignmentsTable rows={rows} showTeacher={false} editable={editable} onChanged={q.reload} />}</DataState>;
}
