import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Network } from '@capacitor/network';
import { Preferences } from '@capacitor/preferences';
import { ArrowRight, Bell, BookOpen, ClipboardCheck, GraduationCap, Home, LayoutGrid, WifiOff } from 'lucide-react';
import { api, ApiError, loadToken, setToken, setUnauthorizedHandler } from './api';
import { AppCtx, Ctx, ErrorBox, Loader, Me, MyTeaching, Route } from './ui';
import { HomeScreen } from './screens/home';
import { ClassesScreen, ClassScreen, StudentScreen, StudentsScreen, TimetableScreen } from './screens/teaching';
import { AttendanceScreen, SheetScreen } from './screens/attendance';
import { AssessmentFormScreen, AssessmentScreen, AssessmentsScreen } from './screens/grades';
import { HomeworkDetailScreen, HomeworkFormScreen, HomeworkScreen } from './screens/homework';
import { NoteFormScreen, NotesScreen } from './screens/notes';
import { AnnouncementsScreen, ComposeScreen, MessagesScreen, NewAnnouncementScreen, NotificationsScreen, routeForLink, ThreadScreen } from './screens/comm';
import { ActivityScreen, ensureNotificationPermission, ForcedChangeScreen, LoginScreen, MoreScreen, notificationsEnabled, ProfileScreen } from './screens/account';

const TABS = [
  { name: 'home', label: 'الرئيسية', icon: Home },
  { name: 'attendance', label: 'الحضور', icon: ClipboardCheck },
  { name: 'grades', label: 'العلامات', icon: GraduationCap },
  { name: 'homework', label: 'الواجبات', icon: BookOpen },
  { name: 'more', label: 'المزيد', icon: LayoutGrid },
] as const;
const TAB_NAMES = TABS.map((t) => t.name) as string[];

const TITLES: Record<string, string> = {
  home: 'مدرسة فافين – المعلمون',
  attendance: 'الحضور والغياب',
  sheet: 'ورقة الحضور',
  grades: 'العلامات والتقييمات',
  assessment: 'إدخال العلامات',
  assessmentForm: 'بيانات التقييم',
  homework: 'الواجبات',
  homeworkDetail: 'تفاصيل الواجب',
  homeworkForm: 'واجب',
  more: 'المزيد',
  classes: 'مستوياتي وموادي',
  class: 'المادة والمستوى',
  students: 'طلابي',
  student: 'ملف الطالب',
  timetable: 'جدولي',
  notes: 'الملاحظات',
  noteForm: 'ملاحظة',
  announcements: 'الإعلانات والتعاميم',
  newAnnouncement: 'إعلان جديد',
  notifications: 'التنبيهات',
  messages: 'الرسائل',
  thread: 'محادثة',
  compose: 'رسالة جديدة',
  profile: 'الملف الشخصي',
  activity: 'سجل أنشطتي',
};

type Phase = { kind: 'boot' } | { kind: 'login' } | { kind: 'error'; message: string } | { kind: 'ready'; me: Me };

export default function App() {
  const [phase, setPhase] = useState<Phase>({ kind: 'boot' });
  const [stack, setStack] = useState<Route[]>([{ name: 'home' }]);
  const [teaching, setTeaching] = useState<MyTeaching | null>(null);
  const [counts, setCounts] = useState({ notifications: 0, messages: 0 });
  const [toastMsg, setToastMsg] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const [online, setOnline] = useState(true);
  const scroller = useRef<HTMLDivElement>(null);

  const toast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToastMsg({ text, kind });
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const logout = useCallback(async () => {
    await setToken(null);
    setStack([{ name: 'home' }]);
    setPhase({ kind: 'login' });
  }, []);

  const reloadTeaching = useCallback(() => {
    api.get<MyTeaching>('/my/teaching').then(setTeaching).catch(() => undefined);
  }, []);

  /** تحميل بيانات الحساب، مع رفض أي حساب ليس معلماً (الخادم يرفضه أيضاً عند الدخول) */
  const loadMe = useCallback(async () => {
    try {
      const me = await api.get<Me>('/auth/me');
      if (me.role !== 'TEACHER') {
        await setToken(null);
        setPhase({ kind: 'login' });
        toast('هذا التطبيق مخصص للمعلمين فقط', 'err');
        return;
      }
      setPhase({ kind: 'ready', me });
      if (!me.mustChangePassword) reloadTeaching();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return logout();
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : 'حدث خطأ' });
    }
  }, [logout, toast, reloadTeaching]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      toast('انتهت الجلسة، يرجى تسجيل الدخول مجدداً', 'err');
      logout();
    });
    (async () => {
      if (Capacitor.isNativePlatform()) {
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        StatusBar.setBackgroundColor({ color: '#048442' }).catch(() => undefined);
        StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
        const s = await Network.getStatus();
        setOnline(s.connected);
        Network.addListener('networkStatusChange', (st) => setOnline(st.connected));
      }
      const t = await loadToken();
      if (t) await loadMe();
      else setPhase({ kind: 'login' });
      if (Capacitor.isNativePlatform()) (await import('@capacitor/splash-screen')).SplashScreen.hide().catch(() => undefined);
    })();
  }, [loadMe, logout, toast]);

  const onLoggedIn = async (token: string) => {
    await setToken(token);
    // لا نرسل إشعارات عن أحداث سابقة لتسجيل الدخول
    await Preferences.set({ key: 'notifySince', value: new Date().toISOString() });
    setPhase({ kind: 'boot' });
    await loadMe();
    if (await notificationsEnabled()) ensureNotificationPermission().catch(() => undefined);
  };

  const go = useCallback((r: Route) => {
    setStack((s) => (TAB_NAMES.includes(r.name) ? [r] : [...s, r]));
    scroller.current?.scrollTo(0, 0);
  }, []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s[0].name !== 'home' ? [{ name: 'home' }] : s)), []);

  const refreshCounts = useCallback(async () => {
    try {
      const [n, m] = await Promise.all([api.get<{ count: number }>('/notifications/count'), api.get<{ count: number }>('/messages/unread-count')]);
      setCounts({ notifications: n.count, messages: m.count });
    } catch {
      /* يُعاد المحاولة لاحقاً */
    }
  }, []);

  const ready = phase.kind === 'ready';
  // تحديث العدادات دورياً أثناء فتح التطبيق، وفتح الشاشة المطلوبة عند النقر على إشعار
  useEffect(() => {
    if (!ready) return;
    const openPending = async () => {
      const link = (await Preferences.get({ key: 'pendingLink' })).value;
      if (link !== null) {
        await Preferences.remove({ key: 'pendingLink' });
        go(routeForLink(link || null));
      }
    };
    refreshCounts();
    openPending();
    const t = setInterval(refreshCounts, 60_000);
    const sub = CapApp.addListener('resume', () => {
      refreshCounts();
      openPending();
    });
    return () => {
      clearInterval(t);
      sub.then((h) => h.remove());
    };
  }, [ready, refreshCounts, go]);

  // زر الرجوع في أندرويد
  const stackRef = useRef(stack);
  stackRef.current = stack;
  useEffect(() => {
    const sub = CapApp.addListener('backButton', () => {
      const s = stackRef.current;
      if (s.length > 1 || s[0].name !== 'home') back();
      else CapApp.minimizeApp();
    });
    return () => {
      sub.then((h) => h.remove());
    };
  }, [back]);

  if (phase.kind === 'boot')
    return (
      <div className="boot splash">
        <img className="splash-logo" src="./logo-vertical.png" alt="مدرسة فافين" />
        <div className="splash-credit">تمت برمجة وتطوير التطبيق من قبل <b>زياد طحان</b></div>
        <Loader text="جارٍ التحميل…" />
      </div>
    );
  if (phase.kind === 'login') return <><LoginScreen onLoggedIn={onLoggedIn} />{toastMsg && <div className={`toast ${toastMsg.kind}`}>{toastMsg.text}</div>}</>;
  if (phase.kind === 'error')
    return (
      <div className="boot">
        <img src="./symbol.png" alt="" />
        <ErrorBox text={phase.message} onRetry={() => { setPhase({ kind: 'boot' }); loadMe(); }} />
        <button className="btn btn-outline" onClick={logout}>تسجيل الخروج</button>
      </div>
    );

  const me = phase.me;
  if (me.mustChangePassword) return <ForcedChangeScreen username={me.username} onDone={onLoggedIn} onLogout={logout} />;

  const route = stack[stack.length - 1];
  const rootTab = stack[0].name;
  const can = (p: string) => me.permissions.includes(p);
  const ctx: AppCtx = { me, can, teaching, reloadTeaching, go, back, counts, refreshCounts, logout, toast };
  const canBack = stack.length > 1;

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <header className="topbar">
          {canBack ? (
            <button className="icon-btn" onClick={back} aria-label="رجوع">
              <ArrowRight size={22} />
            </button>
          ) : (
            <img className="top-logo" src="./symbol.png" alt="" />
          )}
          <div className="top-title">{TITLES[route.name]}</div>
          <button className="icon-btn bell" onClick={() => go({ name: 'notifications' })} aria-label="التنبيهات">
            <Bell size={21} />
            {counts.notifications > 0 && <span className="bell-count">{counts.notifications > 99 ? '99+' : counts.notifications}</span>}
          </button>
        </header>
        {!online && (
          <div className="offline">
            <WifiOff size={15} /> لا يوجد اتصال بالإنترنت
          </div>
        )}
        <main className="content" ref={scroller} key={stack.length + route.name + ('id' in route ? route.id : '')}>
          <Screen route={route} />
        </main>
        <nav className="tabbar">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = rootTab === t.name;
            return (
              <button key={t.name} className={`tab ${active ? 'active' : ''}`} onClick={() => go({ name: t.name })}>
                <span className="tab-icon">
                  <Icon size={22} />
                  {t.name === 'more' && counts.messages > 0 && <span className="tab-dot">{counts.messages}</span>}
                </span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
        {toastMsg && <div className={`toast ${toastMsg.kind}`}>{toastMsg.text}</div>}
      </div>
    </Ctx.Provider>
  );
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case 'home': return <HomeScreen />;
    case 'attendance': return <AttendanceScreen />;
    case 'sheet': return <SheetScreen sectionId={route.sectionId} date={route.date} periodNo={route.periodNo} />;
    case 'grades': return <AssessmentsScreen />;
    case 'assessment': return <AssessmentScreen id={route.id} />;
    case 'assessmentForm': return <AssessmentFormScreen id={route.id} ss={route.ss} />;
    case 'homework': return <HomeworkScreen />;
    case 'homeworkDetail': return <HomeworkDetailScreen id={route.id} />;
    case 'homeworkForm': return <HomeworkFormScreen id={route.id} ss={route.ss} />;
    case 'more': return <MoreScreen />;
    case 'classes': return <ClassesScreen />;
    case 'class': return <ClassScreen id={route.id} />;
    case 'students': return <StudentsScreen />;
    case 'student': return <StudentScreen id={route.id} />;
    case 'timetable': return <TimetableScreen />;
    case 'notes': return <NotesScreen />;
    case 'noteForm': return <NoteFormScreen id={route.id} studentId={route.studentId} />;
    case 'announcements': return <AnnouncementsScreen />;
    case 'newAnnouncement': return <NewAnnouncementScreen />;
    case 'notifications': return <NotificationsScreen />;
    case 'messages': return <MessagesScreen />;
    case 'thread': return <ThreadScreen id={route.id} />;
    case 'compose': return <ComposeScreen />;
    case 'profile': return <ProfileScreen onToken={async (t) => { await setToken(t); }} />;
    case 'activity': return <ActivityScreen />;
  }
}
