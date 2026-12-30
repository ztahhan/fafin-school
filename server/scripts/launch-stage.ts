/** يجهّز «مرحلة بناء» (الصفوف الأربعة) مرة واحدة. يعمل عند كل نشر، وبعد المرة الأولى لا يغيّر شيئاً. */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { launchStage } from '../src/core/launch';

const prisma = new PrismaClient();
prisma
  .$transaction(launchStage, { timeout: 300_000, maxWait: 30_000 })
  .then((r) => console.log(r ? `✔ جُهزت مرحلة بناء: ${r.grades} صفوف` : '• مرحلة بناء مجهزة من قبل — تخطّي'))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
