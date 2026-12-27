'use client';
import { tx } from '@/lib/i18n';
import { useRouter } from 'next/navigation';
import { use, useState } from 'react';
import { BookOpen, ClipboardCheck, Plus } from 'lucide-react';
import { useSession } from '@/lib/session';
import { isoDate } from '@/lib/format';
import { AssessmentForm, Gradebook } from '@/components/assessments';
import { teachingOptions, useMyTeaching } from '@/components/teaching';
import { Button, Card, DataState, LinkButton, PageHeader } from '@/components/ui';
import { sectionLabel } from '@/components/pickers';

export default function TeacherClassPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { can } = useSession();
  const q = useMyTeaching();
  const [creating, setCreating] = useState(false);
  return (
    <DataState {...q}>
      {(t) => {
        const ss = t.sectionSubjects.find((s) => s.id === id);
        if (!ss) return <Card><p className="text-sm text-red-600">{tx('هذه المادة غير مسندة إليك.')}</p></Card>;
        return (
          <div className="space-y-4">
            <PageHeader
              back="/teacher/classes"
              title={`${ss.subject.name} — ${sectionLabel(ss.section)}`}
              subtitle={tx('{0} طالب · {1} حصص أسبوعياً · المعامل {2}', ss.section._count.enrollments, ss.weeklyPeriods, ss.coefficient)}
              actions={
                <>
                  {can('attendance.record') && (
                    <LinkButton href={`/teacher/attendance?section=${ss.section.id}&date=${isoDate()}`}>
                      <ClipboardCheck className="h-4 w-4" /> {tx('الحضور')}
                    </LinkButton>
                  )}
                  {can('homework.manage') && (
                    <LinkButton href="/teacher/homework">
                      <BookOpen className="h-4 w-4" /> {tx('الواجبات')}
                    </LinkButton>
                  )}
                  {can('assessments.manage') && (
                    <Button onClick={() => setCreating(true)}>
                      <Plus className="h-4 w-4" /> {tx('تقييم جديد')}
                    </Button>
                  )}
                </>
              }
            />
            <Card title={tx('سجل العلامات')} padded={false}>
              <Gradebook sectionSubjectId={id} assessmentHref={(aid) => `/teacher/assessments/${aid}`} />
            </Card>
            {creating && <AssessmentForm options={teachingOptions(t)} defaultSS={id} onClose={() => setCreating(false)} onSaved={(aid) => router.push(`/teacher/assessments/${aid}`)} />}
          </div>
        );
      }}
    </DataState>
  );
}
