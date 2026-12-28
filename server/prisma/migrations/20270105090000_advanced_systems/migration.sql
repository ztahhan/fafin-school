-- بديل المعلم وتقارير الحصص ورصيد الحصص والمكافآت واستوديو التصميم. إضافة فقط: لا حذف ولا تغيير لبيانات قائمة
-- للتراجع: DROP TABLE "StudentAward", "Achievement", "DesignAsset", "DesignTemplate", "LessonCreditEntry", "LessonCreditUse", "LessonCreditBucket", "AttendanceChange", "LessonReport", "LessonReplacement"; ثم حذف الأعمدة المضافة أدناه. تبقى قيمتا LEFT_EARLY و REVIEW في النوع بلا أثر بعد تحويل سجلاتهما إلى LATE و PRESENT.
-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AttendanceStatus" ADD VALUE 'LEFT_EARLY';
ALTER TYPE "AttendanceStatus" ADD VALUE 'REVIEW';

-- AlterTable
ALTER TABLE "AttendanceRecord" ADD COLUMN     "connectedMinutes" INTEGER,
ADD COLUMN     "firstJoinAt" TIMESTAMP(3),
ADD COLUMN     "joinCount" INTEGER,
ADD COLUMN     "lastLeaveAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Certificate" ADD COLUMN     "design" JSONB,
ADD COLUMN     "extra" JSONB,
ADD COLUMN     "replaceKind" TEXT,
ADD COLUMN     "replaceReason" TEXT,
ADD COLUMN     "stage" TEXT;

-- AlterTable
ALTER TABLE "CertificateTemplate" ADD COLUMN     "bodyEn" TEXT,
ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'COURSE',
ADD COLUMN     "courseEn" TEXT,
ADD COLUMN     "designIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "language" TEXT NOT NULL DEFAULT 'AR',
ADD COLUMN     "signatoryEn" TEXT,
ADD COLUMN     "titleEn" TEXT,
ADD COLUMN     "usesDesign" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "creditKinds" TEXT[] DEFAULT ARRAY['INDIVIDUAL', 'GROUP']::TEXT[],
ADD COLUMN     "creditPeriod" TEXT NOT NULL DEFAULT 'TOTAL',
ADD COLUMN     "creditRules" JSONB,
ADD COLUMN     "creditsSince" TIMESTAMP(3),
ADD COLUMN     "lessonCredits" INTEGER;

-- AlterTable
ALTER TABLE "ScheduleSettings" ADD COLUMN     "mandatoryChecks" TEXT[] DEFAULT ARRAY['TEACHER_TIME', 'STUDENT_TIME', 'BREAK', 'LOAD', 'ZOOM', 'CREDIT']::TEXT[],
ADD COLUMN     "replacementMode" TEXT NOT NULL DEFAULT 'PROPOSE',
ADD COLUMN     "replacementOrder" TEXT[] DEFAULT ARRAY['SAME_LEVEL', 'PREFERRED', 'KNOWS_LEVEL', 'LOW_LOAD']::TEXT[],
ADD COLUMN     "requireSubscription" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "rewardStage" TEXT;

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "canSubstitute" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxDailyMinutes" INTEGER,
ADD COLUMN     "maxWeeklyMinutes" INTEGER,
ADD COLUMN     "stages" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "TeacherSubject" ADD COLUMN     "preferred" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "LessonReplacement" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "leaveId" TEXT,
    "fromTeacherId" TEXT NOT NULL,
    "toTeacherId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "basis" JSONB,
    "requestedById" TEXT,
    "resolvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "LessonReplacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonReport" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "topics" TEXT,
    "skills" TEXT,
    "understanding" INTEGER,
    "strengths" TEXT,
    "improvements" TEXT,
    "homework" TEXT,
    "nextSteps" TEXT,
    "parentNote" TEXT,
    "privateNote" TEXT,
    "publishedAt" TIMESTAMP(3),
    "authorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttendanceChange" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "fromStatus" "AttendanceStatus" NOT NULL,
    "toStatus" "AttendanceStatus" NOT NULL,
    "reason" TEXT,
    "changedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AttendanceChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonCreditBucket" (
    "id" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "granted" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonCreditBucket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonCreditUse" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "bucketId" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "note" TEXT,
    "decided" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonCreditUse_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonCreditEntry" (
    "id" TEXT NOT NULL,
    "seq" SERIAL NOT NULL,
    "key" TEXT NOT NULL,
    "bucketId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subscriptionId" TEXT NOT NULL,
    "lessonId" TEXT,
    "type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "balanceBefore" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" TEXT,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LessonCreditEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignTemplate" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "stage" TEXT,
    "subjectId" TEXT,
    "design" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DesignTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DesignAsset" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesignAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Achievement" (
    "id" TEXT NOT NULL,
    "code" TEXT,
    "kind" TEXT NOT NULL,
    "tier" TEXT,
    "nameAr" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "descriptionAr" TEXT NOT NULL DEFAULT '',
    "descriptionEn" TEXT NOT NULL DEFAULT '',
    "icon" TEXT NOT NULL DEFAULT 'star',
    "category" TEXT NOT NULL,
    "stage" TEXT,
    "rule" TEXT NOT NULL,
    "target" INTEGER NOT NULL DEFAULT 1,
    "subjectId" TEXT,
    "curriculumId" TEXT,
    "examId" TEXT,
    "skill" "Skill",
    "startsOn" DATE,
    "endsOn" DATE,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "needsApproval" BOOLEAN NOT NULL DEFAULT false,
    "maxAwards" INTEGER NOT NULL DEFAULT 1,
    "designIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Achievement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentAward" (
    "id" TEXT NOT NULL,
    "achievementId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'GRANTED',
    "stage" TEXT NOT NULL,
    "snapshot" JSONB NOT NULL,
    "automatic" BOOLEAN NOT NULL DEFAULT true,
    "note" TEXT,
    "awardedById" TEXT,
    "grantedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentAward_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LessonReplacement_lessonId_idx" ON "LessonReplacement"("lessonId");

-- CreateIndex
CREATE INDEX "LessonReplacement_status_createdAt_idx" ON "LessonReplacement"("status", "createdAt");

-- CreateIndex
CREATE INDEX "LessonReport_studentId_publishedAt_idx" ON "LessonReport"("studentId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "LessonReport_lessonId_studentId_key" ON "LessonReport"("lessonId", "studentId");

-- CreateIndex
CREATE INDEX "AttendanceChange_recordId_idx" ON "AttendanceChange"("recordId");

-- CreateIndex
CREATE INDEX "LessonCreditBucket_studentId_endsOn_idx" ON "LessonCreditBucket"("studentId", "endsOn");

-- CreateIndex
CREATE UNIQUE INDEX "LessonCreditBucket_subscriptionId_startsOn_key" ON "LessonCreditBucket"("subscriptionId", "startsOn");

-- CreateIndex
CREATE INDEX "LessonCreditUse_state_idx" ON "LessonCreditUse"("state");

-- CreateIndex
CREATE UNIQUE INDEX "LessonCreditUse_lessonId_studentId_key" ON "LessonCreditUse"("lessonId", "studentId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonCreditEntry_seq_key" ON "LessonCreditEntry"("seq");

-- CreateIndex
CREATE UNIQUE INDEX "LessonCreditEntry_key_key" ON "LessonCreditEntry"("key");

-- CreateIndex
CREATE INDEX "LessonCreditEntry_studentId_createdAt_idx" ON "LessonCreditEntry"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "LessonCreditEntry_bucketId_idx" ON "LessonCreditEntry"("bucketId");

-- CreateIndex
CREATE INDEX "DesignTemplate_kind_status_idx" ON "DesignTemplate"("kind", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DesignAsset_attachmentId_key" ON "DesignAsset"("attachmentId");

-- CreateIndex
CREATE UNIQUE INDEX "Achievement_code_key" ON "Achievement"("code");

-- CreateIndex
CREATE INDEX "StudentAward_studentId_status_idx" ON "StudentAward"("studentId", "status");

-- CreateIndex
CREATE INDEX "StudentAward_status_createdAt_idx" ON "StudentAward"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentAward_achievementId_studentId_seq_key" ON "StudentAward"("achievementId", "studentId", "seq");

-- AddForeignKey
ALTER TABLE "LessonReplacement" ADD CONSTRAINT "LessonReplacement_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReplacement" ADD CONSTRAINT "LessonReplacement_leaveId_fkey" FOREIGN KEY ("leaveId") REFERENCES "TeacherLeave"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReplacement" ADD CONSTRAINT "LessonReplacement_fromTeacherId_fkey" FOREIGN KEY ("fromTeacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReplacement" ADD CONSTRAINT "LessonReplacement_toTeacherId_fkey" FOREIGN KEY ("toTeacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReport" ADD CONSTRAINT "LessonReport_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonReport" ADD CONSTRAINT "LessonReport_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttendanceChange" ADD CONSTRAINT "AttendanceChange_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "AttendanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditBucket" ADD CONSTRAINT "LessonCreditBucket_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "Subscription"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditBucket" ADD CONSTRAINT "LessonCreditBucket_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditUse" ADD CONSTRAINT "LessonCreditUse_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditUse" ADD CONSTRAINT "LessonCreditUse_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditUse" ADD CONSTRAINT "LessonCreditUse_bucketId_fkey" FOREIGN KEY ("bucketId") REFERENCES "LessonCreditBucket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditEntry" ADD CONSTRAINT "LessonCreditEntry_bucketId_fkey" FOREIGN KEY ("bucketId") REFERENCES "LessonCreditBucket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonCreditEntry" ADD CONSTRAINT "LessonCreditEntry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignTemplate" ADD CONSTRAINT "DesignTemplate_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DesignAsset" ADD CONSTRAINT "DesignAsset_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentAward" ADD CONSTRAINT "StudentAward_achievementId_fkey" FOREIGN KEY ("achievementId") REFERENCES "Achievement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentAward" ADD CONSTRAINT "StudentAward_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- الحصص القائمة اجتازت فحص التعارض عند حفظها، فتصبح مؤكدة
UPDATE "ScheduledLesson" SET "confirmedAt" = CURRENT_TIMESTAMP WHERE "confirmedAt" IS NULL AND "status" = 'SCHEDULED' AND "startsAt" > CURRENT_TIMESTAMP;

INSERT INTO "RolePermission" ("role", "permission")
SELECT DISTINCT "role", 'rewards.manage' FROM "RolePermission" WHERE "role" = 'ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "RolePermission" ("role", "permission")
SELECT DISTINCT "role", 'rewards.award' FROM "RolePermission" WHERE "role" IN ('ADMIN', 'TEACHER') ON CONFLICT DO NOTHING;
