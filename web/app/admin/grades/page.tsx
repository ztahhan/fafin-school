'use client';
import { tx } from '@/lib/i18n';
import { AssessmentList } from '@/components/assessment-list';
import { PageHeader } from '@/components/ui';

export default function AdminGradesPage() {
  return (
    <div>
      <PageHeader title={tx('العلامات والاعتماد')} subtitle={tx('راجع التقييمات المرسلة من الأساتذة واعتمدها لتظهر لأولياء الأمور، أو أعدها للتعديل مع ملاحظة')} />
      <AssessmentList base="/admin/grades" defaultStatus="SUBMITTED" />
    </div>
  );
}