-- الحصص بتاريخ محدد، وأوقات التوفر، والمنطقة الزمنية للمستخدم. إضافة فقط، لا تمس بيانات موجودة.
-- للتراجع: DROP TABLE "ScheduledLesson"; DROP TABLE "AvailabilitySlot"; DROP TYPE "LessonStatus"; ALTER TABLE "User" DROP COLUMN "timezone"; DELETE FROM "RolePermission" WHERE "permission" = 'lessons.manage';
CREATE TYPE "LessonStatus" AS ENUM ('SCHEDULED', 'CANCELLED');

ALTER TABLE "User" ADD COLUMN "timezone" TEXT;

CREATE TABLE "ScheduledLesson" (
    "id" TEXT NOT NULL,
    "yearId" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "sectionSubjectId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "timetableEntryId" TEXT,
    "date" DATE NOT NULL,
    "periodNo" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "room" TEXT,
    "status" "LessonStatus" NOT NULL DEFAULT 'SCHEDULED',
    "originalDate" DATE,
    "originalPeriodNo" INTEGER,
    "movedAt" TIMESTAMP(3),
    "reason" TEXT,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ScheduledLesson_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AvailabilitySlot" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT,
    "studentId" TEXT,
    "day" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    CONSTRAINT "AvailabilitySlot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AvailabilitySlot_one_owner" CHECK (("teacherId" IS NULL) <> ("studentId" IS NULL))
);

CREATE UNIQUE INDEX "ScheduledLesson_timetableEntryId_originalDate_key" ON "ScheduledLesson"("timetableEntryId", "originalDate");
CREATE INDEX "ScheduledLesson_startsAt_idx" ON "ScheduledLesson"("startsAt");
CREATE INDEX "ScheduledLesson_sectionId_date_idx" ON "ScheduledLesson"("sectionId", "date");
CREATE INDEX "ScheduledLesson_teacherId_date_idx" ON "ScheduledLesson"("teacherId", "date");
CREATE INDEX "AvailabilitySlot_teacherId_idx" ON "AvailabilitySlot"("teacherId");
CREATE INDEX "AvailabilitySlot_studentId_idx" ON "AvailabilitySlot"("studentId");

-- ضمان عدم التعارض حتى مع طلبين في اللحظة نفسها. الحصة الملغاة لا تحجز وقتها. (Prisma لا يدعم الفهارس الجزئية فلا تظهر في المخطط)
CREATE UNIQUE INDEX "ScheduledLesson_section_slot_active" ON "ScheduledLesson"("sectionId", "date", "periodNo") WHERE "status" = 'SCHEDULED';
CREATE UNIQUE INDEX "ScheduledLesson_teacher_slot_active" ON "ScheduledLesson"("teacherId", "date", "periodNo") WHERE "status" = 'SCHEDULED';

ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_yearId_fkey" FOREIGN KEY ("yearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_sectionSubjectId_fkey" FOREIGN KEY ("sectionSubjectId") REFERENCES "SectionSubject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_timetableEntryId_fkey" FOREIGN KEY ("timetableEntryId") REFERENCES "TimetableEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AvailabilitySlot" ADD CONSTRAINT "AvailabilitySlot_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AvailabilitySlot" ADD CONSTRAINT "AvailabilitySlot_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- الصلاحية الجديدة للأدوار المحفوظة في قاعدة البيانات (القاعدة الجديدة تأخذها من seed-base)
INSERT INTO "RolePermission" ("role", "permission")
SELECT DISTINCT "role", 'lessons.manage' FROM "RolePermission" WHERE "role" IN ('ADMIN', 'TEACHER') ON CONFLICT DO NOTHING;
