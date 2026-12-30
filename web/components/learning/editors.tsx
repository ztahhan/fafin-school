'use client';
import { tr, tx } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Plus, Trash2, Upload } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fileSize } from '@/lib/format';
import { ACTIVITY_TYPES, ActivityType, ContentStatus, DIFFICULTY, move, QUESTION_TYPES, QuestionType } from '@/lib/learning';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Select, Tabs, Textarea } from '../ui';
import { RemoveButton } from '../feedback';
import { useAction } from './action';
import { AudioFile, StatusBadge } from './content';
import { lines } from './curriculum';
import { LessonView } from './lesson-view';
import { levelOptions, useStages } from './student';

interface Q { id?: string; purpose: 'EXERCISE' | 'ASSESSMENT'; type: QuestionType; prompt: string; options: string[]; answer: string; explanation: string | null; levelId: string | null }
interface A { type: ActivityType; title: string; instructions: string | null; items: string[] }
interface FullLesson {
  id: string; unitId: string; title: string; summary: string | null; objectives: string[]; skills: string[]; prerequisites: string[]; content: string | null; videoUrl: string | null; difficulty: string; durationMinutes: number; masteryCriteria: string | null; masteryPercent: number; source: string | null; isVisible: boolean; status: ContentStatus; reviewerName: string | null;
  approvedBy: { fullName: string } | null; canEdit: boolean; problems: string[]; activities: A[]; questions: Q[]; attachments: { id: string; originalName: string; mimeType: string; size: number }[];
  unit: { title: string; levelId: string; level: { name: string; order: number }; curriculum: { id: string; title: string; narrationId: string | null } };
}

const newQ = (purpose: Q['purpose'] = 'ASSESSMENT', levelId: string | null = null): Q => ({ purpose, type: 'CHOICE', prompt: '', options: ['', '', ''], answer: '', explanation: '', levelId });
const optionLines = (q: Q) => (q.type === 'CHOICE' ? q.options.map((o) => o.trim()).filter(Boolean) : []);
const toApi = (q: Q, placement = false) => ({ purpose: q.purpose, type: q.type, prompt: q.prompt, options: optionLines(q), answer: q.answer.trim(), explanation: q.explanation ?? '', ...(placement && q.levelId ? { levelId: q.levelId } : {}) });

/** يمنع فقدان التعديلات عند إغلاق الصفحة */
function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);
}

function RowTools({ i, n, what, onMove, onDelete }: { i: number; n: number; what: string; onMove: (by: number) => void; onDelete: () => void }) {
  return (
    <span className="flex shrink-0">
      <Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={!i} onClick={() => onMove(-1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
      <Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={i === n - 1} onClick={() => onMove(1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
      <RemoveButton what={what} onRemove={onDelete} />
    </span>
  );
}

function QuestionsEditor({ list, onChange, mode, disabled }: { list: Q[]; onChange: (l: Q[]) => void; mode: 'lesson' | 'unit' | 'placement'; disabled: boolean }) {
  const stages = useStages();
  const set = (i: number, p: Partial<Q>) => onChange(list.map((q, j) => (j === i ? { ...q, ...p } : q)));
  return (
    <fieldset disabled={disabled} className="space-y-4">
      {list.map((q, i) => (
        <div key={i} className="rounded-xl border border-slate-200 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold">{tx('السؤال {0}', i + 1)}</span>
            {!disabled && <RowTools i={i} n={list.length} what={tx('السؤال {0}', i + 1)} onMove={(by) => onChange(move(list, i, by))} onDelete={() => onChange(list.filter((_, j) => j !== i))} />}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field className="sm:col-span-2" label={tx('نص السؤال')} required><Textarea dir="auto" rows={2} maxLength={1000} value={q.prompt} onChange={(e) => set(i, { prompt: e.target.value })} /></Field>
            <Field label={tx('نوع السؤال')}><Select value={q.type} onChange={(e) => set(i, { type: e.target.value as QuestionType, answer: '' })} options={Object.entries(QUESTION_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
            {mode === 'lesson' && <Field label={tx('الاستخدام')}><Select value={q.purpose} onChange={(e) => set(i, { purpose: e.target.value as Q['purpose'] })} options={[{ value: 'EXERCISE', label: tx('تمرين (لا يُحتسب)') }, { value: 'ASSESSMENT', label: tx('تقييم الدرس') }]} /></Field>}
            {mode === 'placement' && <Field label={tx('مستوى السؤال')} required><Select value={q.levelId ?? ''} placeholder={tx('اختر الصف')} onChange={(e) => set(i, { levelId: e.target.value })} options={levelOptions(stages.data)} /></Field>}
            {q.type === 'CHOICE' && <Field className="sm:col-span-2" label={tx('الخيارات')} hint={tx('خيار في كل سطر، من 2 إلى 6')}><Textarea dir="auto" rows={3} value={q.options.join('\n')} onChange={(e) => set(i, { options: lines(e.target.value) })} /></Field>}
            <Field label={tx('الإجابة الصحيحة')} required>
              {q.type === 'INPUT' ? <Input dir="auto" maxLength={300} value={q.answer} onChange={(e) => set(i, { answer: e.target.value })} /> : <Select value={q.answer} placeholder={tx('اختر الإجابة')} onChange={(e) => set(i, { answer: e.target.value })} options={(q.type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : [...new Set(optionLines(q))]).map((o) => ({ value: o, label: q.type === 'TRUE_FALSE' ? tr(o) : o }))} />}
            </Field>
            <Field label={tx('شرح الإجابة')}><Input dir="auto" maxLength={1000} value={q.explanation ?? ''} onChange={(e) => set(i, { explanation: e.target.value })} /></Field>
          </div>
        </div>
      ))}
      {!disabled && <Button variant="secondary" onClick={() => onChange([...list, newQ('ASSESSMENT', list[list.length - 1]?.levelId ?? null)])}><Plus className="h-4 w-4" /> {tx('سؤال')}</Button>}
    </fieldset>
  );
}

const ITEM_HINT: Record<ActivityType, string> = { HANDS_ON: '', MATCH: tx('زوج في كل سطر، بينهما ::  مثل: قطة::مواء'), ORDER: tx('عنصر في كل سطر بالترتيب الصحيح. يراها الطفل مخلوطة') };

/** أزرار الحالة: مسودة، مراجعة، اعتماد */
function StatusActions({ status, canEdit, narration, dirty, url, onDone }: { status: ContentStatus; canEdit: boolean; narration: boolean; dirty: boolean; url: string; onDone: () => void }) {
  const { can } = useSession();
  const manage = can('curriculum.manage');
  const fb = useAction();
  const [ask, setAsk] = useState(false);
  const [name, setName] = useState('');
  if (!canEdit) return null;
  const set = (s: ContentStatus, reviewerName?: string) => fb.run(() => api.post(url, { status: s, reviewerName }), s === 'APPROVED' ? tx('تم الاعتماد، ويراه الأهل الآن') : s === 'REVIEW' ? tx('أُرسل للمراجعة') : tx('أُعيد إلى المسودات'), () => { setAsk(false); onDone(); });
  return (
    <>
      {status === 'DRAFT' && <Button variant="secondary" disabled={dirty} title={dirty ? tx('احفظ التعديلات أولاً') : undefined} onClick={() => set('REVIEW')}>{tx('إرسال للمراجعة')}</Button>}
      {status !== 'DRAFT' && <Button variant="secondary" disabled={dirty} onClick={() => set('DRAFT')}>{tx('إعادة إلى المسودات')}</Button>}
      {manage && status !== 'APPROVED' && <Button variant="success" disabled={dirty} title={dirty ? tx('احفظ التعديلات أولاً') : undefined} onClick={() => setAsk(true)}>{tx('اعتماد')}</Button>}
      <Modal open={ask} size="sm" onClose={() => setAsk(false)} title={tx('اعتماد المحتوى')} footer={<Button variant="success" disabled={narration && !name.trim()} onClick={() => set('APPROVED', name.trim() || undefined)}>{tx('راجعته، اعتمد')}</Button>}>
        <p className="mb-4 text-sm text-slate-600">{narration ? tx('محتوى قرآني: لا يُعتمد إلا بعد مراجعة مختص في القراءات والتجويد.') : tx('سيراه الأهل والأطفال فور اعتماده.')}</p>
        <Field label={tx('اسم المراجع')} required={narration}><Input maxLength={150} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      </Modal>
    </>
  );
}

export function LessonEditor({ id }: { id: string }) {
  const q = useApi<FullLesson>(`/curriculum/lessons/${id}`);
  return <DataState {...q}>{(l) => <LessonForm key={l.id} l={l} reload={q.reload} />}</DataState>;
}

function LessonForm({ l, reload }: { l: FullLesson; reload: () => void }) {
  const { can, base } = useSession();
  const manage = can('curriculum.manage');
  const fb = useAction();
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState('info');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ ...l, objectives: l.objectives.join('\n'), skills: l.skills.join('\n'), prerequisites: l.prerequisites.join('\n'), durationMinutes: String(l.durationMinutes), masteryPercent: String(l.masteryPercent) });
  useUnsaved(dirty);
  const upd = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setDirty(true); };
  const back = `${base}/curriculum/${l.unit.curriculum.id}`;
  const save = async () => {
    if (l.status === 'APPROVED' && !(await fb.confirm({ title: tx('تعديل درس معتمد'), message: tx('يعود الدرس إلى المراجعة ويختفي عن الأهل حتى تعتمده من جديد.'), confirmText: tx('حفظ التعديل') }))) return;
    setBusy(true);
    await fb.run(
      () => api.put(`/curriculum/lessons/${l.id}`, {
        unitId: l.unitId, title: f.title, summary: f.summary ?? '', objectives: lines(f.objectives), skills: lines(f.skills), prerequisites: lines(f.prerequisites), content: f.content ?? '', videoUrl: f.videoUrl ?? '', difficulty: f.difficulty,
        durationMinutes: Number(f.durationMinutes), masteryCriteria: f.masteryCriteria ?? '', masteryPercent: Number(f.masteryPercent), source: f.source ?? '', isVisible: f.isVisible,
        activities: f.activities.map((a) => ({ type: a.type, title: a.title, instructions: a.instructions ?? '', items: a.type === 'HANDS_ON' ? [] : a.items })), questions: f.questions.map((x) => toApi(x)),
      }),
      tx('تم حفظ الدرس'),
      () => { setDirty(false); reload(); },
    );
    setBusy(false);
  };
  const upload = async (x?: File) => {
    if (!x) return;
    const fd = new FormData();
    fd.append('file', x);
    setBusy(true);
    await fb.run(() => api.post(`/curriculum/lessons/${l.id}/media`, fd), tx('تم رفع الملف'), reload);
    setBusy(false);
  };
  const text = (k: 'title' | 'summary' | 'masteryCriteria' | 'source' | 'videoUrl', label: string, max: number, extra?: { required?: boolean; hint?: string }) => <Field label={label} {...extra}><Input dir={k === 'videoUrl' ? 'ltr' : 'auto'} maxLength={max} value={f[k] ?? ''} onChange={(e) => upd({ [k]: e.target.value })} /></Field>;
  const area = (k: 'objectives' | 'skills' | 'prerequisites', label: string) => <Field label={label} hint={tx('عنصر في كل سطر')}><Textarea dir="auto" rows={4} value={f[k]} onChange={(e) => upd({ [k]: e.target.value })} /></Field>;
  const setA = (i: number, p: Partial<A>) => upd({ activities: f.activities.map((a, j) => (j === i ? { ...a, ...p } : a)) });
  return (
    <div>
      <PageHeader
        back={back}
        title={f.title || tx('درس')}
        subtitle={<span className="flex flex-wrap items-center gap-2">{l.unit.level.name} · {l.unit.title} <StatusBadge status={l.status} />{l.approvedBy && tx('اعتمده {0}', l.approvedBy.fullName)}</span>}
        actions={
          <>
            <StatusActions status={l.status} canEdit={l.canEdit} narration={!!l.unit.curriculum.narrationId} dirty={dirty} url={`/curriculum/lessons/${l.id}/status`} onDone={reload} />
            {l.canEdit && <Button loading={busy} disabled={!dirty} onClick={save}>{tx('حفظ')}</Button>}
            {manage && <Button variant="ghost" className="text-red-700" aria-label={tx('حذف الدرس')} onClick={async () => (await fb.confirm({ title: tx('حذف الدرس'), message: tx('يُحذف «{0}» نهائياً.', l.title), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/lessons/${l.id}`), tx('تم الحذف'), () => router.push(back))}><Trash2 className="h-4 w-4" /></Button>}
          </>
        }
      />
      {!!l.problems.length && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('ينقص الدرس قبل المراجعة:')} {l.problems.map((p) => tr(p)).join('، ')}</p>}
      {!l.canEdit && <p className="mb-4 rounded-lg bg-slate-100 p-3 text-sm text-slate-700">{l.status === 'APPROVED' ? tx('الدرس معتمد، ولا يعدّله إلا من يدير المناهج.') : tx('للاطلاع فقط: ليست من موادك.')}</p>}
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'info', label: tx('الدرس') }, { value: 'media', label: tx('الصور والصوت ({0})', l.attachments.length) }, { value: 'activities', label: tx('الأنشطة ({0})', f.activities.length) }, { value: 'questions', label: tx('الأسئلة ({0})', f.questions.length) }, { value: 'preview', label: tx('معاينة') }]} />
      {tab === 'info' && (
        <Card>
          <fieldset disabled={!l.canEdit} className="grid gap-4 lg:grid-cols-2">
            {text('title', tx('اسم الدرس'), 150, { required: true })}
            {text('summary', tx('وصف مختصر'), 500)}
            {area('objectives', tx('الأهداف التعليمية'))}
            {area('skills', tx('المهارات المطلوبة'))}
            {area('prerequisites', tx('المتطلبات السابقة'))}
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <Field label={tx('الصعوبة')}><Select value={f.difficulty} onChange={(e) => upd({ difficulty: e.target.value })} options={Object.entries(DIFFICULTY).map(([value, label]) => ({ value, label }))} /></Field>
              <Field label={tx('المدة بالدقائق')}><Input type="number" min={5} max={180} value={f.durationMinutes} onChange={(e) => upd({ durationMinutes: e.target.value })} /></Field>
              <Field label={tx('نسبة الإتقان %')}><Input type="number" min={50} max={100} value={f.masteryPercent} onChange={(e) => upd({ masteryPercent: e.target.value })} /></Field>
            </div>
            <Field className="lg:col-span-2" label={tx('المحتوى التعليمي')} hint={tx('سطر فارغ بين الفقرات. ابدأ السطر بـ - للقائمة، وضع **الكلمة** بين نجمتين للتغميق.')}><Textarea dir="auto" rows={14} maxLength={30000} value={f.content ?? ''} onChange={(e) => upd({ content: e.target.value })} /></Field>
            {text('masteryCriteria', tx('معايير الإتقان'), 500)}
            {text('videoUrl', tx('رابط فيديو'), 500, { hint: tx('يبدأ بـ https') })}
            {text('source', tx('المصدر'), 1000)}
            {manage && <div className="self-end pb-2"><Checkbox label={tx('الدرس ظاهر عند اعتماده')} checked={f.isVisible} onChange={(v) => upd({ isVisible: v })} /></div>}
          </fieldset>
        </Card>
      )}
      {tab === 'media' && (
        <Card title={tx('صور وتسجيلات صوتية')} actions={l.canEdit ? <><input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp,audio/*" onChange={(e) => upload(e.target.files?.[0])} /><Button size="sm" loading={busy} disabled={dirty} title={dirty ? tx('احفظ التعديلات أولاً') : undefined} onClick={() => file.current?.click()}><Upload className="h-3.5 w-3.5" /> {tx('رفع ملف')}</Button></> : undefined}>
          <p className="mb-3 text-sm text-slate-600">{tx('حتى 6 ميغابايت للملف. ارفع ما تملك حق استخدامه فقط.')}</p>
          <ul className="divide-y divide-slate-100">
            {l.attachments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">{a.mimeType.startsWith('image/') ? <img src={`/api/files/${a.id}`} alt="" className="h-16 w-16 rounded-lg object-cover" /> : <AudioFile id={a.id} />}<span className="truncate text-sm">{a.originalName} <span className="text-slate-500">{fileSize(a.size)}</span></span></div>
                {l.canEdit && <Button size="sm" variant="ghost" className="text-red-700" disabled={dirty} aria-label={tx('حذف الملف')} onClick={async () => (await fb.confirm({ title: tx('حذف الملف'), message: a.originalName, danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/lessons/${l.id}/media/${a.id}`), tx('تم الحذف'), reload)}><Trash2 className="h-4 w-4" /></Button>}
              </li>
            ))}
            {!l.attachments.length && <li className="py-3 text-sm text-slate-500">{tx('لا ملفات بعد')}</li>}
          </ul>
        </Card>
      )}
      {tab === 'activities' && (
        <fieldset disabled={!l.canEdit} className="space-y-4">
          {f.activities.map((a, i) => (
            <Card key={i} title={tx('النشاط {0}', i + 1)} actions={l.canEdit ? <RowTools i={i} n={f.activities.length} what={tx('النشاط {0}', i + 1)} onMove={(by) => upd({ activities: move(f.activities, i, by) })} onDelete={() => upd({ activities: f.activities.filter((_, j) => j !== i) })} /> : undefined}>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={tx('النوع')}><Select value={a.type} onChange={(e) => setA(i, { type: e.target.value as ActivityType })} options={Object.entries(ACTIVITY_TYPES).map(([value, label]) => ({ value, label }))} /></Field>
                <Field label={tx('العنوان')} required><Input dir="auto" maxLength={150} value={a.title} onChange={(e) => setA(i, { title: e.target.value })} /></Field>
                <Field className="sm:col-span-2" label={tx('التعليمات')}><Textarea dir="auto" maxLength={2000} value={a.instructions ?? ''} onChange={(e) => setA(i, { instructions: e.target.value })} /></Field>
                {a.type !== 'HANDS_ON' && <Field className="sm:col-span-2" label={tx('العناصر')} hint={ITEM_HINT[a.type]}><Textarea dir="auto" rows={5} value={a.items.join('\n')} onChange={(e) => setA(i, { items: lines(e.target.value) })} /></Field>}
              </div>
            </Card>
          ))}
          {l.canEdit && <Button variant="secondary" onClick={() => upd({ activities: [...f.activities, { type: 'HANDS_ON', title: '', instructions: '', items: [] }] })}><Plus className="h-4 w-4" /> {tx('نشاط')}</Button>}
        </fieldset>
      )}
      {tab === 'questions' && <Card><QuestionsEditor mode="lesson" disabled={!l.canEdit} list={f.questions} onChange={(questions) => upd({ questions })} /></Card>}
      {tab === 'preview' && (
        <LessonView
          quran={!!l.unit.curriculum.narrationId}
          age={l.unit.level.order + 3}
          l={{
            ...l, title: f.title, summary: f.summary, content: f.content, videoUrl: f.videoUrl, difficulty: f.difficulty, durationMinutes: Number(f.durationMinutes), masteryCriteria: f.masteryCriteria, masteryPercent: Number(f.masteryPercent),
            objectives: lines(f.objectives).filter(Boolean), skills: lines(f.skills).filter(Boolean), prerequisites: lines(f.prerequisites).filter(Boolean),
            activities: f.activities.map((a) => ({ ...a, items: a.items.filter((x) => x.trim()) })).filter((a) => a.type === 'HANDS_ON' || a.items.length > 1),
            exercises: f.questions.filter((x) => x.purpose === 'EXERCISE').map((x, i) => ({ ...x, id: `e${i}`, options: x.type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : optionLines(x) })),
            questions: f.questions.filter((x) => x.purpose === 'ASSESSMENT').map((x, i) => ({ ...x, id: `a${i}`, options: x.type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : optionLines(x) })),
          }}
        />
      )}
    </div>
  );
}

interface FullQuiz { id: string; title: string; kind: 'UNIT' | 'PLACEMENT'; status: ContentStatus; passPercent: number; questions: Q[]; canEdit: boolean; unit: { id: string; title: string } | null; curriculum: { id: string; title: string; narrationId: string | null } }

export function QuizEditor({ id }: { id: string }) {
  const q = useApi<FullQuiz>(`/curriculum/quizzes/${id}`);
  return <DataState {...q}>{(z) => <QuizForm key={z.id} z={z} reload={q.reload} />}</DataState>;
}

function QuizForm({ z, reload }: { z: FullQuiz; reload: () => void }) {
  const { can, base } = useSession();
  const fb = useAction();
  const router = useRouter();
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ title: z.title, passPercent: String(z.passPercent), questions: z.questions });
  useUnsaved(dirty);
  const upd = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setDirty(true); };
  const back = `${base}/curriculum/${z.curriculum.id}`;
  const save = async () => {
    if (z.status === 'APPROVED' && !(await fb.confirm({ title: tx('تعديل اختبار معتمد'), message: tx('يعود الاختبار إلى المراجعة ويختفي عن الأهل حتى تعتمده من جديد.'), confirmText: tx('حفظ التعديل') }))) return;
    setBusy(true);
    await fb.run(() => api.put(`/curriculum/quizzes/${z.id}`, { curriculumId: z.curriculum.id, unitId: z.unit?.id, kind: z.kind, title: f.title, passPercent: Number(f.passPercent), questions: f.questions.map((x) => toApi(x, z.kind === 'PLACEMENT')) }), tx('تم حفظ الاختبار'), () => { setDirty(false); reload(); });
    setBusy(false);
  };
  return (
    <div>
      <PageHeader
        back={back}
        title={f.title}
        subtitle={<span className="flex flex-wrap items-center gap-2">{tr(z.curriculum.title)}{z.unit && ` · ${z.unit.title}`} <Badge>{z.kind === 'UNIT' ? tx('اختبار وحدة') : tx('تحديد المستوى')}</Badge> <StatusBadge status={z.status} /></span>}
        actions={
          <>
            <StatusActions status={z.status} canEdit={z.canEdit} narration={!!z.curriculum.narrationId} dirty={dirty} url={`/curriculum/quizzes/${z.id}/status`} onDone={reload} />
            {z.canEdit && <Button loading={busy} disabled={!dirty} onClick={save}>{tx('حفظ')}</Button>}
            {can('curriculum.manage') && <Button variant="ghost" className="text-red-700" aria-label={tx('حذف الاختبار')} onClick={async () => (await fb.confirm({ title: tx('حذف الاختبار'), message: tx('يُحذف «{0}»، وتبقى نتائج الطلاب السابقة في سجلهم.', z.title), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/quizzes/${z.id}`), tx('تم الحذف'), () => router.push(back))}><Trash2 className="h-4 w-4" /></Button>}
          </>
        }
      />
      <Card>
        <fieldset disabled={!z.canEdit} className="mb-5 grid gap-4 sm:grid-cols-2">
          <Field label={tx('عنوان الاختبار')} required><Input maxLength={150} value={f.title} onChange={(e) => upd({ title: e.target.value })} /></Field>
          {z.kind === 'UNIT' && <Field label={tx('نسبة النجاح %')}><Input type="number" min={30} max={100} value={f.passPercent} onChange={(e) => upd({ passPercent: e.target.value })} /></Field>}
        </fieldset>
        <QuestionsEditor mode={z.kind === 'UNIT' ? 'unit' : 'placement'} disabled={!z.canEdit} list={f.questions} onChange={(questions) => upd({ questions })} />
      </Card>
    </div>
  );
}
