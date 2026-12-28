'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, ImagePlus, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDateTime, fmtNum } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { DIFFICULTY } from '@/lib/learning';
import { useSession } from '@/lib/session';
import { useFeedback } from './feedback';
import { useAction } from './learning/action';
import { sectionLabel, TermSelect } from './pickers';
import { PrintSheets } from './print';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, LinkButton, Modal, PageHeader, Pagination, SearchInput, Select, Table, Tabs, Td, Textarea, Th } from './ui';

/** ترتيب المقابلات على الورقة: لا يطابق ترتيب العناصر أبداً حتى لا يكشف الحل */
const paperOrder = (a: string[]) => { const s = [...a].sort(); return s.some((x, i) => x !== a[i]) ? s : [...s.slice(1), s[0]]; };
export type QType = 'CHOICE' | 'TRUE_FALSE' | 'SHORT' | 'WRITTEN' | 'MATCH';
export const QTYPES: Record<QType, string> = { CHOICE: tx('اختيار من متعدد'), TRUE_FALSE: tx('صح أو خطأ'), SHORT: tx('إجابة قصيرة'), WRITTEN: tx('إجابة كتابية'), MATCH: tx('مطابقة') };
const STATUS: Record<string, [string, 'gray' | 'green' | 'blue']> = { DRAFT: [tx('مسودة'), 'gray'], PUBLISHED: [tx('منشور'), 'green'], CLOSED: [tx('مغلق'), 'blue'] };
const ATTEMPT: Record<string, [string, 'gray' | 'amber' | 'green']> = { IN_PROGRESS: [tx('جارية'), 'gray'], SUBMITTED: [tx('بانتظار التصحيح'), 'amber'], GRADED: [tx('مصححة'), 'green'] };
interface Options { subjects: { id: string; name: string }[]; levels: { id: string; label: string }[]; targets: { id: string; subjectId: string; label: string }[] }
interface BankQ { id: string; subjectId: string; levelId: string | null; type: QType; prompt: string; options: string[]; answers: string[]; explanation: string | null; difficulty: string; objective: string | null; tags: string[]; imageId: string | null; createdById: string | null; subject: { name: string }; level: { name: string } | null; _count: { examQuestions: number } }
export interface ExamRow {
  id: string; sectionSubjectId: string; title: string; instructions: string | null; durationMinutes: number; passPercent: number; opensAt: string | null; closesAt: string | null; maxAttempts: number; shuffle: boolean; showAnswers: boolean; status: string; assessmentId: string | null;
  sectionSubject: { subject: { id: string; name: string }; section: { name: string; gradeLevel: { name: string } } }; _count: { questions: number; attempts: number }; waiting?: number;
}
interface EQ { id: string; bankId: string | null; part: string | null; points: number; type: QType; prompt: string; options: string[]; answers: string[]; imageId: string | null }
export const QImage = ({ id }: { id: string | null }) => (id ? <img src={`/api/files/${id}`} alt={tx('صورة السؤال')} className="mt-2 max-h-72 rounded-lg object-contain" /> : null); // eslint-disable-line @next/next/no-img-element
/** حقل datetime-local بتوقيت الجهاز، والخادم يحفظ التوقيت العالمي */
const toLocal = (v: string | null) => { if (!v) return ''; const d = new Date(v); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };

export function ExamsHome() {
  const [tab, setTab] = useState('exams');
  return (
    <div>
      <PageHeader title={tx('الاختبارات')} subtitle={tx('اختبارات يؤديها الطفل بجانب ولي أمره، أو ورقية يدخل المعلم إجاباتها')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'exams', label: tx('الاختبارات') }, { value: 'bank', label: tx('بنك الأسئلة') }]} />
      {tab === 'exams' ? <ExamList /> : <Bank />}
    </div>
  );
}

function ExamList() {
  const { base } = useSession();
  const router = useRouter();
  const q = useApi<ExamRow[]>('/exams');
  const [add, setAdd] = useState(false);
  return (
    <Card padded={false} title={tx('الاختبارات')} actions={<Button size="sm" onClick={() => setAdd(true)}><Plus className="h-4 w-4" /> {tx('اختبار جديد')}</Button>}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table>
            <thead><tr><Th>{tx('الاختبار')}</Th><Th>{tx('المدة')}</Th><Th>{tx('الأسئلة')}</Th><Th>{tx('المحاولات')}</Th><Th>{tx('الحالة')}</Th></tr></thead>
            <tbody>{d.map((e) => <tr key={e.id}><Td><Link href={`${base}/exams/${e.id}`} className="font-medium text-brand-700 hover:underline">{e.title}</Link><div className="text-xs text-slate-500">{e.sectionSubject.subject.name} · {sectionLabel(e.sectionSubject.section)}</div></Td><Td>{tx('{0} دقيقة', e.durationMinutes)}</Td><Td>{e._count.questions}</Td><Td>{e._count.attempts}{!!e.waiting && <span className="ms-2"><Badge color="amber">{tx('للتصحيح: {0}', e.waiting)}</Badge></span>}</Td><Td><Badge color={STATUS[e.status][1]}>{STATUS[e.status][0]}</Badge></Td></tr>)}</tbody>
          </Table>
        )}
      </DataState>
      {add && <ExamForm onClose={() => setAdd(false)} onSaved={(e) => router.push(`${base}/exams/${e.id}`)} />}
    </Card>
  );
}

function ExamForm({ e, onClose, onSaved }: { e?: ExamRow; onClose: () => void; onSaved: (e: ExamRow) => void }) {
  const fb = useFeedback();
  const o = useApi<Options>('/exams/options');
  const [f, setF] = useState({ sectionSubjectId: e?.sectionSubjectId ?? '', title: e?.title ?? '', instructions: e?.instructions ?? '', durationMinutes: e?.durationMinutes ?? 30, passPercent: e?.passPercent ?? 60, opensAt: toLocal(e?.opensAt ?? null), closesAt: toLocal(e?.closesAt ?? null), maxAttempts: e?.maxAttempts ?? 1, shuffle: e?.shuffle ?? false, showAnswers: e?.showAnswers ?? false });
  const [busy, setBusy] = useState(false);
  const locked = !!e && e.status !== 'DRAFT';
  const num = (k: 'durationMinutes' | 'passPercent' | 'maxAttempts') => ({ type: 'number', value: f[k], onChange: (x: { target: { value: string } }) => setF({ ...f, [k]: Number(x.target.value) }) });
  const save = async () => {
    setBusy(true);
    try { const at = (v: string) => (v ? new Date(v).toISOString() : null); const body = { ...f, opensAt: at(f.opensAt), closesAt: at(f.closesAt) }; onSaved(await (e ? api.put<ExamRow>(`/exams/${e.id}`, body) : api.post<ExamRow>('/exams', body))); fb.success(tx('تم الحفظ')); } catch (x) { fb.error(x); } finally { setBusy(false); }
  };
  return (
    <Modal open size="lg" onClose={onClose} title={e ? tx('إعدادات الاختبار') : tx('اختبار جديد')} footer={<><Button loading={busy} disabled={!f.title.trim() || !f.sectionSubjectId} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('العنوان')} required><Input value={f.title} onChange={(x) => setF({ ...f, title: x.target.value })} /></Field>
        <Field label={tx('المادة والمستوى')} required><Select disabled={!!e} value={f.sectionSubjectId} onChange={(x) => setF({ ...f, sectionSubjectId: x.target.value })} placeholder={tx('اختر')} options={(o.data?.targets ?? []).map((t) => ({ value: t.id, label: t.label }))} /></Field>
        <Field label={tx('المدة بالدقائق')}><Input min={1} max={300} disabled={locked} {...num('durationMinutes')} /></Field>
        <Field label={tx('نسبة النجاح (٪)')}><Input min={1} max={100} disabled={locked} {...num('passPercent')} /></Field>
        <Field label={tx('يُفتح في')} hint={tx('فارغ يعني من لحظة النشر')}><Input type="datetime-local" value={f.opensAt} onChange={(x) => setF({ ...f, opensAt: x.target.value })} /></Field>
        <Field label={tx('يُغلق في')} hint={tx('فارغ يعني حتى تغلقه بنفسك')}><Input type="datetime-local" value={f.closesAt} onChange={(x) => setF({ ...f, closesAt: x.target.value })} /></Field>
        <Field label={tx('عدد المحاولات')}><Input min={1} max={10} {...num('maxAttempts')} /></Field>
        <div className="space-y-2 self-end pb-2"><Checkbox label={tx('خلط ترتيب الأسئلة والخيارات')} checked={f.shuffle} onChange={(shuffle) => setF({ ...f, shuffle })} /><br /><Checkbox label={tx('عرض الإجابات الصحيحة بعد آخر محاولة')} checked={f.showAnswers} onChange={(showAnswers) => setF({ ...f, showAnswers })} /></div>
        <Field className="sm:col-span-2" label={tx('تعليمات للطفل وولي أمره')}><Textarea value={f.instructions} onChange={(x) => setF({ ...f, instructions: x.target.value })} /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ بنك الأسئلة
function Bank({ pick }: { pick?: { subjectId: string; chosen: Set<string>; onPick: (q: BankQ) => void } }) {
  const { me } = useSession();
  const a = useAction();
  const o = useApi<Options>('/exams/options');
  const [f, setF] = useState({ subjectId: pick?.subjectId ?? '', levelId: '', type: '', difficulty: '', search: '' });
  const [page, setPage] = useState(1);
  const q = useApi<{ items: BankQ[]; total: number; page: number; pageSize: number }>(`/exams/bank${qs({ ...f, search: useDebounced(f.search), page, pageSize: pick ? 10 : 25 })}`);
  const [edit, setEdit] = useState<{ q?: BankQ; copy?: boolean } | null>(null);
  const set = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setPage(1); };
  const body = (
    <>
      <div className="flex flex-wrap gap-2 p-4">
        <SearchInput className="w-56" value={f.search} onChange={(search) => set({ search })} placeholder={tx('ابحث في الأسئلة')} />
        {!pick && <Select className="w-44" value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value })} placeholder={tx('كل المواد')} options={(o.data?.subjects ?? []).map((s) => ({ value: s.id, label: s.name }))} />}
        <Select className="w-52" value={f.levelId} onChange={(e) => set({ levelId: e.target.value })} placeholder={tx('كل المستويات')} options={(o.data?.levels ?? []).map((s) => ({ value: s.id, label: s.label }))} />
        <Select className="w-44" value={f.type} onChange={(e) => set({ type: e.target.value })} placeholder={tx('كل الأنواع')} options={Object.entries(QTYPES).map(([value, label]) => ({ value, label }))} />
        <Select className="w-36" value={f.difficulty} onChange={(e) => set({ difficulty: e.target.value })} placeholder={tx('كل الصعوبات')} options={Object.entries(DIFFICULTY).map(([value, label]) => ({ value, label }))} />
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <ul className="divide-y divide-slate-100 border-t border-slate-100">
              {d.items.map((x) => {
                const mine = me.role === 'ADMIN' || x.createdById === me.id;
                return (
                  <li key={x.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                    <div className="min-w-56 flex-1">
                      <p className="whitespace-pre-line text-slate-800">{x.prompt}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"><Badge color="brand">{QTYPES[x.type]}</Badge><Badge>{DIFFICULTY[x.difficulty]}</Badge><span>{[x.subject.name, x.level?.name, x.objective, ...x.tags.map((t) => `#${t}`)].filter(Boolean).join(' · ')}</span></div>
                    </div>
                    {pick ? <Button size="sm" variant="secondary" disabled={pick.chosen.has(x.id)} onClick={() => pick.onPick(x)}>{pick.chosen.has(x.id) ? tx('أُضيف') : tx('إضافة')}</Button> : (
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEdit({ q: x, copy: true })}>{tx('نسخ')}</Button>
                        {mine && <Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit({ q: x })}><Pencil className="h-4 w-4" /></Button>}
                        {mine && <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={async () => (await a.confirm({ title: tx('حذف السؤال'), message: tx('يُحذف من البنك فقط. الاختبارات التي استعملته لا تتغير.'), danger: true, confirmText: tx('حذف') })) && a.run(() => api.del(`/exams/bank/${x.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-4 w-4" /></Button>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            <Pagination {...d} onChange={setPage} />
          </>
        )}
      </DataState>
      {edit && o.data && <QuestionForm q={edit.q} copy={edit.copy} o={o.data} subjectId={f.subjectId} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </>
  );
  const add = <Button size="sm" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> {tx('سؤال جديد')}</Button>;
  return pick ? <div><div className="flex justify-end">{add}</div>{body}</div> : <Card padded={false} title={tx('بنك الأسئلة')} actions={add}>{body}</Card>;
}

function QuestionForm({ q, copy, o, subjectId, onClose, onSaved }: { q?: BankQ; copy?: boolean; o: Options; subjectId?: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const file = useRef<HTMLInputElement>(null);
  const [f, setF] = useState({ subjectId: q?.subjectId ?? (subjectId || (o.subjects.length === 1 ? o.subjects[0].id : '')), levelId: q?.levelId ?? '', type: q?.type ?? ('CHOICE' as QType), prompt: q?.prompt ?? '', options: q?.options.length ? q.options : ['', '', ''], answers: q?.answers.length ? q.answers : [''], explanation: q?.explanation ?? '', difficulty: q?.difficulty ?? 'EASY', objective: q?.objective ?? '', tags: q?.tags.join('، ') ?? '', imageId: copy ? null : (q?.imageId ?? null) });
  const [busy, setBusy] = useState(false);
  const at = (k: 'options' | 'answers', i: number, v: string) => f[k].map((x, n) => (n === i ? v : x));
  const upload = async (x?: File) => { if (!x) return; setBusy(true); try { setF({ ...f, imageId: (await api.upload<{ id: string }>(x)).id }); } catch (e) { fb.error(e); } finally { setBusy(false); } };
  const save = async () => {
    setBusy(true);
    try { const body = { ...f, levelId: f.levelId || null, tags: f.tags.split(/[،,]/).map((x) => x.trim()).filter(Boolean) }; await (q && !copy ? api.put(`/exams/bank/${q.id}`, body) : api.post('/exams/bank', body)); fb.success(tx('تم الحفظ')); onSaved(); } catch (e) { fb.error(e); } finally { setBusy(false); }
  };
  const setType = (type: QType) => setF({ ...f, type, options: type === 'MATCH' ? ['', ''] : ['', '', ''], answers: type === 'MATCH' ? ['', ''] : type === 'TRUE_FALSE' ? ['صح'] : [''] });
  return (
    <Modal open size="lg" onClose={onClose} title={q && !copy ? tx('تعديل السؤال') : tx('سؤال جديد')} footer={<><Button loading={busy} disabled={!f.prompt.trim() || !f.subjectId} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('المادة')} required><Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} placeholder={tx('اختر')} options={o.subjects.map((s) => ({ value: s.id, label: s.name }))} /></Field>
          <Field label={tx('المستوى')}><Select value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })} placeholder={tx('بلا تحديد')} options={o.levels.map((s) => ({ value: s.id, label: s.label }))} /></Field>
          <Field label={tx('نوع السؤال')}><Select value={f.type} onChange={(e) => setType(e.target.value as QType)} options={Object.entries(QTYPES).map(([value, label]) => ({ value, label }))} /></Field>
          <Field label={tx('الصعوبة')}><Select value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: e.target.value })} options={Object.entries(DIFFICULTY).map(([value, label]) => ({ value, label }))} /></Field>
        </div>
        <Field label={tx('نص السؤال')} required><Textarea dir="auto" value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} /></Field>
        <div>
          <input ref={file} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => upload(e.target.files?.[0])} />
          {f.imageId ? <div className="flex items-end gap-3"><QImage id={f.imageId} /><Button size="sm" variant="ghost" className="text-red-600" onClick={() => setF({ ...f, imageId: null })}>{tx('إزالة الصورة')}</Button></div> : <Button size="sm" variant="secondary" loading={busy} onClick={() => file.current?.click()}><ImagePlus className="h-4 w-4" /> {tx('إضافة صورة')}</Button>}
        </div>
        {f.type === 'CHOICE' && (
          <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium text-slate-700">{tx('الخيارات (حدد الصحيح)')}</legend>
            {f.options.map((x, i) => <div key={i} className="flex items-center gap-2"><input type="radio" name="right" aria-label={tx('الصحيح')} className="h-4 w-4 accent-brand-700" checked={!!x && f.answers[0] === x} disabled={!x} onChange={() => setF({ ...f, answers: [x] })} /><Input dir="auto" value={x} aria-label={tx('الخيار {0}', i + 1)} onChange={(e) => setF({ ...f, options: at('options', i, e.target.value), answers: f.answers[0] === x && x ? [e.target.value] : f.answers })} />{f.options.length > 2 && <Button size="sm" variant="ghost" aria-label={tx('حذف')} onClick={() => setF({ ...f, options: f.options.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>}</div>)}
            {f.options.length < 6 && <Button size="sm" variant="secondary" onClick={() => setF({ ...f, options: [...f.options, ''] })}>{tx('خيار آخر')}</Button>}
          </fieldset>
        )}
        {f.type === 'TRUE_FALSE' && <Field label={tx('الإجابة')}><Select value={f.answers[0]} onChange={(e) => setF({ ...f, answers: [e.target.value] })} options={[{ value: 'صح', label: tx('صح') }, { value: 'خطأ', label: tx('خطأ') }]} /></Field>}
        {f.type === 'SHORT' && <Field label={tx('الإجابات المقبولة')} hint={tx('إجابة في كل سطر')}><Textarea dir="auto" value={f.answers.join('\n')} onChange={(e) => setF({ ...f, answers: e.target.value.split('\n') })} /></Field>}
        {f.type === 'WRITTEN' && <p className="text-sm text-slate-600">{tx('يصححها المعلم بنفسه.')}</p>}
        {f.type === 'MATCH' && (
          <fieldset className="space-y-2"><legend className="mb-1 text-sm font-medium text-slate-700">{tx('كل عنصر وما يقابله')}</legend>
            {f.options.map((x, i) => <div key={i} className="flex items-center gap-2"><Input dir="auto" aria-label={tx('العنصر {0}', i + 1)} value={x} onChange={(e) => setF({ ...f, options: at('options', i, e.target.value) })} /><span aria-hidden>↔</span><Input dir="auto" aria-label={tx('المقابل {0}', i + 1)} value={f.answers[i] ?? ''} onChange={(e) => setF({ ...f, answers: at('answers', i, e.target.value) })} />{f.options.length > 2 && <Button size="sm" variant="ghost" aria-label={tx('حذف')} onClick={() => setF({ ...f, options: f.options.filter((_, n) => n !== i), answers: f.answers.filter((_, n) => n !== i) })}><Trash2 className="h-4 w-4" /></Button>}</div>)}
            {f.options.length < 8 && <Button size="sm" variant="secondary" onClick={() => setF({ ...f, options: [...f.options, ''], answers: [...f.answers, ''] })}>{tx('زوج آخر')}</Button>}
          </fieldset>
        )}
        <Field label={tx('الشرح')} hint={tx('يظهر مع الإجابة الصحيحة إن سمح الاختبار بعرضها')}><Input dir="auto" value={f.explanation} onChange={(e) => setF({ ...f, explanation: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('الهدف التعليمي')}><Input value={f.objective} onChange={(e) => setF({ ...f, objective: e.target.value })} /></Field>
          <Field label={tx('وسوم')} hint={tx('افصل بينها بفاصلة')}><Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ صفحة الاختبار
export function ExamPage({ id }: { id: string }) {
  const { base } = useSession();
  const router = useRouter();
  const a = useAction();
  const q = useApi<ExamRow & { questions: EQ[] }>(`/exams/${id}`);
  const [tab, setTab] = useState(''), [form, setForm] = useState(false), [printing, setPrinting] = useState(false);
  return (
    <DataState {...q}>
      {(e) => {
        const t = tab || (e.status === 'DRAFT' ? 'questions' : 'results');
        return (
          <div>
            <PageHeader back={`${base}/exams`} title={e.title} subtitle={<><Badge color={STATUS[e.status][1]}>{STATUS[e.status][0]}</Badge> <span className="ms-1">{[e.sectionSubject.subject.name, sectionLabel(e.sectionSubject.section), tx('{0} دقيقة', e.durationMinutes), tx('النجاح من {0}%', e.passPercent), e.opensAt && tx('يُفتح {0}', fmtDateTime(e.opensAt)), e.closesAt && tx('يُغلق {0}', fmtDateTime(e.closesAt))].filter(Boolean).join(' · ')}</span></>}
              actions={
                <>
                  {!!e.questions.length && <Button variant="secondary" onClick={() => setPrinting(true)}><Printer className="h-4 w-4" /> {tx('ورقة للطباعة')}</Button>}
                  <Button variant="secondary" onClick={() => setForm(true)}><Pencil className="h-4 w-4" /> {tx('الإعدادات')}</Button>
                  {!e._count.attempts && <Button variant="ghost" className="text-red-600" onClick={async () => (await a.confirm({ title: tx('حذف الاختبار'), message: e.title, danger: true, confirmText: tx('حذف') })) && a.run(() => api.del(`/exams/${id}`), tx('تم الحذف'), () => router.push(`${base}/exams`))}>{tx('حذف')}</Button>}
                  {e.status === 'DRAFT' && <Button variant="success" disabled={!e.questions.length} onClick={async () => (await a.confirm({ title: tx('نشر الاختبار'), message: tx('بعد النشر لا تتغير الأسئلة والدرجات، ويصل إشعار إلى أولياء الأمور.'), confirmText: tx('نشر') })) && a.run(() => api.post(`/exams/${id}/publish`), tx('نُشر الاختبار'), q.reload)}>{tx('نشر')}</Button>}
                  {e.status === 'PUBLISHED' && <Button variant="secondary" onClick={async () => (await a.confirm({ title: tx('إغلاق الاختبار'), message: tx('لا تبدأ محاولات جديدة، وتُسلّم المحاولات الجارية بما حُفظ منها.'), confirmText: tx('إغلاق') })) && a.run(() => api.post(`/exams/${id}/close`), tx('أُغلق الاختبار'), q.reload)}>{tx('إغلاق الاختبار')}</Button>}
                </>
              } />
            <Tabs value={t} onChange={setTab} tabs={[{ value: 'questions', label: tx('الأسئلة') }, { value: 'results', label: tx('المحاولات والنتائج') }]} />
            {t === 'questions' ? <Questions key={e.questions.length + e.status} e={e} onSaved={q.reload} /> : <Results e={e} onChanged={q.reload} />}
            {form && <ExamForm e={e} onClose={() => setForm(false)} onSaved={() => { setForm(false); q.reload(); }} />}
            {printing && <PaperSheet e={e} onDone={() => setPrinting(false)} />}
          </div>
        );
      }}
    </DataState>
  );
}

function Questions({ e, onSaved }: { e: ExamRow & { questions: EQ[] }; onSaved: () => void }) {
  const a = useAction();
  const [list, setList] = useState<(Omit<EQ, 'id'> & { id?: string })[]>(e.questions);
  const [picking, setPicking] = useState(false), [dirty, setDirty] = useState(false);
  const draft = e.status === 'DRAFT';
  const upd = (l: typeof list) => { setList(l); setDirty(true); };
  const swap = (i: number, by: number) => { const l = [...list]; [l[i], l[i + by]] = [l[i + by], l[i]]; upd(l); };
  const save = () => a.run(() => api.put(`/exams/${e.id}/questions`, { items: list.map((q) => ({ ...(q.id ? { id: q.id } : { bankId: q.bankId }), points: q.points, part: q.part ?? '' })) }), tx('حُفظت الأسئلة'), () => { setDirty(false); onSaved(); });
  return (
    <Card padded={false} title={tx('{0} سؤال — {1} درجة', list.length, list.reduce((n, q) => n + q.points, 0))} actions={draft && <><Button size="sm" variant="secondary" onClick={() => setPicking(true)}><Plus className="h-4 w-4" /> {tx('من بنك الأسئلة')}</Button><Button size="sm" disabled={!dirty} onClick={save}>{tx('حفظ الأسئلة')}</Button></>}>
      {!list.length && <Empty text={tx('أضف أسئلة من البنك')} />}
      <ol className="divide-y divide-slate-100">
        {list.map((q, i) => (
          <li key={q.id ?? q.bankId} className="flex flex-wrap items-start gap-3 px-4 py-3">
            <span className="tabular w-6 pt-1 text-sm font-semibold text-slate-500">{i + 1}</span>
            <div className="min-w-56 flex-1">
              <p className="whitespace-pre-line text-slate-800">{q.prompt}</p>
              <QImage id={q.imageId} />
              <div className="mt-1 text-xs text-slate-500">{QTYPES[q.type]}{!!q.answers.length && <> · {tx('الإجابة')}: <bdi>{q.type === 'MATCH' ? q.options.map((o, n) => `${o} ↔ ${q.answers[n]}`).join('، ') : q.answers.map((x) => (q.type === 'TRUE_FALSE' ? tx(x) : x)).join(' / ')}</bdi></>}</div>
            </div>
            <Input className="!w-36" aria-label={tx('القسم')} placeholder={tx('القسم (اختياري)')} disabled={!draft} value={q.part ?? ''} onChange={(x) => upd(list.map((y, n) => (n === i ? { ...y, part: x.target.value } : y)))} />
            <Input className="!w-20" type="number" min={1} max={100} aria-label={tx('الدرجة')} disabled={!draft} value={q.points} onChange={(x) => upd(list.map((y, n) => (n === i ? { ...y, points: Math.max(1, Math.min(100, Math.round(Number(x.target.value)) || 1)) } : y)))} />
            {draft && <div className="flex"><Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={!i} onClick={() => swap(i, -1)}><ArrowUp className="h-4 w-4" /></Button><Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={i === list.length - 1} onClick={() => swap(i, 1)}><ArrowDown className="h-4 w-4" /></Button><Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={() => upd(list.filter((_, n) => n !== i))}><Trash2 className="h-4 w-4" /></Button></div>}
          </li>
        ))}
      </ol>
      {picking && <Modal open size="xl" onClose={() => setPicking(false)} title={tx('بنك الأسئلة')}><Bank pick={{ subjectId: e.sectionSubject.subject.id, chosen: new Set(list.map((q) => q.bankId!)), onPick: (b) => upd([...list, { bankId: b.id, part: null, points: 1, type: b.type, prompt: b.prompt, options: b.options, answers: b.answers, imageId: b.imageId }]) }} /></Modal>}
    </Card>
  );
}

// ------------------------------------------------------------------ النتائج والتصحيح
interface AttemptRow { id: string; number: number; status: string; onPaper: boolean; submittedAt: string | null; points: number | null; maxPoints: number; percent: number | null; passed: boolean | null; student: { id: string; fullName: string } }
function Results({ e, onChanged }: { e: ExamRow & { questions: EQ[] }; onChanged: () => void }) {
  const { can, base } = useSession();
  const a = useAction();
  const q = useApi<{ items: AttemptRow[]; students: { id: string; fullName: string }[] }>(`/exams/${e.id}/attempts`);
  const [open, setOpen] = useState<string | null>(null), [paper, setPaper] = useState(false), [move, setMove] = useState(false);
  const [g, setG] = useState({ termId: '', weight: '10' });
  const reload = () => { q.reload(); onChanged(); };
  if (e.status === 'DRAFT') return <Card><Empty text={tx('انشر الاختبار لتظهر المحاولات')} /></Card>;
  return (
    <DataState {...q}>
      {(d) => {
        const missing = d.students.filter((s) => !d.items.some((x) => x.student.id === s.id));
        const ready = d.items.length > 0 && d.items.every((x) => x.status === 'GRADED');
        return (
          <Card padded={false} title={tx('المحاولات')} actions={<><Button size="sm" variant="secondary" onClick={() => setPaper(true)}>{tx('إدخال ورقة طالب')}</Button>{can('assessments.manage') && !e.assessmentId && <Button size="sm" variant="secondary" disabled={!ready} title={ready ? undefined : tx('بعد اكتمال التصحيح')} onClick={() => setMove(true)}>{tx('نقل إلى دفتر العلامات')}</Button>}{e.assessmentId && <LinkButton size="sm" href={base === '/teacher' ? `/teacher/assessments/${e.assessmentId}` : `/admin/grades/${e.assessmentId}`}>{tx('في دفتر العلامات')}</LinkButton>}</>}>
            {d.items.length ? (
              <Table>
                <thead><tr><Th>{tx('الطالب')}</Th><Th>{tx('المحاولة')}</Th><Th>{tx('التسليم')}</Th><Th>{tx('الدرجة')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
                <tbody>{d.items.map((x) => <tr key={x.id}><Td className="font-medium">{x.student.fullName}</Td><Td>{x.number}{x.onPaper && <span className="ms-2 text-xs text-slate-500">{tx('ورقي')}</span>}</Td><Td>{fmtDateTime(x.submittedAt)}</Td><Td className="tabular">{x.status === 'GRADED' ? <>{fmtNum(x.points)} / {x.maxPoints} <Badge color={x.passed ? 'green' : 'red'}>{x.passed ? tx('ناجح') : tx('لم ينجح')}</Badge></> : '—'}</Td><Td><Badge color={ATTEMPT[x.status][1]}>{ATTEMPT[x.status][0]}</Badge></Td><Td>{x.status !== 'IN_PROGRESS' && <Button size="sm" variant={x.status === 'SUBMITTED' ? 'primary' : 'secondary'} onClick={() => setOpen(x.id)}>{x.status === 'SUBMITTED' ? tx('تصحيح') : tx('عرض')}</Button>}</Td></tr>)}</tbody>
              </Table>
            ) : <Empty text={tx('لا محاولات بعد')} />}
            {!!missing.length && <p className="border-t border-slate-100 px-4 py-3 text-sm text-slate-600">{tx('لم يقدّموا بعد')}: {missing.map((s) => s.fullName).join('، ')}</p>}
            {open && <Grade id={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
            {paper && <Paper e={e} students={d.students} onClose={() => setPaper(false)} onSaved={(id) => { setPaper(false); reload(); setOpen(id); }} />}
            {move && <Modal open size="sm" onClose={() => setMove(false)} title={tx('نقل إلى دفتر العلامات')} footer={<Button disabled={!g.termId || !(Number(g.weight) > 0)} onClick={() => a.run(() => api.post(`/exams/${e.id}/gradebook`, { termId: g.termId, weight: Number(g.weight) }), tx('نُقلت النتائج مسودة'), () => { setMove(false); reload(); })}>{tx('نقل')}</Button>}><div className="space-y-4"><p className="text-sm text-slate-600">{tx('تُنقل أفضل نتيجة لكل طالب إلى تقييم جديد بحالة مسودة، ثم يمر بالاعتماد المعتاد.')}</p><Field label={tx('الفصل')}><TermSelect value={g.termId} onChange={(termId) => setG((x) => ({ ...x, termId }))} /></Field><Field label={tx('الوزن')}><Input type="number" min={0.1} max={100} value={g.weight} onChange={(x) => setG({ ...g, weight: x.target.value })} /></Field></div></Modal>}
          </Card>
        );
      }}
    </DataState>
  );
}

export interface AttemptQ { id: string; part: string | null; type: QType; prompt: string; points: number; imageId: string | null; options: string[]; choices?: string[]; reply: string[]; answers?: string[]; explanation?: string | null; earned?: number | null; comment?: string | null }
export interface Attempt { id: string; number: number; status: string; onPaper: boolean; dueAt: string; submittedAt: string | null; secondsLeft: number; student: { id: string; fullName: string }; exam: { id: string; title: string; instructions: string | null; subject: string; passPercent: number }; maxPoints: number; points: number | null; percent: number | null; passed: boolean | null; feedback: string | null; questions: AttemptQ[]; events?: { id: string; type: string; createdAt: string }[] }
const EVENTS: Record<string, string> = { STARTED: tx('بدأ'), SUBMITTED: tx('سُلّم'), AUTO_SUBMITTED: tx('سُلّم تلقائياً بانتهاء الوقت'), GRADED: tx('صُحح'), REGRADED: tx('عُدّل التصحيح'), ENTERED_ON_PAPER: tx('أُدخلت ورقته') };
export function ReplyView({ q }: { q: AttemptQ }) {
  const show = (v: string) => (q.type === 'TRUE_FALSE' ? tx(v) : v);
  if (q.type === 'MATCH') return <ul className="mt-1 text-sm">{q.options.map((o, i) => <li key={o}><bdi>{o}</bdi> ↔ <bdi className="font-medium">{q.reply[i] || '—'}</bdi>{q.answers && q.answers[i] !== q.reply[i] && <span className="ms-2 text-emerald-700">({q.answers[i]})</span>}</li>)}</ul>;
  return <div className="mt-1 text-sm"><span className="text-slate-500">{tx('الإجابة المكتوبة')}: </span><bdi className="whitespace-pre-line font-medium">{q.reply[0] ? show(q.reply[0]) : tx('بلا إجابة')}</bdi>{!!q.answers?.length && <div className="text-emerald-700">{tx('الصحيح')}: <bdi>{q.answers.map(show).join(' / ')}</bdi></div>}</div>;
}

function Grade({ id, onClose, onSaved }: { id: string; onClose: () => void; onSaved: () => void }) {
  const q = useApi<Attempt>(`/exams/attempts/${id}`);
  return <Modal open size="lg" onClose={onClose} title={q.data ? `${q.data.student.fullName} — ${q.data.exam.title}` : tx('تصحيح')}><DataState {...q}>{(d) => <GradeForm d={d} onSaved={onSaved} />}</DataState></Modal>;
}
function GradeForm({ d, onSaved }: { d: Attempt; onSaved: () => void }) {
  const a = useAction();
  const [m, setM] = useState(() => Object.fromEntries(d.questions.map((q) => [q.id, { points: q.earned === null || q.earned === undefined ? '' : String(q.earned), comment: q.comment ?? '' }])));
  const [feedback, setFeedback] = useState(d.feedback ?? '');
  const bad = d.questions.some((q) => m[q.id].points === '' || !(Number(m[q.id].points) >= 0 && Number(m[q.id].points) <= q.points));
  const save = () => a.run(() => api.post(`/exams/attempts/${d.id}/grade`, { feedback, answers: d.questions.map((q) => ({ questionId: q.id, points: Number(m[q.id].points), comment: m[q.id].comment })) }), tx('حُفظ التصحيح'), onSaved);
  return (
    <div className="space-y-4">
      <ol className="divide-y divide-slate-100">
        {d.questions.map((q, i) => (
          <li key={q.id} className="py-4 first:pt-0">
            <p className="whitespace-pre-line font-medium text-slate-800">{i + 1}. {q.prompt}</p>
            <QImage id={q.imageId} />
            <ReplyView q={q} />
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm"><Input type="number" step="0.25" min={0} max={q.points} aria-label={tx('درجة السؤال {0}', i + 1)} className="!w-24" value={m[q.id].points} onChange={(e) => setM({ ...m, [q.id]: { ...m[q.id], points: e.target.value } })} /><span className="text-slate-500">{tx('من {0}', q.points)}</span><Input className="!w-auto flex-1" placeholder={tx('ملاحظة على الإجابة')} value={m[q.id].comment} onChange={(e) => setM({ ...m, [q.id]: { ...m[q.id], comment: e.target.value } })} /></div>
          </li>
        ))}
      </ol>
      <Field label={tx('ملاحظة عامة لولي الأمر')}><Textarea value={feedback} onChange={(e) => setFeedback(e.target.value)} /></Field>
      <div className="flex items-center gap-3"><Button disabled={bad} onClick={save}>{tx('حفظ وإعلان النتيجة')}</Button>{bad && <span className="text-sm text-slate-600">{tx('اكتب درجة كل سؤال ضمن حدها')}</span>}</div>
      {!!d.events?.length && <p className="text-xs text-slate-500">{d.events.map((e) => `${EVENTS[e.type] ?? e.type}: ${fmtDateTime(e.createdAt)}`).join(' · ')}</p>}
    </div>
  );
}

/** حقول الإجابة نفسها لولي الأمر وللمعلم الذي يدخل ورقة */
export function AnswerInput({ q, value, onChange }: { q: Pick<AttemptQ, 'id' | 'type' | 'options' | 'choices'>; value: string[]; onChange: (v: string[]) => void }) {
  if (q.type === 'CHOICE' || q.type === 'TRUE_FALSE')
    return (
      <div className="mt-3 grid gap-2 sm:grid-cols-2" role="radiogroup">
        {q.options.map((o) => <label key={o} className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 px-4 py-3 ${value[0] === o ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:border-brand-300'}`}><input type="radio" name={q.id} className="h-4 w-4 accent-brand-700" checked={value[0] === o} onChange={() => onChange([o])} /><bdi>{q.type === 'TRUE_FALSE' ? tx(o) : o}</bdi></label>)}
      </div>
    );
  if (q.type === 'MATCH')
    return <div className="mt-3 space-y-2">{q.options.map((o, i) => <div key={o} className="flex items-center gap-3"><bdi className="min-w-24 flex-1">{o}</bdi><span aria-hidden>↔</span><Select className="flex-1" aria-label={o} value={value[i] ?? ''} placeholder={tx('اختر')} onChange={(e) => onChange(q.options.map((_, n) => (n === i ? e.target.value : (value[n] ?? ''))))} options={(q.choices ?? []).map((c) => ({ value: c, label: c }))} /></div>)}</div>;
  return q.type === 'SHORT' ? <Input dir="auto" className="mt-3" value={value[0] ?? ''} maxLength={300} aria-label={tx('الإجابة')} onChange={(e) => onChange([e.target.value])} /> : <Textarea dir="auto" className="mt-3" rows={5} maxLength={5000} value={value[0] ?? ''} aria-label={tx('الإجابة')} onChange={(e) => onChange([e.target.value])} />;
}

function Paper({ e, students, onClose, onSaved }: { e: ExamRow & { questions: EQ[] }; students: { id: string; fullName: string }[]; onClose: () => void; onSaved: (attemptId: string) => void }) {
  const fb = useFeedback();
  const [studentId, setStudentId] = useState(''), [r, setR] = useState<Record<string, string[]>>({}), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); try { onSaved((await api.post<{ id: string }>(`/exams/${e.id}/paper`, { studentId, replies: Object.entries(r).map(([questionId, reply]) => ({ questionId, reply })) })).id); } catch (x) { fb.error(x); } finally { setBusy(false); } };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('إدخال ورقة طالب')} footer={<><Button loading={busy} disabled={!studentId} onClick={save}>{tx('حفظ وتصحيح')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <Field label={tx('الطالب')} required><Select value={studentId} onChange={(x) => setStudentId(x.target.value)} placeholder={tx('اختر')} options={students.map((s) => ({ value: s.id, label: s.fullName }))} /></Field>
      <ol className="mt-5 space-y-6">{e.questions.map((q, i) => <li key={q.id}><p className="whitespace-pre-line font-medium">{i + 1}. {q.prompt}</p><AnswerInput q={{ ...q, choices: q.answers }} value={r[q.id] ?? []} onChange={(v) => setR({ ...r, [q.id]: v })} /></li>)}</ol>
    </Modal>
  );
}

function PaperSheet({ e, onDone }: { e: ExamRow & { questions: EQ[] }; onDone: () => void }) {
  return (
    <PrintSheets fileName={e.title} onDone={onDone}>
      <section>
        <header className="flex items-start justify-between border-b-2 border-brand-700 pb-4">
          <div><h1 className="text-2xl font-bold text-slate-900">{e.title}</h1><p className="mt-1 text-sm text-slate-600">{e.sectionSubject.subject.name} · {sectionLabel(e.sectionSubject.section)} · {tx('{0} دقيقة', e.durationMinutes)} · {tx('{0} درجة', e.questions.reduce((n, q) => n + q.points, 0))}</p></div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/logo.svg" alt={tx('منصة حرف التعليمية')} className="h-14 w-auto" />
        </header>
        <p className="mt-5">{tx('اسم الطالب')}: ................................................  {tx('التاريخ')}: ....................</p>
        {e.instructions && <p className="mt-3 whitespace-pre-line text-sm text-slate-600">{e.instructions}</p>}
        <ol className="mt-5 space-y-6">
          {e.questions.map((q, i) => (
            <li key={q.id} style={{ breakInside: 'avoid' }}>
              {q.part && q.part !== e.questions[i - 1]?.part && <h2 className="mb-2 font-bold text-brand-800">{q.part}</h2>}
              <p className="whitespace-pre-line font-medium">{i + 1}. {q.prompt} <span className="text-sm font-normal text-slate-500">({q.points})</span></p>
              <QImage id={q.imageId} />
              {(q.type === 'CHOICE' || q.type === 'TRUE_FALSE') && <div className="mt-2 grid grid-cols-2 gap-2">{q.options.map((o) => <span key={o}>○ <bdi>{q.type === 'TRUE_FALSE' ? tx(o) : o}</bdi></span>)}</div>}
              {q.type === 'MATCH' && <div className="mt-2 grid grid-cols-2 gap-x-16 gap-y-2">{q.options.map((o, n) => <span key={o} className="contents"><span><bdi>{o}</bdi> •</span><span>• <bdi>{paperOrder(q.answers)[n]}</bdi></span></span>)}</div>}
              {q.type === 'SHORT' && <div className="mt-6 border-b border-slate-400" />}
              {q.type === 'WRITTEN' && [0, 1, 2, 3].map((k) => <div key={k} className="mt-7 border-b border-slate-300" />)}
            </li>
          ))}
        </ol>
      </section>
    </PrintSheets>
  );
}
