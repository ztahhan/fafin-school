'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { useFeedback } from './feedback';
import { useTeacherOptions } from './section-form';
import { useSubjectTeacherMap } from './staffing';
import { Badge, Button, Select } from './ui';

interface SubjectRow {
  id: string;
  subject: { id: string; name: string };
  assignments: { id: string; teacher: { id: string; user: { fullName: string } } }[];
}

/** معلمو مادة في مستوى. ما دام staff معطى يمكن الإسناد وإلغاؤه من المكان نفسه */
export function SubjectTeachersCell({ row, staff, onChanged }: { row: SubjectRow; staff?: SectionStaff; onChanged: () => void }) {
  const fb = useFeedback();
  const [pick, setPick] = useState('');
  const [adding, setAdding] = useState(false);
  const qualified = staff?.links.get(row.subject.id);
  const options = (staff?.teachers ?? []).filter((t) => qualified?.has(t.value) && !row.assignments.some((a) => a.teacher.id === t.value));

  const assign = async () => {
    try {
      await api.post('/assignments', { teacherId: pick, sectionSubjectId: row.id });
      fb.success(tx('تم إسناد المادة'));
      setPick('');
      setAdding(false);
      onChanged();
    } catch (e) {
      fb.error(e);
    }
  };
  const unassign = async (id: string, name: string) => {
    if (!(await fb.confirm({ title: tx('إلغاء الإسناد'), message: tx('إلغاء إسناد {0}؟ ستبقى العلامات والواجبات السابقة محفوظة.', name), danger: true, confirmText: tx('إلغاء الإسناد') }))) return;
    try {
      await api.del(`/assignments/${id}`);
      fb.success(tx('تم إلغاء الإسناد'));
      onChanged();
    } catch (e) {
      // للإسناد حصص في الجدول: نطلب تأكيداً صريحاً لحذفها معه
      if (!(e instanceof ApiError && e.status === 409)) return fb.error(e);
      if (!(await fb.confirm({ title: tx('للإسناد حصص في الجدول'), message: tx('{0}\nحذف الإسناد مع حصصه من الجدول؟', e.message), danger: true, confirmText: tx('حذف مع الحصص') }))) return;
      try {
        await api.del(`/assignments/${id}?removePeriods=true`);
        fb.success(tx('تم إلغاء الإسناد وحذف حصصه من الجدول'));
        onChanged();
      } catch (e2) {
        fb.error(e2);
      }
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {row.assignments.map((a) => (
        <span key={a.id} className="inline-flex items-center gap-1.5 rounded bg-brand-50 px-2 py-0.5 text-xs">
          <Link href={`/admin/teachers/${a.teacher.id}`} className="text-brand-800 hover:underline">{a.teacher.user.fullName}</Link>
          {staff && (
            <button type="button" onClick={() => unassign(a.id, tx('{0} من {1}', a.teacher.user.fullName, row.subject.name))} className="text-red-500" aria-label={tx('إلغاء الإسناد')} title={tx('إلغاء الإسناد')}>
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </span>
      ))}
      {!row.assignments.length && <Badge color="amber">{tx('غير مسندة')}</Badge>}
      {staff && !staff.loading && (
        qualified && !qualified.size ? (
          <Link href="/admin/subjects" title={tx('لا يوجد معلمون معتمدون لهذه المادة — اربطهم من صفحة المواد')} className="text-xs text-amber-700 hover:underline">{tx('حدّد معلمي المادة')}</Link>
        ) : adding ? (
          <div className="flex gap-1">
            <Select className="w-44" value={pick} onChange={(e) => setPick(e.target.value)} placeholder={tx('اختر الأستاذ')} options={options} />
            <Button size="sm" disabled={!pick} onClick={assign}>{tx('إسناد')}</Button>
          </div>
        ) : options.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Plus className="h-3.5 w-3.5" /> {tx('إسناد معلم')}</Button>
        )
      )}
    </div>
  );
}

export interface SectionStaff { teachers: { value: string; label: string }[]; links: Map<string, Set<string>>; loading: boolean }

/** enabled=false لمن لا يملك صلاحية الإسناد فلا تُطلب القوائم */
export function useSectionStaff(enabled: boolean): SectionStaff | undefined {
  const teachers = useTeacherOptions(enabled);
  const { map, loading } = useSubjectTeacherMap(enabled);
  return enabled ? { teachers, links: map, loading } : undefined;
}
