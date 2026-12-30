'use client';
import { useState } from 'react';
import { Award as AwardIcon, Pencil, Plus } from 'lucide-react';
import { tr, tx } from '@/lib/i18n';
import { api, qs } from '@/lib/api';
import { fmtDate, STAGE_LABELS } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { BADGES, SKILLS } from '@/lib/learning';
import { useSession } from '@/lib/session';
import { DesignThumb, stageOptions, Template } from './design-studio';
import { useAction } from './learning/action';
import { StudentPicker } from './pickers';
import { ART, Face, RewardArt, rewardName, rewardText, themeOf, THEMES } from './reward-art';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Modal, Pagination, SearchInput, Select, Table, Td, Th, cn } from './ui';

interface Achievement extends Face { id: string; stage: string | null; rule: string; target: number; subjectId: string | null; curriculumId: string | null; examId: string | null; skill: string | null; startsOn: string | null; endsOn: string | null; isActive: boolean; needsApproval: boolean; maxAwards: number; designIds: string[]; sortOrder: number; _count: { awards: number } }
const RULES: Record<string, string> = {
  LESSONS_ATTENDED: tx('حضور حصص'), HOMEWORK_DONE: tx('تسليم واجبات'), POINTS: tx('جمع نقاط'), LESSONS_MASTERED: tx('إتقان دروس'), CURRICULUM_DONE: tx('إتمام منهاج (٪)'), EXAMS_PASSED: tx('النجاح في اختبارات'),
  SKILL_PERCENT: tx('مستوى مهارة (٪)'), QURAN_MEMORIZED: tx('حفظ مقاطع من القرآن'), CERTIFICATES: tx('الحصول على شهادات'), MANUAL: tx('يمنحه المعلم أو الإدارة'),
};
const KINDS: Record<string, string> = { BADGE: tx('وسام'), MEDAL: tx('ميدالية'), TROPHY: tx('كأس'), ITEM: tx('مقتنى') };
const TIERS: Record<string, string> = { GOLD: tx('ذهبي'), SILVER: tx('فضي'), BRONZE: tx('برونزي') };
const CATEGORIES: Record<string, string> = { LEARNING: tx('إنجاز تعليمي'), PARTICIPATION: tx('مشاركة') };
const STATUS: Record<string, { label: string; color: 'amber' | 'green' | 'gray' | 'red' }> = { PENDING: { label: tx('ينتظر الاعتماد'), color: 'amber' }, GRANTED: { label: tx('ممنوح'), color: 'green' }, REVOKED: { label: tx('مسحوب'), color: 'red' }, REJECTED: { label: tx('مرفوض'), color: 'gray' } };

// ------------------------------------------------------------------ معرض الطالب
interface Gallery {
  student: { id: string; fullName: string }; stage: string; chosenStage?: string | null; points: number; rank: string; nextRank: string | null; nextAt: number | null; certificates: number;
  earned: { id: string; seq: number; stage: string; snapshot: Face; note: string | null; grantedAt: string }[]; badges: { code: string; awardedAt: string }[];
  locked: (Face & { id: string; value: number; next: number; endsOn: string | null })[]; upcoming: (Face & { id: string; startsOn: string })[];
}
/** شكل المعرض لكل عمر: ألوانه وعنوانه */
const LOOK: Record<string, { box: string; title: string; text: string; dark: boolean }> = {
  FOUNDATION: { box: 'bg-gradient-to-br from-[#ffdc6b] via-sun to-[#ffb53c]', title: tx('خزانة مفاجآتي'), text: tx('كل نجمة هنا جمعتها بنفسك!'), dark: false },
  DEVELOPMENT: { box: 'bg-gradient-to-br from-[#4a6bf0] via-brand-700 to-[#1b2fa0]', title: tx('رحلة المستكشف'), text: tx('كل محطة تفتح لك كوكباً جديداً.'), dark: true },
  MASTERY: { box: 'bg-gradient-to-br from-ink via-[#24307a] to-brand-700', title: tx('سجل التميز'), text: tx('ما وصلت إليه بعملك ومثابرتك.'), dark: true },
};
/** قصاصات بألوان الهوية خلف بطاقة المعرض: زينة لا يقرؤها قارئ الشاشة */
export const Party = ({ dark }: { dark?: boolean }) => (
  <svg aria-hidden viewBox="0 0 600 160" preserveAspectRatio="xMidYMin slice" className="absolute inset-x-0 top-0 h-40 w-full">
    <circle cx="20" cy="10" r="58" fill={dark ? '#46c7a5' : '#f2503b'} opacity=".9" /><circle cx="590" cy="150" r="44" fill={dark ? '#f2503b' : '#2b4bd8'} opacity=".9" />
    {([[120, 24, '#ffc93c'], [255, 9, '#ffffff'], [402, 10, '#ffc93c'], [470, 58, '#ffffff'], [530, 24, '#46c7a5'], [150, 110, '#f2503b'], [430, 118, '#46c7a5']] as const).map(([x, y, c], i) => (i % 3 === 0 ? <circle key={i} cx={x} cy={y} r="4.5" fill={!dark && c === '#ffc93c' ? '#2b4bd8' : c} /> : i % 3 === 1 ? <path key={i} d="M0-9L2.2-2.2 9 0 2.2 2.2 0 9-2.2 2.2-9 0-2.2-2.2z" transform={`translate(${x} ${y})`} fill={c} /> : <path key={i} d="M-9 0q4.5-6 9 0t9 0" transform={`translate(${x} ${y})`} fill="none" stroke={c} strokeWidth="3.5" strokeLinecap="round" />))}
  </svg>
);
/** النقاط والرتبة والشهادات في شريط واحد مع الطريق إلى الرتبة التالية */
function Rank({ d }: { d: Gallery }) {
  const part = d.nextAt ? Math.min(100, (d.points / d.nextAt) * 100) : 100;
  return (
    <div className="relative mt-5 grid gap-3 rounded-2xl bg-white p-4 sm:grid-cols-[1fr_auto] sm:items-center">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2"><b className="font-display text-xl text-ink">{tr(d.rank)}</b><span className="tabular text-sm text-slate-700">{d.nextAt ? tx('الرتبة التالية عند {0} نقطة', d.nextAt) : tx('أعلى رتبة')}</span></div>
        <div className="mt-2 h-3.5 overflow-hidden rounded-full bg-brand-50" role="progressbar" aria-label={tx('الرتبة')} aria-valuenow={d.points} aria-valuemin={0} aria-valuemax={d.nextAt ?? d.points}><div className="h-full rounded-full bg-gradient-to-l from-dot to-sun" style={{ width: `${Math.max(part, 3)}%` }} /></div>
      </div>
      <dl className="flex gap-2 text-center">{[[tx('النقاط'), d.points, 'bg-[#fff6da]'], [tx('الإنجازات'), d.earned.length, 'bg-[#ffece8]'], [tx('الشهادات'), d.certificates, 'bg-[#e3faf2]']].map(([k, v, c]) => <div key={k} className={cn('min-w-20 flex-1 rounded-xl px-3 py-2', c as string)}><dd className="tabular font-display text-2xl font-extrabold leading-tight text-ink">{v}</dd><dt className="text-xs text-slate-700">{k}</dt></div>)}</dl>
    </div>
  );
}
export function AchievementGallery({ studentId }: { studentId: string }) {
  const { me, can } = useSession(), q = useApi<Gallery>(`/rewards/students/${studentId}`), [give, setGive] = useState(false), a = useAction();
  const admin = me.role === 'ADMIN' && can('rewards.manage');
  return (
    <DataState {...q}>
      {(d) => {
        const l = LOOK[d.stage] ?? LOOK.DEVELOPMENT;
        return (
          <div className="space-y-5">
            {me.role !== 'PARENT' && can('rewards.award') && (
              <div className="flex flex-wrap items-end gap-3">
                <Button onClick={() => setGive(true)}><AwardIcon className="h-4 w-4" /> {tx('منح إنجاز')}</Button>
                {admin && <Field label={tx('تصميم المكافآت')} className="w-60"><Select value={d.chosenStage ?? ''} onChange={(e) => a.run(() => api.put(`/rewards/students/${studentId}/stage`, { stage: e.target.value || null }), tx('تم الحفظ'), q.reload)} placeholder={tx('حسب عمر الطالب')} options={stageOptions} /></Field>}
              </div>
            )}
            <section className={cn('relative overflow-hidden rounded-3xl p-5 sm:p-7', l.box)}>
              <Party dark={l.dark} />
              <div className="relative flex items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/harf/nuqta.svg" alt="" className="h-16 w-16 shrink-0 rounded-full border-4 border-white shadow-md sm:h-20 sm:w-20" />
                <div className="min-w-0"><h2 className={cn('font-display text-2xl font-extrabold sm:text-3xl', l.dark ? 'text-white' : 'text-ink')}>{l.title}</h2><p className={l.dark ? 'text-white/90' : 'text-ink'}>{l.text}</p></div>
              </div>
              <Rank d={d} />
              {!d.earned.length ? <p className="relative mt-5 rounded-2xl bg-white p-5 font-medium text-ink">{tx('أول إنجاز قريب. انظر إلى ما يمكنك تحقيقه الآن.')}</p> : (
                <ul className="relative mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-5">
                  {d.earned.map((e) => <li key={e.id} className="flex flex-col items-center rounded-3xl bg-white p-3 pb-4 text-center shadow-sm sm:p-4"><RewardArt {...e.snapshot} stage={e.stage} size={124} title={rewardName(e.snapshot)} /><b className="mt-2 block font-display text-lg leading-tight text-ink">{rewardName(e.snapshot)}{e.seq > 1 && <span dir="ltr"> ×{e.seq}</span>}</b><span className="mt-1 block text-sm text-slate-700">{e.note || rewardText(e.snapshot)}</span><span className="mt-auto block pt-2 text-xs text-slate-600">{CATEGORIES[e.snapshot.category]} · {fmtDate(e.grantedAt)}</span></li>)}
                </ul>
              )}
            </section>
            {!!d.locked.length && (
              <Card title={tx('الإنجازات القادمة')}>
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {/* الأقرب إلى التحقق أولاً */}
                  {[...d.locked].sort((x, y) => y.value / y.next - x.value / x.next).map((x) => {
                    const t = THEMES[themeOf(x.icon)];
                    return (
                      <li key={x.id} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: t.secondary }}><div className="shrink-0"><RewardArt {...x} stage={d.stage} size={78} locked title={rewardName(x)} /></div>
                        <div className="min-w-0 flex-1"><b className="text-sm text-ink">{rewardName(x)}</b><p className="text-xs text-slate-700">{rewardText(x)}</p><div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white" role="progressbar" aria-label={rewardName(x)} aria-valuenow={x.value} aria-valuemin={0} aria-valuemax={x.next}><div className="h-full rounded-full" style={{ width: `${Math.min(100, (x.value / x.next) * 100)}%`, background: t.primary }} /></div><span className="tabular mt-1 block text-xs font-medium text-slate-700">{tx('{0} من {1}', x.value, x.next)}{x.endsOn && ` · ${tx('حتى {0}', fmtDate(x.endsOn))}`}</span></div>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
            {!!d.upcoming.length && <Card title={tx('تبدأ قريباً')}><ul className="space-y-1.5 text-sm">{d.upcoming.map((x) => <li key={x.id}><b>{rewardName(x)}</b> · {rewardText(x)} · {fmtDate(x.startsOn)}</li>)}</ul></Card>}
            {!!d.badges.length && <Card title={tx('أوسمة التعلم')}><ul className="flex flex-wrap gap-3 text-sm">{d.badges.filter((b) => BADGES[b.code]).map((b) => <li key={b.code} title={BADGES[b.code].hint} className="rounded-full bg-slate-100 px-3 py-1.5">{BADGES[b.code].icon} {BADGES[b.code].name}</li>)}</ul></Card>}
            {give && <Give students={[{ id: studentId, fullName: d.student.fullName }]} onClose={() => setGive(false)} onDone={q.reload} />}
          </div>
        );
      }}
    </DataState>
  );
}

/** منح يدوي: المعلم من الإنجازات اليدوية لطلابه، والإدارة من كلها */
export function Give({ students: first = [], achievementId = '', onClose, onDone }: { students?: { id: string; fullName: string }[]; achievementId?: string; onClose: () => void; onDone: () => void }) {
  const { me } = useSession(), q = useApi<Achievement[]>('/rewards'), a = useAction(), [id, setId] = useState(achievementId), [students, setStudents] = useState(first), [note, setNote] = useState('');
  const list = (q.data ?? []).filter((x) => x.isActive && (me.role === 'ADMIN' || x.rule === 'MANUAL')), cur = list.find((x) => x.id === id);
  return (
    <Modal open onClose={onClose} title={tx('منح إنجاز')} footer={<><Button disabled={!id || !students.length} onClick={() => a.run(() => api.post('/rewards/awards', { achievementId: id, studentIds: students.map((s) => s.id), ...(note.trim() ? { note } : {}) }), cur?.needsApproval ? tx('أُرسل الإنجاز إلى الإدارة للاعتماد') : tx('مُنح الإنجاز'), () => { onDone(); onClose(); })}>{tx('منح')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <DataState {...q}>
        {() => !list.length ? <Empty text={me.role === 'ADMIN' ? tx('شغّل إنجازاً أولاً من تبويب الإنجازات') : tx('لم تُفعّل الإدارة إنجازات يمنحها المعلم بعد')} /> : (
          <div className="space-y-4">
            <Field label={tx('الإنجاز')} required><Select value={id} onChange={(e) => setId(e.target.value)} placeholder={tx('اختر')} options={list.map((x) => ({ value: x.id, label: rewardName(x) }))} /></Field>
            {cur && <div className="flex items-center gap-3"><RewardArt {...cur} stage={cur.stage ?? 'DEVELOPMENT'} size={84} title={rewardName(cur)} /><p className="text-sm text-slate-600">{rewardText(cur)}</p></div>}
            {!first.length && <Field label={tx('الطلاب')} required><StudentPicker exclude={students.map((s) => s.id)} onPick={(s) => setStudents([...students, { id: s.id, fullName: s.fullName }])} /></Field>}
            <div className="flex flex-wrap gap-2">{students.map((s) => <Badge key={s.id} color="blue">{s.fullName}{!first.length && <button type="button" className="ms-1.5 font-bold" aria-label={tx('إزالة {0}', s.fullName)} onClick={() => setStudents(students.filter((x) => x.id !== s.id))}>×</button>}</Badge>)}</div>
            <Field label={tx('كلمة للطالب')} hint={tx('تظهر مع الإنجاز لولي الأمر')}><Input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          </div>
        )}
      </DataState>
    </Modal>
  );
}

// ------------------------------------------------------------------ الإدارة
export function AchievementsAdmin() {
  const q = useApi<Achievement[]>('/rewards'), a = useAction(), [edit, setEdit] = useState<Achievement | 'new' | null>(null), [stage, setStage] = useState(''), [rule, setRule] = useState('');
  const toggle = (x: Achievement) => a.run(() => api.put(`/rewards/${x.id}`, { ...body(x), isActive: !x.isActive }), x.isActive ? tx('أُوقف الإنجاز') : tx('فُعّل الإنجاز'), q.reload);
  return (
    <Card padded={false} title={tx('الإنجازات')} actions={<div className="flex flex-wrap gap-2"><Button size="sm" variant="secondary" onClick={() => a.run(async () => a.success((await api.post<{ message: string }>('/rewards/suggested')).message), tx('راجع المقترحة ثم فعّل ما يناسبك'), q.reload)}>{tx('إضافة المجموعة المقترحة')}</Button><Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('إنجاز جديد')}</Button></div>}>
      <div className="flex flex-wrap gap-3 p-4"><Select aria-label={tx('العمر')} className="!w-48" value={stage} onChange={(e) => setStage(e.target.value)} placeholder={tx('كل الأعمار')} options={stageOptions} /><Select aria-label={tx('الشرط')} className="!w-56" value={rule} onChange={(e) => setRule(e.target.value)} placeholder={tx('كل الشروط')} options={Object.entries(RULES).map(([value, label]) => ({ value, label }))} /></div>
      <DataState {...q}>
        {(all) => {
          const rows = all.filter((x) => (!stage || !x.stage || x.stage === stage) && (!rule || x.rule === rule));
          return !rows.length ? <Empty text={tx('لا إنجازات بعد. أضف المجموعة المقترحة ثم عدّلها كما تشاء.')} /> : (
            <ul className="grid gap-4 p-4 pt-0 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {rows.map((x) => {
                const t = THEMES[themeOf(x.icon)];
                return (
                  <li key={x.id} className={cn('flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white', !x.isActive && 'opacity-75')}>
                    <div className="relative grid place-items-center py-4" style={{ background: `radial-gradient(circle at 50% 42%, #ffffff 0 34%, ${t.secondary} 34% 100%)` }}><RewardArt {...x} stage={x.stage ?? 'DEVELOPMENT'} size={128} title={rewardName(x)} /><span className="absolute start-3 top-3"><Badge color={x.isActive ? 'green' : 'gray'}>{x.isActive ? tx('فعّال') : tx('متوقف')}</Badge></span></div>
                    <div className="flex-1 px-4 pt-3 text-sm"><b className="font-display text-lg text-ink">{rewardName(x)}</b><p className="text-slate-700">{x.rule === 'MANUAL' ? RULES.MANUAL : `${RULES[x.rule]}: ${x.target}`} · {KINDS[x.kind]}{x.tier && ` ${TIERS[x.tier]}`}</p><p className="mt-0.5 text-xs text-slate-600">{CATEGORIES[x.category]} · {x.stage ? STAGE_LABELS[x.stage] : tx('كل الأعمار')} · {tx('مُنح {0} مرة', x._count.awards)}</p>{x.needsApproval && <div className="mt-1.5"><Badge color="amber">{tx('باعتماد الإدارة')}</Badge></div>}</div>
                    <div className="flex flex-wrap gap-1 p-3"><Button size="sm" variant="secondary" onClick={() => toggle(x)}>{x.isActive ? tx('إيقاف') : tx('تفعيل')}</Button><Button size="sm" variant="ghost" onClick={() => setEdit(x)}><Pencil className="h-4 w-4" /> {tx('تعديل')}</Button>{!x._count.awards && <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => { if (await a.confirm({ title: tx('حذف الإنجاز'), message: rewardName(x), danger: true })) a.run(() => api.del(`/rewards/${x.id}`), tx('تم الحذف'), q.reload); }}>{tx('حذف')}</Button>}</div>
                  </li>
                );
              })}
            </ul>
          );
        }}
      </DataState>
      {edit && <AchievementForm x={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
    </Card>
  );
}
const KEYS = ['kind', 'tier', 'nameAr', 'nameEn', 'descriptionAr', 'descriptionEn', 'icon', 'category', 'stage', 'rule', 'target', 'subjectId', 'curriculumId', 'examId', 'skill', 'startsOn', 'endsOn', 'isActive', 'needsApproval', 'maxAwards', 'designIds', 'sortOrder'] as const;
const body = (x: Partial<Achievement>) => Object.fromEntries(KEYS.map((k) => [k, x[k]])) as Partial<Achievement>;

function AchievementForm({ x, onClose, onSaved }: { x: Achievement | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction();
  const [f, setF] = useState<Partial<Achievement>>(x ? body(x) : { kind: 'BADGE', tier: null, nameAr: '', nameEn: '', descriptionAr: '', descriptionEn: '', icon: 'star', category: 'PARTICIPATION', stage: null, rule: 'LESSONS_MASTERED', target: 5, subjectId: null, curriculumId: null, examId: null, skill: null, startsOn: null, endsOn: null, isActive: false, needsApproval: false, maxAwards: 1, designIds: [], sortOrder: 0 });
  const subjects = useApi<{ id: string; name: string }[]>('/subjects'), curricula = useApi<{ id: string; name: string }[]>(f.rule === 'CURRICULUM_DONE' || f.rule === 'LESSONS_MASTERED' ? '/curriculum/curricula' : null), exams = useApi<{ id: string; title: string }[]>(f.rule === 'EXAMS_PASSED' ? '/exams' : null);
  const designs = useApi<Template[]>('/designs?kind=REWARD&status=PUBLISHED'), set = (o: Partial<Achievement>) => setF({ ...f, ...o }), metal = f.kind === 'MEDAL' || f.kind === 'TROPHY', percent = f.rule === 'CURRICULUM_DONE' || f.rule === 'SKILL_PERCENT';
  const save = () => { const b = { ...f, tier: metal ? f.tier : null, maxAwards: percent ? 1 : f.maxAwards, target: f.rule === 'MANUAL' ? 1 : f.target }; return a.run(() => (x ? api.put(`/rewards/${x.id}`, b) : api.post('/rewards', b)), tx('تم الحفظ'), onSaved); };
  return (
    <Modal open size="xl" onClose={onClose} title={x ? tx('تعديل الإنجاز') : tx('إنجاز جديد')} footer={<><Button disabled={!f.nameAr?.trim() || !f.nameEn?.trim()} onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Field label={tx('الاسم بالعربية')} required><Input dir="rtl" maxLength={80} value={f.nameAr} onChange={(e) => set({ nameAr: e.target.value })} /></Field><Field label={tx('الاسم بالإنجليزية')} required><Input dir="ltr" maxLength={80} value={f.nameEn} onChange={(e) => set({ nameEn: e.target.value })} /></Field>
          <Field label={tx('الوصف بالعربية')}><Input dir="rtl" maxLength={200} value={f.descriptionAr} onChange={(e) => set({ descriptionAr: e.target.value })} /></Field><Field label={tx('الوصف بالإنجليزية')}><Input dir="ltr" maxLength={200} value={f.descriptionEn} onChange={(e) => set({ descriptionEn: e.target.value })} /></Field>
          <Field label={tx('النوع')}><Select value={f.kind} onChange={(e) => set({ kind: e.target.value, tier: ['MEDAL', 'TROPHY'].includes(e.target.value) ? (f.tier ?? 'BRONZE') : null })} options={Object.entries(KINDS).map(([value, label]) => ({ value, label }))} /></Field>
          {metal ? <Field label={tx('الدرجة')}><Select value={f.tier ?? 'BRONZE'} onChange={(e) => set({ tier: e.target.value })} options={Object.entries(TIERS).map(([value, label]) => ({ value, label }))} /></Field> : <div />}
          <Field label={tx('الشرط')} hint={x?._count.awards ? tx('مُنح لطلاب، فلا يتغير شرطه') : undefined}><Select disabled={!!x?._count.awards} value={f.rule} onChange={(e) => set({ rule: e.target.value })} options={Object.entries(RULES).map(([value, label]) => ({ value, label }))} /></Field>
          {f.rule === 'MANUAL' ? <Field label={tx('الفئة')}><Select value={f.category} onChange={(e) => set({ category: e.target.value })} options={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label }))} /></Field> : <Field label={percent ? tx('النسبة المطلوبة') : tx('العدد المطلوب')}><Input type="number" min={1} max={percent ? 100 : 100000} value={f.target} onChange={(e) => set({ target: Number(e.target.value) })} /></Field>}
          {['LESSONS_ATTENDED', 'HOMEWORK_DONE', 'LESSONS_MASTERED', 'EXAMS_PASSED', 'SKILL_PERCENT'].includes(f.rule!) && <Field label={tx('المادة')}><Select value={f.subjectId ?? ''} onChange={(e) => set({ subjectId: e.target.value || null })} placeholder={tx('كل المواد')} options={(subjects.data ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>}
          {['CURRICULUM_DONE', 'LESSONS_MASTERED'].includes(f.rule!) && <Field label={tx('المنهاج')} required={f.rule === 'CURRICULUM_DONE'}><Select value={f.curriculumId ?? ''} onChange={(e) => set({ curriculumId: e.target.value || null })} placeholder={f.rule === 'CURRICULUM_DONE' ? tx('اختر') : tx('كل المناهج')} options={(curricula.data ?? []).map((s) => ({ value: s.id, label: s.name }))} /></Field>}
          {f.rule === 'EXAMS_PASSED' && <Field label={tx('الاختبار')}><Select value={f.examId ?? ''} onChange={(e) => set({ examId: e.target.value || null })} placeholder={tx('أي اختبار')} options={(exams.data ?? []).map((s) => ({ value: s.id, label: s.title }))} /></Field>}
          {f.rule === 'SKILL_PERCENT' && <Field label={tx('المهارة')} required><Select value={f.skill ?? ''} onChange={(e) => set({ skill: e.target.value || null })} placeholder={tx('اختر')} options={Object.entries(SKILLS).map(([value, label]) => ({ value, label }))} /></Field>}
          <Field label={tx('العمر')}><Select value={f.stage ?? ''} onChange={(e) => set({ stage: e.target.value || null })} placeholder={tx('كل الأعمار')} options={stageOptions} /></Field>
          {!percent && <Field label={tx('أكثر مرات المنح للطالب')}><Input type="number" min={1} max={100} value={f.maxAwards} onChange={(e) => set({ maxAwards: Number(e.target.value) })} /></Field>}
          <Field label={tx('يبدأ في')}><Input type="date" value={f.startsOn?.slice(0, 10) ?? ''} onChange={(e) => set({ startsOn: e.target.value || null })} /></Field><Field label={tx('ينتهي في')}><Input type="date" value={f.endsOn?.slice(0, 10) ?? ''} onChange={(e) => set({ endsOn: e.target.value || null })} /></Field>
          <div className="space-y-2 sm:col-span-2"><Checkbox label={tx('فعّال: يبدأ منحه للطلاب')} checked={!!f.isActive} onChange={(isActive) => set({ isActive })} /><br /><Checkbox label={tx('لا يُمنح إلا بعد اعتماد الإدارة')} checked={!!f.needsApproval} onChange={(needsApproval) => set({ needsApproval })} /></div>
        </div>
        <div className="space-y-4">
          <div className="grid place-items-center rounded-2xl bg-brand-50 p-4"><RewardArt kind={f.kind!} tier={f.tier ?? null} icon={f.icon!} stage={f.stage ?? 'DEVELOPMENT'} design={designs.data?.find((d) => f.designIds?.includes(d.id))?.design as Face['design']} size={150} title={f.nameAr || tx('المعاينة')} /></div>
          <Field label={tx('الرسم')}><Select value={f.icon} onChange={(e) => set({ icon: e.target.value })} options={Object.entries(ART).map(([value, r]) => ({ value, label: r.label }))} /></Field>
          <div><div className="mb-1 text-sm font-medium text-slate-700">{tx('تصاميم من الاستوديو')}</div><p className="mb-2 text-xs text-slate-500">{tx('اختر تصميماً لكل عمر. وبلا اختيار يُستعمل التصميم الأساسي للعمر.')}</p><div className="grid grid-cols-3 gap-2">{(designs.data ?? []).map((t) => <button key={t.id} type="button" title={t.name} aria-pressed={f.designIds?.includes(t.id)} onClick={() => set({ designIds: f.designIds?.includes(t.id) ? f.designIds.filter((i) => i !== t.id) : [...(f.designIds ?? []), t.id].slice(0, 12) })} className={cn('overflow-hidden rounded-lg border p-1', f.designIds?.includes(t.id) ? 'border-brand-700 bg-brand-50' : 'border-slate-200')}><DesignThumb t={t} /></button>)}</div></div>
        </div>
      </div>
    </Modal>
  );
}

export function AwardsAdmin() {
  const [status, setStatus] = useState('PENDING'), [search, setSearch] = useState(''), [page, setPage] = useState(1), [give, setGive] = useState(false), a = useAction();
  const q = useApi<{ items: { id: string; status: string; stage: string; snapshot: Face; note: string | null; automatic: boolean; createdAt: string; revokeReason: string | null; student: { id: string; fullName: string } }[]; total: number; page: number; pageSize: number }>(`/rewards/awards${qs({ status, page, search: useDebounced(search) })}`);
  return (
    <Card padded={false} title={tx('المنح والاعتماد')} actions={<Button size="sm" onClick={() => setGive(true)}><AwardIcon className="h-4 w-4" /> {tx('منح إنجاز')}</Button>}>
      <div className="flex flex-wrap gap-3 p-4"><SearchInput className="w-64" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('اسم الطالب')} /><Select aria-label={tx('الحالة')} className="!w-48" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} /></div>
      <DataState {...q}>
        {(d) => !d.items.length ? <Empty text={status === 'PENDING' ? tx('لا إنجاز ينتظر الاعتماد') : tx('لا توجد نتائج')} /> : (
          <>
            <Table>
              <thead><tr><Th>{tx('الإنجاز')}</Th><Th>{tx('الطالب')}</Th><Th>{tx('التاريخ')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
              <tbody>{d.items.map((x) => (
                <tr key={x.id}>
                  <Td><span className="flex items-center gap-3"><RewardArt {...x.snapshot} stage={x.stage} size={44} title={rewardName(x.snapshot)} /><span><b className="font-medium">{rewardName(x.snapshot)}</b><span className="block text-xs text-slate-500">{x.automatic ? tx('تلقائي') : tx('يدوي')}{x.note && ` · ${x.note}`}</span></span></span></Td>
                  <Td>{x.student.fullName}</Td><Td>{fmtDate(x.createdAt)}</Td><Td><Badge color={STATUS[x.status].color}>{STATUS[x.status].label}</Badge>{x.revokeReason && <div className="text-xs text-slate-500">{x.revokeReason}</div>}</Td>
                  <Td><div className="flex gap-1">{x.status === 'PENDING' && <><Button size="sm" onClick={() => a.run(() => api.post(`/rewards/awards/${x.id}/decide`, { approve: true }), tx('اعتُمد الإنجاز'), q.reload)}>{tx('اعتماد')}</Button><Button size="sm" variant="ghost" onClick={async () => { if (await a.confirm({ title: tx('رفض الإنجاز'), message: tx('رفض «{0}» للطالب {1}؟', rewardName(x.snapshot), x.student.fullName), danger: true, confirmText: tx('رفض') })) a.run(() => api.post(`/rewards/awards/${x.id}/decide`, { approve: false }), tx('رُفض الإنجاز'), q.reload); }}>{tx('رفض')}</Button></>}{x.status === 'GRANTED' && <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => { const r = await a.confirm({ title: tx('سحب الإنجاز'), message: tx('يختفي من معرض الطالب ويبقى في السجل.'), danger: true, reason: { label: tx('السبب'), minLength: 3 } }); if (r) a.run(() => api.post(`/rewards/awards/${x.id}/revoke`, { reason: r.reason }), tx('سُحب الإنجاز وبقي في السجل'), q.reload); }}>{tx('سحب')}</Button>}</div></Td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination {...d} onChange={setPage} />
          </>
        )}
      </DataState>
      {give && <Give onClose={() => setGive(false)} onDone={q.reload} />}
    </Card>
  );
}
