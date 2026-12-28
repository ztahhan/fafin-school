'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { LessonCalendar, NextLesson } from '@/components/lesson-calendar';
import { AvailabilityEditor } from '@/components/lessons';
import { ChildTimetable } from '@/components/student-profile';
import { ChildTabs } from '@/components/pickers';
import { PageHeader, Tabs } from '@/components/ui';

export default function ParentTimetablePage() {
  const [child, setChild] = useState('');
  const [tab, setTab] = useState('lessons');
  return (
    <div>
      <PageHeader title={tx('الجدول الدراسي')} subtitle={tx('حصص ابنك بتواريخها، وأي تغيير أو إلغاء')} />
      <ChildTabs value={child} onChange={setChild} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'lessons', label: tx('التقويم') }, { value: 'weekly', label: tx('الجدول الأسبوعي') }, { value: 'times', label: tx('الأوقات المناسبة') }]} />
      {child && tab === 'lessons' && <div key={child}><NextLesson studentId={child} /><LessonCalendar filter={{ studentId: child }} /></div>}
      {child && tab === 'weekly' && <ChildTimetable studentId={child} />}
      {child && tab === 'times' && <AvailabilityEditor key={child} filter={{ studentId: child }} hint={tx('حدد الأوقات التي تناسب ابنك. نراعيها عند تغيير موعد حصة، ولا يعني ذلك أن كل حصة ستقع فيها.')} />}
    </div>
  );
}
