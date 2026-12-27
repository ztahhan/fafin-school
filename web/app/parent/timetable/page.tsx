'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { ChildTimetable } from '@/components/student-profile';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentTimetablePage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('الجدول الدراسي')} subtitle={tx('الجدول الأسبوعي لمستوى ابنك')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <ChildTimetable studentId={child} />}
    </div>
  );
}
