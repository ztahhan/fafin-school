'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ReactNode, useCallback, useEffect, useState } from 'react';
import {
  Bell, BookOpen, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart, GraduationCap, History, Home, KeyRound, Layers, LogOut, Mail, Megaphone, Menu,
  NotebookPen, Settings, ShieldCheck, UserCog, Users, UsersRound, X, Shuffle, Baby, School, Globe, UserPlus,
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
    { items: [{ href: '/admin', label: 'لوحة التحكم', icon: I(Home) }] },
    {
      title: 'شؤون الطلاب',
      items: [
        { href: '/admin/students', label: 'الطلاب', icon: I(GraduationCap), perm: 'students.view' },
        { href: '/admin/parents', label: 'أولياء الأمور', icon: I(UsersRound), perm: 'guardians.view' },
        { href: '/admin/inquiries', label: 'طلبات التسجيل', icon: I(UserPlus), perm: 'students.manage' },
      ],
    },
    {
      title: 'الكادر التدريسي',
      items: [
        { href: '/admin/teachers', label: 'الأساتذة', icon: I(Users), perm: 'teachers.view' },
        { href: '/admin/applications', label: 'طلبات المعلمين', icon: I(UserPlus), perm: 'teachers.manage' },
        { href: '/admin/assignments', label: 'توزيع المعلمين والمهام', icon: I(Shuffle), perm: 'assignments.manage' },
      ],
    },
    {
      title: 'الشؤون الأكاديمية',
      items: [
        { href: '/admin/classes', label: 'الصفوف والشعب', icon: I(Layers), perm: 'classes.view' },
        { href: '/admin/subjects', label: 'المواد الدراسية', icon: I(BookOpen), perm: 'subjects.manage' },
        { href: '/admin/timetable', label: 'الجدول المدرسي', icon: I(CalendarDays), perm: 'timetable.view' },
      ],
    },
    {
      title: 'المتابعة',
      items: [
        { href: '/admin/grades', label: 'العلامات والاعتماد', icon: I(ClipboardCheck), perm: 'assessments.view' },
        { href: '/admin/homework', label: 'الواجبات', icon: I(ClipboardList), perm: 'homework.view' },
        { href: '/admin/attendance', label: 'الحضور والغياب', icon: I(CalendarDays), perm: 'attendance.view' },
        { href: '/admin/notes', label: 'الملاحظات', icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: 'التواصل',
      items: [
        { href: '/admin/announcements', label: 'الإعلانات', icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/admin/messages', label: 'الرسائل', icon: I(Mail), perm: 'messages.use' },
        { href: '/admin/notifications', label: 'الإشعارات', icon: I(Bell) },
        { href: '/admin/programs', label: 'دورات الموقع', icon: I(Globe), perm: 'settings.manage' },
      ],
    },
    { title: 'التقارير', items: [{ href: '/admin/reports', label: 'التقارير وكشوف العلامات', icon: I(FileBarChart), perm: 'reports.view' }] },
    {
      title: 'النظام',
      items: [
        { href: '/admin/users', label: 'المستخدمون', icon: I(UserCog), perm: 'users.manage' },
        { href: '/admin/permissions', label: 'الصلاحيات', icon: I(ShieldCheck), perm: 'permissions.manage' },
        { href: '/admin/audit', label: 'سجل العمليات', icon: I(History), perm: 'audit.view' },
        { href: '/admin/settings', label: 'الإعدادات والسنوات', icon: I(Settings), perm: 'settings.manage' },
      ],
    },
  ],
  TEACHER: [
    {
      items: [
        { href: '/teacher', label: 'لوحة التحكم', icon: I(Home) },
        { href: '/teacher/classes', label: 'صفوفي وموادي', icon: I(Layers), perm: 'classes.view' },
        { href: '/teacher/students', label: 'طلابي', icon: I(GraduationCap), perm: 'students.view' },
        { href: '/teacher/timetable', label: 'جدولي', icon: I(CalendarDays), perm: 'timetable.view' },
      ],
    },
    {
      title: 'العمل اليومي',
      items: [
        { href: '/teacher/attendance', label: 'الحضور والغياب', icon: I(ClipboardCheck), perm: 'attendance.record' },
        { href: '/teacher/assessments', label: 'الاختبارات والعلامات', icon: I(ClipboardList), perm: 'assessments.view' },
        { href: '/teacher/homework', label: 'الواجبات', icon: I(BookOpen), perm: 'homework.view' },
        { href: '/teacher/notes', label: 'الملاحظات التربوية', icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: 'التواصل',
      items: [
        { href: '/teacher/announcements', label: 'الإعلانات', icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/teacher/messages', label: 'الرسائل', icon: I(Mail), perm: 'messages.use' },
        { href: '/teacher/notifications', label: 'الإشعارات', icon: I(Bell) },
      ],
    },
    { title: 'التقارير', items: [{ href: '/teacher/reports', label: 'التقارير', icon: I(FileBarChart), perm: 'reports.view' }] },
  ],
  PARENT: [
    {
      items: [
        { href: '/parent', label: 'الرئيسية', icon: I(Home) },
        { href: '/parent/children', label: 'أبنائي', icon: I(Baby) },
      ],
    },
    {
      title: 'المتابعة',
      items: [
        { href: '/parent/grades', label: 'العلامات والمعدلات', icon: I(ClipboardCheck), perm: 'assessments.view' },
        { href: '/parent/attendance', label: 'الحضور والغياب', icon: I(CalendarDays), perm: 'attendance.view' },
        { href: '/parent/homework', label: 'الواجبات', icon: I(BookOpen), perm: 'homework.view' },
        { href: '/parent/timetable', label: 'الجدول المدرسي', icon: I(School), perm: 'timetable.view' },
        { href: '/parent/notes', label: 'الملاحظات', icon: I(NotebookPen), perm: 'notes.view' },
      ],
    },
    {
      title: 'التواصل',
      items: [
        { href: '/parent/announcements', label: 'الإعلانات', icon: I(Megaphone), perm: 'announcements.view' },
        { href: '/parent/messages', label: 'مراسلة المدرسة', icon: I(Mail), perm: 'messages.use' },
        { href: '/parent/notifications', label: 'الإشعارات', icon: I(Bell) },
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
          <div className="truncate font-bold text-white">{me.school.name}</div>
          <div className="text-xs text-brand-100">{role === 'ADMIN' ? 'لوحة الإدارة' : role === 'TEACHER' ? 'لوحة الأستاذ' : 'بوابة ولي الأمر'}</div>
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
          <KeyRound className="h-[18px] w-[18px]" /> تغيير كلمة المرور
        </Link>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-brand-50 hover:bg-white/10">
          <LogOut className="h-[18px] w-[18px]" /> تسجيل الخروج
        </button>
      </div>
    </nav>
  );

  return (
    <SessionProvider me={me}>
      <div className="platform min-h-screen lg:flex">
        <aside className="no-print fixed inset-y-0 right-0 z-30 hidden w-64 bg-brand-700 lg:block">{sidebar}</aside>
        {open && (
          <div className="no-print fixed inset-0 z-40 lg:hidden">
            <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
            <aside className="absolute inset-y-0 right-0 w-72 bg-brand-700 shadow-xl">
              <button onClick={() => setOpen(false)} className="absolute left-3 top-4 text-white" aria-label="إغلاق القائمة">
                <X className="h-5 w-5" />
              </button>
              {sidebar}
            </aside>
          </div>
        )}
        <div className="flex min-h-screen min-w-0 flex-1 flex-col lg:mr-64">
          <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
            <button className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="القائمة">
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex-1 truncate text-sm text-slate-500">
              {me.demoMode && <span className="ml-2 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">بيئة تجريبية</span>}
              أهلاً، <span className="font-semibold text-slate-700">{me.fullName}</span>
            </div>
            <Link href={`${base}/messages`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="الرسائل">
              <Mail className="h-5 w-5" />
              {counts.messages > 0 && <span className="absolute -top-0.5 -left-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{counts.messages}</span>}
            </Link>
            <Link href={`${base}/notifications`} className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label="الإشعارات">
              <Bell className="h-5 w-5" />
              {counts.notifications > 0 && <span className="absolute -top-0.5 -left-0.5 min-w-[18px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[18px] text-white">{counts.notifications}</span>}
            </Link>
            <div className="hidden text-left sm:block">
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
