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

// ===================================================================== تسميات خاصة بتطبيق المعلمين
export const ASSESSMENT_TYPES: Record<string, string> = {
  QUIZ: 'اختبار قصير',
  ORAL: 'شفهي',
  HOMEWORK: 'وظيفة',
  PROJECT: 'مشروع',
  PARTICIPATION: 'مشاركة',
  MIDTERM: 'امتحان نصفي',
  FINAL: 'امتحان نهائي',
};
export const ASSESSMENT_STATUS: Record<string, string> = { DRAFT: 'مسودة', SUBMITTED: 'بانتظار الاعتماد', APPROVED: 'معتمد' };
export const NOTE_CATEGORIES: Record<string, string> = { ACADEMIC: 'أكاديمية', BEHAVIOR: 'سلوكية', POSITIVE: 'إيجابية', HEALTH: 'صحية', GENERAL: 'عامة' };
export const ACTIVITY_LABELS: Record<string, string> = {
  LOGIN: 'تسجيل دخول',
  LOGIN_FAILED: 'محاولة دخول فاشلة',
  PASSWORD_CHANGED: 'تغيير كلمة المرور',
  ASSESSMENT_CREATED: 'إنشاء تقييم',
  ASSESSMENT_UPDATED: 'تعديل تقييم',
  ASSESSMENT_DELETED: 'حذف تقييم',
  SCORES_UPDATED: 'إدخال / تعديل علامات',
  ASSESSMENT_SUBMITTED: 'إرسال علامات للاعتماد',
  HOMEWORK_CREATED: 'إضافة واجب',
  HOMEWORK_UPDATED: 'تعديل واجب',
  HOMEWORK_DELETED: 'حذف واجب',
  HOMEWORK_STATUSES_UPDATED: 'تحديث تسليم الواجب',
  ATTENDANCE_RECORDED: 'تسجيل حضور',
  ATTENDANCE_UPDATED: 'تعديل حضور',
  NOTE_CREATED: 'إضافة ملاحظة',
  NOTE_UPDATED: 'تعديل ملاحظة',
  NOTE_DELETED: 'حذف ملاحظة',
  ANNOUNCEMENT_CREATED: 'نشر إعلان',
  ANNOUNCEMENT_DELETED: 'حذف إعلان',
  REPORT_EXPORTED: 'تصدير تقرير',
};
export const CLIENT_LABELS: Record<string, string> = { 'mobile-teacher': 'تطبيق المعلمين', mobile: 'تطبيق أولياء الأمور' };

/** تاريخ اليوم المحلي بصيغة YYYY-MM-DD */
export function isoDate(d: Date = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
