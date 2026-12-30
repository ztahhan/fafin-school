'use client';
import NextLink from 'next/link';
import type { ComponentProps } from 'react';
import { useLang } from '@/lib/lang';
import { siteHref } from '@/lib/site-paths';

/** رابط داخلي يبقى على لغة الصفحة */
export default function Link({ href, ...p }: Omit<ComponentProps<typeof NextLink>, 'href'> & { href: string }) {
  return <NextLink href={siteHref(useLang(), href)} {...p} />;
}
