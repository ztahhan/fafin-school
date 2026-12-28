'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Filter, Repeat, User, Users, Video } from 'lucide-react';
import { qs } from '@/lib/api';
import { DAY_NAMES, isoDate } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { dayTitle, JoinLesson, kindLabel, Lesson, LessonState, lessonTitle, parseDay, shift, STATE, stateLabel, time, Times, Week } from './lessons';
import { sectionLabel, StudentPicker, useSections } from './pickers';
import { useTeacherOptions } from './section-form';
import { Badge, Button, Card, cn, DataState, Empty, SearchInput, Select } from './ui';

type View = 'day' | 'week' | 'month' | 'agenda';
const VIEWS: { value: View; label: string }[] = [{ value: 'day', label: tx('يوم') }, { value: 'week', label: tx('أسبوع') }, { value: 'month', label: tx('شهر') }, { value: 'agenda', label: tx('قائمة') }];
const AGENDA_DAYS = 30;
/** يبقى بعد فتح حصة والعودة منها */
let last: { view: View; day: string } | null = null;

const weekOf = (iso: string) => shift(iso, -parseDay(iso).getDay());
const monthOf = (iso: string) => `${iso.slice(0, 7)}-01`;
const dayOf = (l: Lesson) => isoDate(new Date(l.startsAt));
const range = (view: View, day: string): [string, number] => (view === 'day' ? [day, 1] : view === 'week' ? [weekOf(day), 7] : view === 'month' ? [weekOf(monthOf(day)), 42] : [day, AGENDA_DAYS]);
const step = (view: View, day: string, n: number) => {
  if (view !== 'month') return shift(day, n * (view === 'day' ? 1 : view === 'week' ? 7 : AGENDA_DAYS));
  const d = parseDay(monthOf(day));
  return isoDate(new Date(d.getFullYear(), d.getMonth() + n, 1));
};

interface Props { filter?: { studentId?: string }; actions?: (reload: () => void, week: Week, day: string) => React.ReactNode }

/** تقويم الحصص للأدوار الثلاثة. الخادم يحصر ما يراه كل مستخدم */
export function LessonCalendar({ filter, actions }: Props) {
  const { me, base } = useSession(), admin = me.role === 'ADMIN', parent = me.role === 'PARENT';
  const [view, setView] = useState<View>(last?.view ?? 'week');
  const [day, setDay] = useState(last?.day ?? isoDate());
  useEffect(() => { last = { view, day }; }, [view, day]);
  const [text, setText] = useState('');
  const [f, setF] = useState({ state: '', sectionId: '', teacherId: '', guardianId: '', subjectId: '', stage: '', kind: '' });
  const [student, setStudent] = useState<{ id: string; fullName: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [from, count] = range(view, day), q = useDebounced(text.trim());
  // يوم زائد من كل طرف: تاريخ الحصة بتوقيت المنصة قد يقع في يوم مجاور على جهاز المستخدم
  const data = useApi<Week>(`/schedule${qs({ from: shift(from, -1), to: shift(from, count), ...f, q, studentId: filter?.studentId ?? student?.id })}`);
  const days = useMemo(() => Array.from({ length: count }, (_, i) => shift(from, i)), [from, count]);
  const active = Object.values(f).filter(Boolean).length + (student ? 1 : 0);
  const label = view === 'day' ? dayTitle(parseDay(day)) : view === 'month' ? dayTitle(parseDay(monthOf(day)), { month: 'long', year: 'numeric' }) : `${dayTitle(parseDay(from), { day: 'numeric', month: 'long' })} – ${dayTitle(parseDay(shift(from, count - 1)), { day: 'numeric', month: 'long', year: 'numeric' })}`;
  const goDay = (d: string) => { setDay(d); setView('day'); };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={tx('طريقة العرض')} className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
          {VIEWS.map((v) => <button key={v.value} type="button" aria-pressed={view === v.value} onClick={() => setView(v.value)} className={cn('rounded-md px-3 py-1.5 text-sm font-medium', view === v.value ? 'bg-brand-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>{v.label}</button>)}
        </div>
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="sm" aria-label={tx('السابق')} onClick={() => setDay(step(view, day, -1))}><ChevronRight className="h-4 w-4 ltr:rotate-180" /></Button>
          <Button variant="secondary" size="sm" onClick={() => setDay(isoDate())}>{tx('اليوم')}</Button>
          <Button variant="secondary" size="sm" aria-label={tx('التالي')} onClick={() => setDay(step(view, day, 1))}><ChevronLeft className="h-4 w-4 ltr:rotate-180" /></Button>
        </div>
        <span className="text-sm font-semibold text-slate-700" aria-live="polite">{label}</span>
        <div className="ms-auto flex flex-wrap gap-2">{data.data && actions?.(data.reload, data.data, day)}</div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-64" value={text} onChange={setText} placeholder={parent ? tx('ابحث باسم المادة أو المعلم…') : tx('ابحث باسم المادة أو الطالب أو المعلم…')} />
        <Button variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}><Filter className="h-4 w-4" /> {tx('تصفية')}{active > 0 && <Badge color="brand">{active}</Badge>}</Button>
        {active > 0 && <Button variant="ghost" size="sm" onClick={() => { setF({ state: '', sectionId: '', teacherId: '', guardianId: '', subjectId: '', stage: '', kind: '' }); setStudent(null); }}>{tx('مسح التصفية')}</Button>}
      </div>
      {open && (
        <div className="mb-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-3">
          <Select aria-label={tx('الحالة')} value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })} placeholder={tx('كل الحالات')} options={Object.entries(STATE).filter(([value]) => !parent || !STAFF_STATES.includes(value)).map(([value, s]) => ({ value, label: s.label }))} />
          <Select aria-label={tx('نوع الحصة')} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} placeholder={tx('كل أنواع الحصص')} options={[{ value: 'CLASS', label: tx('المستوى كله') }, { value: 'GROUP', label: tx('مجموعة مختارة') }, { value: 'INDIVIDUAL', label: tx('فردية') }]} />
          {!parent && <SectionFilters f={f} set={(p) => setF({ ...f, ...p })} admin={admin} />}
          {admin && <AdminFilters f={f} set={(p) => setF({ ...f, ...p })} />}
          {!parent && (student ? <button type="button" onClick={() => setStudent(null)} className="rounded-lg border border-brand-600 bg-brand-50 px-3 py-2 text-start text-sm">{tx('الطالب: {0}', student.fullName)} ✕</button> : <StudentPicker onPick={setStudent} />)}
        </div>
      )}
      <DataState {...data}>
        {(d) => {
          const shown = d.items.filter((l) => { const x = dayOf(l); return x >= from && x < shift(from, count); });
          const props = { items: shown, days, base, parent, onDay: goDay };
          return (
            <div className={cn('transition-opacity', data.loading && 'opacity-60')} aria-busy={data.loading}>
              {view === 'month' ? <Month {...props} month={day.slice(0, 7)} /> : view === 'agenda' ? <Agenda {...props} tz={d.timezone} until={d.until} /> : (
                <>
                  <div className={cn(view === 'week' && 'max-lg:hidden')}><TimeGrid {...props} /></div>
                  {view === 'week' && <div className="lg:hidden"><Agenda {...props} tz={d.timezone} until={d.until} /></div>}
                </>
              )}
              <Legend parent={parent} />
            </div>
          );
        }}
      </DataState>
    </div>
  );
}

type FilterState = { sectionId: string; teacherId: string; guardianId: string; subjectId: string; stage: string };
function SectionFilters({ f, set, admin }: { f: FilterState; set: (p: Partial<FilterState>) => void; admin: boolean }) {
  const { data } = useSections();
  const rows = (data ?? []).filter((s) => !f.stage || s.gradeLevel.stage === f.stage);
  const stages = [...new Map((data ?? []).map((s) => [s.gradeLevel.stage, s.gradeLevel.name.split(' — ')[0]])).entries()];
  return (
    <>
      {admin && <Select aria-label={tx('المرحلة')} value={f.stage} onChange={(e) => set({ stage: e.target.value, sectionId: '' })} placeholder={tx('كل المراحل')} options={stages.map(([value, label]) => ({ value, label }))} />}
      <Select aria-label={tx('المستوى')} value={f.sectionId} onChange={(e) => set({ sectionId: e.target.value })} placeholder={tx('كل المستويات')} options={rows.map((s) => ({ value: s.id, label: sectionLabel(s) }))} />
    </>
  );
}
function AdminFilters({ f, set }: { f: FilterState; set: (p: Partial<FilterState>) => void }) {
  const { can } = useSession();
  const teachers = useTeacherOptions();
  const subjects = useApi<{ id: string; name: string }[]>('/subjects');
  const parents = useApi<{ items: { id: string; user: { fullName: string } }[] }>(can('guardians.view') ? '/guardians?pageSize=200' : null);
  return (
    <>
      <Select aria-label={tx('المعلم')} value={f.teacherId} onChange={(e) => set({ teacherId: e.target.value })} placeholder={tx('كل المعلمين')} options={teachers} />
      <Select aria-label={tx('المادة')} value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value })} placeholder={tx('كل المواد')} options={(subjects.data ?? []).map((s) => ({ value: s.id, label: s.name }))} />
      <Select aria-label={tx('ولي الأمر')} value={f.guardianId} onChange={(e) => set({ guardianId: e.target.value })} placeholder={tx('كل أولياء الأمور')} options={(parents.data?.items ?? []).map((g) => ({ value: g.id, label: g.user.fullName }))} />
    </>
  );
}

/** حالات تعني الموظفين وحدهم، ولا يرسلها الخادم إلى ولي الأمر */
const STAFF_STATES = ['REPLACEMENT_PENDING', 'ZOOM_FAILED'];
function Legend({ parent }: { parent: boolean }) {
  return <div className="no-print mt-4 flex flex-wrap gap-2" aria-label={tx('ألوان الحالات')}>{(Object.keys(STATE) as LessonState[]).filter((s) => !parent || !STAFF_STATES.includes(s)).map((s) => <span key={s} className={cn('rounded border-s-4 px-2 py-0.5 text-xs', STATE[s].box)}>{STATE[s].label}</span>)}</div>;
}

interface ViewProps { items: Lesson[]; days: string[]; base: string; parent: boolean; onDay: (d: string) => void }
const sub = (l: Lesson, parent: boolean) => (parent || l.kind === 'CLASS' ? (parent ? l.teacher.fullName : sectionLabel(l.section)) : l.students.map((s) => s.fullName).join(tx('، ')));
const aria = (l: Lesson, parent: boolean) => [lessonTitle(l), dayTitle(new Date(l.startsAt)), time(l.startsAt), stateLabel(l, parent)].join(tx('، '));

const HOUR = 60;
const minutesInto = (day: string, v: string) => (+new Date(v) - +parseDay(day)) / 60_000;
/** الحصص المتداخلة تُعرض متجاورة: lane رقم العمود و lanes عددها في المجموعة المتداخلة و from بداية المجموعة */
function lay(items: Lesson[]) {
  const out: { l: Lesson; lane: number; lanes: number; from: string; to: number }[] = [];
  let group: typeof out = [], ends: number[] = [], until = 0;
  const flush = () => { group.forEach((x) => { x.lanes = ends.length; x.from = group[0].l.startsAt; x.to = until; }); out.push(...group); group = []; ends = []; };
  for (const l of [...items].sort((a, b) => a.startsAt.localeCompare(b.startsAt))) {
    const s = +new Date(l.startsAt), e = +new Date(l.endsAt);
    if (s >= until && group.length) flush();
    let lane = ends.findIndex((x) => x <= s);
    if (lane < 0) lane = ends.length;
    ends[lane] = e;
    until = Math.max(until, e);
    group.push({ l, lane, lanes: 1, from: l.startsAt, to: e });
  }
  flush();
  return out;
}

function TimeGrid({ items, days, base, parent, onDay }: ViewProps) {
  const now = useNow(), one = days.length === 1, max = one ? 99 : 2;
  /** في الأسبوع: أكثر من حصتين معاً تظهر أولاها، والباقي بعدده ويفتح اليوم */
  const shown = (p: { lane: number; lanes: number }) => p.lanes <= max || p.lane === 0;
  const hours = items.flatMap((l) => { const d = dayOf(l); return [minutesInto(d, l.startsAt) / 60, minutesInto(d, l.endsAt) / 60]; });
  const first = Math.max(0, Math.floor(Math.min(8, ...hours))), end = Math.min(24, Math.ceil(Math.max(18, ...hours)));
  const height = (end - first) * HOUR, today = isoDate(new Date(now)), line = (minutesInto(today, new Date(now).toISOString()) / 60 - first) * HOUR;
  const columns = days.map((d) => { const placed = lay(items.filter((l) => dayOf(l) === d)); return { d, placed, wide: Math.max(1, ...placed.map((p) => p.lanes)) }; });
  if (one && !items.length) return <Card><Empty text={tx('لا حصص في هذا اليوم')} /></Card>;
  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex" style={{ minWidth: one ? columns[0].wide * 150 + 56 : 900 }}>
        <div className="w-14 shrink-0 border-e border-slate-200 pt-12" aria-hidden>
          {Array.from({ length: end - first }, (_, i) => <div key={i} style={{ height: HOUR }} className="tabular pe-2 text-end text-xs text-slate-500"><span className={cn('relative', i > 0 && '-top-2')}>{String(first + i).padStart(2, '0')}:00</span></div>)}
        </div>
        {columns.map(({ d, placed }) => (
          <div key={d} className="min-w-0 flex-1 border-e border-slate-100 last:border-e-0">
            <button type="button" onClick={() => onDay(d)} disabled={one} className={cn('flex h-12 w-full flex-col items-center justify-center border-b border-slate-200 text-xs', d === today ? 'bg-brand-50 font-bold text-brand-800' : 'text-slate-600', !one && 'hover:bg-slate-50')}>
              <span>{DAY_NAMES[parseDay(d).getDay()]}</span><span className="tabular">{dayTitle(parseDay(d), { day: 'numeric', month: 'numeric' })}</span>
            </button>
            <div className="relative" style={{ height, backgroundImage: 'linear-gradient(to bottom, var(--color-slate-100) 1px, transparent 1px)', backgroundSize: `100% ${HOUR}px` }}>
              {d === today && line > 0 && line < height && <div className="absolute inset-x-0 z-10 border-t-2 border-red-500" style={{ top: line }} aria-hidden />}
              {placed.filter((p) => shown(p)).map(({ l, lane, lanes }) => {
                const top = (minutesInto(d, l.startsAt) / 60 - first) * HOUR, h = Math.min(height - top, (l.durationMinutes / 60) * HOUR), n = Math.min(lanes, max);
                return (
                  <Link key={l.id} href={`${base}/timetable/${l.id}`} aria-label={aria(l, parent)} title={aria(l, parent)} style={{ top: top + 1, height: Math.max(22, h - 2), insetInlineStart: `${(lane / n) * 100}%`, width: `calc(${lanes > max ? 60 : 100 / n}% - 3px)` }} className={cn('absolute overflow-hidden rounded-md border-s-4 px-1.5 py-0.5 text-xs leading-tight shadow-sm hover:z-20 hover:shadow-md focus-visible:z-20 focus-visible:outline-2 focus-visible:outline-brand-700', STATE[l.state].box)}>
                    <span className="flex items-center gap-1 font-semibold"><span className="truncate">{lessonTitle(l)}</span><Marks l={l} /></span>
                    {h >= 36 && <span className="tabular block truncate">{time(l.startsAt)}{one && ` – ${time(l.endsAt)}`}</span>}
                    {h >= 52 && <span className="block truncate">{sub(l, parent)}{!parent && one && ` · ${l.teacher.fullName}`}</span>}
                  </Link>
                );
              })}
              {[...new Set(placed.filter((p) => !shown(p)).map((p) => p.from))].map((g) => {
                const rest = placed.filter((p) => p.from === g && !shown(p)), top = (minutesInto(d, g) / 60 - first) * HOUR, h = Math.min(height - top, ((rest[0].to - +new Date(g)) / 3_600_000) * HOUR);
                return <button key={g} type="button" onClick={() => onDay(d)} aria-label={tx('{0}، عدد الحصص {1}', dayTitle(parseDay(d)), rest.length)} style={{ top: top + 1, height: Math.max(22, h - 2), insetInlineStart: '60%', width: 'calc(40% - 3px)' }} className="absolute rounded-md border border-dashed border-slate-400 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100">+{rest.length}</button>;
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const useNow = () => { const [n, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), 60_000); return () => clearInterval(t); }, []); return n; };

function Marks({ l }: { l: Lesson }) {
  return (
    <span className="ms-auto flex shrink-0 items-center gap-0.5" aria-hidden>
      {l.seriesId && <Repeat className="h-3 w-3" />}
      {l.kind === 'INDIVIDUAL' && <User className="h-3 w-3" />}
      {l.kind === 'GROUP' && <Users className="h-3 w-3" />}
      {l.live && l.state !== 'CANCELLED' && <Video className={cn('h-3 w-3', l.zoom === 'ERROR' && 'text-red-600')} />}
    </span>
  );
}

function Month({ items, days, base, parent, onDay, month }: ViewProps & { month: string }) {
  const today = isoDate(), weeks = days.slice(35).every((d) => !d.startsWith(month)) ? days.slice(0, 35) : days;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-semibold text-slate-600">{DAY_NAMES.map((n) => <div key={n} className="truncate px-1 py-2">{n}</div>)}</div>
      <div className="grid grid-cols-7">
        {weeks.map((d) => {
          const list = items.filter((l) => dayOf(l) === d), out = !d.startsWith(month);
          return (
            <div key={d} className={cn('min-h-16 min-w-0 border-b border-e border-slate-100 p-1 sm:min-h-28', out && 'bg-slate-50')}>
              <button type="button" onClick={() => onDay(d)} aria-label={tx('{0}، عدد الحصص {1}', dayTitle(parseDay(d)), list.length)} className={cn('tabular mb-1 flex h-7 min-w-7 items-center justify-center rounded-full px-1 text-xs font-semibold hover:bg-slate-200 max-sm:h-11 max-sm:w-full', d === today ? 'bg-brand-700 text-white hover:bg-brand-800' : out ? 'text-slate-400' : 'text-slate-700')}>
                {parseDay(d).getDate()}{list.length > 0 && <span className="ms-1 rounded-full bg-sun px-1.5 text-[11px] text-ink sm:hidden">{list.length}</span>}
              </button>
              <div className="hidden space-y-0.5 sm:block">
                {list.slice(0, 3).map((l) => <Link key={l.id} href={`${base}/timetable/${l.id}`} aria-label={aria(l, parent)} title={aria(l, parent)} className={cn('block truncate rounded border-s-4 px-1 text-[11px] leading-5 hover:shadow', STATE[l.state].box)}><span className="tabular">{time(l.startsAt)}</span> {lessonTitle(l)}</Link>)}
                {list.length > 3 && <button type="button" onClick={() => onDay(d)} className="text-[11px] font-medium text-brand-700 hover:underline">{tx('و{0} أخرى', list.length - 3)}</button>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Agenda({ items, days, base, parent, tz, until }: ViewProps & { tz: string; until: string }) {
  const groups = days.map((d) => ({ d, list: items.filter((l) => dayOf(l) === d) })).filter((g) => g.list.length);
  if (!groups.length) return <Card><Empty text={days[0] > until ? tx('حصص الجدول الأسبوعي تظهر حتى 60 يوماً قادمة') : tx('لا حصص في هذه المدة')} /></Card>;
  return (
    <div className="space-y-4">
      {groups.map(({ d, list }) => (
        <Card key={d} padded={false} title={<>{dayTitle(parseDay(d))}{d === isoDate() && <span className="ms-2 align-middle"><Badge color="green">{tx('اليوم')}</Badge></span>}</>}>
          <ul className="divide-y divide-slate-100">{list.map((l) => <LessonRow key={l.id} l={l} tz={tz} base={base} parent={parent} />)}</ul>
        </Card>
      ))}
    </div>
  );
}

export function LessonRow({ l, tz, base, parent }: { l: Lesson; tz: string; base: string; parent: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className={cn('w-44', l.state === 'CANCELLED' && 'line-through opacity-60')}><Times l={l} tz={tz} /></div>
      <div className="min-w-40 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`${base}/timetable/${l.id}`} className="font-medium text-slate-800 hover:text-brand-700 hover:underline">{lessonTitle(l)}</Link>
          <Badge color={STATE[l.state].color}>{stateLabel(l, parent)}</Badge>
          {kindLabel(l) && <Badge>{kindLabel(l)}</Badge>}
        </div>
        <div className="text-xs text-slate-500">{[l.title && l.subject, sub(l, parent), !parent && l.teacher.fullName, l.room && tx('قاعة {0}', l.room)].filter(Boolean).join(' · ')}</div>
        {l.reason && <div className="mt-0.5 text-xs text-slate-600">{tx('السبب: {0}', l.reason)}</div>}
      </div>
      <JoinLesson l={l} />
    </li>
  );
}

/** الحصة الجارية أو القادمة أعلى صفحة المعلم وولي الأمر */
export function NextLesson({ studentId }: { studentId?: string }) {
  const { base, me } = useSession();
  const q = useApi<Week>(`/schedule${qs({ from: shift(isoDate(), -1), to: shift(isoDate(), 14), studentId })}`);
  const l = q.data?.items.find((x) => x.status !== 'CANCELLED' && +new Date(x.joinClosesAt) > Date.now() && !['COMPLETED', 'NO_SHOW'].includes(x.state));
  if (!l) return null;
  return (
    <section className="mb-4 flex flex-wrap items-center gap-4 rounded-xl border border-brand-200 bg-brand-50 p-4">
      <div className="min-w-48 flex-1">
        <h2 className="text-xs font-semibold text-brand-800">{l.state === 'IN_PROGRESS' ? tx('جارية الآن') : tx('الحصة القادمة')}</h2>
        <Link href={`${base}/timetable/${l.id}`} className="text-lg font-bold text-slate-900 hover:underline">{lessonTitle(l)}</Link>
        <p className="text-sm text-slate-700">{dayTitle(new Date(l.startsAt))} · {time(l.startsAt)} – {time(l.endsAt)} · {me.role === 'PARENT' ? l.teacher.fullName : sub(l, false)}</p>
      </div>
      <JoinLesson l={l} hint />
    </section>
  );
}
