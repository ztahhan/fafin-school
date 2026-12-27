'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { StudentQuran } from '@/components/learning/quran';
import { ChildTabs } from '@/components/pickers';
import { useSession } from '@/lib/session';
import { Empty, PageHeader } from '@/components/ui';

export default function Page() {
  const { me } = useSession();
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('أكاديمية القرآن الكريم')} subtitle={tx('الحفظ والمراجعة والتلاوة والتجويد')} />
      <ChildTabs value={child} onChange={setChild} />
      {!me.children.length && <Empty text={tx('لا يوجد أبناء مرتبطون بحسابك. تواصل مع الإدارة.')} />}
      {child && <StudentQuran key={child} studentId={child} />}
    </div>
  );
}
