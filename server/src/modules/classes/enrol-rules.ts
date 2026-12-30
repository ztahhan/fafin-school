import { ConflictException } from '@nestjs/common';
import { schoolAge } from '../../core/levels';

/** الفرق المقبول بين عمر الطالب وعمر الصف بالسنوات. ما زاد عليه يحتاج إلى تأكيد صريح */
const TOLERANCE = 1;

interface Target { year: { startDate: Date }; gradeLevel: { name: string; learningLevel: { age: number } | null } }

/** code يتيح للواجهة عرض التأكيد بدل خطأ مغلق */
export function assertAge(s: { fullName: string; birthDate: Date | null }, t: Target) {
  const want = t.gradeLevel.learningLevel?.age;
  if (!s.birthDate || want == null) return;
  const age = schoolAge(s.birthDate, t.year.startDate);
  if (Math.abs(age - want) > TOLERANCE) throw new ConflictException({ message: `عمر ${s.fullName} ${age} سنوات، و${t.gradeLevel.name} لعمر ${want} سنوات. أكّد التسجيل إن كان مقصوداً`, code: 'AGE_MISMATCH' });
}
