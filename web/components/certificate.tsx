'use client';
import { useMemo, useState } from 'react';
import qrcode from 'qrcode-generator';
import { CertData, CertificateView, defaultCertificate } from './certificate-design';
import { Stage } from './reward-art';
import { clientLang, tx } from '@/lib/i18n';
import { fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { PrintSheets } from './print';
import { Badge, Button, Card, DataState } from './ui';

export interface Certificate extends CertData { id: string; studentId: string; layout: string; replacesId?: string | null; replaceKind?: string | null; status: 'ISSUED' | 'REVOKED'; revokedAt: string | null; revokeReason: string | null }
const longDate = (v: string) => new Date(v).toLocaleDateString(clientLang() === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** رمز QR يُرسم مساراً واحداً، فيبقى حاداً في الطباعة */
function Qr({ text }: { text: string }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const size = q.getModuleCount();
    let path = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (q.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    return { n: size, d: path };
  }, [text]);
  return <svg viewBox={`-2 -2 ${n + 4} ${n + 4}`} role="img" aria-label={tx('رمز التحقق من الشهادة')} style={{ width: '26mm', height: '26mm', background: '#fff' }}><path d={d} fill="#0b2b33" /></svg>;
}

/** ورقة A4 عرضية. الألوان مثبتة داخلها لأن المتصفح قد يحذف خلفيات الصفحة عند الطباعة */
export function CertificateSheet({ c }: { c: Certificate }) {
  const fun = c.layout === 'PLAYFUL';
  const verify = `${typeof window === 'undefined' ? '' : window.location.origin}/verify/${c.serial}`;
  const ink = '#0b2b33';
  return (
    <section style={{ width: '297mm', height: '209mm', padding: '10mm', position: 'relative', overflow: 'hidden', background: fun ? '#fff6d6' : '#ffffff', color: ink, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
      {fun && <><span style={{ position: 'absolute', width: '70mm', height: '70mm', borderRadius: '50%', background: '#ffc83d', insetInlineStart: '-22mm', top: '-24mm' }} /><span style={{ position: 'absolute', width: '52mm', height: '52mm', borderRadius: '50%', background: '#7ad3c0', insetInlineEnd: '-14mm', bottom: '-16mm' }} /><span style={{ position: 'absolute', width: '20mm', height: '20mm', borderRadius: '50%', background: '#0a8ea3', insetInlineEnd: '28mm', top: '12mm' }} /></>}
      <div style={{ position: 'relative', height: '100%', borderRadius: fun ? '10mm' : 0, background: '#fff', border: fun ? 'none' : `1.2mm solid ${ink}`, outline: fun ? 'none' : '0.4mm solid #0a8ea3', outlineOffset: '-3.5mm', padding: '12mm 20mm', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} style={{ height: '25mm' }} />
        <h1 className="font-display" style={{ fontSize: '30pt', fontWeight: 800, marginTop: '5mm', color: fun ? '#0a6f80' : ink }}>{c.title}</h1>
        <p className="font-display" style={{ fontSize: '26pt', fontWeight: 700, marginTop: '7mm' }}><bdi>{c.studentName}</bdi></p>
        <p style={{ fontSize: '14pt', lineHeight: 1.8, marginTop: '4mm', maxWidth: '200mm', whiteSpace: 'pre-line' }}>{c.body}</p>
        {!c.body.includes(c.course) && <p style={{ fontSize: '14pt', fontWeight: 700, marginTop: '3mm' }}>{c.course}</p>}
        <div style={{ marginTop: 'auto', width: '100%', display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'end', fontSize: '10.5pt' }}>
          <div style={{ textAlign: 'start' }}><div>{longDate(c.issuedOn)}</div><div style={{ fontSize: '9.5pt' }}><bdi dir="ltr">{c.serial}</bdi></div></div>
          <div style={{ display: 'grid', justifyItems: 'center' }}><Qr text={verify} /><span style={{ fontSize: '8.5pt' }}>{tx('امسح الرمز للتحقق')}</span></div>
          <div style={{ textAlign: 'end' }}>{c.signatory && <><div style={{ fontSize: '13pt', fontWeight: 700 }}>{c.signatory}</div><div>{c.signatoryTitle}</div></>}</div>
        </div>
      </div>
    </section>
  );
}
/** شهادة صدرت بتصميم الاستوديو تُطبع بمقاس تصميمها، وما قبله يبقى على شكله الأول */
const designed = (c: Certificate) => (c.extra || c.design ? (c.design ?? defaultCertificate((c.stage ?? 'DEVELOPMENT') as Stage, c.extra?.language)) : null);
export function PrintCertificates({ list, onDone }: { list: Certificate[]; onDone: () => void }) {
  const [rows] = useState(() => list.map((c) => ({ c, d: designed(c) })));
  const css = rows.map(({ d }, i) => `@page cert${i}{size:${d ? `${d.page.w}mm ${d.page.h}mm` : 'A4 landscape'};margin:0}`).join('');
  return (
    <PrintSheets css={css} fileName={list.length === 1 ? list[0].serial : 'harf-certificates'} onDone={onDone}>
      {rows.map(({ c, d }, i) => <div key={c.id} style={{ page: `cert${i}`, breakAfter: i < rows.length - 1 ? 'page' : 'auto' }}>{d ? <section style={{ width: `${d.page.w}mm`, height: `${d.page.h - 0.5}mm`, overflow: 'hidden' }}><CertificateView c={c} design={d} /></section> : <CertificateSheet c={c} />}</div>)}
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
