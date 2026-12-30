'use client';
import { tx } from '@/lib/i18n';
import { ContractsView } from '@/components/contracts';
import { PageHeader } from '@/components/ui';

export default function ContractsPage() {
  return (
    <div>
      <PageHeader title={tx('عقود المعلمين')} subtitle={tx('تفعيل العقد يضبط أجر المعلم في الرواتب، وتصلك تنبيهات قبل انتهائه')} />
      <ContractsView manage />
    </div>
  );
}
