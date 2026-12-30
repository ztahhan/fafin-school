'use client';
import { Suspense, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { tx } from '@/lib/i18n';
import { ContractsView } from '@/components/contracts';
import { Loading, PageHeader } from '@/components/ui';

export default function ContractsPage() {
  return (
    <div>
      <PageHeader title={tx('عقود المعلمين')} subtitle={tx('تفعيل العقد يضبط أجر المعلم في الرواتب، وتصلك تنبيهات قبل انتهائه')} />
      <Suspense fallback={<Loading />}><Contracts /></Suspense>
    </div>
  );
}

/** ?new=معلم يفتح عقداً جديداً مملوءاً من ملفه، و?open=عقد يفتح العقد */
function Contracts() {
  const p = useSearchParams(), router = useRouter(), clear = useCallback(() => router.replace('/admin/contracts'), [router]);
  return <ContractsView manage teacher={p.get('new')} openId={p.get('open')} onParams={clear} />;
}
