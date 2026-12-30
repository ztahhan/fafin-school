'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, CheckCheck, Copy, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDate, isoDate } from '@/lib/format';
import { ContentStatus, CURRICULUM_STATUS, DIFFICULTY, Level, move, QURAN_TRACKS, Stage, SUBJECT_ICONS } from '@/lib/learning';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, LinkButton, Modal, PageHeader, Select, Tabs, Textarea } from '../ui';
import { useAction } from './action';
import { StatusBadge } from './content';
import { useStages } from './student';

export interface Curriculum {
  id: string; title: string; version: number; status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'; source: string | null; notes: string | null; subjectId: string; narrationId: string | null; canEdit: boolean;
  subject: { id: string; name: string; code: string }; narration: { id: string; name: string } | null; units: number; levels: number; lessons: { total: number; draft: number; review: number; approved: number };
}
interface LessonRow { id: string; title: string; summary: string | null; status: ContentStatus; isVisible: boolean; difficulty: string; durationMinutes: number; _count: { questions: number; activities: number; attachments: number } }
interface QuizRow { id: string; title: string; status: ContentStatus; _count: { questions: number } }
interface Unit { id: string; title: string; description: string | null; objectives: string[]; termNo: number; track: string | null; isVisible: boolean; levelId: string; lessons: LessonRow[]; quizzes: QuizRow[] }

export const lines = (s: string) => s.split('\n');
const colors = { DRAFT: 'gray', ACTIVE: 'green', ARCHIVED: 'amber' } as const;

/** المناهج: الإدارة تدير كل شيء، والمعلم يضيف دروساً واختبارات في مواده لتراجعها الإدارة */
export function CurriculumHome() {
  const { can } = useSession();
  const [tab, setTab] = useState(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('tab')) || 'curricula');
  return (
    <div>
      <PageHeader title={tx('المناهج التعليمية')} subtitle={can('curriculum.manage') ? tx('المراحل والصفوف والوحدات والدروس. لا يرى الأهل إلا ما تعتمده.') : tx('أضف دروساً واختبارات في موادك، ثم أرسلها للمراجعة. تظهر للأهل بعد اعتماد الإدارة.')} />
      {can('curriculum.manage') && <Tabs value={tab} onChange={setTab} tabs={[{ value: 'curricula', label: tx('المناهج') }, { value: 'stages', label: tx('المراحل والصفوف') }, { value: 'challenges', label: tx('التحديات الأسبوعية') }]} />}
      {tab === 'curricula' && <Curricula />}
      {tab === 'stages' && <Stages />}
      {tab === 'challenges' && <Challenges />}
    </div>
  );
}

function Curricula() {
  const { can, base } = useSession();
  const manage = can('curriculum.manage');
  const fb = useAction();
  const q = useApi<Curriculum[]>('/curriculum/curricula');
  const [edit, setEdit] = useState<Curriculum | 'new' | null>(null);
  const [old, setOld] = useState(false);
  return (
    <DataState {...q}>
      {(all) => {
        const list = all.filter((c) => old || c.status !== 'ARCHIVED').sort((a, b) => Number(b.canEdit) - Number(a.canEdit));
        const ids = [...new Set(list.map((c) => c.id))];
        return (
          <div className="space-y-4">
            {manage && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Checkbox label={tx('أظهر الإصدارات المؤرشفة')} checked={old} onChange={setOld} />
                <Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('منهج جديد')}</Button>
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((c, i) => (
                <section key={c.id} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl" aria-hidden>{SUBJECT_ICONS[c.subject.code] ?? '📘'}</span>
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold text-slate-800">{tr(c.title)}</h3>
                      <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600"><Badge color={colors[c.status]}>{CURRICULUM_STATUS[c.status]}</Badge> {tx('الإصدار {0}', c.version)}</p>
                    </div>
                  </div>
                  <dl className="my-4 grid grid-cols-3 gap-2 text-center">
                    {([[c.lessons.approved, tx('معتمد')], [c.lessons.review, tx('بانتظار المراجعة')], [c.lessons.draft, tx('قيد الإعداد')]] as const).map(([n, label]) => (
                      <div key={label} className="flex flex-col-reverse"><dt className="text-xs text-slate-600">{label}</dt><dd className="text-xl font-bold tabular text-slate-800">{n}</dd></div>
                    ))}
                  </dl>
                  <p className="mb-3 text-xs text-slate-600">{tx('{0} وحدة في {1} صفوف · {2} درساً', c.units, c.levels, c.lessons.total)}</p>
                  <div className="mt-auto flex flex-wrap gap-2">
                    <LinkButton size="sm" variant={c.canEdit ? 'primary' : 'secondary'} href={`${base}/curriculum/${c.id}`}>{c.canEdit ? tx('الوحدات والدروس') : tx('عرض')}</LinkButton>
                    {manage && (
                      <>
                        <Button size="sm" variant="secondary" onClick={() => setEdit(c)}><Pencil className="h-3.5 w-3.5" /> {tx('تعديل')}</Button>
                        <Button size="sm" variant="secondary" onClick={async () => (await fb.confirm({ title: tx('إصدار جديد'), message: tx('ننشئ نسخة مسودة كاملة تعدّلها بهدوء. الإصدار الحالي يبقى كما هو حتى تفعّل الجديد.'), confirmText: tx('إنشاء') })) && fb.run(() => api.post(`/curriculum/curricula/${c.id}/clone`), tx('تم إنشاء الإصدار الجديد'), q.reload)}><Copy className="h-3.5 w-3.5" /> {tx('إصدار جديد')}</Button>
                        <Button size="sm" variant="ghost" disabled={!i} aria-label={tx('إلى الأعلى')} onClick={() => fb.run(() => api.post('/curriculum/reorder', { kind: 'curricula', ids: move(ids, i, -1) }), tx('تم حفظ الترتيب'), q.reload)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" disabled={i === list.length - 1} aria-label={tx('إلى الأسفل')} onClick={() => fb.run(() => api.post('/curriculum/reorder', { kind: 'curricula', ids: move(ids, i, 1) }), tx('تم حفظ الترتيب'), q.reload)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                        {c.status === 'DRAFT' && <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف')} onClick={async () => (await fb.confirm({ title: tx('حذف المسودة'), message: tx('تُحذف المسودة ودروسها نهائياً.'), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/curricula/${c.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-3.5 w-3.5" /></Button>}
                      </>
                    )}
                  </div>
                </section>
              ))}
            </div>
            {edit && <CurriculumModal c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={q.reload} />}
          </div>
        );
      }}
    </DataState>
  );
}

function CurriculumModal({ c, onClose, onSaved }: { c: Curriculum | null; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const subjects = useApi<{ id: string; name: string; code: string }[]>(c ? null : '/subjects');
  const narrations = useApi<{ id: string; name: string }[]>(c ? null : '/quran/narrations');
  const [f, setF] = useState({ subjectId: c?.subjectId ?? '', narrationId: c?.narrationId ?? '', title: c?.title ?? '', source: c?.source ?? '', notes: c?.notes ?? '', status: c?.status ?? 'DRAFT' });
  const quran = subjects.data?.find((s) => s.id === f.subjectId)?.code === 'QURAN';
  const save = () => {
    const common = { title: f.title, source: f.source, notes: f.notes };
    return fb.run(() => (c ? api.patch(`/curriculum/curricula/${c.id}`, { ...common, ...(f.status !== c.status ? { status: f.status } : {}) }) : api.post('/curriculum/curricula', { ...common, subjectId: f.subjectId, ...(quran ? { narrationId: f.narrationId } : {}) })), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={c ? tx('تعديل المنهج') : tx('منهج جديد')} footer={<Button onClick={save} disabled={!f.title || (!c && !f.subjectId)}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        {!c && <Field label={tx('المادة')} required hint={tx('لإضافة مادة غير موجودة افتح «المواد الدراسية»')}><Select value={f.subjectId} placeholder={tx('اختر المادة')} onChange={(e) => setF({ ...f, subjectId: e.target.value })} options={(subjects.data ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>}
        {quran && <Field label={tx('الرواية')} required><Select value={f.narrationId} placeholder={tx('اختر الرواية')} onChange={(e) => setF({ ...f, narrationId: e.target.value })} options={(narrations.data ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>}
        <Field label={tx('عنوان المنهج')} required><Input maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        {c && <Field label={tx('الحالة')} hint={tx('إصدار واحد فعّال لكل مادة. تفعيل هذا الإصدار يؤرشف السابق، وتبقى سجلات الطلاب.')}><Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as typeof f.status })} options={Object.entries(CURRICULUM_STATUS).map(([value, label]) => ({ value, label }))} /></Field>}
        <Field label={tx('المصادر والمراجع')}><Textarea maxLength={2000} value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
        <Field label={tx('ملاحظات داخلية')}><Textarea maxLength={2000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

/** وحدات منهج في صف، مع دروسها واختباراتها */
export function CurriculumUnits({ id }: { id: string }) {
  const { can, base } = useSession();
  const manage = can('curriculum.manage');
  const fb = useAction();
  const router = useRouter();
  const cs = useApi<Curriculum[]>('/curriculum/curricula');
  const stages = useStages();
  const levels = (stages.data ?? []).flatMap((s) => s.levels);
  const [chosen, setLevel] = useState('');
  const level = chosen || levels[0]?.id || '';
  const q = useApi<Unit[]>(level ? `/curriculum/units${qs({ curriculumId: id, levelId: level })}` : null);
  const placement = useApi<QuizRow[]>(`/curriculum/curricula/${id}/quizzes`);
  const [unit, setUnit] = useState<Unit | 'new' | null>(null);
  const [add, setAdd] = useState<{ kind: 'lesson' | 'UNIT' | 'PLACEMENT'; unitId?: string } | null>(null);
  const c = cs.data?.find((x) => x.id === id);
  if (!c) return <DataState {...cs}>{() => <Empty text={tx('المنهج غير موجود')} />}</DataState>;
  const reorder = (kind: 'units' | 'lessons', ids: string[]) => fb.run(() => api.post('/curriculum/reorder', { kind, ids }), tx('تم حفظ الترتيب'), q.reload);
  const quizRow = (z: QuizRow) => (
    <li key={z.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <Link href={`${base}/curriculum/quizzes/${z.id}`} className="font-medium text-brand-700 hover:underline">📝 {z.title}</Link>
      <span className="flex items-center gap-2 text-xs text-slate-600">{tx('{0} سؤالاً', z._count.questions)} <StatusBadge status={z.status} /></span>
    </li>
  );
  return (
    <div>
      <PageHeader back={`${base}/curriculum`} title={tr(c.title)} subtitle={`${CURRICULUM_STATUS[c.status]} · ${tx('الإصدار {0}', c.version)}`} actions={manage && level ? <Button onClick={() => setUnit('new')}><Plus className="h-4 w-4" /> {tx('وحدة جديدة')}</Button> : undefined} />
      <Field label={tx('الصف')} className="mb-4 max-w-sm"><Select value={level} onChange={(e) => setLevel(e.target.value)} options={levels.map((l) => ({ value: l.id, label: `${l.name} (${tx('عمر {0}', l.age)})` }))} /></Field>
      <DataState {...q}>
        {(units) => (
          <div className="space-y-4">
            {!units.length && <Empty text={tx('لا وحدات في هذا الصف بعد')} />}
            {units.map((x, i) => (
              <Card
                key={x.id}
                title={<span className="flex flex-wrap items-center gap-2">{x.title} <Badge>{x.track ? QURAN_TRACKS[x.track] : tx('الفصل {0}', x.termNo)}</Badge>{!x.isVisible && <Badge color="red">{tx('مخفية')}</Badge>}</span>}
                actions={
                  <>
                    {c.canEdit && <Button size="sm" variant="secondary" onClick={() => setAdd({ kind: 'lesson', unitId: x.id })}><Plus className="h-3.5 w-3.5" /> {tx('درس')}</Button>}
                    {c.canEdit && <Button size="sm" variant="secondary" onClick={() => setAdd({ kind: 'UNIT', unitId: x.id })}><Plus className="h-3.5 w-3.5" /> {tx('اختبار')}</Button>}
                    {manage && (
                      <>
                        {!c.narrationId && x.lessons.some((l) => l.status === 'REVIEW') && <Button size="sm" variant="success" onClick={async () => (await fb.confirm({ title: tx('اعتماد الوحدة'), message: tx('تُعتمد الدروس المكتملة والاختبارات التي بانتظار المراجعة في «{0}»، ويراها الأهل فوراً. هل راجعتها؟', x.title), confirmText: tx('راجعتها، اعتمد') })) && fb.run(() => api.post(`/curriculum/units/${x.id}/approve`), tx('تم الاعتماد'), q.reload)}><CheckCheck className="h-3.5 w-3.5" /> {tx('اعتماد')}</Button>}
                        <Button size="sm" variant="ghost" aria-label={tx('تعديل الوحدة')} onClick={() => setUnit(x)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={units[i - 1]?.termNo !== x.termNo} onClick={() => reorder('units', move(units, i, -1).map((u) => u.id))}><ArrowUp className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={units[i + 1]?.termNo !== x.termNo} onClick={() => reorder('units', move(units, i, 1).map((u) => u.id))}><ArrowDown className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف الوحدة')} onClick={async () => (await fb.confirm({ title: tx('حذف الوحدة'), message: tx('تُحذف «{0}» ودروسها واختباراتها نهائياً.', x.title), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/units/${x.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </>
                    )}
                  </>
                }
              >
                {x.description && <p className="mb-2 text-sm text-slate-600">{x.description}</p>}
                <ul className="divide-y divide-slate-100">
                  {x.lessons.map((l, j) => (
                    <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <div className="min-w-0">
                        <Link href={`${base}/curriculum/lessons/${l.id}`} className="font-medium text-brand-700 hover:underline">{j + 1}. {l.title}</Link>
                        <p className="text-xs text-slate-600">{DIFFICULTY[l.difficulty]} · {tx('{0} د', l.durationMinutes)} · {tx('{0} أسئلة، {1} أنشطة', l._count.questions, l._count.activities)}</p>
                      </div>
                      <div className="flex items-center gap-1">
                        <StatusBadge status={l.status} />
                        {manage && (
                          <>
                            <Button size="sm" variant="ghost" aria-label={l.isVisible ? tx('إخفاء الدرس') : tx('إظهار الدرس')} title={l.isVisible ? tx('ظاهر') : tx('مخفي')} onClick={() => fb.run(() => api.patch(`/curriculum/lessons/${l.id}/visible`, { isVisible: !l.isVisible }), l.isVisible ? tx('أصبح الدرس مخفياً') : tx('أصبح الدرس ظاهراً'), q.reload)}>{l.isVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-red-700" />}</Button>
                            <Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={!j} onClick={() => reorder('lessons', move(x.lessons, j, -1).map((u) => u.id))}><ArrowUp className="h-3.5 w-3.5" /></Button>
                            <Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={j === x.lessons.length - 1} onClick={() => reorder('lessons', move(x.lessons, j, 1).map((u) => u.id))}><ArrowDown className="h-3.5 w-3.5" /></Button>
                          </>
                        )}
                      </div>
                    </li>
                  ))}
                  {x.quizzes.map(quizRow)}
                  {!x.lessons.length && !x.quizzes.length && <li className="py-2 text-sm text-slate-500">{tx('لا دروس بعد')}</li>}
                </ul>
              </Card>
            ))}
            {!c.narrationId && (
              <Card title={tx('اختبار تحديد المستوى للمادة')} actions={c.canEdit ? <Button size="sm" variant="secondary" onClick={() => setAdd({ kind: 'PLACEMENT' })}><Plus className="h-3.5 w-3.5" /> {tx('اختبار')}</Button> : undefined}>
                {placement.data?.length ? <ul className="divide-y divide-slate-100">{placement.data.map(quizRow)}</ul> : <p className="text-sm text-slate-500">{tx('لا يوجد اختبار. يحدد المعلم المستوى أو يؤخذ من العمر.')}</p>}
              </Card>
            )}
          </div>
        )}
      </DataState>
      {unit && <UnitModal c={c} levels={levels} levelId={level} unit={unit === 'new' ? null : unit} onClose={() => setUnit(null)} onSaved={q.reload} />}
      {add && (
        <TitleModal
          title={add.kind === 'lesson' ? tx('درس جديد') : tx('اختبار جديد')}
          onClose={() => setAdd(null)}
          onSave={(title) =>
            fb.run(async () => {
              const { id: newId } = await (add.kind === 'lesson' ? api.post<{ id: string }>('/curriculum/lessons', { unitId: add.unitId, title }) : api.post<{ id: string }>('/curriculum/quizzes', { curriculumId: id, unitId: add.unitId, kind: add.kind, title, questions: [] }));
              router.push(`${base}/curriculum/${add.kind === 'lesson' ? 'lessons' : 'quizzes'}/${newId}`);
            }, tx('تم الإنشاء كمسودة'))
          }
        />
      )}
    </div>
  );
}

function TitleModal({ title, onClose, onSave }: { title: string; onClose: () => void; onSave: (t: string) => Promise<unknown> }) {
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Modal open size="sm" onClose={onClose} title={title} footer={<Button loading={busy} disabled={!v.trim()} onClick={async () => { setBusy(true); await onSave(v.trim()); setBusy(false); }}>{tx('إنشاء ومتابعة')}</Button>}>
      <Field label={tx('العنوان')} required><Input autoFocus maxLength={150} value={v} onChange={(e) => setV(e.target.value)} /></Field>
    </Modal>
  );
}

function UnitModal({ c, levels, levelId, unit, onClose, onSaved }: { c: Curriculum; levels: Level[]; levelId: string; unit: Unit | null; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ levelId: unit?.levelId ?? levelId, termNo: String(unit?.termNo ?? 1), track: unit?.track ?? 'READING', title: unit?.title ?? '', description: unit?.description ?? '', objectives: (unit?.objectives ?? []).join('\n'), isVisible: unit?.isVisible ?? true });
  const save = () => {
    const body = { curriculumId: c.id, levelId: f.levelId, termNo: Number(f.termNo), title: f.title, description: f.description, objectives: lines(f.objectives), isVisible: f.isVisible, ...(c.narrationId ? { track: f.track } : {}) };
    return fb.run(() => (unit ? api.put(`/curriculum/units/${unit.id}`, body) : api.post('/curriculum/units', body)), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={unit ? tx('تعديل الوحدة') : tx('وحدة جديدة')} footer={<Button disabled={!f.title.trim()} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        <Field label={tx('عنوان الوحدة')} required><Input maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('الصف')} required><Select value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })} options={levels.map((l) => ({ value: l.id, label: l.name }))} /></Field>
          <Field label={tx('الفصل')} required><Select value={f.termNo} onChange={(e) => setF({ ...f, termNo: e.target.value })} options={[1, 2, 3, 4].map((n) => ({ value: String(n), label: tx('الفصل {0}', n) }))} /></Field>
          {c.narrationId && <Field label={tx('المحور')} required><Select value={f.track} onChange={(e) => setF({ ...f, track: e.target.value })} options={Object.entries(QURAN_TRACKS).map(([value, label]) => ({ value, label }))} /></Field>}
        </div>
        <Field label={tx('الوصف')}><Textarea maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={tx('الأهداف')} hint={tx('هدف في كل سطر')}><Textarea rows={4} value={f.objectives} onChange={(e) => setF({ ...f, objectives: e.target.value })} /></Field>
        <Checkbox label={tx('الوحدة ظاهرة للأهل')} checked={f.isVisible} onChange={(v) => setF({ ...f, isVisible: v })} />
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ المراحل والصفوف

function Stages() {
  const fb = useAction();
  const q = useStages();
  const [stage, setStage] = useState<Stage | 'new' | null>(null);
  const [level, setLevel] = useState<{ l: Level | null; stageId: string } | null>(null);
  return (
    <DataState {...q}>
      {(stages) => {
        const levels = stages.flatMap((s) => s.levels);
        const order = (kind: 'stages' | 'levels', ids: string[]) => fb.run(() => api.post('/curriculum/reorder', { kind, ids }), tx('تم حفظ الترتيب'), q.reload);
        const del = async (url: string, name: string) => (await fb.confirm({ title: tx('حذف «{0}»', name), message: tx('لا يُحذف ما هو مرتبط بدروس أو طلاب. يمكنك إيقافه بدلاً من ذلك.'), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(url), tx('تم الحذف'), q.reload);
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">{tx('العمر نقطة بداية وليس حداً: صف كل طفل مستقل في كل مادة.')}</p><Button onClick={() => setStage('new')}><Plus className="h-4 w-4" /> {tx('مرحلة جديدة')}</Button></div>
            {stages.map((s, i) => (
              <Card
                key={s.id}
                title={<span className="flex flex-wrap items-center gap-2">{s.name} <span className="text-sm font-normal text-slate-600">{tx('من {0} إلى {1} سنة', s.minAge, s.maxAge)}</span>{!s.isActive && <Badge color="red">{tx('متوقفة')}</Badge>}</span>}
                actions={
                  <>
                    <Button size="sm" variant="secondary" onClick={() => setLevel({ l: null, stageId: s.id })}><Plus className="h-3.5 w-3.5" /> {tx('صف')}</Button>
                    <Button size="sm" variant="ghost" aria-label={tx('تعديل المرحلة')} onClick={() => setStage(s)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={!i} onClick={() => order('stages', move(stages, i, -1).map((x) => x.id))}><ArrowUp className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={i === stages.length - 1} onClick={() => order('stages', move(stages, i, 1).map((x) => x.id))}><ArrowDown className="h-3.5 w-3.5" /></Button>
                    <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف المرحلة')} onClick={() => del(`/curriculum/stages/${s.id}`, s.name)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </>
                }
              >
                {s.description && <p className="mb-3 text-sm text-slate-700">{s.description}</p>}
                <ul className="divide-y divide-slate-100">
                  {s.levels.map((l) => {
                    const at = levels.findIndex((x) => x.id === l.id);
                    return (
                      <li key={l.id} className="flex items-center justify-between gap-2 py-2">
                        <span>{l.name} <span className="text-sm text-slate-600">{tx('عمر {0}', l.age)}</span> {!l.isActive ? <Badge color="red">{tx('متوقف')}</Badge> : l.isOpen ? <Badge color="green">{tx('مفتوح للتسجيل')}</Badge> : <Badge>{tx('غير مفتوح')}</Badge>}</span>
                        <span className="flex">
                          <Button size="sm" variant="ghost" aria-label={tx('تعديل الصف')} onClick={() => setLevel({ l, stageId: s.id })}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" aria-label={tx('إلى الأعلى')} disabled={!at} onClick={() => order('levels', move(levels, at, -1).map((x) => x.id))}><ArrowUp className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" aria-label={tx('إلى الأسفل')} disabled={at === levels.length - 1} onClick={() => order('levels', move(levels, at, 1).map((x) => x.id))}><ArrowDown className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف الصف')} onClick={() => del(`/curriculum/levels/${l.id}`, l.name)}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            ))}
            {stage && <StageModal s={stage === 'new' ? null : stage} onClose={() => setStage(null)} onSaved={q.reload} />}
            {level && <LevelEditModal {...level} stages={stages} onClose={() => setLevel(null)} onSaved={q.reload} />}
          </div>
        );
      }}
    </DataState>
  );
}

function StageModal({ s, onClose, onSaved }: { s: Stage | null; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ code: s?.code ?? '', name: s?.name ?? '', minAge: String(s?.minAge ?? ''), maxAge: String(s?.maxAge ?? ''), description: s?.description ?? '', goals: (s?.goals ?? []).join('\n'), isActive: s?.isActive ?? true });
  const save = () => {
    const body = { name: f.name, minAge: Number(f.minAge), maxAge: Number(f.maxAge), description: f.description, goals: lines(f.goals), isActive: f.isActive };
    return fb.run(() => (s ? api.patch(`/curriculum/stages/${s.id}`, body) : api.post('/curriculum/stages', { ...body, code: f.code })), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={s ? tx('تعديل المرحلة') : tx('مرحلة جديدة')} footer={<Button disabled={!f.name || !f.minAge || !f.maxAge} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        <Field label={tx('اسم المرحلة')} required><Input maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        {!s && <Field label={tx('الرمز')} required hint={tx('أحرف إنجليزية كبيرة، مثل TEENS')}><Input dir="ltr" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Field>}
        <div className="grid grid-cols-2 gap-4">
          <Field label={tx('من عمر')} required><Input type="number" min={2} max={25} value={f.minAge} onChange={(e) => setF({ ...f, minAge: e.target.value })} /></Field>
          <Field label={tx('إلى عمر')} required><Input type="number" min={2} max={25} value={f.maxAge} onChange={(e) => setF({ ...f, maxAge: e.target.value })} /></Field>
        </div>
        <Field label={tx('الوصف')}><Textarea maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={tx('الأهداف')} hint={tx('هدف في كل سطر')}><Textarea rows={5} value={f.goals} onChange={(e) => setF({ ...f, goals: e.target.value })} /></Field>
        <Checkbox label={tx('مفعّلة')} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
      </div>
    </Modal>
  );
}

function LevelEditModal({ l, stageId, stages, onClose, onSaved }: { l: Level | null; stageId: string; stages: Stage[]; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const [f, setF] = useState({ stageId, name: l?.name ?? '', age: String(l?.age ?? ''), isActive: l?.isActive ?? true, isOpen: l?.isOpen ?? false });
  const body = { ...f, age: Number(f.age) };
  return (
    <Modal open size="sm" onClose={onClose} title={l ? tx('تعديل الصف') : tx('صف جديد')} footer={<Button disabled={!f.name || !f.age} onClick={() => fb.run(() => (l ? api.patch(`/curriculum/levels/${l.id}`, body) : api.post('/curriculum/levels', body)), tx('تم الحفظ'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        <Field label={tx('المرحلة')} required><Select value={f.stageId} onChange={(e) => setF({ ...f, stageId: e.target.value })} options={stages.map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label={tx('اسم الصف')} required><Input maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('العمر التقريبي')} required><Input type="number" min={2} max={25} value={f.age} onChange={(e) => setF({ ...f, age: e.target.value })} /></Field>
        <Checkbox label={tx('مفعّل')} checked={f.isActive} onChange={(v) => setF({ ...f, isActive: v })} />
        <Checkbox label={tx('مفتوح للتسجيل ويظهر في الموقع')} checked={f.isOpen} onChange={(v) => setF({ ...f, isOpen: v })} />
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ التحديات

interface Challenge { id: string; title: string; description: string | null; stageId: string | null; stage: { name: string } | null; targetLessons: number; points: number; startsOn: string; endsOn: string }

function Challenges() {
  const fb = useAction();
  const q = useApi<Challenge[]>('/curriculum/challenges');
  const [edit, setEdit] = useState<Challenge | 'new' | null>(null);
  return (
    <DataState {...q}>
      {(list) => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-slate-600">{tx('هدف هادئ لكل طفل على حدة: عدد من الدروس خلال الأسبوع، بلا مقارنة ولا سباق.')}</p><Button onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('تحدٍّ جديد')}</Button></div>
          {!list.length ? <Empty text={tx('لا تحديات بعد')} /> : (
            <Card padded={false}>
              <ul className="divide-y divide-slate-100">
                {list.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                    <div><p className="font-medium">{c.title}</p><p className="text-sm text-slate-600">{tx('{0} دروس · {1} نقطة', c.targetLessons, c.points)} · {c.stage?.name ?? tx('كل المراحل')} · {fmtDate(c.startsOn)} – {fmtDate(c.endsOn)}</p></div>
                    <span>
                      <Button size="sm" variant="ghost" aria-label={tx('تعديل')} onClick={() => setEdit(c)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" className="text-red-700" aria-label={tx('حذف')} onClick={async () => (await fb.confirm({ title: tx('حذف «{0}»', c.title), message: tx('تبقى النقاط التي كسبها الأطفال.'), danger: true, confirmText: tx('حذف') })) && fb.run(() => api.del(`/curriculum/challenges/${c.id}`), tx('تم الحذف'), q.reload)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {edit && <ChallengeModal c={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={q.reload} />}
        </div>
      )}
    </DataState>
  );
}

function ChallengeModal({ c, onClose, onSaved }: { c: Challenge | null; onClose: () => void; onSaved: () => void }) {
  const fb = useAction();
  const stages = useStages();
  const end = new Date();
  end.setDate(end.getDate() + 6);
  const [f, setF] = useState({ title: c?.title ?? '', description: c?.description ?? '', stageId: c?.stageId ?? '', targetLessons: String(c?.targetLessons ?? 3), points: String(c?.points ?? 20), startsOn: c?.startsOn.slice(0, 10) ?? isoDate(), endsOn: c?.endsOn.slice(0, 10) ?? isoDate(end) });
  const save = () => {
    const body = { ...f, stageId: f.stageId || undefined, targetLessons: Number(f.targetLessons), points: Number(f.points) };
    return fb.run(() => (c ? api.put(`/curriculum/challenges/${c.id}`, body) : api.post('/curriculum/challenges', body)), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={c ? tx('تعديل التحدي') : tx('تحدٍّ جديد')} footer={<Button disabled={!f.title} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2" label={tx('العنوان')} required><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('الوصف')}><Textarea rows={2} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label={tx('المرحلة')}><Select value={f.stageId} placeholder={tx('كل المراحل')} onChange={(e) => setF({ ...f, stageId: e.target.value })} options={(stages.data ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>
        <Field label={tx('عدد الدروس')} required><Input type="number" min={1} max={30} value={f.targetLessons} onChange={(e) => setF({ ...f, targetLessons: e.target.value })} /></Field>
        <Field label={tx('النقاط')} required><Input type="number" min={0} max={200} value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} /></Field>
        <span className="hidden sm:block" />
        <Field label={tx('من تاريخ')} required><Input type="date" value={f.startsOn} onChange={(e) => setF({ ...f, startsOn: e.target.value })} /></Field>
        <Field label={tx('إلى تاريخ')} required><Input type="date" value={f.endsOn} onChange={(e) => setF({ ...f, endsOn: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
