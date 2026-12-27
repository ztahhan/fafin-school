export const ROLE_LABELS: Record<string, string> = { ADMIN: 'الإدارة', TEACHER: 'أستاذ', PARENT: 'ولي أمر' };
export const GENDER_LABELS: Record<string, string> = { MALE: 'ذكر', FEMALE: 'أنثى' };
export const STUDENT_STATUS: Record<string, string> = { ACTIVE: 'فعّال', ARCHIVED: 'مؤرشف', TRANSFERRED: 'منقول', GRADUATED: 'متخرج' };
export const STAGE_LABELS: Record<string, string> = { CYCLE1: 'الحلقة الأولى', CYCLE2: 'الحلقة الثانية' };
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
export const ATTENDANCE_LABELS: Record<string, string> = { PRESENT: 'حاضر', ABSENT: 'غائب', LATE: 'متأخر', EXCUSED: 'غياب مبرر' };
export const HOMEWORK_STATUS: Record<string, string> = { PENDING: 'لم يُحدد', SUBMITTED: 'سلّم', LATE: 'سلّم متأخراً', MISSING: 'لم يسلّم' };
export const NOTE_CATEGORIES: Record<string, string> = { ACADEMIC: 'أكاديمية', BEHAVIOR: 'سلوكية', POSITIVE: 'إيجابية', HEALTH: 'صحية', GENERAL: 'عامة' };
export const AUDIENCE_LABELS: Record<string, string> = { ALL: 'الجميع', TEACHERS: 'الأساتذة', PARENTS: 'أولياء الأمور', GRADE: 'صف محدد', SECTION: 'شعبة محددة' };
export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const AUDIT_ACTIONS: Record<string, string> = {
  LOGIN: 'تسجيل دخول',
  LOGIN_FAILED: 'محاولة دخول فاشلة',
  PASSWORD_CHANGED: 'تغيير كلمة المرور',
  ADMIN_TEMP_PASSWORD_RESET: 'تعيين كلمة مرور مؤقتة لحسابات الإدارة',
  PASSWORD_RESET: 'إعادة تعيين كلمة المرور',
  SESSIONS_REVOKED: 'إنهاء الجلسات',
  USER_CREATED: 'إنشاء حساب',
  USER_UPDATED: 'تعديل حساب',
  ROLE_PERMISSIONS_CHANGED: 'تعديل صلاحيات دور',
  USER_PERMISSIONS_CHANGED: 'تعديل صلاحيات مستخدم',
  SETTINGS_UPDATED: 'تعديل الإعدادات',
  YEAR_CREATED: 'إنشاء سنة دراسية',
  YEAR_UPDATED: 'تعديل سنة دراسية',
  YEAR_SET_CURRENT: 'تعيين السنة الحالية',
  YEAR_ARCHIVED: 'أرشفة سنة دراسية',
  YEAR_UNARCHIVED: 'إلغاء أرشفة سنة',
  TERM_CREATED: 'إنشاء فصل',
  TERM_UPDATED: 'تعديل فصل',
  TERM_SET_CURRENT: 'تعيين الفصل الحالي',
  TERM_DELETED: 'حذف فصل',
  PERIODS_UPDATED: 'تعديل جدول الحصص',
  GRADE_LEVEL_UPDATED: 'تعديل صف',
  CURRICULUM_UPDATED: 'تعديل منهاج صف',
  SUBJECT_CREATED: 'إضافة مادة',
  SUBJECT_UPDATED: 'تعديل مادة',
  SUBJECT_DELETED: 'حذف مادة',
  SUBJECT_DEACTIVATED: 'إيقاف مادة',
  SECTION_CREATED: 'إنشاء شعبة',
  SECTION_COUNT_CHANGED: 'تعديل عدد شعب صف',
  SECTION_DISTRIBUTION_APPLIED: 'تطبيق توزيع الشعب',
  SUBJECT_TEACHERS_UPDATED: 'تعديل معلمي مادة',
  TEACHER_TASKS_ASSIGNED: 'توزيع مهام على معلم',
  ASSIGNMENT_UPDATED: 'تعديل إسناد',
  SUBJECT_GRADES_UPDATED: 'تعديل صفوف مادة',
  SUBJECT_SECTIONS_UPDATED: 'تعديل شعب مادة',
  TEACHER_SUBJECTS_UPDATED: 'تعديل مواد معلم',
  SECTION_UPDATED: 'تعديل شعبة',
  SECTION_DELETED: 'حذف شعبة',
  SECTION_SUBJECT_ADDED: 'إضافة مادة لشعبة',
  SECTION_SUBJECT_UPDATED: 'تعديل مادة شعبة',
  SECTION_SUBJECT_REMOVED: 'إزالة مادة من شعبة',
  SECTION_SUBJECTS_SYNCED: 'مزامنة مواد الشعبة',
  STUDENTS_ENROLLED: 'تسجيل طلاب في شعبة',
  TEACHER_ASSIGNED: 'إسناد أستاذ',
  TEACHER_UNASSIGNED: 'إلغاء إسناد أستاذ',
  STUDENT_CREATED: 'إضافة طالب',
  STUDENT_UPDATED: 'تعديل طالب',
  STUDENT_ARCHIVED: 'أرشفة طالب',
  STUDENT_RESTORED: 'استعادة طالب',
  GUARDIAN_LINKED: 'ربط ولي أمر',
  GUARDIAN_UNLINKED: 'فك ارتباط ولي أمر',
  TEACHER_CREATED: 'إضافة أستاذ',
  TEACHER_UPDATED: 'تعديل أستاذ',
  TEACHER_ARCHIVED: 'أرشفة أستاذ',
  TEACHER_RESTORED: 'استعادة أستاذ',
  GUARDIAN_CREATED: 'إضافة ولي أمر',
  GUARDIAN_UPDATED: 'تعديل ولي أمر',
  TIMETABLE_ENTRY_CREATED: 'إضافة حصة للجدول',
  TIMETABLE_ENTRY_DELETED: 'حذف حصة من الجدول',
  ASSESSMENT_CREATED: 'إنشاء تقييم',
  ASSESSMENT_UPDATED: 'تعديل تقييم',
  ASSESSMENT_DELETED: 'حذف تقييم',
  SCORES_UPDATED: 'تعديل علامات',
  ASSESSMENT_SUBMITTED: 'إرسال علامات للاعتماد',
  ASSESSMENT_APPROVED: 'اعتماد علامات',
  ASSESSMENT_RETURNED: 'إعادة علامات للأستاذ',
  GRADES_REOPENED: 'إعادة فتح علامات معتمدة',
  HOMEWORK_CREATED: 'إضافة واجب',
  HOMEWORK_UPDATED: 'تعديل واجب',
  HOMEWORK_DELETED: 'حذف واجب',
  HOMEWORK_STATUSES_UPDATED: 'تحديث تسليم الواجب',
  ATTENDANCE_RECORDED: 'تسجيل حضور',
  ATTENDANCE_UPDATED: 'تعديل حضور',
  NOTE_CREATED: 'إضافة ملاحظة',
  NOTE_UPDATED: 'تعديل ملاحظة',
  NOTE_DELETED: 'حذف ملاحظة',
  INQUIRY_UPDATED: 'تحديث طلب تسجيل',
  INQUIRY_DELETED: 'حذف طلب تسجيل',
  APPLICATION_UPDATED: 'تحديث طلب معلم',
  APPLICATION_DELETED: 'حذف طلب معلم',
  PROGRAM_CREATED: 'إضافة دورة للموقع',
  PROGRAM_UPDATED: 'تعديل دورة في الموقع',
  PROGRAM_DELETED: 'حذف دورة من الموقع',
  ANNOUNCEMENT_CREATED: 'نشر إعلان',
  ANNOUNCEMENT_PINNED: 'تثبيت إعلان',
  ANNOUNCEMENT_DELETED: 'حذف إعلان',
  REPORT_EXPORTED: 'تصدير تقرير',
};

export function fmtDate(v?: string | Date | null) {
  if (!v) return '—';
  const d = new Date(v);
  return d.toLocaleDateString('ar-SY-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
export function fmtDateTime(v?: string | Date | null) {
  if (!v) return '—';
  return new Date(v).toLocaleString('ar-SY-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function fmtNum(v?: number | null, digits = 2) {
  if (v === null || v === undefined) return '—';
  return Number(v.toFixed(digits)).toString();
}
export function isoDate(d: Date = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
export function fileSize(n: number) {
  if (n < 1024) return `${n} بايت`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} ك.ب`;
  return `${(n / 1024 / 1024).toFixed(1)} م.ب`;
}
export function scoreColor(v: number | null | undefined, pass = 50) {
  if (v === null || v === undefined) return 'text-slate-400';
  if (v < pass) return 'text-red-600';
  if (v < pass + 15) return 'text-amber-600';
  return 'text-emerald-700';
}
