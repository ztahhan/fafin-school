-- منصة لكل حصة، ومزامنة موثوقة مع Zoom وGoogle Meet: الحالة والمحاولات والسجل والإعدادات. إضافات فقط، ولا يتغيّر شيء محفوظ
-- AlterTable
ALTER TABLE "ScheduledLesson" ADD COLUMN     "meetingProvider" TEXT;

-- AlterTable
ALTER TABLE "ZoomCleanup" ADD COLUMN     "lessonId" TEXT;

-- AlterTable
ALTER TABLE "MeetingAccount" ADD COLUMN     "lastSyncAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "LessonMeeting" ADD COLUMN     "calendarId" TEXT,
ADD COLUMN     "eventId" TEXT,
ADD COLUMN     "lastEventAt" TIMESTAMP(3),
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "uuid" TEXT;

-- CreateTable
CREATE TABLE "MeetingSync" (
    "lessonId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "operation" TEXT NOT NULL DEFAULT 'CREATE',
    "accountId" TEXT,
    "idempotencyKey" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "permanent" BOOLEAN NOT NULL DEFAULT false,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "alertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingSync_pkey" PRIMARY KEY ("lessonId")
);

-- CreateTable
CREATE TABLE "MeetingSyncLog" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT,
    "accountId" TEXT,
    "provider" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "ok" BOOLEAN NOT NULL,
    "message" TEXT,
    "attempt" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingSyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingCleanup" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "lessonId" TEXT,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "eventId" TEXT,
    "calendarId" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MeetingCleanup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "zoomEnabled" BOOLEAN NOT NULL DEFAULT true,
    "googleEnabled" BOOLEAN NOT NULL DEFAULT true,
    "defaultProvider" TEXT NOT NULL DEFAULT 'ZOOM',
    "autoCreate" BOOLEAN NOT NULL DEFAULT true,
    "autoReschedule" BOOLEAN NOT NULL DEFAULT true,
    "autoCancel" BOOLEAN NOT NULL DEFAULT true,
    "autoNotify" BOOLEAN NOT NULL DEFAULT true,
    "waitingRoom" BOOLEAN NOT NULL DEFAULT true,
    "passcode" BOOLEAN NOT NULL DEFAULT true,
    "muteOnEntry" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MeetingSync_idempotencyKey_key" ON "MeetingSync"("idempotencyKey");

-- CreateIndex
CREATE INDEX "MeetingSync_state_nextAttemptAt_idx" ON "MeetingSync"("state", "nextAttemptAt");

-- CreateIndex
CREATE INDEX "MeetingSyncLog_createdAt_idx" ON "MeetingSyncLog"("createdAt");

-- CreateIndex
CREATE INDEX "MeetingSyncLog_lessonId_createdAt_idx" ON "MeetingSyncLog"("lessonId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MeetingCleanup_accountId_externalId_key" ON "MeetingCleanup"("accountId", "externalId");

-- AddForeignKey
ALTER TABLE "MeetingSync" ADD CONSTRAINT "MeetingSync_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MeetingCleanup" ADD CONSTRAINT "MeetingCleanup_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MeetingAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

