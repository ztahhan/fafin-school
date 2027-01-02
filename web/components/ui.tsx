'use client';
import { useT } from '@/lib/lang';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Inbox, Loader2, Search, X } from 'lucide-react';
import { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes, TextareaHTMLAttributes, useEffect, useRef } from 'react';

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

// ------------------------------------------------------------------ أزرار
type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'success' | 'warning';
const variants: Record<Variant, string> = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 shadow-sm',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  success: 'bg-emerald-700 text-white hover:bg-emerald-800 shadow-sm',
  warning: 'bg-amber-700 text-white hover:bg-amber-800 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100',
};

export function Button({ variant = 'primary', size = 'md', loading, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md'; loading?: boolean }) {
  return (
    <button
      data-btn
      {...rest}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 whitespace-nowrap',
        size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm',
        variants[variant],
        className,
      )}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function LinkButton({ href, children, variant = 'secondary', size = 'md', className }: { href: string; children: ReactNode; variant?: Variant; size?: 'sm' | 'md'; className?: string }) {
  return (
    <Link href={href} data-btn className={cn('inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition-colors whitespace-nowrap', size === 'sm' ? 'px-2.5 py-1.5 text-xs' : 'px-4 py-2 text-sm', variants[variant], className)}>
      {children}
    </Link>
  );
}

// ------------------------------------------------------------------ حقول
export const inputCls = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-100';

export function Field({ label, required, hint, error, children, className }: { label: string; required?: boolean; hint?: string; error?: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1 block text-sm font-medium text-slate-700">
        {label} {required && <span className="text-red-500">*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

/** العرض الكامل افتراضي، ويتنحى حين تحدد الصفحة عرضاً بنفسها */
const sized = (c?: string) => (/(^|\s)!?w-/.test(c ?? '') ? inputCls.replace('w-full', 'max-w-full') : inputCls);
export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(sized(props.className), props.className)} />;
}
export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea rows={3} {...props} className={cn(inputCls, props.className)} />;
}
export function Select({ options, placeholder, className, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { options: { value: string; label: string }[]; placeholder?: string }) {
  return (
    <select {...rest} className={cn(sized(className), 'pe-8', className)}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
export function Checkbox({ label, name, checked, onChange, disabled }: { label: ReactNode; /** اسم لقارئ الشاشة حين لا يظهر نص */ name?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className={cn('inline-flex items-center gap-2 text-sm', disabled ? 'opacity-60' : 'cursor-pointer')}>
      <input type="checkbox" aria-label={name} className="h-4 w-4 rounded border-slate-300 accent-brand-700" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = tx('بحث…'), className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={cn(inputCls, 'ps-9')} />
    </div>
  );
}

// ------------------------------------------------------------------ تخطيط
export function Card({ children, className, title, actions, padded = true }: { children: ReactNode; className?: string; title?: ReactNode; actions?: ReactNode; padded?: boolean }) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-brand-100 bg-white shadow-sm print-area', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-100 px-4 py-3">
          {title && <h2 className="text-base font-bold text-ink">{title}</h2>}
          {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
        </header>
      )}
      <div className={padded ? 'p-4' : ''}>{children}</div>
    </section>
  );
}

/** hero لافتة ملونة للصفحة الرئيسية في كل لوحة، ولغيرها عنوان تليه نقطة حرف الحمراء */
export function PageHeader({ title, subtitle, actions, back, hero }: { title: string; subtitle?: ReactNode; actions?: ReactNode; back?: string; hero?: boolean }) {
  if (hero)
    return (
      <div data-screen className="relative flex items-center gap-4 overflow-hidden rounded-3xl bg-brand-700 px-5 py-6 text-white sm:px-8 sm:py-7">
        <span aria-hidden className="absolute -top-12 end-24 h-28 w-28 rounded-full bg-sun max-sm:end-16 max-sm:h-20 max-sm:w-20" />
        <span aria-hidden className="absolute -bottom-10 end-48 h-20 w-20 rounded-full bg-mint max-sm:hidden" />
        <span aria-hidden className="absolute -bottom-24 -end-10 h-52 w-52 rounded-full bg-brand-600" />
        <div className="relative min-w-0 flex-1">
          <h1 className="font-display text-2xl font-extrabold leading-snug sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-brand-50 sm:text-base">{subtitle}</p>}
          {actions && <div className="no-print mt-3 flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={84} height={84} className="relative h-16 w-16 shrink-0 sm:h-[84px] sm:w-[84px]" />
      </div>
    );
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        {back && (
          <Link href={back} className="no-print mb-1 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
            <ChevronRight className="h-4 w-4 ltr:-scale-x-100" /> {tx('رجوع')}
          </Link>
        )}
        <h1 className="font-display text-2xl font-extrabold leading-snug text-ink sm:text-[1.75rem]">{title}<span aria-hidden className="ms-1.5 inline-block h-2.5 w-2.5 rounded-full bg-dot" /></h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

const badgeColors = {
  gray: 'bg-slate-100 text-slate-700',
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  blue: 'bg-sky-50 text-sky-700 ring-sky-200',
  brand: 'bg-brand-50 text-brand-800 ring-brand-200',
  purple: 'bg-violet-50 text-violet-700 ring-violet-200',
};
export function Badge({ children, color = 'gray' }: { children: ReactNode; color?: keyof typeof badgeColors }) {
  return <span className={cn('inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent whitespace-nowrap', badgeColors[color])}>{children}</span>;
}

/** لون البطاقة، ثم لون أيقونتها، ثم نقطة الزاوية */
const STAT_COLORS = {
  brand: ['border-brand-100 bg-brand-50', 'bg-brand-700 text-white', 'bg-brand-200/70'],
  amber: ['border-amber-200 bg-[#fff8e1]', 'bg-sun text-ink', 'bg-sun/50'],
  red: ['border-red-200 bg-[#fff0ed]', 'bg-dot text-white', 'bg-dot/25'],
  blue: ['border-sky-200 bg-sky-50', 'bg-sky-600 text-white', 'bg-sky-300/50'],
  purple: ['border-violet-200 bg-violet-50', 'bg-violet-600 text-white', 'bg-violet-300/50'],
  green: ['border-emerald-200 bg-[#e9f9f4]', 'bg-mint text-ink', 'bg-mint/40'],
};
export function StatCard({ label, value, icon, color = 'brand', href, hint }: { label: string; value: ReactNode; icon?: ReactNode; color?: 'brand' | 'amber' | 'red' | 'blue' | 'purple' | 'green'; href?: string; hint?: string }) {
  const [card, chip, dot] = STAT_COLORS[color];
  const body = (
    <div className={cn('relative flex h-full items-center gap-3 overflow-hidden rounded-2xl border p-4 transition max-sm:flex-col max-sm:items-start max-sm:gap-2 max-sm:p-3', card, href && 'hover:-translate-y-0.5 hover:shadow-md motion-reduce:transform-none')}>
      <span aria-hidden data-screen className={cn('absolute -end-5 -top-6 h-12 w-12 rounded-full', dot)} />
      {icon && <div data-screen className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl [&>svg]:h-5 [&>svg]:w-5', chip)}>{icon}</div>}
      <div className="relative min-w-0">
        <div className="text-xl font-bold text-ink tabular sm:text-2xl">{value}</div>
        <div className="text-sm leading-snug text-slate-600">{label}</div>
        {hint && <div className="text-xs text-slate-600">{hint}</div>}
      </div>
    </div>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

// ------------------------------------------------------------------ جداول
export function Table({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full min-w-max text-sm">{children}</table>
    </div>
  );
}
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <th className={cn('border-b border-brand-100 bg-brand-50 px-3 py-2.5 text-start text-xs font-bold text-brand-900', className)}>{children}</th>;
}
export function Td({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) {
  return <td colSpan={colSpan} className={cn('border-b border-slate-100 px-3 py-2.5 align-middle', className)}>{children}</td>;
}

export function Loading({ text }: { text?: string }) {
  const t = useT();
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-slate-500">
      <Loader2 className="h-5 w-5 animate-spin" /> {text ?? t('جارٍ التحميل…')}
    </div>
  );
}
export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      {message}
      {onRetry && (
        <button onClick={onRetry} className="ms-3 font-medium underline">
          {tx('إعادة المحاولة')}
        </button>
      )}
    </div>
  );
}
export function Empty({ text = tx('لا توجد بيانات'), children }: { text?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center text-slate-400">
      <Inbox className="h-10 w-10" />
      <p className="text-sm">{text}</p>
      {children}
    </div>
  );
}

/** يعرض التحميل/الخطأ/الفراغ تلقائياً */
export function DataState<T>({ loading, error, data, reload, empty, children }: { loading: boolean; error: string | null; data: T | null; reload?: () => void; empty?: (d: T) => boolean; children: (d: T) => ReactNode }) {
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;
  if (empty?.(data)) return <Empty />;
  return <>{children(data)}</>;
}

export function Pagination({ page, pageSize, total, onChange }: { page: number; pageSize: number; total: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600 no-print" data-pagination>
      <span>
        {tx('{0} سجل — صفحة {1} من {2}', total, page, pages)}
      </span>
      <div className="flex gap-1">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronRight className="h-4 w-4 ltr:-scale-x-100" /> {tx('السابق')}
        </Button>
        <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          {tx('التالي')} <ChevronLeft className="h-4 w-4 ltr:-scale-x-100" />
        </Button>
      </div>
    </div>
  );
}

/** يمرّر شريط التبويبات أفقياً حتى يظهر التبويب المفتوح (الشاشات الضيقة) */
export function useActiveTab<T extends HTMLElement>(active: unknown) {
  const bar = useRef<T>(null);
  useEffect(() => {
    const b = bar.current, on = b?.querySelector('[data-active=true]');
    if (!b || !on) return;
    const x = b.getBoundingClientRect(), y = on.getBoundingClientRect();
    if (y.left < x.left || y.right > x.right) b.scrollBy({ left: (y.left + y.right - x.left - x.right) / 2, behavior: 'instant' });
  }, [active]);
  return bar;
}

export function Tabs({ tabs, value, onChange }: { tabs: { value: string; label: ReactNode }[]; value: string; onChange: (v: string) => void }) {
  const bar = useActiveTab<HTMLDivElement>(value);
  return (
    <div ref={bar} className="no-print mb-4 flex gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none]">
      {tabs.map((t) => (
        <button
          key={t.value}
          data-active={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn('whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors', value === t.value ? 'bg-sun font-bold text-ink' : 'text-slate-600 hover:bg-brand-100 hover:text-brand-900')}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ نافذة منبثقة
export function Modal({ open, onClose, title, children, footer, size = 'md' }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    // Escape يغلق النافذة العليا وحدها، فلا يضيع نموذج مفتوح تحت رسالة التأكيد
    const h = (e: KeyboardEvent) => {
      const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
      if (e.key !== 'Escape' || e.defaultPrevented || all[all.length - 1] !== box.current) return;
      e.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div ref={box} className={cn('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', w)} onMouseDown={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3">
          <h3 className="text-lg font-semibold text-slate-800">{title}</h3>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label={tx('إغلاق')}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-start gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
