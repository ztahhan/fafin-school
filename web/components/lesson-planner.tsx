'use client';
import { tr, tx } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { DAY_NAMES, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { myTimezone, Occurrence, parseDay, ResolveList, shift, useSaveLesson, ZoneSelect } from './lessons';
import { PlatformSelect } from './meeting-platform';
import { Button, Checkbox, DataState, Field, Input, Modal, SearchInput, Select, Textarea } from './ui';

interface Choices {
  timezone: string;
  assignments: { sectionSubjectId: string; teacherId: string; teacher: string; subject: string; sectionId: string; section: string }[];
  sections: { id: string; name: string; students: { id: string; fullName: string }[] }[];
}
type Freq = '' | 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'CUSTOM';

/** الحصة الملغاة التي نعوّض عنها */
export interface Makeup { id: string; sectionId: string; pick: string; minutes: number; students: string[]; title: string }
/** إضافة حصة مفردة أو متكررة، للصف كله أو لطلاب مختارين، أو تجريبية لطالب، أو تعويض عن حصة ملغاة */
export function PlanLesson({ day, makeup, onClose, onSaved }: { day?: string; makeup?: Makeup; onClose: () => void; onSaved: () => void }) {
  const q = useApi<Choices>('/schedule/choices');
  return (
    <DataState {...q} loading={false}>
      {(c) => <Form c={c} day={day} makeup={makeup} onClose={onClose} onSaved={onSaved} />}
    </DataState>
  );
}

function Form({ c, day, makeup, onClose, onSaved }: { c: Choices; day?: string; makeup?: Makeup; onClose: () => void; onSaved: () => void }) {
  const { me } = useSession(), admin = me.role === 'ADMIN';
  const { save, saving } = useSaveLesson();
  const start = day && day > isoDate() ? day : shift(isoDate(), 1);
  const [f, setF] = useState({ sectionId: makeup?.sectionId ?? (c.sections.length === 1 ? c.sections[0].id : ''), pick: makeup?.pick ?? '', title: '', description: '', date: start, startTime: '17:00', minutes: String(makeup?.minutes ?? 45), tz: myTimezone(), online: true, platform: null as string | null, room: '' });
  const [trial, setTrial] = useState(false);
  const [some, setSome] = useState(!!makeup?.students.length);
  const [students, setStudents] = useState<string[]>(makeup?.students ?? []);
  const [find, setFind] = useState('');
  const [freq, setFreq] = useState<Freq>('');
  const [r, setR] = useState({ days: [parseDay(start).getDay()], interval: '1', unit: 'WEEKLY' as 'DAILY' | 'WEEKLY', end: 'count' as 'count' | 'until', count: '8', until: shift(start, 56) });
  const [stuck, setStuck] = useState<Occurrence[] | null>(null);
  const [skip, setSkip] = useState(new Set<string>());
  const [times, setTimes] = useState<Record<string, string>>({});
  /** أي تغيير في الموعد يلغي ما حُل من تعارضات */
  const set = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setStuck(null); setSkip(new Set()); setTimes({}); };
  const setRepeat = (p: Partial<typeof r>) => { setR({ ...r, ...p }); setStuck(null); setSkip(new Set()); setTimes({}); };
  const options = useMemo(() => c.assignments.filter((a) => a.sectionId === f.sectionId).map((a) => ({ value: `${a.sectionSubjectId}|${a.teacherId}`, label: admin ? `${a.subject} — ${a.teacher}` : a.subject })), [c, f.sectionId, admin]);
  const pick = options.length === 1 ? options[0].value : f.pick;
  const people = c.sections.find((s) => s.id === f.sectionId)?.students ?? [];
  const weekly = freq === 'WEEKLY' || freq === 'BIWEEKLY' || (freq === 'CUSTOM' && r.unit === 'WEEKLY');
  const repeat = freq ? {
    frequency: weekly ? 'WEEKLY' : 'DAILY', interval: freq === 'BIWEEKLY' ? 2 : freq === 'CUSTOM' ? Number(r.interval) : 1, weekdays: weekly ? r.days : undefined,
    ...(r.end === 'count' ? { count: Number(r.count) } : { until: r.until }),
  } : undefined;
  const left = stuck?.filter((o) => o.issues.length && !skip.has(o.date) && (times[o.date] ?? o.startTime) === o.startTime).length;
  const ready = pick && f.date && f.startTime && f.minutes && (!some || students.length) && (!trial || students.length === 1) && (!weekly || r.days.length) && !left;
  const submit = async () => {
    const [sectionSubjectId, teacherId] = pick.split('|');
    const res = await save('/schedule/lessons', {
      sectionSubjectId, teacherId, studentIds: some ? students : undefined, isTrial: trial || undefined, makeupForId: makeup?.id, title: f.title || undefined, description: f.description || undefined, date: f.date, startTime: f.startTime, durationMinutes: Number(f.minutes), timezone: f.tz,
      online: f.online, meetingProvider: f.online ? (f.platform ?? undefined) : undefined, room: !f.online && f.room ? f.room : undefined, repeat, skipDates: repeat && skip.size ? [...skip] : undefined,
      overrides: repeat && Object.keys(times).length ? Object.entries(times).filter(([d, t]) => t && !skip.has(d)).map(([date, startTime]) => ({ date, startTime })) : undefined,
    });
    if (res?.needsResolution) return setStuck(res.occurrences!);
    if (res) { onSaved(); onClose(); }
  };
  if (!c.assignments.length) return <Modal open onClose={onClose} title={tx('حصة جديدة')}><p className="text-sm text-slate-700">{admin ? tx('لا مواد مسندة لمعلمين بعد. أسند المعلمين أولاً من صفحة توزيع المعلمين.') : tx('لم تُسند إليك مواد بعد. تواصل مع الإدارة.')}</p></Modal>;
  return (
    <Modal open size="lg" onClose={onClose} title={makeup ? tx('تعويض عن: {0}', makeup.title) : tx('حصة جديدة')} footer={<><Button loading={saving} disabled={!ready} onClick={submit}>{tx('حفظ وإشعار الأهل')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('الصف')} required><Select value={f.sectionId} disabled={!!makeup} onChange={(e) => { set({ sectionId: e.target.value, pick: '' }); setStudents([]); }} placeholder={tx('اختر الصف')} options={c.sections.map((s) => ({ value: s.id, label: tr(s.name) }))} /></Field>
          <Field label={admin ? tx('المادة والمعلم') : tx('المادة')} required><Select value={pick} disabled={!f.sectionId || !!makeup} onChange={(e) => set({ pick: e.target.value })} placeholder={tx('اختر المادة')} options={options} /></Field>
        </div>
        <div>
          <div className="mb-1 text-sm font-medium text-slate-700">{tx('الطلاب')}</div>
          {!makeup && <div className="mb-3"><Checkbox label={tx('حصة تجريبية مجانية لطالب واحد (لا تُحسم من رصيده، ومرة واحدة لكل طالب)')} checked={trial} onChange={(on) => { setTrial(on); if (on) { setSome(true); setFreq(''); setStudents(students.slice(0, 1)); } }} /></div>}
          <div className="flex flex-wrap gap-4 text-sm">
            {(trial ? [true] : [false, true]).map((v) => <label key={String(v)} className="inline-flex cursor-pointer items-center gap-2"><input type="radio" name="who" className="h-4 w-4 accent-brand-700" checked={some === v} onChange={() => { setSome(v); setStuck(null); }} />{v ? tx('طلاب مختارون') : tx('كل طلاب الصف')}</label>)}
          </div>
          {some && (
            <div className="mt-2 rounded-lg border border-slate-200 p-2">
              {people.length > 8 && <SearchInput className="mb-2" value={find} onChange={setFind} />}
              {!people.length && <p className="p-2 text-sm text-slate-600">{f.sectionId ? tx('لا يوجد طلاب في هذا الصف') : tx('اختر الصف أولاً')}</p>}
              <div className="grid max-h-44 gap-2 overflow-y-auto p-1 sm:grid-cols-2">{people.filter((s) => s.fullName.includes(find.trim())).map((s) => <Checkbox key={s.id} label={s.fullName} checked={students.includes(s.id)} onChange={(on) => setStudents(on ? (trial ? [s.id] : [...students, s.id]) : students.filter((x) => x !== s.id))} />)}</div>
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={tx('التاريخ')} required><Input type="date" min={isoDate()} value={f.date} onChange={(e) => { set({ date: e.target.value }); if (e.target.value && r.days.length <= 1) setR({ ...r, days: [parseDay(e.target.value).getDay()] }); }} /></Field>
          <Field label={tx('البداية')} required><Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} /></Field>
          <Field label={tx('المدة بالدقائق')} required><Input type="number" min={10} max={300} step={5} value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} /></Field>
          <ZoneSelect school={c.timezone} value={f.tz} onChange={(tz) => set({ tz })} />
        </div>
        {!trial && !makeup && <div className="space-y-3">
          <Field label={tx('التكرار')}><Select value={freq} onChange={(e) => { setFreq(e.target.value as Freq); setRepeat({}); }} options={[{ value: '', label: tx('مرة واحدة') }, { value: 'DAILY', label: tx('كل يوم') }, { value: 'WEEKLY', label: tx('كل أسبوع') }, { value: 'BIWEEKLY', label: tx('كل أسبوعين') }, { value: 'CUSTOM', label: tx('مخصص') }]} /></Field>
          {freq === 'CUSTOM' && <div className="flex flex-wrap items-center gap-2 text-sm">{tx('كل')}<div className="w-20"><Input type="number" min={1} max={12} aria-label={tx('عدد الأيام أو الأسابيع')} value={r.interval} onChange={(e) => setRepeat({ interval: e.target.value })} /></div><div className="w-32"><Select aria-label={tx('وحدة التكرار')} value={r.unit} onChange={(e) => setRepeat({ unit: e.target.value as 'DAILY' | 'WEEKLY' })} options={[{ value: 'DAILY', label: tx('يوم') }, { value: 'WEEKLY', label: tx('أسبوع') }]} /></div></div>}
          {weekly && <div className="flex flex-wrap gap-x-4 gap-y-2">{DAY_NAMES.map((n, d) => <Checkbox key={n} label={n} checked={r.days.includes(d)} onChange={(on) => setRepeat({ days: on ? [...r.days, d].sort() : r.days.filter((x) => x !== d) })} />)}</div>}
          {freq && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={tx('ينتهي')}><Select value={r.end} onChange={(e) => setRepeat({ end: e.target.value as 'count' | 'until' })} options={[{ value: 'count', label: tx('بعد عدد من الحصص') }, { value: 'until', label: tx('في تاريخ') }]} /></Field>
              {r.end === 'count' ? <Field label={tx('عدد الحصص')} required><Input type="number" min={1} max={200} value={r.count} onChange={(e) => setRepeat({ count: e.target.value })} /></Field> : <Field label={tx('آخر تاريخ')} required><Input type="date" min={f.date} value={r.until} onChange={(e) => setRepeat({ until: e.target.value })} /></Field>}
            </div>
          )}
        </div>}
        {stuck && <ResolveList list={stuck} skip={skip} onSkip={(d) => setSkip((s) => { const n = new Set(s); if (!n.delete(d)) n.add(d); return n; })} retime={times} onRetime={(d, t) => setTimes({ ...times, [d]: t })} skipText={tx('تخطي هذا اليوم')} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={tx('عنوان الحصة')} hint={tx('اختياري. بلا عنوان يظهر اسم المادة')}><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <div className="flex items-end pb-2"><Checkbox label={tx('حصة مباشرة عبر الإنترنت')} checked={f.online} onChange={(online) => setF({ ...f, online })} /></div>
          {f.online && pick && <div className="sm:col-span-2"><PlatformSelect key={pick} teacherId={pick.split('|')[1]} minutes={Number(f.minutes)} value={f.platform} onChange={(platform) => setF({ ...f, platform })} /></div>}
          {!f.online && <Field label={tx('القاعة')}><Input maxLength={30} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>}
          <Field className="sm:col-span-2" label={tx('الوصف')} hint={tx('اختياري، يظهر للأهل')}><Textarea rows={2} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        </div>
      </div>
    </Modal>
  );
}
