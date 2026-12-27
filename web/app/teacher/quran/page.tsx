'use client';
import { tx } from '@/lib/i18n';
import { RecitationQueue } from '@/components/learning/quran';
import { PageHeader } from '@/components/ui';

export default function Page() {
  return (
    <div>
      <PageHeader title={tx('تلاوات الطلاب')} subtitle={tx('التلاوات تصل إلى معلم القرآن وحده. افتح ملف الطالب لتسجيل الحفظ والمراجعة والخطة.')} />
      <RecitationQueue />
    </div>
  );
}
