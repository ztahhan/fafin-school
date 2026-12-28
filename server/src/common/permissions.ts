import { Role } from '@prisma/client';

/**
 * فهرس الصلاحيات في النظام.
 * الصلاحية تحدد "ماذا" يستطيع المستخدم فعله، أما "على أي بيانات" فيحدده
 * نطاق البيانات (Data Scope) في ScopeService حسب الدور:
 *  - الإدارة: كل البيانات
 *  - الأستاذ: المستويات والمواد المسندة إليه فقط
 *  - ولي الأمر: أبناؤه المرتبطون بحسابه فقط
 */
export const PERMISSIONS = {
  'dashboard.view': { group: 'عام', label: 'عرض لوحة التحكم' },
  'students.view': { group: 'الطلاب', label: 'عرض الطلاب' },
  'students.manage': { group: 'الطلاب', label: 'إضافة وتعديل الطلاب' },
  'students.archive': { group: 'الطلاب', label: 'أرشفة الطلاب' },
  'teachers.view': { group: 'الأساتذة', label: 'عرض الأساتذة' },
  'teachers.manage': { group: 'الأساتذة', label: 'إدارة الأساتذة' },
  'guardians.view': { group: 'أولياء الأمور', label: 'عرض أولياء الأمور' },
  'guardians.manage': { group: 'أولياء الأمور', label: 'إدارة أولياء الأمور' },
  'classes.view': { group: 'المستويات والمواد', label: 'عرض المستويات' },
  'classes.manage': { group: 'المستويات والمواد', label: 'إدارة المستويات' },
  'subjects.manage': { group: 'المستويات والمواد', label: 'إدارة المواد' },
  'assignments.manage': { group: 'المستويات والمواد', label: 'توزيع الأساتذة' },
  'timetable.view': { group: 'الجدول', label: 'عرض الجدول الدراسي' },
  'timetable.manage': { group: 'الجدول', label: 'إنشاء وتعديل الجدول' },
  'lessons.manage': { group: 'الجدول', label: 'تأجيل الحصص وإلغاؤها (المعلم: حصصه فقط)' },
  'lessons.create': { group: 'الجدول', label: 'إضافة حصص مفردة ومتكررة (المعلم: لمواده وطلابه فقط)' },
  'assessments.view': { group: 'العلامات', label: 'عرض التقييمات والعلامات' },
  'assessments.manage': { group: 'العلامات', label: 'إنشاء التقييمات' },
  'grades.enter': { group: 'العلامات', label: 'إدخال العلامات' },
  'grades.approve': { group: 'العلامات', label: 'اعتماد العلامات' },
  'grades.reopen': { group: 'العلامات', label: 'إعادة فتح علامات معتمدة' },
  'homework.view': { group: 'الواجبات', label: 'عرض الواجبات' },
  'homework.manage': { group: 'الواجبات', label: 'إدارة الواجبات' },
  'attendance.view': { group: 'الحضور', label: 'عرض الحضور والغياب' },
  'attendance.record': { group: 'الحضور', label: 'تسجيل الحضور والغياب' },
  'notes.view': { group: 'الملاحظات', label: 'عرض الملاحظات' },
  'notes.manage': { group: 'الملاحظات', label: 'إضافة الملاحظات' },
  'curriculum.manage': { group: 'المناهج والتعلم', label: 'إدارة المناهج واعتماد المحتوى' },
  'curriculum.contribute': { group: 'المناهج والتعلم', label: 'إضافة دروس واختبارات للمراجعة' },
  'learning.view': { group: 'المناهج والتعلم', label: 'عرض التعلم وأكاديمية القرآن' },
  'learning.assess': { group: 'المناهج والتعلم', label: 'تحديد المستويات وتقييم الطلاب' },
  'announcements.view': { group: 'التواصل', label: 'عرض الإعلانات' },
  'announcements.manage': { group: 'التواصل', label: 'نشر الإعلانات' },
  'messages.use': { group: 'التواصل', label: 'استخدام الرسائل' },
  'reports.view': { group: 'التقارير', label: 'عرض التقارير' },
  'reports.export': { group: 'التقارير', label: 'تصدير التقارير' },
  'finance.view': { group: 'المالية', label: 'عرض الاشتراكات والفواتير والتقارير المالية' },
  'finance.manage': { group: 'المالية', label: 'إدارة الباقات والاشتراكات والفواتير والمدفوعات' },
  'payroll.manage': { group: 'المالية', label: 'حساب رواتب المعلمين واعتمادها' },
  'marketing.manage': { group: 'التسويق', label: 'إدارة الخصومات والحملات والإحالات' },
  'certificates.manage': { group: 'الشهادات', label: 'إدارة القوالب وإصدار الشهادات' },
  'exams.manage': { group: 'الاختبارات', label: 'بنك الأسئلة وبناء الاختبارات وتصحيحها' },
  'zoom.manage': { group: 'زوم', label: 'إدارة مضيفي زوم والاجتماعات' },
  'moderation.manage': { group: 'التواصل', label: 'مراجعة بلاغات الرسائل' },
  'privacy.manage': { group: 'النظام', label: 'طلبات حذف الحسابات' },
  'users.manage': { group: 'النظام', label: 'إدارة الحسابات' },
  'permissions.manage': { group: 'النظام', label: 'إدارة الصلاحيات' },
  'settings.manage': { group: 'النظام', label: 'إعدادات المنصة والسنوات' },
  'audit.view': { group: 'النظام', label: 'عرض سجل العمليات' },
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** صلاحيات لا يمكن نزعها عن دور الإدارة لتجنب إغلاق النظام */
export const LOCKED_ADMIN_PERMISSIONS: Permission[] = ['users.manage', 'permissions.manage'];

/** صلاحيات لا يجوز منحها لغير الإدارة (حماية من تجاوز نطاق البيانات) */
export const ADMIN_ONLY_PERMISSIONS: Permission[] = [
  'users.manage',
  'permissions.manage',
  'settings.manage',
  'audit.view',
  'grades.approve',
  'grades.reopen',
  'students.manage',
  'students.archive',
  'teachers.manage',
  'guardians.manage',
  'classes.manage',
  'subjects.manage',
  'assignments.manage',
  'timetable.manage',
  'curriculum.manage',
  'finance.view',
  'finance.manage',
  'payroll.manage',
  'marketing.manage',
  'certificates.manage',
  'zoom.manage',
  'moderation.manage',
  'privacy.manage',
];

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  TEACHER: [
    'dashboard.view',
    'students.view',
    'classes.view',
    'timetable.view',
    'lessons.manage',
    'lessons.create',
    'assessments.view',
    'assessments.manage',
    'grades.enter',
    'exams.manage',
    'homework.view',
    'homework.manage',
    'attendance.view',
    'attendance.record',
    'notes.view',
    'notes.manage',
    'curriculum.contribute',
    'learning.view',
    'learning.assess',
    'announcements.view',
    'announcements.manage',
    'messages.use',
    'reports.view',
    'reports.export',
  ],
  PARENT: [
    'dashboard.view',
    'timetable.view',
    'assessments.view',
    'homework.view',
    'attendance.view',
    'notes.view',
    'learning.view',
    'announcements.view',
    'messages.use',
    'reports.view',
  ],
};
