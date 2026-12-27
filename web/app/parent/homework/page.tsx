'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { ParentHomeworkList } from '@/components/student';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentHomeworkPage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('الواجبات')} subtitle={tx('الواجبات المطلوبة ومواعيد تسليمها')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <ParentHomeworkList studentId={child} />}
    </div>
  );
}
