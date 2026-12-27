-- المراحل والمستويات التعليمية تحل محل الحلقات والصفوف والشعب.
-- هنا البنية فقط؛ نقل البيانات في scripts/convert-to-levels.ts بعد إضافة المستويات.
ALTER TABLE "GradeLevel" ALTER COLUMN "stage" TYPE TEXT USING "stage"::text;
DROP TYPE "Stage";
ALTER TABLE "GradeLevel" ADD COLUMN "learningLevelId" TEXT;
ALTER TABLE "GradeLevel" ALTER COLUMN "defaultSections" SET DEFAULT 1;
CREATE UNIQUE INDEX "GradeLevel_learningLevelId_key" ON "GradeLevel"("learningLevelId");
ALTER TABLE "GradeLevel" ADD CONSTRAINT "GradeLevel_learningLevelId_fkey" FOREIGN KEY ("learningLevelId") REFERENCES "LearningLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Section" ALTER COLUMN "name" SET DEFAULT '';
ALTER TABLE "Section" ALTER COLUMN "capacity" SET DEFAULT 200;
