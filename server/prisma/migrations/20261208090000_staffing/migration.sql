-- توزيع الشعب والمواد والمعلمين

-- AlterTable
ALTER TABLE "GradeLevel" ADD COLUMN     "defaultSections" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "Subject" ADD COLUMN     "requiredTeachers" INTEGER;

-- CreateTable
CREATE TABLE "TeacherSubject" (
    "id" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherSubject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherSubject_subjectId_idx" ON "TeacherSubject"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherSubject_teacherId_subjectId_key" ON "TeacherSubject"("teacherId", "subjectId");

-- AddForeignKey
ALTER TABLE "TeacherSubject" ADD CONSTRAINT "TeacherSubject_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeacherSubject" ADD CONSTRAINT "TeacherSubject_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: كل معلم مُسند حالياً لمادة يصبح معتمداً لها، حتى لا يتعطل أي توزيع قائم
INSERT INTO "TeacherSubject" ("id", "teacherId", "subjectId")
SELECT gen_random_uuid()::text, x."teacherId", x."subjectId"
FROM (
    SELECT DISTINCT ta."teacherId", ss."subjectId"
    FROM "TeachingAssignment" ta
    JOIN "SectionSubject" ss ON ss."id" = ta."sectionSubjectId"
) x;

-- توزيع الشعب المعتمد للمدرسة: الصفان الأول والثاني 4 شعب، الثالث حتى السادس شعبتان
UPDATE "GradeLevel" SET "defaultSections" = 4 WHERE "number" IN (1, 2);
