'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Award, FileDown } from 'lucide-react';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { Certificate, PrintCertificates } from '@/components/certificate';
import { ChildTabs } from '@/components/pickers';
import { Button, Card, DataState, Empty, PageHeader } from '@/components/ui';

export default function ParentCertificates() {
  const [child, setChild] = useState(''), [print, setPrint] = useState<Certificate | null>(null);
  const q = useApi<Certificate[]>(child ? `/certificates?studentId=${child}` : null);
  return (
    <div>
      <PageHeader title={tx('الشهادات')} />
      <ChildTabs value={child} onChange={setChild} />
      <DataState {...q}>
        {(d) => !d.length ? <Card><Empty text={tx('لا شهادات بعد')} /></Card> : <div className="grid gap-4 sm:grid-cols-2">{d.map((c) => <Card key={c.id}><div className="flex items-start gap-3"><Award className="h-8 w-8 shrink-0 text-amber-600" /><div className="flex-1"><h2 className="font-semibold text-slate-800">{c.title}</h2><p className="text-sm text-slate-600">{c.course}</p><p className="mt-1 text-xs text-slate-500">{fmtDate(c.issuedOn)} · <span dir="ltr">{c.serial}</span></p><Button className="mt-3" size="sm" onClick={() => setPrint(c)}><FileDown className="h-4 w-4" /> {tx('تنزيل PDF')}</Button></div></div></Card>)}</div>}
      </DataState>
      {print && <PrintCertificates list={[print]} onDone={() => setPrint(null)} />}
    </div>
  );
}
