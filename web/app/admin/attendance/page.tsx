'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AttendancePage } from '@/components/attendance-page';
import { Loading } from '@/components/ui';
import { isoDate } from '@/lib/format';

export default function AdminAttendancePage() {
  return <Suspense fallback={<Loading />}><Inner /></Suspense>;
}
/** يفتح حصة بعينها عند القدوم من صفحتها */
function Inner() {
  const p = useSearchParams(), sectionId = p.get('section');
  return <AttendancePage initial={sectionId ? { sectionId, date: p.get('date') ?? isoDate(), periodNo: Number(p.get('period') ?? 1) } : undefined} />;
}
