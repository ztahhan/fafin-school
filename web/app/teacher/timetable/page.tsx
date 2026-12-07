'use client';
import { Printer } from 'lucide-react';
import { useApi } from '@/lib/hooks';
import { TimetableGrid, TTData } from '@/components/timetable';
import { Button, Card, DataState, PageHeader } from '@/components/ui';

export default function TeacherTimetablePage() {
  const q = useApi<TTData>('/timetable/my');
  return (
    <div>
      <PageHeader title="جدولي الأسبوعي" actions={<Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> طباعة</Button>} />
      <DataState {...q}>
        {(d) => (
          <Card className="print-area" title={`${d.entries.length} حصة أسبوعياً`}>
            <TimetableGrid data={d} mode="teacher" />
          </Card>
        )}
      </DataState>
    </div>
  );
}