'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { StudentGrades } from '@/components/student';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentGradesPage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('العلامات والمعدلات')} subtitle={tx('العلامات المعتمدة من الإدارة فقط، مع المعدلات والترتيب')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <StudentGrades studentId={child} />}
    </div>
  );
}
