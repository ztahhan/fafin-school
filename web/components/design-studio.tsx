'use client';
import { PointerEvent, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Image as ImageIcon, Minus, QrCode, Shapes, Sparkles, Square, Type, Upload } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { fmtDate, isoDate, STAGE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { CertData, CertDesign, CertificateView, defaultCertificate, El, element, FIELDS, PAGE_SIZES } from './certificate-design';
import { RemoveButton } from './feedback';
import { useAction } from './learning/action';
import { ART, artLabel, PATTERNS, RewardArt, RewardDesign, SHAPES, Stage, STAGE_DESIGN } from './reward-art';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Select, Tabs, Textarea, cn } from './ui';

export interface Template { id: string; kind: 'REWARD' | 'CERTIFICATE'; name: string; stage: string | null; subjectId: string | null; status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'; design: RewardDesign | CertDesign; updatedAt: string; subject: { name: string } | null }
export const DESIGN_STATUS: Record<string, { label: string; color: 'gray' | 'green' | 'amber' }> = { DRAFT: { label: tx('مسودة'), color: 'amber' }, PUBLISHED: { label: tx('منشور'), color: 'green' }, ARCHIVED: { label: tx('مؤرشف'), color: 'gray' } };
export const stageOptions = Object.entries(STAGE_LABELS).map(([value, label]) => ({ value, label }));
const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

export const sampleCertificate = (o: Partial<CertData> = {}): CertData => ({
  serial: 'HARF-0000-PREVIEW', studentName: 'اسم الطالب', title: 'شهادة إتمام', body: 'تشهد منصة حرف التعليمية بأن اسم الطالب أتمّ بنجاح اسم الدورة.', course: 'اسم الدورة', signatory: 'اسم الموقّع', signatoryTitle: 'صفته', issuedOn: isoDate(),
  extra: { language: 'AR', category: 'COURSE', titleEn: 'Certificate of Completion', bodyEn: 'HARF Educational Platform certifies that the student has successfully completed the course.', courseEn: 'Course name', signatoryEn: 'Signatory name' }, ...o,
});
export function DesignThumb({ t, full }: { full?: boolean; t: Pick<Template, 'kind' | 'design' | 'stage' | 'name'> }) {
  return t.kind === 'REWARD' ? <RewardArt kind="BADGE" tier={null} icon="star" stage={t.stage ?? 'DEVELOPMENT'} design={t.design as RewardDesign} size={130} title={t.name} /> : <CertificateView c={sampleCertificate({ stage: t.stage })} design={t.design as CertDesign} className={full ? 'rounded shadow-sm' : 'max-h-44 rounded shadow-md'} />;
}

const READY_ART: Record<Stage, string> = { FOUNDATION: 'star', DEVELOPMENT: 'rocket', MASTERY: 'book' }, READY_BG: Record<Stage, string> = { FOUNDATION: 'bg-[#fff6da]', DEVELOPMENT: 'bg-brand-50', MASTERY: 'bg-[#e3faf2]' };
/** استوديو التصميم: قوالب المكافآت والشهادات ومراحلها */
export function DesignStudio() {
  const [kind, setKind] = useState<'REWARD' | 'CERTIFICATE'>('CERTIFICATE'), [edit, setEdit] = useState<Partial<Template> | null>(null), [start, setStart] = useState(false), [archived, setArchived] = useState(false);
  const q = useApi<Template[]>(`/designs?kind=${kind}`), a = useAction();
  const status = (t: Template, s: string, ok: string) => a.run(() => api.post(`/designs/${t.id}/status`, { status: s }), ok, q.reload);
  if (edit) return edit.kind === 'REWARD' ? <RewardEditor t={edit} onClose={() => { setEdit(null); q.reload(); }} /> : <CertificateEditor t={edit} onClose={() => { setEdit(null); q.reload(); }} />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={kind} onChange={(v) => setKind(v as 'REWARD')} tabs={[{ value: 'CERTIFICATE', label: tx('تصاميم الشهادات') }, { value: 'REWARD', label: tx('تصاميم المكافآت') }]} />
        <div className="flex items-center gap-3"><Checkbox label={tx('إظهار المؤرشف')} checked={archived} onChange={setArchived} /><Button onClick={() => setStart(true)}>{tx('تصميم جديد')}</Button></div>
      </div>
      <Card title={tx('تصاميم حرف الجاهزة')}>
        <p className="-mt-1 mb-4 text-sm text-slate-600">{tx('تُستعمل تلقائياً حسب عمر الطالب. اختر واحداً لتبني عليه تصميمك.')}</p>
        <ul className="grid gap-4 md:grid-cols-3">
          {(Object.keys(STAGE_DESIGN) as Stage[]).map((stage) => {
            const design = kind === 'REWARD' ? { ...STAGE_DESIGN[stage], art: READY_ART[stage] } : defaultCertificate(stage);
            return (
              <li key={stage} className="flex flex-col overflow-hidden rounded-3xl border border-slate-200">
                <div className={cn('grid flex-1 place-items-center p-4', READY_BG[stage])}>{kind === 'REWARD' ? <div className="flex items-end justify-center">{['BADGE', 'MEDAL', 'TROPHY'].map((k) => <div key={k} className="w-1/3"><RewardArt kind={k} tier="GOLD" icon={READY_ART[stage]} stage={stage} size="100%" title={STAGE_LABELS[stage]} /></div>)}</div> : <DesignThumb full t={{ kind, stage, name: STAGE_LABELS[stage], design }} />}</div>
                <div className="flex items-center justify-between gap-2 p-3"><b className="font-display text-ink">{STAGE_LABELS[stage]}</b><Button size="sm" variant="secondary" onClick={() => setEdit({ kind, stage, design, name: '' })}>{tx('ابدأ منه')}</Button></div>
              </li>
            );
          })}
        </ul>
      </Card>
      <h2 className="font-display text-xl font-bold text-ink">{tx('تصاميمك')}</h2>
      <DataState {...q}>
        {(all) => {
          const rows = all.filter((t) => archived || t.status !== 'ARCHIVED');
          return !rows.length ? <Card><Empty text={tx('لا تصاميم بعد. وحتى تنشر تصميماً يُستعمل التصميم الأساسي لكل عمر.')} /></Card> : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {rows.map((t) => (
                <Card key={t.id}>
                  <div className="grid h-52 place-items-center overflow-hidden rounded-2xl bg-brand-50 p-3"><DesignThumb t={t} /></div>
                  <div className="mt-3 flex items-start justify-between gap-2"><div><b className="font-semibold">{t.name}</b><div className="text-xs text-slate-500">{t.stage ? STAGE_LABELS[t.stage] : tx('كل الأعمار')}{t.subject && ` · ${t.subject.name}`} · {fmtDate(t.updatedAt)}</div></div><Badge color={DESIGN_STATUS[t.status].color}>{DESIGN_STATUS[t.status].label}</Badge></div>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="secondary" onClick={() => setEdit(t)}>{tx('تعديل')}</Button>
                    <Button size="sm" variant="ghost" onClick={() => a.run(() => api.post(`/designs/${t.id}/copy`), tx('أُنشئت نسخة كمسودة'), q.reload)}><Copy className="h-3.5 w-3.5" /> {tx('نسخ')}</Button>
                    {t.status !== 'PUBLISHED' && <Button size="sm" variant="ghost" onClick={() => status(t, 'PUBLISHED', tx('نُشر التصميم'))}>{tx('نشر')}</Button>}
                    {t.status === 'PUBLISHED' && <Button size="sm" variant="ghost" onClick={async () => { if (await a.confirm({ title: tx('أرشفة التصميم'), message: tx('أرشفة «{0}»؟ يختفي من الاختيار، وتبقى الشهادات والإنجازات السابقة كما هي.', t.name), danger: true, confirmText: tx('أرشفة') })) status(t, 'ARCHIVED', tx('أُرشف التصميم')); }}>{tx('أرشفة')}</Button>}
                  </div>
                </Card>
              ))}
            </div>
          );
        }}
      </DataState>
      <p className="text-xs text-slate-500">{tx('ما صدر أو مُنح يحتفظ بتصميمه يوم صدوره، فلا يغيّره تعديل القالب.')}</p>
      {start && <StartModal kind={kind} onClose={() => setStart(false)} onStart={(t) => { setStart(false); setEdit(t); }} />}
    </div>
  );
}
function StartModal({ kind, onClose, onStart }: { kind: 'REWARD' | 'CERTIFICATE'; onClose: () => void; onStart: (t: Partial<Template>) => void }) {
  const [stage, setStage] = useState<Stage>('FOUNDATION'), [lang, setLang] = useState<'AR' | 'EN' | 'BI'>('AR'), [size, setSize] = useState<'A4L' | 'A4P'>('A4L');
  const design = kind === 'REWARD' ? { ...STAGE_DESIGN[stage], art: 'star' } : defaultCertificate(stage, lang, size);
  return (
    <Modal open size="lg" onClose={onClose} title={tx('تصميم جديد')} footer={<><Button onClick={() => onStart({ kind, stage, design, name: '' })}>{tx('ابدأ التصميم')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-5 sm:grid-cols-[14rem_1fr]">
        <div className="space-y-4">
          <Field label={tx('العمر')}><Select value={stage} onChange={(e) => setStage(e.target.value as Stage)} options={stageOptions} /></Field>
          {kind === 'CERTIFICATE' && <><Field label={tx('اللغة')}><Select value={lang} onChange={(e) => setLang(e.target.value as 'AR')} options={[{ value: 'AR', label: tx('العربية') }, { value: 'EN', label: tx('الإنجليزية') }, { value: 'BI', label: tx('اللغتان') }]} /></Field><Field label={tx('المقاس')}><Select value={size} onChange={(e) => setSize(e.target.value as 'A4L')} options={[{ value: 'A4L', label: tx('A4 عرضي') }, { value: 'A4P', label: tx('A4 طولي') }]} /></Field></>}
        </div>
        <div className="grid place-items-center rounded-2xl bg-brand-50 p-4"><div className={kind === 'CERTIFICATE' && size === 'A4P' ? 'w-56' : 'w-full max-w-md text-center'}><DesignThumb full t={{ kind, stage, name: '', design }} /></div></div>
      </div>
    </Modal>
  );
}

const ColorField = ({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) => <label className="flex items-center justify-between gap-2 text-sm text-slate-700">{label}<input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-slate-300 bg-white p-0.5" /></label>;
function useSave(t: Partial<Template>, onClose: () => void) {
  const a = useAction(), [id, setId] = useState(t.id), [name, setName] = useState(t.name ?? ''), [stage, setStage] = useState(t.stage ?? ''), [busy, setBusy] = useState(false);
  const save = async (design: object, publish: boolean) => {
    setBusy(true);
    await a.run(async () => {
      const body = { kind: t.kind, name: name.trim(), stage: stage || null, subjectId: t.subjectId ?? null, design };
      const r = await (id ? api.put<Template>(`/designs/${id}`, body) : api.post<Template>('/designs', body));
      setId(r.id);
      if (publish) await api.post(`/designs/${r.id}/status`, { status: 'PUBLISHED' });
    }, publish ? tx('نُشر التصميم') : tx('تم الحفظ'), publish ? onClose : undefined);
    setBusy(false);
  };
  const bar = (design: object) => (
    <Card>
      <div className="flex flex-wrap items-end gap-3">
        <Field label={tx('اسم التصميم')} required className="min-w-52 flex-1"><Input maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={tx('العمر')} className="w-48"><Select value={stage} onChange={(e) => setStage(e.target.value)} placeholder={tx('كل الأعمار')} options={stageOptions} /></Field>
        <Button variant="secondary" loading={busy} disabled={!name.trim()} onClick={() => save(design, false)}>{t.status === 'PUBLISHED' ? tx('حفظ') : tx('حفظ كمسودة')}</Button>
        {t.status !== 'PUBLISHED' && <Button loading={busy} disabled={!name.trim()} onClick={() => save(design, true)}>{tx('حفظ ونشر')}</Button>}
        <Button variant="ghost" onClick={async () => { if (await a.confirm({ title: tx('العودة إلى التصاميم'), message: tx('ما لم تحفظه يضيع.') })) onClose(); }}>{tx('رجوع')}</Button>
      </div>
      {t.status === 'PUBLISHED' && <p className="mt-2 text-xs text-slate-500">{tx('هذا التصميم منشور: يسري الحفظ على الشهادات والمكافآت القادمة فقط.')}</p>}
    </Card>
  );
  return { bar, stage };
}

function AssetPicker({ onPick, onClose }: { onPick: (id: string) => void; onClose: () => void }) {
  const q = useApi<{ id: string; name: string; attachmentId: string }[]>('/designs/assets'), a = useAction(), input = useRef<HTMLInputElement>(null);
  const upload = (f?: File) => { if (!f) return; a.run(() => api.upload(f, '/designs/assets'), tx('أُضيفت الصورة'), q.reload); };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('مكتبة الصور')}>
      <div className="mb-4 flex flex-wrap items-center gap-3"><input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} /><Button size="sm" onClick={() => input.current?.click()}><Upload className="h-4 w-4" /> {tx('رفع صورة')}</Button><p className="text-xs text-slate-600">{tx('ارفع رسوماً تملك المنصة حق استعمالها. لا صور أطفال ولا شخصيات محمية.')}</p></div>
      <DataState {...q} empty={(d) => !d.length}>{(d) => <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">{d.map((x) => <button key={x.id} type="button" title={x.name} onClick={() => onPick(x.attachmentId)} className="aspect-square rounded-lg border border-slate-200 bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:16px_16px] p-1 hover:border-brand-600"><img src={`/api/files/${x.attachmentId}`} alt={x.name} className="h-full w-full object-contain" /></button>)}</div>}</DataState>
    </Modal>
  );
}
const ArtGrid = ({ value, color, stage, onPick }: { value?: string; color: string; stage?: string; onPick: (k: string) => void }) => <div className="grid grid-cols-6 gap-1.5">{Object.entries(ART).map(([k, x]) => <button key={k} type="button" title={x.label} aria-label={x.label} aria-pressed={value === k} onClick={() => onPick(k)} className={cn('rounded-lg border p-1', value === k ? 'border-brand-700 bg-brand-50' : 'border-slate-200 hover:border-brand-400')}><svg viewBox="0 0 100 100">{x.draw({ primary: color, secondary: '#fff4d2', accent: '#1b2350' }, stage === 'FOUNDATION')}</svg></button>)}</div>;

function RewardEditor({ t, onClose }: { t: Partial<Template>; onClose: () => void }) {
  const [d, setD] = useState(t.design as RewardDesign), [assets, setAssets] = useState(false), { bar, stage } = useSave(t, onClose), color = (k: 'primary' | 'secondary' | 'accent') => (v: string) => setD({ ...d, colors: { ...d.colors, [k]: v } });
  return (
    <div className="space-y-4">
      {bar(d)}
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <Card title={tx('المعاينة')}><div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{[['BADGE', tx('وسام')], ['MEDAL', tx('ميدالية')], ['TROPHY', tx('كأس')], ['ITEM', tx('مقتنى')]].map(([k, l]) => <figure key={k} className="text-center"><RewardArt kind={k} tier="GOLD" icon="star" stage={stage || 'DEVELOPMENT'} design={d} size="100%" title={l} /><figcaption className="mt-1 text-sm text-slate-600">{l}</figcaption></figure>)}</div></Card>
        <Card>
          <div className="space-y-4">
            <div><div className="mb-1.5 flex items-center justify-between text-sm font-medium text-slate-700">{tx('الرسم')}<Button size="sm" variant="ghost" onClick={() => setAssets(true)}><ImageIcon className="h-4 w-4" /> {tx('صورة مرفوعة')}</Button></div><ArtGrid value={d.assetId ? undefined : d.art} color={d.colors.primary} stage={stage} onPick={(art) => setD({ ...d, art, assetId: null })} /></div>
            <Field label={tx('الإطار')}><Select value={d.shape} onChange={(e) => setD({ ...d, shape: e.target.value })} options={opts(SHAPES)} /></Field>
            <Field label={tx('النقش')}><Select value={d.pattern} onChange={(e) => setD({ ...d, pattern: e.target.value })} options={opts(PATTERNS)} /></Field>
            <ColorField label={tx('اللون الأساسي')} value={d.colors.primary} onChange={color('primary')} /><ColorField label={tx('لون الخلفية')} value={d.colors.secondary} onChange={color('secondary')} /><ColorField label={tx('لون الحواف')} value={d.colors.accent} onChange={color('accent')} />
            <div className="flex gap-5"><Checkbox label={tx('شريط')} checked={d.ribbon} onChange={(ribbon) => setD({ ...d, ribbon })} /><Checkbox label={tx('لمعان')} checked={d.sparkle} onChange={(sparkle) => setD({ ...d, sparkle })} /></div>
          </div>
        </Card>
      </div>
      {assets && <AssetPicker onClose={() => setAssets(false)} onPick={(assetId) => { setD({ ...d, assetId }); setAssets(false); }} />}
    </div>
  );
}

const BORDERS = { none: tx('بلا إطار'), line: tx('خط'), double: tx('خطان'), dashed: tx('متقطع'), corners: tx('زوايا'), ornate: tx('مزخرف'), playful: tx('كرات ملونة'), party: tx('احتفال حرف'), space: tx('فضاء حرف'), elite: tx('أشرطة حرف') };
const TYPES: Record<El['type'], string> = { text: tx('نص'), logo: tx('شعار حرف'), qr: tx('رمز التحقق'), art: tx('رسم'), image: tx('صورة'), line: tx('خط'), shape: tx('شكل') };
/** يقبل الرقم وهو يُكتب إذا كان ضمن الحدود، ويضبطه عليها عند مغادرة الخانة: فلا يقفز الرقم أثناء الكتابة */
function Num({ label, value, onChange, min = -Infinity, max = Infinity, step = 1 }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number }) {
  const [draft, setDraft] = useState<string | null>(null);
  const done = () => { if (draft !== null && draft !== '') { const n = Math.min(max, Math.max(min, Number(draft))); if (n !== value) onChange(n); } setDraft(null); };
  return <Field label={label}><Input dir="ltr" type="number" min={Number.isFinite(min) ? min : undefined} max={Number.isFinite(max) ? max : undefined} step={step} value={draft ?? value} onBlur={done} onKeyDown={(e) => e.key === 'Enter' && done()} onChange={(e) => { const v = e.target.value, n = Number(v); setDraft(v); if (v !== '' && n >= min && n <= max) onChange(n); }} /></Field>;
}

function CertificateEditor({ t, onClose }: { t: Partial<Template>; onClose: () => void }) {
  const [d, setDesign] = useState(t.design as CertDesign), [past, setPast] = useState<CertDesign[]>([]), [sel, setSel] = useState<string | null>(null), [assets, setAssets] = useState<'image' | 'page' | null>(null), [arts, setArts] = useState(false);
  const { bar, stage } = useSave(t, onClose), a = useAction(), svg = useRef<HTMLDivElement>(null), drag = useRef<{ id: string; dx: number; dy: number; resize: boolean; el: El } | null>(null);
  // كل تعديل يُحفظ قبله للتراجع
  const setD = (n: CertDesign, keep = true) => { if (keep) setPast((p) => [...p.slice(-39), d]); setDesign(n); };
  const cur = d.elements.find((e) => e.id === sel), change = (o: Partial<El>, keep = true) => setD({ ...d, elements: d.elements.map((e) => (e.id === sel ? { ...e, ...o } : e)) }, keep);
  const add = (e: El) => { if (d.elements.length >= 60) return a.error(new Error(tx('عناصر التصميم أكثر من 60'))); setD({ ...d, elements: [...d.elements, e] }); setSel(e.id); };
  const at = (e: PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * d.page.w, y: ((e.clientY - r.top) / r.height) * d.page.h }; };
  const down = (e: PointerEvent<SVGElement>, el: El, resize = false) => { e.stopPropagation(); setSel(el.id); setPast((p) => [...p.slice(-39), d]); const p = at(e); drag.current = { id: el.id, dx: p.x - el.x, dy: p.y - el.y, resize, el }; svg.current!.setPointerCapture(e.pointerId); };
  const move = (e: PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    const p = at(e), r = (n: number) => Math.round(n * 2) / 2;
    const o = g.resize ? { w: Math.max(4, r(p.x - g.el.x)), h: Math.max(g.el.type === 'line' ? 0.3 : 4, r(p.y - g.el.y)) } : { x: r(p.x - g.dx), y: r(p.y - g.dy) };
    if (!g.resize && Math.abs(o.x! + g.el.w / 2 - d.page.w / 2) < 1.5) o.x = d.page.w / 2 - g.el.w / 2; // التصاق بالمنتصف
    setDesign((x) => ({ ...x, elements: x.elements.map((k) => (k.id === g.id ? { ...k, ...o } : k)) }));
  };
  const layer = (n: number) => { const l = [...d.elements], i = l.findIndex((e) => e.id === sel), j = i + n; if (j < 0 || j >= l.length) return; [l[i], l[j]] = [l[j], l[i]]; setD({ ...d, elements: l }); };
  /** تغيير المقاس يعيد توزيع العناصر على الصفحة الجديدة، فلا يخرج عنصر عن حدودها */
  const fit = (w: number, h: number): El[] => {
    const sx = w / d.page.w, sy = h / d.page.h, s = Math.min(sx, sy), r = (n: number) => Math.round(n * 10) / 10;
    return d.elements.map((e) => {
      const wide = e.type === 'text' || e.type === 'line' || e.type === 'shape', W = e.w * (wide ? sx : s), H = e.h * (e.type === 'text' || e.type === 'line' ? 1 : wide ? sy : s);
      return { ...e, w: r(W), h: r(H), x: r((e.x + e.w / 2) * sx - W / 2), y: r((e.y + e.h / 2) * sy - H / 2), ...(e.type === 'text' ? { size: r(Math.max(6, e.size * Math.min(1, sx))) } : {}) };
    });
  };
  const page = (o: Partial<CertDesign['page']>) => { const p = { ...d.page, ...o }; setD({ ...d, page: p, elements: p.w !== d.page.w || p.h !== d.page.h ? fit(p.w, p.h) : d.elements }); }, key = (e: React.KeyboardEvent) => {
    if (!cur) return;
    const s = e.shiftKey ? 5 : 1, m: Record<string, Partial<El>> = { ArrowLeft: { x: cur.x - s }, ArrowRight: { x: cur.x + s }, ArrowUp: { y: cur.y - s }, ArrowDown: { y: cur.y + s } };
    if (m[e.key]) { e.preventDefault(); change(m[e.key]); } else if (e.key === 'Delete') { setD({ ...d, elements: d.elements.filter((x) => x.id !== sel) }); setSel(null); }
  };
  const mid = { x: d.page.w / 2, y: d.page.h / 2 }, preview = sampleCertificate({ stage: stage || null });
  return (
    <div className="space-y-4">
      {bar(d)}
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={tx('إضافة حقل')} className="!w-56" value="" onChange={(e) => e.target.value && add(element('text', mid.x - 45, mid.y, 90, 12, { text: e.target.value, size: 16 }))} placeholder={tx('إضافة حقل متغير')} options={opts(FIELDS)} />
        {([['text', Type, () => add(element('text', mid.x - 40, mid.y, 80, 12, { text: tx('نص جديد'), size: 16 }))], ['art', Sparkles, () => setArts(true)], ['image', ImageIcon, () => setAssets('image')], ['shape', Shapes, () => add(element('shape', mid.x - 20, mid.y - 10, 40, 20, { color: '#ffc93c', shape: 'round' }))], ['line', Minus, () => add(element('line', mid.x - 30, mid.y, 60, 0.8, { color: '#1b2350' }))], ['qr', QrCode, () => add(element('qr', mid.x - 12, mid.y - 12, 24, 24))], ['logo', Square, () => add(element('logo', mid.x - 25, mid.y - 12, 50, 24))]] as const).map(([k, Icon, fn]) => <Button key={k} size="sm" variant="secondary" onClick={fn}><Icon className="h-4 w-4" /> {TYPES[k]}</Button>)}
        <Button size="sm" variant="ghost" disabled={!past.length} onClick={() => { setDesign(past[past.length - 1]); setPast(past.slice(0, -1)); }}>{tx('تراجع')}</Button>
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_20rem]">
        <div className="grid items-start justify-items-center self-start rounded-3xl bg-gradient-to-br from-brand-100 to-[#fff0bd] p-3 sm:p-6">
          <div ref={svg} dir="ltr" tabIndex={0} onKeyDown={key} onPointerDown={() => setSel(null)} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)} className="w-full select-none bg-white shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-600" style={{ maxWidth: `min(100%, ${(d.page.w / d.page.h) * 78}vh)` }} aria-label={tx('لوحة التصميم. حرّك العنصر المختار بالأسهم')}>
            <CertificateView c={preview} design={d}>
              {d.elements.map((e) => <rect key={e.id} x={e.x} y={e.y} width={e.w} height={Math.max(e.h, 3)} fill="transparent" stroke={sel === e.id ? '#2b4bd8' : 'none'} strokeWidth=".6" strokeDasharray="2 1" style={{ cursor: 'move', touchAction: 'none' }} onPointerDown={(ev) => down(ev, e)} />)}
              {cur && <rect x={cur.x + cur.w - 2} y={cur.y + cur.h - 2} width="4" height="4" fill="#2b4bd8" stroke="#fff" strokeWidth=".5" style={{ cursor: 'nwse-resize', touchAction: 'none' }} onPointerDown={(ev) => down(ev, cur, true)} />}
            </CertificateView>
          </div>
        </div>
        <div className="space-y-4">
          {cur ? (
            <Card title={TYPES[cur.type]} actions={<div className="flex gap-1"><Button size="sm" variant="ghost" aria-label={tx('إلى الأمام')} onClick={() => layer(1)}><ArrowUp className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={tx('إلى الخلف')} onClick={() => layer(-1)}><ArrowDown className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={tx('نسخ')} onClick={() => add({ ...cur, id: `${cur.type}-${Date.now()}`, x: cur.x + 5, y: cur.y + 5 })}><Copy className="h-4 w-4" /></Button><RemoveButton what={TYPES[cur.type]} onRemove={() => { setD({ ...d, elements: d.elements.filter((e) => e.id !== sel) }); setSel(null); }} /></div>}>
              <div className="space-y-3">
                {cur.type === 'text' && <>
                  <Field label={tx('النص')}><Textarea rows={2} maxLength={600} value={cur.text} onChange={(e) => change({ text: e.target.value })} /></Field>
                  <div className="grid grid-cols-2 gap-3"><Field label={tx('الخط')}><Select value={cur.font} onChange={(e) => change({ font: e.target.value })} options={[{ value: 'sans', label: tx('واضح') }, { value: 'display', label: tx('مرح') }, { value: 'serif', label: tx('رسمي') }]} /></Field><Num label={tx('الحجم')} min={4} max={120} value={cur.size} onChange={(size) => change({ size })} /><Field label={tx('المحاذاة')}><Select value={cur.align} onChange={(e) => change({ align: e.target.value })} options={[{ value: 'center', label: tx('وسط') }, { value: 'start', label: tx('بداية السطر') }, { value: 'end', label: tx('نهاية السطر') }]} /></Field><Field label={tx('الاتجاه')}><Select value={cur.dir} onChange={(e) => change({ dir: e.target.value })} options={[{ value: 'auto', label: tx('تلقائي') }, { value: 'rtl', label: tx('من اليمين') }, { value: 'ltr', label: tx('من اليسار') }]} /></Field></div>
                  <Checkbox label={tx('عريض')} checked={cur.bold} onChange={(bold) => change({ bold })} />
                </>}
                {cur.type === 'art' && <ArtGrid value={cur.art} color={cur.color} stage={stage} onPick={(art) => change({ art })} />}
                {cur.type === 'shape' && <Field label={tx('الشكل')}><Select value={cur.shape} onChange={(e) => change({ shape: e.target.value })} options={[{ value: 'rect', label: tx('مستطيل') }, { value: 'round', label: tx('حواف مستديرة') }, { value: 'circle', label: tx('دائرة') }]} /></Field>}
                {['text', 'art', 'shape', 'line'].includes(cur.type) && <ColorField label={tx('اللون')} value={cur.color} onChange={(color) => change({ color })} />}
                <div className="grid grid-cols-2 gap-3"><Num label={tx('من اليسار (مم)')} step={0.5} value={cur.x} onChange={(x) => change({ x })} /><Num label={tx('من الأعلى (مم)')} step={0.5} value={cur.y} onChange={(y) => change({ y })} /><Num label={tx('العرض (مم)')} min={1} step={0.5} value={cur.w} onChange={(w) => change({ w: Math.max(1, w) })} /><Num label={tx('الارتفاع (مم)')} min={0.2} step={0.5} value={cur.h} onChange={(h) => change({ h: Math.max(0.2, h) })} /></div>
                <label className="block text-sm text-slate-700">{tx('الوضوح')}<input type="range" min={0.05} max={1} step={0.05} value={cur.opacity} onChange={(e) => change({ opacity: Number(e.target.value) })} className="w-full" /></label>
              </div>
            </Card>
          ) : <Card><p className="text-sm text-slate-600">{tx('اضغط على عنصر لتعديله، واسحبه لتحريكه. ومن مربعه السفلي تغيّر حجمه.')}</p></Card>}
          <Card title={tx('الصفحة')}>
            <div className="space-y-3">
              <Field label={tx('المقاس')}><Select value={d.page.size} onChange={(e) => { const size = e.target.value as 'A4L', s = PAGE_SIZES[size]; page(s ? { size, w: s[0], h: s[1] } : { size }); }} options={[{ value: 'A4L', label: tx('A4 عرضي') }, { value: 'A4P', label: tx('A4 طولي') }, { value: 'CUSTOM', label: tx('مقاس خاص') }]} /></Field>
              {d.page.size === 'CUSTOM' && <div className="grid grid-cols-2 gap-3"><Num label={tx('العرض (مم)')} min={80} max={600} value={d.page.w} onChange={(w) => page({ w })} /><Num label={tx('الارتفاع (مم)')} min={80} max={600} value={d.page.h} onChange={(h) => page({ h })} /></div>}
              <ColorField label={tx('لون الخلفية')} value={d.page.color} onChange={(color) => page({ color })} /><ColorField label={tx('لون التدرج')} value={d.page.color2} onChange={(color2) => page({ color2 })} />
              <Field label={tx('النقش')}><Select value={d.page.pattern} onChange={(e) => page({ pattern: e.target.value })} options={opts(PATTERNS)} /></Field>{d.page.pattern !== 'none' && <ColorField label={tx('لون النقش')} value={d.page.patternColor} onChange={(patternColor) => page({ patternColor })} />}
              <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setAssets('page')}><ImageIcon className="h-4 w-4" /> {tx('صورة خلفية')}</Button>{d.page.assetId && <Button size="sm" variant="ghost" onClick={() => page({ assetId: null })}>{tx('إزالتها')}</Button>}</div>
              <Field label={tx('الإطار')}><Select value={d.border.style} onChange={(e) => setD({ ...d, border: { ...d.border, style: e.target.value } })} options={opts(BORDERS)} /></Field>
              {d.border.style !== 'none' && <><ColorField label={tx('لون الإطار')} value={d.border.color} onChange={(color) => setD({ ...d, border: { ...d.border, color } })} /><Num label={tx('سماكته (مم)')} min={0.2} max={10} step={0.1} value={d.border.width} onChange={(width) => setD({ ...d, border: { ...d.border, width } })} /></>}
            </div>
          </Card>
          {!d.elements.some((e) => e.type === 'qr') && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('لا رمز تحقق في هذا التصميم. أضفه ليتأكد من يستلم الشهادة من صحتها.')}</p>}
        </div>
      </div>
      {assets && <AssetPicker onClose={() => setAssets(null)} onPick={(assetId) => { if (assets === 'page') page({ assetId }); else add(element('image', mid.x - 20, mid.y - 20, 40, 40, { assetId })); setAssets(null); }} />}
      {arts && <Modal open size="sm" onClose={() => setArts(false)} title={tx('اختر رسماً')}><ArtGrid color="#ffb81f" stage={stage} onPick={(art) => { add(element('art', mid.x - 18, mid.y - 18, 36, 36, { art, color: '#ffb81f' })); setArts(false); }} /></Modal>}
    </div>
  );
}
export { artLabel };
