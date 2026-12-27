import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertCircle, ChevronLeft, Inbox, RefreshCw } from 'lucide-react';
import { api, ApiError } from './api';

// ===================================================================== الجلسة والتنقل
export interface Me {
  id: string;
  username: string;
  fullName: string;
  role: string;
  teacherId?: string;
  permissions: string[];
  mustChangePassword: boolean;
  school: { name: string };
  demoMode: boolean;
}

/** المواد والمستويات المسندة للمعلم في السنة الحالية (/my/teaching) */
export interface SectionSubject {
  id: string;
  weeklyPeriods: number;
  coefficient: number;
  subject: { id: string; name: string; code: string };
  section: { id: string; name: string; gradeLevel: { name: string }; _count: { enrollments: number } };
}
export interface MyTeaching {
  sectionSubjects: SectionSubject[];
  homeroom: { id: string; name: string; gradeLevel: { name: string } }[];
}
export const ssLabel = (s: SectionSubject) => `${s.subject.name} — ${sectionLabel(s.section)}`;
export const sectionLabel = (s: { name: string; gradeLevel: { name: string } }) => (s.name ? `${s.gradeLevel.name} — مجموعة ${s.name}` : s.gradeLevel.name);
/** المستويات المميزة التي يدرّسها المعلم أو يشرف عليها */
export function mySections(t: MyTeaching | null) {
  const map = new Map<string, { id: string; name: string; gradeLevel: { name: string } }>();
  for (const s of t?.sectionSubjects ?? []) map.set(s.section.id, s.section);
  for (const h of t?.homeroom ?? []) map.set(h.id, h);
  return [...map.values()];
}

export type Route =
  | { name: 'home' | 'attendance' | 'grades' | 'homework' | 'more' | 'classes' | 'students' | 'timetable' | 'notes' | 'announcements' | 'notifications' | 'messages' | 'compose' | 'profile' | 'activity' | 'newAnnouncement' }
  | { name: 'class'; id: string }
  | { name: 'student'; id: string }
  | { name: 'thread'; id: string }
  | { name: 'assessment'; id: string }
  | { name: 'assessmentForm'; id?: string; ss?: string }
  | { name: 'homeworkDetail'; id: string }
  | { name: 'homeworkForm'; id?: string; ss?: string }
  | { name: 'noteForm'; id?: string; studentId?: string }
  | { name: 'sheet'; sectionId: string; date: string; periodNo: number };

export interface AppCtx {
  me: Me;
  can: (p: string) => boolean;
  teaching: MyTeaching | null;
  reloadTeaching: () => void;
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

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="page-title">
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
  );
}

// ===================================================================== عناصر النماذج
export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="field">
      <label className="field-label">{label}</label>
      {children}
      {hint && <div className="muted small">{hint}</div>}
    </div>
  );
}

export function Select({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <select className="input select" value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** اختيار مادة/مستوى من تكليفات المعلم (يظهر كأزرار قابلة للتمرير) */
export function SSChips({ value, onChange, all }: { value: string; onChange: (v: string) => void; all?: string }) {
  const { teaching } = useApp();
  const list = teaching?.sectionSubjects ?? [];
  if (!list.length) return null;
  return (
    <div className="chips scroll">
      {all !== undefined && (
        <button className={`chip ${value === '' ? 'active' : ''}`} onClick={() => onChange('')}>
          {all}
        </button>
      )}
      {list.map((s) => (
        <button key={s.id} className={`chip ${value === s.id ? 'active' : ''}`} onClick={() => onChange(s.id)}>
          {s.subject.name} · {sectionLabel(s.section)}
        </button>
      ))}
    </div>
  );
}

/** اختيار مستوى من مستويات المعلم */
export function SectionChips({ value, onChange, all }: { value: string; onChange: (v: string) => void; all?: string }) {
  const { teaching } = useApp();
  const list = mySections(teaching);
  if (!list.length) return null;
  return (
    <div className="chips scroll">
      {all !== undefined && (
        <button className={`chip ${value === '' ? 'active' : ''}`} onClick={() => onChange('')}>
          {all}
        </button>
      )}
      {list.map((s) => (
        <button key={s.id} className={`chip ${value === s.id ? 'active' : ''}`} onClick={() => onChange(s.id)}>
          {sectionLabel(s)}
        </button>
      ))}
    </div>
  );
}

export function NoTeaching() {
  return <Empty text="لم تُسند إليك أي مادة في السنة الحالية بعد. تواصل مع إدارة المدرسة." />;
}

/** تأكيد إجراء (نافذة النظام) */
export const confirmAction = (msg: string) => Promise.resolve(window.confirm(msg));
