/**
 * اعتماد المنصة للعمل: يزيل كلمة «تجريبي» من اسمي حسابي الإدارة اللذين أنشأهما seed-demo.ts.
 * لا يحذف شيئاً، ولا يغيّر اسماً عدّله أحد. يعمل عند كل نشر، وبعد المرة الأولى لا يجد ما يغيّره.
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { isDemo } from '../src/core/demo';

const NAMES = { 'إدارة منصة حرف (تجريبي)': 'إدارة منصة حرف', 'إدارة مدرسة حرف (تجريبي)': 'إدارة منصة حرف', 'أمانة السر (تجريبي)': 'أمانة السر' };

async function main() {
  if (isDemo()) return console.log('• الوضع التجريبي المحلي — تخطّي');
  const prisma = new PrismaClient();
  try {
    for (const [from, to] of Object.entries(NAMES)) {
      const { count } = await prisma.user.updateMany({ where: { fullName: from, role: 'ADMIN' }, data: { fullName: to } });
      if (count) await prisma.auditLog.create({ data: { action: 'USER_UPDATED', entity: 'User', details: { from, to, reason: 'اعتماد المنصة للعمل' } } });
    }
    console.log('✔ المنصة معتمدة للعمل');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
