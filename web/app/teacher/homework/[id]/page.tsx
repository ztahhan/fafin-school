'use client';
import { use } from 'react';
import { HomeworkDetail } from '@/components/homework';
import { teachingOptions, useMyTeaching } from '@/components/teaching';

export default function TeacherHomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const t = useMyTeaching();
  return <HomeworkDetail id={id} backHref="/teacher/homework" options={teachingOptions(t.data)} />;
}