'use client';
import { clientLang, tr, tx } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Ban, CalendarClock, ChevronLeft, ChevronRight, Plus, Video, RotateCcw, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { DAY_NAMES, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useFeedback } from './feedback';
import { sectionLabel } from './pickers';
import { Badge, Button, Card, cn, DataState, Empty, Field, Input, Modal, Select, Textarea } from './ui';

export interface Lesson {
  id: string; date: string; periodNo: number; startsAt: string; endsAt: string; room: string | null; status: 'SCHEDULED' | 'CANCELLED'; reason: string | null;
  movedFrom: { date: string; periodNo: number } | null; extra: boolean; subject: string;
  section: { id: string; name: string; gradeLevel: { name: string } }; teacher: { id: string; fullName: string }; canManage: boolean; live: boolean;
}
interface Week { timezone: string; until: string; periods: { number: number; startTime: string; endTime: string }[]; items: Lesson[] }
interface Option { date: string; periodNo: number; startsAt: string; endsAt: string; teacherOk: boolean; busyStudents: number }
type Saved = { message?: string; needsConfirm?: boolean; warnings?: string[] };

const locale = clientLang() === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn';
export const myTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const time = (v: string, timeZone?: string) => new Date(v).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', timeZone });
const dayTitle = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
const shift = (iso: string, days: number) => { const [y, m, d] = iso.split('-').map(Number); return isoDate(new Date(y, m - 1, d + days)); };
/** أول الأسبوع الأحد، بتوقيت الجهاز */
const weekStart = () => { const t = isoDate(); return shift(t, -new Date().getDay()); };

/** مواعيد متساوية الفرق بين المنطقتين تُعرض مرة واحدة، وإلا يظهر معها توقيت المنصة */
function Times({ l, tz }: { l: { startsAt: string; endsAt: string }; tz: string }) {
  const mine = `${time(l.startsAt)} – ${time(l.endsAt)}`, school = `${time(l.startsAt, tz)} – ${time(l.endsAt, tz)}`;
  return (
    <div className="tabular text-sm font-semibold text-slate-800">
      {mine}
      {mine !== school && <div className="text-xs font-normal text-slate-500">{tx('{0} بتوقيت المنصة', school)}</div>}
    </div>
  );
}

/** حصص أسبوع بتواريخها. show: ما يظهر تحت اسم المادة. filter: مستوى أو معلم (للإدارة) أو ابن (لولي الأمر) */
export function LessonsView({ filter, show, actions }: { filter?: { sectionId?: string; teacherId?: string; studentId?: string }; show: 'section' | 'teacher' | 'both'; actions?: (reload: () => void, week: Week) => React.ReactNode }) {
  const fb = useFeedback();
  const [from, setFrom] = useState(weekStart);
  // يوم زائد من كل طرف: تاريخ الحصة بتوقيت المنصة قد يقع في يوم مجاور على جهاز المستخدم
  const q = useApi<Week>(`/schedule${qs({ from: shift(from, -1), to: shift(from, 7), ...filter })}`);
  const [moving, setMoving] = useState<Lesson | null>(null);
  const [cancelling, setCancelling] = useState<Lesson | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => shift(from, i));
  const restore = async (l: Lesson) => {
    if (!(await fb.confirm({ title: tx('إعادة الحصة'), message: tx('إعادة حصة {0} إلى موعدها وإشعار أولياء الأمور؟', l.subject), confirmText: tx('إعادة الحصة') }))) return;
    try {
      const r = await api.post<Saved>(`/schedule/${l.id}/restore`);
      fb.success(tr(r.message!));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const label = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setFrom(shift(from, -7))}><ChevronRight className="h-4 w-4 ltr:rotate-180" /> {tx('السابق')}</Button>
        <Button variant="secondary" size="sm" disabled={from === weekStart()} onClick={() => setFrom(weekStart())}>{tx('هذا الأسبوع')}</Button>
        <Button variant="secondary" size="sm" onClick={() => setFrom(shift(from, 7))}>{tx('التالي')} <ChevronLeft className="h-4 w-4 ltr:rotate-180" /></Button>
        <span className="text-sm font-medium text-slate-600">{label(from).toLocaleDateString(locale, { day: 'numeric', month: 'long' })} – {label(shift(from, 6)).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</span>
        <div className="ms-auto">{q.data && actions?.(q.reload, q.data)}</div>
      </div>
      <DataState {...q}>
        {(d) => {
          const groups = days.map((iso) => ({ iso, items: d.items.filter((l) => isoDate(new Date(l.startsAt)) === iso) })).filter((g) => g.items.length);
          if (!groups.length) return <Card><Empty text={from > d.until ? tx('تظهر الحصص حتى 60 يوماً قادمة') : tx('لا حصص في هذا الأسبوع')} /></Card>;
          return (
            <div className="space-y-4">
              {groups.map((g) => (
                <Card key={g.iso} padded={false} title={<>{dayTitle(label(g.iso))}{g.iso === isoDate() && <span className="ms-2 align-middle"><Badge color="green">{tx('اليوم')}</Badge></span>}</>}>
                  <ul className="divide-y divide-slate-100">
                    {g.items.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                        <div className={cn('w-52', l.status === 'CANCELLED' && 'line-through opacity-60')}><Times l={l} tz={d.timezone} /></div>
                        <div className="min-w-40 flex-1">
                          <div className="flex flex-wrap items-center gap-2 font-medium text-slate-800">
                            {l.subject}
                            {l.status === 'CANCELLED' ? <Badge color="red">{tx('ملغاة')}</Badge> : l.movedFrom ? <Badge color="amber">{tx('تغيّر موعدها')}</Badge> : l.extra && <Badge color="blue">{tx('إضافية')}</Badge>}
                          </div>
                          <div className="text-xs text-slate-500">
                            {[show !== 'teacher' && sectionLabel(l.section), show !== 'section' && l.teacher.fullName, l.room && tx('قاعة {0}', l.room)].filter(Boolean).join(' · ')}
                          </div>
                          {l.reason && <div className="mt-0.5 text-xs text-slate-600">{tx('السبب: {0}', l.reason)}</div>}
                        </div>
                        {l.live && l.status !== 'CANCELLED' && <JoinLesson l={l} />}
                        {l.canManage && (
                          <div className="flex gap-1">
                            {l.status === 'CANCELLED' ? (
                              <Button size="sm" variant="secondary" onClick={() => restore(l)}><RotateCcw className="h-3.5 w-3.5" /> {tx('إعادة الحصة')}</Button>
                            ) : (
                              <>
                                <Button size="sm" variant="secondary" onClick={() => setMoving(l)}><CalendarClock className="h-3.5 w-3.5" /> {tx('تغيير الموعد')}</Button>
                                <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setCancelling(l)}><Ban className="h-3.5 w-3.5" /> {tx('إلغاء الحصة')}</Button>
                              </>
                            )}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                </Card>
              ))}
            </div>
          );
        }}
      </DataState>
      {moving && q.data && <MoveLesson lesson={moving} week={q.data} onClose={() => setMoving(null)} onSaved={q.reload} />}
      {cancelling && <CancelLesson lesson={cancelling} onClose={() => setCancelling(null)} onSaved={q.reload} />}
    </div>
  );
}

/** يظهر من ربع ساعة قبل الحصة إلى ربع ساعة بعدها، والخادم يفرض المدة نفسها */
function JoinLesson({ l }: { l: Lesson }) {
  const fb = useFeedback();
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ url: string; password: string | null } | null>(null);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  const m = 15 * 60_000;
  if (now < +new Date(l.startsAt) - m || now > +new Date(l.endsAt) + m) return null;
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
          <a href={ready.url} target="_blank" rel="noopener noreferrer" onClick={() => setReady(null)} className="flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-3 font-semibold text-white hover:bg-brand-800"><Video className="h-5 w-5" /> {tx('فتح Zoom')}</a>
          {ready.password && <p className="mt-3 text-sm text-slate-600">{tx('إن طُلبت كلمة مرور فهي: {0}', ready.password)}</p>}
        </Modal>
      )}
    </>
  );
}

/** يحفظ، وإن كان الموعد لا يناسب أحداً يسأل قبل المتابعة */
function useSaveTime(onDone: () => void) {
  const fb = useFeedback();
  const [saving, setSaving] = useState(false);
  const save = async (path: string, body: object) => {
    setSaving(true);
    try {
      let r = await api.post<Saved>(path, body);
      if (r.needsConfirm) {
        if (!(await fb.confirm({ title: tx('الموعد قد لا يناسب الجميع'), message: r.warnings!.map((w) => tr(w)).join('\n'), confirmText: tx('متابعة على أي حال') }))) return;
        r = await api.post<Saved>(path, { ...body, confirm: true });
      }
      fb.success(tr(r.message!));
      onDone();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return { save, saving };
}

function SlotFields({ week, value, onChange }: { week: Week; value: { date: string; periodNo: string }; onChange: (v: { date: string; periodNo: string }) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={tx('التاريخ')} required><Input type="date" min={isoDate()} max={week.until} value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} /></Field>
      <Field label={tx('الحصة')} required hint={myTimezone() === week.timezone ? undefined : tx('الأوقات في هذه القائمة بتوقيت المنصة')}>
        <Select value={value.periodNo} onChange={(e) => onChange({ ...value, periodNo: e.target.value })} placeholder={tx('اختر الحصة')} options={week.periods.map((p) => ({ value: String(p.number), label: `${p.number} (${p.startTime} – ${p.endTime})` }))} />
      </Field>
    </div>
  );
}

function MoveLesson({ lesson, week, onClose, onSaved }: { lesson: Lesson; week: Week; onClose: () => void; onSaved: () => void }) {
  const q = useApi<Option[]>(`/schedule/${lesson.id}/options`);
  const [v, setV] = useState({ date: '', periodNo: '' });
  const [reason, setReason] = useState('');
  const { save, saving } = useSaveTime(() => { onSaved(); onClose(); });
  return (
    <Modal open onClose={onClose} size="lg" title={tx('تغيير موعد حصة {0}', lesson.subject)} footer={<><Button loading={saving} disabled={!v.date || !v.periodNo} onClick={() => save(`/schedule/${lesson.id}/move`, { date: v.date, periodNo: Number(v.periodNo), reason: reason || undefined })}>{tx('حفظ وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{tx('الموعد الحالي: {0}، {1}', dayTitle(new Date(lesson.startsAt)), time(lesson.startsAt))}</p>
        <div>
          <div className="mb-2 text-sm font-medium text-slate-700">{tx('مواعيد خالية مقترحة')}</div>
          <DataState {...q} empty={(d) => !d.length}>
            {(opts) => (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {opts.map((o) => {
                  const on = v.date === o.date && v.periodNo === String(o.periodNo);
                  return (
                    <button key={`${o.date}-${o.periodNo}`} type="button" aria-pressed={on} onClick={() => setV({ date: o.date, periodNo: String(o.periodNo) })} className={cn('rounded-lg border px-3 py-2 text-start text-sm', on ? 'border-brand-700 bg-brand-50 ring-1 ring-brand-700' : 'border-slate-200 hover:border-brand-400')}>
                      <span className="font-medium text-slate-800">{dayTitle(new Date(o.startsAt))}</span>
                      <span className="block text-slate-600">{time(o.startsAt)}</span>
                      {(!o.teacherOk || o.busyStudents > 0) && <span className="block text-xs text-amber-700">{!o.teacherOk ? tx('خارج أوقات المعلم') : tx('لا يناسب {0} من الطلاب', o.busyStudents)}</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </DataState>
        </div>
        <SlotFields week={week} value={v} onChange={setV} />
        <Field label={tx('السبب')} hint={tx('اختياري، يظهر للأهل')}><Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function CancelLesson({ lesson, onClose, onSaved }: { lesson: Lesson; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      fb.success(tr((await api.post<Saved>(`/schedule/${lesson.id}/cancel`, { reason })).message!));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('إلغاء حصة {0}', lesson.subject)} footer={<><Button variant="danger" loading={saving} disabled={reason.trim().length < 3} onClick={save}>{tx('إلغاء الحصة وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <p className="mb-3 text-sm text-slate-600">{tx('{0}، {1}. تُلغى هذه الحصة وحدها، ويبقى الجدول الأسبوعي كما هو.', dayTitle(new Date(lesson.startsAt)), time(lesson.startsAt))}</p>
      <Field label={tx('السبب')} required hint={tx('يظهر للأهل')}><Textarea rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </Modal>
  );
}

/** حصة إضافية لمرة واحدة (للإدارة) */
export function ExtraLesson({ sectionId, week, onClose, onSaved }: { sectionId: string; week: Week; onClose: () => void; onSaved: () => void }) {
  const q = useApi<{ subjects: { id: string; subject: { name: string }; assignments: { teacher: { id: string; user: { fullName: string } } }[] }[] }>(`/sections/${sectionId}`);
  const [pick, setPick] = useState('');
  const [v, setV] = useState({ date: '', periodNo: '' });
  const { save, saving } = useSaveTime(() => { onSaved(); onClose(); });
  const options = (q.data?.subjects ?? []).flatMap((s) => s.assignments.map((a) => ({ value: `${s.id}|${a.teacher.id}`, label: `${s.subject.name} — ${a.teacher.user.fullName}` })));
  const [sectionSubjectId, teacherId] = pick.split('|');
  return (
    <Modal open onClose={onClose} title={tx('حصة إضافية')} footer={<><Button loading={saving} disabled={!pick || !v.date || !v.periodNo} onClick={() => save('/schedule', { sectionSubjectId, teacherId, date: v.date, periodNo: Number(v.periodNo) })}>{tx('إضافة وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-3">
        <Field label={tx('المادة والمعلم')} required hint={q.data && !options.length ? tx('لا مواد مسندة لمعلمين في هذا المستوى') : undefined}><Select value={pick} onChange={(e) => setPick(e.target.value)} placeholder={tx('اختر المادة')} options={options} /></Field>
        <SlotFields week={week} value={v} onChange={setV} />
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
