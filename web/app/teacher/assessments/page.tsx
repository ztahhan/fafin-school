'use client';
import { tx } from '@/lib/i18n';
import { AssessmentList } from '@/components/assessment-list';
import { teachingOptions, useMyTeaching } from '@/components/teaching';
import { PageHeader } from '@/components/ui';

export default function TeacherAssessmentsPage() {
  const t = useMyTeaching();
  return (
    <div>
      <PageHeader title={tx('الاختبارات والعلامات')} subtitle={tx('أنشئ التقييمات وأدخل العلامات ثم أرسلها للإدارة لاعتمادها. لا تظهر العلامات لأولياء الأمور قبل الاعتماد.')} />
      <AssessmentList base="/teacher/assessments" options={teachingOptions(t.data)} />
    </div>
  );
}