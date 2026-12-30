'use client';
import { tr, tx } from '@/lib/i18n';
import { useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ExternalLink, FileText, Pencil, Play, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, downloadFile, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { useAction } from './learning/action';
import { Badge, Button, Card, Checkbox, cn, DataState, Empty, Field, Input, Modal, PageHeader, SearchInput, Select, Tabs, Textarea } from './ui';

interface Item { id: string; title: string; description: string | null; type: string; source: string; url: string | null; externalId: string | null; thumbnailUrl: string | null; file: { id: string; originalName: string; size: number; mimeType: string } | null; subjectId: string | null; stageId: string | null; levelId: string | null; unitId: string | null; lessonId: string | null; minAge: number | null; maxAge: number | null; isPublished: boolean; isPublic: boolean; publishedAt: string | null }
interface Channel { id: string; source: string; url: string; externalId: string | null; isActive: boolean; autoPublish: boolean; syncedAt: string | null; lastError: string | null }
interface Data { items: Item[]; subjects: { id: string; name: string }[]; stages: { id: string; name: string }[]; levels: { id: string; name: string; age: number; stageId: string; isOpen: boolean }[]; channels: Channel[] }

const TYPES: Record<string, string> = { VIDEO: tx('فيديو'), LESSON: tx('درس'), WORKSHEET: tx('ورقة عمل'), IMAGE: tx('صورة'), PDF: tx('ملف PDF'), ACTIVITY: tx('نشاط'), ENRICHMENT: tx('إثراء') };
export const SOURCES: Record<string, string> = { YOUTUBE: tx('يوتيوب'), FACEBOOK: tx('فيسبوك'), INSTAGRAM: tx('إنستغرام'), TIKTOK: tx('تيك توك'), LINK: tx('رابط'), FILE: tx('ملف') };

function Cover({ i }: { i: Item }) {
  const [broken, setBroken] = useState(false);
  const Icon = i.source === 'FILE' ? FileText : i.type === 'VIDEO' ? Play : ExternalLink;
  // eslint-disable-next-line @next/next/no-img-element
  if (i.thumbnailUrl && !broken) return <span className="relative block"><img src={i.thumbnailUrl} alt="" loading="lazy" onError={() => setBroken(true)} className="aspect-video w-full object-cover" />{i.type === 'VIDEO' && <span className="absolute inset-0 m-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-brand-700 shadow"><Play className="h-6 w-6 fill-current" /></span>}</span>;
  return <span className={cn('flex aspect-video w-full items-center justify-center', { VIDEO: 'bg-red-50 text-red-600', WORKSHEET: 'bg-amber-50 text-amber-700', ACTIVITY: 'bg-emerald-50 text-emerald-700' }[i.type] ?? 'bg-brand-50 text-brand-700')}><Icon className="h-10 w-10" /></span>;
}

/** المكتبة المركزية: يتصفحها الجميع، وتديرها الإدارة */
export function LibraryView({ top }: { top?: ReactNode }) {
  const { can } = useSession(), manage = can('library.manage'), a = useAction();
  const [f, setF] = useState({ q: '', type: '', subjectId: '', levelId: '' }), [tab, setTab] = useState('items');
  const q = useApi<Data>(`/library${qs(f)}`);
  const [form, setForm] = useState<Item | 'new' | null>(null), [play, setPlay] = useState<Item | null>(null);
  const filtered = Object.values(f).some(Boolean);
  const move = (items: Item[], at: number, by: number) => { const ids = items.map((x) => x.id); [ids[at], ids[at + by]] = [ids[at + by], ids[at]]; a.run(() => api.put('/library/order', { ids }), tx('حُفظ الترتيب'), q.reload); };
  const body = (i: Item) => ({ title: i.title, description: i.description, type: i.type, url: i.url, fileId: i.file?.id ?? null, subjectId: i.subjectId, stageId: i.stageId, levelId: i.levelId, unitId: i.unitId, lessonId: i.lessonId, minAge: i.minAge, maxAge: i.maxAge });
  const open = (i: Item) => (i.source === 'YOUTUBE' && i.externalId ? setPlay(i) : i.file ? downloadFile(`/files/${i.file.id}`, i.file.originalName).catch(a.error) : window.open(i.url!, '_blank', 'noopener,noreferrer'));
  return (
    <div>
      <PageHeader title={tx('المكتبة التعليمية')} subtitle={tx('فيديوهات وأوراق عمل وأنشطة مرتبة بحسب المادة والصف')} actions={manage && <Button onClick={() => setForm('new')}><Plus className="h-4 w-4" /> {tx('إضافة مادة')}</Button>} />
      {manage && <Tabs value={tab} onChange={setTab} tabs={[{ value: 'items', label: tx('المواد') }, { value: 'channels', label: tx('القنوات') }]} />}
      {tab === 'items' && top}
      {tab === 'channels' && manage ? <DataState {...q}>{(d) => <Channels list={d.channels} reload={q.reload} />}</DataState> : (
        <>
          <div className="no-print mb-4 flex flex-wrap gap-2">
            <SearchInput className="w-60" value={f.q} onChange={(v) => setF({ ...f, q: v })} />
            <Select className="w-40" aria-label={tx('النوع')} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} placeholder={tx('كل الأنواع')} options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} />
            <Select className="w-44" aria-label={tx('المادة')} value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} placeholder={tx('كل المواد')} options={(q.data?.subjects ?? []).map((s) => ({ value: s.id, label: s.name }))} />
            <Select className="w-44" aria-label={tx('الصف')} value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })} placeholder={tx('كل الصفوف')} options={(q.data?.levels ?? []).filter((l) => l.isOpen).map((s) => ({ value: s.id, label: s.name }))} />
          </div>
          <DataState {...q}>
            {(d) => !d.items.length ? <Card><Empty text={filtered ? tx('لا مواد بهذا الاختيار') : tx('لم تُضف مواد إلى المكتبة بعد')} /></Card> : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {d.items.map((i, at) => (
                  <article key={i.id} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
                    <button type="button" onClick={() => open(i)} className="block text-start" aria-label={tx('فتح {0}', i.title)}><Cover i={i} /></button>
                    <div className="flex flex-1 flex-col gap-2 p-4">
                      <div className="flex flex-wrap gap-1.5"><Badge color="brand">{TYPES[i.type]}</Badge>{i.source !== 'FILE' && <Badge>{SOURCES[i.source]}</Badge>}{manage && !i.isPublished && <Badge color="amber">{tx('مخفي')}</Badge>}{manage && i.isPublic && <Badge color="green">{tx('في الموقع')}</Badge>}</div>
                      <h3 className="font-semibold leading-6 text-slate-900" dir="auto">{i.title}</h3>
                      <p className="text-xs text-slate-500">{[d.subjects.find((x) => x.id === i.subjectId)?.name, (d.levels.find((x) => x.id === i.levelId) ?? d.stages.find((x) => x.id === i.stageId))?.name, i.minAge && i.maxAge ? tx('من {0} إلى {1} سنة', i.minAge, i.maxAge) : i.minAge ? tx('من عمر {0}', i.minAge) : null].filter(Boolean).join(' · ')}</p>
                      {i.description && <p className="line-clamp-2 text-sm text-slate-600" dir="auto">{i.description}</p>}
                      {manage && (
                        <div className="mt-auto flex items-center border-t border-slate-100 pt-2">
                          <Button size="sm" variant="ghost" onClick={() => a.run(() => api.put(`/library/${i.id}`, { ...body(i), isPublished: !i.isPublished, isPublic: i.isPublished ? false : i.isPublic }), i.isPublished ? tx('أُخفيت المادة') : tx('نُشرت المادة'), q.reload)}>{i.isPublished ? tx('إخفاء') : tx('نشر')}</Button>
                          <span className="ms-auto flex">
                            {!filtered && <><Button size="sm" variant="ghost" disabled={!at} aria-label={tx('إلى الأعلى')} onClick={() => move(d.items, at, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button><Button size="sm" variant="ghost" disabled={at === d.items.length - 1} aria-label={tx('إلى الأسفل')} onClick={() => move(d.items, at, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button></>}
                            <Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setForm(i)}><Pencil className="h-3.5 w-3.5" /></Button>
                            <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={async () => { if (await a.confirm({ title: tx('حذف المادة من المكتبة'), message: tx('تُحذف «{0}» من المكتبة. المصدر الأصلي لا يتأثر.', i.title), danger: true, confirmText: tx('حذف') })) a.run(() => api.del(`/library/${i.id}`), tx('حُذفت المادة'), q.reload); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                          </span>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </DataState>
        </>
      )}
      {form && q.data && <ItemForm initial={form === 'new' ? undefined : form} d={q.data} onClose={() => setForm(null)} onSaved={q.reload} />}
      {play && <Modal open size="xl" onClose={() => setPlay(null)} title={play.title}><iframe title={play.title} src={`https://www.youtube-nocookie.com/embed/${play.externalId}?rel=0`} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-lg" /><a href={play.url!} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1 text-sm text-brand-700 hover:underline"><ExternalLink className="h-4 w-4" /> {tx('فتح في يوتيوب')}</a></Modal>}
    </div>
  );
}

interface Unit { id: string; title: string; levelId: string; lessons: { id: string; title: string }[] }
function ItemForm({ initial, d, onClose, onSaved }: { initial?: Item; d: Data; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), up = useUploadsHook(initial?.file ? [initial.file] : []);
  const [f, setF] = useState({ from: initial?.file ? 'file' : 'link', title: initial?.title ?? '', description: initial?.description ?? '', type: initial?.type ?? 'VIDEO', url: initial?.url ?? '', subjectId: initial?.subjectId ?? '', stageId: initial?.stageId ?? '', levelId: initial?.levelId ?? '', unitId: initial?.unitId ?? '', lessonId: initial?.lessonId ?? '', minAge: initial?.minAge ? String(initial.minAge) : '', maxAge: initial?.maxAge ? String(initial.maxAge) : '', isPublished: initial?.isPublished ?? true, isPublic: initial?.isPublic ?? false });
  const [saving, setSaving] = useState(false);
  const curricula = useApi<{ id: string; subjectId: string; status: string }[]>('/curriculum/curricula');
  const cur = curricula.data?.find((c) => c.subjectId === f.subjectId && c.status === 'ACTIVE') ?? curricula.data?.find((c) => c.subjectId === f.subjectId);
  const units = useApi<Unit[]>(cur && f.levelId ? `/curriculum/units${qs({ curriculumId: cur.id, levelId: f.levelId })}` : null);
  const link = f.from === 'link', file = up.files[up.files.length - 1];
  const save = async () => {
    setSaving(true);
    const { from: _, ...rest } = f;
    const body = { ...rest, url: link ? f.url.trim() : null, fileId: link ? null : file.id, minAge: f.minAge ? Number(f.minAge) : null, maxAge: f.maxAge ? Number(f.maxAge) : null, isPublic: link && f.isPublished && f.isPublic, ...Object.fromEntries(['subjectId', 'stageId', 'levelId', 'unitId', 'lessonId'].map((k) => [k, f[k as 'subjectId'] || null])) };
    await a.run(() => (initial ? api.put(`/library/${initial.id}`, body) : api.post('/library', body)), tx('حُفظت المادة'), () => { onSaved(); onClose(); });
    setSaving(false);
  };
  const opts = (l: { id: string; name: string }[]) => l.map((x) => ({ value: x.id, label: x.name }));
  return (
    <Modal open size="lg" onClose={onClose} title={initial ? tx('تعديل المادة') : tx('إضافة مادة')} footer={<><Button loading={saving} disabled={!f.title.trim() || up.busy || (link ? !f.url.trim() : !file)} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 sm:col-span-2">{[['link', tx('رابط رسمي')], ['file', tx('ملف من جهازك')]].map(([k, label]) => <button key={k} type="button" aria-pressed={f.from === k} onClick={() => setF({ ...f, from: k, type: k === 'file' && f.type === 'VIDEO' ? 'WORKSHEET' : f.type })} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-medium', f.from === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600')}>{label}</button>)}</div>
        {link ? <Field className="sm:col-span-2" label={tx('الرابط')} required hint={tx('من يوتيوب أو فيسبوك أو إنستغرام أو تيك توك أو أي موقع. يبقى الفيديو في مصدره')}><Input dir="ltr" type="url" placeholder="https://" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          : <Field className="sm:col-span-2" label={tx('الملف')} required><div className="space-y-2"><FileChips files={file ? [file] : []} onRemove={() => up.setFiles([])} /><UploadButton multiple={false} onFiles={up.add} busy={up.busy} /></div></Field>}
        <Field label={tx('العنوان')} required><Input maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={tx('النوع')} required><Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={Object.entries(TYPES).map(([value, label]) => ({ value, label }))} /></Field>
        <Field className="sm:col-span-2" label={tx('الوصف')}><Textarea rows={2} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={tx('المادة')}><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value, unitId: '', lessonId: '' })} placeholder={tx('عام')} options={opts(d.subjects)} /></Field>
        <Field label={tx('المرحلة')}><Select value={f.stageId} onChange={(e) => setF({ ...f, stageId: e.target.value, levelId: '', unitId: '', lessonId: '' })} placeholder={tx('كل المراحل')} options={opts(d.stages)} /></Field>
        <Field label={tx('الصف')}><Select value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value, stageId: d.levels.find((l) => l.id === e.target.value)?.stageId ?? f.stageId, unitId: '', lessonId: '' })} placeholder={tx('كل الصفوف')} options={opts(d.levels.filter((l) => !f.stageId || l.stageId === f.stageId))} /></Field>
        <Field label={tx('الوحدة')}><Select disabled={!units.data?.length} value={f.unitId} onChange={(e) => setF({ ...f, unitId: e.target.value, lessonId: '' })} placeholder={tx('بلا وحدة')} options={(units.data ?? []).map((u) => ({ value: u.id, label: u.title }))} /></Field>
        <Field label={tx('الدرس')}><Select disabled={!f.unitId} value={f.lessonId} onChange={(e) => setF({ ...f, lessonId: e.target.value })} placeholder={tx('بلا درس')} options={(units.data?.find((u) => u.id === f.unitId)?.lessons ?? []).map((l) => ({ value: l.id, label: l.title }))} /></Field>
        <div className="grid grid-cols-2 gap-3"><Field label={tx('من عمر')}><Input type="number" min={3} max={18} value={f.minAge} onChange={(e) => setF({ ...f, minAge: e.target.value })} /></Field><Field label={tx('إلى عمر')}><Input type="number" min={3} max={18} value={f.maxAge} onChange={(e) => setF({ ...f, maxAge: e.target.value })} /></Field></div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2"><Checkbox label={tx('ظاهرة للطلاب والمعلمين')} checked={f.isPublished} onChange={(isPublished) => setF({ ...f, isPublished })} />{link && <Checkbox label={tx('تظهر أيضاً في الموقع للزوار')} disabled={!f.isPublished} checked={f.isPublic && f.isPublished} onChange={(isPublic) => setF({ ...f, isPublic })} />}</div>
      </div>
    </Modal>
  );
}

function Channels({ list, reload }: { list: Channel[]; reload: () => void }) {
  return <div className="grid gap-4 md:grid-cols-2">{list.map((c) => <ChannelCard key={c.id} c={c} reload={reload} />)}</div>;
}
function ChannelCard({ c, reload }: { c: Channel; reload: () => void }) {
  const a = useAction(), yt = c.source === 'YOUTUBE';
  const [externalId, setExternalId] = useState(c.externalId ?? ''), [busy, setBusy] = useState(false);
  const save = (p: object) => a.run(() => api.put(`/library/channels/${c.id}`, { externalId: c.externalId, isActive: c.isActive, autoPublish: c.autoPublish, ...p }), tx('حُفظت القناة'), reload);
  const sync = async () => { setBusy(true); try { a.success(tr((await api.post<{ message: string }>(`/library/channels/${c.id}/sync`, {})).message)); reload(); } catch (e) { a.error(e); } finally { setBusy(false); } };
  return (
    <Card title={SOURCES[c.source]} actions={yt && c.externalId && <Button size="sm" loading={busy} onClick={sync}><RefreshCw className="h-4 w-4" /> {tx('مزامنة الآن')}</Button>}>
      <a href={c.url} target="_blank" rel="noopener noreferrer" dir="ltr" className="block break-all text-start text-sm text-brand-700 hover:underline">{c.url}</a>
      {yt ? (
        <div className="mt-4 space-y-3">
          <Field label={tx('رقم القناة')} hint={tx('يبدأ بـ UC، من إعدادات يوتيوب المتقدمة')}><div className="flex gap-2"><Input dir="ltr" value={externalId} onChange={(e) => setExternalId(e.target.value.trim())} />{externalId !== (c.externalId ?? '') && <Button size="sm" onClick={() => save({ externalId: externalId || null })}>{tx('حفظ')}</Button>}</div></Field>
          <Checkbox label={tx('مزامنة الفيديوهات الجديدة تلقائياً')} checked={c.isActive} onChange={(isActive) => save({ isActive })} />
          <Checkbox label={tx('نشر الجديد مباشرة بلا مراجعة')} checked={c.autoPublish} onChange={(autoPublish) => save({ autoPublish })} />
          <p className="text-xs text-slate-500">{c.lastError ? <span className="text-red-700">{tr(c.lastError)}</span> : c.syncedAt ? tx('آخر مزامنة: {0}', fmtDateTime(c.syncedAt)) : tx('لم تُزامن بعد')}</p>
        </div>
      ) : <p className="mt-3 text-sm text-slate-600">{tx('لا يتيح {0} قراءة المنشورات تلقائياً بلا مفتاح من صاحب الحساب. أضف المواد بروابطها من تبويب المواد.', SOURCES[c.source])}</p>}
    </Card>
  );
}
