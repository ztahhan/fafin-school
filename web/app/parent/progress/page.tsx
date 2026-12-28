'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { StudentAnalytics } from '@/components/analytics';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';
export default function Page() {
  const [child, setChild] = useState('');
  return <div><PageHeader title={tx('تقرير التقدّم')} /><div className="no-print"><ChildTabs value={child} onChange={setChild} /></div>{child && <StudentAnalytics key={child} id={child} />}</div>;
}
