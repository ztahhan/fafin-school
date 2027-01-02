'use client';
import { LangSwitch, useT } from '@/lib/lang';
import Link from '@/components/site/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { homeFor, type Role } from '@/lib/session';
import { stripLang } from '@/lib/site-paths';

export function SiteHeader({ session, hasPrograms, hasPrices, hasBlog }: { session: boolean; hasPrograms: boolean; hasPrices?: boolean; hasBlog?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState<string | null>(null);
  const pathname = stripLang(usePathname());
  const links = [
    { href: '/stages/binaa', label: t('الصفوف والمواد') },
    ...(hasPrices ? [{ href: '/#prices', label: t('الأسعار') }] : []),
    ...(hasPrograms ? [{ href: '/programs', label: t('الدورات') }] : []),
    ...(hasBlog ? [{ href: '/blog', label: t('المدونة') }] : []),
    { href: '/worksheets', label: t('أوراق عمل') },
    { href: '/about', label: t('من نحن') },
    { href: '/teachers', label: t('المعلمون') },
    { href: '/faq', label: t('أسئلة شائعة') },
    { href: '/contact', label: t('اتصل بنا') },
  ];

  useEffect(() => setOpen(false), [pathname]);
  // من لديه جلسة مفتوحة يدخل لوحته مباشرة. لا نستخدم api.get لأنه يحوّل الزائر إلى صفحة الدخول
  useEffect(() => {
    if (!session) return;
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { role: Role } | null) => m && setHome(homeFor(m.role)))
      .catch(() => {});
  }, [session]);

  const portal = (
    <Link href={home ?? '/login'} className="site-btn bg-white text-ink ring-2 ring-inset ring-ink/15 hover:ring-ink/40">
      {home ? t('لوحتي في المنصة') : t('دخول المنصة')}
    </Link>
  );
  const join = <Link href="/join" className="site-btn bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>;

  return (
    <header className={`relative z-20 ${pathname === '/' ? 'bg-sun' : 'bg-white'}`}>
      <div className="mx-auto flex max-w-6xl items-center gap-8 px-5 py-4">
        <Link href="/" className="shrink-0" onClick={() => setOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} className="h-14 w-auto" />
        </Link>
        <nav className="hidden flex-1 gap-6 font-medium text-ink lg:flex">
          {/* أربعة تتسع في السطر باللغتين. البقية في قائمة الهاتف وأسفل الصفحة */}
          {links.slice(0, 4).map((l) => <Link key={l.href} href={l.href} className="whitespace-nowrap underline-offset-8 hover:underline">{l.label}</Link>)}
        </nav>
        <div className="hidden items-center gap-2 lg:flex"><LangSwitch className="px-2 py-2 font-medium text-ink hover:underline" />{portal}{join}</div>
        <button type="button" className="ms-auto grid h-11 w-11 place-items-center rounded-full bg-white text-ink lg:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? t('إغلاق القائمة') : t('فتح القائمة')}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="absolute inset-x-3 top-full rounded-3xl bg-white p-5 shadow-xl lg:hidden">
          <nav className="flex flex-col font-display text-xl font-bold text-ink">
            {links.map((l) => <Link key={l.href} href={l.href} className="py-2.5" onClick={() => setOpen(false)}>{l.label}</Link>)}
          </nav>
          <div className="mt-3 flex flex-wrap items-center gap-2">{portal}{join}<LangSwitch className="px-2 py-2 font-medium text-ink" /></div>
        </div>
      )}
    </header>
  );
}
