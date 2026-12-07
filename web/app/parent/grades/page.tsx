'use client';
import { useState } from 'react';
import { StudentGrades } from '@/components/student';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentGradesPage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title="العلامات والمعدلات" subtitle="العلامات المعتمدة من الإدارة فقط، مع المعدلات والترتيب" />
      <ChildTabs value={child} onChange={setChild} />
      {child && <StudentGrades studentId={child} />}
    </div>
  );
}
