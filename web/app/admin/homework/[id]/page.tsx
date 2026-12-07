'use client';
import { use } from 'react';
import { HomeworkDetail } from '@/components/homework';

export default function AdminHomeworkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <HomeworkDetail id={id} backHref="/admin/homework" />;
}