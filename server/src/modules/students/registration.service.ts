import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { FinanceService } from '../finance/finance.service';
import { GuardianDto, PeopleService } from '../people/people.module';
import { InvitationsService } from '../users/invitations.service';
import { StudentDto, StudentsService } from './student.service';

export interface RegistrationInput {
  inquiryId?: string; student: StudentDto; guardianId?: string; guardian?: GuardianDto; allowDuplicateGuardian?: boolean; relation?: string;
  subscription?: { planId?: string; subjectIds?: string[]; weeks?: number; startsOn: string; discountCode?: string };
}

/**
 * التسجيل في خطوة واحدة: ملف الطالب وولي أمره وشعبته واشتراكه وفاتورته في معاملة واحدة.
 * إن فشل جزء لا يبقى طالب بلا ولي أمر ولا حساب بلا طالب
 */
@Injectable()
export class RegistrationService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private students: StudentsService, private people: PeopleService, private finance: FinanceService, private invitations: InvitationsService) {}

  async register(user: AuthUser, d: RegistrationInput) {
    if (!d.guardianId === !d.guardian) throw new BadRequestException('اختر ولي أمر مسجلاً أو اكتب بيانات ولي أمر جديد');
    if (!d.student.sectionId) throw new BadRequestException('اختر الصف والشعبة');
    if (d.subscription && !user.permissions.includes('subscriptions.manage')) throw new ForbiddenException(NO_ACCESS);
    if (d.guardian && !d.allowDuplicateGuardian) await this.assertNewGuardian(d.guardian);

    const r = await this.prisma.$transaction(async (tx) => {
      if (d.inquiryId) {
        await tx.$queryRaw`SELECT 1 FROM "Inquiry" WHERE "id" = ${d.inquiryId} FOR UPDATE`;
        const q = await tx.inquiry.findUnique({ where: { id: d.inquiryId } });
        if (!q) throw new NotFoundException('الطلب غير موجود');
        if (q.studentId) throw new ConflictException('سُجّل طالب من هذا الطلب من قبل');
      }
      const student = await this.students.createIn(tx, user, d.student);
      const link = { studentId: student.id, relation: d.relation ?? 'ولي أمر', isPrimary: true };
      let guardianId = d.guardianId, credentials: { username: string; tempPassword?: string } | null = null, userId: string;
      if (d.guardian) {
        const g = await this.people.createGuardianIn(tx, user, { ...d.guardian, children: [link] });
        guardianId = g.guardian.id;
        credentials = g.credentials;
        userId = g.user.id;
      } else {
        const g = await tx.guardian.findUnique({ where: { id: guardianId }, include: { user: { select: { closedAt: true } } } });
        if (!g || g.user.closedAt) throw new NotFoundException('ولي الأمر غير موجود');
        await tx.studentGuardian.create({ data: { ...link, guardianId: g.id } });
        userId = g.userId;
      }
      const invoice = d.subscription ? await this.finance.subscribeIn(tx, { ...d.subscription, studentId: student.id, guardianId }) : null;
      if (d.inquiryId) await tx.inquiry.update({ where: { id: d.inquiryId }, data: { studentId: student.id, status: 'ENROLLED' } });
      await this.audit.log({ userId: user.id, action: 'STUDENT_REGISTERED', entity: 'Student', entityId: student.id, details: { fullName: student.fullName, sectionId: d.student.sectionId, guardianId, invoice: invoice?.number, inquiryId: d.inquiryId } }, tx);
      return { student, guardianId: guardianId!, userId, credentials, invoice };
    }, { timeout: 30_000 });

    if (r.invoice) await this.finance.subscribed(user, r.invoice);
    const invitation = d.guardian?.invite ? await this.invitations.send(user, r.userId) : null;
    const section = await this.prisma.section.findUniqueOrThrow({ where: { id: d.student.sectionId }, include: { gradeLevel: true, subjects: { include: { assignments: true, timetable: true } } } });
    await this.notify.notify([r.userId], { type: 'REGISTRATION', title: 'اكتمل التسجيل', body: `${r.student.fullName} — ${groupName(section)}`, link: '/parent' });
    // ما بقي على الإدارة حتى تبدأ الدراسة
    const left = [
      ...(section.subjects.some((s) => !s.assignments.length) ? ['TEACHERS'] : []),
      ...(section.subjects.some((s) => s.timetable.length < s.weeklyPeriods) ? ['TIMETABLE'] : []),
      ...(!r.invoice ? ['SUBSCRIPTION'] : []),
    ];
    return { student: r.student, guardianId: r.guardianId, credentials: r.credentials, invitation, invoice: r.invoice && { id: r.invoice.id, number: r.invoice.number, totalMinor: r.invoice.totalMinor, currency: r.invoice.currency }, section: { id: section.id, name: groupName(section) }, left };
  }

  /** هاتف أو بريد لولي أمر مسجل: يُربط الطالب بحسابه بدل فتح حساب ثانٍ */
  private async assertNewGuardian(g: GuardianDto) {
    const or = [...(g.phone ? [{ phone: g.phone }] : []), ...(g.email ? [{ email: { equals: g.email, mode: 'insensitive' as const } }] : [])];
    const same = or.length ? await this.prisma.user.findFirst({ where: { role: 'PARENT', closedAt: null, OR: or }, select: { fullName: true, guardian: { select: { id: true } } } }) : null;
    if (same?.guardian) throw new ConflictException({ message: `يوجد حساب ولي أمر بالهاتف أو البريد نفسه: ${same.fullName}. اربط الطالب به بدل حساب جديد`, code: 'DUPLICATE_GUARDIAN', details: { guardianId: same.guardian.id, fullName: same.fullName } });
  }
}
