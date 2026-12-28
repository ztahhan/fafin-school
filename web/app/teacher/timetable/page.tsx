'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Plus, Printer } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { Leaves } from '@/components/lesson-admin';
import { LessonCalendar, NextLesson } from '@/components/lesson-calendar';
import { PlanLesson } from '@/components/lesson-planner';
import { AvailabilityEditor } from '@/components/lessons';
import { TeacherLimits } from '@/components/replacements';
import { TimetableGrid, TTData } from '@/components/timetable';
import { Button, Card, DataState, PageHeader, Tabs } from '@/components/ui';

export default function TeacherTimetablePage() {
  const [tab, setTab] = useState('lessons');
  const [plan, setPlan] = useState(false);
  const { can } = useSession();
  const q = useApi<TTData>('/timetable/my');
  return (
    <div>
      <PageHeader title={tx('جدولي')} actions={tab === 'weekly' && <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'lessons', label: tx('التقويم') }, { value: 'weekly', label: tx('الجدول الأسبوعي') }, { value: 'times', label: tx('الأوقات المناسبة') }, { value: 'leaves', label: tx('الغياب') }]} />
      {tab === 'lessons' && <><NextLesson /><LessonCalendar actions={(reload, _, day) => can('lessons.create') && <><Button size="sm" onClick={() => setPlan(true)}><Plus className="h-4 w-4" /> {tx('حصة جديدة')}</Button>{plan && <PlanLesson day={day} onClose={() => setPlan(false)} onSaved={reload} />}</>} /></>}
      {tab === 'leaves' && <Leaves />}
      {tab === 'weekly' && (
        <DataState {...q}>
          {(d) => (
            <Card className="print-area" title={tx('{0} حصة أسبوعياً', d.entries.length)}>
              <TimetableGrid data={d} mode="teacher" />
            </Card>
          )}
        </DataState>
      )}
      {tab === 'times' && <div className="space-y-4"><AvailabilityEditor hint={tx('حدد الأوقات التي تناسبك. لا تُحفظ حصة خارجها إلا بقرار من الإدارة.')} /><TeacherLimits /></div>}
    </div>
  );
}
