import { getT } from '@/lib/i18n-server';
import { localTimes } from '@/lib/abroad';
import type { SiteData } from '@/lib/site';

/** مواعيد الشعب الحالية بتوقيت كل بلد. تأتي من إعدادات المنصة، ولا يظهر الجدول إن لم تكن محددة */
export async function AbroadTimes({ d, places }: { d: SiteData | null; places: { name: string; tz: string }[] }) {
  const t = await getT(), all = (d?.grades ?? []).flatMap((g) => g.sections).filter((s) => s.startTime);
  const shifts = [...new Map(all.map((s) => [s.startTime!, s.shift])).entries()].sort();
  if (!shifts.length) return null;
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t('بداية الشعب بالتوقيت المحلي')}>
      <table className="w-full min-w-[30rem] text-start text-lg">
        <thead><tr className="border-b-2 border-white/30"><th scope="col" className="py-3 text-start font-semibold">{t('البلد')}</th>{shifts.map(([time, shift]) => <th key={time} scope="col" className="py-3 text-start font-semibold">{shift === 'MORNING' ? t('الشعبة الصباحية') : shift === 'EVENING' ? t('الشعبة المسائية') : <span dir="ltr">{time}</span>}</th>)}</tr></thead>
        <tbody>
          {places.map((p) => <tr key={p.name} className="border-b border-white/20"><th scope="row" className="py-4 text-start font-semibold">{p.name}</th>{shifts.map(([time]) => { const l = localTimes(time, p.tz); return <td key={time} className="tabular py-4">{l.winter === l.summer ? <span dir="ltr">{l.winter}</span> : t('{0} شتاءً، {1} صيفاً', l.winter, l.summer)}</td>; })}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
