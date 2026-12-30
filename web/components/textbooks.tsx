'use client';
import { useEffect, useRef, useState } from 'react';
import { BookOpen, Download, Lock, Trash2, Upload, X, ZoomIn, ZoomOut } from 'lucide-react';
import { api, downloadFile } from '@/lib/api';
import { tr, tx } from '@/lib/i18n';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from './learning/action';
import { Badge, Button, Card, Checkbox, Empty, Modal, Tabs } from './ui';

interface Book { id: string; code: string; grade: number; title: string; part: string; pages: number; size: number; width: number; height: number; updatedAt: string; canDownload: boolean; sections: { id: string; name: string; allowed: boolean }[] }
const GRADES = ['الصف الأول', 'الصف الثاني', 'الصف الثالث', 'الصف الرابع'];
/** أول صفحة محفوظة هي صفحة حرف، فلا تُعدّ: يبقى الترقيم مطابقاً للكتاب المطبوع */
const count = (b: Book) => b.pages - 1;
const src = (b: Book, no: number) => `/api/textbooks/${b.id}/pages/${no}?v=${Date.parse(b.updatedAt)}`;
const label = (b: Book) => (b.part ? `${tr(b.title)}: ${tr(b.part)}` : tr(b.title));

/** كتب المنهاج: تُقرأ داخل المنصة، وينزّلها الطالب بعد سماح معلمه */
export function Textbooks() {
  const { can, me } = useSession(), manage = can('library.manage'), parent = me.role === 'PARENT', a = useAction();
  const q = useApi<Book[]>('/textbooks');
  const [grade, setGrade] = useState(''), [read, setRead] = useState<Book | null>(null), [permit, setPermit] = useState<string | null>(null), [busy, setBusy] = useState('');
  const files = useRef<HTMLInputElement>(null);
  const books = q.data ?? [], grades = [...new Set(books.map((b) => b.grade))], now = grades.includes(Number(grade)) ? Number(grade) : grades[0], open = books.find((b) => b.id === permit);
  if (!q.data || (!books.length && !manage)) return null;

  const download = async (b: Book) => { setBusy(b.id); await downloadFile(`/textbooks/${b.id}/download`, `${label(b)}.pdf`).catch(a.error); setBusy(''); };
  const upload = async (list: File[]) => {
    let done = 0;
    for (const f of list) {
      setBusy(tx('يُرفع {0} من {1}', done + 1, list.length));
      try { await api.upload(f, '/textbooks/import'); done++; } catch (e) { a.error(e); break; }
    }
    setBusy('');
    if (done) a.run(async () => undefined, tx('رُفعت الكتب، وعددها {0}', done), q.reload);
  };

  return (
    <Card title={tx('كتب المنهاج السوري')} className="no-print mb-6" actions={manage && <><input ref={files} type="file" accept="application/pdf" multiple hidden onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; if (l.length) void upload(l); }} /><Button size="sm" variant="secondary" loading={!!busy && !books.some((b) => b.id === busy)} onClick={() => files.current?.click()}><Upload className="h-3.5 w-3.5" /> {busy && !books.some((b) => b.id === busy) ? busy : tx('رفع كتب')}</Button></>}>
      <p className="mb-4 text-sm leading-6 text-slate-600">{tx('تستخدم منصة حرف التعليمية كتب المنهاج السوري طبعة 2025-2026 في التدريس. الكتب من إصدار وزارة التربية والتعليم في سوريا، وحقوق التأليف والنشر والطباعة محفوظة لأصحابها.')}</p>
      {!books.length ? <Empty text={tx('لم تُرفع كتب بعد')} /> : (
        <>
          {grades.length > 1 && <Tabs value={String(now)} onChange={setGrade} tabs={grades.map((g) => ({ value: String(g), label: tr(GRADES[g - 1] ?? String(g)) }))} />}
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {books.filter((b) => b.grade === now).map((b) => {
              const on = b.sections.filter((s) => s.allowed).length;
              return (
                <li key={b.id} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
                  <button type="button" onClick={() => setRead(b)} aria-label={tx('قراءة {0}', label(b))} className="shrink-0 overflow-hidden rounded-lg border border-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src(b, 2)} alt="" loading="lazy" draggable={false} className="h-32 w-24 object-cover" />
                  </button>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <h3 className="font-semibold leading-6 text-slate-900">{label(b)}</h3>
                    <p className="text-xs text-slate-500">{tx('{0} صفحة، {1} ميغابايت', count(b), Math.max(1, Math.round(b.size / 1048576)))}</p>
                    {!parent && b.sections.length > 0 && <p><Badge color={on ? 'green' : 'gray'}>{on ? tx('التنزيل متاح لعدد {0} من الشعب', on) : tx('القراءة فقط للطلاب')}</Badge></p>}
                    <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                      <Button size="sm" onClick={() => setRead(b)}><BookOpen className="h-3.5 w-3.5" /> {tx('قراءة')}</Button>
                      {b.canDownload && <Button size="sm" variant="secondary" loading={busy === b.id} onClick={() => download(b)}><Download className="h-3.5 w-3.5" /> {tx('تنزيل')}</Button>}
                      {b.sections.length > 0 && <Button size="sm" variant="ghost" onClick={() => setPermit(b.id)}><Lock className="h-3.5 w-3.5" /> {tx('السماح للطلاب')}</Button>}
                      {manage && can('records.delete') && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف {0}', label(b))} onClick={async () => { if (await a.confirm({ title: tx('حذف الكتاب من المنصة'), message: tx('يُحذف «{0}» من المنصة، ولا يمكن التراجع. يمكنك رفعه من جديد.', label(b)), danger: true })) a.run(() => api.del(`/textbooks/${b.id}`), tx('حُذف الكتاب من المنصة'), q.reload); }}><Trash2 className="h-3.5 w-3.5" /></Button>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          {parent && <p className="mt-3 text-xs text-slate-500">{tx('يظهر زر التنزيل عندما يسمح المعلم لشعبة طفلك.')}</p>}
        </>
      )}
      {open && (
        <Modal open size="sm" onClose={() => setPermit(null)} title={tx('السماح بتنزيل الكتاب')} footer={<Button variant="secondary" onClick={() => setPermit(null)}>{tx('إغلاق')}</Button>}>
          <p className="mb-1 font-semibold text-slate-900">{label(open)}</p>
          <p className="mb-4 text-sm leading-6 text-slate-600">{tx('يقرأ طلاب الصف الكتاب داخل المنصة دائماً. اختر الشعب التي يمكنها تنزيله أيضاً.')}</p>
          <ul className="space-y-3">{open.sections.map((s) => <li key={s.id}><Checkbox label={s.name} checked={s.allowed} onChange={(allowed) => a.run(() => api.put(`/textbooks/${open.id}/permits`, { sectionId: s.id, allowed }), allowed ? tx('سُمح للشعبة بتنزيل الكتاب') : tx('أُوقف تنزيل الكتاب للشعبة'), q.reload)} /></li>)}</ul>
        </Modal>
      )}
      {read && <Reader book={read} onClose={() => setRead(null)} onDownload={read.canDownload ? () => download(read) : undefined} />}
    </Card>
  );
}

/** صفحات متتابعة تُحمّل عند الاقتراب منها فقط، فلا يُنزَّل الكتاب كله لقراءة صفحة */
function Reader({ book, onClose, onDownload }: { book: Book; onClose: () => void; onDownload?: () => void }) {
  const box = useRef<HTMLDivElement>(null), close = useRef<HTMLButtonElement>(null);
  const [zoom, setZoom] = useState(1), [at, setAt] = useState(1), [typed, setTyped] = useState<string | null>(null);
  const go = (n: number) => { const to = Math.min(count(book), Math.max(1, n)); setAt(to); box.current?.children[0]?.children[to]?.scrollIntoView({ block: 'start' }); };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null, overflow = document.body.style.overflow;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', key);
    close.current?.focus();
    return () => { document.body.style.overflow = overflow; window.removeEventListener('keydown', key); back?.focus(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // يبقى القارئ على صفحته عند تغيير الحجم
  const first = useRef(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (first.current) first.current = false; else if (box.current && box.current.scrollTop > 40) go(at); }, [zoom]);
  const scrolled = () => {
    const b = box.current, l = b?.children[0]?.children;
    if (!b || !l) return;
    const mid = b.getBoundingClientRect().top + b.clientHeight / 3;
    let lo = 0, hi = l.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (l[m].getBoundingClientRect().bottom < mid) lo = m + 1; else hi = m; }
    setAt(Math.max(1, lo));
  };
  const tool = 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg hover:bg-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-sun disabled:opacity-40';
  return (
    <div role="dialog" aria-modal="true" aria-label={label(book)} className="no-print fixed inset-0 z-50 flex flex-col bg-slate-800">
      <div className="flex items-center gap-1 bg-brand-900 px-2 py-1.5 text-white sm:px-4">
        <h2 className="min-w-0 flex-1 truncate text-sm font-bold sm:text-base">{label(book)}</h2>
        <form className="flex items-center gap-1 text-sm" onSubmit={(e) => { e.preventDefault(); if (Number(typed)) go(Number(typed)); setTyped(null); }}>
          <input inputMode="numeric" aria-label={tx('الانتقال إلى صفحة')} value={typed ?? at} onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 3))} onBlur={() => setTyped(null)} className="h-9 w-12 rounded-lg bg-white/15 text-center text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-sun" />
          <span className="whitespace-nowrap">/ {count(book)}</span>
        </form>
        <button type="button" className={tool} disabled={zoom <= 0.6} aria-label={tx('تصغير')} onClick={() => setZoom((z) => Math.max(0.6, z - 0.4))}><ZoomOut className="h-5 w-5" /></button>
        <button type="button" className={tool} disabled={zoom >= 2.2} aria-label={tx('تكبير')} onClick={() => setZoom((z) => Math.min(2.2, z + 0.4))}><ZoomIn className="h-5 w-5" /></button>
        {onDownload && <button type="button" className={tool} aria-label={tx('تنزيل')} onClick={onDownload}><Download className="h-5 w-5" /></button>}
        <button ref={close} type="button" className={tool} aria-label={tx('إغلاق')} onClick={onClose}><X className="h-5 w-5" /></button>
      </div>
      <div ref={box} onScroll={scrolled} className="flex-1 overflow-auto p-2 sm:p-4">
        <div className="mx-auto space-y-3" style={{ width: `calc(min(100%, 820px) * ${zoom})` }}>
          {Array.from({ length: book.pages }, (_, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={i} src={src(book, i + 1)} alt={i ? tx('صفحة {0}', i) : tx('منصة حرف التعليمية')} loading={i ? 'lazy' : 'eager'} width={book.width} height={book.height} draggable={false} onContextMenu={onDownload ? undefined : (e) => e.preventDefault()} className="block h-auto w-full rounded bg-white" />
          ))}
        </div>
      </div>
    </div>
  );
}
