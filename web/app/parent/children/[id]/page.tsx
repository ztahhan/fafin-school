'use client';
import { use } from 'react';
import { StudentProfile } from '@/components/student-profile';

export default function ParentChildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <StudentProfile id={id} back="/parent/children" />;
}