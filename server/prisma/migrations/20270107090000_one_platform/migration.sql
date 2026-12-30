-- AlterTable
ALTER TABLE "SchoolSettings" ADD COLUMN     "slogan" TEXT,
ADD COLUMN     "tiktokUrl" TEXT,
ADD COLUMN     "youtubeUrl" TEXT;

-- AlterTable
ALTER TABLE "GradeSubject" ADD COLUMN     "minutes" INTEGER;

-- AlterTable
ALTER TABLE "Section" ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "shift" TEXT,
ADD COLUMN     "startTime" TEXT,
ADD COLUMN     "weekdays" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "meetingAccountId" TEXT,
ADD COLUMN     "meetingLink" TEXT,
ADD COLUMN     "meetingProvider" TEXT;

-- AlterTable
ALTER TABLE "ScheduledLesson" ADD COLUMN     "isTrial" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "makeupForId" TEXT;

-- AlterTable
ALTER TABLE "Homework" ADD COLUMN     "allowLate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "allowResubmit" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "maxScore" DOUBLE PRECISION,
ADD COLUMN     "remindedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "endsAt" TIMESTAMP(3),
ADD COLUMN     "isActive" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "notifiedAt" TIMESTAMP(3),
ADD COLUMN     "notify" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "priority" TEXT NOT NULL DEFAULT 'NORMAL',
ADD COLUMN     "startsAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Inquiry" ADD COLUMN     "childAge" INTEGER,
ADD COLUMN     "shift" TEXT,
ADD COLUMN     "studentId" TEXT,
ADD COLUMN     "subjectIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "wantsTrial" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "announcementId" TEXT,
ADD COLUMN     "submissionId" TEXT;

-- AlterTable
ALTER TABLE "LearningLevel" ADD COLUMN     "isOpen" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "FinanceSettings" ADD COLUMN     "maxDiscountPercent" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN     "trialEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "gradeLevelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'GENERAL',
ADD COLUMN     "showOnSite" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subjectIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "weeks" INTEGER;

-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "subjectIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "weeklyMinor" INTEGER,
ADD COLUMN     "weeks" INTEGER;

-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "discounts" JSONB,
ADD COLUMN     "dueRemindedAt" TIMESTAMP(3),
ADD COLUMN     "overdueNotifiedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "accountId" TEXT;

-- AlterTable
ALTER TABLE "DiscountCode" ADD COLUMN     "stackable" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "CompensationAgreement" ADD COLUMN     "contractId" TEXT,
ADD COLUMN     "monthlyMinor" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DiscountRule" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameEn" TEXT,
    "description" TEXT,
    "descriptionEn" TEXT,
    "percent" INTEGER,
    "amountMinor" INTEGER,
    "maxMinor" INTEGER,
    "siblingNo" INTEGER,
    "guardianId" TEXT,
    "planIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "gradeLevelIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "startsOn" DATE,
    "endsOn" DATE,
    "firstInvoiceOnly" BOOLEAN NOT NULL DEFAULT false,
    "stackable" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "showOnSite" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DiscountRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAccount" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "holder" TEXT,
    "number" TEXT,
    "bankName" TEXT,
    "iban" TEXT,
    "swift" TEXT,
    "currency" TEXT,
    "instructions" TEXT,
    "qrId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProof" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "guardianId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "attachmentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rejectReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "paymentId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "spentOn" DATE NOT NULL,
    "vendor" TEXT,
    "note" TEXT,
    "receiptId" TEXT,
    "recordedById" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherContract" (
    "id" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "payModel" TEXT NOT NULL,
    "monthlyMinor" INTEGER NOT NULL DEFAULT 0,
    "rateMinor" INTEGER NOT NULL DEFAULT 0,
    "rateUnit" TEXT,
    "weeklyHours" DOUBLE PRECISION,
    "weeklyLessons" INTEGER,
    "subjectIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sectionIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "terms" TEXT,
    "fileId" TEXT,
    "endReason" TEXT,
    "activatedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "expiryNotifiedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TeacherContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitPartner" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teacherId" TEXT,
    "shareBp" INTEGER NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE,
    "cadence" TEXT NOT NULL DEFAULT 'MONTHLY',
    "conditions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfitPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitPeriod" (
    "id" TEXT NOT NULL,
    "cadence" TEXT NOT NULL,
    "from" DATE NOT NULL,
    "to" DATE NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "netMinor" INTEGER NOT NULL,
    "details" JSONB NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfitPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitShare" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "partnerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shareBp" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "totalDays" INTEGER NOT NULL,
    "amountMinor" INTEGER NOT NULL,

    CONSTRAINT "ProfitShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProfitPayment" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "reference" TEXT,
    "recordedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProfitPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MeetingAccount" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "expiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "status" TEXT NOT NULL DEFAULT 'CONNECTED',
    "lastError" TEXT,
    "planType" TEXT,
    "maxMinutes" INTEGER,
    "breakMinutes" INTEGER NOT NULL DEFAULT 5,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "connectedBy" TEXT,
    "checkedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonMeeting" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "joinUrl" TEXT NOT NULL,
    "password" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'CREATED',
    "attendance" JSONB,
    "syncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonMeeting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HomeworkTarget" (
    "homeworkId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,

    CONSTRAINT "HomeworkTarget_pkey" PRIMARY KEY ("homeworkId","studentId")
);

-- CreateTable
CREATE TABLE "HomeworkSubmission" (
    "id" TEXT NOT NULL,
    "homeworkId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "text" TEXT,
    "late" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "score" DOUBLE PRECISION,
    "stars" INTEGER,
    "feedback" TEXT,
    "submittedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "gradedById" TEXT,
    "gradedAt" TIMESTAMP(3),

    CONSTRAINT "HomeworkSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryItem" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT,
    "externalId" TEXT,
    "thumbnailUrl" TEXT,
    "fileId" TEXT,
    "subjectId" TEXT,
    "stageId" TEXT,
    "levelId" TEXT,
    "unitId" TEXT,
    "lessonId" TEXT,
    "minAge" INTEGER,
    "maxAge" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "publishedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LibraryItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryChannel" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "externalId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "syncedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "autoPublish" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "LibraryChannel_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscountRule_isActive_kind_idx" ON "DiscountRule"("isActive", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAccount_qrId_key" ON "PaymentAccount"("qrId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProof_attachmentId_key" ON "PaymentProof"("attachmentId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProof_paymentId_key" ON "PaymentProof"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentProof_status_createdAt_idx" ON "PaymentProof"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentProof_invoiceId_idx" ON "PaymentProof"("invoiceId");

-- CreateIndex
CREATE INDEX "PaymentProof_guardianId_idx" ON "PaymentProof"("guardianId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_requestId_key" ON "Expense"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "Expense_receiptId_key" ON "Expense"("receiptId");

-- CreateIndex
CREATE INDEX "Expense_spentOn_idx" ON "Expense"("spentOn");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherContract_number_key" ON "TeacherContract"("number");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherContract_fileId_key" ON "TeacherContract"("fileId");

-- CreateIndex
CREATE INDEX "TeacherContract_teacherId_idx" ON "TeacherContract"("teacherId");

-- CreateIndex
CREATE INDEX "TeacherContract_status_endsOn_idx" ON "TeacherContract"("status", "endsOn");

-- CreateIndex
CREATE UNIQUE INDEX "ProfitPeriod_cadence_from_key" ON "ProfitPeriod"("cadence", "from");

-- CreateIndex
CREATE UNIQUE INDEX "ProfitShare_periodId_partnerId_key" ON "ProfitShare"("periodId", "partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "ProfitPayment_requestId_key" ON "ProfitPayment"("requestId");

-- CreateIndex
CREATE UNIQUE INDEX "MeetingAccount_provider_externalId_key" ON "MeetingAccount"("provider", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "LessonMeeting_lessonId_key" ON "LessonMeeting"("lessonId");

-- CreateIndex
CREATE INDEX "LessonMeeting_accountId_startsAt_idx" ON "LessonMeeting"("accountId", "startsAt");

-- CreateIndex
CREATE INDEX "HomeworkTarget_studentId_idx" ON "HomeworkTarget"("studentId");

-- CreateIndex
CREATE INDEX "HomeworkSubmission_studentId_idx" ON "HomeworkSubmission"("studentId");

-- CreateIndex
CREATE INDEX "HomeworkSubmission_status_idx" ON "HomeworkSubmission"("status");

-- CreateIndex
CREATE UNIQUE INDEX "HomeworkSubmission_homeworkId_studentId_number_key" ON "HomeworkSubmission"("homeworkId", "studentId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryItem_fileId_key" ON "LibraryItem"("fileId");

-- CreateIndex
CREATE INDEX "LibraryItem_isPublished_sortOrder_idx" ON "LibraryItem"("isPublished", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryItem_source_externalId_key" ON "LibraryItem"("source", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "LibraryChannel_source_key" ON "LibraryChannel"("source");

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledLesson_makeupForId_key" ON "ScheduledLesson"("makeupForId");

-- CreateIndex
CREATE INDEX "Attachment_submissionId_idx" ON "Attachment"("submissionId");

-- CreateIndex
CREATE INDEX "Attachment_announcementId_idx" ON "Attachment"("announcementId");

-- AddForeignKey
ALTER TABLE "Teacher" ADD CONSTRAINT "Teacher_meetingAccountId_fkey" FOREIGN KEY ("meetingAccountId") REFERENCES "MeetingAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledLesson" ADD CONSTRAINT "ScheduledLesson_makeupForId_fkey" FOREIGN KEY ("makeupForId") REFERENCES "ScheduledLesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inquiry" ADD CONSTRAINT "Inquiry_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "HomeworkSubmission"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "Announcement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "PaymentAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompensationAgreement" ADD CONSTRAINT "CompensationAgreement_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "TeacherContract"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAccount" ADD CONSTRAINT "PaymentAccount_qrId_fkey" FOREIGN KEY ("qrId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_guardianId_fkey" FOREIGN KEY ("guardianId") REFERENCES "Guardian"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "PaymentAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherContract" ADD CONSTRAINT "TeacherContract_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherContract" ADD CONSTRAINT "TeacherContract_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "Attachment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitPartner" ADD CONSTRAINT "ProfitPartner_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitShare" ADD CONSTRAINT "ProfitShare_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "ProfitPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitShare" ADD CONSTRAINT "ProfitShare_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "ProfitPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProfitPayment" ADD CONSTRAINT "ProfitPayment_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "ProfitShare"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonMeeting" ADD CONSTRAINT "LessonMeeting_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "ScheduledLesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonMeeting" ADD CONSTRAINT "LessonMeeting_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "MeetingAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeworkTarget" ADD CONSTRAINT "HomeworkTarget_homeworkId_fkey" FOREIGN KEY ("homeworkId") REFERENCES "Homework"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeworkTarget" ADD CONSTRAINT "HomeworkTarget_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeworkSubmission" ADD CONSTRAINT "HomeworkSubmission_homeworkId_fkey" FOREIGN KEY ("homeworkId") REFERENCES "Homework"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HomeworkSubmission" ADD CONSTRAINT "HomeworkSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryItem" ADD CONSTRAINT "LibraryItem_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "Attachment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- الإعلانات القائمة أُرسلت إشعاراتها وقت كتابتها
UPDATE "Announcement" SET "notifiedAt" = "createdAt";

-- قيود تمنع القيم الخاطئة ولو تجاوزت طلبٌ فحص الخادم
ALTER TABLE "PaymentProof" ADD CONSTRAINT "PaymentProof_amount_check" CHECK ("amountMinor" > 0);
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_amount_check" CHECK ("amountMinor" > 0);
ALTER TABLE "ProfitPartner" ADD CONSTRAINT "ProfitPartner_share_check" CHECK ("shareBp" BETWEEN 1 AND 10000);
ALTER TABLE "ProfitShare" ADD CONSTRAINT "ProfitShare_amount_check" CHECK ("amountMinor" >= 0);
ALTER TABLE "ProfitPayment" ADD CONSTRAINT "ProfitPayment_amount_check" CHECK ("amountMinor" > 0);
ALTER TABLE "DiscountRule" ADD CONSTRAINT "DiscountRule_value_check" CHECK (("percent" IS NULL) <> ("amountMinor" IS NULL) AND COALESCE("percent", 1) BETWEEN 1 AND 100 AND COALESCE("amountMinor", 1) > 0);
-- إثبات واحد بانتظار المراجعة لكل فاتورة: ضغطتان لا ترفعان إثباتين
CREATE UNIQUE INDEX "PaymentProof_one_pending" ON "PaymentProof"("invoiceId") WHERE "status" = 'PENDING';

-- الصلاحيات الجديدة لمن يملك ما يقابلها. حصص الأرباح للمدير الأعلى وحده حتى يمنحها
INSERT INTO "RolePermission" ("role", "permission")
SELECT 'ADMIN', p FROM (VALUES ('payments.approve'), ('expenses.manage'), ('contracts.manage'), ('library.manage')) AS v(p)
WHERE EXISTS (SELECT 1 FROM "RolePermission" WHERE "role" = 'ADMIN') ON CONFLICT DO NOTHING;
INSERT INTO "AdminRolePermission" ("adminRole", "permission")
SELECT v.r::"AdminRole", v.p FROM (VALUES ('FINANCIAL', 'payments.approve'), ('FINANCIAL', 'expenses.manage'), ('FINANCIAL', 'contracts.manage'), ('HR', 'contracts.manage'), ('ACADEMIC', 'library.manage')) AS v(r, p)
WHERE EXISTS (SELECT 1 FROM "AdminRolePermission" a WHERE a."adminRole" = v.r::"AdminRole") ON CONFLICT DO NOTHING;
