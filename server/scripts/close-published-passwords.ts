/** يعمل مع كل نشر: يغلق الحسابات التي ما زالت تستخدم كلمة مرور ظهرت في المستودع العام */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { closePublishedPasswords } from '../src/core/published-passwords';

const prisma = new PrismaClient();
closePublishedPasswords(prisma)
  .then(({ closed, keptAdmin }) => {
    console.log(closed.length ? `✔ أُغلقت كلمات مرور منشورة لـ ${closed.length} حساب` : '• لا حسابات بكلمات مرور منشورة');
    if (keptAdmin) console.warn('⚠ حساب الإدارة الوحيد ما زال بكلمة مرور منشورة. غيّرها فوراً');
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
