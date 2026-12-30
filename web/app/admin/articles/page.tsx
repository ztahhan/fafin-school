'use client';
import { tx } from '@/lib/i18n';
import { useRef, useState } from 'react';
import { Eye, ImagePlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { ArticleBody } from '@/components/site/article-body';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Table, Td, Textarea, Th } from '@/components/ui';

interface Row { id: string; slug: string; title: string; excerpt: string; category: string | null; author: string; isPublished: boolean; publishAt: string | null; updatedAt: string }
interface Form { id?: string; title: string; slug: string; excerpt: string; body: string; author: string; category: string; tags: string; seoTitle: string; seoDescription: string; coverUrl: string; coverAlt: string; isPublished: boolean; publishAt: string }
const EMPTY: Form = { title: '', slug: '', excerpt: '', body: '', author: 'فريق منصة حرف التعليمية', category: '', tags: '', seoTitle: '', seoDescription: '', coverUrl: '', coverAlt: '', isPublished: false, publishAt: '' };
/** وقت الجهاز لحقل التاريخ */
const local = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const date = (iso: string) => new Date(iso).toLocaleString('ar-SY-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
const State = ({ a }: { a: Row }) => !a.isPublished ? <Badge>{tx('مسودة')}</Badge> : a.publishAt && new Date(a.publishAt) > new Date() ? <Badge color="amber">{tx('مجدول: {0}', date(a.publishAt))}</Badge> : <Badge color="green">{tx('منشور')}</Badge>;

export default function ArticlesAdminPage() {
  const fb = useFeedback();
  const q = useApi<Row[]>('/articles');
  const [f, setF] = useState<Form | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const set = (x: Partial<Form>) => setF((v) => v && { ...v, ...x });

  const open = async (id: string, show = false) => {
    try {
      const a = await api.get<Omit<Form, 'tags' | 'publishAt'> & { tags: string[]; publishAt: string | null }>(`/articles/${id}`);
      setF({ ...EMPTY, ...Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v ?? ''])), tags: a.tags.join('، '), publishAt: local(a.publishAt), isPublished: a.isPublished } as Form);
      setPreview(show);
    } catch (e) {
      fb.error(e);
    }
  };
  const save = async (stay = false): Promise<string | null> => {
    if (!f) return null;
    const { id, ...d } = f;
    const body = { title: d.title, slug: d.slug, excerpt: d.excerpt, body: d.body, author: d.author, category: d.category, tags: d.tags.split(/[،,]/).map((x) => x.trim()).filter(Boolean), seoTitle: d.seoTitle, seoDescription: d.seoDescription, coverUrl: d.coverUrl, coverAlt: d.coverAlt, isPublished: d.isPublished, publishAt: d.publishAt ? new Date(d.publishAt).toISOString() : undefined };
    setBusy(true);
    try {
      const a = id ? await api.patch<{ id: string }>(`/articles/${id}`, body) : await api.post<{ id: string }>('/articles', body);
      if (stay) set({ id: a.id });
      else {
        fb.success(tx('تم حفظ المقال'));
        setF(null);
      }
      q.reload();
      return a.id;
    } catch (e) {
      fb.error(e);
      return null;
    } finally {
      setBusy(false);
    }
  };
  /** الصورة تتبع مقالاً محفوظاً، فيُحفظ أولاً كما هو */
  const upload = async (file: File | undefined, cover: boolean) => {
    if (!file || !f) return;
    const id = f.id ?? (await save(true));
    if (!id) return;
    setBusy(true);
    try {
      const r = await api.upload<{ url: string }>(file, `/articles/${id}/images`);
      if (cover) set({ coverUrl: r.url });
      else {
        const at = text.current?.selectionStart ?? f.body.length;
        set({ body: `${f.body.slice(0, at)}\n\n![${tx('وصف الصورة')}](${r.url})\n\n${f.body.slice(at)}` });
      }
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const remove = async (a: Row) => {
    if (!(await fb.confirm({ title: tx('حذف المقال'), message: tx('حذف «{0}» نهائياً مع صوره؟ لإخفائه فقط، افتحه وأوقف النشر.', a.title), confirmText: tx('حذف'), danger: true }))) return;
    try {
      await api.del(`/articles/${a.id}`);
      fb.success(tx('تم حذف المقال'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const ready = !!f && !!f.title.trim() && !!f.slug.trim() && !!f.excerpt.trim() && !!f.body.trim() && !!f.author.trim();
  const pick = (cover: boolean, label: string) => (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 has-focus-visible:outline-2">
      <ImagePlus className="h-4 w-4" /> {label}
      <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" disabled={busy || !ready} onChange={(e) => { void upload(e.target.files?.[0], cover); e.target.value = ''; }} />
    </label>
  );

  return (
    <div>
      <PageHeader title={tx('المدونة')} subtitle={tx('المقال المنشور يظهر في الموقع خلال دقيقة. المسودة لا يراها الزوار')} actions={<Button onClick={() => { setF(EMPTY); setPreview(false); }}><Plus className="h-4 w-4" /> {tx('مقال جديد')}</Button>} />
      <Card padded={false}>
        <DataState {...q} empty={(d) => !d.length}>
          {(rows) => (
            <Table>
              <thead><tr><Th>{tx('العنوان')}</Th><Th>{tx('القسم')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.id}>
                    <Td className="max-w-md whitespace-normal"><span className="font-medium">{a.title}</span><div dir="ltr" className="text-xs text-slate-500 rtl:text-right">/blog/{a.slug}</div></Td>
                    <Td>{a.category || '—'}</Td>
                    <Td><State a={a} /></Td>
                    <Td>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" aria-label={tx('معاينة')} title={tx('معاينة')} onClick={() => open(a.id, true)}><Eye className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={tx('تعديل')} title={tx('تعديل')} onClick={() => open(a.id)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} title={tx('حذف')} onClick={() => remove(a)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      <Modal open={!!f} onClose={() => setF(null)} size="xl" title={preview ? tx('معاينة المقال') : f?.id ? tx('تعديل المقال') : tx('مقال جديد')} footer={<div className="flex gap-2"><Button variant="secondary" onClick={() => setPreview(!preview)}>{preview ? tx('عودة إلى التعديل') : tx('معاينة')}</Button><Button onClick={() => save()} disabled={!ready || busy}>{f?.isPublished ? tx('حفظ ونشر') : tx('حفظ مسودة')}</Button></div>}>
        {f && preview && (
          <article className="mx-auto max-w-2xl" lang="ar" dir="rtl">
            <h1 className="font-display text-3xl font-extrabold leading-tight text-ink">{f.title}</h1>
            <p className="mt-3 text-lg text-slate-600">{f.excerpt}</p>
            <p className="mt-3 text-sm text-slate-600">{f.author}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.coverUrl && <img src={f.coverUrl} alt={f.coverAlt} className="mt-5 aspect-[16/9] w-full rounded-2xl object-cover" />}
            <div className="mt-6"><ArticleBody text={f.body} /></div>
          </article>
        )}
        {f && !preview && (
          <div className="space-y-4">
            <Field label={tx('عنوان المقال')} required><Input maxLength={150} value={f.title} onChange={(e) => set({ title: e.target.value })} /></Field>
            <Field label={tx('الرابط بالإنجليزية')} required hint={tx('مثال: reading-at-six. لا تغيّره بعد النشر حتى لا تنكسر الروابط')}><Input dir="ltr" maxLength={80} value={f.slug} onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, '-') })} /></Field>
            <Field label={tx('الملخص')} required hint={tx('جملة أو جملتان تظهران في قائمة المقالات')}><Textarea rows={2} maxLength={300} value={f.excerpt} onChange={(e) => set({ excerpt: e.target.value })} /></Field>
            <Field label={tx('نص المقال')} required hint={tx('## عنوان، ### عنوان فرعي، - نقطة، 1. رقم، **بارز**، [نص](رابط)')}><Textarea ref={text} rows={16} maxLength={30000} value={f.body} onChange={(e) => set({ body: e.target.value })} /></Field>
            <div className="flex flex-wrap items-center gap-3">
              {pick(false, tx('أضف صورة في النص'))}
              {pick(true, f.coverUrl ? tx('غيّر صورة الغلاف') : tx('صورة الغلاف'))}
              {f.coverUrl && <Button size="sm" variant="ghost" onClick={() => set({ coverUrl: '', coverAlt: '' })}>{tx('أزل الغلاف')}</Button>}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.coverUrl && <img src={f.coverUrl} alt="" className="h-14 rounded-lg" />}
            </div>
            {f.coverUrl && <Field label={tx('وصف صورة الغلاف')} hint={tx('يقرؤه من لا يرى الصورة، ومحركات البحث')}><Input maxLength={150} value={f.coverAlt} onChange={(e) => set({ coverAlt: e.target.value })} /></Field>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={tx('الكاتب')} required><Input maxLength={100} value={f.author} onChange={(e) => set({ author: e.target.value })} /></Field>
              <Field label={tx('القسم')}><Input maxLength={60} value={f.category} onChange={(e) => set({ category: e.target.value })} /></Field>
              <Field label={tx('الوسوم')} hint={tx('افصل بينها بفاصلة')}><Input value={f.tags} onChange={(e) => set({ tags: e.target.value })} /></Field>
            </div>
            <Field label={tx('العنوان في Google')} hint={tx('{0} من 70 حرفاً. فارغ = عنوان المقال', f.seoTitle.length)}><Input maxLength={70} value={f.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} /></Field>
            <Field label={tx('الوصف في Google')} hint={tx('{0} من 170 حرفاً. فارغ = الملخص', f.seoDescription.length)}><Textarea rows={2} maxLength={170} value={f.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} /></Field>
            <Checkbox label={tx('منشور في الموقع')} checked={f.isPublished} onChange={(v) => set({ isPublished: v })} />
            {f.isPublished && <Field label={tx('موعد النشر')} hint={tx('فارغ = الآن. موعد لاحق = يظهر وحده في وقته')}><Input type="datetime-local" value={f.publishAt} onChange={(e) => set({ publishAt: e.target.value })} /></Field>}
          </div>
        )}
      </Modal>
    </div>
  );
}
