'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { homeFor, Me } from '@/lib/session';
import { Loading } from './ui';

/** يحوّل الروابط العامة (مثل /messages) إلى المسار المناسب لدور المستخدم */
export function RoleRedirect({ path }: { path: string }) {
  const router = useRouter();
  useEffect(() => {
    api
      .get<Me>('/auth/me')
      .then((m) => router.replace(`${homeFor(m.role)}${path}${window.location.search}`))
      .catch(() => router.replace('/login'));
  }, [router, path]);
  return <Loading />;
}
