'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { useSession } from '@/lib/session';
import { AttendanceChanges, AttendanceSessions, AttendanceSheet } from './attendance';
import { PageHeader, Tabs } from './ui';

/** صفحة الحضور: تسجيل ورقة حضور + سجل الجلسات السابقة (للإدارة والأستاذ) */
export function AttendancePage({ initial, extra }: { initial?: { sectionId?: string; date?: string; periodNo?: number }; extra?: React.ReactNode }) {
  const { me, can } = useSession(), record = can('attendance.record');
  const [tab, setTab] = useState(record ? 'sheet' : 'sessions');
  const [open, setOpen] = useState(initial);
  const [k, setK] = useState(0);
  return (
    <div>
      <PageHeader title={tx('الحضور والغياب')} subtitle={tx('تسجيل الحضور لكل حصة، ولا يمكن تكرار تسجيل الطالب في نفس الحصة')} />
      {extra}
      <Tabs value={tab} onChange={setTab} tabs={[...(record ? [{ value: 'sheet', label: tx('تسجيل الحضور') }] : []), { value: 'sessions', label: tx('السجلات السابقة') }, ...(me.role === 'ADMIN' ? [{ value: 'changes', label: tx('التصحيحات') }] : [])]} />
      <div className="mt-4">
        {tab === 'changes' ? <AttendanceChanges /> : tab === 'sheet' ? (
          <AttendanceSheet key={k} initial={open} />
        ) : (
          <AttendanceSessions
            onOpen={(s) => {
              setOpen({ sectionId: s.section.id, date: s.date.slice(0, 10), periodNo: s.periodNo });
              setK((x) => x + 1);
              setTab('sheet');
            }}
          />
        )}
      </div>
    </div>
  );
}
