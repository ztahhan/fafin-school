import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** يربط طلب الانضمام المقبول بحساب صاحبه. الشرط في التحديث نفسه: ضغطتان معاً لا تنشئان حسابين من طلب واحد */
export async function linkApplication(tx: Prisma.TransactionClient, id: string, userId: string) {
  if ((await tx.teacherApplication.updateMany({ where: { id, userId: null, status: 'ENROLLED' }, data: { userId } })).count) return;
  const a = await tx.teacherApplication.findUnique({ where: { id }, select: { userId: true } });
  if (!a) throw new NotFoundException('الطلب غير موجود');
  if (a.userId) throw new ConflictException('لهذا الطلب حساب من قبل');
  throw new BadRequestException('اقبل الطلب أولاً ثم أنشئ حسابه');
}
