// تسميات مطابقة لمنصة الويب (web/lib/format.ts)
export const GENDER_LABELS: Record<string, string> = { MALE: 'ذكر', FEMALE: 'أنثى' };
export const STUDENT_STATUS: Record<string, string> = { ACTIVE: 'فعّال', ARCHIVED: 'مؤرشف', TRANSFERRED: 'منقول', GRADUATED: 'متخرج' };
export const ATTENDANCE_LABELS: Record<string, string> = { PRESENT: 'حاضر', ABSENT: 'غائب', LATE: 'متأخر', EXCUSED: 'غياب مبرر' };
export const HOMEWORK_STATUS: Record<string, string> = { PENDING: 'لم يُحدد', SUBMITTED: 'سلّم', LATE: 'سلّم متأخراً', MISSING: 'لم يسلّم' };
export const ROLE_LABELS: Record<string, string> = { ADMIN: 'الإدارة', TEACHER: 'أستاذ', PARENT: 'ولي أمر' };

export function fmtDate(v?: string | Date | null) {
  if (!v) return '—';
  return new Date(v).toLocaleDateString('ar-SY-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
export function fmtDateTime(v?: string | Date | null) {
  if (!v) return '—';
  return new Date(v).toLocaleString('ar-SY-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtNum(v?: number | null, digits = 2) {
  if (v === null || v === undefined) return '—';
  return Number(v.toFixed(digits)).toString();
}
export function scoreClass(v: number | null | undefined, pass = 50) {
  if (v === null || v === undefined) return 'muted';
  if (v < pass) return 'bad';
  if (v < pass + 15) return 'warn';
  return 'good';
}
export function relTime(v: string) {
  const diff = (Date.now() - new Date(v).getTime()) / 1000;
  if (diff < 60) return 'الآن';
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} د`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} س`;
  if (diff < 7 * 86400) return `قبل ${Math.floor(diff / 86400)} يوم`;
  return fmtDate(v);
}

/** المستوى، ومعه رقم المجموعة إن وُجدت أكثر من مجموعة قديمة */
export const sectionLabel = (s: { name: string; gradeLevel: { name: string } }) => (s.name ? `${s.gradeLevel.name} — مجموعة ${s.name}` : s.gradeLevel.name);
