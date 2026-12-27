'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { StudentAttendance } from '@/components/student';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentAttendancePage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('الحضور والغياب')} subtitle={tx('سجل حضور ابنك حسب الحصص')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <StudentAttendance studentId={child} />}
    </div>
  );
}
