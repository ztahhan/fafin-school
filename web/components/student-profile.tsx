'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Mail, Printer } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { MessageLink } from './communication';
import { NotesList, ParentHomeworkList, StudentAttendance, StudentFull, StudentGrades, StudentInfo } from './student';
import { TranscriptReport } from './reports';
import { TimetableGrid, TTData } from './timetable';
import { PhoneText } from './phone';
import { AchievementGallery } from './rewards';
import { StudentOverview } from './student-overview';
import { StudentLearning } from './learning/student';
import { StudentQuran } from './learning/quran';
import { StudentAnalytics } from './analytics';
import { Button, Card, DataState, PageHeader, Tabs } from './ui';
import { sectionLabel } from './pickers';

/** ملف الطالب للأستاذ (ضمن نطاقه) ولولي الأمر (لأبنائه فقط) — الخادم يفرض النطاق */
export function StudentProfile({ id, back }: { id: string; back: string }) {
  const { me, can } = useSession();
  const q = useApi<StudentFull>(`/students/${id}`);
  const isParent = me.role === 'PARENT';
  const [tab, setTab] = useState(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')) ?? 'info');
  const tabs = [
    { value: 'info', label: tx('البيانات') },
    ...(can('learning.view') ? [{ value: 'overview', label: tx('ملخص التعلّم') }, { value: 'learning', label: tx('التعلّم') }, { value: 'achievements', label: tx('الإنجازات') }, { value: 'quran', label: tx('القرآن') }] : []),
    ...(can('assessments.view') ? [{ value: 'grades', label: tx('العلامات') }] : []),
    ...(can('attendance.view') ? [{ value: 'attendance', label: tx('الحضور') }] : []),
    ...(can('notes.view') ? [{ value: 'notes', label: tx('الملاحظات') }] : []),
    ...(isParent && can('homework.view') ? [{ value: 'homework', label: tx('الواجبات') }] : []),
    ...(isParent && can('timetable.view') ? [{ value: 'timetable', label: tx('الجدول') }] : []),
    ...(can('reports.view') ? [{ value: 'progress', label: tx('تقرير التقدّم') }, { value: 'transcript', label: tx('كشف العلامات') }] : []),
  ];
  return (
    <DataState {...q}>
      {(s) => {
        const current = s.enrollments.find((e) => e.year.isCurrent);
        return (
          <div className="space-y-4">
            <PageHeader back={back} title={s.fullName} subtitle={`${s.studentNumber}${current ? ` · ${sectionLabel(current.section)}` : ''}`} />
            <Tabs tabs={tabs} value={tab} onChange={setTab} />
            {tab === 'info' && (
              <div className="grid gap-4 lg:grid-cols-3">
                <Card title={tx('بيانات الطالب')} className="lg:col-span-2">
                  <StudentInfo s={s} />
                </Card>
                {!isParent && (
                  <Card title={tx('أولياء الأمور')}>
                    <ul className="space-y-3 text-sm">
                      {s.guardians.map((g) => (
                        <li key={g.guardian.id} className="flex items-center justify-between gap-2">
                          <div>
                            <div className="font-medium">{g.guardian.user.fullName}</div>
                            <div className="text-xs text-slate-500">{g.relation}{g.guardian.user.phone && <> · <PhoneText value={g.guardian.user.phone} /></>}</div>
                          </div>
                          {can('messages.use') && (
                            <MessageLink userId={g.guardian.user.id} studentId={s.id}>
                              <Button size="sm" variant="secondary"><Mail className="h-3.5 w-3.5" /> {tx('مراسلة')}</Button>
                            </MessageLink>
                          )}
                        </li>
                      ))}
                      {!s.guardians.length && <li className="text-slate-400">{tx('لا يوجد ولي أمر مرتبط')}</li>}
                    </ul>
                  </Card>
                )}
              </div>
            )}
            {tab === 'overview' && <StudentOverview studentId={id} />}
            {tab === 'achievements' && <AchievementGallery studentId={id} />}
            {tab === 'learning' && <StudentLearning studentId={id} />}
            {tab === 'quran' && <StudentQuran studentId={id} />}
            {tab === 'grades' && <StudentGrades studentId={id} />}
            {tab === 'attendance' && <StudentAttendance studentId={id} />}
            {tab === 'notes' && <NotesList query={qs({ studentId: id })} canAdd={!isParent} studentId={id} />}
            {tab === 'homework' && <ParentHomeworkList studentId={id} />}
            {tab === 'timetable' && <ChildTimetable studentId={id} />}
            {tab === 'progress' && <StudentAnalytics id={id} />}
            {tab === 'transcript' && (
              <div className="space-y-3">
                <div className="no-print flex justify-end">
                  <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة / PDF')}</Button>
                </div>
                <TranscriptReport studentId={id} />
              </div>
            )}
          </div>
        );
      }}
    </DataState>
  );
}

export function ChildTimetable({ studentId }: { studentId: string }) {
  const q = useApi<TTData>(`/timetable/my${qs({ studentId })}`);
  return (
    <DataState {...q}>
      {(d) => (
        <Card className="print-area">
          <TimetableGrid data={d} mode="section" />
        </Card>
      )}
    </DataState>
  );
}
