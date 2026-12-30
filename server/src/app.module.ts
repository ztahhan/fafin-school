import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.service';
import { CoreModule } from './core/core.module';
import { AuthGuard } from './core/auth.guard';
import { AuthModule } from './modules/auth/auth.module';
import { UsersModule } from './modules/users/users.module';
import { SettingsModule } from './modules/settings/settings.module';
import { ClassesModule } from './modules/classes/classes.module';
import { StudentsModule } from './modules/students/students.module';
import { PeopleModule } from './modules/people/people.module';
import { CertificatesModule } from './modules/certificates/certificates.module';
import { ExamsModule } from './modules/exams/exams.module';
import { AccountModule } from './modules/account/account.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { MeetingsModule } from './modules/meetings/meetings.module';
import { LibraryModule } from './modules/library/library.module';
import { TextbooksModule } from './modules/textbooks/textbooks.module';
import { ZoomModule } from './modules/zoom/zoom.module';
import { FinanceModule } from './modules/finance/finance.module';
import { CenterModule } from './modules/center/center.module';
import { RewardsModule } from './modules/rewards/rewards.module';
import { CreditsModule } from './modules/credits/credits.module';
import { ScheduleModule } from './modules/schedule/schedule.module';
import { TimetableModule } from './modules/timetable/timetable.module';
import { AssessmentsModule } from './modules/assessments/assessments.module';
import { HomeworkModule } from './modules/homework/homework.module';
import { AttendanceModule } from './modules/attendance/attendance.module';
import { NotesModule } from './modules/notes/notes.module';
import { CommunicationModule } from './modules/communication/communication.module';
import { FilesModule } from './modules/files/files.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SiteModule } from './modules/site/site.module';
import { BlogModule } from './modules/blog/blog.module';
import { CurriculumModule } from './modules/learning/curriculum.module';
import { LearningModule } from './modules/learning/learning.module';
import { QuranModule } from './modules/learning/quran.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { AppClientModule } from './modules/app-client/app-client.module';
import { HealthController } from './health.controller';

/**
 * بنية Modular Monolith: كل وحدة مستقلة بخدماتها ومساراتها،
 * والخدمات المشتركة (الصلاحيات، النطاق، السجل، الإشعارات) في CoreModule.
 */
@Module({
  controllers: [HealthController],
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    CoreModule,
    AuthModule,
    UsersModule,
    SettingsModule,
    ClassesModule,
    StudentsModule,
    PeopleModule,
    TimetableModule,
    CreditsModule,
    RewardsModule,
    CenterModule,
    ScheduleModule,
    FinanceModule,
    ExamsModule,
    CertificatesModule,
    MeetingsModule,
    LibraryModule,
    TextbooksModule,
    ZoomModule,
    AccountModule,
    AppClientModule,
    AnalyticsModule,
    JobsModule,
    AssessmentsModule,
    HomeworkModule,
    AttendanceModule,
    NotesModule,
    CommunicationModule,
    FilesModule,
    ReportsModule,
    DashboardModule,
    SiteModule,
    BlogModule,
    CurriculumModule,
    LearningModule,
    QuranModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
