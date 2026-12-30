'use client';
import { tx } from '@/lib/i18n';
import { ContractsView } from '@/components/contracts';
import { PageHeader } from '@/components/ui';

export default function MyContractsPage() {
  return (
    <div>
      <PageHeader title={tx('عقودي')} subtitle={tx('عقودك مع المنصة وشروطها ونسخها')} />
      <ContractsView />
    </div>
  );
}
