-- يعيد البنية السابقة. الصفوف والشعب القديمة لا تعود إلا من النسخة الاحتياطية.
ALTER TABLE "Section" ALTER COLUMN "capacity" SET DEFAULT 35;
ALTER TABLE "Section" ALTER COLUMN "name" DROP DEFAULT;
ALTER TABLE "GradeLevel" DROP CONSTRAINT "GradeLevel_learningLevelId_fkey";
DROP INDEX "GradeLevel_learningLevelId_key";
ALTER TABLE "GradeLevel" DROP COLUMN "learningLevelId";
ALTER TABLE "GradeLevel" ALTER COLUMN "defaultSections" SET DEFAULT 2;
CREATE TYPE "Stage" AS ENUM ('CYCLE1', 'CYCLE2');
ALTER TABLE "GradeLevel" ALTER COLUMN "stage" TYPE "Stage" USING (CASE WHEN "stage" IN ('CYCLE2', 'MASTERY') THEN 'CYCLE2' ELSE 'CYCLE1' END)::"Stage";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261229090000_levels_replace_grades';
