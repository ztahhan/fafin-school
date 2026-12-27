'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { GENDER_LABELS, STUDENT_STATUS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { SectionSelect, sectionLabel } from '@/components/pickers';
import { StudentForm } from '@/components/student-form';
import { Badge, Button, Card, Checkbox, DataState, Field, Modal, PageHeader, Pagination, SearchInput, Select, Table, Td, Th } from '@/components/ui';

interface Row {
  id: string;
  studentNumber: string;
  fullName: string;
  gender: string;
  status: string;
  section: { id: string; name: string; gradeLevel: { name: string } } | null;
  guardians: { relation: string; guardian: { id: string; user: { fullName: string; phone: string | null } } }[];
}

function StudentsInner() {
  const params = useSearchParams();
  const { can } = useSession();
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const [gradeLevelId, setGradeLevelId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [unassigned, setUnassigned] = useState(params.get('unassigned') === 'true');
  const [page, setPage] = useState(1);
  const grades = useApi<{ id: string; name: string }[]>('/grade-levels');
  const q = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/students${qs({ search: ds, gradeLevelId, sectionId, status, unassigned: unassigned ? 'true' : undefined, page, pageSize: 25 })}`);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [moving, setMoving] = useState(false);
  const [target, setTarget] = useState('');

  useEffect(() => setPage(1), [ds, gradeLevelId, sectionId, status, unassigned]);

  const enroll = async () => {
    try {
      const r = await api.post<{ message: string }>('/enrollments', { studentIds: selected, sectionId: target });
      fb.success(r.message);
      setMoving(false);
      setSelected([]);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('إدارة الطلاب')}
        subtitle={tx('إضافة الطلاب وتعديلهم وأرشفتهم وتسجيلهم في الشعب')}
        actions={
          <>
            {selected.length > 0 && can('students.manage') && (
              <Button variant="secondary" onClick={() => setMoving(true)}>
                <ArrowLeftRight className="h-4 w-4" /> {tx('تسجيل/نقل {0} طالب إلى شعبة', selected.length)}
              </Button>
            )}
            {can('students.manage') && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="h-4 w-4" /> {tx('طالب جديد')}
              </Button>
            )}
          </>
        }
      />
      <Card padded={false}>
        <div className="grid gap-2 border-b border-slate-100 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <SearchInput value={search} onChange={setSearch} placeholder={tx('بحث بالاسم أو الرقم…')} className="lg:col-span-2" />
          <Select value={gradeLevelId} onChange={(e) => { setGradeLevelId(e.target.value); setSectionId(''); }} placeholder={tx('كل الصفوف')} options={(grades.data ?? []).map((g) => ({ value: g.id, label: g.name }))} />
          <SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل الشعب')} />
          <Select value={status} onChange={(e) => setStatus(e.target.value)} options={[{ value: '', label: tx('كل الحالات') }, ...Object.entries(STUDENT_STATUS).map(([value, label]) => ({ value, label }))]} />
          <Checkbox label={tx('غير مسجلين في شعبة هذه السنة')} checked={unassigned} onChange={setUnassigned} />
        </div>
        <DataState {...q} empty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th className="w-10">
                      <input type="checkbox" checked={d.items.length > 0 && d.items.every((r) => selected.includes(r.id))} onChange={(e) => setSelected(e.target.checked ? [...new Set([...selected, ...d.items.map((r) => r.id)])] : selected.filter((id) => !d.items.some((r) => r.id === id)))} aria-label={tx('تحديد الكل')} />
                    </Th>
                    <Th>{tx('رقم الطالب')}</Th>
                    <Th>{tx('الاسم')}</Th>
                    <Th>{tx('الجنس')}</Th>
                    <Th>{tx('الصف والشعبة')}</Th>
                    <Th>{tx('ولي الأمر')}</Th>
                    <Th>{tx('الحالة')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <Td>
                        <input type="checkbox" checked={selected.includes(s.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, s.id] : selected.filter((x) => x !== s.id))} aria-label={tx('تحديد')} />
                      </Td>
                      <Td className="tabular text-slate-500">{s.studentNumber}</Td>
                      <Td>
                        <Link href={`/admin/students/${s.id}`} className="font-medium text-brand-700 hover:underline">
                          {s.fullName}
                        </Link>
                      </Td>
                      <Td>{GENDER_LABELS[s.gender]}</Td>
                      <Td>{s.section ? sectionLabel(s.section) : <Badge color="red">{tx('غير مسجل')}</Badge>}</Td>
                      <Td className="text-slate-600">{s.guardians.map((g) => g.guardian.user.fullName).join(tx('، ')) || <span className="text-slate-400">—</span>}</Td>
                      <Td>
                        <Badge color={s.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[s.status]}</Badge>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
            </>
          )}
        </DataState>
      </Card>
      {creating && <StudentForm onClose={() => setCreating(false)} onSaved={() => q.reload()} />}
      <Modal
        open={moving}
        onClose={() => setMoving(false)}
        title={tx('تسجيل الطلاب في شعبة')}
        size="sm"
        footer={
          <>
            <Button onClick={enroll} disabled={!target}>
              {tx('تأكيد')}
            </Button>
            <Button variant="secondary" onClick={() => setMoving(false)}>
              {tx('إلغاء')}
            </Button>
          </>
        }
      >
        <p className="mb-3 text-sm text-slate-600">{tx('سيتم تسجيل {0} طالب في الشعبة المختارة للسنة الحالية. إن كان الطالب مسجلاً في شعبة أخرى هذه السنة فسيُنقل إليها مع بقاء علاماته محفوظة.', selected.length)}</p>
        <Field label={tx('الشعبة')}>
          <SectionSelect value={target} onChange={setTarget} />
        </Field>
      </Modal>
    </div>
  );
}

export default function StudentsPage() {
  return (
    <Suspense>
      <StudentsInner />
    </Suspense>
  );
}
