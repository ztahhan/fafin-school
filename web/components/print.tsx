'use client';
import { ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * يفتح نافذة الطباعة في المتصفح وفيها «حفظ بتنسيق PDF»، فيبقى النص العربي سليماً وقابلاً للبحث.
 * كل <section> داخل children ورقة مستقلة، ولا يُطبع معها شيء من الصفحة.
 */
export function PrintSheets({ fileName, landscape, css, onDone, children }: { fileName: string; landscape?: boolean; css?: string; onDone: () => void; children: ReactNode }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const oldTitle = document.title;
    document.title = fileName; // المتصفح يقترح عنوان الصفحة اسماً للملف
    document.body.classList.add('printing-requests');
    const finish = () => done.current();
    window.addEventListener('afterprint', finish);
    let live = true;
    const images = [...document.querySelectorAll<HTMLImageElement>('.request-print img')];
    Promise.all([document.fonts.ready, ...images.map((i) => i.decode().catch(() => {}))]).then(() => live && window.print());
    return () => {
      live = false;
      window.removeEventListener('afterprint', finish);
      document.body.classList.remove('printing-requests');
      document.title = oldTitle;
    };
  }, [fileName]);
  return createPortal(
    <div className="request-print platform">
      {css && <style>{css}</style>}
      {landscape && <style>{'@page{size:A4 landscape;margin:0}'}</style>}
      {children}
    </div>,
    document.body,
  );
}
