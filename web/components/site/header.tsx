'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Menu, X } from 'lucide-react';
import { homeFor, type Role } from '@/lib/session';

export function SiteHeader({ hasPrograms }: { hasPrograms: boolean }) {
  const [open, setOpen] = useState(false);
  const [home, setHome] = useState<string | null>(null);
  const pathname = usePathname();
  const links = [
    { href: '/#follow', label: 'متابعة الأهل' },
    { href: '/#grades', label: 'الصفوف والمواد' },
    ...(hasPrograms ? [{ href: '/programs', label: 'الدورات' }] : []),
    { href: '/#faq', label: 'أسئلة شائعة' },
  ];

  useEffect(() => setOpen(false), [pathname]);
  // من لديه جلسة مفتوحة يدخل لوحته مباشرة. لا نستخدم api.get لأنه يحوّل الزائر إلى صفحة الدخول
  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m: { role: Role } | null) => m && setHome(homeFor(m.role)))
      .catch(() => {});
  }, []);

  const portal = (
    <Link href={home ?? '/login'} className="site-btn bg-white text-ink ring-2 ring-inset ring-ink/15 hover:ring-ink/40">
      {home ? 'لوحتي في المنصة' : 'دخول المنصة'}
    </Link>
  );
  const join = <Link href="/join" className="site-btn bg-ink text-white hover:bg-brand-800">سجّل طفلك</Link>;

  return (
    <header className={`relative z-20 ${pathname === '/' ? 'bg-sun' : 'bg-white'}`}>
      <div className="mx-auto flex max-w-6xl items-center gap-8 px-5 py-4">
        <Link href="/" className="shrink-0" onClick={() => setOpen(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt="مدرسة حرف" width={640} height={366} className="h-14 w-auto" />
        </Link>
        <nav className="hidden flex-1 gap-7 font-medium text-ink md:flex">
          {links.map((l) => <Link key={l.href} href={l.href} className="whitespace-nowrap underline-offset-8 hover:underline">{l.label}</Link>)}
        </nav>
        <div className="hidden gap-2 md:flex">{portal}{join}</div>
        <button type="button" className="mr-auto grid h-11 w-11 place-items-center rounded-full bg-white text-ink md:hidden" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'إغلاق القائمة' : 'فتح القائمة'}>
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="absolute inset-x-3 top-full rounded-3xl bg-white p-5 shadow-xl md:hidden">
          <nav className="flex flex-col font-display text-xl font-bold text-ink">
            {links.map((l) => <Link key={l.href} href={l.href} className="py-2.5" onClick={() => setOpen(false)}>{l.label}</Link>)}
          </nav>
          <div className="mt-3 flex flex-wrap gap-2">{portal}{join}</div>
        </div>
      )}
    </header>
  );
}
