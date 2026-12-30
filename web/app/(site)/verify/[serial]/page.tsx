import type { Metadata } from 'next';
import { getLang, getT } from '@/lib/i18n-server';
import { VerifyForm } from '../form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('التحقق من شهادة'), robots: { index: false } };
}
interface Result { found: boolean; serial?: string; valid?: boolean; state?: 'VALID' | 'REVOKED' | 'CORRECTED' | 'REISSUED'; holder?: string; title?: string; course?: string; issuedOn?: string }

export default async function VerifyResult({ params }: { params: Promise<{ serial: string }> }) {
  const [{ serial: raw }, t, lang] = await Promise.all([params, getT(), getLang()]);
  let serial = raw;
  try { serial = decodeURIComponent(raw); } catch { /* رابط تالف: يُعامل كرقم غير موجود */ }
  const r: Result | null = await fetch(`${process.env.API_URL || 'http://localhost:4000'}/api/public/certificates/${encodeURIComponent(serial)}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
  const row = (k: string, v: string, ltr?: boolean) => <div className="flex flex-wrap justify-between gap-2 border-b border-ink/10 py-3"><dt>{k}</dt><dd className="font-bold" dir={ltr ? 'ltr' : undefined}>{v}</dd></div>;
  return (
    <div className="mx-auto max-w-6xl px-5 py-14 md:py-20">
      <h1 className="site-h2">{t('التحقق من شهادة')}</h1>
      <div role="status" className={`relative mt-8 max-w-xl overflow-hidden rounded-[2rem] p-8 text-ink ${r?.found && r.valid ? 'bg-mint' : 'bg-sun'}`}>
        <div aria-hidden className="absolute inset-x-0 top-0 flex h-2.5">{['bg-brand-700', 'bg-dot', 'bg-sun', 'bg-white'].map((c) => <span key={c} className={`flex-1 ${c}`} />)}</div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" className="mb-4 h-16 w-16 rounded-full border-4 border-white" />
        <h2 className="font-display text-3xl font-extrabold">{!r ? t('تعذر التحقق الآن. حاول بعد قليل.') : !r.found ? t('لا توجد شهادة بهذا الرقم') : r.valid ? t('شهادة صحيحة') : r.state === 'CORRECTED' ? t('صدرت نسخة مصححة') : r.state === 'REISSUED' ? t('صدرت نسخة بديلة') : t('شهادة ملغاة')}</h2>
        {r?.found && !r.valid && <p className="mt-3">{r.state === 'REVOKED' ? t('ألغت المنصة هذه الشهادة، فلا يُعتد بها.') : t('هذه النسخة لم تعد سارية. اطلب من حاملها النسخة الأحدث.')}</p>}
        {r?.found && <dl className="mt-5">{row(t('الاسم'), r.holder!)}{row(t('الشهادة'), r.title!)}{row(t('الدورة'), r.course!)}{row(t('تاريخ الإصدار'), new Date(r.issuedOn!).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn', { dateStyle: 'long', timeZone: 'UTC' }))}{row(t('الرقم'), r.serial!, true)}</dl>}
        {r?.found && <p className="mt-4 text-sm">{t('نعرض الاسم مختصراً حفاظاً على خصوصية الطفل.')}</p>}
        {r && !r.found && <p className="mt-3">{t('تأكد من كتابة الرقم كما هو على الشهادة.')}</p>}
      </div>
      <VerifyForm serial={r?.found ? '' : serial.slice(0, 40)} />
    </div>
  );
}
