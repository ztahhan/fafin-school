'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { StudentLearning } from '@/components/learning/student';
import { ChildTabs } from '@/components/pickers';
import { useSession } from '@/lib/session';
import { Empty, PageHeader } from '@/components/ui';

export default function Page() {
  const { me } = useSession();
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('التعلّم')} subtitle={tx('مستوى طفلك في كل مادة ودروسه ونتائجه')} />
      <ChildTabs value={child} onChange={setChild} />
      {!me.children.length && <Empty text={tx('لا يوجد أبناء مرتبطون بحسابك. تواصل مع الإدارة.')} />}
      {child && <StudentLearning key={child} studentId={child} />}
    </div>
  );
}
