'use client';
import type { ReactNode } from 'react';
import { useT } from '@/lib/lang';

/**
 * التذييل الموحد للموقع وكل صفحات المنصة: الآية ثم حقوق الملكية والتصميم (ولا يُطبع مع التقارير).
 * dark للخلفية الداكنة في الموقع العام، وchildren لما يظهر فوقه (روابط الموقع وبيانات التواصل).
 */
export function SiteFooter({ className = 'border-t border-brand-100 bg-white/70', dark = false, children }: { className?: string; dark?: boolean; children?: ReactNode }) {
  const t = useT();
  return (
    <footer className={`no-print ${className}`}>
      {children}
      <div className={`px-4 py-4 text-center sm:px-6 ${dark ? 'border-t border-white/10 text-white' : 'text-brand-800'}`}>
        <p dir="rtl" lang="ar" className="text-xl leading-loose">﴿ وَقُل رَّبِّ زِدْنِي عِلْمًا ﴾</p>
        <div className={`mt-2 space-y-1 text-xs leading-relaxed sm:text-sm ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          <p>{t('جميع الحقوق محفوظة لمنصة حرف التعليمية © 2026')}</p>
          <p dir="ltr" lang="en">
            Designed by{' '}
            <a
              href="https://www.vertexagency-sy.online/"
              target="_blank"
              rel="noopener noreferrer"
              className={`font-bold tracking-wider underline decoration-1 underline-offset-4 hover:decoration-2 ${dark ? 'text-sun' : 'text-brand-700'}`}
            >
              VERTEX
            </a>
            , 2025, All rights reserved.
          </p>
        </div>
      </div>
    </footer>
  );
}
