import { Injectable } from '@nestjs/common';
import { LessonKind } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { Permission } from '../common/permissions';
import { MailService } from './mail.service';
import { PermissionsService } from './permissions.service';
import { PushService } from './push.service';

export interface NotifyPayload {
  type: string;
  title: string;
  body?: string;
  link?: string;
}

/** أنواع الإشعارات مجمعة كما تظهر في التفضيلات. نوع بلا مجموعة لا يمكن إيقافه */
const GROUPS: Record<string, string> = {
  LESSON: 'LESSON', REMINDER: 'REMINDER', MESSAGE: 'MESSAGE', ANNOUNCEMENT: 'ANNOUNCEMENT', ATTENDANCE: 'ATTENDANCE', GRADES_PUBLISHED: 'GRADES', HOMEWORK_NEW: 'HOMEWORK', HOMEWORK_MISSING: 'HOMEWORK', HOMEWORK_SUBMITTED: 'HOMEWORK', HOMEWORK_GRADED: 'HOMEWORK', HOMEWORK_DUE: 'HOMEWORK',
  NOTE: 'NOTE', LEARNING: 'LEARNING', QUIZ: 'LEARNING', QURAN: 'LEARNING', EXAM: 'EXAM', REPORT: 'REPORT', ACHIEVEMENT: 'ACHIEVEMENT', CERTIFICATE: 'CERTIFICATE', INVOICE: 'BILLING', PAYMENT: 'BILLING', PAYMENT_PROOF: 'BILLING', INVOICE_DUE: 'BILLING', CONTRACT: 'WORK', PAYROLL: 'WORK', SUBSCRIPTION: 'BILLING', REFERRAL: 'MARKETING', MARKETING: 'MARKETING',
};
/** نص البريد وإشعار الهاتف عام لكل نوع: لا أسماء أطفال ولا درجات خارج المنصة */
const EMAIL_TITLES: Record<string, string> = {
  WORK: 'تحديث في العقود والمستحقات',
  LESSON: 'تغيير في مواعيد الحصص', REMINDER: 'تذكير بحصة قريبة', MESSAGE: 'رسالة جديدة في المنصة', ANNOUNCEMENT: 'إعلان جديد', ATTENDANCE: 'تحديث في الحضور', GRADES: 'علامات جديدة', HOMEWORK: 'تحديث في الواجبات',
  NOTE: 'ملاحظة جديدة', LEARNING: 'تحديث في التعلم', EXAM: 'تحديث في الاختبارات', REPORT: 'تقرير حصة جديد', ACHIEVEMENT: 'إنجاز جديد', CERTIFICATE: 'شهادة جديدة', BILLING: 'تحديث في الفواتير والاشتراك', MARKETING: 'خبر من برنامج الإحالة',
};

/** إنشاء إشعارات داخل النظام، ونسخة بالبريد لمن طلبها */
@Injectable()
export class NotifyService {
  constructor(private prisma: PrismaService, private mail: MailService, private push: PushService, private perms: PermissionsService) {}

  async notify(userIds: (string | null | undefined)[], payload: NotifyPayload) {
    let ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    const group = GROUPS[payload.type];
    const prefs = group ? await this.prisma.notifyPreference.findMany({ where: { userId: { in: ids } }, include: { user: { select: { email: true, emailVerifiedAt: true } } } }) : [];
    const muted = new Set(prefs.filter((p) => p.mutedTypes.includes(group)).map((p) => p.userId));
    ids = ids.filter((id) => !muted.has(id));
    if (!ids.length) return;
    await this.prisma.notification.createMany({ data: ids.map((userId) => ({ userId, ...payload })) });
    void this.push.send(ids, EMAIL_TITLES[group] ?? 'إشعار جديد', payload.link).catch(() => undefined);
    if (!this.mail.enabled) return;
    const to = prefs.filter((p) => p.email && !muted.has(p.userId) && p.user.email && p.user.emailVerifiedAt);
    void this.emails(to.map((p) => p.user.email!), EMAIL_TITLES[group] ?? 'إشعار جديد', payload.link).catch(() => undefined);
  }

  private async emails(list: string[], title: string, link?: string) {
    for (const email of list)
      await this.mail.send(email, title, { lang: 'ar', from: 'no-reply', title, body: 'لديك إشعار جديد في منصة حرف. افتح المنصة لقراءة التفاصيل.\n\nيمكنك إيقاف هذه الرسائل من صفحة «حسابي».', button: { text: 'فتح المنصة', url: `${process.env.PUBLIC_URL || 'https://harfp.online'}${link ?? '/'}` }, closing: 'فريق منصة حرف التعليمية' }, crypto.randomUUID());
  }

  /** حسابات أولياء أمور طلاب محددين */
  async guardianUserIds(studentIds: string[]) {
    const rows = await this.prisma.studentGuardian.findMany({
      where: { studentId: { in: studentIds }, authorized: true },
      select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } },
    });
    return rows.filter((r) => r.guardian.user.isActive).map((r) => r.guardian.userId);
  }

  /** أولياء أمور طلاب صف معين في سنة */
  async sectionGuardianUserIds(sectionId: string) {
    const enr = await this.prisma.enrollment.findMany({ where: { sectionId }, select: { studentId: true } });
    return this.guardianUserIds(enr.map((e) => e.studentId));
  }

  /** أولياء أمور طلاب حصة: الصف كله، أو طلابها المختارون وحدهم */
  async lessonGuardianUserIds(l: { id: string; kind: LessonKind; sectionId: string }) {
    if (l.kind === 'CLASS') return this.sectionGuardianUserIds(l.sectionId);
    return this.guardianUserIds((await this.prisma.lessonStudent.findMany({ where: { lessonId: l.id }, select: { studentId: true } })).map((x) => x.studentId));
  }

  /** المدراء الذين يملكون الصلاحية: لا يصل إشعار إلى من لا يستطيع فتح صفحته */
  async adminUserIds(permission: Permission) {
    const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true, role: true, adminRole: true, permissionOverrides: true } });
    const ok = await Promise.all(admins.map(async (a) => (await this.perms.effective(a)).includes(permission)));
    return admins.filter((_, i) => ok[i]).map((a) => a.id);
  }
}
