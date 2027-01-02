'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { BookOpen, Layers, Users } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { sectionLabel } from '@/components/pickers';
import { useTeacherOptions } from '@/components/section-form';
import { StaffingBadge } from '@/components/staffing';
import { AssignmentRow, AssignmentsTable, AssignOptions, stagesOf } from '@/components/teacher-assign';
import { Badge, Button, Card, DataState, Loading, PageHeader, SearchInput, Select, StatCard, Table, Tabs, Td, Th } from '@/components/ui';

interface Staffing {
  totals: { gradeLevels: number; sections: number; subjects: number; teachers: number; sectionSubjects: number; uncovered: number; subjectsShort: number; teachersWithoutSubjects: number };
  grades: { id: string; name: string; sectionId: string | null; students: number }[];
  subjects: { id: string; name: string; code: string; requiredTeachers: number | null; sections: number; covered: number; weeklyPeriods: number; linkedTeachers: number; assignedTeachers: number; shortage: number }[];
  teachers: { id: string; fullName: string; subjects: { id: string; name: string }[]; assignments: number; sections: number; plannedPeriods: number; scheduledPeriods: number }[];
}
export default function AssignmentsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Assignments />
    </Suspense>
  );
}

function Assignments() {
  const params = useSearchParams();
  const router = useRouter();
  // روابط قديمة محفوظة: الإسناد حسب الصف أو المعلم صار في صفحة كل منهما
  const section = params.get('section'), teacher = params.get('teacher');
  const moved = section ? `/admin/classes/${section}` : teacher ? `/admin/teachers/${teacher}` : null;
  useEffect(() => { if (moved) router.replace(moved); }, [moved, router]);
  const [tab, setTab] = useState('summary');
  const teachers = useTeacherOptions();
  if (moved) return <Loading />;
  return (
    <div>
      <PageHeader title={tx('توزيع المعلمين وإسناد المهام')} subtitle={tx('نظرة عامة على التوزيع. للإسناد افتح المعلم أو الصف من الجداول')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'summary', label: tx('ملخص التوزيع') }, { value: 'all', label: tx('كل الإسنادات (بحث وتصفية)') }]} />
      <div className="mt-4">{tab === 'summary' ? <Summary /> : <AllAssignments teachers={teachers} />}</div>
    </div>
  );
}

/** كل الإسنادات مع التصفية حسب المرحلة والصف والمادة والمعلم والبحث */
function AllAssignments({ teachers }: { teachers: { value: string; label: string }[] }) {
  const opts = useApi<AssignOptions>('/assignment-options');
  const subjects = useApi<{ id: string; name: string }[]>('/subjects');
  const [stage, setStage] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const q = useApi<AssignmentRow[]>(
    `/assignments${qs({ stage: stage || undefined, sectionId: sectionId || undefined, subjectId: subjectId || undefined, teacherId: teacherId || undefined, search: ds || undefined })}`,
  );
  const grades = (opts.data?.grades ?? []).filter((g) => !stage || g.stage === stage);
  const filtered = !!(stage || sectionId || subjectId || teacherId || ds);
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <Select aria-label={tx('كل المراحل')} className="w-36" value={stage} onChange={(e) => { setStage(e.target.value); setSectionId(''); }} placeholder={tx('كل المراحل')} options={stagesOf(opts.data?.grades ?? [])} />
        <Select aria-label={tx('كل الصفوف')} className="w-56" value={sectionId} onChange={(e) => setSectionId(e.target.value)} placeholder={tx('كل الصفوف')} options={grades.flatMap((g) => g.sections.map((s) => ({ value: s.id, label: sectionLabel({ name: s.name, gradeLevel: g }) })))} />
        <Select aria-label={tx('كل المواد')} className="w-40" value={subjectId} onChange={(e) => setSubjectId(e.target.value)} placeholder={tx('كل المواد')} options={(subjects.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
        <Select aria-label={tx('كل المعلمين')} className="w-48" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('كل المعلمين')} options={teachers} />
        <SearchInput value={search} onChange={setSearch} className="w-56" placeholder={tx('بحث باسم المعلم أو المادة')} />
        {filtered && (
          <Button size="sm" variant="ghost" onClick={() => { setStage(''); setSectionId(''); setSubjectId(''); setTeacherId(''); setSearch(''); }}>
            {tx('مسح التصفية')}
          </Button>
        )}
        {q.data && <span className="ms-auto text-xs text-slate-500">{tx('{0} إسناد', q.data.length)}</span>}
      </div>
      <DataState {...q}>{(rows) => <AssignmentsTable rows={rows} editable onChanged={q.reload} />}</DataState>
    </Card>
  );
}

/** ملخص توزيع الصفوف والمواد والمعلمين في السنة الحالية */
function Summary() {
  const q = useApi<Staffing>('/staffing');
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label={tx('الصفوف')} value={d.totals.gradeLevels} icon={<Layers />} color="green" href="/admin/classes" />
            <StatCard label={tx('المواد')} value={d.totals.subjects} icon={<BookOpen />} color="blue" hint={d.totals.subjectsShort ? tx('{0} مادة ينقصها معلمون', d.totals.subjectsShort) : tx('لا نقص في المعلمين')} href="/admin/subjects" />
            <StatCard label={tx('المعلمون')} value={d.totals.teachers} icon={<Users />} color="purple" hint={d.totals.teachersWithoutSubjects ? tx('{0} بلا مواد مرتبطة', d.totals.teachersWithoutSubjects) : tx('جميعهم مرتبطون بمواد')} href="/admin/teachers" />
            <StatCard label={tx('مواد في الصفوف بلا معلم')} value={d.totals.uncovered} icon={<Users />} color={d.totals.uncovered ? 'red' : 'green'} hint={tx('من {0} مادة مقررة في الصفوف', d.totals.sectionSubjects)} />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <Card padded={false} title={tx('المواد والمعلمون')}>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('المادة')}</Th>
                    <Th>{tx('المعلمون (مرتبط / مطلوب)')}</Th>
                    <Th>{tx('المسندون')}</Th>
                    <Th>{tx('الصفوف المسندة')}</Th>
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
                    <Th>{tx('الصفوف')}</Th>
                    <Th>{tx('الحصص (المسندة / في الجدول)')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.teachers.map((t) => (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <Td>
                        <Link href={`/admin/teachers/${t.id}`} className="font-medium text-brand-700 hover:underline">
                          {t.fullName}
                        </Link>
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
          <Card padded={false} title={tx('الطلاب حسب الصفوف')}>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الصف')}</Th>
                  <Th>{tx('الطلاب')}</Th>
                </tr>
              </thead>
              <tbody>
                {d.grades.map((g) => (
                  <tr key={g.id}>
                    <Td className="font-medium">{g.sectionId ? <Link href={`/admin/classes/${g.sectionId}`} className="text-brand-700 hover:underline">{g.name}</Link> : g.name}</Td>
                    <Td className="tabular">{g.students}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="border-t border-slate-100 p-3 text-xs">
              <Link href="/admin/classes" className="text-brand-700 hover:underline">{tx('فتح صفحة المراحل والصفوف ←')}</Link>
            </div>
          </Card>
        </div>
      )}
    </DataState>
  );
}
