'use client';
import { tx } from '@/lib/i18n';
import { ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown } from 'lucide-react';
import { fmtDateTime } from '@/lib/format';
import { PhoneText } from './phone';
import { Button } from './ui';

export interface PrintableRequest {
  id: string;
  name: string;
  status: string;
  createdAt: string;
  phone: string;
  email: string | null;
  fields: [label: string, value: ReactNode][];
  message: string | null;
  adminNote: string | null;
}

/** تحديد طلبات من الجدول. ما خرج من القائمة المعروضة (تبويب آخر أو حذف) لا يبقى محدداً */
export function useSelection(ids: string[]) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const selected = ids.filter((id) => picked.has(id));
  return {
    selected,
    has: (id: string) => picked.has(id),
    toggle: (id: string) => setPicked((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; }),
    all: ids.length > 0 && selected.length === ids.length,
    toggleAll: () => setPicked(selected.length === ids.length ? new Set() : new Set(ids)),
  };
}

export function PickBox({ label, checked, onChange }: { label: string; checked: boolean; onChange: () => void }) {
  return <input type="checkbox" className="h-4 w-4 cursor-pointer accent-brand-700" aria-label={label} title={label} checked={checked} onChange={onChange} />;
}

export function ExportButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="text-sm text-slate-500">{count ? tx('المحدد: {0}', count) : tx('حدّد طلباً أو أكثر لتصديره')}</span>
      <Button variant="secondary" disabled={!count} onClick={onClick}><FileDown className="h-4 w-4" /> {tx('تصدير PDF')}</Button>
    </div>
  );
}

/** ورقة A4 لكل طلب. تُفتح نافذة الطباعة في المتصفح وفيها «حفظ بتنسيق PDF»، فيبقى النص العربي سليماً وقابلاً للبحث */
export function RequestSheets({ title, rows, onDone }: { title: string; rows: PrintableRequest[]; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const oldTitle = document.title;
    // المتصفح يقترح عنوان الصفحة اسماً للملف
    document.title = rows.length === 1 ? `${title} - ${rows[0].name}` : `${title} (${rows.length})`;
    document.body.classList.add('printing-requests');
    const finish = () => done.current();
    window.addEventListener('afterprint', finish);
    let live = true;
    const logo = document.querySelector<HTMLImageElement>('.request-print img');
    Promise.all([document.fonts.ready, logo?.decode().catch(() => {})]).then(() => live && window.print());
    return () => {
      live = false;
      window.removeEventListener('afterprint', finish);
      document.body.classList.remove('printing-requests');
      document.title = oldTitle;
    };
  }, [rows, title]);

  return createPortal(
    <div className="request-print platform">
      {rows.map((r) => (
        <section key={r.id}>
          <header className="flex items-center justify-between border-b-2 border-brand-700 pb-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
              <p className="mt-1 text-sm text-slate-600">{tx('تاريخ الطلب: {0}', fmtDateTime(r.createdAt))}</p>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-14 w-auto" />
          </header>
          <table className="mt-6 w-full text-start text-[15px]">
            <tbody>
              {[
                ...r.fields,
                [tx('رقم الهاتف'), <PhoneText key="p" value={r.phone} />] as [string, ReactNode],
                [tx('البريد الإلكتروني'), r.email && <span dir="ltr">{r.email}</span>] as [string, ReactNode],
                [tx('الحالة'), r.status] as [string, ReactNode],
              ].map(([label, value]) => (
                <tr key={label} className="border-b border-slate-200">
                  <th scope="row" className="w-44 py-2.5 text-start font-semibold text-slate-600">{label}</th>
                  <td className="py-2.5 font-medium text-slate-900">{value || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {([[tx('الرسالة'), r.message], [tx('ملاحظة الإدارة (داخلية)'), r.adminNote]] as const).map(([label, text]) => text && (
            <div key={label} className="mt-6">
              <h2 className="font-semibold text-slate-600">{label}</h2>
              <p className="mt-1.5 whitespace-pre-line break-words leading-relaxed text-slate-900">{text}</p>
            </div>
          ))}
          <footer className="mt-10 border-t border-slate-200 pt-3 text-xs text-slate-500">{tx('منصة حرف التعليمية')} · harfp.online · info@harfp.online</footer>
        </section>
      ))}
    </div>,
    document.body,
  );
}
