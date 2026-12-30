'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { FileDown } from 'lucide-react';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Certificate, designOf, PrintCertificates } from '@/components/certificate';
import { CertificateView } from '@/components/certificate-design';
import { Party } from '@/components/rewards';
import { ChildTabs } from '@/components/pickers';
import { Button, DataState, PageHeader } from '@/components/ui';

export default function ParentCertificates() {
  const [child, setChild] = useState(''), [print, setPrint] = useState<Certificate | null>(null);
  const q = useApi<Certificate[]>(child ? `/certificates?studentId=${child}` : null);
  return (
    <div>
      <PageHeader title={tx('الشهادات')} />
      <ChildTabs value={child} onChange={setChild} />
      <DataState {...q}>
        {(d) => !d.length ? (
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#4a6bf0] to-brand-700 p-6 text-center text-white sm:p-10">
            <Party dark />
            <div className="relative mx-auto max-w-md">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/harf/nuqta.svg" alt="" className="mx-auto h-20 w-20 rounded-full border-4 border-white shadow-md" /><h2 className="mt-4 font-display text-2xl font-extrabold">{tx('لا شهادات بعد')}</h2><p className="mt-1 text-white/90">{tx('أول شهادة تظهر هنا فور إصدارها، جاهزة للطباعة والمشاركة.')}</p>
            </div>
          </section>
        ) : (
          <ul className="grid gap-5 lg:grid-cols-2">{d.map((c) => (
            <li key={c.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
              <div className="grid place-items-center bg-gradient-to-br from-brand-50 to-[#fff6da] p-4 sm:p-6"><CertificateView c={c} design={designOf(c)} className="max-h-96 rounded-lg shadow-lg" /></div>
              <div className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-0 flex-1"><h2 className="font-display text-xl font-bold text-ink">{c.title}</h2><p className="text-sm text-slate-700">{c.course}</p><p className="mt-0.5 text-xs text-slate-600">{fmtDate(c.issuedOn)} · <span dir="ltr">{c.serial}</span></p></div><Button onClick={() => setPrint(c)}><FileDown className="h-4 w-4" /> {tx('تنزيل PDF')}</Button></div>
            </li>
          ))}</ul>
        )}
      </DataState>
      {print && <PrintCertificates list={[print]} onDone={() => setPrint(null)} />}
    </div>
  );
}
