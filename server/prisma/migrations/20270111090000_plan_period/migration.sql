-- مدة سعر الباقة: أسبوع أو شهر (أربعة أسابيع) أو سنة، وملاحظة تكتبها الإدارة وتظهر في إعلان الباقة
ALTER TABLE "Plan" ADD COLUMN "period" TEXT NOT NULL DEFAULT 'WEEK';
ALTER TABLE "Plan" ADD COLUMN "note" TEXT;
ALTER TABLE "Plan" ADD COLUMN "noteEn" TEXT;
-- باقة الأسابيع الأربعة هي الباقة الشهرية. السعر والاشتراكات القائمة لا تتغير
UPDATE "Plan" SET "period" = 'MONTH', "months" = 1 WHERE "weeks" = 4 AND "kind" <> 'CUSTOM';
UPDATE "Plan" SET "period" = 'YEAR', "months" = 12 WHERE "weeks" = 52 AND "kind" <> 'CUSTOM';
