-- CreateEnum
CREATE TYPE "CurriculumStatus" AS ENUM ('DRAFT', 'ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "QuranTrackType" AS ENUM ('READING', 'MEMORIZATION', 'TAJWEED', 'RECITATION');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'REVIEW', 'APPROVED');

-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "ActivityType" AS ENUM ('HANDS_ON', 'MATCH', 'ORDER');

-- CreateEnum
CREATE TYPE "QuizKind" AS ENUM ('UNIT', 'PLACEMENT');

-- CreateEnum
CREATE TYPE "QuestionType" AS ENUM ('CHOICE', 'TRUE_FALSE', 'INPUT');

-- CreateEnum
CREATE TYPE "QuestionPurpose" AS ENUM ('EXERCISE', 'ASSESSMENT');

-- CreateEnum
CREATE TYPE "LevelSource" AS ENUM ('PLACEMENT', 'TEACHER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AttemptKind" AS ENUM ('LESSON', 'UNIT', 'PLACEMENT');

-- CreateEnum
CREATE TYPE "Skill" AS ENUM ('READING', 'MATH', 'ENGLISH', 'SCIENCE', 'GENERAL', 'QURAN_READING', 'QURAN_MEMORIZATION', 'QURAN_TAJWEED');

-- CreateEnum
CREATE TYPE "ConsentType" AS ENUM ('VOICE_RECORDING');

-- CreateEnum
CREATE TYPE "TajweedTier" AS ENUM ('FOUNDATION', 'INTERMEDIATE', 'ADVANCED');

-- AlterTable
ALTER TABLE "Attachment" ADD COLUMN     "lessonId" TEXT;

-- CreateTable
CREATE TABLE "AttachmentBlob" (
    "attachmentId" TEXT NOT NULL,
    "data" BYTEA NOT NULL,

    CONSTRAINT "AttachmentBlob_pkey" PRIMARY KEY ("attachmentId")
);

-- CreateTable
CREATE TABLE "AgeStage" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "minAge" INTEGER NOT NULL,
    "maxAge" INTEGER NOT NULL,
    "description" TEXT,
    "goals" TEXT[],
    "order" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "AgeStage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LearningLevel" (
    "id" TEXT NOT NULL,
    "stageId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "order" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "LearningLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Curriculum" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "narrationId" TEXT,
    "title" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "CurriculumStatus" NOT NULL DEFAULT 'DRAFT',
    "source" TEXT,
    "notes" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Curriculum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CurriculumUnit" (
    "id" TEXT NOT NULL,
    "curriculumId" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "termNo" INTEGER NOT NULL DEFAULT 1,
    "track" "QuranTrackType",
    "title" TEXT NOT NULL,
    "description" TEXT,
    "objectives" TEXT[],
    "order" INTEGER NOT NULL DEFAULT 0,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CurriculumUnit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Lesson" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT,
    "objectives" TEXT[],
    "skills" TEXT[],
    "prerequisites" TEXT[],
    "content" TEXT,
    "videoUrl" TEXT,
    "difficulty" "Difficulty" NOT NULL DEFAULT 'EASY',
    "durationMinutes" INTEGER NOT NULL DEFAULT 20,
    "masteryCriteria" TEXT,
    "masteryPercent" INTEGER NOT NULL DEFAULT 80,
    "source" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "reviewerName" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lesson_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonActivity" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "type" "ActivityType" NOT NULL,
    "title" TEXT NOT NULL,
    "instructions" TEXT,
    "items" TEXT[],
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LessonActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quiz" (
    "id" TEXT NOT NULL,
    "curriculumId" TEXT NOT NULL,
    "unitId" TEXT,
    "kind" "QuizKind" NOT NULL,
    "title" TEXT NOT NULL,
    "passPercent" INTEGER NOT NULL DEFAULT 60,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Quiz_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "lessonId" TEXT,
    "quizId" TEXT,
    "levelId" TEXT,
    "purpose" "QuestionPurpose" NOT NULL DEFAULT 'ASSESSMENT',
    "type" "QuestionType" NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" TEXT[],
    "answer" TEXT NOT NULL,
    "explanation" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentSubjectLevel" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "levelId" TEXT NOT NULL,
    "source" "LevelSource" NOT NULL,
    "note" TEXT,
    "setById" TEXT,
    "isCurrent" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentSubjectLevel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LessonProgress" (
    "studentId" TEXT NOT NULL,
    "lessonId" TEXT NOT NULL,
    "bestPercent" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "masteredAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LessonProgress_pkey" PRIMARY KEY ("studentId","lessonId")
);

-- CreateTable
CREATE TABLE "LearningAttempt" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "kind" "AttemptKind" NOT NULL,
    "lessonId" TEXT,
    "quizId" TEXT,
    "title" TEXT NOT NULL,
    "correct" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "percent" INTEGER NOT NULL,
    "suggestedLevelId" TEXT,
    "answers" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LearningAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SkillAssessment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "skill" "Skill" NOT NULL,
    "percent" INTEGER NOT NULL,
    "strengths" TEXT,
    "weaknesses" TEXT,
    "reviewPlan" TEXT,
    "assessedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SkillAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentPoint" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "ref" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentPoint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentBadge" (
    "studentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "awardedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentBadge_pkey" PRIMARY KEY ("studentId","code")
);

-- CreateTable
CREATE TABLE "WeeklyChallenge" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "stageId" TEXT,
    "targetLessons" INTEGER NOT NULL DEFAULT 3,
    "points" INTEGER NOT NULL DEFAULT 20,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeeklyChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentConsent" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "ConsentType" NOT NULL,
    "grantedById" TEXT,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),

    CONSTRAINT "StudentConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuranNarration" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "imam" TEXT NOT NULL,
    "narrator" TEXT NOT NULL,
    "path" TEXT,
    "mushafSource" TEXT,
    "scriptType" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "reviewerName" TEXT,

    CONSTRAINT "QuranNarration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuranSurah" (
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "QuranSurah_pkey" PRIMARY KEY ("number")
);

-- CreateTable
CREATE TABLE "QuranSurahCount" (
    "narrationId" TEXT NOT NULL,
    "surahNumber" INTEGER NOT NULL,
    "ayahCount" INTEGER NOT NULL,

    CONSTRAINT "QuranSurahCount_pkey" PRIMARY KEY ("narrationId","surahNumber")
);

-- CreateTable
CREATE TABLE "QuranVerse" (
    "narrationId" TEXT NOT NULL,
    "surahNumber" INTEGER NOT NULL,
    "ayah" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "QuranVerse_pkey" PRIMARY KEY ("narrationId","surahNumber","ayah")
);

-- CreateTable
CREATE TABLE "TajweedRule" (
    "id" TEXT NOT NULL,
    "narrationId" TEXT NOT NULL,
    "tier" "TajweedTier" NOT NULL,
    "title" TEXT NOT NULL,
    "explanation" TEXT,
    "examples" TEXT,
    "source" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "reviewerName" TEXT,

    CONSTRAINT "TajweedRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuranAudio" (
    "id" TEXT NOT NULL,
    "narrationId" TEXT NOT NULL,
    "surahNumber" INTEGER NOT NULL,
    "ayah" INTEGER,
    "reciter" TEXT NOT NULL,
    "license" TEXT NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'REVIEW',
    "reviewerName" TEXT,

    CONSTRAINT "QuranAudio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentQuranTrack" (
    "studentId" TEXT NOT NULL,
    "narrationId" TEXT NOT NULL,
    "tajweedTier" "TajweedTier" NOT NULL DEFAULT 'FOUNDATION',
    "plan" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentQuranTrack_pkey" PRIMARY KEY ("studentId")
);

-- CreateTable
CREATE TABLE "MemorizationRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "narrationId" TEXT NOT NULL,
    "surahNumber" INTEGER NOT NULL,
    "fromAyah" INTEGER NOT NULL,
    "toAyah" INTEGER NOT NULL,
    "startedOn" DATE NOT NULL,
    "completedOn" DATE,
    "mastery" INTEGER,
    "teacherNote" TEXT,
    "nextReviewOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemorizationRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MemorizationReview" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "reviewedOn" DATE NOT NULL,
    "mastery" INTEGER NOT NULL,
    "note" TEXT,
    "nextReviewOn" DATE,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MemorizationReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecitationSubmission" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "narrationId" TEXT NOT NULL,
    "surahNumber" INTEGER NOT NULL,
    "fromAyah" INTEGER NOT NULL,
    "toAyah" INTEGER NOT NULL,
    "attachmentId" TEXT NOT NULL,
    "pronunciation" INTEGER,
    "makharij" INTEGER,
    "tajweed" INTEGER,
    "feedback" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecitationSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AgeStage_code_key" ON "AgeStage"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LearningLevel_order_key" ON "LearningLevel"("order");

-- CreateIndex
CREATE INDEX "LearningLevel_stageId_idx" ON "LearningLevel"("stageId");

-- CreateIndex
CREATE INDEX "Curriculum_subjectId_status_idx" ON "Curriculum"("subjectId", "status");

-- CreateIndex
CREATE INDEX "CurriculumUnit_curriculumId_levelId_order_idx" ON "CurriculumUnit"("curriculumId", "levelId", "order");

-- CreateIndex
CREATE INDEX "Lesson_unitId_order_idx" ON "Lesson"("unitId", "order");

-- CreateIndex
CREATE INDEX "Lesson_status_idx" ON "Lesson"("status");

-- CreateIndex
CREATE INDEX "LessonActivity_lessonId_idx" ON "LessonActivity"("lessonId");

-- CreateIndex
CREATE INDEX "Quiz_curriculumId_kind_idx" ON "Quiz"("curriculumId", "kind");

-- CreateIndex
CREATE INDEX "Question_lessonId_idx" ON "Question"("lessonId");

-- CreateIndex
CREATE INDEX "Question_quizId_idx" ON "Question"("quizId");

-- CreateIndex
CREATE INDEX "StudentSubjectLevel_studentId_subjectId_isCurrent_idx" ON "StudentSubjectLevel"("studentId", "subjectId", "isCurrent");

-- CreateIndex
CREATE INDEX "LearningAttempt_studentId_createdAt_idx" ON "LearningAttempt"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "SkillAssessment_studentId_createdAt_idx" ON "SkillAssessment"("studentId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StudentPoint_studentId_reason_ref_key" ON "StudentPoint"("studentId", "reason", "ref");

-- CreateIndex
CREATE INDEX "StudentConsent_studentId_type_idx" ON "StudentConsent"("studentId", "type");

-- CreateIndex
CREATE UNIQUE INDEX "QuranNarration_code_key" ON "QuranNarration"("code");

-- CreateIndex
CREATE INDEX "TajweedRule_narrationId_tier_order_idx" ON "TajweedRule"("narrationId", "tier", "order");

-- CreateIndex
CREATE UNIQUE INDEX "QuranAudio_attachmentId_key" ON "QuranAudio"("attachmentId");

-- CreateIndex
CREATE INDEX "QuranAudio_narrationId_surahNumber_ayah_idx" ON "QuranAudio"("narrationId", "surahNumber", "ayah");

-- CreateIndex
CREATE INDEX "MemorizationRecord_studentId_narrationId_idx" ON "MemorizationRecord"("studentId", "narrationId");

-- CreateIndex
CREATE INDEX "MemorizationRecord_nextReviewOn_idx" ON "MemorizationRecord"("nextReviewOn");

-- CreateIndex
CREATE INDEX "MemorizationReview_recordId_idx" ON "MemorizationReview"("recordId");

-- CreateIndex
CREATE UNIQUE INDEX "RecitationSubmission_attachmentId_key" ON "RecitationSubmission"("attachmentId");

-- CreateIndex
CREATE INDEX "RecitationSubmission_studentId_createdAt_idx" ON "RecitationSubmission"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "RecitationSubmission_reviewedAt_idx" ON "RecitationSubmission"("reviewedAt");

-- AddForeignKey
ALTER TABLE "Attachment" ADD CONSTRAINT "Attachment_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttachmentBlob" ADD CONSTRAINT "AttachmentBlob_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningLevel" ADD CONSTRAINT "LearningLevel_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "AgeStage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curriculum" ADD CONSTRAINT "Curriculum_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Curriculum" ADD CONSTRAINT "Curriculum_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumUnit" ADD CONSTRAINT "CurriculumUnit_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CurriculumUnit" ADD CONSTRAINT "CurriculumUnit_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "LearningLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "CurriculumUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonActivity" ADD CONSTRAINT "LessonActivity_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_curriculumId_fkey" FOREIGN KEY ("curriculumId") REFERENCES "Curriculum"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "CurriculumUnit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "LearningLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectLevel" ADD CONSTRAINT "StudentSubjectLevel_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectLevel" ADD CONSTRAINT "StudentSubjectLevel_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectLevel" ADD CONSTRAINT "StudentSubjectLevel_levelId_fkey" FOREIGN KEY ("levelId") REFERENCES "LearningLevel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonProgress" ADD CONSTRAINT "LessonProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LessonProgress" ADD CONSTRAINT "LessonProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_quizId_fkey" FOREIGN KEY ("quizId") REFERENCES "Quiz"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LearningAttempt" ADD CONSTRAINT "LearningAttempt_suggestedLevelId_fkey" FOREIGN KEY ("suggestedLevelId") REFERENCES "LearningLevel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillAssessment" ADD CONSTRAINT "SkillAssessment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SkillAssessment" ADD CONSTRAINT "SkillAssessment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentPoint" ADD CONSTRAINT "StudentPoint_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentBadge" ADD CONSTRAINT "StudentBadge_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WeeklyChallenge" ADD CONSTRAINT "WeeklyChallenge_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "AgeStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentConsent" ADD CONSTRAINT "StudentConsent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranSurahCount" ADD CONSTRAINT "QuranSurahCount_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranSurahCount" ADD CONSTRAINT "QuranSurahCount_surahNumber_fkey" FOREIGN KEY ("surahNumber") REFERENCES "QuranSurah"("number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranVerse" ADD CONSTRAINT "QuranVerse_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranVerse" ADD CONSTRAINT "QuranVerse_surahNumber_fkey" FOREIGN KEY ("surahNumber") REFERENCES "QuranSurah"("number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TajweedRule" ADD CONSTRAINT "TajweedRule_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranAudio" ADD CONSTRAINT "QuranAudio_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranAudio" ADD CONSTRAINT "QuranAudio_surahNumber_fkey" FOREIGN KEY ("surahNumber") REFERENCES "QuranSurah"("number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuranAudio" ADD CONSTRAINT "QuranAudio_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentQuranTrack" ADD CONSTRAINT "StudentQuranTrack_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentQuranTrack" ADD CONSTRAINT "StudentQuranTrack_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorizationRecord" ADD CONSTRAINT "MemorizationRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorizationRecord" ADD CONSTRAINT "MemorizationRecord_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorizationRecord" ADD CONSTRAINT "MemorizationRecord_surahNumber_fkey" FOREIGN KEY ("surahNumber") REFERENCES "QuranSurah"("number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MemorizationReview" ADD CONSTRAINT "MemorizationReview_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "MemorizationRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecitationSubmission" ADD CONSTRAINT "RecitationSubmission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecitationSubmission" ADD CONSTRAINT "RecitationSubmission_narrationId_fkey" FOREIGN KEY ("narrationId") REFERENCES "QuranNarration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecitationSubmission" ADD CONSTRAINT "RecitationSubmission_surahNumber_fkey" FOREIGN KEY ("surahNumber") REFERENCES "QuranSurah"("number") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecitationSubmission" ADD CONSTRAINT "RecitationSubmission_attachmentId_fkey" FOREIGN KEY ("attachmentId") REFERENCES "Attachment"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- الصلاحيات الجديدة لقواعد البيانات القائمة فقط (القاعدة الفارغة تأخذها من seed-base)
INSERT INTO "RolePermission" ("role", "permission")
SELECT v.role::"Role", v.permission
FROM (VALUES
  ('ADMIN', 'curriculum.manage'), ('ADMIN', 'curriculum.contribute'), ('ADMIN', 'learning.view'), ('ADMIN', 'learning.assess'),
  ('TEACHER', 'curriculum.contribute'), ('TEACHER', 'learning.view'), ('TEACHER', 'learning.assess'),
  ('PARENT', 'learning.view')
) AS v(role, permission)
WHERE EXISTS (SELECT 1 FROM "RolePermission" r WHERE r."role" = v.role::"Role")
ON CONFLICT DO NOTHING;
