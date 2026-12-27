'use client';
import { use } from 'react';
import { CurriculumUnits } from '@/components/learning/curriculum';

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CurriculumUnits id={id} />;
}
