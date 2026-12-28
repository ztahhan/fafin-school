'use client';
import { tx } from '@/lib/i18n';
import { PlatformAnalytics } from '@/components/analytics';
import { PageHeader } from '@/components/ui';
export default function Page() {
  return <div><PageHeader title={tx('التحليلات')} subtitle={tx('كل رقم من السجلات الفعلية، والشرطة تعني أنه لا بيانات بعد')} /><PlatformAnalytics /></div>;
}
