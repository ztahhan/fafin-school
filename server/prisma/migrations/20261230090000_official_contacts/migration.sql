-- بريد الدعم وحسابا التواصل الرسميان للمنصة. للتراجع: ALTER TABLE "SchoolSettings" DROP COLUMN "supportEmail", DROP COLUMN "facebookUrl", DROP COLUMN "instagramUrl";
ALTER TABLE "SchoolSettings" ADD COLUMN "supportEmail" TEXT, ADD COLUMN "facebookUrl" TEXT, ADD COLUMN "instagramUrl" TEXT;

UPDATE "SchoolSettings" SET
  "supportEmail" = 'support@harfp.online',
  "facebookUrl" = 'https://www.facebook.com/profile.php?id=61597869371901',
  "instagramUrl" = 'https://www.instagram.com/harf.platform/';

-- لا يمس بريداً أدخلته الإدارة
UPDATE "SchoolSettings" SET "email" = 'info@harfp.online' WHERE "email" IS NULL OR "email" = '';
