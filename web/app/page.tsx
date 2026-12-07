'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { homeFor, Me } from '@/lib/session';
import { Loading } from '@/components/ui';

export default function Home() {
  const router = useRouter();
  useEffect(() => {
    api
      .get<Me>('/auth/me')
      .then((m) => router.replace(m.mustChangePassword ? '/change-password' : homeFor(m.role)))
      .catch(() => router.replace('/login'));
  }, [router]);
  return <Loading />;
}
