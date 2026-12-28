/**
 * تهيئة قاعدة بيانات الاختبارات الآلية قبل كل ملف اختبار:
 * تفريغ جميع الجداول ثم إعادة البيانات الأساسية. ترفض العمل على أي قاعدة غير fafin_test ونسخها المتوازية (fafin_test_w1).
 */
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';

export async function resetDb() {
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/fafin_test(_w\d)?(\?|$)/.test(url)) {
    throw new Error('الاختبارات تعمل فقط على قاعدة fafin_test. شغّلها عبر: npm run test:e2e');
  }
  const prisma = new PrismaClient();
  const tables = await prisma.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  if (tables.length) {
    await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables.map((t) => `"public"."${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  }
  await prisma.$disconnect();
  for (const seed of ['seed-base', 'seed-curriculum']) execSync(`npx tsx prisma/${seed}.ts`, { stdio: 'inherit', env: process.env, cwd: `${__dirname}/..` });
}
