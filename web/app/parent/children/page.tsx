'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useApi } from '@/lib/hooks';
import { GENDER_LABELS, fmtDate } from '@/lib/format';
import { Card, DataState, Empty, PageHeader } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

interface Child {
  id: string;
  fullName: string;
  studentNumber: string;
  gender: string;
  birthDate: string | null;
  relation: string;
  section: { name: string; gradeLevel: { name: string }; homeroomTeacher: { user: { fullName: string } } | null } | null;
}

export default function ParentChildrenPage() {
  const q = useApi<Child[]>('/my/children');
  return (
    <div>
      <PageHeader title={tx('أبنائي')} subtitle={tx('الأبناء المرتبطون بحسابك')} />
      <DataState {...q}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty text={tx('لا يوجد أبناء مرتبطون بحسابك')} />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {rows.map((c) => (
                <Link key={c.id} href={`/parent/children/${c.id}`}>
                  <Card className="transition hover:border-brand-300 hover:shadow">
                    <div className="text-lg font-bold text-slate-800">{c.fullName}</div>
                    <dl className="mt-2 grid grid-cols-2 gap-1 text-sm">
                      <dt className="text-slate-500">{tx('رقم الطالب')}</dt>
                      <dd>{c.studentNumber}</dd>
                      <dt className="text-slate-500">{tx('المستوى')}</dt>
                      <dd>{c.section ? `${sectionLabel(c.section)}` : '—'}</dd>
                      <dt className="text-slate-500">{tx('مشرف المستوى')}</dt>
                      <dd>{c.section?.homeroomTeacher?.user.fullName ?? '—'}</dd>
                      <dt className="text-slate-500">{tx('الجنس')}</dt>
                      <dd>{GENDER_LABELS[c.gender]}</dd>
                      <dt className="text-slate-500">{tx('تاريخ الميلاد')}</dt>
                      <dd>{fmtDate(c.birthDate)}</dd>
                      <dt className="text-slate-500">{tx('صلة القرابة')}</dt>
                      <dd>{c.relation}</dd>
                    </dl>
                  </Card>
                </Link>
              ))}
            </div>
          )
        }
      </DataState>
    </div>
  );
}