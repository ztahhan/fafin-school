/**
 * يُستخدم عند النشر (Render): يجهّز البيانات الأساسية ثم التجريبية فقط إن كانت القاعدة فارغة.
 * لا يحذف ولا يعدّل أي بيانات موجودة؛ إعادة النشر لا تمسّ البيانات.
 */
import 'dotenv/config';
import { execSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { isDemo } from '../src/core/demo';

async function main() {
  const prisma = new PrismaClient();
  const [users, years] = await Promise.all([prisma.user.count(), prisma.academicYear.count()]);
  await prisma.$disconnect();
  const run = (cmd: string) => execSync(cmd, { stdio: 'inherit', env: process.env });
  if (users === 0) run('npx tsx prisma/seed-base.ts');
  else console.log('• البيانات الأساسية موجودة — تخطّي');
  // يعمل مرة واحدة على أي قاعدة لا تحوي المراحل العمرية، ولا يمس ما فيها
  run('npx tsx prisma/seed-curriculum.ts');
  if (isDemo() && years === 0) run('npx tsx prisma/seed-demo.ts');
  else console.log('• البيانات التجريبية موجودة أو الوضع التجريبي غير مفعّل — تخطّي');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
