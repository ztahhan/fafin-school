'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { CONTENT_STATUS, ContentStatus, TajweedTier, TIERS } from '@/lib/learning';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, PageHeader, Select, Tabs, Textarea, cn, inputCls } from '../ui';
import { useAction } from './action';
import { AudioFile, StatusBadge } from './content';
import { Narration, RecitationQueue, Rule, surahOptions, useSurahs } from './quran';

/** أكاديمية القرآن: كل رواية بنصها وتجويدها وتسجيلاتها، ولا يُعتمد شيء دون مختص مسمّى */
export function QuranAdmin() {
  const q = useApi<Narration[]>('/quran/narrations');
  const [tab, setTab] = useState('recitations');
  const [picked, setPicked] = useState('');
  const id = picked || q.data?.find((n) => n.isDefault)?.id || '';
  const chooser = <Field label={tx('الرواية')} className="mb-4 max-w-sm"><Select value={id} onChange={(e) => setPicked(e.target.value)} options={(q.data ?? []).map((n) => ({ value: n.id, label: n.name }))} /></Field>;
  return (
    <div>
      <PageHeader title={tx('أكاديمية القرآن الكريم')} subtitle={tx('النصوص والأحكام والتسجيلات تُضاف من مصادر موثوقة ويعتمدها مختص باسمه.')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'recitations', label: tx('تلاوات الطلاب') }, { value: 'narrations', label: tx('الروايات') }, { value: 'text', label: tx('نص المصحف') }, { value: 'audio', label: tx('التسجيلات') }, { value: 'rules', label: tx('أحكام التجويد') }]} />
      {tab === 'recitations' && <RecitationQueue />}
      {tab === 'narrations' && <DataState {...q}>{(l) => <Narrations list={l} reload={q.reload} />}</DataState>}
      {tab === 'text' && id && <>{chooser}<TextImport key={id} n={q.data!.find((x) => x.id === id)!} reload={q.reload} /></>}
      {tab === 'audio' && id && <>{chooser}<Audio key={id} narrationId={id} /></>}
      {tab === 'rules' && id && <>{chooser}<RulesAdmin key={id} narrationId={id} /></>}
    </div>
  );
}

function Narrations({ list, reload }: { list: Narration[]; reload: () => void }) {
  const [edit, setEdit] = useState<Narration | 'new' | null>(null);
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('رواية جديدة')}</Button></div>
      {list.map((n) => (
        <Card key={n.id} title={<span className="flex flex-wrap items-center gap-2">{n.name} {n.isDefault && <Badge color="brand">{tx('الافتراضية')}</Badge>} <Badge color={n.isActive ? 'green' : 'gray'}>{n.isActive ? tx('مفعّلة') : tx('غير مفعّلة')}</Badge> <StatusBadge status={n.status} /></span>} actions={<Button size="sm" variant="secondary" onClick={() => setEdit(n)}><Pencil className="h-3.5 w-3.5" /> {tx('تعديل')}</Button>}>
          <p className="text-sm text-slate-700">{tx('القارئ: {0} · الراوي: {1}', n.imam, n.narrator)}{n.path && ` · ${tx('الطريق: {0}', n.path)}`}</p>
          <p className="mt-1 text-sm text-slate-600">{tx('{0} آية مستوردة · {1} حكماً · {2} تسجيلاً · {3} طالباً', n._count.verses, n._count.tajweedRules, n._count.audio, n._count.tracks)}</p>
          <p className="mt-1 text-sm text-slate-600">{tx('مصدر المصحف: {0}', n.mushafSource ?? tx('لم يُحدد'))}{n.reviewerName && ` · ${tx('راجعها {0}', n.reviewerName)}`}</p>
          {n.notes && <p className="mt-2 text-sm text-slate-600">{tr(n.notes)}</p>}
        </Card>
      ))}
      {edit && <NarrationModal n={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={reload} />}
    </div>
  );
}

function NarrationModal({ n, onClose, onSaved }: { n: Narration | null; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ code: n?.code ?? '', name: n?.name ?? '', imam: n?.imam ?? '', narrator: n?.narrator ?? '', path: n?.path ?? '', mushafSource: n?.mushafSource ?? '', scriptType: n?.scriptType ?? '', notes: n?.notes ?? '', reviewerName: n?.reviewerName ?? '', isActive: n?.isActive ?? false, isDefault: n?.isDefault ?? false, status: n?.status ?? 'DRAFT' });
  const t = (k: 'name' | 'imam' | 'narrator' | 'path' | 'mushafSource' | 'scriptType' | 'reviewerName', label: string, required = false) => <Field label={label} required={required}><Input value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  const save = () => {
    const { code, ...body } = f;
    return fb.run(() => (n ? api.patch(`/quran/narrations/${n.id}`, body) : api.post('/quran/narrations', { ...body, code })), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open size="lg" onClose={onClose} title={n ? tx('تعديل الرواية') : tx('رواية جديدة')} footer={<Button disabled={!f.name || !f.imam || !f.narrator || (!n && !f.code)} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        {t('name', tx('اسم الرواية'), true)}
        {!n && <Field label={tx('الرمز')} required hint={tx('أحرف إنجليزية كبيرة، مثل SHUBA')}><Input dir="ltr" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>}
        {t('imam', tx('القارئ (الإمام)'), true)}
        {t('narrator', tx('الراوي'), true)}
        {t('path', tx('الطريق'))}
        {t('scriptType', tx('الرسم والضبط'))}
        {t('mushafSource', tx('مصدر المصحف المعتمد'))}
        {t('reviewerName', tx('المختص المراجع'))}
        <Field label={tx('حالة المراجعة')} hint={tx('الاعتماد يلزمه مصدر المصحف واسم المختص')}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as ContentStatus })} options={Object.entries(CONTENT_STATUS).map(([value, label]) => ({ value, label }))} /></Field>
        <div className="flex flex-col justify-center gap-2"><Checkbox label={tx('متاحة للطلاب')} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} /><Checkbox label={tx('الرواية الافتراضية')} checked={f.isDefault} onChange={(v) => setF({ ...f, isDefault: v })} /></div>
        <Field className="sm:col-span-2" label={tx('ملاحظات')}><Textarea maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

const FileInput = ({ accept, onChange }: { accept: string; onChange: (f: File | null) => void }) => <input type="file" accept={accept} className={cn(inputCls, 'file:me-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-brand-800')} onChange={(e) => onChange(e.target.files?.[0] ?? null)} />;

function TextImport({ n, reload }: { n: Narration; reload: () => void }) {
  const fb = useAction();
  const s = useSurahs(n.id);
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    if (n._count.verses && !(await fb.confirm({ title: tx('استبدال النص'), message: tx('السور الموجودة في الملف تُستبدل كاملة، وتعود الرواية إلى المراجعة.'), confirmText: tx('استبدال') }))) return;
    const fd = new FormData();
    fd.append('source', source);
    fd.append('file', file!);
    setBusy(true);
    await fb.run(() => api.post(`/quran/narrations/${n.id}/import-text`, fd), tx('تم استيراد النص. اطلب من مختص مراجعته قبل اعتماد الرواية'), () => { reload(); s.reload(); });
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Card title={tx('استيراد نص المصحف')}>
        <p className="mb-4 text-sm text-slate-700">{tx('استخدم ملفاً من جهة موثوقة بترخيص يسمح بذلك، وبرواية {0} تحديداً. كل سطر: رقم السورة|رقم الآية|نص الآية. يُرفض الملف إن خالف عدد الآيات عدّ الرواية.', n.name)}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('الملف النصي (UTF-8)')} required><FileInput accept=".txt,.csv,text/plain" onChange={setFile} /></Field>
          <Field label={tx('المصدر والترخيص')} required><Input maxLength={300} value={source} onChange={(e) => setSource(e.target.value)} /></Field>
        </div>
        <Button className="mt-4" loading={busy} disabled={!file || !source.trim()} onClick={send}><Upload className="h-4 w-4" /> {tx('استيراد')}</Button>
      </Card>
      <Card title={tx('السور')}>
        <DataState {...s}>{(l) => <><p className="mb-3 text-sm text-slate-600">{tx('{0} من 114 سورة لها نص', l.filter((x) => x.verses).length)}</p><div className="flex flex-wrap gap-2">{l.map((x) => <Badge key={x.number} color={x.verses ? 'green' : 'gray'}>{x.number}. {x.surah}</Badge>)}</div></>}</DataState>
      </Card>
    </div>
  );
}

function ReviewerModal({ title, onClose, onSave }: { title: string; onClose: () => void; onSave: (name: string) => void }) {
  const [v, setV] = useState('');
  return <Modal open size="sm" onClose={onClose} title={title} footer={<Button variant="success" disabled={!v.trim()} onClick={() => onSave(v.trim())}>{tx('اعتماد')}</Button>}><Field label={tx('اسم المختص الذي راجعه')} required><Input maxLength={150} value={v} onChange={(e) => setV(e.target.value)} /></Field></Modal>;
}

interface AudioRow { id: string; ayah: number | null; reciter: string; license: string; status: ContentStatus; reviewerName: string | null; attachmentId: string }

function Audio({ narrationId }: { narrationId: string }) {
  const fb = useAction();
  const s = useSurahs(narrationId);
  const [n, setN] = useState('1');
  const q = useApi<{ audio: AudioRow[] }>(`/quran/narrations/${narrationId}/surahs/${n}`);
  const [f, setF] = useState({ ayah: '', reciter: '', license: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<AudioRow | null>(null);
  const reload = () => { q.reload(); s.reload(); };
  const send = async () => {
    const fd = new FormData();
    Object.entries({ ...f, narrationId, surahNumber: n }).forEach(([k, v]) => fd.append(k, v));
    fd.append('file', file!);
    setBusy(true);
    await fb.run(() => api.post('/quran/audio', fd), tx('تم رفع التسجيل، وينتظر اعتماد مختص'), reload);
    setBusy(false);
  };
  return (
    <Card>
      <Field label={tx('السورة')} className="mb-4 max-w-sm"><Select value={n} onChange={(e) => setN(e.target.value)} options={surahOptions(s.data)} /></Field>
      <DataState {...q}>
        {(d) => !d.audio.length ? <p className="mb-4 text-sm text-slate-600">{tx('لا تسجيلات لهذه السورة')}</p> : (
          <ul className="mb-5 divide-y divide-slate-100">
            {d.audio.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-medium">{a.reciter}{a.ayah && ` · ${tx('الآية {0}', a.ayah)}`} <StatusBadge status={a.status} /></p><p className="mb-2 text-xs text-slate-600">{a.license}{a.reviewerName && ` · ${tx('راجعه {0}', a.reviewerName)}`}</p><AudioFile id={a.attachmentId} /></div>
                <span>
                  {a.status !== 'APPROVED' ? <Button size="sm" variant="success" onClick={() => setOk(a)}>{tx('اعتماد')}</Button> : <Button size="sm" variant="secondary" onClick={() => fb.run(() => api.post(`/quran/audio/${a.id}/status`, { status: 'REVIEW' }), tx('أُعيد إلى المراجعة'), reload)}>{tx('إلغاء الاعتماد')}</Button>}
                  <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف')} onClick={async () => (await fb.confirm({ title: tx('حذف التسجيل'), message: a.reciter, danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/quran/audio/${a.id}`), tx('تم الحذف'), reload)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </DataState>
      <h3 className="mb-3 font-semibold">{tx('إضافة تسجيل')}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('القارئ')} required><Input maxLength={150} value={f.reciter} onChange={(e) => setF({ ...f, reciter: e.target.value })} /></Field>
        <Field label={tx('رقم الآية')} hint={tx('اتركه فارغاً لتسجيل السورة كاملة')}><Input type="number" min={1} max={286} value={f.ayah} onChange={(e) => setF({ ...f, ayah: e.target.value })} /></Field>
        <Field label={tx('المصدر ورخصة الاستخدام')} required><Input maxLength={500} value={f.license} onChange={(e) => setF({ ...f, license: e.target.value })} /></Field>
        <Field label={tx('الملف الصوتي (حتى 6 ميغابايت)')} required><FileInput accept="audio/*" onChange={setFile} /></Field>
      </div>
      <Button className="mt-4" loading={busy} disabled={!file || !f.reciter.trim() || !f.license.trim()} onClick={send}><Upload className="h-4 w-4" /> {tx('رفع')}</Button>
      {ok && <ReviewerModal title={tx('اعتماد التسجيل')} onClose={() => setOk(null)} onSave={(reviewerName) => fb.run(() => api.post(`/quran/audio/${ok.id}/status`, { status: 'APPROVED', reviewerName }), tx('تم الاعتماد'), () => { setOk(null); reload(); })} />}
    </Card>
  );
}

function RulesAdmin({ narrationId }: { narrationId: string }) {
  const fb = useAction();
  const q = useApi<Rule[]>(`/quran/rules${qs({ narrationId })}`);
  const [edit, setEdit] = useState<Rule | 'new' | null>(null);
  const [ok, setOk] = useState<Rule | null>(null);
  return (
    <DataState {...q}>
      {(all) => (
        <div className="space-y-4">
          <div className="flex justify-end"><Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('حكم جديد')}</Button></div>
          {!all.length && <Empty text={tx('لا أحكام لهذه الرواية بعد')} />}
          {(Object.keys(TIERS) as TajweedTier[]).map((t) => {
            const list = all.filter((r) => r.tier === t);
            return !!list.length && (
              <Card key={t} title={TIERS[t]}>
                <ul className="divide-y divide-slate-100">
                  {list.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span className="flex flex-wrap items-center gap-2 font-medium">{tr(r.title)} <StatusBadge status={r.status} />{r.reviewerName && <span className="text-xs font-normal text-slate-600">{tx('راجعه {0}', r.reviewerName)}</span>}</span>
                      <span>
                        {r.status === 'REVIEW' && <Button size="sm" variant="success" onClick={() => setOk(r)}>{tx('اعتماد')}</Button>}
                        <Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف')} onClick={async () => (await fb.confirm({ title: tx('حذف الحكم'), message: r.title, danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/quran/rules/${r.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
          {edit && <RuleModal r={edit === 'new' ? null : edit} narrationId={narrationId} onClose={() => setEdit(null)} onSaved={q.reload} />}
          {ok && <ReviewerModal title={tx('اعتماد «{0}»', ok.title)} onClose={() => setOk(null)} onSave={(reviewerName) => fb.run(() => api.post(`/quran/rules/${ok.id}/status`, { status: 'APPROVED', reviewerName }), tx('تم الاعتماد'), () => { setOk(null); q.reload(); })} />}
        </div>
      )}
    </DataState>
  );
}

function RuleModal({ r, narrationId, onClose, onSaved }: { r: Rule | null; narrationId: string; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ tier: r?.tier ?? 'FOUNDATION', title: r?.title ?? '', explanation: r?.explanation ?? '', examples: r?.examples ?? '', source: r?.source ?? '' });
  return (
    <Modal open size="lg" onClose={onClose} title={r ? tx('تعديل الحكم') : tx('حكم جديد')} footer={<Button disabled={!f.title} onClick={() => fb.run(() => (r ? api.put(`/quran/rules/${r.id}`, { ...f, narrationId }) : api.post('/quran/rules', { ...f, narrationId })), tx('تم الحفظ، وينتظر الاعتماد'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('الحكم')} required><Input maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={tx('المستوى')} required><Select value={f.tier} onChange={(e) => setF({ ...f, tier: e.target.value as TajweedTier })} options={Object.entries(TIERS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field className="sm:col-span-2" label={tx('الشرح')} hint={tx('يكتبه أو يراجعه مختص، لهذه الرواية وحدها')}><Textarea rows={6} maxLength={5000} value={f.explanation} onChange={(e) => setF({ ...f, explanation: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('أمثلة من الرواية نفسها')}><Textarea maxLength={3000} value={f.examples} onChange={(e) => setF({ ...f, examples: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('المرجع')}><Input maxLength={500} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
