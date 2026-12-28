'use client';
import { clientLang, tx } from '@/lib/i18n';
import { Trash2 } from 'lucide-react';
import { fmtDate, fmtNum } from '@/lib/format';
import { fmtMoney } from '@/lib/money';
import { Money } from './finance';
import { Badge, Button, Table, Td, Th } from './ui';

export interface PayLesson { lessonId: string; date: string; periodNo: number; subject: string; section: string; outcome: string; percent: number; note: string | null; minutes: number; amountMinor: number }
export interface PayItem {
  id: string; baseMinor: number; adjustmentMinor: number; totalMinor: number; paidMinor: number; dueMinor: number; teacher: { id: string; fullName: string }; run: { id: string; year: number; month: number; status: string; currency: string };
  details: { lessons: PayLesson[]; parts: { model: string; from: string; to: string; rateMinor: number; percent: number | null; note: string | null; quantity: number; amountMinor: number }[]; warnings: string[] };
  adjustments: { id: string; amountMinor: number; reason: string }[]; payments: { id: string; amountMinor: number; paidOn: string; reference: string | null }[];
}
export const MODELS: Record<string, string> = { PER_LESSON: tx('مبلغ لكل حصة'), PER_HOUR: tx('مبلغ لكل ساعة'), MONTHLY: tx('راتب شهري ثابت'), REVENUE_PERCENT: tx('نسبة من المحصّل'), CUSTOM: tx('اتفاق خاص') };
export const OUTCOMES: Record<string, [string, 'green' | 'amber' | 'red' | 'gray']> = { COMPLETED: [tx('أُنجزت'), 'green'], ALL_ABSENT: [tx('غاب كل الطلاب'), 'amber'], CANCELLED: [tx('ملغاة'), 'red'], UNVERIFIED: [tx('بلا تسجيل حضور'), 'gray'] };
export const monthName = (y: number, m: number) => new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(clientLang() === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function PayrollDetails({ i, onLesson, onRemoveAdjustment }: { i: PayItem; onLesson?: (l: PayLesson) => void; onRemoveAdjustment?: (id: string) => void }) {
  const c = i.run.currency;
  const row = (k: string, label: string, sub: string, v: number, action?: React.ReactNode) => <li key={k} className="flex items-center gap-3 py-2"><span className="flex-1">{label}<span className="block text-xs text-slate-500">{sub}</span></span><Money v={v} c={c} className="font-semibold" />{action}</li>;
  return (
    <div className="space-y-5 text-sm">
      <ul className="divide-y divide-slate-100">
        {i.details.parts.map((p, k) => row(`p${k}`, MODELS[p.model], [`${fmtDate(p.from)} – ${fmtDate(p.to)}`, p.model === 'PER_LESSON' ? tx('{0} حصة × {1}', fmtNum(p.quantity), fmtMoney(p.rateMinor, c)) : p.model === 'PER_HOUR' ? tx('{0} ساعة × {1}', fmtNum(p.quantity), fmtMoney(p.rateMinor, c)) : p.model === 'MONTHLY' ? tx('{0} يوم من راتب {1}', p.quantity, fmtMoney(p.rateMinor, c)) : p.percent ? `${p.percent}%` : p.note].filter(Boolean).join(' · '), p.amountMinor))}
        {i.adjustments.map((a) => row(a.id, a.amountMinor > 0 ? tx('مكافأة') : tx('خصم'), a.reason, a.amountMinor, onRemoveAdjustment && <Button size="sm" variant="ghost" aria-label={tx('حذف')} onClick={() => onRemoveAdjustment(a.id)}><Trash2 className="h-4 w-4" /></Button>))}
        <li className="flex justify-between py-2 font-bold"><span>{tx('الإجمالي')}</span><Money v={i.totalMinor} c={c} /></li>
        {i.payments.map((p) => row(p.id, tx('دفعة'), [fmtDate(p.paidOn), p.reference].filter(Boolean).join(' · '), -p.amountMinor))}
        {!!i.payments.length && <li className="flex justify-between py-2 font-bold"><span>{tx('المتبقي')}</span><Money v={i.dueMinor} c={c} /></li>}
      </ul>
      {!!i.details.lessons.length && (
        <Table>
          <thead><tr><Th>{tx('التاريخ')}</Th><Th>{tx('الحصة')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('الأجر')}</Th>{onLesson && <Th />}</tr></thead>
          <tbody>
            {i.details.lessons.map((l) => (
              <tr key={l.lessonId}>
                <Td className="tabular">{fmtDate(l.date)}</Td><Td>{l.subject}<div className="text-xs text-slate-500">{l.section} · {tx('{0} دقيقة', l.minutes)}</div></Td>
                <Td><Badge color={OUTCOMES[l.outcome]?.[1]}>{OUTCOMES[l.outcome]?.[0]}</Badge>{l.note && <div className="text-xs text-slate-500">{l.note}</div>}</Td>
                <Td>{l.percent}%{!!l.amountMinor && <> · <Money v={l.amountMinor} c={c} /></>}</Td>
                {onLesson && <Td><Button size="sm" variant="ghost" onClick={() => onLesson(l)}>{tx('تعديل')}</Button></Td>}
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
