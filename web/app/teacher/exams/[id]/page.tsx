'use client';
import { use } from 'react';
import { ExamPage } from '@/components/exams';
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <ExamPage id={use(params).id} />;
}
