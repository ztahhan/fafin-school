'use client';
import { use } from 'react';
import { QuizEditor } from '@/components/learning/editors';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <QuizEditor id={id} />;
}
