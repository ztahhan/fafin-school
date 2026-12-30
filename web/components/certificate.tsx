'use client';
import { useState } from 'react';
import { CertData, CertificateView, defaultCertificate } from './certificate-design';
import { Stage } from './reward-art';
import { tx } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { PrintSheets } from './print';
import { Badge, Button, Card, DataState } from './ui';

export interface Certificate extends CertData { id: string; studentId: string; layout: string; replacesId?: string | null; replaceKind?: string | null; status: 'ISSUED' | 'REVOKED'; revokedAt: string | null; revokeReason: string | null }
/** تصميم الشهادة عند طباعتها: ما حُفظ معها، وإلا فالتصميم الأساسي لعمر الطالب أو لشكل القالب */
export const designOf = (c: Pick<Certificate, 'design' | 'extra' | 'stage' | 'layout'>) => c.design ?? defaultCertificate((c.stage ?? (c.layout === 'PLAYFUL' ? 'FOUNDATION' : 'MASTERY')) as Stage, c.extra?.language, 'A4L', c.extra?.category);
export function PrintCertificates({ list, onDone }: { list: Certificate[]; onDone: () => void }) {
  const [rows] = useState(() => list.map((c) => ({ c, d: designOf(c) })));
  const css = rows.map(({ d }, i) => `@page cert${i}{size:${d.page.w}mm ${d.page.h}mm;margin:0}`).join('');
  return (
    <PrintSheets css={css} fileName={list.length === 1 ? list[0].serial : 'harf-certificates'} onDone={onDone}>
      {rows.map(({ c, d }, i) => <div key={c.id} style={{ page: `cert${i}`, breakAfter: i < rows.length - 1 ? 'page' : 'auto' }}><section style={{ width: `${d.page.w}mm`, height: `${d.page.h - 0.5}mm`, overflow: 'hidden' }}><CertificateView c={c} design={d} /></section></div>)}
    </PrintSheets>
  );
}

export function StudentCertificates({ studentId }: { studentId: string }) {
  const q = useApi<Certificate[]>(`/certificates?studentId=${studentId}`);
  const [print, setPrint] = useState<Certificate | null>(null);
  return (
    <Card padded={false} title={tx('الشهادات')}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => <ul className="divide-y divide-slate-100">{d.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm"><div className="flex-1"><b className="font-medium">{c.title}</b> · {c.course}<div className="text-xs text-slate-500">{fmtDate(c.issuedOn)} · <span dir="ltr">{c.serial}</span></div></div>{c.status === 'ISSUED' ? <Button size="sm" variant="secondary" onClick={() => setPrint(c)}>PDF</Button> : <Badge color="red">{tx('ملغاة')}</Badge>}</li>)}</ul>}
      </DataState>
      {print && <PrintCertificates list={[print]} onDone={() => setPrint(null)} />}
    </Card>
  );
}
