'use client';
import Link from 'next/link';
import { ReactNode } from 'react';
import { LangSwitch, useT } from '@/lib/lang';
import { SiteFooter } from './site-footer';

export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  const t = useT();
  return (
    <div className="flex min-h-screen flex-col bg-sun">
      <main className="flex flex-1 items-center justify-center p-4">
        <div className="w-full max-w-md">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} className="mx-auto mb-6 h-auto w-44" />
          <div className="rounded-3xl bg-white p-6"><h1 className="mb-4 font-display text-xl font-bold text-ink">{title}</h1>{children}</div>
          <p className="mt-4 text-center text-sm"><Link href="/login" className="font-semibold text-ink underline underline-offset-4">{t('تسجيل الدخول')}</Link></p>
          <p className="mt-2 text-center text-sm"><LangSwitch className="rounded-lg px-3 py-2 font-semibold text-ink hover:underline" /></p>
        </div>
      </main>
      <SiteFooter className="bg-white" />
    </div>
  );
}
