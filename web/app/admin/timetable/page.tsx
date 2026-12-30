'use client';
import { tx } from '@/lib/i18n';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Printer } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { DAY_NAMES } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { SectionSelect, sectionLabel } from '@/components/pickers';
import { GenerateTimetable, useTeacherOptions } from '@/components/section-form';
import { Conflicts, Leaves, LessonSettings } from '@/components/lesson-admin';
import { LessonCalendar } from '@/components/lesson-calendar';
import { PlanLesson } from '@/components/lesson-planner';
import { AvailabilityEditor } from '@/components/lessons';
import { Replacements, TeacherLimits } from '@/components/replacements';
import { TimetableGrid, TTData, TTEntry } from '@/components/timetable';
import { Button, Card, DataState, Field, Input, Loading, Modal, PageHeader, Select, Tabs } from '@/components/ui';

interface SectionFull {
  id: string;
  name: string;
  gradeLevel: { name: string };
  year: { status: string };
  subjects: { id: string; weeklyPeriods: number; subject: { name: string }; assignments: { teacher: { id: string; user: { fullName: string } } }[] }[];
}

export default function TimetablePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Timetable />
    </Suspense>
  );
}

const TABS = [{ value: 'lessons', label: tx('التقويم') }, { value: 'weekly', label: tx('الجدول الأسبوعي') }, { value: 'times', label: tx('أوقات المعلمين') }, { value: 'leaves', label: tx('الغياب') }, { value: 'replacements', label: tx('البدلاء') }, { value: 'conflicts', label: tx('التعارضات') }, { value: 'settings', label: tx('الإعدادات') }];

function Timetable() {
  const params = useSearchParams();
  const { can } = useSession();
  const tabs = TABS.filter((t) => can('timetable.manage') || !['conflicts', 'settings', 'replacements'].includes(t.value));
  const asked = params.get('view');
  const [view, setView] = useState(tabs.find((t) => t.value === asked)?.value ?? (params.get('section') || params.get('teacher') ? 'weekly' : 'lessons'));
  const [plan, setPlan] = useState(false);
  return (
    <div>
      <PageHeader title={tx('الجدول الدراسي')} actions={view === 'weekly' && <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة')}</Button>} />
      <Tabs value={view} onChange={setView} tabs={tabs} />
      {view === 'lessons' && <LessonCalendar actions={(reload, _, day) => can('lessons.create') && <><Button size="sm" onClick={() => setPlan(true)}><Plus className="h-4 w-4" /> {tx('حصة جديدة')}</Button>{plan && <PlanLesson day={day} onClose={() => setPlan(false)} onSaved={reload} />}</>} />}
      {view === 'weekly' && <Weekly />}
      {view === 'times' && <TeacherTimes />}
      {view === 'leaves' && <Leaves />}
      {view === 'replacements' && <Replacements />}
      {view === 'conflicts' && <Conflicts />}
      {view === 'settings' && <LessonSettings />}
    </div>
  );
}

function TeacherTimes() {
  const [teacherId, setTeacherId] = useState('');
  return (
    <div className="space-y-4">
      <Select className="w-60" aria-label={tx('المعلم')} value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('اختر المعلم')} options={useTeacherOptions()} />
      {teacherId && <TeacherLimits key={`l${teacherId}`} teacherId={teacherId} />}
      {teacherId && <AvailabilityEditor key={teacherId} filter={{ teacherId }} hint={tx('الأوقات التي تناسب هذا المعلم. يمكنه تعديلها من حسابه.')} />}
    </div>
  );
}

function Weekly() {
  const params = useSearchParams();
  const [mode, setMode] = useState<'section' | 'teacher'>(params.get('teacher') ? 'teacher' : 'section');
  const [sectionId, setSectionId] = useState(params.get('section') ?? '');
  const [teacherId, setTeacherId] = useState(params.get('teacher') ?? '');
  const teachers = useTeacherOptions();
  const { can } = useSession();
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <Select className="w-40" value={mode} onChange={(e) => setMode(e.target.value as 'section' | 'teacher')} options={[{ value: 'section', label: tx('جدول صف') }, { value: 'teacher', label: tx('جدول أستاذ') }]} />
        {mode === 'section' ? <SectionSelect className="w-60" value={sectionId} onChange={setSectionId} /> : <Select className="w-60" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} placeholder={tx('اختر الأستاذ')} options={teachers} />}
      </div>
      {mode === 'section' && sectionId && <SectionTimetable key={sectionId} sectionId={sectionId} manage={can('timetable.manage')} />}
      {mode === 'teacher' && teacherId && <TeacherTimetable key={teacherId} teacherId={teacherId} title={teachers.find((t) => t.value === teacherId)?.label ?? ''} />}
      {!(mode === 'section' ? sectionId : teacherId) && <Card><p className="text-sm text-slate-500">{tx('اختر {0} لعرض الجدول.', mode === 'section' ? tx('صف') : tx('أستاذاً'))}</p></Card>}
    </div>
  );
}

function useDeleteEntry(reload: () => void) {
  const fb = useFeedback();
  return async (e: TTEntry) => {
    if (!(await fb.confirm({ title: tx('حذف الحصة'), message: tx('حذف حصة {0} يوم {1} الحصة {2}؟', e.sectionSubject.subject.name, DAY_NAMES[e.day], e.periodNo), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/timetable/${e.id}`);
      fb.success(tx('تم حذف الحصة'));
      reload();
    } catch (err) {
      fb.error(err);
    }
  };
}

function SectionTimetable({ sectionId, manage }: { sectionId: string; manage: boolean }) {
  const tt = useApi<TTData>(`/timetable/section/${sectionId}`);
  const sec = useApi<SectionFull>(`/sections/${sectionId}`);
  const [slot, setSlot] = useState<{ day: number; period: number } | null>(null);
  const del = useDeleteEntry(tt.reload);
  const writable = manage && sec.data?.year.status !== 'ARCHIVED';
  return (
    <DataState {...tt}>
      {(data) => (
        <div className="print-area space-y-4">
          <Card title={sec.data ? tx('جدول {0}', sectionLabel(sec.data)) : tx('جدول الصف')} actions={writable && <GenerateTimetable sectionId={sectionId} onDone={tt.reload} />}>
            <TimetableGrid data={data} mode="section" onAdd={writable ? (day, period) => setSlot({ day, period }) : undefined} onDelete={writable ? del : undefined} />
          </Card>
          {sec.data && (
            <Card title={tx('توزيع الحصص على المواد')} className="no-print">
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {sec.data.subjects.map((s) => {
                  const placed = data.entries.filter((e) => e.sectionSubjectId === s.id).length;
                  const ok = placed === s.weeklyPeriods;
                  return (
                    <div key={s.id} className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${ok ? 'border-emerald-200 bg-emerald-50' : placed > s.weeklyPeriods ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
                      <span>{s.subject.name}</span>
                      <span className="font-semibold">{placed}/{s.weeklyPeriods}</span>
                    </div>
                  );
                })}
              </div>
            </Card>
          )}
          {slot && sec.data && <AddEntry section={sec.data} slot={slot} onClose={() => setSlot(null)} onSaved={tt.reload} />}
        </div>
      )}
    </DataState>
  );
}

function TeacherTimetable({ teacherId, title }: { teacherId: string; title: string }) {
  const tt = useApi<TTData>(`/timetable/teacher/${teacherId}`);
  const { can } = useSession();
  const del = useDeleteEntry(tt.reload);
  return (
    <DataState {...tt}>
      {(data) => (
        <Card title={tx('جدول الأستاذ {0} ({1} حصة أسبوعياً)', title, data.entries.length)} className="print-area">
          <TimetableGrid data={data} mode="teacher" onDelete={can('timetable.manage') ? del : undefined} />
        </Card>
      )}
    </DataState>
  );
}

function AddEntry({ section, slot, onClose, onSaved }: { section: SectionFull; slot: { day: number; period: number }; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const assigned = section.subjects.filter((s) => s.assignments.length > 0);
  const [ssId, setSsId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [room, setRoom] = useState('');
  const [saving, setSaving] = useState(false);
  const ss = assigned.find((s) => s.id === ssId);
  const save = async () => {
    setSaving(true);
    try {
      await api.post('/timetable', { sectionSubjectId: ssId, teacherId: teacherId || ss?.assignments[0]?.teacher.id, day: slot.day, periodNo: slot.period, room: room || undefined });
      fb.success(tx('تمت إضافة الحصة'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('إضافة حصة — {0}، الحصة {1}', DAY_NAMES[slot.day], slot.period)} footer={<><Button onClick={save} loading={saving} disabled={!ssId}>{tx('إضافة')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        {assigned.length === 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('لا توجد مواد مسندة لأساتذة في هذا الصف. أسند الأساتذة أولاً من صفحة توزيع الأساتذة.')}</p>}
        <Field label={tx('المادة')} required hint={tx('تظهر فقط المواد المسندة إلى أستاذ')}>
          <Select
            value={ssId}
            onChange={(e) => {
              setSsId(e.target.value);
              setTeacherId('');
            }}
            placeholder={tx('اختر المادة')}
            options={assigned.map((s) => ({ value: s.id, label: `${s.subject.name} — ${s.assignments.map((a) => a.teacher.user.fullName).join(tx('، '))}` }))}
          />
        </Field>
        {ss && ss.assignments.length > 1 && (
          <Field label={tx('الأستاذ')}>
            <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} options={ss.assignments.map((a) => ({ value: a.teacher.id, label: a.teacher.user.fullName }))} />
          </Field>
        )}
        <Field label={tx('القاعة')}>
          <Input value={room} onChange={(e) => setRoom(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
