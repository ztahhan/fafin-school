'use client';
import { useState } from 'react';
import { tx } from '@/lib/i18n';
import { DesignStudio } from '@/components/design-studio';
import { AchievementsAdmin, AwardsAdmin } from '@/components/rewards';
import { PageHeader, Tabs } from '@/components/ui';

export default function RewardsPage() {
  const [tab, setTab] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')) ?? 'list');
  return (
    <div className="space-y-4">
      <PageHeader title={tx('المكافآت والتصاميم')} subtitle={tx('الإنجازات التي ينالها الطلاب، وتصاميمها وتصاميم الشهادات')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'list', label: tx('الإنجازات') }, { value: 'awards', label: tx('المنح والاعتماد') }, { value: 'studio', label: tx('استوديو التصميم') }]} />
      {tab === 'studio' ? <DesignStudio /> : tab === 'awards' ? <AwardsAdmin /> : <AchievementsAdmin />}
    </div>
  );
}
