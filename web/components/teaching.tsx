'use client';
import { useApi } from '@/lib/hooks';
import { SSOption } from './assessments';
import { sectionLabel } from './pickers';

export interface MyTeaching {
  sectionSubjects: {
    id: string;
    weeklyPeriods: number;
    coefficient: number;
    subject: { id: string; name: string; code: string };
    section: { id: string; name: string; gradeLevel: { name: string }; _count: { enrollments: number } };
  }[];
  homeroom: { id: string; name: string; gradeLevel: { name: string } }[];
}

/** المواد والصفوف المسندة للأستاذ في السنة الحالية */
export function useMyTeaching() {
  return useApi<MyTeaching>('/my/teaching');
}

export function teachingOptions(t: MyTeaching | null): SSOption[] {
  return (t?.sectionSubjects ?? []).map((s) => ({ id: s.id, sectionId: s.section.id, subject: s.subject.name, label: `${s.subject.name} — ${sectionLabel(s.section)}` }));
}
