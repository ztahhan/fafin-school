'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { FileSignature, ListChecks, Plus } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDateTime } from '@/lib/format';
import { TeacherForm, TeacherRow } from '@/components/teacher-form';
import { TeacherAssignModal } from '@/components/teacher-assign';
import { Badge, Button, Card, Checkbox, DataState, LinkButton, PageHeader, SearchInput, Table, Td, Th } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

export default function TeachersPage() {
  const { can } = useSession();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const ds = useDebounced(search);
  const q = useApi<TeacherRow[]>(`/teachers${qs({ search: ds, archived: archived ? 'true' : undefined })}`);
  const [creating, setCreating] = useState(false);
  const [assigning, setAssigning] = useState<TeacherRow | null>(null);
  const canAssign = can('assignments.manage'), contracts = can('contracts.manage');
  return (
    <div>
      <PageHeader
        title={tx('إدارة الأساتذة')}
        subtitle={tx('أضف المعلم أولاً، ثم وزّع عليه المواد والصفوف من زر «توزيع المهام»')}
        actions={
          can('teachers.manage') && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> {tx('أستاذ جديد')}
            </Button>
          )
        }
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={setSearch} className="w-72" />
          <Checkbox label={tx('عرض المؤرشفين')} checked={archived} onChange={setArchived} />
        </div>
        <DataState {...q} empty={(d) => d.length === 0}>
          {(rows) => (
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الأستاذ')}</Th>
                  <Th>{tx('اسم المستخدم')}</Th>
                  <Th>{tx('الاختصاص')}</Th>
                  <Th>{tx('المواد المسندة (السنة الحالية)')}</Th>
                  <Th>{tx('آخر دخول')}</Th>
                  <Th>{tx('الحساب')}</Th>
                  {canAssign && <Th />}
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <Td>
                      <Link href={`/admin/teachers/${t.id}`} className="font-medium text-brand-700 hover:underline">
                        {t.user.fullName}
                      </Link>
                      {t.employeeNumber && <div className="text-xs text-slate-400">{t.employeeNumber}</div>}
                      {contracts && !t.archivedAt && <LinkButton size="sm" className="mt-1.5" href={`/admin/contracts?new=${t.id}`}><FileSignature className="h-3.5 w-3.5" /> {tx('إنشاء عقد')}</LinkButton>}
                    </Td>
                    <Td className="text-slate-500" >
                      <span dir="ltr">{t.user.username}</span>
                    </Td>
                    <Td>{t.specialization ?? '—'}</Td>
                    <Td>
                      <div className="flex max-w-md flex-wrap gap-1">
                        {t.assignments.slice(0, 6).map((a) => (
                          <span key={a.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px]">
                            {a.sectionSubject.subject.name} · {sectionLabel(a.sectionSubject.section)}
                          </span>
                        ))}
                        {t.assignments.length > 6 && <span className="text-xs text-slate-400">+{t.assignments.length - 6}</span>}
                        {t.assignments.length === 0 && <span className="text-xs text-slate-400">{tx('لا يوجد')}</span>}
                      </div>
                    </Td>
                    <Td className="text-xs text-slate-500">{fmtDateTime(t.user.lastLoginAt)}</Td>
                    <Td>{t.archivedAt ? <Badge>{tx('مؤرشف')}</Badge> : t.user.isActive ? <Badge color="green">{tx('فعّال')}</Badge> : <Badge color="red">{tx('موقوف')}</Badge>}</Td>
                    {canAssign && (
                      <Td>
                        {!t.archivedAt && (
                          <Button size="sm" variant="secondary" onClick={() => setAssigning(t)}>
                            <ListChecks className="h-3.5 w-3.5" /> {tx('توزيع المهام')}
                          </Button>
                        )}
                      </Td>
                    )}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      {creating && <TeacherForm onClose={() => setCreating(false)} onSaved={q.reload} />}
      {assigning && <TeacherAssignModal teacherId={assigning.id} teacherName={assigning.user.fullName} onClose={() => setAssigning(null)} onSaved={q.reload} />}
    </div>
  );
}
