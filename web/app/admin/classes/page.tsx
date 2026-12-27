'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { Pencil, Settings2, Users } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { groupLabel, useYears } from '@/components/pickers';
import { SectionEdit, SectionForm } from '@/components/section-form';
import { Badge, Button, Card, DataState, LinkButton, PageHeader, Select } from '@/components/ui';

interface Level {
  id: string;
  number: number;
  name: string;
  stage: string;
  stageLabel: string;
  age: number | null;
  subjects: { subjectId: string }[];
  sections: { id: string; name: string; capacity: number; room: string | null; homeroomTeacherId: string | null; homeroomTeacher: { user: { fullName: string } } | null; _count: { enrollments: number } }[];
}

/** المراحل العمرية ومستوياتها: طلاب كل مستوى ومشرفه وقاعته في السنة الدراسية */
export default function LevelsPage() {
  const { can } = useSession();
  const years = useYears();
  const [yearId, setYearId] = useState('');
  const [form, setForm] = useState<SectionEdit | null>(null);
  const activeYear = years.data?.find((y) => (yearId ? y.id === yearId : y.isCurrent));
  const q = useApi<Level[]>(`/grade-levels${qs({ yearId: activeYear?.id })}`);
  const archived = activeYear?.status === 'ARCHIVED';
  const manage = can('classes.manage') && !archived;
  return (
    <div>
      <PageHeader
        title={tx('المراحل والمستويات')}
        subtitle={tx('يُوزَّع الطلاب حسب العمر على ثلاث مراحل وتسعة مستويات')}
        actions={
          <>
            <Select className="w-44" value={activeYear?.id ?? ''} onChange={(e) => setYearId(e.target.value)} options={(years.data ?? []).map((y) => ({ value: y.id, label: `${y.name}${y.status === 'ARCHIVED' ? tx(' (مؤرشفة)') : ''}` }))} />
            {can('curriculum.manage') && (
              <LinkButton variant="secondary" href="/admin/curriculum">
                <Settings2 className="h-4 w-4" /> {tx('تعديل المراحل والأعمار')}
              </LinkButton>
            )}
          </>
        }
      />
      {archived && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('هذه السنة مؤرشفة: البيانات متاحة للعرض فقط.')}</div>}
      <DataState {...q}>
        {(levels) => (
          <div className="space-y-6">
            {[...new Set(levels.map((l) => l.stage))].map((stage) => {
              const own = levels.filter((l) => l.stage === stage);
              return (
                <section key={stage}>
                  <h2 className="mb-3 text-lg font-bold text-slate-700">{tx('مرحلة {0}', own[0].stageLabel)}</h2>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {own.map((l) => (
                      <Card
                        key={l.id}
                        title={
                          <span className="flex flex-wrap items-center gap-2">
                            {l.name} {l.age != null && <Badge color="brand">{tx('عمر {0}', l.age)}</Badge>}
                          </span>
                        }
                      >
                        {!l.sections.length && <p className="text-sm text-slate-500">{tx('لم يكن هذا المستوى مستخدماً في هذه السنة')}</p>}
                        <ul className="divide-y divide-slate-100">
                          {l.sections.map((s) => (
                            <li key={s.id} className="flex items-center gap-3 py-1">
                              <div className="min-w-0 flex-1 text-sm">
                                <Link href={`/admin/classes/${s.id}`} className="flex items-center gap-1.5 font-medium text-brand-700 hover:underline">
                                  <Users className="h-4 w-4" /> {s.name && `${groupLabel(s.name)} · `}{tx('عدد الطلاب: {0}', s._count.enrollments)}
                                </Link>
                                <div className="mt-1 text-xs text-slate-500">
                                  {tx('المشرف: {0}', s.homeroomTeacher?.user.fullName ?? tx('غير محدد'))}
                                  {s.room && tx(' · القاعة {0}', s.room)}
                                </div>
                              </div>
                              {manage && (
                                <Button size="sm" variant="ghost" onClick={() => setForm(s)} aria-label={tx('تعديل المشرف والقاعة')} title={tx('تعديل المشرف والقاعة')}>
                                  <Pencil className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </li>
                          ))}
                        </ul>
                        <p className="mt-2 text-xs text-slate-500">{tx('عدد المواد: {0}', l.subjects.length)}</p>
                      </Card>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </DataState>
      {form && <SectionForm initial={form} onClose={() => setForm(null)} onSaved={q.reload} />}
    </div>
  );
}
