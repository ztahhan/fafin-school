-- الاسم «منصة حرف التعليمية»: لا يمس إلا الأسماء الافتراضية السابقة (الاسم المخصص من الإدارة يبقى كما هو)
ALTER TABLE "SchoolSettings" ALTER COLUMN "schoolName" SET DEFAULT 'منصة حرف التعليمية';
UPDATE "SchoolSettings" SET "schoolName" = 'منصة حرف التعليمية' WHERE "schoolName" IN ('مدرسة حرف', 'معهد حرف', 'مدرسة فافين');
-- نصّا البذرة التجريبية اللذان ما زالا يحملان الاسم القديم
UPDATE "User" SET "fullName" = 'إدارة منصة حرف (تجريبي)' WHERE "fullName" IN ('إدارة مدرسة فافين (تجريبي)', 'إدارة مدرسة حرف (تجريبي)');
UPDATE "Announcement" SET "title" = 'مرحباً بكم في منصة حرف التعليمية' WHERE "title" IN ('مرحباً بكم في منصة مدرسة فافين', 'مرحباً بكم في منصة مدرسة حرف');
