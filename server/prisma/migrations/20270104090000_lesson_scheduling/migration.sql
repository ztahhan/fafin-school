-- الحصص بوقت حر وللطلاب المختارين والمتكررة، وغياب المعلم، وإعدادات الحصص، وتفاصيل زوم. إضافة فقط: لا حذف ولا تغيير لبيانات قائمة
-- CreateEnum
CREATE TYPE "LessonKind" AS ENUM ('CLASS', 'GROUP', 'INDIVIDUAL');

-- AlterTable
ALTER TABLE "ScheduledLesson" ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "createdById" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "isPinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "kind" "LessonKind" NOT NULL DEFAULT 'CLASS',
ADD COLUMN     "online" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "previousStartsAt" TIMESTAMP(3),
ADD COLUMN     "seriesId" TEXT,
ADD COLUMN     "title" TEXT,
ADD COLUMN     "zoomError" TEXT;

-- AlterTable
ALTER TABLE "ZoomHost" ADD COLUMN     "checkError" TEXT,
ADD COLUMN     "checkedAt" TIMESTAMP(3),
ADD COLUMN     "licenseType" INTEGER,
ADD COLUMN     "zoomUserId" TEXT;

-- AlterTable
ALTER TABLE "ZoomMeeting" ADD COLUMN     "lastEventAt" TIMESTAMP(3),
ADD COLUMN     "syncedAt" TIMESTAMP(3),
ADD COLUMN     "uuid" TEXT;

-- CreateTable
CREATE TABLE "LessonStudent" (
    "lessonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,

    CONSTRAINT "LessonStudent_pkey" PRIMARY KEY ("lessonId","studentId")
);

-- CreateTable
CREATE TABLE "LessonSeries" (
    "id" TEXT NOT NULL,
    "frequency" TEXT NOT NULL,
    "interval" INTEGER NOT NULL DEFAULT 1,
    "weekdays" INTEGER[],
    "startDate" DATE NOT NULL,
    "until" DATE,
    "count" INTEGER,
    "startTime" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "timezone" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonSeries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherLeave" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherLeave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "joinBefore" INTEGER NOT NULL DEFAULT 15,
    "joinAfter" INTEGER NOT NULL DEFAULT 15,
    "reminders" INTEGER[] DEFAULT ARRAY[1440, 60, 15]::INTEGER[],
    "breakMinutes" INTEGER NOT NULL DEFAULT 0,
    "zoomAheadHours" INTEGER NOT NULL DEFAULT 48,
    "events" TEXT[] DEFAULT ARRAY['CREATED', 'CONFIRMED', 'MOVED', 'CANCELLED', 'TEACHER', 'ZOOM_CHANGED']::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduleSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ZoomParticipant" (
    "id" TEXT NOT NULL,
    "meetingId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL,
    "leftAt" TIMESTAMP(3),

    CONSTRAINT "ZoomParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ZoomEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZoomEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ZoomCleanup" (
    "zoomId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZoomCleanup_pkey" PRIMARY KEY ("zoomId")
);

-- CreateIndex
CREATE INDEX "LessonStudent_studentId_idx" ON "LessonStudent"("studentId");

-- CreateIndex
CREATE INDEX "TeacherLeave_teacherId_startsAt_idx" ON "TeacherLeave"("teacherId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "ZoomParticipant_meetingId_key_joinedAt_key" ON "ZoomParticipant"("meetingId", "key", "joinedAt");

-- CreateIndex
CREATE INDEX "ScheduledLesson_seriesId_startsAt_idx" ON "ScheduledLesson"("seriesId", "startsAt");

-- AddForeignKey
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "LessonSeries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonStudent" ADD CONSTRAINT "LessonStudent_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonStudent" ADD CONSTRAINT "LessonStudent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonSeries" ADD CONSTRAINT "LessonSeries_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherLeave" ADD CONSTRAINT "TeacherLeave_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherLeave" ADD CONSTRAINT "TeacherLeave_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ZoomParticipant" ADD CONSTRAINT "ZoomParticipant_meetingId_fkey" FOREIGN KEY ("meetingId") REFERENCES "ZoomMeeting"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- الصلاحية الجديدة للأدوار المحفوظة في قاعدة البيانات (القاعدة الجديدة تأخذها من seed-base)
INSERT INTO "RolePermission" ("role", "permission")
SELECT DISTINCT "role", 'lessons.create' FROM "RolePermission" WHERE "role" IN ('ADMIN', 'TEACHER') ON CONFLICT DO NOTHING;
