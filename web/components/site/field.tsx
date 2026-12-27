import type { ReactNode } from 'react';

// بلا 'use client': صفحات الخادم تحتاج input نصاً فعلياً لا مرجعاً لملف متصفح
export const input = 'w-full rounded-2xl border-2 border-transparent bg-white px-4 py-3 text-base text-ink outline-none focus:border-brand-700';

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold text-ink">{label} {hint && <span className="font-normal text-slate-600">({hint})</span>}</span>
      {children}
    </label>
  );
}
