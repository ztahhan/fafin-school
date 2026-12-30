'use client';
import { tx } from '@/lib/i18n';
import { FileDown } from 'lucide-react';
import { useState } from 'react';
import { fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useFeedback } from './feedback';
import { PrintSheets } from './print';

/** هوامش الورقة تحمل اسم المنصة ورقم الصفحة في كل صفحة، والمتصفح يعدّها */
const css = (brand: string, contacts: string) => `
@page{size:A4;margin:16mm 12mm 18mm;
 @top-left{content:"${brand}";font:9px Tajawal,Cairo,Arial,sans-serif;color:#64748b}
 @bottom-left{content:"${contacts}";font:9px Arial,sans-serif;color:#64748b}
 @bottom-right{content:counter(page) " / " counter(pages);font:9px Arial,sans-serif;color:#64748b}}
.harf-doc *{-webkit-print-color-adjust:exact;print-color-adjust:exact}
.harf-doc .overflow-x-auto{overflow:visible!important}
.harf-doc table{min-width:0!important;width:100%!important;font-size:11px}
.harf-doc td,.harf-doc th{white-space:normal!important;padding:5px 7px!important}
.harf-doc thead{display:table-header-group}
.harf-doc tr,.harf-doc li,.harf-doc h2,.harf-doc .grid>span,.harf-doc .grid>.relative{break-inside:avoid}
.harf-doc h2{break-after:avoid}
.harf-doc section{box-shadow:none!important;margin-bottom:12px}
.harf-doc .fixed,.harf-doc .sticky{position:static!important}
.harf-doc [class*="max-h-"]{max-height:none!important;overflow:visible!important}`;

/** نسخة من محتوى الصفحة بلا أزرار ولا حقول: نصوص وجداول فقط */
function snapshot(main: HTMLElement) {
  const box = main.cloneNode(true) as HTMLElement;
  // قيم الحقول لا تنتقل مع النسخ، فتُقرأ من الأصل بالترتيب نفسه
  const live = [...main.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('input,select,textarea')];
  [...box.querySelectorAll('input,select,textarea')].forEach((el, i) => {
    const from = live[i], span = document.createElement('span');
    const inTable = !!el.closest('td,li,dl');
    if (inTable && from instanceof HTMLSelectElement) span.textContent = from.selectedOptions[0]?.textContent ?? '';
    else if (inTable && from.type === 'checkbox') span.textContent = (from as HTMLInputElement).checked ? '✓' : '—';
    else if (inTable) span.textContent = from.value;
    el.replaceWith(span);
  });
  box.querySelectorAll('[data-pagination]').forEach((el) => { const p = document.createElement('p'); p.className = 'px-3 py-2 text-xs text-slate-500'; p.textContent = el.querySelector('span')?.textContent ?? ''; el.replaceWith(p); });
  box.querySelectorAll('.no-print,[data-screen],script,style,svg.lucide,audio,video,iframe').forEach((el) => el.remove());
  box.querySelectorAll('h1').forEach((el) => el.remove());
  box.querySelectorAll('a,button').forEach((el) => {
    // زر داخل جدول («عرض»، «التفاصيل») ليس معلومة. الاسم القابل للضغط يبقى نصاً
    const text = (el.textContent ?? '').trim(), name = !el.hasAttribute('data-btn') && el.closest('td,li,h2,h3,dd,[data-doc-keep]') && text;
    if (!name && !el.querySelector('table,h2,h3,p,div')) return el.remove();
    const s = document.createElement('span'); s.innerHTML = el.innerHTML; s.className = 'font-medium'; el.replaceWith(s);
  });
  box.querySelectorAll('.print-only').forEach((el) => el.classList.remove('print-only'));
  return { title: main.querySelector('h1')?.textContent?.trim() || document.title, html: box.innerHTML, empty: !box.textContent?.trim() };
}

/** زر واحد في أعلى المنصة: يحوّل القسم المفتوح إلى مستند PDF بهوية حرف */
export function PageDocButton({ className }: { className?: string }) {
  const fb = useFeedback();
  const { me } = useSession();
  const [doc, setDoc] = useState<{ title: string; html: string } | null>(null);
  const open = () => {
    const main = document.querySelector<HTMLElement>('main');
    const s = main && snapshot(main);
    if (!s || s.empty) return fb.error(new Error(tx('لا يوجد في هذه الصفحة ما يُصدَّر')));
    setDoc(s);
  };
  return (
    <>
      <button type="button" onClick={open} className={className} aria-label={tx('تنزيل هذه الصفحة PDF')} title={tx('تنزيل هذه الصفحة PDF')}><FileDown className="h-5 w-5" /></button>
      {doc && (
        <PrintSheets fileName={`${doc.title} — HARF`} css={css(tx('منصة حرف التعليمية'), 'harfp.online  ·  info@harfp.online')} onDone={() => setDoc(null)}>
          <section className="harf-doc">
            <header className="mb-5 flex items-center justify-between gap-6 border-b-2 border-brand-700 pb-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">{doc.title}</h1>
                <p className="mt-1 text-xs text-slate-600">{tx('تاريخ الإصدار')}: {fmtDateTime(new Date().toISOString())} · {tx('أصدره: {0}', me.fullName)}</p>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-14 w-auto" />
            </header>
            <div dangerouslySetInnerHTML={{ __html: doc.html }} />
            <footer className="mt-8 border-t border-slate-200 pt-3 text-xs text-slate-500">{tx('منصة حرف التعليمية')} · {tx('حرف... لكل طفل موهبة تستحق أن تنمو')} · harfp.online · info@harfp.online</footer>
          </section>
        </PrintSheets>
      )}
    </>
  );
}
