import { AdminRole, Role } from '@prisma/client';

/**
 * فهرس الصلاحيات في النظام.
 * الصلاحية تحدد "ماذا" يستطيع المستخدم فعله، أما "على أي بيانات" فيحدده
 * نطاق البيانات (Data Scope) في ScopeService حسب الدور:
 *  - الإدارة: كل البيانات
 *  - الأستاذ: الصفوف والمواد المسندة إليه فقط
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
  'classes.view': { group: 'الصفوف والمواد', label: 'عرض الصفوف' },
  'classes.manage': { group: 'الصفوف والمواد', label: 'إدارة الصفوف' },
  'subjects.manage': { group: 'الصفوف والمواد', label: 'إدارة المواد' },
  'assignments.manage': { group: 'الصفوف والمواد', label: 'توزيع الأساتذة' },
  'timetable.view': { group: 'الجدول', label: 'عرض الجدول الدراسي' },
  'timetable.manage': { group: 'الجدول', label: 'إنشاء وتعديل الجدول' },
  'lessons.manage': { group: 'الجدول', label: 'تأجيل الحصص وإلغاؤها (المعلم: حصصه فقط)' },
  'lessons.cancel': { group: 'الجدول', label: 'إلغاء الحصص واستعادتها (المعلم: حصصه فقط)' },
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
  'library.manage': { group: 'المناهج والتعلم', label: 'إدارة المكتبة المركزية' },
  'announcements.view': { group: 'التواصل', label: 'عرض الإعلانات' },
  'announcements.manage': { group: 'التواصل', label: 'نشر الإعلانات' },
  'messages.use': { group: 'التواصل', label: 'استخدام الرسائل' },
  'reports.view': { group: 'التقارير', label: 'عرض التقارير' },
  'reports.export': { group: 'التقارير', label: 'تصدير التقارير' },
  'finance.view': { group: 'المالية', label: 'عرض الاشتراكات والفواتير والتقارير المالية' },
  'finance.manage': { group: 'المالية', label: 'إدارة الباقات والاشتراكات والفواتير والمدفوعات' },
  'subscriptions.manage': { group: 'المالية', label: 'تفعيل الاشتراكات وتجديدها وإلغاؤها ورصيد الحصص' },
  'payments.approve': { group: 'المالية', label: 'اعتماد إثباتات الدفع ورفضها' },
  'expenses.manage': { group: 'المالية', label: 'تسجيل المصروفات وإلغاؤها' },
  'payroll.manage': { group: 'المالية', label: 'حساب رواتب المعلمين واعتمادها' },
  'contracts.manage': { group: 'المالية', label: 'عقود المعلمين' },
  'profits.manage': { group: 'المالية', label: 'نسب حصص الأرباح وتسوياتها' },
  'marketing.manage': { group: 'التسويق', label: 'إدارة الخصومات والحملات والإحالات' },
  'certificates.manage': { group: 'الشهادات', label: 'إدارة القوالب وإصدار الشهادات' },
  'rewards.manage': { group: 'المكافآت', label: 'إدارة الإنجازات والأوسمة واستوديو التصميم' },
  'rewards.award': { group: 'المكافآت', label: 'منح إنجاز يدوي (المعلم: لطلابه فقط)' },
  'exams.manage': { group: 'الاختبارات', label: 'بنك الأسئلة وبناء الاختبارات وتصحيحها' },
  'zoom.manage': { group: 'زوم', label: 'إدارة مضيفي زوم والاجتماعات' },
  'moderation.manage': { group: 'التواصل', label: 'مراجعة بلاغات الرسائل' },
  'privacy.manage': { group: 'النظام', label: 'طلبات حذف الحسابات' },
  'users.manage': { group: 'النظام', label: 'إدارة الحسابات كلها (تشمل العرض والإنشاء والتعديل والإيقاف وحسابات المدراء)' },
  'users.view': { group: 'النظام', label: 'عرض الحسابات' },
  'users.create': { group: 'النظام', label: 'إنشاء الحسابات ودعوة أصحابها' },
  'users.edit': { group: 'النظام', label: 'تعديل الحسابات واستعادة الدخول إليها' },
  'users.suspend': { group: 'النظام', label: 'إيقاف الحسابات وإعادة تفعيلها' },
  'admins.manage': { group: 'النظام', label: 'إدارة حسابات المدراء ضمن صلاحيات من يديرها' },
  'permissions.manage': { group: 'النظام', label: 'إدارة الصلاحيات' },
  'settings.manage': { group: 'النظام', label: 'إعدادات المنصة والسنوات' },
  'audit.view': { group: 'النظام', label: 'عرض سجل العمليات' },
  'records.delete': { group: 'النظام', label: 'حذف السجلات نهائياً (مع صلاحية القسم نفسه)' },
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

/** صلاحية عامة تشمل صلاحيات أدق، ما لم يُمنع الأدق صراحة عن الحساب */
export const IMPLIED: Partial<Record<Permission, Permission[]>> = {
  'users.manage': ['users.view', 'users.create', 'users.edit', 'users.suspend', 'admins.manage'],
  'finance.manage': ['subscriptions.manage'],
  'lessons.manage': ['lessons.cancel'],
};

/** لا يمنحها ولا ينزعها إلا المدير الأعلى */
export const CRITICAL_PERMISSIONS: Permission[] = ['users.manage', 'admins.manage', 'permissions.manage', 'audit.view', 'profits.manage'];

/** صلاحيات لا يمكن نزعها عن دور الإدارة لتجنب إغلاق النظام */
export const LOCKED_ADMIN_PERMISSIONS: Permission[] = ['users.manage', 'permissions.manage'];

/** صلاحيات لا يجوز منحها لغير الإدارة (حماية من تجاوز نطاق البيانات) */
export const ADMIN_ONLY_PERMISSIONS: Permission[] = [
  'records.delete',
  'users.manage',
  'users.view',
  'users.create',
  'users.edit',
  'users.suspend',
  'admins.manage',
  'subscriptions.manage',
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
  'payments.approve',
  'expenses.manage',
  'contracts.manage',
  'profits.manage',
  'library.manage',
  'marketing.manage',
  'certificates.manage',
  'rewards.manage',
  'zoom.manage',
  'moderation.manage',
  'privacy.manage',
];

export const ADMIN_ROLES: Record<AdminRole, string> = { SUPER: 'المدير الأعلى', ADMIN: 'مدير', ACADEMIC: 'مدير أكاديمي', FINANCIAL: 'مدير مالي', SUPPORT: 'مدير الدعم', HR: 'مدير الموارد البشرية' };
export type LimitedAdminRole = Exclude<AdminRole, 'SUPER' | 'ADMIN'>;
/** نقطة بداية تعدّلها الإدارة من صفحة الصلاحيات */
export const DEFAULT_ADMIN_ROLE_PERMISSIONS: Record<LimitedAdminRole, Permission[]> = {
  ACADEMIC: [
    'dashboard.view', 'students.view', 'students.manage', 'students.archive', 'teachers.view', 'guardians.view', 'classes.view', 'classes.manage', 'subjects.manage', 'assignments.manage',
    'timetable.view', 'timetable.manage', 'lessons.manage', 'lessons.create', 'assessments.view', 'assessments.manage', 'grades.enter', 'grades.approve', 'grades.reopen', 'homework.view', 'homework.manage',
    'attendance.view', 'attendance.record', 'notes.view', 'notes.manage', 'curriculum.manage', 'curriculum.contribute', 'learning.view', 'learning.assess', 'announcements.view', 'announcements.manage', 'messages.use',
    'reports.view', 'reports.export', 'certificates.manage', 'rewards.manage', 'rewards.award', 'exams.manage', 'zoom.manage', 'library.manage', 'users.view', 'records.delete',
  ],
  FINANCIAL: ['dashboard.view', 'students.view', 'guardians.view', 'teachers.view', 'finance.view', 'finance.manage', 'payments.approve', 'expenses.manage', 'payroll.manage', 'contracts.manage', 'marketing.manage', 'reports.view', 'reports.export', 'announcements.view', 'messages.use', 'users.view', 'records.delete'],
  SUPPORT: ['dashboard.view', 'students.view', 'guardians.view', 'guardians.manage', 'teachers.view', 'timetable.view', 'attendance.view', 'announcements.view', 'messages.use', 'moderation.manage', 'users.view', 'users.create', 'users.edit', 'users.suspend', 'records.delete'],
  HR: ['dashboard.view', 'teachers.view', 'teachers.manage', 'contracts.manage', 'timetable.view', 'announcements.view', 'messages.use', 'users.view', 'users.create', 'users.edit', 'users.suspend', 'records.delete'],
};

export const DEFAULT_ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  // حصص الأرباح للمدير الأعلى حتى يمنحها لغيره
  ADMIN: ALL_PERMISSIONS.filter((p) => p !== 'profits.manage'),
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
    'rewards.award',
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
