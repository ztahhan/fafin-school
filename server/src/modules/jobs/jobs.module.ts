import { Injectable, Logger, Module, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { localTime, schoolTz } from '../../common/timezone';
import { CertificatesModule, CertificatesService } from '../certificates/certificates.module';
import { FinanceService } from '../finance/finance.service';
import { CreditsService } from '../credits/credits.service';
import { RewardsModule } from '../rewards/rewards.module';
import { AchievementsService } from '../rewards/achievements.service';
import { ReplacementService } from '../schedule/replacement.service';
import { ScheduleService } from '../schedule/schedule.service';
import { AppClientModule } from '../app-client/app-client.module';
import { PlayService } from '../app-client/play.service';
import { scheduleSettings } from '../schedule/settings';
import { ZoomService } from '../zoom/zoom.module';
import { MeetingsService } from '../meetings/meetings.service';
import { CommunicationModule, CommunicationService } from '../communication/communication.module';
import { HomeworkModule, HomeworkService } from '../homework/homework.module';
import { LibraryModule, LibraryService } from '../library/library.module';
import { ContractsService } from '../finance/contracts.service';

const EVERY = 5 * 60_000, HOUR = 3600_000;
const MIN = 60_000;
const leadText = (m: number) => (m % 1440 === 0 ? (m === 1440 ? 'حصة خلال يوم' : `حصة خلال ${m / 1440} أيام`) : m === 60 ? 'حصة خلال ساعة' : m % 60 === 0 ? `حصة خلال ${m / 60} ساعات` : `حصة خلال ${m} دقيقة`);

/**
 * مهام دورية داخل الخادم نفسه. كلها تُعاد بلا ضرر، فتوقف الخادم المجاني أو تشغيل نسختين لا يكرر إشعاراً.
 * حين ينام الخادم لا تعمل، فالتذكيرات تحتاج إلى خادم لا ينام.
 */
@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private logger = new Logger('Jobs');
  private timer?: NodeJS.Timeout;
  private hourly = 0;
  constructor(private prisma: PrismaService, private notify: NotifyService, private finance: FinanceService, private certificates: CertificatesService, private schedule: ScheduleService, private play: PlayService, private zoom: ZoomService, private replacements: ReplacementService, private credits: CreditsService, private achievements: AchievementsService, private meetings: MeetingsService, private news: CommunicationService, private homework: HomeworkService, private library: LibraryService, private contracts: ContractsService) {}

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
    await this.safe('zoom', () => this.zoom.maintain());
    await this.safe('announcements', () => this.news.publishDue());
    await this.safe('attendance', () => this.meetings.collect());
    await this.safe('replacements', async () => { await this.replacements.expire(); await this.replacements.coverLeaves(); });
    if (Date.now() - this.hourly < HOUR) return;
    this.hourly = Date.now();
    await this.safe('play', () => this.play.sync());
    await this.safe('subscriptions', () => this.finance.remindExpiring());
    await this.safe('invoices', () => this.finance.remindInvoices());
    await this.safe('contracts', () => this.contracts.remindExpiring());
    await this.safe('homework', () => this.homework.remindDue());
    await this.safe('library', () => this.library.syncDue());
    await this.safe('certificates', () => this.certificates.autoIssue());
    await this.safe('credits', () => this.credits.closeEnded());
    await this.safe('achievements', () => this.achievements.evaluateAll());
    await this.safe('sessions', () => this.prisma.userSession.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now() - 90 * 24 * HOUR) } } }));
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
    const leads = [...(await scheduleSettings(this.prisma)).reminders].sort((a, b) => a - b);
    if (!leads.length) return 0;
    const near = await this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', startsAt: { gt: now, lte: new Date(+now + leads[leads.length - 1] * MIN) } }, include: { section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } }, teacher: true } });
    // أقرب موعد تذكير حلّ وقته، إن لم يُرسل تذكير بعده. توقف الخادم لا يجمع التذكيرات الفائتة: يُرسل أقربها فقط
    const due = (l: { startsAt: Date }) => { const lead = leads.find((m) => +l.startsAt - m * MIN <= +now)!; return { lead, at: new Date(+l.startsAt - lead * MIN) }; };
    const lessons = near.filter((l) => !l.remindedAt || l.remindedAt < due(l).at);
    for (const l of lessons) {
      // الحجز قبل الإرسال: نسختان من الخادم لا ترسلان التذكير مرتين
      if (!(await this.prisma.scheduledLesson.updateMany({ where: { id: l.id, status: 'SCHEDULED', OR: [{ remindedAt: null }, { remindedAt: { lt: due(l).at } }] }, data: { remindedAt: now } })).count) continue;
      const parents = await this.notify.lessonGuardianUserIds(l);
      const users = await this.prisma.user.findMany({ where: { id: { in: [...parents, l.teacher.userId] }, isActive: true, OR: [{ notifyPrefs: null }, { notifyPrefs: { reminders: true } }] }, select: { id: true, timezone: true } });
      for (const u of users) await this.notify.notify([u.id], { type: 'REMINDER', title: leadText(due(l).lead), body: `${l.sectionSubject.subject.name} (${groupName(l.section)}) — ${localTime(l.startsAt, u.timezone ?? schoolTz()).text}`, link: u.id === l.teacher.userId ? '/teacher/timetable' : '/parent/timetable' });
    }
    return lessons.length;
  }

  /** حذف ما انتهت حاجته. مدد الرسائل والإشعارات لا تعمل حتى تحددها الإدارة في متغيرات البيئة */
  async retention(now = new Date()) {
    const ago = (days: number) => new Date(+now - days * 24 * HOUR);
    await this.prisma.passwordReset.deleteMany({ where: { createdAt: { lt: ago(30) } } });
    // جهاز لم يفتح التطبيق منذ ثلاثة أشهر
    await this.prisma.pushDevice.deleteMany({ where: { seenAt: { lt: ago(90) } } });
    // أسماء الداخلين إلى زوم تساعد في تسجيل الحضور فقط
    await this.prisma.zoomParticipant.deleteMany({ where: { joinedAt: { lt: ago(30) } } });
    await this.prisma.lessonMeeting.updateMany({ where: { endsAt: { lt: ago(30) }, attendance: { not: Prisma.DbNull } }, data: { attendance: [] } });
    await this.prisma.zoomEvent.deleteMany({ where: { createdAt: { lt: ago(30) } } });
    await this.prisma.meetingSyncLog.deleteMany({ where: { createdAt: { lt: ago(90) } } });
    const n = Number(process.env.NOTIFICATION_RETENTION_DAYS), m = Number(process.env.MESSAGE_RETENTION_DAYS);
    if (n >= 30) await this.prisma.notification.deleteMany({ where: { readAt: { not: null }, createdAt: { lt: ago(n) } } });
    // محادثة فيها بلاغ مفتوح لا تُحذف قبل البت فيه
    if (m >= 90) await this.prisma.conversation.deleteMany({ where: { updatedAt: { lt: ago(m) }, messages: { none: { reports: { some: { status: 'OPEN' } } } } } });
  }
}

@Module({ imports: [CommunicationModule, HomeworkModule, LibraryModule, CertificatesModule, AppClientModule, RewardsModule], providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
