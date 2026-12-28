import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { localTime, schoolTz } from '../../common/timezone';
import { CertificatesModule, CertificatesService } from '../certificates/certificates.module';
import { FinanceService } from '../finance/finance.service';
import { ScheduleService } from '../schedule/schedule.service';
import { AppClientModule } from '../app-client/app-client.module';
import { PlayService } from '../app-client/play.service';

const EVERY = 5 * 60_000, HOUR = 3600_000;
/** تذكير الحصة قبلها بساعة على الأكثر */
const LEAD = HOUR;

/**
 * مهام دورية داخل الخادم نفسه. كلها تُعاد بلا ضرر، فتوقف الخادم المجاني أو تشغيل نسختين لا يكرر إشعاراً.
 * حين ينام الخادم لا تعمل، فالتذكيرات تحتاج إلى خادم لا ينام.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger('Jobs');
  private timer?: NodeJS.Timeout;
  private hourly = 0;
  constructor(private prisma: PrismaService, private notify: NotifyService, private finance: FinanceService, private certificates: CertificatesService, private schedule: ScheduleService, private play: PlayService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID) return;
    this.timer = setInterval(() => void this.tick(), EVERY);
    this.timer.unref();
    setTimeout(() => void this.tick(), 20_000).unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async tick() {
    await this.safe('reminders', () => this.lessonReminders());
    if (Date.now() - this.hourly < HOUR) return;
    this.hourly = Date.now();
    await this.safe('play', () => this.play.sync());
    await this.safe('subscriptions', () => this.finance.remindExpiring());
    await this.safe('certificates', () => this.certificates.autoIssue());
    await this.safe('retention', () => this.retention());
  }
  private async safe(name: string, fn: () => Promise<unknown>) {
    try {
      await fn();
    } catch (e) {
      this.logger.error(`${name}: ${(e as Error).message}`);
    }
  }

  async lessonReminders(now = new Date()) {
    await this.schedule.sync();
    const lessons = await this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', remindedAt: null, startsAt: { gt: now, lte: new Date(+now + LEAD) } }, include: { section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } }, teacher: true } });
    for (const l of lessons) {
      // الحجز قبل الإرسال: نسختان من الخادم لا ترسلان التذكير مرتين
      if (!(await this.prisma.scheduledLesson.updateMany({ where: { id: l.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
      const parents = await this.notify.sectionGuardianUserIds(l.sectionId);
      const users = await this.prisma.user.findMany({ where: { id: { in: [...parents, l.teacher.userId] }, isActive: true, OR: [{ notifyPrefs: null }, { notifyPrefs: { reminders: true } }] }, select: { id: true, timezone: true } });
      for (const u of users) await this.notify.notify([u.id], { type: 'REMINDER', title: 'حصة خلال ساعة', body: `${l.sectionSubject.subject.name} (${groupName(l.section)}) — ${localTime(l.startsAt, u.timezone ?? schoolTz()).text}`, link: u.id === l.teacher.userId ? '/teacher/timetable' : '/parent/timetable' });
    }
    return lessons.length;
  }

  /** حذف ما انتهت حاجته. مدد الرسائل والإشعارات لا تعمل حتى تحددها الإدارة في متغيرات البيئة */
  async retention(now = new Date()) {
    const ago = (days: number) => new Date(+now - days * 24 * HOUR);
    await this.prisma.passwordReset.deleteMany({ where: { createdAt: { lt: ago(30) } } });
    // جهاز لم يفتح التطبيق منذ ثلاثة أشهر
    await this.prisma.pushDevice.deleteMany({ where: { seenAt: { lt: ago(90) } } });
    const n = Number(process.env.NOTIFICATION_RETENTION_DAYS), m = Number(process.env.MESSAGE_RETENTION_DAYS);
    if (n >= 30) await this.prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: ago(n) } } });
    // محادثة فيها بلاغ مفتوح لا تُحذف قبل البت فيه
    if (m >= 90) await this.prisma.conversation.deleteMany({ where: { updatedAt: { lt: ago(m) }, messages: { none: { reports: { some: { status: 'OPEN' } } } } } });
  }
}

@Module({ imports: [CertificatesModule, AppClientModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
