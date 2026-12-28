'use client';
import { tx } from '@/lib/i18n';
import { TeacherAnalytics } from '@/components/analytics';
import { PageHeader } from '@/components/ui';
export default function Page() {
  return <div><PageHeader title={tx('مؤشرات عملي')} /><TeacherAnalytics /></div>;
}
