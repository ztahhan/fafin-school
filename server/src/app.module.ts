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
import { CurriculumModule } from './modules/learning/curriculum.module';
import { LearningModule } from './modules/learning/learning.module';
import { QuranModule } from './modules/learning/quran.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';

/**
 * بنية Modular Monolith: كل وحدة مستقلة بخدماتها ومساراتها،
 * والخدمات المشتركة (الصلاحيات، النطاق، السجل، الإشعارات) في CoreModule.
 */
@Module({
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
    ScheduleModule,
    AssessmentsModule,
    HomeworkModule,
    AttendanceModule,
    NotesModule,
    CommunicationModule,
    FilesModule,
    ReportsModule,
    DashboardModule,
    SiteModule,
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
