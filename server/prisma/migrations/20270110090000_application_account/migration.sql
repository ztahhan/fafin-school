-- يربط طلب انضمام المعلم بالحساب الذي أُنشئ منه. عمود فارغ جديد: لا يتغير صف قائم
ALTER TABLE "TeacherApplication" ADD COLUMN "userId" TEXT;
CREATE UNIQUE INDEX "TeacherApplication_userId_key" ON "TeacherApplication"("userId");
ALTER TABLE "TeacherApplication" ADD CONSTRAINT "TeacherApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
