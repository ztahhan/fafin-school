'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookOpen, Layers, ListChecks, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api, ApiError, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { SectionSelect } from '@/components/pickers';
import { useTeacherOptions } from '@/components/section-form';
import { StaffingBadge, TeacherSubjectsModal, useSubjectTeacherMap } from '@/components/staffing';
import { AssignmentRow, AssignmentsTable, AssignOptions, STAGES, TeacherAssignModal } from '@/components/teacher-assign';
import { Badge, Button, Card, DataState, Loading, PageHeader, SearchInput, Select, StatCard, Table, Td, Th } from '@/components/ui';

interface SectionFull {
  id: string;
  name: string;
  gradeLevel: { name: string };
  year: { status: string };
  subjects: { id: string; subjectId: string; subject: { id: string; name: string }; weeklyPeriods: number; assignments: { id: string; teacher: { id: string; user: { fullName: string } } }[] }[];
}
interface Staffing {
  totals: { gradeLevels: number; sections: number; plannedSections: number; subjects: number; teachers: number; sectionSubjects: number; uncovered: number; subjectsShort: number; teachersWithoutSubjects: number };
  grades: { id: string; name: string; defaultSections: number; sections: number; sectionNames: string[]; students: number }[];
  subjects: { id: string; name: string; code: string; requiredTeachers: number | null; sections: number; covered: number; weeklyPeriods: number; linkedTeachers: number; assignedTeachers: number; shortage: number }[];
  teachers: { id: string; fullName: string; subjects: { id: string; name: string }[]; assignments: number; sections: number; plannedPeriods: number; scheduledPeriods: number }[];
}
type Mode = 'summary' | 'all' | 'section' | 'teacher';

export default function AssignmentsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Assignments />
    </Suspense>
  );
}

function Assignments() {
  const params = useSearchParams();
  const [mode, setMode] = useState<Mode>(params.get('teacher') ? 'teacher' : params.get('section') ? 'section' : 'summary');
  const [sectionId, setSectionId] = useState(params.get('section') ?? '');
  const [teacherId, setTeacherId] = useState(params.get('teacher') ?? '');
  const teachers = useTeacherOptions();
  const open = (m: Mode, id: string) => {
    setMode(m);
    if (m === 'section') setSectionId(id);
    if (m === 'teacher') setTeacherId(id);
  };
  return (
    <div>
      <PageHeader
        title={tx('توزيع المعلمين وإسناد المهام')}
        subtitle={tx('كل إسناد علاقة مستقلة (معلم × مادة × شعبة)؛ يمكن للمعلم أن يدرّس عدة مواد وصفوف وشعب في الحلقتين، ولكل شعبة عدة معلمين بمواد مختلفة. الجدول يمنع تعارض الحصص.')}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select
          className="w-48"
          value={mode}
          onChange={(e) => setMode(e.target.value as Mode)}
          options={[
            { value: 'summary', label: tx('ملخص التوزيع') },
            { value: 'all', label: tx('كل الإسنادات (بحث وتصفية)') },
            { value: 'section', label: tx('حسب الشعبة') },
            { value: 'teacher', label: tx('حسب المعلم') },
          ]}
        />
        {mode === 'section' && <SectionSelect className="w-60" value={sectionId} onChange={setSectionId} />}
        {mode === 'teacher' && <Select className="w-60" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('اختر المعلم')} options={teachers} />}
      </div>
      {mode === 'summary' && <Summary onOpen={open} />}
      {mode === 'all' && <AllAssignments teachers={teachers} />}
      {mode === 'section' && (sectionId ? <BySection sectionId={sectionId} teachers={teachers} /> : <Card><p className="text-sm text-slate-500">{tx('اختر شعبة لعرض موادها وإسناد الأساتذة.')}</p></Card>)}
      {mode === 'teacher' && (teacherId ? <ByTeacher teacherId={teacherId} teacherName={teachers.find((t) => t.value === teacherId)?.label ?? ''} /> : <Card><p className="text-sm text-slate-500">{tx('اختر أستاذاً لعرض إسناداته.')}</p></Card>)}
    </div>
  );
}

/** كل الإسنادات مع التصفية حسب الحلقة والصف والشعبة والمادة والمعلم والبحث */
function AllAssignments({ teachers }: { teachers: { value: string; label: string }[] }) {
  const opts = useApi<AssignOptions>('/assignment-options');
  const subjects = useApi<{ id: string; name: string }[]>('/subjects');
  const [stage, setStage] = useState('');
  const [gradeLevelId, setGradeLevelId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const q = useApi<AssignmentRow[]>(
    `/assignments${qs({ stage: stage || undefined, gradeLevelId: gradeLevelId || undefined, sectionId: sectionId || undefined, subjectId: subjectId || undefined, teacherId: teacherId || undefined, search: ds || undefined })}`,
  );
  const grades = (opts.data?.grades ?? []).filter((g) => !stage || g.stage === stage);
  const grade = grades.find((g) => g.id === gradeLevelId);
  const filtered = !!(stage || gradeLevelId || sectionId || subjectId || teacherId || ds);
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <Select className="w-36" value={stage} onChange={(e) => { setStage(e.target.value); setGradeLevelId(''); setSectionId(''); }} placeholder={tx('كل الحلقات')} options={STAGES} />
        <Select className="w-40" value={gradeLevelId} onChange={(e) => { setGradeLevelId(e.target.value); setSectionId(''); }} placeholder={tx('كل الصفوف')} options={grades.map((g) => ({ value: g.id, label: g.name }))} />
        <Select className="w-32" value={sectionId} onChange={(e) => setSectionId(e.target.value)} placeholder={tx('كل الشعب')} disabled={!grade} options={(grade?.sections ?? []).map((s) => ({ value: s.id, label: tx('الشعبة {0}', s.name) }))} />
        <Select className="w-40" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} placeholder={tx('كل المواد')} options={(subjects.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <Select className="w-48" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('كل المعلمين')} options={teachers} />
        <SearchInput value={search} onChange={setSearch} className="w-56" placeholder={tx('بحث باسم المعلم أو المادة')} />
        {filtered && (
          <Button size="sm" variant="ghost" onClick={() => { setStage(''); setGradeLevelId(''); setSectionId(''); setSubjectId(''); setTeacherId(''); setSearch(''); }}>
            {tx('مسح التصفية')}
          </Button>
        )}
        {q.data && <span className="ms-auto text-xs text-slate-500">{tx('{0} إسناد', q.data.length)}</span>}
      </div>
      <DataState {...q}>{(rows) => <AssignmentsTable rows={rows} editable onChanged={q.reload} />}</DataState>
    </Card>
  );
}

/** ملخص توزيع الشعب والمواد والمعلمين في السنة الحالية */
function Summary({ onOpen }: { onOpen: (m: Mode, id: string) => void }) {
  const q = useApi<Staffing>('/staffing');
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={tx('الشعب')} value={d.totals.sections} icon={<Layers />} color="green" hint={tx('المعتمد {0} في {1} صفاً', d.totals.plannedSections, d.totals.gradeLevels)} href="/admin/classes" />
            <StatCard label={tx('المواد')} value={d.totals.subjects} icon={<BookOpen />} color="blue" hint={d.totals.subjectsShort ? tx('{0} مادة ينقصها معلمون', d.totals.subjectsShort) : tx('لا نقص في المعلمين')} href="/admin/subjects" />
            <StatCard label={tx('المعلمون')} value={d.totals.teachers} icon={<Users />} color="purple" hint={d.totals.teachersWithoutSubjects ? tx('{0} بلا مواد مرتبطة', d.totals.teachersWithoutSubjects) : tx('جميعهم مرتبطون بمواد')} href="/admin/teachers" />
            <StatCard label={tx('مواد في الشعب بلا معلم')} value={d.totals.uncovered} icon={<Users />} color={d.totals.uncovered ? 'red' : 'green'} hint={tx('من {0} مادة مقررة في الشعب', d.totals.sectionSubjects)} />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card padded={false} title={tx('المواد والمعلمون')}>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('المادة')}</Th>
                    <Th>{tx('المعلمون (مرتبط / مطلوب)')}</Th>
                    <Th>{tx('المسندون')}</Th>
                    <Th>{tx('الشعب المسندة')}</Th>
                    <Th>{tx('الحصص')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.subjects.map((s) => (
                    <tr key={s.id}>
                      <Td className="font-medium">{s.name}</Td>
                      <Td>
                        <div className="flex items-center gap-1.5">
                          <span className="tabular">{s.linkedTeachers}{s.requiredTeachers != null && ` / ${s.requiredTeachers}`}</span>
                          <StaffingBadge required={s.requiredTeachers} linked={s.linkedTeachers} />
                        </div>
                      </Td>
                      <Td className="tabular">{s.assignedTeachers}</Td>
                      <Td>
                        <span className={s.covered < s.sections ? 'font-medium text-amber-700' : 'tabular'}>
                          {s.covered}/{s.sections}
                        </span>
                      </Td>
                      <Td className="tabular">{s.weeklyPeriods}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
            <Card padded={false} title={tx('أعباء المعلمين')}>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('المعلم')}</Th>
                    <Th>{tx('المواد')}</Th>
                    <Th>{tx('الشعب')}</Th>
                    <Th>{tx('الحصص (المسندة / في الجدول)')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.teachers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <Td>
                        <button className="font-medium text-brand-700 hover:underline" onClick={() => onOpen('teacher', t.id)}>
                          {t.fullName}
                        </button>
                      </Td>
                      <Td className="text-xs">{t.subjects.length ? t.subjects.map((s) => s.name).join(tx('، ')) : <Badge color="amber">{tx('بلا مواد')}</Badge>}</Td>
                      <Td className="tabular">{t.sections}</Td>
                      <Td>
                        <span className="tabular">{t.plannedPeriods} / {t.scheduledPeriods}</span>
                        {t.scheduledPeriods < t.plannedPeriods && <span className="ms-1 text-xs text-amber-700">{tx('(ناقص {0})', t.plannedPeriods - t.scheduledPeriods)}</span>}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          </div>
          <Card padded={false} title={tx('الشعب حسب الصفوف')}>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الصف')}</Th>
                  <Th>{tx('الشعب (الفعلي / المعتمد)')}</Th>
                  <Th>{tx('الشعب')}</Th>
                  <Th>{tx('الطلاب')}</Th>
                </tr>
              </thead>
              <tbody>
                {d.grades.map((g) => (
                  <tr key={g.id}>
                    <Td className="font-medium">{g.name}</Td>
                    <Td>
                      <Badge color={g.sections === g.defaultSections ? 'green' : 'amber'}>
                        {g.sections} / {g.defaultSections}
                      </Badge>
                    </Td>
                    <Td className="text-xs text-slate-500">{g.sectionNames.map((n) => tr(n)).join(tx('، ')) || '—'}</Td>
                    <Td className="tabular">{g.students}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="border-t border-slate-100 p-3 text-xs">
              <Link href="/admin/classes" className="text-brand-700 hover:underline">{tx('تعديل عدد الشعب من صفحة الصفوف والشعب ←')}</Link>
            </div>
          </Card>
        </div>
      )}
    </DataState>
  );
}

function BySection({ sectionId, teachers }: { sectionId: string; teachers: { value: string; label: string }[] }) {
  const fb = useFeedback();
  const q = useApi<SectionFull>(`/sections/${sectionId}`);
  const links = useSubjectTeacherMap();
  const [pick, setPick] = useState<Record<string, string>>({});
  const assign = async (ssId: string) => {
    try {
      await api.post('/assignments', { teacherId: pick[ssId], sectionSubjectId: ssId });
      fb.success(tx('تم إسناد المادة'));
      setPick({ ...pick, [ssId]: '' });
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const unassign = async (id: string, name: string) => {
    if (!(await fb.confirm({ title: tx('إلغاء الإسناد'), message: tx('إلغاء إسناد {0}؟ ستبقى العلامات والواجبات السابقة محفوظة.', name), danger: true, confirmText: tx('إلغاء الإسناد') }))) return;
    try {
      await api.del(`/assignments/${id}`);
      fb.success(tx('تم إلغاء الإسناد'));
      q.reload();
    } catch (e) {
      // للإسناد حصص في الجدول: نطلب تأكيداً صريحاً لحذفها معه
      if (e instanceof ApiError && e.status === 409) {
        if (!(await fb.confirm({ title: tx('للإسناد حصص في الجدول'), message: tx('{0}\nحذف الإسناد مع حصصه من الجدول؟', e.message), danger: true, confirmText: tx('حذف مع الحصص') }))) return;
        try {
          await api.del(`/assignments/${id}?removePeriods=true`);
          fb.success(tx('تم إلغاء الإسناد وحذف حصصه من الجدول'));
          q.reload();
        } catch (e2) {
          fb.error(e2);
        }
      } else fb.error(e);
    }
  };
  return (
    <DataState {...q}>
      {(s) => {
        const writable = s.year.status !== 'ARCHIVED';
        return (
          <Card padded={false} title={`${s.gradeLevel.name} — ${s.name}`}>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('المادة')}</Th>
                  <Th>{tx('الحصص')}</Th>
                  <Th>{tx('الأستاذ المسند')}</Th>
                  <Th>{tx('إسناد')}</Th>
                </tr>
              </thead>
              <tbody>
                {s.subjects.map((ss) => {
                  const qualified = links.map.get(ss.subjectId);
                  const options = teachers.filter((t) => qualified?.has(t.value) && !ss.assignments.some((a) => a.teacher.id === t.value));
                  return (
                  <tr key={ss.id}>
                    <Td className="font-medium">{ss.subject.name}</Td>
                    <Td>{ss.weeklyPeriods}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {ss.assignments.map((a) => (
                          <span key={a.id} className="inline-flex items-center gap-1 rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-800">
                            {a.teacher.user.fullName}
                            {writable && (
                              <button onClick={() => unassign(a.id, tx('{0} من {1}', a.teacher.user.fullName, ss.subject.name))} className="text-red-500" aria-label={tx('إلغاء الإسناد')}>
                                <Trash2 className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        ))}
                        {!ss.assignments.length && <Badge color="amber">{tx('غير مسندة')}</Badge>}
                      </div>
                    </Td>
                    <Td>
                      {writable &&
                        (qualified && qualified.size === 0 ? (
                          <Link href="/admin/subjects" className="text-xs text-amber-700 hover:underline">
                            {tx('لا يوجد معلمون معتمدون لهذه المادة — اربطهم من صفحة المواد')}
                          </Link>
                        ) : (
                          <div className="flex gap-1">
                            <Select
                              className="w-48"
                              value={pick[ss.id] ?? ''}
                              onChange={(e) => setPick({ ...pick, [ss.id]: e.target.value })}
                              placeholder={options.length ? tx('اختر الأستاذ') : tx('كل المعتمدين مسندون')}
                              options={options}
                            />
                            <Button size="sm" disabled={!pick[ss.id]} onClick={() => assign(ss.id)} aria-label={tx('إسناد')}>
                              <Plus className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                    </Td>
                  </tr>
                  );
                })}
              </tbody>
            </Table>
          </Card>
        );
      }}
    </DataState>
  );
}

function ByTeacher({ teacherId, teacherName }: { teacherId: string; teacherName: string }) {
  const fb = useFeedback();
  const q = useApi<AssignmentRow[]>(`/assignments${qs({ teacherId })}`);
  const mySubjects = useApi<{ id: string; name: string }[]>(`/teachers/${teacherId}/subjects`);
  const [editSubjects, setEditSubjects] = useState(false);
  const [distributing, setDistributing] = useState(false);
  const [sectionId, setSectionId] = useState('');
  const section = useApi<SectionFull>(sectionId ? `/sections/${sectionId}` : null);
  const [ssId, setSsId] = useState('');
  const allowed = useMemo(() => new Set((mySubjects.data ?? []).map((s) => s.id)), [mySubjects.data]);
  const free = useMemo(
    () => (section.data?.subjects ?? []).filter((s) => allowed.has(s.subjectId) && !s.assignments.some((a) => a.teacher.id === teacherId)),
    [section.data, teacherId, allowed],
  );
  const add = async () => {
    try {
      await api.post('/assignments', { teacherId, sectionSubjectId: ssId });
      fb.success(tx('تم الإسناد'));
      setSsId('');
      q.reload();
      section.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <div className="space-y-4">
      <Card
        title={tx('المواد المعتمدة للأستاذ')}
        actions={
          <Button size="sm" variant="secondary" onClick={() => setEditSubjects(true)}>
            <Pencil className="h-3.5 w-3.5" /> {tx('تعديل المواد')}
          </Button>
        }
      >
        <div className="flex flex-wrap gap-1">
          {(mySubjects.data ?? []).map((s) => (
            <Badge key={s.id} color="green">{s.name}</Badge>
          ))}
          {mySubjects.data && !mySubjects.data.length && <span className="text-sm text-amber-700">{tx('لم تُربط أي مادة بهذا الأستاذ بعد؛ لا يمكن إسناده قبل ربطه بمادة.')}</span>}
        </div>
      </Card>
      <Card
        title={tx('إسناد جديد')}
        actions={
          <Button size="sm" onClick={() => setDistributing(true)}>
            <ListChecks className="h-3.5 w-3.5" /> {tx('توزيع المهام (عدة صفوف وشعب ومواد)')}
          </Button>
        }
      >
        <div className="flex flex-wrap items-end gap-2">
          <SectionSelect className="w-56" value={sectionId} onChange={(v) => { setSectionId(v); setSsId(''); }} />
          <Select className="w-56" value={ssId} onChange={(e) => setSsId(e.target.value)} placeholder={sectionId && !free.length ? tx('لا مواد متاحة من مواد الأستاذ') : tx('اختر المادة')} options={free.map((s) => ({ value: s.id, label: `${s.subject.name}${s.assignments.length ? tx(' (مسندة لـ {0})', s.assignments.map((a) => a.teacher.user.fullName).join(tx('، '))) : ''}` }))} />
          <Button onClick={add} disabled={!ssId}><Plus className="h-4 w-4" /> {tx('إسناد')}</Button>
        </div>
      </Card>
      {editSubjects && <TeacherSubjectsModal teacherId={teacherId} teacherName={teacherName} onClose={() => setEditSubjects(false)} onSaved={() => { mySubjects.reload(); section.reload(); }} />}
      {distributing && (
        <TeacherAssignModal
          teacherId={teacherId}
          teacherName={teacherName}
          onClose={() => setDistributing(false)}
          onSaved={() => {
            q.reload();
            mySubjects.reload();
            section.reload();
          }}
        />
      )}
      <Card padded={false} title={tx('إسنادات المعلم في السنة الحالية')}>
        <DataState {...q}>
          {(rows) => (
            <AssignmentsTable
              rows={rows}
              showTeacher={false}
              editable
              onChanged={() => {
                q.reload();
                section.reload();
              }}
            />
          )}
        </DataState>
      </Card>
    </div>
  );
}
