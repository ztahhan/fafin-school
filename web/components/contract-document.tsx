'use client';
import { PointerEvent, ReactNode, useRef, useState } from 'react';
import { Eraser, PenLine } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime } from '@/lib/format';
import type { Contract } from './contracts';
import { Money } from './finance';
import { useAction } from './learning/action';
import { PhoneText } from './phone';
import { PrintSheets } from './print';
import { Button, Checkbox, Field, Input, Modal, cn } from './ui';

export interface Signature { party: 'TEACHER' | 'PLATFORM'; name: string; title: string | null; path: string | null; signedAt: string; ip?: string | null }
/** النص المجمّد الذي وُقّع أو يُوقّع */
export interface TeacherParty { phone: string | null; email: string | null; specialization: string | null; qualification: string | null; experienceYears: number | null }
export interface SignedContent { number: string | null; title: string; teacher: string; /** لا توجد في عقد جُمّد قبل إضافتها */ party?: TeacherParty; startsOn: string; endsOn: string | null; payModel: string; monthlyMinor: number | null; rateMinor: number | null; rateUnit: string | null; currency: string; weeklyHours: number | null; weeklyLessons: number | null; subjects: string[]; sections: string[]; terms: string | null }
export interface Signing { sentAt: string; content: SignedContent; hash: string; intact: boolean; complete: boolean; signatures: Signature[] }

export const PAY: Record<string, string> = { MONTHLY: tx('راتب شهري ثابت'), PER_LESSON: tx('مبلغ لكل حصة'), PER_HOUR: tx('مبلغ لكل ساعة'), MIXED: tx('راتب ثابت مع أجر الحصص') };
export const PayText = ({ c }: { c: Pick<Contract, 'payModel' | 'monthlyMinor' | 'rateMinor' | 'rateUnit' | 'currency'> }) => <>{(c.payModel === 'MONTHLY' || c.payModel === 'MIXED') && <><Money v={c.monthlyMinor ?? 0} c={c.currency} /> {tx('شهرياً')}</>}{c.payModel === 'MIXED' && ' + '}{c.payModel !== 'MONTHLY' && <><Money v={c.rateMinor ?? 0} c={c.currency} /> {(c.payModel === 'PER_HOUR' || c.rateUnit === 'PER_HOUR') ? tx('للساعة') : tx('للحصة')}</>}</>;
const live = (c: Contract): SignedContent => ({ ...c, teacher: c.teacher.fullName, party: c.teacher, subjects: c.subjects.map((x) => x.name), sections: c.sections.map((x) => x.name) });

const SignatureImage = ({ s, className }: { s: Pick<Signature, 'path' | 'name'>; className?: string }) => s.path
  ? <svg viewBox="0 0 600 200" role="img" aria-label={tx('توقيع {0}', s.name)} className={className}><path d={s.path} fill="none" stroke="#1b2f8f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
  : <span className={cn('grid place-items-center font-display text-2xl font-bold text-[#1b2f8f]', className)}>{s.name}</span>;

/** بيانات المعلم من ملفه. ما لم يُكتب في الملف لا يظهر */
export function PartyTable({ name, p }: { name: string; p: TeacherParty }) {
  const items = ([[tx('الاسم'), name], [tx('الاختصاص'), p.specialization], [tx('الهاتف'), p.phone && <PhoneText value={p.phone} />], [tx('البريد الإلكتروني'), p.email && <bdi dir="ltr" className="break-all">{p.email}</bdi>], [tx('المؤهل العلمي'), p.qualification], [tx('سنوات الخبرة'), p.experienceYears]] as [string, ReactNode][]).filter(([, v]) => v != null && v !== '');
  return (
    <>
      <h3 className="mb-2 mt-5 font-display text-lg font-bold text-brand-700">{tx('بيانات المعلم')}</h3>
      <dl className="grid border-s border-t border-[#cdd6f4] sm:grid-cols-2 print:grid-cols-2">{items.map(([k, v]) => <div key={k} className="grid grid-cols-[7.5rem_1fr] border-b border-e border-[#cdd6f4]"><dt className="bg-[#eef2ff] px-3 py-1.5 font-semibold">{k}</dt><dd className="px-3 py-1.5">{v}</dd></div>)}</dl>
    </>
  );
}

/** العقد كما يُقرأ ويُطبع. إن أُرسل للتوقيع يُعرض نصه المجمّد لا بياناته الحالية */
export function ContractDocument({ c }: { c: Contract }) {
  const d = c.signing?.content ?? live(c), sign = (p: Signature['party']) => c.signing?.signatures.find((x) => x.party === p);
  const row = (label: string, v: ReactNode) => <tr className="align-top"><th scope="row" className="w-2/5 border border-[#cdd6f4] bg-[#eef2ff] px-3 py-2 text-start font-semibold">{label}</th><td className="border border-[#cdd6f4] px-3 py-2">{v}</td></tr>;
  const box = (p: Signature['party'], label: string, name: string) => {
    const s = sign(p);
    return (
      <div className="rounded-xl border border-[#cdd6f4] p-4" style={{ breakInside: 'avoid' }}>
        <div className="font-display text-base font-bold">{label}</div>
        {s ? <><SignatureImage s={s} className="mx-auto my-1 h-16 w-full" /><div className="border-t border-[#cdd6f4] pt-2"><b>{s.name}</b>{s.title && <div>{s.title}</div>}<div className="text-xs text-slate-600">{tx('وقّع إلكترونياً في {0}', fmtDateTime(s.signedAt))}</div></div></>
          : <dl className="mt-3 space-y-5 text-slate-700"><div>{tx('الاسم')}: {name || '........................'}</div><div>{tx('التوقيع')}: ........................</div><div>{tx('التاريخ')}: ........................</div></dl>}
      </div>
    );
  };
  return (
    <article className="contract-doc bg-white text-sm leading-7 text-ink">
      <div className="flex h-2 overflow-hidden rounded-full" aria-hidden>{['#2b4bd8', '#f2503b', '#ffc93c', '#46c7a5'].map((x) => <span key={x} className="flex-1" style={{ background: x }} />)}</div>
      <header className="mt-4 flex items-center justify-between gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-16" />
        <div className="text-end"><div>{tx('رقم العقد')}: <bdi dir="ltr" className="font-bold">{d.number ?? '—'}</bdi></div>{c.status === 'DRAFT' && !c.signing?.complete && <div className="font-semibold text-[#b5321f]">{tx('مسودة لم تُعتمد بعد')}</div>}</div>
      </header>
      <h2 className="mt-3 text-center font-display text-2xl font-extrabold" dir="auto">{d.title}</h2>
      <p className="mt-4">{tx('أُبرم هذا العقد بين منصة حرف التعليمية، ويُشار إليها بـ«المنصة»، وبين {0}، ويُشار إليه بـ«المعلم»، وفق البيانات والشروط الآتية.', d.teacher)}</p>
      {d.party && <PartyTable name={d.teacher} p={d.party} />}
      <h3 className="mb-2 mt-5 font-display text-lg font-bold text-brand-700">{tx('بيانات العقد')}</h3>
      <table className="w-full border-collapse"><tbody>
        {!d.party && row(tx('المعلم'), d.teacher)}{row(tx('المدة'), d.endsOn ? tx('من {0} إلى {1}', fmtDate(d.startsOn), fmtDate(d.endsOn)) : tx('من {0}، دون تاريخ انتهاء', fmtDate(d.startsOn)))}{row(tx('طريقة الأجر'), PAY[d.payModel])}{row(tx('الأجر'), <PayText c={d} />)}
        {d.weeklyHours != null && row(tx('الساعات الأسبوعية'), d.weeklyHours)}{d.weeklyLessons != null && row(tx('الحصص الأسبوعية'), d.weeklyLessons)}{!!d.subjects.length && row(tx('المواد'), d.subjects.join('، '))}{!!d.sections.length && row(tx('الشعب'), d.sections.join('، '))}
      </tbody></table>
      {d.terms && <><h3 className="mb-2 mt-5 font-display text-lg font-bold text-brand-700">{tx('الشروط')}</h3><div dir="auto" className="space-y-1.5">{d.terms.split('\n').filter((x) => x.trim()).map((x, i) => <p key={i} style={{ breakInside: 'avoid' }}>{x}</p>)}</div></>}
      <div style={{ breakInside: 'avoid' }}>
        <h3 className="mb-2 mt-5 font-display text-lg font-bold text-brand-700">{tx('التوقيع')}</h3>
        <div className="grid grid-cols-2 gap-4">{box('PLATFORM', tx('عن منصة حرف التعليمية'), '')}{box('TEACHER', tx('المعلم'), d.teacher)}</div>
      </div>
      {c.signing?.complete && <p className="mt-4 rounded-lg bg-[#eef2ff] px-3 py-2 text-xs leading-6" style={{ breakInside: 'avoid' }}>{tx('وُقّع إلكترونياً من حسابَي الطرفين داخل المنصة بعد تأكيد كلمة المرور. بصمة نص العقد (SHA-256):')} <bdi dir="ltr" className="break-all font-mono">{c.signing.hash}</bdi></p>}
      {c.endReason && c.endsOn && <p className="mt-3 rounded-lg border border-[#f2503b] px-3 py-2">{tx('أُنهي هذا العقد في {0}. السبب: {1}', fmtDate(c.endsOn), c.endReason)}</p>}
    </article>
  );
}

/** نافذة الطباعة في المتصفح: طابعة أو «حفظ بتنسيق PDF» */
export const PrintContract = ({ c, onDone }: { c: Contract; onDone: () => void }) => (
  <PrintSheets fileName={`${c.number ?? 'contract'} ${c.teacher.fullName}`} onDone={onDone} css={`@page{size:A4 portrait;margin:14mm 15mm 18mm;@bottom-center{content:"${c.number ?? ''}   ·   " counter(page) " / " counter(pages);font-size:9pt;color:#4a5578}}.contract-doc{print-color-adjust:exact;-webkit-print-color-adjust:exact;font-size:10pt!important;line-height:1.6!important}.contract-doc :is(td,th){padding-block:1.2mm!important}.contract-doc h3{margin-top:4mm!important}`}>
    <section><ContractDocument c={c} /></section>
  </PrintSheets>
);

/** مساحة التوقيع: إصبع أو قلم أو فأرة. الناتج مسار واحد يبقى حاداً في الطباعة */
function SignaturePad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const box = useRef<SVGSVGElement>(null), last = useRef<[number, number] | null>(null), path = useRef(value);
  path.current = value;
  const at = (e: PointerEvent): [number, number] => { const r = box.current!.getBoundingClientRect(), n = (v: number, m: number) => Math.round(Math.min(m, Math.max(0, v)) * 10) / 10; return [n(((e.clientX - r.left) / r.width) * 600, 600), n(((e.clientY - r.top) / r.height) * 200, 200)]; };
  const put = (s: string) => { if (path.current.length < 38000) { path.current += s; onChange(path.current); } };
  const move = (e: PointerEvent) => { if (!last.current) return; const [x, y] = at(e); if (Math.hypot(x - last.current[0], y - last.current[1]) < 2.5) return; last.current = [x, y]; put(`L${x} ${y}`); };
  return (
    <div>
      <div dir="ltr" className="relative overflow-hidden rounded-2xl border-2 border-dashed border-brand-400 bg-white">
        <svg ref={box} viewBox="0 0 600 200" className="block w-full cursor-crosshair touch-none" aria-label={tx('مساحة التوقيع')} role="img" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); last.current = at(e); put(`M${last.current[0]} ${last.current[1]}L${last.current[0]} ${last.current[1]}`); }} onPointerMove={move} onPointerUp={() => (last.current = null)} onPointerCancel={() => (last.current = null)}>
          <path d="M40 158h520" stroke="#cdd6f4" strokeWidth="2" /><path d={value || 'M0 0'} fill="none" stroke="#1b2f8f" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {!value && <span className="pointer-events-none absolute inset-0 grid place-items-center text-slate-600">{tx('وقّع هنا بإصبعك أو بالفأرة')}</span>}
      </div>
      <Button size="sm" variant="ghost" className="mt-1" disabled={!value} onClick={() => onChange('')}><Eraser className="h-4 w-4" /> {tx('مسح وإعادة التوقيع')}</Button>
    </div>
  );
}

/** توقيع الطرف الحالي. الخادم يطلب كلمة المرور ثم يطابق بصمة النص المعروض هنا */
export function SignModal({ c, manage, onClose, onDone }: { c: Contract; manage?: boolean; onClose: () => void; onDone: (c: Contract) => void }) {
  const a = useAction(), [name, setName] = useState(manage ? '' : c.teacher.fullName), [title, setTitle] = useState(''), [path, setPath] = useState(''), [typed, setTyped] = useState(false), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false);
  const ready = agree && name.trim().length > 2 && (!manage || title.trim()) && (typed || path.length > 60);
  const sign = async () => {
    setBusy(true);
    let r: Contract | undefined;
    await a.run(async () => { r = await api.post<Contract>(`/contracts/${c.id}/sign`, { hash: c.signing!.hash, name, ...(manage ? { title } : {}), ...(typed ? {} : { path }), agree }); }, tx('تم التوقيع'), () => r && onDone(r));
    setBusy(false);
  };
  return (
    <Modal open size="lg" onClose={onClose} title={manage ? tx('التوقيع عن المنصة') : tx('توقيع العقد')} footer={<><Button loading={busy} disabled={!ready} onClick={sign}><PenLine className="h-4 w-4" /> {tx('أوقّع العقد')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <div tabIndex={0} aria-label={tx('نص العقد')} className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 p-4 focus-visible:outline-2 focus-visible:outline-brand-600"><ContractDocument c={c} /></div>
        <div className="grid gap-3 sm:grid-cols-2"><Field label={tx('الاسم الكامل')} required><Input maxLength={120} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></Field>{manage && <Field label={tx('الصفة')} required hint={tx('مثل: مدير المنصة')}><Input maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>}</div>
        {typed ? <SignatureImage s={{ path: null, name: name || '—' }} className="h-28 rounded-2xl border-2 border-dashed border-brand-400" /> : <SignaturePad value={path} onChange={setPath} />}
        <Checkbox label={tx('أوقّع باسمي المكتوب بدل الرسم')} checked={typed} onChange={setTyped} />
        <div className="rounded-xl bg-[#fff6da] p-3"><Checkbox label={tx('قرأت العقد كاملاً وأوافق على بياناته وشروطه، وأعدّ هذا توقيعي عليه.')} checked={agree} onChange={setAgree} /></div>
        <p className="text-xs text-slate-600">{tx('يُحفظ مع التوقيع: اسمك، ووقته، وعنوان الشبكة، وبصمة نص العقد. وقد نطلب كلمة مرورك للتأكد من أنك أنت.')}</p>
      </div>
    </Modal>
  );
}
