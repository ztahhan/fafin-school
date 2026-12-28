-- بريد ولي الأمر ولغة الطلب، وسجل الإيميلات. للتراجع: DROP TABLE "RequestEmail"; ALTER TABLE "Inquiry" DROP COLUMN "email", DROP COLUMN "lang"; ALTER TABLE "TeacherApplication" DROP COLUMN "lang";
-- AlterTable
ALTER TABLE "Inquiry" ADD COLUMN     "email" TEXT,
ADD COLUMN     "lang" TEXT NOT NULL DEFAULT 'ar';

-- AlterTable
ALTER TABLE "TeacherApplication" ADD COLUMN     "lang" TEXT NOT NULL DEFAULT 'ar';

-- CreateTable
CREATE TABLE "RequestEmail" (
    "id" TEXT NOT NULL,
    "inquiryId" TEXT,
    "applicationId" TEXT,
    "stage" "InquiryStatus",
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RequestEmail_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RequestEmail_inquiryId_idx" ON "RequestEmail"("inquiryId");

-- CreateIndex
CREATE INDEX "RequestEmail_applicationId_idx" ON "RequestEmail"("applicationId");

-- CreateIndex
CREATE INDEX "RequestEmail_stage_createdAt_idx" ON "RequestEmail"("stage", "createdAt");

-- AddForeignKey
ALTER TABLE "RequestEmail" ADD CONSTRAINT "RequestEmail_inquiryId_fkey" FOREIGN KEY ("inquiryId") REFERENCES "Inquiry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RequestEmail" ADD CONSTRAINT "RequestEmail_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "TeacherApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;

