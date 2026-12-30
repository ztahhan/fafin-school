'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowRight, CalendarClock, CheckCheck, ClipboardCheck, Pencil, RefreshCw, RotateCcw, Trash2, UserX, Video, XCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { ATTENDANCE_COLORS, ATTENDANCE_LABELS, DAY_NAMES, fmtDate, fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from './feedback';
import { MEETING_NAMES } from './meetings';
import { MeetingLink, PlatformSelect, SYNC, Sync, SyncNote } from './meeting-platform';
import { PlanLesson } from './lesson-planner';
import { CancelLesson, dayTitle, JoinLesson, kindLabel, Lesson, lessonTitle, MoveLesson, Saved, Scope, ScopeSelect, STATE, stateLabel, time, Times, useSaveLesson } from './lessons';
import { LessonReports } from './lesson-reports';
import { sectionLabel } from './pickers';
import { ReplacementHistory } from './replacements';
import { Badge, Button, Card, Checkbox, DataState, ErrorBox, Field, Input, LinkButton, Loading, Modal, PageHeader, Select, Textarea } from './ui';

interface Detail extends Lesson {
  timezone: string; description: string | null; sectionSubjectId: string; fromTimetable: boolean;
  students: { id: string; fullName: string; attendance?: string | null }[];
  series: { frequency: 'DAILY' | 'WEEKLY'; interval: number; weekdays: number[]; until: string | null; count: number | null; total: number; left: number } | null;
  createdAt: string; updatedAt: string; createdBy: string | null; changedBy: string | null;
}

const ZOOM_TEXT: Record<Lesson['zoom'], { label: string; color: 'gray' | 'green' | 'amber' | 'blue' | 'red' }> = {
  OFF: { label: tx('حضورية'), color: 'gray' },
  PENDING: { label: tx('يُنشأ الاجتماع قبل الموعد'), color: 'amber' },
  ERROR: { label: tx('تعذر إنشاء الاجتماع'), color: 'red' },
  CREATED: { label: tx('الاجتماع جاهز'), color: 'green' },
  STARTED: { label: tx('الاجتماع بدأ'), color: 'green' },
  ENDED: { label: tx('انتهى الاجتماع'), color: 'gray' },
};
const repeatText = (s: NonNullable<Detail['series']>) => {
  const days = s.weekdays.map((d) => DAY_NAMES[d]).join(tx('، '));
  const every = s.frequency === 'DAILY' ? (s.interval === 1 ? tx('كل يوم') : tx('كل {0} أيام', s.interval)) : s.interval === 1 ? tx('كل أسبوع') : s.interval === 2 ? tx('كل أسبوعين') : tx('كل {0} أسابيع', s.interval);
  return days ? `${every}: ${days}` : every;
};

export function LessonDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { base } = useSession();
  const q = useApi<Detail>(`/schedule/${id}`);
  return (
    <div className="max-w-5xl">
      <Link href={`${base}/timetable`} className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"><ArrowRight className="h-4 w-4 ltr:rotate-180" /> {tx('الجدول الدراسي')}</Link>
      <DataState {...q}>{(l) => <Body l={l} reload={q.reload} />}</DataState>
    </div>
  );
}

function Body({ l, reload }: { l: Detail; reload: () => void }) {
  const { me, base, can } = useSession(), parent = me.role === 'PARENT', admin = me.role === 'ADMIN';
  const [act, setAct] = useState<'move' | 'cancel' | 'edit' | 'makeup' | null>(null);
  const { save, saving } = useSaveLesson(), [rev, setRev] = useState(0);
  const fb = useFeedback();
  const upcoming = ['SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'REPLACEMENT_PENDING', 'ZOOM_FAILED'].includes(l.state), begun = ['IN_PROGRESS', 'ENDED', 'COMPLETED', 'NO_SHOW'].includes(l.state);
  const absence = async () => {
    const r = await fb.confirm({ title: admin ? tx('طلب معلم بديل') : tx('لا أستطيع إعطاء الحصة'), message: admin ? tx('يُبحث عن معلم يدرّس المادة وقته خالٍ.') : tx('تُبلّغ الإدارة لتختار بديلاً. تبقى الحصة باسمك حتى يُعيّن غيرك.'), reason: { label: tx('السبب'), minLength: 3 } });
    if (r && (await save(`/schedule/${l.id}/absence`, { reason: r.reason }))) reload();
  };
  const facts: [string, React.ReactNode][] = [
    [tx('المادة'), l.subject],
    [tx('المعلم'), l.teacher.fullName],
    [tx('الصف'), sectionLabel(l.section)],
    [tx('موعد الحصة'), <span key="d">{dayTitle(new Date(l.startsAt), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}<Times l={l} tz={l.timezone} /></span>],
    [tx('مدة الحصة'), tx('{0} دقيقة', l.durationMinutes)],
    [tx('نوع الحصة'), kindLabel(l) ?? tx('الصف كله')],
    ...(l.room ? [[tx('القاعة'), l.room] as [string, React.ReactNode]] : []),
    ...(l.previousStartsAt ? [[tx('الموعد السابق'), `${dayTitle(new Date(l.previousStartsAt))}، ${time(l.previousStartsAt)}`] as [string, React.ReactNode]] : []),
    ...(l.series ? [[tx('التكرار'), <span key="r">{repeatText(l.series)}<span className="block text-xs text-slate-500">{tx('بقي {0} من {1}', l.series.left, l.series.total)}</span></span>] as [string, React.ReactNode]] : []),
    ...(l.childAttendance ? [[tx('الحضور'), ATTENDANCE_LABELS[l.childAttendance]] as [string, React.ReactNode]] : []),
  ];
  return (
    <div className="space-y-4">
      <PageHeader title={lessonTitle(l)} subtitle={<span className="flex flex-wrap items-center gap-2"><Badge color={STATE[l.state].color}>{stateLabel(l, parent)}</Badge>{l.live && l.state !== 'CANCELLED' && <Badge color={ZOOM_TEXT[l.zoom].color}><Video className="me-1 h-3 w-3" />{ZOOM_TEXT[l.zoom].label}</Badge>}</span>} />
      {l.status === 'CANCELLED' && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">{tx('أُلغيت هذه الحصة.')}{l.reason && ` ${tx('السبب: {0}', l.reason)}`}</p>}
      {l.status !== 'CANCELLED' && l.live && <div className="empty:hidden"><JoinLesson l={l} hint /></div>}
      <div className="flex flex-wrap gap-2 empty:hidden">
        {l.canManage && upcoming && (
          <>
            {l.state === 'SCHEDULED' && <Button loading={saving} onClick={async () => { if (await save(`/schedule/${l.id}/confirm`, {})) reload(); }}><CheckCheck className="h-4 w-4" /> {tx('تأكيد الموعد')}</Button>}
            <Button variant="secondary" onClick={() => setAct('edit')}><Pencil className="h-4 w-4" /> {tx('تعديل')}</Button>
            <Button variant="secondary" onClick={() => setAct('move')}><CalendarClock className="h-4 w-4" /> {tx('تغيير الموعد')}</Button>
            {l.state !== 'REPLACEMENT_PENDING' && (!admin || can('timetable.manage')) && <Button variant="secondary" onClick={absence}><UserX className="h-4 w-4" /> {admin ? tx('طلب معلم بديل') : tx('لا أستطيع إعطاء الحصة')}</Button>}
            {can('lessons.cancel') && <Button variant="ghost" className="text-red-600" onClick={() => setAct('cancel')}><XCircle className="h-4 w-4" /> {tx('إلغاء الحصة')}</Button>}
          </>
        )}
        {admin && l.state === 'REPLACEMENT_PENDING' && can('timetable.manage') && <LinkButton variant="primary" href="/admin/timetable?view=replacements">{tx('اختيار بديل')}</LinkButton>}
        {l.canManage && can('lessons.cancel') && l.status === 'CANCELLED' && +new Date(l.startsAt) > Date.now() && <Button variant="secondary" loading={saving} onClick={async () => { if (await save(`/schedule/${l.id}/restore`, {})) reload(); }}><RotateCcw className="h-4 w-4" /> {tx('إعادة الحصة')}</Button>}
        {l.canManage && l.status === 'CANCELLED' && can('lessons.create') && !l.isTrial && <Button onClick={() => setAct('makeup')}><CalendarClock className="h-4 w-4" /> {tx('حصة تعويض')}</Button>}
        {!parent && begun && can('attendance.record') && <LinkButton variant={l.state === 'ENDED' ? 'primary' : 'secondary'} href={`${base}/attendance?section=${l.section.id}&period=${l.periodNo}&date=${l.date}`}><ClipboardCheck className="h-4 w-4" /> {l.state === 'COMPLETED' || l.state === 'NO_SHOW' ? tx('تعديل الحضور') : tx('تسجيل الحضور')}</LinkButton>}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {l.online && l.status !== 'CANCELLED' && +new Date(l.endsAt) > Date.now() && <MeetingLink lessonId={l.id} version={`${l.updatedAt}${l.zoom}${l.syncState}${rev}`} />}
        <Card title={tx('تفاصيل الحصة')}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 text-sm">{facts.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="font-medium text-slate-800">{v}</dd></div>)}</dl>
          {l.description && <p className="mt-4 whitespace-pre-line border-t border-slate-100 pt-4 text-sm text-slate-700">{l.description}</p>}
          {l.reason && l.status !== 'CANCELLED' && <p className="mt-3 text-sm text-slate-600">{tx('السبب: {0}', l.reason)}</p>}
          {!parent && <p className="mt-4 text-xs text-slate-500">{[l.fromTimetable ? tx('من الجدول الأسبوعي') : l.createdBy && tx('أضافها {0} في {1}', l.createdBy, fmtDate(l.createdAt)), l.changedBy && tx('آخر تعديل: {0}، {1}', l.changedBy, fmtDateTime(l.updatedAt))].filter(Boolean).join(' · ')}</p>}
        </Card>
        {!parent && (
          <Card title={tx('الطلاب ({0})', l.students.length)} padded={false}>
            {l.attendance && <p className="border-b border-slate-100 px-4 py-2 text-xs text-slate-600">{[['PRESENT', l.attendance.present], ['LATE', l.attendance.late], ['LEFT_EARLY', l.attendance.leftEarly], ['ABSENT', l.attendance.absent], ['EXCUSED', l.attendance.excused], ['REVIEW', l.attendance.review]].filter(([, n]) => n).map(([k, n]) => `${ATTENDANCE_LABELS[k as string]}: ${n}`).join(' · ')}</p>}
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {l.students.map((s) => <li key={s.id} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"><Link className="hover:text-brand-700 hover:underline" href={`${base}/students/${s.id}`}>{s.fullName}</Link>{s.attendance && <Badge color={ATTENDANCE_COLORS[s.attendance]}>{ATTENDANCE_LABELS[s.attendance]}</Badge>}</li>)}
              {!l.students.length && <li className="px-4 py-3 text-sm text-slate-600">{tx('لا يوجد طلاب في هذا الصف')}</li>}
            </ul>
          </Card>
        )}
        {begun && <LessonReports lessonId={l.id} parent={parent} editable={!parent && can('attendance.record') && l.status !== 'CANCELLED'} />}
        {!parent && <ReplacementHistory lessonId={l.id} />}
        {l.canManage && l.online && <MeetingPanel key={`${l.updatedAt}${l.meetingProvider}`} l={l} admin={admin} onChange={() => { setRev(rev + 1); reload(); }} />}
      </div>
      {act === 'makeup' && <PlanLesson makeup={{ id: l.id, sectionId: l.section.id, pick: `${l.sectionSubjectId}|${l.teacher.id}`, minutes: l.durationMinutes, students: l.kind === 'CLASS' ? [] : l.students.map((s) => s.id), title: lessonTitle(l) }} onClose={() => setAct(null)} onSaved={reload} />}
      {act === 'move' && <MoveLesson lesson={l} school={l.timezone} onClose={() => setAct(null)} onSaved={reload} />}
      {act === 'cancel' && <CancelLesson lesson={l} onClose={() => setAct(null)} onSaved={reload} />}
      {act === 'edit' && <EditLesson l={l} onClose={() => setAct(null)} onSaved={reload} />}
    </div>
  );
}

interface Choices {
  assignments: { sectionSubjectId: string; teacherId: string; teacher: string }[];
  sections: { id: string; students: { id: string; fullName: string }[] }[];
}
function EditLesson({ l, onClose, onSaved }: { l: Detail; onClose: () => void; onSaved: () => void }) {
  const { can } = useSession();
  const q = useApi<Choices>('/schedule/choices');
  const { save, saving } = useSaveLesson();
  const [f, setF] = useState({ title: l.title ?? '', description: l.description ?? '', room: l.room ?? '', online: l.online, teacherId: l.teacher.id, meetingProvider: l.platform });
  const [students, setStudents] = useState(l.kind === 'CLASS' ? [] : l.students.map((s) => s.id));
  const [scope, setScope] = useState<Scope>('ONE');
  const people = q.data?.sections.find((s) => s.id === l.section.id)?.students ?? [];
  const teachers = (q.data?.assignments ?? []).filter((a) => a.sectionSubjectId === l.sectionSubjectId).map((a) => ({ value: a.teacherId, label: a.teacher }));
  const changed = l.kind !== 'CLASS' && [...students].sort().join() !== l.students.map((s) => s.id).sort().join();
  const submit = async () => {
    // يُرسل ما تغيّر فقط: التعديل على السلسلة لا يمحو ما خُصصت به حصة منها
    const body = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== (k === 'teacherId' ? l.teacher.id : k === 'meetingProvider' ? l.platform : ((l as unknown as Record<string, unknown>)[k] ?? ''))));
    if (!Object.keys(body).length && !changed) return onClose();
    if (await save(`/schedule/${l.id}`, { ...body, ...(changed && { studentIds: students }), scope }, 'patch')) { onSaved(); onClose(); }
  };
  return (
    <Modal open size="lg" onClose={onClose} title={tx('تعديل حصة {0}', lessonTitle(l))} footer={<><Button loading={saving} disabled={l.kind !== 'CLASS' && !students.length} onClick={submit}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2 empty:hidden"><ScopeSelect lesson={l} value={scope} onChange={setScope} /></div>
        <Field label={tx('عنوان الحصة')} hint={tx('اختياري. بلا عنوان يظهر اسم المادة')}><Input maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        {can('timetable.manage') && teachers.length > 0 && <Field label={tx('المعلم')}><Select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })} options={teachers.some((t) => t.value === l.teacher.id) ? teachers : [{ value: l.teacher.id, label: l.teacher.fullName }, ...teachers]} /></Field>}
        <Field label={tx('القاعة')}><Input maxLength={30} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} /></Field>
        <div className="flex items-end pb-2"><Checkbox label={tx('حصة مباشرة عبر الإنترنت')} checked={f.online} onChange={(online) => setF({ ...f, online })} /></div>
        {f.online && <div className="sm:col-span-2"><PlatformSelect key={f.teacherId} teacherId={f.teacherId} minutes={l.durationMinutes} value={f.meetingProvider} onChange={(meetingProvider) => setF({ ...f, meetingProvider })} /></div>}
        <Field className="sm:col-span-2" label={tx('الوصف')} hint={tx('اختياري، يظهر للأهل')}><Textarea rows={3} maxLength={1000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        {l.kind !== 'CLASS' && (
          <div className="sm:col-span-2">
            <div className="mb-1 text-sm font-medium text-slate-700">{tx('الطلاب')}</div>
            <div className="grid max-h-44 gap-2 overflow-y-auto rounded-lg border border-slate-200 p-3 sm:grid-cols-2">{people.map((s) => <Checkbox key={s.id} label={s.fullName} checked={students.includes(s.id)} onChange={(on) => setStudents(on ? [...students, s.id] : students.filter((x) => x !== s.id))} />)}</div>
          </div>
        )}
      </div>
    </Modal>
  );
}

interface Meeting {
  enabled: boolean; online: boolean; error: string | null; provider: string; sync: Sync | null;
  meeting: { zoomId: string; password: string | null; joinUrl: string; status: string; syncedAt: string | null; host: { id: string; email: string } | null; participants: { name: string | null; joinedAt: string; leftAt: string | null }[] } | null;
}
/** معلومات الاجتماع لمن يدير الحصة. رابط البدء كمضيف لا يُعرض هنا، بل يُفتح من زر الدخول */
function MeetingPanel({ l, admin, onChange }: { l: Detail; admin: boolean; onChange: () => void }) {
  const fb = useFeedback();
  const { can } = useSession(), hostsOk = admin && can('zoom.manage');
  const q = useApi<Meeting>(`/zoom/lessons/${l.id}/meeting`);
  const hosts = useApi<{ hosts: { id: string; email: string; usable: boolean }[] }>(hostsOk ? '/zoom' : null);
  const [busy, setBusy] = useState(false), [host, setHost] = useState('');
  const open = l.status !== 'CANCELLED' && +new Date(l.endsAt) > Date.now();
  const run = async (fn: () => Promise<Saved>) => {
    setBusy(true);
    try { fb.success(tr((await fn()).message ?? 'تم')); setHost(''); } catch (e) { fb.error(e); } finally { setBusy(false); q.reload(); onChange(); }
  };
  const name = MEETING_NAMES[q.data?.provider ?? 'CENTRAL'], title = tx('اجتماع {0}', name), google = q.data?.provider === 'GOOGLE';
  if (q.data?.provider === 'LINK' && !q.data.meeting) return <Card title={tx('اجتماع الحصة')} className="lg:col-span-2"><p className="text-sm text-slate-700">{q.data.enabled ? tx('لهذا المعلم رابط اجتماع ثابت يستعمله في كل حصصه.') : tx('لم يُربط حساب اجتماعات بعد. تُحفظ الحصة، ويُنشأ اجتماعها بعد الربط.')}</p></Card>;
  if (q.loading && !q.data) return <Card title={title}><Loading /></Card>;
  if (q.error || !q.data) return <Card title={title}><ErrorBox message={q.error ?? ''} onRetry={q.reload} /></Card>;
  const m = q.data.meeting, path = `/zoom/lessons/${l.id}/meeting`;
  return (
    <Card title={title} className="lg:col-span-2">
      {!q.data.enabled ? <p className="text-sm text-slate-700">{tx('لم يُربط حساب {0} بعد. الحصة محفوظة، ويُنشأ اجتماعها تلقائياً بعد الربط.', name)}{admin && can('zoom.manage') && <> <Link className="font-medium text-brand-700 underline" href="/admin/zoom">{tx('تكاملات الاجتماعات')}</Link></>}</p> : (
        <div className="space-y-4 text-sm">
          {q.data.sync && <p className="flex items-center gap-2">{tx('حالة المزامنة')}: <Badge color={SYNC[q.data.sync.state].color}>{SYNC[q.data.sync.state].label}</Badge></p>}
          <SyncNote s={q.data.sync} />
          {q.data.error && !q.data.sync?.lastError && <p className="rounded-lg bg-red-50 p-3 text-red-900">{tr(q.data.error)}</p>}
          {!m && <p className="text-slate-700">{tx('لم يُنشأ الاجتماع بعد. يُنشأ تلقائياً قبل الموعد، ويمكنك إنشاؤه الآن.')}</p>}
          {m && (
            <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr_auto_1fr]">
              <dt className="text-slate-500">{tx('رقم الاجتماع')}</dt><dd dir="ltr" className="tabular text-start font-medium">{m.zoomId}</dd>
              <dt className="text-slate-500">{tx('رمز الدخول')}</dt><dd dir="ltr" className="tabular text-start font-medium">{m.password ?? '—'}</dd>
              {m.host && <><dt className="text-slate-500">{tx('الحساب المضيف')}</dt><dd dir="ltr" className="break-all text-start font-medium">{m.host.email}</dd></>}
              {m.syncedAt && <><dt className="text-slate-500">{tx('آخر مزامنة')}</dt><dd className="font-medium">{fmtDateTime(m.syncedAt)}</dd></>}
            </dl>
          )}
          {open && (
            <div className="flex flex-wrap items-center gap-2">
              {!m && <Button size="sm" loading={busy} onClick={() => run(() => api.post(path, {}))}><Video className="h-4 w-4" /> {tx('إنشاء الاجتماع الآن')}</Button>}
              {m && <Button size="sm" variant="secondary" loading={busy} onClick={() => run(() => api.post(`${path}/sync`, {}))}><RefreshCw className="h-4 w-4" /> {tx('مزامنة مع {0}', name)}</Button>}
              {m && <Button size="sm" variant="ghost" className="text-red-600" disabled={busy} onClick={async () => { if (await fb.confirm({ title: tx('حذف الاجتماع'), message: tx('يُحذف الاجتماع وتبقى الحصة في موعدها. يُنشأ اجتماع جديد قبل الموعد ما دامت الحصة مباشرة.'), danger: true, confirmText: tx('حذف') })) run(() => api.del(path)); }}><Trash2 className="h-4 w-4" /> {tx('حذف الاجتماع')}</Button>}
              {hostsOk && q.data.provider === 'CENTRAL' && (hosts.data?.hosts.length ?? 0) > 1 && (
                <div className="flex items-center gap-2">
                  <Select className="w-56" aria-label={tx('مضيف آخر')} value={host} onChange={(e) => setHost(e.target.value)} placeholder={tx('مضيف آخر')} options={hosts.data!.hosts.filter((h) => h.usable && h.id !== m?.host?.id).map((h) => ({ value: h.id, label: h.email }))} />
                  <Button size="sm" variant="secondary" disabled={!host} loading={busy} onClick={() => run(() => api.post(path, { hostId: host }))}>{tx('نقل')}</Button>
                </div>
              )}
            </div>
          )}
          {!!m?.participants.length && (
            <div className="border-t border-slate-100 pt-3">
              <div className="font-medium text-slate-800">{tx('من دخلوا الاجتماع')}</div>
              <p className="mb-2 text-xs text-slate-500">{tx('أسماء كما ظهرت في الاجتماع. للمساعدة فقط، ولا تُحسب حضوراً قبل أن يعتمدها المعلم.')}</p>
              <ul className="space-y-1">{m.participants.map((p, i) => <li key={i}>{p.name ?? '—'} <span className="tabular text-slate-500">{time(p.joinedAt)}{p.leftAt && ` – ${time(p.leftAt)}`}</span></li>)}</ul>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
