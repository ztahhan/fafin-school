-- التراجع عن ترحيل المناهج والقرآن (يُشغَّل يدوياً بعد أخذ نسخة احتياطية؛ يحذف بيانات التعلم الجديدة فقط)
DELETE FROM "RolePermission" WHERE "permission" IN ('curriculum.manage', 'curriculum.contribute', 'learning.view', 'learning.assess');
DELETE FROM "UserPermission" WHERE "permission" IN ('curriculum.manage', 'curriculum.contribute', 'learning.view', 'learning.assess');
DELETE FROM "Attachment" WHERE "id" IN (SELECT "attachmentId" FROM "AttachmentBlob");

-- DropForeignKey
ALTER TABLE "public"."Attachment" DROP CONSTRAINT "Attachment_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "public"."AttachmentBlob" DROP CONSTRAINT "AttachmentBlob_attachmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningLevel" DROP CONSTRAINT "LearningLevel_stageId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Curriculum" DROP CONSTRAINT "Curriculum_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Curriculum" DROP CONSTRAINT "Curriculum_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."CurriculumUnit" DROP CONSTRAINT "CurriculumUnit_curriculumId_fkey";

-- DropForeignKey
ALTER TABLE "public"."CurriculumUnit" DROP CONSTRAINT "CurriculumUnit_levelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Lesson" DROP CONSTRAINT "Lesson_unitId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Lesson" DROP CONSTRAINT "Lesson_approvedById_fkey";

-- DropForeignKey
ALTER TABLE "public"."LessonActivity" DROP CONSTRAINT "LessonActivity_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Quiz" DROP CONSTRAINT "Quiz_curriculumId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Quiz" DROP CONSTRAINT "Quiz_unitId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Question" DROP CONSTRAINT "Question_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Question" DROP CONSTRAINT "Question_quizId_fkey";

-- DropForeignKey
ALTER TABLE "public"."Question" DROP CONSTRAINT "Question_levelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentSubjectLevel" DROP CONSTRAINT "StudentSubjectLevel_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentSubjectLevel" DROP CONSTRAINT "StudentSubjectLevel_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentSubjectLevel" DROP CONSTRAINT "StudentSubjectLevel_levelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LessonProgress" DROP CONSTRAINT "LessonProgress_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LessonProgress" DROP CONSTRAINT "LessonProgress_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningAttempt" DROP CONSTRAINT "LearningAttempt_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningAttempt" DROP CONSTRAINT "LearningAttempt_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningAttempt" DROP CONSTRAINT "LearningAttempt_lessonId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningAttempt" DROP CONSTRAINT "LearningAttempt_quizId_fkey";

-- DropForeignKey
ALTER TABLE "public"."LearningAttempt" DROP CONSTRAINT "LearningAttempt_suggestedLevelId_fkey";

-- DropForeignKey
ALTER TABLE "public"."SkillAssessment" DROP CONSTRAINT "SkillAssessment_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."SkillAssessment" DROP CONSTRAINT "SkillAssessment_subjectId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentPoint" DROP CONSTRAINT "StudentPoint_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentBadge" DROP CONSTRAINT "StudentBadge_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."WeeklyChallenge" DROP CONSTRAINT "WeeklyChallenge_stageId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentConsent" DROP CONSTRAINT "StudentConsent_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranSurahCount" DROP CONSTRAINT "QuranSurahCount_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranSurahCount" DROP CONSTRAINT "QuranSurahCount_surahNumber_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranVerse" DROP CONSTRAINT "QuranVerse_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranVerse" DROP CONSTRAINT "QuranVerse_surahNumber_fkey";

-- DropForeignKey
ALTER TABLE "public"."TajweedRule" DROP CONSTRAINT "TajweedRule_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranAudio" DROP CONSTRAINT "QuranAudio_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranAudio" DROP CONSTRAINT "QuranAudio_surahNumber_fkey";

-- DropForeignKey
ALTER TABLE "public"."QuranAudio" DROP CONSTRAINT "QuranAudio_attachmentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentQuranTrack" DROP CONSTRAINT "StudentQuranTrack_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."StudentQuranTrack" DROP CONSTRAINT "StudentQuranTrack_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."MemorizationRecord" DROP CONSTRAINT "MemorizationRecord_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."MemorizationRecord" DROP CONSTRAINT "MemorizationRecord_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."MemorizationRecord" DROP CONSTRAINT "MemorizationRecord_surahNumber_fkey";

-- DropForeignKey
ALTER TABLE "public"."MemorizationReview" DROP CONSTRAINT "MemorizationReview_recordId_fkey";

-- DropForeignKey
ALTER TABLE "public"."RecitationSubmission" DROP CONSTRAINT "RecitationSubmission_studentId_fkey";

-- DropForeignKey
ALTER TABLE "public"."RecitationSubmission" DROP CONSTRAINT "RecitationSubmission_narrationId_fkey";

-- DropForeignKey
ALTER TABLE "public"."RecitationSubmission" DROP CONSTRAINT "RecitationSubmission_surahNumber_fkey";

-- DropForeignKey
ALTER TABLE "public"."RecitationSubmission" DROP CONSTRAINT "RecitationSubmission_attachmentId_fkey";

-- AlterTable
ALTER TABLE "public"."Attachment" DROP COLUMN "lessonId";

-- DropTable
DROP TABLE "public"."AttachmentBlob";

-- DropTable
DROP TABLE "public"."AgeStage";

-- DropTable
DROP TABLE "public"."LearningLevel";

-- DropTable
DROP TABLE "public"."Curriculum";

-- DropTable
DROP TABLE "public"."CurriculumUnit";

-- DropTable
DROP TABLE "public"."Lesson";

-- DropTable
DROP TABLE "public"."LessonActivity";

-- DropTable
DROP TABLE "public"."Quiz";

-- DropTable
DROP TABLE "public"."Question";

-- DropTable
DROP TABLE "public"."StudentSubjectLevel";

-- DropTable
DROP TABLE "public"."LessonProgress";

-- DropTable
DROP TABLE "public"."LearningAttempt";

-- DropTable
DROP TABLE "public"."SkillAssessment";

-- DropTable
DROP TABLE "public"."StudentPoint";

-- DropTable
DROP TABLE "public"."StudentBadge";

-- DropTable
DROP TABLE "public"."WeeklyChallenge";

-- DropTable
DROP TABLE "public"."StudentConsent";

-- DropTable
DROP TABLE "public"."QuranNarration";

-- DropTable
DROP TABLE "public"."QuranSurah";

-- DropTable
DROP TABLE "public"."QuranSurahCount";

-- DropTable
DROP TABLE "public"."QuranVerse";

-- DropTable
DROP TABLE "public"."TajweedRule";

-- DropTable
DROP TABLE "public"."QuranAudio";

-- DropTable
DROP TABLE "public"."StudentQuranTrack";

-- DropTable
DROP TABLE "public"."MemorizationRecord";

-- DropTable
DROP TABLE "public"."MemorizationReview";

-- DropTable
DROP TABLE "public"."RecitationSubmission";

-- DropEnum
DROP TYPE "public"."CurriculumStatus";

-- DropEnum
DROP TYPE "public"."QuranTrackType";

-- DropEnum
DROP TYPE "public"."ContentStatus";

-- DropEnum
DROP TYPE "public"."Difficulty";

-- DropEnum
DROP TYPE "public"."ActivityType";

-- DropEnum
DROP TYPE "public"."QuizKind";

-- DropEnum
DROP TYPE "public"."QuestionType";

-- DropEnum
DROP TYPE "public"."QuestionPurpose";

-- DropEnum
DROP TYPE "public"."LevelSource";

-- DropEnum
DROP TYPE "public"."AttemptKind";

-- DropEnum
DROP TYPE "public"."Skill";

-- DropEnum
DROP TYPE "public"."ConsentType";

-- DropEnum
DROP TYPE "public"."TajweedTier";


-- يزيل سجل الترحيل حتى يمكن تطبيقه من جديد
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261228090000_curriculum_and_quran';
