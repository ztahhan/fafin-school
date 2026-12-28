'use client';
import { useState } from 'react';
import { tx } from '@/lib/i18n';
import { ChildTabs } from '@/components/pickers';
import { AchievementGallery } from '@/components/rewards';
import { PageHeader } from '@/components/ui';

export default function ParentAchievements() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('إنجازات أبنائي')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <AchievementGallery key={child} studentId={child} />}
    </div>
  );
}
