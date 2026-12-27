'use client';
import { useT } from '@/lib/lang';
import { useRef, useState } from 'react';
import { COUNTRIES, formatPhone, hasCountryCode, joinPhone, splitPhone } from '@/lib/phone';

/** حقل هاتف برمز بلد إلزامي. يُستخدم بقيمة مُدارة (value/onChange) أو باسم حقل في نموذج عام (name) */
export function PhoneInput({ value = '', onChange, name, required, className }: { value?: string; onChange?: (v: string) => void; name?: string; required?: boolean; className: string }) {
  const t = useT();
  const [p, setP] = useState(() => splitPhone(value));
  const last = useRef(value);
  // القيمة تغيّرت من خارج الحقل (تحميل البيانات مثلاً)
  if (onChange && value !== last.current) {
    last.current = value;
    setP(splitPhone(value));
  }
  const update = (code: string, raw: string) => {
    const typed = splitPhone(raw);
    const next = { code: typed.code || (typed.local.startsWith('+') ? '' : code), local: typed.local };
    setP(next);
    last.current = joinPhone(next.code, next.local);
    onChange?.(last.current);
  };
  return (
    <span className="flex gap-2" dir="ltr">
      <select aria-label={t('رمز البلد')} value={p.code} onChange={(e) => update(e.target.value, p.local.replace(/^\+/, ''))} required={!!p.local && !p.local.startsWith('+')} className={`${className} !w-32 shrink-0 !px-2`}>
        <option value="">{t('رمز البلد')}</option>
        {COUNTRIES.map(([c, n]) => <option key={c} value={c}>{`\u200e+${c}\u200f ${t(n)}`}</option>)}
      </select>
      <input aria-label={t('رقم الهاتف')} type="tel" inputMode="tel" autoComplete="tel" maxLength={25} required={required} value={p.local} onChange={(e) => update(p.code, e.target.value)} className={`${className} min-w-0 flex-1`} />
      {name && <input type="hidden" name={name} value={joinPhone(p.code, p.local)} />}
    </span>
  );
}

/** عرض موحّد للرقم، مع تنبيه على الأرقام القديمة المحفوظة بلا رمز بلد */
export function PhoneText({ value }: { value: string | null | undefined }) {
  const t = useT();
  if (!value) return <>—</>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span dir="ltr">{formatPhone(value)}</span>
      {!hasCountryCode(value) && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900">{t('ينقص رمز البلد')}</span>}
    </span>
  );
}
