'use client';
import { useApi } from '@/lib/hooks';
import { SSOption } from './assessments';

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

/** المواد والشعب المسندة للأستاذ في السنة الحالية */
export function useMyTeaching() {
  return useApi<MyTeaching>('/my/teaching');
}

export function teachingOptions(t: MyTeaching | null): SSOption[] {
  return (t?.sectionSubjects ?? []).map((s) => ({ id: s.id, label: `${s.subject.name} — ${s.section.gradeLevel.name} ${s.section.name}` }));
}
