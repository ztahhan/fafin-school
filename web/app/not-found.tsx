import Link from 'next/link';
import { SiteFooter } from '@/components/site-footer';
import { getT } from '@/lib/i18n-server';

export default async function NotFound() {
  const t = await getT();
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <main className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-10 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/logo.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} className="h-auto w-44" />
        <h1 className="font-display text-2xl font-bold">{t('الصفحة غير موجودة')}</h1>
        <Link href="/" className="font-semibold underline underline-offset-4">{t('العودة إلى الموقع')}</Link>
      </main>
      <SiteFooter />
    </div>
  );
}
