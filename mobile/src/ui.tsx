import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronLeft, Inbox, RefreshCw } from 'lucide-react';
import { api, ApiError } from './api';

// ===================================================================== الجلسة والتنقل
export interface Me {
  id: string;
  username: string;
  fullName: string;
  role: string;
  mustChangePassword: boolean;
  children: { id: string; fullName: string }[];
  school: { name: string };
  demoMode: boolean;
}

export type Route =
  | { name: 'home' | 'timetable' | 'grades' | 'messages' | 'more' | 'children' | 'attendance' | 'homework' | 'notes' | 'announcements' | 'notifications' | 'reports' | 'profile' | 'compose' }
  | { name: 'child'; id: string }
  | { name: 'thread'; id: string };

export interface AppCtx {
  me: Me;
  child: string;
  setChild: (id: string) => void;
  go: (r: Route) => void;
  back: () => void;
  counts: { notifications: number; messages: number };
  refreshCounts: () => void;
  logout: () => void;
  toast: (msg: string, kind?: 'ok' | 'err') => void;
}
export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);

// ===================================================================== جلب البيانات
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    setLoading(true);
    setError(null);
    try {
      const d = await api.get<T>(path);
      if (n === seq.current) setData(d);
    } catch (e) {
      if (n === seq.current) setError(e instanceof ApiError ? e.message : 'حدث خطأ غير متوقع');
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    load();
  }, [load]);
  return { data, error, loading, reload: load };
}

export function DataState<T>({ q, children, empty, emptyText }: { q: { data: T | null; error: string | null; loading: boolean; reload: () => void }; children: (d: T) => ReactNode; empty?: (d: T) => boolean; emptyText?: string }) {
  if (q.loading && !q.data) return <Loader />;
  if (q.error && !q.data) return <ErrorBox text={q.error} onRetry={q.reload} />;
  if (!q.data) return null;
  if (empty?.(q.data)) return <Empty text={emptyText ?? 'لا توجد بيانات بعد'} />;
  return <>{children(q.data)}</>;
}

export function Loader({ text }: { text?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), 6000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="loader">
      <div className="spinner" />
      <div>{text ?? 'جارٍ التحميل…'}</div>
      {slow && <div className="hint">يتم تشغيل خادم المدرسة، قد يستغرق ذلك حتى دقيقة في أول فتح…</div>}
    </div>
  );
}

export function ErrorBox({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return (
    <div className="error-box">
      <AlertCircle size={28} />
      <p>{text}</p>
      {onRetry && (
        <button className="btn btn-outline" onClick={onRetry}>
          <RefreshCw size={16} /> إعادة المحاولة
        </button>
      )}
    </div>
  );
}

export function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <Inbox size={34} />
      <p>{text}</p>
    </div>
  );
}

// ===================================================================== عناصر الواجهة
export function Card({ title, action, children, className = '', onClick }: { title?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <section className={`card ${onClick ? 'tappable' : ''} ${className}`} onClick={onClick}>
      {(title || action) && (
        <header className="card-head">
          <div className="card-title">{title}</div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function Badge({ color = 'gray', children }: { color?: 'green' | 'red' | 'amber' | 'blue' | 'gray' | 'brand' | 'purple'; children: ReactNode }) {
  return <span className={`badge badge-${color}`}>{children}</span>;
}

export function Stat({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className={`stat ${tone ?? ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="kv">
      <span className="kv-k">{label}</span>
      <span className="kv-v">{value || '—'}</span>
    </div>
  );
}

export function ListItem({ icon, title, sub, end, onClick }: { icon?: ReactNode; title: ReactNode; sub?: ReactNode; end?: ReactNode; onClick?: () => void }) {
  return (
    <button className="list-item" onClick={onClick} disabled={!onClick}>
      {icon && <span className="li-icon">{icon}</span>}
      <span className="li-body">
        <span className="li-title">{title}</span>
        {sub && <span className="li-sub">{sub}</span>}
      </span>
      {end ?? (onClick && <ChevronLeft size={18} className="li-chev" />)}
    </button>
  );
}

/** اختيار الابن: يظهر فقط عند وجود أكثر من ابن */
export function ChildPicker() {
  const { me, child, setChild } = useApp();
  if (me.children.length <= 1) return null;
  return (
    <div className="chips">
      {me.children.map((c) => (
        <button key={c.id} className={`chip ${child === c.id ? 'active' : ''}`} onClick={() => setChild(c.id)}>
          {c.fullName.split(' ')[0]}
        </button>
      ))}
    </div>
  );
}

export function NoChildren() {
  return <Empty text="لا يوجد أبناء مرتبطون بحسابك. يرجى التواصل مع إدارة المدرسة." />;
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="page-title">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}
