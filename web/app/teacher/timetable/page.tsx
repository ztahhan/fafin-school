'use client';
import { tx } from '@/lib/i18n';
import { Printer } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { TimetableGrid, TTData } from '@/components/timetable';
import { Button, Card, DataState, PageHeader } from '@/components/ui';

export default function TeacherTimetablePage() {
  const q = useApi<TTData>('/timetable/my');
  return (
    <div>
      <PageHeader title={tx('جدولي الأسبوعي')} actions={<Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة')}</Button>} />
      <DataState {...q}>
        {(d) => (
          <Card className="print-area" title={tx('{0} حصة أسبوعياً', d.entries.length)}>
            <TimetableGrid data={d} mode="teacher" />
          </Card>
        )}
      </DataState>
    </div>
  );
}