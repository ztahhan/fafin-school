-- بيانات التواصل الحقيقية بدل التجريبية (لا تمس أي قيمة عدّلتها الإدارة بنفسها)
UPDATE "SchoolSettings" SET "address" = E'سوريا، حلب\nرومانيا، تيميشوارا\nالسويد، يوتبوري' WHERE "address" = 'العنوان التجريبي';
UPDATE "SchoolSettings" SET "phone" = '+40 771 050 355' WHERE "phone" = '011-0000000';
