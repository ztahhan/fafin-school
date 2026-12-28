-- إعلان يظهر على الموقع بجانب الدورات. للتراجع: ALTER TABLE "Program" DROP COLUMN "isNews";
ALTER TABLE "Program" ADD COLUMN "isNews" BOOLEAN NOT NULL DEFAULT false;
