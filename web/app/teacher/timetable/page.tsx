'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Printer } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { AvailabilityEditor, LessonsView } from '@/components/lessons';
import { TimetableGrid, TTData } from '@/components/timetable';
import { Button, Card, DataState, PageHeader, Tabs } from '@/components/ui';

export default function TeacherTimetablePage() {
  const [tab, setTab] = useState('lessons');
  const q = useApi<TTData>('/timetable/my');
  return (
    <div>
      <PageHeader title={tx('جدولي')} actions={tab === 'weekly' && <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة')}</Button>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'lessons', label: tx('الحصص بالتاريخ') }, { value: 'weekly', label: tx('الجدول الأسبوعي') }, { value: 'times', label: tx('الأوقات المناسبة') }]} />
      {tab === 'lessons' && <LessonsView show="section" />}
      {tab === 'weekly' && (
        <DataState {...q}>
          {(d) => (
            <Card className="print-area" title={tx('{0} حصة أسبوعياً', d.entries.length)}>
              <TimetableGrid data={d} mode="teacher" />
            </Card>
          )}
        </DataState>
      )}
      {tab === 'times' && <AvailabilityEditor hint={tx('حدد الأوقات التي تناسبك. نقترحها أولاً عند تغيير موعد حصة، وننبّه إن كان الموعد خارجها.')} />}
    </div>
  );
}
