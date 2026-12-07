'use client';
import { HomeworkList } from '@/components/homework';
import { teachingOptions, useMyTeaching } from '@/components/teaching';

export default function TeacherHomeworkPage() {
  const t = useMyTeaching();
  return <HomeworkList base="/teacher/homework" options={teachingOptions(t.data)} />;
}