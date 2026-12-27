'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { useApi } from '@/lib/hooks';
import { SectionSelect } from '../pickers';
import { Card, Field, PageHeader, Select } from '../ui';
import { Curriculum } from './curriculum';
import { GroupLearning } from './student';

/** تقدّم الطلاب حسب المستوى في كل مادة */
export function GroupPage() {
  const cs = useApi<Curriculum[]>('/curriculum/curricula');
  const [section, setSection] = useState('');
  const [picked, setCurriculum] = useState('');
  const list = (cs.data ?? []).filter((c) => c.status === 'ACTIVE').sort((a, b) => Number(b.canEdit) - Number(a.canEdit));
  const curriculum = picked || list[0]?.id || '';
  return (
    <div className="space-y-4">
      <PageHeader title={tx('تقدّم الطلاب')} subtitle={tx('مستوى كل طالب وتقدمه في المادة. افتح الطالب لتحديد مستواه أو تقييمه.')} />
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('المستوى')}><SectionSelect value={section} onChange={setSection} /></Field>
          <Field label={tx('المادة')}><Select value={curriculum} onChange={(e) => setCurriculum(e.target.value)} options={list.map((c) => ({ value: c.id, label: tr(c.title) }))} /></Field>
        </div>
      </Card>
      <GroupLearning sectionId={section} curriculumId={curriculum} />
    </div>
  );
}
