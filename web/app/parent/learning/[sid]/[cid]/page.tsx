'use client';
import { use } from 'react';
import { SubjectPath } from '@/components/learning/path';

export default function Page({ params }: { params: Promise<{ sid: string; cid: string }> }) {
  return <SubjectPath {...use(params)} />;
}
