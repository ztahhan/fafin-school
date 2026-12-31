'use client';
import { tr, tx } from '@/lib/i18n';
import { LangSwitch } from '@/lib/lang';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import {
  Baby, Bell, BookMarked, CircleUser, CreditCard, Wallet, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart, Globe, GraduationCap, Home, LogOut, Mail, Menu, Settings, UserPlus, Users, X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { homeFor, Me, Role, SessionProvider } from '@/lib/session';
import { Loading, cn, useActiveTab } from './ui';
import { SiteFooter } from './site-footer';
import { ADMIN_ROLE_LABELS, ROLE_LABELS } from '@/lib/format';
import { PageDocButton } from './doc-print';
import { PasswordPrompt } from './password-prompt';

interface NavItem {
  href: string;
  label: string;
  perm?: string;
}
/** بند واحد في القائمة الجانبية. إن كان له أكثر من صفحة ظهرت تبويباتٍ أعلى الصفحة */
interface NavGroup {
  label: string;
  icon: ReactNode;
  items: NavItem[];
}

const I = (C: typeof Home) => <C className="h-[18px] w-[18px]" />;

const NAV: Record<Role, NavGroup[]> = {
  ADMIN: [
    { label: tx('الرئيسية'), icon: I(Home), items: [{ href: '/admin', label: tx('لوحة التحكم') }, { href: '/admin/center', label: tx('مركز التحكم'), perm: 'dashboard.view' }] },
    {
      label: tx('الطلبات'),
      icon: I(UserPlus),
      items: [
        { href: '/admin/inquiries', label: tx('طلبات التسجيل'), perm: 'students.manage' },
        { href: '/admin/register', label: tx('تسجيل طالب'), perm: 'students.manage' },
        { href: '/admin/applications', label: tx('طلبات المعلمين'), perm: 'teachers.manage' },
      ],
    },
    {
      label: tx('الطلاب'),
      icon: I(GraduationCap),
      items: [
        { href: '/admin/students', label: tx('الطلاب'), perm: 'students.view' },
        { href: '/admin/parents', label: tx('أولياء الأمور'), perm: 'guardians.view' },
        { href: '/admin/notes', label: tx('الملاحظات'), perm: 'notes.view' },
      ],
    },
    {
      label: tx('المعلمون'),
      icon: I(Users),
      items: [
        { href: '/admin/teachers', label: tx('المعلمون'), perm: 'teachers.view' },
        { href: '/admin/assignments', label: tx('توزيع المعلمين والمهام'), perm: 'assignments.manage' },
        { href: '/admin/contracts', label: tx('العقود'), perm: 'contracts.manage' },
      ],
    },
    {
      label: tx('الجدول والصفوف'),
      icon: I(CalendarDays),
      items: [
        { href: '/admin/timetable', label: tx('الجدول الدراسي'), perm: 'timetable.view' },
        { href: '/admin/classes', label: tx('الصفوف والشعب'), perm: 'classes.view' },
        { href: '/admin/subjects', label: tx('المواد الدراسية'), perm: 'subjects.manage' },
      ],
    },
    {
      label: tx('المناهج التعليمية'),
      icon: I(BookMarked),
      items: [
        { href: '/admin/curriculum', label: tx('المناهج التعليمية'), perm: 'curriculum.contribute' },
        { href: '/admin/quran', label: tx('أكاديمية القرآن'), perm: 'curriculum.manage' },
        { href: '/admin/library', label: tx('المكتبة'), perm: 'learning.view' },
        { href: '/admin/learning', label: tx('تقدّم الطلاب'), perm: 'learning.view' },
      ],
    },
    {
      label: tx('المتابعة'),
      icon: I(ClipboardCheck),
      items: [
        { href: '/admin/attendance', label: tx('الحضور والغياب'), perm: 'attendance.view' },
        { href: '/admin/grades', label: tx('العلامات والاعتماد'), perm: 'assessments.view' },
        { href: '/admin/homework', label: tx('الواجبات'), perm: 'homework.view' },
        { href: '/admin/exams', label: tx('الاختبارات الإلكترونية'), perm: 'exams.manage' },
        { href: '/admin/certificates', label: tx('الشهادات'), perm: 'certificates.manage' },
        { href: '/admin/rewards', label: tx('المكافآت والتصاميم'), perm: 'rewards.manage' },
      ],
    },
    {
      label: tx('التواصل'),
      icon: I(Mail),
      items: [
        { href: '/admin/messages', label: tx('الرسائل'), perm: 'messages.use' },
        { href: '/admin/announcements', label: tx('الإعلانات'), perm: 'announcements.view' },
        { href: '/admin/moderation', label: tx('بلاغات الرسائل'), perm: 'moderation.manage' },
      ],
    },
    {
      label: tx('المالية'),
      icon: I(Wallet),
      items: [
        { href: '/admin/finance', label: tx('الاشتراكات والفواتير'), perm: 'finance.view' },
        { href: '/admin/payroll', label: tx('رواتب المعلمين'), perm: 'payroll.manage' },
        { href: '/admin/profits', label: tx('حصص الأرباح'), perm: 'profits.manage' },
        { href: '/admin/marketing', label: tx('التسويق والخصومات'), perm: 'marketing.manage' },
      ],
    },
    { label: tx('دورات وإعلانات الموقع'), icon: I(Globe), items: [{ href: '/admin/programs', label: tx('دورات وإعلانات الموقع'), perm: 'settings.manage' }, { href: '/admin/articles', label: tx('المدونة'), perm: 'settings.manage' }] },
    { label: tx('التقارير'), icon: I(FileBarChart), items: [{ href: '/admin/reports', label: tx('التقارير وكشوف العلامات'), perm: 'reports.view' }, { href: '/admin/analytics', label: tx('التحليلات'), perm: 'reports.view' }] },
    {
      label: tx('الإعدادات'),
      icon: I(Settings),
      items: [
        { href: '/admin/settings', label: tx('الإعدادات والسنوات'), perm: 'settings.manage' },
        { href: '/admin/users', label: tx('المستخدمون'), perm: 'users.view' },
        { href: '/admin/permissions', label: tx('الصلاحيات'), perm: 'permissions.manage' },
        { href: '/admin/audit', label: tx('سجل العمليات'), perm: 'audit.view' },
        { href: '/admin/zoom', label: tx('تكاملات الاجتماعات'), perm: 'zoom.manage' },
        { href: '/admin/privacy', label: tx('طلبات الحذف'), perm: 'privacy.manage' },
      ],
    },
  ],
  TEACHER: [
    { label: tx('الرئيسية'), icon: I(Home), items: [{ href: '/teacher', label: tx('لوحة التحكم') }] },
    {
      label: tx('طلابي'),
      icon: I(GraduationCap),
      items: [
        { href: '/teacher/students', label: tx('طلابي'), perm: 'students.view' },
        { href: '/teacher/classes', label: tx('صفوفي وموادي'), perm: 'classes.view' },
        { href: '/teacher/notes', label: tx('الملاحظات التربوية'), perm: 'notes.view' },
      ],
    },
    {
      label: tx('الجدول والحضور'),
      icon: I(CalendarDays),
      items: [
        { href: '/teacher/timetable', label: tx('جدولي'), perm: 'timetable.view' },
        { href: '/teacher/attendance', label: tx('الحضور والغياب'), perm: 'attendance.record' },
      ],
    },
    {
      label: tx('العلامات والواجبات'),
      icon: I(ClipboardList),
      items: [
        { href: '/teacher/assessments', label: tx('الاختبارات والعلامات'), perm: 'assessments.view' },
        { href: '/teacher/homework', label: tx('الواجبات'), perm: 'homework.view' },
        { href: '/teacher/exams', label: tx('الاختبارات الإلكترونية'), perm: 'exams.manage' },
      ],
    },
    {
      label: tx('المناهج التعليمية'),
      icon: I(BookMarked),
      items: [
        { href: '/teacher/curriculum', label: tx('المناهج التعليمية'), perm: 'curriculum.contribute' },
        { href: '/teacher/library', label: tx('المكتبة'), perm: 'learning.view' },
        { href: '/teacher/learning', label: tx('تقدّم الطلاب'), perm: 'learning.view' },
        { href: '/teacher/quran', label: tx('تلاوات الطلاب'), perm: 'learning.assess' },
      ],
    },
    {
      label: tx('التواصل'),
      icon: I(Mail),
      items: [
        { href: '/teacher/messages', label: tx('الرسائل'), perm: 'messages.use' },
        { href: '/teacher/announcements', label: tx('الإعلانات'), perm: 'announcements.view' },
      ],
    },
    { label: tx('التقارير'), icon: I(FileBarChart), items: [{ href: '/teacher/reports', label: tx('التقارير'), perm: 'reports.view' }, { href: '/teacher/analytics', label: tx('مؤشرات عملي'), perm: 'reports.view' }, { href: '/teacher/earnings', label: tx('مستحقاتي') }, { href: '/teacher/contracts', label: tx('عقودي') }] },
  ],
  PARENT: [
    { label: tx('الرئيسية'), icon: I(Home), items: [{ href: '/parent', label: tx('الرئيسية') }] },
    { label: tx('أبنائي'), icon: I(Baby), items: [{ href: '/parent/children', label: tx('أبنائي') }] },
    { label: tx('الجدول الدراسي'), icon: I(CalendarDays), items: [{ href: '/parent/timetable', label: tx('الجدول الدراسي'), perm: 'timetable.view' }] },
    {
      label: tx('التعلّم'),
      icon: I(BookMarked),
      items: [
        { href: '/parent/learning', label: tx('التعلّم'), perm: 'learning.view' },
        { href: '/parent/library', label: tx('المكتبة'), perm: 'learning.view' },
        { href: '/parent/quran', label: tx('أكاديمية القرآن'), perm: 'learning.view' },
      ],
    },
    {
      label: tx('المتابعة'),
      icon: I(ClipboardCheck),
      items: [
        { href: '/parent/grades', label: tx('العلامات والمعدلات'), perm: 'assessments.view' },
        { href: '/parent/attendance', label: tx('الحضور والغياب'), perm: 'attendance.view' },
        { href: '/parent/homework', label: tx('الواجبات'), perm: 'homework.view' },
        { href: '/parent/exams', label: tx('الاختبارات'), perm: 'learning.view' },
        { href: '/parent/progress', label: tx('تقرير التقدّم'), perm: 'reports.view' },
        { href: '/parent/certificates', label: tx('الشهادات'), perm: 'learning.view' },
        { href: '/parent/achievements', label: tx('الإنجازات'), perm: 'learning.view' },
        { href: '/parent/notes', label: tx('الملاحظات'), perm: 'notes.view' },
      ],
    },
    {
      label: tx('التواصل'),
      icon: I(Mail),
      items: [
        { href: '/parent/messages', label: tx('مراسلة الإدارة والمعلمين'), perm: 'messages.use' },
        { href: '/parent/announcements', label: tx('الإعلانات'), perm: 'announcements.view' },
      ],
    },
    { label: tx('الاشتراك والفواتير'), icon: I(CreditCard), items: [{ href: '/parent/billing', label: tx('الاشتراك والفواتير') }] },
  ],
};

/** ألوان حرف لأيقونات القائمة، بالتناوب */
const ICON_TONES = ['bg-sun text-ink', 'bg-mint text-ink', 'bg-[#ff9a8a] text-ink', 'bg-[#9ddcff] text-ink'];

export function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const sections = useActiveTab<HTMLElement>(`${pathname}|${!!me}`);
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });

  useEffect(() => {
    api
      .get<Me>('/auth/me')
      .then((m) => {
        if (m.mustChangePassword) return router.replace('/change-password');
        if (m.role !== role) return router.replace(homeFor(m.role));
        setMe(m);
        // المنطقة الزمنية لأوقات الإشعارات. تُرسل عند تغيرها فقط
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone, key = `harf-tz:${m.id}`;
        if (timezone && localStorage.getItem(key) !== timezone) api.put('/schedule/timezone', { timezone }).then(() => localStorage.setItem(key, timezone)).catch(() => {});
      })
      .catch(() => router.replace(`/login?next=${encodeURIComponent(pathname)}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  const refreshCounts = useCallback(() => {
    Promise.all([api.get<{ count: number }>('/notifications/count'), api.get<{ count: number }>('/messages/unread-count')])
      .then(([n, m]) => setCounts({ notifications: n.count, messages: m.count }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!me) return;
    refreshCounts();
    const t = setInterval(refreshCounts, 60_000);
    window.addEventListener('fafin:refresh-counts', refreshCounts);
    return () => {
      clearInterval(t);
      window.removeEventListener('fafin:refresh-counts', refreshCounts);
    };
  }, [me, refreshCounts]);

  useEffect(() => setOpen(false), [pathname]);

  if (!me)
    return (
      <div className="platform min-h-screen">
        <Loading />
      </div>
    );

  const base = homeFor(role);
  const groups = NAV[role]
    .map((g) => ({ ...g, items: g.items.filter((i) => !i.perm || me.permissions.includes(i.perm)) }))
    .filter((g) => g.items.length);
  const isActive = (href: string) => (href === base ? pathname === base : pathname === href || pathname.startsWith(href + '/'));
  const current = groups.find((g) => g.items.some((i) => isActive(i.href)));

  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    window.location.href = '/login';
  };

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-white/15 px-5 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/symbol.svg" alt="" width={44} height={44} className="h-11 w-11 shrink-0" />
        <div className="min-w-0">
          <div className="font-display text-base font-bold leading-tight text-white">{tr(me.school.name)}</div>
          <div className="text-xs text-brand-100">{role === 'ADMIN' ? tx('لوحة الإدارة') : role === 'TEACHER' ? tx('لوحة الأستاذ') : tx('بوابة ولي الأمر')}</div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3 [scrollbar-color:rgb(255_255_255/0.35)_transparent] [scrollbar-width:thin]">
        {groups.map((g, n) => (
          <Link
            key={g.items[0].href}
            href={g.items[0].href}
            className={cn('mb-1 flex items-center gap-3 rounded-xl px-2.5 py-1.5 text-sm transition-colors', g === current ? 'bg-white font-bold text-brand-800 shadow-sm' : 'text-white hover:bg-white/10')}
          >
            <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', ICON_TONES[n % ICON_TONES.length])}>{g.icon}</span>
            <span className="flex-1">{g.label}</span>
            {counts.messages > 0 && g.items.some((i) => i.href.endsWith('/messages')) && <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold text-amber-950">{counts.messages}</span>}
          </Link>
        ))}
      </div>
      <div className="border-t border-white/15 p-3">
        <Link href={`${base}/account`} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-50 hover:bg-white/10">
          <CircleUser className="h-[18px] w-[18px]" /> {tx('حسابي')}
        </Link>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-50 hover:bg-white/10">
          <LogOut className="h-[18px] w-[18px]" /> {tx('تسجيل الخروج')}
        </button>
      </div>
    </nav>
  );

  return (
    <SessionProvider me={me} update={(part) => setMe((m) => m && { ...m, ...part })}>
      <div className="platform min-h-screen lg:flex">
        <aside className="no-print fixed inset-y-0 start-0 z-30 hidden w-64 bg-brand-700 lg:block">{sidebar}</aside>
        {open && (
          <div className="no-print fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 start-0 w-72 bg-brand-700 shadow-xl">
              <button onClick={() => setOpen(false)} className="absolute end-3 top-4 text-white" aria-label={tx('إغلاق القائمة')}>
                <X className="h-5 w-5" />
              </button>
              {sidebar}
            </aside>
          </div>
        )}
        <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:ms-64">
          <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-brand-100 bg-white/90 px-4 pb-3 pt-4 backdrop-blur sm:px-6">
            <span aria-hidden className="absolute inset-x-0 top-0 flex h-1"><i className="flex-1 bg-brand-700" /><i className="flex-1 bg-dot" /><i className="flex-1 bg-sun" /><i className="flex-1 bg-mint" /></span>
            <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label={tx('القائمة')}>
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex-1 truncate text-sm text-slate-500">
              {me.demoMode && <span className="me-2 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{tx('بيئة تجريبية')}</span>}
              {tx('أهلاً،')} <span className="font-semibold text-slate-700">{me.fullName}</span>
            </div>
            <PageDocButton className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" />
            <LangSwitch className="rounded-lg p-2 text-sm font-medium text-slate-600 hover:bg-slate-100" />
            <Link href={`${base}/messages`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={tx('الرسائل')}>
              <Mail className="h-5 w-5" />
              {counts.messages > 0 && <span className="absolute -top-0.5 -end-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{counts.messages}</span>}
            </Link>
            <Link href={`${base}/notifications`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={tx('الإشعارات')}>
              <Bell className="h-5 w-5" />
              {counts.notifications > 0 && <span className="absolute -top-0.5 -end-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{counts.notifications}</span>}
            </Link>
            <div className="hidden text-end sm:block">
              <div className="text-xs text-slate-500">{me.role === 'ADMIN' && me.adminRole ? ADMIN_ROLE_LABELS[me.adminRole] : ROLE_LABELS[me.role]}</div>
              <div className="text-xs font-medium text-slate-600" dir="ltr">
                {me.username}
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
            {current && current.items.length > 1 && (
              <nav ref={sections} aria-label={current.label} className="no-print mb-5 flex gap-1 overflow-x-auto rounded-2xl border border-brand-100 bg-white p-1.5 [scrollbar-width:none]">
                {current.items.map((i) => (
                  <Link key={i.href} href={i.href} data-active={isActive(i.href)} aria-current={isActive(i.href) ? 'page' : undefined} className={cn('whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors', isActive(i.href) ? 'bg-brand-700 font-bold text-white' : 'text-slate-600 hover:bg-brand-50 hover:text-brand-900')}>
                    {i.label}
                  </Link>
                ))}
              </nav>
            )}
            {children}
          </main>
          <SiteFooter />
          <PasswordPrompt />
        </div>
      </div>
    </SessionProvider>
  );
}

export function refreshCounts() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('fafin:refresh-counts'));
}
