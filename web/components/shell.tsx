'use client';
import { tr, tx } from '@/lib/i18n';
import { LangSwitch } from '@/lib/lang';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import {
  Bell, BookOpen, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart, GraduationCap, History, Home, KeyRound, Layers, LogOut, Mail, Megaphone, Menu,
  NotebookPen, Settings, ShieldCheck, UserCog, Users, UsersRound, X, Shuffle, Baby, School, Globe, UserPlus, BookMarked, MoonStar, TrendingUp,
} from 'lucide-react';
import { api } from '@/lib/api';
import { homeFor, Me, Role, SessionProvider } from '@/lib/session';
import { Loading, cn } from './ui';
import { SiteFooter } from './site-footer';
import { ROLE_LABELS } from '@/lib/format';

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  perm?: string;
}
interface NavGroup {
  title?: string;
  items: NavItem[];
}

const I = (C: typeof Home) => <C className="h-[18px] w-[18px]" />;

const NAV: Record<Role, NavGroup[]> = {
  ADMIN: [
    { items: [{ href: '/admin', label: tx('لوحة التحكم'), icon: I(Home) }] },
    {
      title: tx('شؤون الطلاب'),
      items: [
        { href: '/admin/students', label: tx('الطلاب'), icon: I(GraduationCap), perm: 'students.view' },
        { href: '/admin/parents', label: tx('أولياء الأمور'), icon: I(UsersRound), perm: 'guardians.view' },
        { href: '/admin/inquiries', label: tx('طلبات التسجيل'), icon: I(UserPlus), perm: 'students.manage' },
      ],
    },
    {
      title: tx('الكادر التدريسي'),
      items: [
        { href: '/admin/teachers', label: tx('الأساتذة'), icon: I(Users), perm: 'teachers.view' },
        { href: '/admin/applications', label: tx('طلبات المعلمين'), icon: I(UserPlus), perm: 'teachers.manage' },
        { href: '/admin/assignments', label: tx('توزيع المعلمين والمهام'), icon: I(Shuffle), perm: 'assignments.manage' },
      ],
    },
    {
      title: tx('الشؤون الأكاديمية'),
      items: [
        { href: '/admin/classes', label: tx('المراحل والمستويات'), icon: I(Layers), perm: 'classes.view' },
        { href: '/admin/subjects', label: tx('المواد الدراسية'), icon: I(BookOpen), perm: 'subjects.manage' },
        { href: '/admin/timetable', label: tx('الجدول الدراسي'), icon: I(CalendarDays), perm: 'timetable.view' },
      ],
    },
    {
      title: tx('التعلّم'),
      items: [
        { href: '/admin/curriculum', label: tx('المناهج التعليمية'), icon: I(BookMarked), perm: 'curriculum.contribute' },
        { href: '/admin/learning', label: tx('تقدّم الطلاب'), icon: I(TrendingUp), perm: 'learning.view' },
        { href: '/admin/quran', label: tx('أكاديمية القرآن'), icon: I(MoonStar), perm: 'curriculum.manage' },
      ],
    },
    {
      title: tx('المتابعة'),
      items: [
        { href: '/admin/grades', label: tx('العلامات والاعتماد'), icon: I(ClipboardCheck), perm: 'assessments.view' },
        { href: '/admin/homework', label: tx('الواجبات'), icon: I(ClipboardList), perm: 'homework.view' },
        { href: '/admin/attendance', label: tx('الحضور والغياب'), icon: I(CalendarDays), perm: 'attendance.view' },
        { href: '/admin/notes', label: tx('الملاحظات'), icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: tx('التواصل'),
      items: [
        { href: '/admin/announcements', label: tx('الإعلانات'), icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/admin/messages', label: tx('الرسائل'), icon: I(Mail), perm: 'messages.use' },
        { href: '/admin/notifications', label: tx('الإشعارات'), icon: I(Bell) },
        { href: '/admin/programs', label: tx('دورات الموقع'), icon: I(Globe), perm: 'settings.manage' },
      ],
    },
    { title: tx('التقارير'), items: [{ href: '/admin/reports', label: tx('التقارير وكشوف العلامات'), icon: I(FileBarChart), perm: 'reports.view' }] },
    {
      title: tx('النظام'),
      items: [
        { href: '/admin/users', label: tx('المستخدمون'), icon: I(UserCog), perm: 'users.manage' },
        { href: '/admin/permissions', label: tx('الصلاحيات'), icon: I(ShieldCheck), perm: 'permissions.manage' },
        { href: '/admin/audit', label: tx('سجل العمليات'), icon: I(History), perm: 'audit.view' },
        { href: '/admin/settings', label: tx('الإعدادات والسنوات'), icon: I(Settings), perm: 'settings.manage' },
      ],
    },
  ],
  TEACHER: [
    {
      items: [
        { href: '/teacher', label: tx('لوحة التحكم'), icon: I(Home) },
        { href: '/teacher/classes', label: tx('مستوياتي وموادي'), icon: I(Layers), perm: 'classes.view' },
        { href: '/teacher/students', label: tx('طلابي'), icon: I(GraduationCap), perm: 'students.view' },
        { href: '/teacher/timetable', label: tx('جدولي'), icon: I(CalendarDays), perm: 'timetable.view' },
      ],
    },
    {
      title: tx('العمل اليومي'),
      items: [
        { href: '/teacher/attendance', label: tx('الحضور والغياب'), icon: I(ClipboardCheck), perm: 'attendance.record' },
        { href: '/teacher/assessments', label: tx('الاختبارات والعلامات'), icon: I(ClipboardList), perm: 'assessments.view' },
        { href: '/teacher/homework', label: tx('الواجبات'), icon: I(BookOpen), perm: 'homework.view' },
        { href: '/teacher/notes', label: tx('الملاحظات التربوية'), icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: tx('التعلّم'),
      items: [
        { href: '/teacher/learning', label: tx('تقدّم الطلاب'), icon: I(TrendingUp), perm: 'learning.view' },
        { href: '/teacher/curriculum', label: tx('المناهج التعليمية'), icon: I(BookMarked), perm: 'curriculum.contribute' },
        { href: '/teacher/quran', label: tx('تلاوات الطلاب'), icon: I(MoonStar), perm: 'learning.assess' },
      ],
    },
    {
      title: tx('التواصل'),
      items: [
        { href: '/teacher/announcements', label: tx('الإعلانات'), icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/teacher/messages', label: tx('الرسائل'), icon: I(Mail), perm: 'messages.use' },
        { href: '/teacher/notifications', label: tx('الإشعارات'), icon: I(Bell) },
      ],
    },
    { title: tx('التقارير'), items: [{ href: '/teacher/reports', label: tx('التقارير'), icon: I(FileBarChart), perm: 'reports.view' }] },
  ],
  PARENT: [
    {
      items: [
        { href: '/parent', label: tx('الرئيسية'), icon: I(Home) },
        { href: '/parent/children', label: tx('أبنائي'), icon: I(Baby) },
      ],
    },
    {
      title: tx('التعلّم'),
      items: [
        { href: '/parent/learning', label: tx('التعلّم'), icon: I(BookMarked), perm: 'learning.view' },
        { href: '/parent/quran', label: tx('أكاديمية القرآن'), icon: I(MoonStar), perm: 'learning.view' },
      ],
    },
    {
      title: tx('المتابعة'),
      items: [
        { href: '/parent/grades', label: tx('العلامات والمعدلات'), icon: I(ClipboardCheck), perm: 'assessments.view' },
        { href: '/parent/attendance', label: tx('الحضور والغياب'), icon: I(CalendarDays), perm: 'attendance.view' },
        { href: '/parent/homework', label: tx('الواجبات'), icon: I(BookOpen), perm: 'homework.view' },
        { href: '/parent/timetable', label: tx('الجدول الدراسي'), icon: I(School), perm: 'timetable.view' },
        { href: '/parent/notes', label: tx('الملاحظات'), icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: tx('التواصل'),
      items: [
        { href: '/parent/announcements', label: tx('الإعلانات'), icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/parent/messages', label: tx('مراسلة الإدارة والمعلمين'), icon: I(Mail), perm: 'messages.use' },
        { href: '/parent/notifications', label: tx('الإشعارات'), icon: I(Bell) },
      ],
    },
  ],
};

export function AppShell({ role, children }: { role: Role; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });

  useEffect(() => {
    api
      .get<Me>('/auth/me')
      .then((m) => {
        if (m.mustChangePassword) return router.replace('/change-password');
        if (m.role !== role) return router.replace(homeFor(m.role));
        setMe(m);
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

  const logout = async () => {
    await api.post('/auth/logout').catch(() => {});
    window.location.href = '/login';
  };

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-brand-800/40 px-5 py-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/symbol.svg" alt="" width={44} height={44} className="h-11 w-11 shrink-0" />
        <div className="min-w-0">
          <div className="text-[15px] font-bold leading-tight text-white">{tr(me.school.name)}</div>
          <div className="text-xs text-brand-100">{role === 'ADMIN' ? tx('لوحة الإدارة') : role === 'TEACHER' ? tx('لوحة الأستاذ') : tx('بوابة ولي الأمر')}</div>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {groups.map((g, i) => (
          <div key={i} className="mb-3">
            {g.title && <div className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-brand-100">{g.title}</div>}
            {g.items.map((it) => (
              <Link
                key={it.href}
                href={it.href}
                className={cn(
                  'mb-0.5 flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
                  isActive(it.href) ? 'bg-white text-brand-800 font-semibold shadow-sm' : 'text-brand-50 hover:bg-white/10',
                )}
              >
                {it.icon}
                <span className="flex-1">{it.label}</span>
                {it.href.endsWith('/messages') && counts.messages > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold text-amber-950">{counts.messages}</span>}
                {it.href.endsWith('/notifications') && counts.notifications > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-xs font-bold text-amber-950">{counts.notifications}</span>}
              </Link>
            ))}
          </div>
        ))}
      </div>
      <div className="border-t border-brand-800/40 p-3">
        <Link href="/change-password" className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-50 hover:bg-white/10">
          <KeyRound className="h-[18px] w-[18px]" /> {tx('تغيير كلمة المرور')}
        </Link>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-50 hover:bg-white/10">
          <LogOut className="h-[18px] w-[18px]" /> {tx('تسجيل الخروج')}
        </button>
      </div>
    </nav>
  );

  return (
    <SessionProvider me={me}>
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
          <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
            <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label={tx('القائمة')}>
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex-1 truncate text-sm text-slate-500">
              {me.demoMode && <span className="me-2 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">{tx('بيئة تجريبية')}</span>}
              {tx('أهلاً،')} <span className="font-semibold text-slate-700">{me.fullName}</span>
            </div>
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
              <div className="text-xs text-slate-400">{ROLE_LABELS[me.role]}</div>
              <div className="text-xs font-medium text-slate-600" dir="ltr">
                {me.username}
              </div>
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">{children}</main>
          <SiteFooter />
        </div>
      </div>
    </SessionProvider>
  );
}

export function refreshCounts() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('fafin:refresh-counts'));
}
