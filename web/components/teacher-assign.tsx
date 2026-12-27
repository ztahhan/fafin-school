'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { sectionLabel } from './pickers';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Checkbox, DataState, Empty, Field, Loading, Modal, Select, Table, Td, Th } from './ui';

// ------------------------------------------------------------------ الأنواع
type Stage = string;
/** المراحل كما وردت مع المستويات */
export const stagesOf = (grades: { stage: string; stageLabel: string }[]) => [...new Map(grades.map((g) => [g.stage, g.stageLabel]))].map(([value, label]) => ({ value, label }));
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
 * توزيع المهام على معلم: المرحلة ← المستوى (واحد أو أكثر) ← المادة (واحدة أو أكثر).
 * تُنشأ إسنادات مستقلة لكل (مادة × مستوى)، وتُعرض المعاينة قبل الحفظ.
 */
export function TeacherAssignModal({ teacherId, teacherName, yearId, onClose, onSaved }: { teacherId: string; teacherName: string; yearId?: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const opts = useApi<AssignOptions>(`/assignment-options${yearId ? `?yearId=${yearId}` : ''}`);
  const subjects = useApi<SubjectLite[]>('/subjects');
  const [stages, setStages] = useState<Set<Stage>>(new Set());
  const [sections, setSections] = useState<Set<string>>(new Set());
  const [subjectIds, setSubjectIds] = useState<Set<string>>(new Set());
  const [addMissing, setAddMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const allGrades = opts.data?.grades ?? [];
  const groups = allGrades.flatMap((g) => g.sections.map((s) => ({ ...s, grade: g, label: sectionLabel({ name: s.name, gradeLevel: g }) })));
  const chosenSections = groups.filter((s) => stages.has(s.grade.stage) && sections.has(s.id));

  // عند إلغاء مرحلة تُزال مستوياتها المختارة
  const setStage = (st: Stage, on: boolean) => {
    setStages(toggle(stages, st, on));
    if (!on) setSections(new Set([...sections].filter((id) => groups.find((s) => s.id === id)?.grade.stage !== st)));
  };

  // معاينة الإسنادات: جديدة / مسندة مسبقاً / المادة غير مقررة في المستوى
  const preview = useMemo(() => {
    const rows: { key: string; label: string; status: 'new' | 'exists' | 'missing'; others: string[] }[] = [];
    for (const s of chosenSections) {
      for (const subjId of subjectIds) {
        const name = subjects.data?.find((x) => x.id === subjId)?.name ?? '';
        const ss = s.subjects.find((x) => x.subjectId === subjId);
        const label = `${name} — ${s.label}`;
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
        gradeLevelIds: [...new Set(chosenSections.map((s) => s.grade.id))],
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
          <Button onClick={save} loading={saving} disabled={counts.new === 0}>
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
              {stepTitle(1, tx('المرحلة'), tx('مرحلة واحدة أو أكثر'))}
              <div className="flex flex-wrap gap-4">
                {stagesOf(allGrades).map((s) => (
                  <Checkbox key={s.value} label={s.label} checked={stages.has(s.value)} onChange={(v) => setStage(s.value, v)} />
                ))}
              </div>
            </div>
            <div className={step}>
              {stepTitle(2, tx('المستوى'), tx('مستوى واحد أو أكثر'))}
              {!stages.size ? (
                <p className="text-xs text-slate-500">{tx('اختر المرحلة أولاً')}</p>
              ) : (
                <div className="grid gap-1 sm:grid-cols-2">
                  {groups.filter((s) => stages.has(s.grade.stage)).map((s) => (
                    <Checkbox key={s.id} label={s.label} checked={sections.has(s.id)} onChange={(v) => setSections(toggle(sections, s.id, v))} />
                  ))}
                </div>
              )}
            </div>
            <div className={step}>
              {stepTitle(3, tx('المادة'), tx('مادة واحدة أو أكثر'))}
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
              {chosenSections.length > 0 && <p className="mt-2 text-xs text-slate-400">{tx('الرقم بين القوسين: عدد المستويات المختارة المقررة فيها المادة.')}</p>}
            </div>
          </div>
          <div className={step}>
            {stepTitle(4, tx('المعاينة'))}
            {preview.length === 0 ? (
              <Empty text={tx('اختر المرحلة والمستوى والمادة لعرض الإسنادات')} />
            ) : (
              <>
                <div className="mb-2 flex flex-wrap gap-2 text-xs">
                  <Badge color="green">{tx('جديدة: {0}', counts.new)}</Badge>
                  {counts.exists > 0 && <Badge color="gray">{tx('مسندة مسبقاً: {0}', counts.exists)}</Badge>}
                  {counts.missing > 0 && <Badge color="amber">{tx('المادة غير مقررة: {0}', counts.missing)}</Badge>}
                </div>
                {counts.missing > 0 && (
                  <div className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                    <Checkbox label={tx('إضافة المادة إلى المستويات التي لا تتضمنها ثم الإسناد')} checked={addMissing} onChange={setAddMissing} />
                    <p className="mt-1">{tx('وإلا تُتخطّى هذه المستويات. تُضاف المادة بعدد حصص خطة المستوى (أو حصتين).')}</p>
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
  const [sectionId, setSectionId] = useState(ss.section.id);
  const [ssId, setSsId] = useState(ss.id);
  const [saving, setSaving] = useState(false);
  const groups = (opts.data?.grades ?? []).flatMap((g) => g.sections.map((s) => ({ ...s, label: sectionLabel({ name: s.name, gradeLevel: g }) })));
  const section = groups.find((s) => s.id === sectionId);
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
        {tx('الحالي:')} <b>{ss.subject.name}</b> — {sectionLabel(ss.section)} — {assignment.teacher.user.fullName}
      </p>
      {opts.loading ? (
        <Loading />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('المعلم')} className="sm:col-span-2" hint={assignment.scheduledPeriods ? tx('تنتقل حصص الإسناد في الجدول ({0}) إلى المعلم الجديد إن لم تتعارض مع حصصه', assignment.scheduledPeriods) : undefined}>
            <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} options={teachers} />
          </Field>
          <Field label={tx('المستوى')} className="sm:col-span-2">
            <Select
              value={sectionId}
              onChange={(e) => {
                setSectionId(e.target.value);
                setSsId('');
              }}
              options={groups.map((s) => ({ value: s.id, label: s.label }))}
            />
          </Field>
          <Field label={tx('المادة')} className="sm:col-span-2">
            <Select value={ssId} onChange={(e) => setSsId(e.target.value)} placeholder={tx('اختر المادة')} options={(section?.subjects ?? []).map((s) => ({ value: s.sectionSubjectId, label: s.name }))} />
          </Field>
          {moved && assignment.scheduledPeriods > 0 && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800 sm:col-span-2">{tx('لهذا الإسناد {0} حصة في الجدول؛ لا يمكن تغيير المادة أو المستوى قبل حذفها من الجدول.', assignment.scheduledPeriods)}</p>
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
    const label = `${a.sectionSubject.subject.name} — ${sectionLabel(a.sectionSubject.section)} (${a.teacher.user.fullName})`;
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
            <Th>{tx('المستوى')}</Th>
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
                <Td>
                  <Link href={`/admin/classes/${s.section.id}`} className="text-brand-700 hover:underline">
                    {sectionLabel(s.section)}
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
