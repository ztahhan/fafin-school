-- التوزيع الابتدائي الرسمي لشعب مدرسة فافين (26 شعبة):
-- الحلقة الأولى: الأول 4، الثاني 4، الثالث حتى السادس 2 (16 شعبة)
-- الحلقة الثانية: السابع حتى العاشر 2، الحادي عشر 1، الثاني عشر 1 (10 شعب)
-- يُعدَّل لاحقاً من لوحة الإدارة (الصفوف والشعب ← تعديل الصف). لا يُنشئ أو يحذف أي شعبة.
UPDATE "GradeLevel" SET "defaultSections" = 4 WHERE "number" IN (1, 2);
UPDATE "GradeLevel" SET "defaultSections" = 2 WHERE "number" BETWEEN 3 AND 10;
UPDATE "GradeLevel" SET "defaultSections" = 1 WHERE "number" IN (11, 12);
