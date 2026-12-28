import { clientLang, tx } from './i18n';
export const ROLE_LABELS: Record<string, string> = { ADMIN: tx('الإدارة'), TEACHER: tx('أستاذ'), PARENT: tx('ولي أمر') };
export const GENDER_LABELS: Record<string, string> = { MALE: tx('ذكر'), FEMALE: tx('أنثى') };
export const STUDENT_STATUS: Record<string, string> = { ACTIVE: tx('فعّال'), ARCHIVED: tx('مؤرشف'), TRANSFERRED: tx('منقول'), GRADUATED: tx('متخرج') };
export const ASSESSMENT_TYPES: Record<string, string> = {
  QUIZ: tx('اختبار قصير'),
  ORAL: tx('شفهي'),
  HOMEWORK: tx('وظيفة'),
  PROJECT: tx('مشروع'),
  PARTICIPATION: tx('مشاركة'),
  MIDTERM: tx('امتحان نصفي'),
  FINAL: tx('امتحان نهائي'),
};
export const ASSESSMENT_STATUS: Record<string, string> = { DRAFT: tx('مسودة'), SUBMITTED: tx('بانتظار الاعتماد'), APPROVED: tx('معتمد') };
export const ATTENDANCE_LABELS: Record<string, string> = { PRESENT: tx('حاضر'), ABSENT: tx('غائب'), LATE: tx('متأخر'), EXCUSED: tx('غياب مبرر') };
export const HOMEWORK_STATUS: Record<string, string> = { PENDING: tx('لم يُحدد'), SUBMITTED: tx('سلّم'), LATE: tx('سلّم متأخراً'), MISSING: tx('لم يسلّم') };
export const NOTE_CATEGORIES: Record<string, string> = { ACADEMIC: tx('أكاديمية'), BEHAVIOR: tx('سلوكية'), POSITIVE: tx('إيجابية'), HEALTH: tx('صحية'), GENERAL: tx('عامة') };
export const AUDIENCE_LABELS: Record<string, string> = { ALL: tx('الجميع'), TEACHERS: tx('الأساتذة'), PARENTS: tx('أولياء الأمور'), GRADE: tx('مستوى محدد'), SECTION: tx('مستوى محدد') };
export const DAY_NAMES = [tx('الأحد'), tx('الاثنين'), tx('الثلاثاء'), tx('الأربعاء'), tx('الخميس'), tx('الجمعة'), tx('السبت')];

export const AUDIT_ACTIONS: Record<string, string> = {
  LESSON_EDITED: tx('تعديل حصة'),
  LESSON_CONFIRMED: tx('تأكيد حصة'),
  TEACHER_LEAVE_ADDED: tx('إضافة غياب معلم'),
  TEACHER_LEAVE_DECIDED: tx('قرار في غياب معلم'),
  TEACHER_LEAVE_REMOVED: tx('حذف غياب معلم'),
  SCHEDULE_SETTINGS_UPDATED: tx('تعديل إعدادات الحصص'),
  ZOOM_MEETING_CREATED: tx('إنشاء اجتماع Zoom'),
  ZOOM_MEETING_REPLACED: tx('استبدال اجتماع Zoom'),
  ZOOM_MEETING_REMOVED: tx('حذف اجتماع Zoom'),
  LOGIN: tx('تسجيل دخول'),
  LOGIN_FAILED: tx('محاولة دخول فاشلة'),
  PASSWORD_CHANGED: tx('تغيير كلمة المرور'),
  ADMIN_TEMP_PASSWORD_RESET: tx('تعيين كلمة مرور مؤقتة لحسابات الإدارة'),
  PASSWORD_RESET: tx('إعادة تعيين كلمة المرور'),
  SESSIONS_REVOKED: tx('إنهاء الجلسات'),
  USER_CREATED: tx('إنشاء حساب'),
  USER_UPDATED: tx('تعديل حساب'),
  ROLE_PERMISSIONS_CHANGED: tx('تعديل صلاحيات دور'),
  USER_PERMISSIONS_CHANGED: tx('تعديل صلاحيات مستخدم'),
  SETTINGS_UPDATED: tx('تعديل الإعدادات'),
  YEAR_CREATED: tx('إنشاء سنة دراسية'),
  YEAR_UPDATED: tx('تعديل سنة دراسية'),
  YEAR_SET_CURRENT: tx('تعيين السنة الحالية'),
  YEAR_ARCHIVED: tx('أرشفة سنة دراسية'),
  YEAR_UNARCHIVED: tx('إلغاء أرشفة سنة'),
  TERM_CREATED: tx('إنشاء فصل'),
  TERM_UPDATED: tx('تعديل فصل'),
  TERM_SET_CURRENT: tx('تعيين الفصل الحالي'),
  TERM_DELETED: tx('حذف فصل'),
  PERIODS_UPDATED: tx('تعديل جدول الحصص'),
  GRADE_LEVEL_UPDATED: tx('تعديل مستوى'),
  CURRICULUM_UPDATED: tx('تعديل خطة مستوى'),
  LEVELS_REPLACED_GRADES: tx('اعتماد المستويات بدل الصفوف والشعب'),
  SUBJECT_CREATED: tx('إضافة مادة'),
  SUBJECT_UPDATED: tx('تعديل مادة'),
  SUBJECT_DELETED: tx('حذف مادة'),
  SUBJECT_DEACTIVATED: tx('إيقاف مادة'),
  SECTION_CREATED: tx('إنشاء مجموعة مستوى'),
  SECTION_COUNT_CHANGED: tx('تعديل توزيع الطلاب'),
  SECTION_DISTRIBUTION_APPLIED: tx('تعديل توزيع الطلاب'),
  SUBJECT_TEACHERS_UPDATED: tx('تعديل معلمي مادة'),
  TEACHER_TASKS_ASSIGNED: tx('توزيع مهام على معلم'),
  ASSIGNMENT_UPDATED: tx('تعديل إسناد'),
  SUBJECT_GRADES_UPDATED: tx('تعديل مستويات مادة'),
  SUBJECT_SECTIONS_UPDATED: tx('تعديل مستويات مادة'),
  TEACHER_SUBJECTS_UPDATED: tx('تعديل مواد معلم'),
  SECTION_UPDATED: tx('تعديل مستوى'),
  SECTION_DELETED: tx('حذف مجموعة مستوى'),
  SECTION_SUBJECT_ADDED: tx('إضافة مادة لمستوى'),
  SECTION_SUBJECT_UPDATED: tx('تعديل مادة مستوى'),
  SECTION_SUBJECT_REMOVED: tx('إزالة مادة من مستوى'),
  SECTION_SUBJECTS_SYNCED: tx('مزامنة مواد المستوى'),
  STUDENTS_ENROLLED: tx('تسجيل طلاب في مستوى'),
  TEACHER_ASSIGNED: tx('إسناد أستاذ'),
  TEACHER_UNASSIGNED: tx('إلغاء إسناد أستاذ'),
  STUDENT_CREATED: tx('إضافة طالب'),
  STUDENT_UPDATED: tx('تعديل طالب'),
  STUDENT_ARCHIVED: tx('أرشفة طالب'),
  STUDENT_RESTORED: tx('استعادة طالب'),
  GUARDIAN_LINKED: tx('ربط ولي أمر'),
  GUARDIAN_UNLINKED: tx('فك ارتباط ولي أمر'),
  TEACHER_CREATED: tx('إضافة أستاذ'),
  TEACHER_UPDATED: tx('تعديل أستاذ'),
  TEACHER_ARCHIVED: tx('أرشفة أستاذ'),
  TEACHER_RESTORED: tx('استعادة أستاذ'),
  GUARDIAN_CREATED: tx('إضافة ولي أمر'),
  GUARDIAN_UPDATED: tx('تعديل ولي أمر'),
  TIMETABLE_ENTRY_CREATED: tx('إضافة حصة للجدول'),
  TIMETABLE_ENTRY_DELETED: tx('حذف حصة من الجدول'),
  LESSON_MOVED: tx('تغيير موعد حصة'),
  LESSON_CANCELLED: tx('إلغاء حصة'),
  LESSON_RESTORED: tx('إعادة حصة ملغاة'),
  LESSON_ADDED: tx('إضافة حصة لمرة واحدة'),
  AVAILABILITY_UPDATED: tx('تعديل الأوقات المناسبة'),
  PUBLISHED_PASSWORD_CLOSED: tx('إغلاق كلمة مرور منشورة'),
  ASSESSMENT_CREATED: tx('إنشاء تقييم'),
  ASSESSMENT_UPDATED: tx('تعديل تقييم'),
  ASSESSMENT_DELETED: tx('حذف تقييم'),
  SCORES_UPDATED: tx('تعديل علامات'),
  ASSESSMENT_SUBMITTED: tx('إرسال علامات للاعتماد'),
  ASSESSMENT_APPROVED: tx('اعتماد علامات'),
  ASSESSMENT_RETURNED: tx('إعادة علامات للأستاذ'),
  GRADES_REOPENED: tx('إعادة فتح علامات معتمدة'),
  HOMEWORK_CREATED: tx('إضافة واجب'),
  HOMEWORK_UPDATED: tx('تعديل واجب'),
  HOMEWORK_DELETED: tx('حذف واجب'),
  HOMEWORK_STATUSES_UPDATED: tx('تحديث تسليم الواجب'),
  ATTENDANCE_RECORDED: tx('تسجيل حضور'),
  ATTENDANCE_UPDATED: tx('تعديل حضور'),
  NOTE_CREATED: tx('إضافة ملاحظة'),
  NOTE_UPDATED: tx('تعديل ملاحظة'),
  NOTE_DELETED: tx('حذف ملاحظة'),
  INQUIRY_UPDATED: tx('تحديث طلب تسجيل'),
  INQUIRY_DELETED: tx('حذف طلب تسجيل'),
  APPLICATION_UPDATED: tx('تحديث طلب معلم'),
  APPLICATION_DELETED: tx('حذف طلب معلم'),
  REQUEST_EMAILED: tx('إيميل إلى صاحب طلب'),
  PROGRAM_CREATED: tx('إضافة دورة للموقع'),
  PROGRAM_UPDATED: tx('تعديل دورة في الموقع'),
  PROGRAM_DELETED: tx('حذف دورة من الموقع'),
  ANNOUNCEMENT_CREATED: tx('نشر إعلان'),
  ANNOUNCEMENT_PINNED: tx('تثبيت إعلان'),
  ANNOUNCEMENT_DELETED: tx('حذف إعلان'),
  REPORT_EXPORTED: tx('تصدير تقرير'),
  CURRICULUM_CREATE: tx('إضافة إلى المناهج'),
  CURRICULUM_UPDATE: tx('تعديل المناهج'),
  CURRICULUM_DELETE: tx('حذف من المناهج'),
  CURRICULUM_APPROVE: tx('اعتماد محتوى تعليمي'),
  LEARNING_LEVEL: tx('تحديد مستوى طالب'),
  LEARNING_ASSESS: tx('تقييم مهارة طالب'),
  QURAN_CREATE: tx('إضافة إلى أكاديمية القرآن'),
  QURAN_UPDATE: tx('تعديل في أكاديمية القرآن'),
  QURAN_DELETE: tx('حذف من أكاديمية القرآن'),
  QURAN_APPROVE: tx('اعتماد محتوى قرآني'),
  QURAN_TRACK: tx('تعديل خطة القرآن لطالب'),
  QURAN_MEMORIZATION: tx('تسجيل حفظ أو مراجعة'),
  CONSENT_GRANT: tx('موافقة ولي أمر على التسجيل الصوتي'),
  CONSENT_REVOKE: tx('سحب موافقة التسجيل الصوتي'),
  RECITATION_SUBMIT: tx('إرسال تلاوة'),
  RECITATION_GRADE: tx('تقييم تلاوة'),
  RECITATION_DELETE: tx('حذف تلاوة'),
  ACCOUNT_ERASED: tx('محو بيانات حساب'),
  BANK_QUESTION_ARCHIVED: tx('حذف سؤال من البنك'),
  CAMPAIGN_SAVED: tx('حفظ حملة'),
  CERTIFICATES_ISSUED: tx('إصدار شهادات'),
  CERTIFICATE_AUTO_ISSUED: tx('إصدار شهادة تلقائي'),
  CERTIFICATE_REISSUED: tx('إعادة إصدار شهادة'),
  CERTIFICATE_REVOKED: tx('إلغاء شهادة'),
  CERTIFICATE_TEMPLATE_DELETED: tx('حذف قالب شهادة'),
  CERTIFICATE_TEMPLATE_SAVED: tx('حفظ قالب شهادة'),
  COMPENSATION_ADDED: tx('إضافة اتفاق أجر'),
  COMPENSATION_ENDED: tx('إنهاء اتفاق أجر'),
  CREDIT_ADJUSTED: tx('تعديل رصيد ولي أمر'),
  DATA_EXPORTED: tx('تنزيل نسخة من البيانات'),
  DELETION_REJECTED: tx('رفض طلب حذف حساب'),
  DELETION_REQUESTED: tx('طلب حذف حساب'),
  DISCOUNT_SAVED: tx('حفظ رمز خصم'),
  EMAIL_CHANGED: tx('تغيير البريد الإلكتروني'),
  EXAM_CLOSED: tx('إغلاق اختبار'),
  EXAM_DELETED: tx('حذف اختبار'),
  EXAM_GRADED: tx('تصحيح اختبار'),
  EXAM_PUBLISHED: tx('نشر اختبار'),
  EXAM_SAVED: tx('حفظ اختبار'),
  EXAM_TO_GRADEBOOK: tx('نقل نتائج اختبار إلى العلامات'),
  FINANCE_SETTINGS_UPDATED: tx('تعديل إعدادات المالية'),
  INVOICE_CREATED: tx('إصدار فاتورة'),
  INVOICE_VOIDED: tx('إلغاء فاتورة'),
  LESSON_JOINED: tx('دخول حصة مباشرة'),
  LESSON_PAY_SET: tx('تعديل أجر حصة'),
  MESSAGE_REPORTED: tx('إبلاغ عن رسالة'),
  PASSWORD_RESET_REQUESTED: tx('طلب استعادة كلمة المرور'),
  PAYMENT_RECORDED: tx('تسجيل دفعة'),
  PAYMENT_FAILED: tx('دفعة فاشلة'),
  BANK_QUESTION_CREATED: tx('إضافة سؤال إلى البنك'),
  BANK_QUESTION_UPDATED: tx('تعديل سؤال في البنك'),
  PAYMENT_REFUNDED: tx('رد مبلغ'),
  PAYROLL_ADJUSTED: tx('مكافأة أو خصم لمعلم'),
  PAYROLL_ADJUSTMENT_REMOVED: tx('حذف مكافأة أو خصم'),
  PAYROLL_APPROVED: tx('اعتماد كشف رواتب'),
  PAYROLL_PAID: tx('دفع مستحقات معلم'),
  PAYROLL_PREPARED: tx('إعداد كشف رواتب'),
  PLAN_DELETED: tx('حذف باقة'),
  PLAN_SAVED: tx('حفظ باقة'),
  PUBLISHED_PASSWORDS_CHECKED: tx('فحص كلمات المرور المنشورة'),
  REFERRAL_LINKED: tx('تسجيل إحالة'),
  REFERRAL_REJECTED: tx('رفض إحالة'),
  REPORT_RESOLVED: tx('مراجعة بلاغ'),
  SUBSCRIPTION_CANCELLED: tx('إلغاء اشتراك'),
  SUBSCRIPTION_CREATED: tx('إنشاء اشتراك'),
  ZOOM_HOST_ADDED: tx('إضافة حساب Zoom مضيف'),
  ZOOM_HOST_REMOVED: tx('حذف حساب Zoom مضيف'),
  ZOOM_HOST_UPDATED: tx('تعديل حساب Zoom مضيف'),
};

const dateLocale = clientLang() === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn';
export function fmtDate(v?: string | Date | null) {
  if (!v) return '—';
  const d = new Date(v);
  return d.toLocaleDateString(dateLocale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
}
export function fmtDateTime(v?: string | Date | null) {
  if (!v) return '—';
  return new Date(v).toLocaleString(dateLocale, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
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
  if (n < 1024) return tx('{0} بايت', n);
  if (n < 1024 * 1024) return tx('{0} ك.ب', (n / 1024).toFixed(0));
  return tx('{0} م.ب', (n / 1024 / 1024).toFixed(1));
}
export function scoreColor(v: number | null | undefined, pass = 50) {
  if (v === null || v === undefined) return 'text-slate-400';
  if (v < pass) return 'text-red-600';
  if (v < pass + 15) return 'text-amber-600';
  return 'text-emerald-700';
}
