'use client';
import { use } from 'react';
import { QuizPage } from '@/components/learning/path';

export default function Page({ params }: { params: Promise<{ sid: string; id: string }> }) {
  return <QuizPage {...use(params)} />;
}
