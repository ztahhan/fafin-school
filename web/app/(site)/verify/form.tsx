'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/lib/lang';
import { input } from '@/components/site/field';

export function VerifyForm({ serial = '' }: { serial?: string }) {
  const t = useT(), router = useRouter();
  const [v, setV] = useState(serial);
  return (
    <form className="mt-8 flex max-w-xl flex-wrap gap-3 rounded-[2rem] bg-brand-50 p-6" onSubmit={(e) => { e.preventDefault(); if (v.trim()) router.push(`/verify/${encodeURIComponent(v.trim().toUpperCase())}`); }}>
      <input dir="ltr" className={`${input} min-w-56 flex-1`} value={v} onChange={(e) => setV(e.target.value)} placeholder="HARF-2027-XXXXXXXX" aria-label={t('رقم الشهادة')} maxLength={40} required />
      <button className="site-btn bg-brand-700 text-white hover:bg-brand-800">{t('تحقق')}</button>
    </form>
  );
}
