'use client';
import { use } from 'react';
import { AssessmentEditor } from '@/components/assessments';

export default function AdminAssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AssessmentEditor id={id} backHref="/admin/grades" />;
}