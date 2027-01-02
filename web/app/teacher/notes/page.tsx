'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { qs } from '@/lib/api';
import { NOTE_CATEGORIES } from '@/lib/format';
import { SectionSelect } from '@/components/pickers';
import { NotesList } from '@/components/student';
import { PageHeader, Select } from '@/components/ui';

export default function TeacherNotesPage() {
  const [sectionId, setSectionId] = useState('');
  const [category, setCategory] = useState('');
  return (
    <div>
      <PageHeader title={tx('الملاحظات التربوية')} subtitle={tx('ملاحظات على طلاب صفوفك. حدد ما إذا كانت الملاحظة ظاهرة لولي الأمر.')} />
      <div className="mb-4 flex flex-wrap gap-2">
        <SectionSelect className="w-56" value={sectionId} onChange={setSectionId} placeholder={tx('كل صفوفي')} />
        <Select aria-label={tx('كل التصنيفات')} className="w-44" value={category} onChange={(e) => setCategory(e.target.value)} placeholder={tx('كل التصنيفات')} options={Object.entries(NOTE_CATEGORIES).map(([value, label]) => ({ value, label }))} />
      </div>
      <NotesList query={qs({ sectionId, category })} showStudent canAdd />
    </div>
  );
}