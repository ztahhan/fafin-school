import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { Bell, CalendarClock, Eye, EyeOff, History, KeyRound, Layers, LogOut, Megaphone, MessageCircle, NotebookPen, ShieldCheck, UserRound, Users } from 'lucide-react';
import { api, ApiError } from '../api';
import { Card, DataState, ListItem, mySections, PageTitle, Route, Row, sectionLabel, useApi, useApp } from '../ui';
import { ACTIVITY_LABELS, CLIENT_LABELS, fmtDateTime } from '../format';

export const APP_VERSION = '1.0.0';

// ===================================================================== تسجيل الدخول
export function LoginScreen({ onLoggedIn }: { onLoggedIn: (token: string) => void }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slow, setSlow] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return setError('أدخل اسم المستخدم وكلمة المرور');
    setBusy(true);
    setError(null);
    const t = setTimeout(() => setSlow(true), 6000);
    try {
      const r = await api.login(username.trim(), password);
      onLoggedIn(r.accessToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تسجيل الدخول');
    } finally {
      clearTimeout(t);
      setSlow(false);
      setBusy(false);
    }
  };
  return (
    <div className="login">
      <div className="login-brand">
        <img src="./logo-vertical.png" alt="مدرسة فافين" />
        <div className="login-app">تطبيق المعلمين</div>
      </div>
      <form className="login-card" onSubmit={submit}>
        <h2>تسجيل الدخول</h2>
        <p className="muted small">استخدم حساب المعلم نفسه المستخدم في منصة المدرسة</p>
        <label className="field-label">اسم المستخدم</label>
        <input className="input" dir="ltr" autoCapitalize="none" autoCorrect="off" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
        <label className="field-label">كلمة المرور</label>
        <div className="pw">
          <input className="input" dir="ltr" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="button" onClick={() => setShow(!show)} aria-label="إظهار كلمة المرور">
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {error && <div className="form-error">{error}</div>}
        <button className="btn block" disabled={busy}>
          {busy ? 'جارٍ الدخول…' : 'دخول'}
        </button>
        {slow && <p className="hint center">يتم تشغيل خادم المدرسة، قد يستغرق ذلك حتى دقيقة…</p>}
        <p className="muted small center">التطبيق مخصص للمعلمين فقط. يستخدم أولياء الأمور تطبيقهم الخاص، وتستخدم الإدارة منصة الويب.</p>
      </form>
    </div>
  );
}

// ===================================================================== تغيير كلمة المرور
export function ChangePasswordForm({ username, forced, onDone }: { username: string; forced?: boolean; onDone: (token: string) => void }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next.length < 8 || !/[A-Za-z؀-ۿ]/.test(next) || !/\d/.test(next)) return setError('يجب أن تتكون كلمة المرور من 8 أحرف على الأقل وتحتوي على حروف وأرقام');
    if (next !== confirm) return setError('كلمتا المرور غير متطابقتين');
    setBusy(true);
    try {
      await api.post('/auth/change-password', { currentPassword: cur, newPassword: next });
      // تغيير كلمة المرور يبطل الرموز السابقة؛ نحصل على رمز جديد للتطبيق
      const r = await api.login(username, next);
      onDone(r.accessToken);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر تغيير كلمة المرور');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit}>
      {forced && <div className="note-box amber">لأمان حسابك، يجب تغيير كلمة المرور المؤقتة قبل المتابعة.</div>}
      <label className="field-label">كلمة المرور الحالية</label>
      <input className="input" dir="ltr" type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
      <label className="field-label">كلمة المرور الجديدة</label>
      <input className="input" dir="ltr" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
      <label className="field-label">تأكيد كلمة المرور الجديدة</label>
      <input className="input" dir="ltr" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      {error && <div className="form-error">{error}</div>}
      <button className="btn block" disabled={busy || !cur || !next}>
        {busy ? 'جارٍ الحفظ…' : 'حفظ كلمة المرور'}
      </button>
    </form>
  );
}

export function ForcedChangeScreen({ username, onDone, onLogout }: { username: string; onDone: (t: string) => void; onLogout: () => void }) {
  return (
    <div className="login">
      <div className="login-brand small-brand">
        <img src="./symbol.png" alt="" />
      </div>
      <div className="login-card">
        <h2>تغيير كلمة المرور</h2>
        <ChangePasswordForm username={username} forced onDone={onDone} />
        <button className="btn btn-outline block" onClick={onLogout}>
          تسجيل الخروج
        </button>
      </div>
    </div>
  );
}

// ===================================================================== الإشعارات على الجهاز
export async function notificationsEnabled() {
  return (await Preferences.get({ key: 'notifyEnabled' })).value !== 'false';
}

export async function ensureNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  let p = await LocalNotifications.checkPermissions();
  if (p.display === 'prompt' || p.display === 'prompt-with-rationale') p = await LocalNotifications.requestPermissions();
  return p.display === 'granted';
}

// ===================================================================== الملف الشخصي والإعدادات
export function ProfileScreen({ onToken }: { onToken: (t: string) => void }) {
  const { me, logout, toast, teaching } = useApp();
  const [notify, setNotify] = useState(true);
  const [perm, setPerm] = useState<boolean | null>(null);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    notificationsEnabled().then(setNotify);
    if (Capacitor.isNativePlatform())
      import('@capacitor/local-notifications').then(({ LocalNotifications }) => LocalNotifications.checkPermissions().then((p) => setPerm(p.display === 'granted')));
  }, []);
  const toggle = async () => {
    const v = !notify;
    if (v && Capacitor.isNativePlatform()) {
      const ok = await ensureNotificationPermission();
      setPerm(ok);
      if (!ok) return toast('يرجى السماح للتطبيق بالإشعارات من إعدادات الهاتف', 'err');
    }
    await Preferences.set({ key: 'notifyEnabled', value: String(v) });
    setNotify(v);
    toast(v ? 'تم تفعيل الإشعارات' : 'تم إيقاف الإشعارات');
  };
  return (
    <div className="stack">
      <div className="profile-head">
        <div className="avatar lg">{me.fullName.charAt(0)}</div>
        <div>
          <h1>{me.fullName}</h1>
          <p>معلم · {me.school.name}</p>
        </div>
      </div>
      <Card title="بيانات الحساب">
        <Row label="اسم المستخدم" value={<span dir="ltr">{me.username}</span>} />
        <Row label="المواد والمستويات المسندة" value={teaching ? teaching.sectionSubjects.length : '…'} />
        <Row label="المستويات" value={teaching ? mySections(teaching).map(sectionLabel).join('، ') || 'لا يوجد' : '…'} />
        {teaching && teaching.homeroom.length > 0 && <Row label="مشرف على" value={teaching.homeroom.map(sectionLabel).join('، ')} />}
      </Card>
      <Card title="الإشعارات">
        <div className="switch-row">
          <div>
            <div>إشعارات المدرسة على الهاتف</div>
            <div className="muted small">تكليف جديد، تعميم من الإدارة، تذكير بتسجيل الحضور، اعتماد العلامات أو إعادتها، رسائل الإدارة وأولياء الأمور</div>
            {Capacitor.isNativePlatform() && perm === false && notify && <div className="form-error small">الإذن بالإشعارات غير ممنوح على هذا الهاتف</div>}
          </div>
          <button className={`switch ${notify ? 'on' : ''}`} onClick={toggle} aria-pressed={notify} aria-label="تفعيل الإشعارات">
            <span />
          </button>
        </div>
      </Card>
      <Card title="الأمان">
        {changing ? (
          <ChangePasswordForm
            username={me.username}
            onDone={(t) => {
              onToken(t);
              setChanging(false);
              toast('تم تغيير كلمة المرور بنجاح');
            }}
          />
        ) : (
          <ListItem icon={<KeyRound size={18} />} title="تغيير كلمة المرور" onClick={() => setChanging(true)} />
        )}
      </Card>
      <button className="btn btn-danger block" onClick={logout}>
        <LogOut size={17} /> تسجيل الخروج
      </button>
      <p className="muted small center">إصدار التطبيق {APP_VERSION}</p>
    </div>
  );
}

// ===================================================================== المزيد
export function MoreScreen() {
  const { go, counts } = useApp();
  const items: { icon: React.ReactNode; title: string; sub: string; r: Route }[] = [
    { icon: <Layers size={19} />, title: 'مستوياتي وموادي', sub: 'المستويات والمواد المسندة إليك', r: { name: 'classes' } },
    { icon: <Users size={19} />, title: 'طلابي', sub: 'الطلاب حسب المستوى', r: { name: 'students' } },
    { icon: <CalendarClock size={19} />, title: 'جدولي الأسبوعي', sub: 'الحصص حسب الأيام', r: { name: 'timetable' } },
    { icon: <NotebookPen size={19} />, title: 'الملاحظات والتقييمات', sub: 'ملاحظات تربوية على الطلاب', r: { name: 'notes' } },
    { icon: <Megaphone size={19} />, title: 'الإعلانات والتعاميم', sub: 'تعاميم الإدارة وإعلانات المستويات', r: { name: 'announcements' } },
    { icon: <MessageCircle size={19} />, title: 'الرسائل', sub: counts.messages ? `${counts.messages} غير مقروءة` : 'التواصل مع الإدارة وأولياء الأمور', r: { name: 'messages' } },
    { icon: <Bell size={19} />, title: 'التنبيهات', sub: counts.notifications ? `${counts.notifications} غير مقروء` : 'كل التنبيهات', r: { name: 'notifications' } },
    { icon: <History size={19} />, title: 'سجل أنشطتي', sub: 'العمليات التي قمت بها في النظام', r: { name: 'activity' } },
    { icon: <UserRound size={19} />, title: 'الملف الشخصي والإعدادات', sub: 'الحساب، الإشعارات، كلمة المرور', r: { name: 'profile' } },
  ];
  return (
    <div className="stack">
      <PageTitle title="المزيد" />
      <Card className="flush">
        {items.map((i) => (
          <ListItem key={i.title} icon={i.icon} title={i.title} sub={i.sub} onClick={() => go(i.r)} />
        ))}
      </Card>
      <div className="secure-note">
        <ShieldCheck size={16} /> تعرض بيانات المستويات والمواد المسندة إليك فقط
      </div>
    </div>
  );
}

// ===================================================================== سجل الأنشطة
interface Activity {
  id: string;
  action: string;
  entity: string;
  createdAt: string;
  client: string | null;
  title: string | null;
}

/** سجل عمليات المعلم نفسه (GET /my/activity) */
export function ActivityScreen() {
  const [page, setPage] = useState(1);
  const q = useApi<{ items: Activity[]; total: number; page: number; pageSize: number }>(`/my/activity?page=${page}`);
  return (
    <div className="stack">
      <PageTitle title="سجل أنشطتي" sub="العمليات المسجلة باسمك من المنصة والتطبيق" />
      <DataState q={q} empty={(d) => d.items.length === 0} emptyText="لا توجد عمليات مسجلة بعد">
        {(d) => (
          <>
            <Card className="flush">
              <ul className="timeline padded">
                {d.items.map((a) => (
                  <li key={a.id} className={a.action === 'LOGIN_FAILED' ? 'warn' : ''}>
                    <div className="strong">{ACTIVITY_LABELS[a.action] ?? a.action}</div>
                    {a.title && <div className="small">{a.title}</div>}
                    <div className="muted small">
                      {fmtDateTime(a.createdAt)}
                      {a.client ? ` · ${CLIENT_LABELS[a.client] ?? a.client}` : ''}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
            <div className="pager">
              <button className="btn btn-sm btn-soft" disabled={page <= 1} onClick={() => setPage(page - 1)}>السابق</button>
              <span className="muted small">صفحة {d.page} من {Math.max(1, Math.ceil(d.total / d.pageSize))}</span>
              <button className="btn btn-sm btn-soft" disabled={d.page * d.pageSize >= d.total} onClick={() => setPage(page + 1)}>التالي</button>
            </div>
          </>
        )}
      </DataState>
    </div>
  );
}
