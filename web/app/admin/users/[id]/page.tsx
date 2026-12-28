'use client';
import { useParams } from 'next/navigation';
import { UserDetail } from '@/components/user-detail';

export default function Page() {
  return <UserDetail id={useParams<{ id: string }>().id} />;
}
