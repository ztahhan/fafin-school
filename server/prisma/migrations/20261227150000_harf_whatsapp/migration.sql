-- رقم واتساب المدرسة (لا يمس رقماً أدخلته الإدارة)
UPDATE "SchoolSettings" SET "whatsapp" = '+40 771 050 355' WHERE "whatsapp" IS NULL OR "whatsapp" = '';
