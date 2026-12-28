'use client';
import { tr, tx } from '@/lib/i18n';
import { ACCOUNT_STATUS, ADMIN_ROLE_LABELS } from '@/lib/format';

const FIELDS: Record<string, string> = {
  status: tx('الحالة'), adminRole: tx('نوع الحساب'), fullName: tx('الاسم الكامل'), username: tx('اسم المستخدم'), phone: tx('الهاتف'), email: tx('البريد الإلكتروني'), language: tx('لغة التواصل'), overrides: tx('الاستثناءات'), permissions: tx('الصلاحيات'),
  relation: tx('صلة القرابة'), isPrimary: tx('ولي الأمر الأساسي'), authorized: tx('مخوّل بمتابعة الطالب'), authNote: tx('ملاحظة التخويل'), teacherId: tx('المعلم'),
};
const one = (k: string, v: unknown): string => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? tx('نعم') : tx('لا');
  if (k === 'status') return ACCOUNT_STATUS[String(v)]?.label ?? String(v);
  if (k === 'adminRole') return ADMIN_ROLE_LABELS[String(v)] ?? String(v);
  return typeof v === 'object' ? JSON.stringify(v) : tr(String(v));
};
const listed = (v: unknown) => (Array.isArray(v) ? v.map((x) => (typeof x === 'object' && x ? `${(x as { granted?: boolean }).granted === false ? '−' : '+'}${(x as { permission?: string }).permission ?? JSON.stringify(x)}` : String(x))) : null);

/** القيمة قبل العملية وبعدها. القوائم الطويلة يظهر منها ما تغيّر فقط */
export function Changes({ before, after }: { before: unknown; after: unknown }) {
  const b = (before ?? {}) as Record<string, unknown>, a = (after ?? {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
  if (!keys.length) return null;
  return (
    <dl className="space-y-1.5 text-sm">
      {keys.map((k) => {
        const lb = listed(b[k]), la = listed(a[k]);
        const added = la?.filter((x) => !lb?.includes(x)) ?? [], removed = lb?.filter((x) => !la?.includes(x)) ?? [];
        return (
          <div key={k} className="flex flex-wrap gap-x-2">
            <dt className="font-medium text-slate-600">{FIELDS[k] ?? k}:</dt>
            <dd className="min-w-0 break-words text-slate-700">
              {lb || la ? <>{!!added.length && <span className="text-emerald-700">{tx('أضيف:')} <bdi dir="ltr">{added.join(', ')}</bdi></span>} {!!removed.length && <span className="text-red-700">{tx('أزيل:')} <bdi dir="ltr">{removed.join(', ')}</bdi></span>}</>
                : <><bdi className="text-slate-500 line-through">{one(k, b[k])}</bdi> {tx('ثم')} <bdi className="font-medium">{one(k, a[k])}</bdi></>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
