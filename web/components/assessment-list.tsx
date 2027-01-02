'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { ASSESSMENT_STATUS, ASSESSMENT_TYPES, fmtDate } from '@/lib/format';
import { AssessmentForm, SSOption, statusColor } from './assessments';
import { SectionSelect, TermSelect, sectionLabel } from './pickers';
import { Badge, Button, Card, DataState, Select, Table, Td, Th } from './ui';

interface Row {
  id: string;
  title: string;
  type: string;
  status: string;
  maxScore: number;
  weight: number;
  date: string;
  term: { name: string };
  teacher: { user: { fullName: string } } | null;
  sectionSubject: { id: string; subject: { name: string }; section: { name: string; gradeLevel: { name: string } } };
  _count: { scores: number };
}

/** قائمة التقييمات مع التصفية؛ للأستاذ (ضمن نطاقه) وللإدارة (للاعتماد) */
export function AssessmentList({ base, defaultStatus = '', options }: { base: string; defaultStatus?: string; options?: SSOption[] }) {
  const router = useRouter();
  const { can, me } = useSession();
  const [status, setStatus] = useState(defaultStatus);
  const [termId, setTermId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [ssId, setSsId] = useState('');
  const [creating, setCreating] = useState(false);
  const q = useApi<Row[]>(`/assessments${qs({ status, termId, sectionId: me.role === 'ADMIN' ? sectionId : undefined, sectionSubjectId: ssId })}`);
  const canCreate = me.role === 'TEACHER' && can('assessments.manage') && options && options.length > 0;
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <Select aria-label={tx('كل الحالات')} className="w-44" value={status} onChange={(e) => setStatus(e.target.value)} placeholder={tx('كل الحالات')} options={Object.entries(ASSESSMENT_STATUS).map(([value, label]) => ({ value, label }))} />
        <TermSelect className="w-40" value={termId} onChange={setTermId} placeholder={tx('كل الفصول')} />
        {me.role === 'ADMIN' ? (
          <SectionSelect className="w-52" value={sectionId} onChange={setSectionId} placeholder={tx('كل الصفوف')} />
        ) : (
          options && <Select aria-label={tx('كل المواد والصفوف')} className="w-64" value={ssId} onChange={(e) => setSsId(e.target.value)} placeholder={tx('كل المواد والصفوف')} options={options.map((o) => ({ value: o.id, label: o.label }))} />
        )}
        <div className="flex-1" />
        {canCreate && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> {tx('تقييم جديد')}
          </Button>
        )}
      </div>
      <DataState {...q} empty={(d) => d.length === 0}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('التقييم')}</Th>
                <Th>{tx('المادة')}</Th>
                <Th>{tx('الصف')}</Th>
                <Th>{tx('الفصل')}</Th>
                <Th>{tx('التاريخ')}</Th>
                <Th>{tx('العلامة / الوزن')}</Th>
                {me.role === 'ADMIN' && <Th>{tx('الأستاذ')}</Th>}
                <Th>{tx('المدخلة')}</Th>
                <Th>{tx('الحالة')}</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id} className="cursor-pointer hover:bg-slate-50" onClick={() => router.push(`${base}/${a.id}`)}>
                  <Td>
                    <Link href={`${base}/${a.id}`} className="font-medium text-brand-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                      {a.title}
                    </Link>
                    <div className="text-xs text-slate-400">{ASSESSMENT_TYPES[a.type] ?? a.type}</div>
                  </Td>
                  <Td>{a.sectionSubject.subject.name}</Td>
                  <Td>{sectionLabel(a.sectionSubject.section)}</Td>
                  <Td>{a.term.name}</Td>
                  <Td>{fmtDate(a.date)}</Td>
                  <Td>{a.maxScore} / {a.weight}%</Td>
                  {me.role === 'ADMIN' && <Td>{a.teacher?.user.fullName ?? '—'}</Td>}
                  <Td>{a._count.scores}</Td>
                  <Td><Badge color={statusColor(a.status)}>{ASSESSMENT_STATUS[a.status]}</Badge></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
      {creating && options && <AssessmentForm options={options} onClose={() => setCreating(false)} onSaved={(id) => router.push(`${base}/${id}`)} />}
    </Card>
  );
}
