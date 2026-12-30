import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthUser } from '../common/auth-user';

const LINKS = { homeworkId: null, messageId: null, lessonId: null, submissionId: null, announcementId: null, recitation: { is: null }, quranAudio: { is: null }, designAsset: { is: null }, paymentProof: { is: null }, paymentAccount: { is: null }, expense: { is: null }, contract: { is: null }, libraryItem: { is: null }, articleId: null } as const;

/** ملف رفعه صاحب الطلب ولم يُستعمل في مكان آخر. يمنع ربط ملف شخص بسجل شخص غيره بمعرفة معرّفه */
export async function ownFiles(tx: Prisma.TransactionClient, user: AuthUser, ids: string[], o: { images?: boolean } = {}) {
  const list = [...new Set(ids)];
  if (!list.length) return [];
  const files = await tx.attachment.findMany({ where: { id: { in: list }, uploadedById: user.id, ...LINKS } });
  if (files.length !== list.length) throw new BadRequestException('أحد المرفقات غير متاح. ارفعه من جديد');
  if (o.images && files.some((f) => !f.mimeType.startsWith('image/'))) throw new BadRequestException('اختر صورة');
  return files;
}
