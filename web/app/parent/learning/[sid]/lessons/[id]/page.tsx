'use client';
import { use } from 'react';
import { LessonPage } from '@/components/learning/path';

export default function Page({ params }: { params: Promise<{ sid: string; id: string }> }) {
  return <LessonPage {...use(params)} />;
}
