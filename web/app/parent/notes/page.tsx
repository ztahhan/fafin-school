'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { qs } from '@/lib/api';
import { NotesList } from '@/components/student';
import { ChildTabs } from '@/components/pickers';
import { PageHeader } from '@/components/ui';

export default function ParentNotesPage() {
  const [child, setChild] = useState('');
  return (
    <div>
      <PageHeader title={tx('الملاحظات')} subtitle={tx('ملاحظات الأساتذة والإدارة الموجهة لولي الأمر')} />
      <ChildTabs value={child} onChange={setChild} />
      {child && <NotesList query={qs({ studentId: child })} studentId={child} />}
    </div>
  );
}
