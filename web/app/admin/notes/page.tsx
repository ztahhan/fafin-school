'use client';
import { useState } from 'react';
import { qs } from '@/lib/api';
import { NOTE_CATEGORIES } from '@/lib/format';
import { SectionSelect } from '@/components/pickers';
import { NotesList } from '@/components/student';
import { PageHeader, Select } from '@/components/ui';

export default function AdminNotesPage() {
  const [sectionId, setSectionId] = useState('');
  const [category, setCategory] = useState('');
  return (
    <div>
      <PageHeader title="الملاحظات" subtitle="الملاحظات التربوية والسلوكية المسجلة على الطلاب" />
      <div className="mb-4 flex flex-wrap gap-2">
        <SectionSelect className="w-56" value={sectionId} onChange={setSectionId} placeholder="كل الشعب" />
        <Select className="w-44" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="كل التصنيفات" options={Object.entries(NOTE_CATEGORIES).map(([value, label]) => ({ value, label }))} />
      </div>
      <NotesList query={qs({ sectionId, category })} showStudent canAdd />
    </div>
  );
}