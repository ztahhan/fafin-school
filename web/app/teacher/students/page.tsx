'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { GENDER_LABELS } from '@/lib/format';
import { SectionSelect, sectionLabel } from '@/components/pickers';
import { Card, DataState, Loading, PageHeader, Pagination, SearchInput, Table, Td, Th } from '@/components/ui';

interface Row {
  id: string;
  fullName: string;
  studentNumber: string;
  gender: string;
  section: { name: string; gradeLevel: { name: string } } | null;
}

export default function TeacherStudentsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Students />
    </Suspense>
  );
}

function Students() {
  const params = useSearchParams();
  const [sectionId, setSectionId] = useState(params.get('section') ?? '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const q = useApi<{ items: Row[]; total: number; page: number; pageSize: number }>(`/students${qs({ sectionId, search: ds, page, pageSize: 50 })}`);
  return (
    <div>
      <PageHeader title={tx('طلابي')} subtitle={tx('طلاب المستويات التي تدرّسها فقط')} />
      <Card padded={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SectionSelect className="w-56" value={sectionId} onChange={(v) => { setSectionId(v); setPage(1); }} placeholder={tx('كل مستوياتي')} />
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} className="w-64" />
        </div>
        <DataState {...q} empty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('الطالب')}</Th>
                    <Th>{tx('الرقم')}</Th>
                    <Th>{tx('الجنس')}</Th>
                    <Th>{tx('المستوى')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <Td>
                        <Link href={`/teacher/students/${s.id}`} className="font-medium text-brand-700 hover:underline">{s.fullName}</Link>
                      </Td>
                      <Td>{s.studentNumber}</Td>
                      <Td>{GENDER_LABELS[s.gender]}</Td>
                      <Td>{s.section ? `${sectionLabel(s.section)}` : '—'}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
            </>
          )}
        </DataState>
      </Card>
    </div>
  );
}
