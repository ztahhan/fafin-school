'use client';
import { clientLang, tr, tx } from '@/lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Video } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { DAY_NAMES, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { Button, Card, cn, DataState, Field, Input, Modal, Select, Textarea } from './ui';

export type LessonState = 'SCHEDULED' | 'CONFIRMED' | 'RESCHEDULED' | 'REPLACEMENT_PENDING' | 'ZOOM_FAILED' | 'IN_PROGRESS' | 'ENDED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
export type Scope = 'ONE' | 'FOLLOWING' | 'ALL';
export interface Lesson {
  id: string; date: string; periodNo: number; startsAt: string; endsAt: string; room: string | null; status: 'SCHEDULED' | 'CANCELLED'; reason: string | null;
  movedFrom: { date: string; periodNo: number } | null; extra: boolean; subject: string;
  section: { id: string; name: string; gradeLevel: { name: string } }; teacher: { id: string; fullName: string }; canManage: boolean; live: boolean;
  isTrial: boolean; makeupForId: string | null; meetingProvider: string; platform: string | null; syncState: string | null;
  title: string | null; kind: 'CLASS' | 'GROUP' | 'INDIVIDUAL'; online: boolean; state: LessonState; stage: string; durationMinutes: number; seriesId: string | null; previousStartsAt: string | null;
  freeTime: boolean; students: { id: string; fullName: string }[]; attendance: { present: number; late: number; absent: number; excused: number; leftEarly: number; review: number } | null; childAttendance: string | null;
  zoom: 'OFF' | 'PENDING' | 'ERROR' | 'CREATED' | 'STARTED' | 'ENDED'; zoomError: string | null; joinOpensAt: string; joinClosesAt: string;
}
export interface Week { timezone: string; until: string; periods: { number: number; startTime: string; endTime: string }[]; items: Lesson[] }
interface Option { date: string; periodNo: number; startsAt: string; endsAt: string; teacherOk: boolean; busyStudents: number }
export interface Occurrence { date: string; startTime: string; startsAt: string; endsAt: string; issues: string[]; warnings: string[] }
export interface Saved { message?: string; needsConfirm?: boolean; warnings?: string[]; needsResolution?: boolean; occurrences?: Occurrence[]; lesson?: Lesson; zoomWarning?: string | null; affected?: number }

const locale = clientLang() === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn';
export const myTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const time = (v: string | Date, timeZone?: string) => new Date(v).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone });
export const dayTitle = (d: Date, o: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' }) => d.toLocaleDateString(locale, o);
export const shift = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return isoDate(new Date(y, m - 1, d + days)); };
/** تاريخ بلا وقت إلى منتصف ليله على جهاز المستخدم */
export const parseDay = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };

/** لون واحد لكل حالة في التقويم والقوائم وصفحة الحصة. edge و fill لمربعات التقويم */
export const STATE: Record<LessonState, { label: string; color: 'brand' | 'green' | 'amber' | 'purple' | 'gray' | 'blue' | 'red'; box: string }> = {
  SCHEDULED: { label: tx('مجدولة'), color: 'brand', box: 'border-brand-600 bg-brand-50 text-brand-900' },
  CONFIRMED: { label: tx('مؤكدة'), color: 'green', box: 'border-emerald-600 bg-emerald-50 text-emerald-900' },
  RESCHEDULED: { label: tx('تغيّر موعدها'), color: 'amber', box: 'border-amber-500 bg-amber-50 text-amber-900' },
  REPLACEMENT_PENDING: { label: tx('تحتاج إلى معلم بديل'), color: 'amber', box: 'border-orange-600 bg-orange-50 text-orange-900' },
  ZOOM_FAILED: { label: tx('تعذر إنشاء الاجتماع'), color: 'red', box: 'border-rose-600 bg-rose-50 text-rose-900' },
  IN_PROGRESS: { label: tx('جارية الآن'), color: 'purple', box: 'border-violet-600 bg-violet-100 text-violet-900' },
  ENDED: { label: tx('بانتظار تسجيل الحضور'), color: 'gray', box: 'border-slate-400 bg-slate-100 text-slate-800' },
  COMPLETED: { label: tx('تمت'), color: 'blue', box: 'border-sky-600 bg-sky-50 text-sky-900' },
  NO_SHOW: { label: tx('لم يحضر أحد'), color: 'red', box: 'border-red-600 bg-red-50 text-red-900' },
  CANCELLED: { label: tx('ملغاة'), color: 'red', box: 'border-red-300 bg-white text-slate-600 line-through' },
};
/** ما يراه ولي الأمر بعد الحصة: لا يعنيه أن الحضور لم يُسجل بعد */
export const stateLabel = (l: Lesson, parent: boolean) => (parent && l.state === 'ENDED' ? tx('انتهت') : STATE[l.state].label);
export const lessonTitle = (l: Lesson) => l.title || l.subject;
export const kindLabel = (l: Lesson) => (l.isTrial ? tx('تجريبية مجانية') : l.makeupForId ? tx('تعويض') : l.kind === 'CLASS' ? null : l.kind === 'INDIVIDUAL' ? tx('فردية') : tx('مجموعة مختارة'));
/** رقم حصة الجدول، أو ساعة البداية لحصة بوقت حر */
export const periodLabel = (periodNo: number, startsAt?: string | null) => (startsAt ? time(startsAt) : String(periodNo));

/** مواعيد متساوية الفرق بين المنطقتين تُعرض مرة واحدة، وإلا يظهر معها توقيت المنصة */
export function Times({ l, tz }: { l: { startsAt: string; endsAt: string }; tz: string }) {
  const mine = `${time(l.startsAt)} – ${time(l.endsAt)}`, school = `${time(l.startsAt, tz)} – ${time(l.endsAt, tz)}`;
  return (
    <div className="tabular text-sm font-semibold text-slate-800">
      {mine}
      {mine !== school && <div className="text-xs font-normal text-slate-500">{tx('{0} بتوقيت المنصة', school)}</div>}
    </div>
  );
}

/** يظهر في المدة التي حددتها الإدارة قبل الحصة وبعدها، والخادم يفرض المدة نفسها. hint: يخبر متى يظهر */
export function JoinLesson({ l, hint }: { l: Lesson; hint?: boolean }) {
  const fb = useFeedback();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ url: string; password: string | null } | null>(null), meet = !!ready && ready.url.startsWith('https://meet.google.com/');
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  if (!l.live || l.status === 'CANCELLED' || now > +new Date(l.joinClosesAt)) return null;
  if (now < +new Date(l.joinOpensAt)) return hint ? <p className="text-sm text-slate-600">{tx('يظهر زر الدخول {0}، الساعة {1}', dayTitle(new Date(l.joinOpensAt)), time(l.joinOpensAt))}</p> : null;
  const join = async () => {
    setBusy(true);
    try { setReady(await api.post<{ url: string; password: string | null }>(`/zoom/lessons/${l.id}/join`)); } catch (e) { fb.error(e); } finally { setBusy(false); }
  };
  return (
    <>
      <Button size="sm" variant="success" loading={busy} onClick={join}><Video className="h-4 w-4" /> {tx('دخول الحصة')}</Button>
      {ready && (
        <Modal open size="sm" onClose={() => setReady(null)} title={tx('الحصة جاهزة')}>
          {/* رابط يضغطه المستخدم بنفسه: المتصفحات تمنع النوافذ التي تُفتح بعد انتظار */}
          <a href={ready.url} target="_blank" rel="noopener noreferrer" onClick={() => setReady(null)} className="flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800"><Video className="h-5 w-5" /> {tx('فتح {0}', meet ? 'Google Meet' : 'Zoom')}</a>
          <ol className="mt-4 list-inside list-decimal space-y-1.5 text-sm text-slate-700">
            {meet ? <li>{tx('يفتح Google Meet في المتصفح، أو في تطبيقه على الهاتف.')}</li> : <><li>{tx('اضغط «فتح Zoom»، ثم اسمح بفتح التطبيق إن سألك الجهاز.')}</li>
            <li>{tx('لا تطبيق لديك؟ اختر في صفحة Zoom الدخول من المتصفح: «Join from your browser».')}</li></>}
            <li>{tx('اكتب اسم الطالب ليعرفه المعلم، وانتظر أن يُدخلك.')}</li>
          </ol>
          {ready.password && <p className="mt-3 text-sm text-slate-600">{tx('إن طُلبت كلمة مرور فهي: {0}', ready.password)}</p>}
        </Modal>
      )}
    </>
  );
}

/** يرسل، وإن كان الموعد لا يناسب أحداً يسأل قبل المتابعة. يعيد الرد إن حُفظ أو احتاج إلى حل تعارض، وإلا null */
export function useSaveLesson() {
  const fb = useFeedback();
  const [saving, setSaving] = useState(false);
  const save = async (path: string, body: object, method: 'post' | 'patch' = 'post'): Promise<Saved | null> => {
    setSaving(true);
    try {
      let r = await api[method]<Saved>(path, body);
      if (r.needsConfirm) {
        if (!(await fb.confirm({ title: tx('الموعد قد لا يناسب الجميع'), message: <span className="whitespace-pre-line">{r.warnings!.map((w) => tr(w)).join('\n')}</span>, confirmText: tx('متابعة على أي حال') }))) return null;
        r = await api[method]<Saved>(path, { ...body, confirm: true });
      }
      if (r.needsResolution) return r;
      fb.success(tr(r.message!));
      if (r.zoomWarning) fb.toast(tx('حُفظت الحصة، ولم يُنشأ اجتماعها بعد: {0}', tr(r.zoomWarning)));
      return r;
    } catch (e) {
      fb.error(e);
      return null;
    } finally {
      setSaving(false);
    }
  };
  return { save, saving };
}

/** توقيت الساعة المُدخلة. يظهر الاختيار فقط إن اختلف توقيت الجهاز عن توقيت المنصة */
export function ZoneSelect({ school, value, onChange }: { school: string; value: string; onChange: (v: string) => void }) {
  const mine = myTimezone();
  if (mine === school) return null;
  return <Field className="sm:col-span-3" label={tx('التوقيت')} required><Select value={value} onChange={(e) => onChange(e.target.value)} options={[{ value: mine, label: tx('توقيت جهازي ({0})', mine) }, { value: school, label: tx('توقيت المنصة ({0})', school) }]} /></Field>;
}

export function ScopeSelect({ lesson, value, onChange }: { lesson: Lesson; value: Scope; onChange: (v: Scope) => void }) {
  if (!lesson.seriesId) return null;
  return <Field label={tx('التعديل يشمل')}><Select value={value} onChange={(e) => onChange(e.target.value as Scope)} options={[{ value: 'ONE', label: tx('هذه الحصة وحدها') }, { value: 'FOLLOWING', label: tx('هذه الحصة وما بعدها') }, { value: 'ALL', label: tx('كل حصص السلسلة القادمة') }]} /></Field>;
}

/** مواعيد سلسلة: ما يتعارض منها يُتخطى أو يُعطى ساعة أخرى. retime غائبة: التخطي فقط */
export function ResolveList({ list, skip, onSkip, retime, onRetime, skipText }: { list: Occurrence[]; skip: Set<string>; onSkip: (date: string) => void; retime?: Record<string, string>; onRetime?: (date: string, t: string) => void; skipText: string }) {
  const bad = list.filter((o) => o.issues.length), top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }, [list]);
  return (
    <div ref={top} className="space-y-2">
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{tx('{0} من {1} من المواعيد لا يمكن حفظها كما هي. اختر حلاً لكل منها ثم احفظ.', bad.length, list.length)}</p>
      <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
        {bad.map((o) => (
          <li key={o.date} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 text-sm">
            <div className="min-w-48 flex-1">
              <div className="font-medium">{dayTitle(new Date(o.startsAt))} · {time(o.startsAt)}</div>
              {o.issues.map((x) => <div key={x} className="text-xs text-red-700">{tr(x)}</div>)}
            </div>
            {onRetime && !skip.has(o.date) && <div className="w-32"><Input type="time" aria-label={tx('ساعة أخرى')} value={retime?.[o.date] ?? o.startTime} onChange={(e) => onRetime(o.date, e.target.value)} /></div>}
            <Button size="sm" variant={skip.has(o.date) ? 'primary' : 'secondary'} aria-pressed={skip.has(o.date)} onClick={() => onSkip(o.date)}>{skipText}</Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const minutesOf = (l: Lesson) => Math.round((+new Date(l.endsAt) - +new Date(l.startsAt)) / 60_000);
const hhmm = (v: string) => { const d = new Date(v); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

export function MoveLesson({ lesson, school, onClose, onSaved }: { lesson: Lesson; school: string; onClose: () => void; onSaved: () => void }) {
  const q = useApi<Option[]>(`/schedule/${lesson.id}/options`);
  const [pick, setPick] = useState<Option | null>(null);
  const [v, setV] = useState({ date: isoDate(new Date(lesson.startsAt)), startTime: hhmm(lesson.startsAt), minutes: String(minutesOf(lesson)), tz: myTimezone() });
  const [scope, setScope] = useState<Scope>('ONE');
  const [reason, setReason] = useState('');
  const [stuck, setStuck] = useState<Occurrence[] | null>(null);
  const [skip, setSkip] = useState(new Set<string>());
  const { save, saving } = useSaveLesson();
  const set = (p: Partial<typeof v>) => { setV({ ...v, ...p }); setPick(null); setStuck(null); setSkip(new Set()); };
  const submit = async () => {
    const body = pick ? { date: pick.date, periodNo: pick.periodNo } : { date: v.date, startTime: v.startTime, durationMinutes: Number(v.minutes), timezone: v.tz, scope, skipDates: [...skip] };
    const r = await save(`/schedule/${lesson.id}/move`, { ...body, reason: reason || undefined });
    if (r?.needsResolution) return setStuck(r.occurrences!);
    if (r) { onSaved(); onClose(); }
  };
  const open = stuck?.filter((o) => o.issues.length && !skip.has(o.date)).length;
  return (
    <Modal open onClose={onClose} size="lg" title={tx('تغيير موعد حصة {0}', lessonTitle(lesson))} footer={<><Button loading={saving} disabled={(!pick && (!v.date || !v.startTime || !v.minutes)) || !!open} onClick={submit}>{tx('حفظ وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{tx('الموعد الحالي: {0}، {1}', dayTitle(new Date(lesson.startsAt)), time(lesson.startsAt))}</p>
        <ScopeSelect lesson={lesson} value={scope} onChange={(x) => { setScope(x); set({}); }} />
        {scope === 'ONE' && (
          <div>
            <div className="mb-2 text-sm font-medium text-slate-700">{tx('مواعيد خالية مقترحة')}</div>
            <DataState {...q} empty={(d) => !d.length}>
              {(opts) => (
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {opts.slice(0, 9).map((o) => (
                    <button key={o.startsAt} type="button" aria-pressed={pick === o} onClick={() => setPick(pick === o ? null : o)} className={cn('rounded-lg border px-3 py-2 text-start text-sm', pick === o ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700' : 'border-slate-200 hover:border-brand-400')}>
                      <span className="font-medium text-slate-800">{dayTitle(new Date(o.startsAt))}</span>
                      <span className="block text-slate-600">{time(o.startsAt)}</span>
                      {(!o.teacherOk || o.busyStudents > 0) && <span className="block text-xs text-amber-700">{!o.teacherOk ? tx('خارج أوقات المعلم') : tx('لا يناسب {0} من الطلاب', o.busyStudents)}</span>}
                    </button>
                  ))}
                </div>
              )}
            </DataState>
          </div>
        )}
        {!pick && (
          <div>
            <div className="mb-2 text-sm font-medium text-slate-700">{scope === 'ONE' ? tx('أو وقت آخر') : tx('الموعد الجديد لهذه الحصة، وتتحرك بقية الحصص معها')}</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label={tx('التاريخ')} required><Input type="date" min={isoDate()} value={v.date} onChange={(e) => set({ date: e.target.value })} /></Field>
              <Field label={tx('البداية')} required><Input type="time" value={v.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
              <Field label={tx('المدة بالدقائق')} required><Input type="number" min={10} max={300} value={v.minutes} onChange={(e) => set({ minutes: e.target.value })} /></Field>
              <ZoneSelect school={school} value={v.tz} onChange={(tz) => set({ tz })} />
            </div>
          </div>
        )}
        {stuck && <ResolveList list={stuck} skip={skip} onSkip={(d) => setSkip((s) => { const n = new Set(s); if (!n.delete(d)) n.add(d); return n; })} skipText={tx('تبقى في موعدها')} />}
        <Field label={tx('السبب')} hint={tx('اختياري، يظهر للأهل')}><Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function CancelLesson({ lesson, onClose, onSaved }: { lesson: Lesson; onClose: () => void; onSaved: () => void }) {
  const [reason, setReason] = useState('');
  const [scope, setScope] = useState<Scope>('ONE'), [by, setBy] = useState('PLATFORM');
  const { save, saving } = useSaveLesson();
  const submit = async () => { if (await save(`/schedule/${lesson.id}/cancel`, { reason, scope, requestedBy: by })) { onSaved(); onClose(); } };
  return (
    <Modal open onClose={onClose} title={tx('إلغاء حصة {0}', lessonTitle(lesson))} footer={<><Button variant="danger" loading={saving} disabled={reason.trim().length < 3} onClick={submit}>{tx('إلغاء الحصة وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">{lesson.seriesId || lesson.freeTime ? `${dayTitle(new Date(lesson.startsAt))}، ${time(lesson.startsAt)}` : tx('{0}، {1}. تُلغى هذه الحصة وحدها، ويبقى الجدول الأسبوعي كما هو.', dayTitle(new Date(lesson.startsAt)), time(lesson.startsAt))}</p>
        <ScopeSelect lesson={lesson} value={scope} onChange={setScope} />
        <Field label={tx('من طلب الإلغاء؟')} hint={tx('يحدد أثر الإلغاء في رصيد الحصص حسب قواعد الباقة')}><Select value={by} onChange={(e) => setBy(e.target.value)} options={[{ value: 'PLATFORM', label: tx('المنصة أو المعلم') }, { value: 'FAMILY', label: tx('الأهل') }]} /></Field>
        <Field label={tx('السبب')} required hint={tx('يظهر للأهل')}><Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

type Slot = { day: number; startTime: string; endTime: string; timezone: string };
/** أوقات أسبوعية تناسب المعلم أو الطالب. تُستعمل عند اقتراح المواعيد والتنبيه، ولا تمنع الحصص الأسبوعية */
export function AvailabilityEditor({ filter, hint }: { filter?: { teacherId?: string; studentId?: string }; hint: string }) {
  const path = `/schedule/availability${qs({ ...filter })}`;
  const q = useApi<Slot[]>(path);
  return <Card title={tx('الأوقات المناسبة')}><p className="mb-4 text-sm text-slate-600">{hint}</p><DataState {...q}>{(rows) => <AvailabilityForm key={JSON.stringify(rows)} rows={rows} path={path} onSaved={q.reload} />}</DataState></Card>;
}

function AvailabilityForm({ rows, path, onSaved }: { rows: Slot[]; path: string; onSaved: () => void }) {
  const fb = useFeedback();
  // ما سُجّل بمنطقة زمنية أخرى يبقى بها حتى يغيّره صاحبه، فلا تنزاح أوقاته
  const timezone = rows[0]?.timezone ?? myTimezone();
  const [slots, setSlots] = useState(rows.map(({ day, startTime, endTime }) => ({ day, startTime, endTime })));
  const [saving, setSaving] = useState(false);
  const set = (i: number, p: Partial<Slot>) => setSlots(slots.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const save = async () => {
    setSaving(true);
    try {
      fb.success(tr((await api.put<Saved>(path, { timezone, slots })).message!));
      onSaved();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="space-y-3">
      {!slots.length && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{tx('لم تُحدد أوقات بعد، فكل الأوقات تُعد مناسبة.')}</p>}
      {slots.map((s, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-36"><Select aria-label={tx('اليوم')} value={String(s.day)} onChange={(e) => set(i, { day: Number(e.target.value) })} options={DAY_NAMES.map((n, d) => ({ value: String(d), label: n }))} /></div>
          <div className="w-28 sm:w-32"><Input type="time" aria-label={tx('من')} value={s.startTime} onChange={(e) => set(i, { startTime: e.target.value })} /></div>
          <span className="text-slate-500">{tx('إلى')}</span>
          <div className="w-28 sm:w-32"><Input type="time" aria-label={tx('إلى')} value={s.endTime} onChange={(e) => set(i, { endTime: e.target.value })} /></div>
          <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 pt-2">
        <Button variant="secondary" disabled={slots.length >= 28} onClick={() => setSlots([...slots, { day: slots.length ? (slots[slots.length - 1].day + 1) % 7 : 0, startTime: '16:00', endTime: '20:00' }])}><Plus className="h-4 w-4" /> {tx('إضافة وقت')}</Button>
        <Button loading={saving} disabled={slots.some((s) => !s.startTime || !s.endTime)} onClick={save}>{tx('حفظ الأوقات')}</Button>
        <span className="text-xs text-slate-500">{tx('الأوقات بتوقيت {0}', timezone)}</span>
      </div>
    </div>
  );
}
