import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface NotifyPayload {
  type: string;
  title: string;
  body?: string;
  link?: string;
}

/** إنشاء إشعارات داخل النظام */
@Injectable()
export class NotifyService {
  constructor(private prisma: PrismaService) {}

  async notify(userIds: (string | null | undefined)[], payload: NotifyPayload) {
    const ids = [...new Set(userIds.filter((x): x is string => !!x))];
    if (!ids.length) return;
    await this.prisma.notification.createMany({
      data: ids.map((userId) => ({ userId, ...payload })),
    });
  }

  /** حسابات أولياء أمور طلاب محددين */
  async guardianUserIds(studentIds: string[]) {
    const rows = await this.prisma.studentGuardian.findMany({
      where: { studentId: { in: studentIds } },
      select: { guardian: { select: { userId: true, user: { select: { isActive: true } } } } },
    });
    return rows.filter((r) => r.guardian.user.isActive).map((r) => r.guardian.userId);
  }

  /** أولياء أمور طلاب شعبة معينة في سنة */
  async sectionGuardianUserIds(sectionId: string) {
    const enr = await this.prisma.enrollment.findMany({ where: { sectionId }, select: { studentId: true } });
    return this.guardianUserIds(enr.map((e) => e.studentId));
  }

  async adminUserIds() {
    const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } });
    return admins.map((a) => a.id);
  }
}
