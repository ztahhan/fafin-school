-- الدفع نقداً: إشعار التسليم لا يلزمه صورة. لا يُحذف شيء ولا يتغير صف قائم
ALTER TABLE "PaymentProof" ALTER COLUMN "attachmentId" DROP NOT NULL;

-- خيار النقد يظهر لأولياء الأمور مع بقية طرق الدفع، وللإدارة تعديله أو إيقافه
INSERT INTO "PaymentAccount" ("id", "kind", "name", "instructions", "isActive", "sortOrder", "updatedAt")
SELECT gen_random_uuid()::text, 'CASH', 'نقداً', 'اتفق مع الإدارة على مكان التسليم وموعده. بعد تسليم المبلغ أرسل الإشعار من هنا، وتُسجل الدفعة حين تؤكد الإدارة استلامه.', true, 100, CURRENT_TIMESTAMP
WHERE NOT EXISTS (SELECT 1 FROM "PaymentAccount" WHERE "kind" = 'CASH');
