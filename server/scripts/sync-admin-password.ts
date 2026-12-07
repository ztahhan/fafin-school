/**
 * النسخة التجريبية المنشورة فقط (DEMO_MODE=true): كلمة مرور حسابَي الإدارة (admin و secretary)
 * تؤخذ من DEMO_ADMIN_PASSWORD عند كل نشر، فيكفي تعديل القيمة في لوحة الاستضافة ثم إعادة النشر.
 * لا يطبع كلمة المرور؛ يطبع طولها وما نُظّف منها فقط.
 */
import 'dotenv/config';
import * as bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { readDemoAdminPassword } from './admin-password';

async function main() {
  if (process.env.DEMO_MODE !== 'true') return console.log('• ليس الوضع التجريبي — تخطّي مزامنة كلمة مرور الإدارة');
  const { value, cleaned } = readDemoAdminPassword();
  if (!value) return console.log('• DEMO_ADMIN_PASSWORD غير معرّفة — تخطّي');
  if (value.length < 10) {
    console.error(`✖ DEMO_ADMIN_PASSWORD قصيرة (${value.length} أحرف) — المطلوب 10 على الأقل. لم تُغيَّر كلمة المرور`);
    process.exit(1);
  }
  const prisma = new PrismaClient();
  const hash = await bcrypt.hash(value, 10);
  const r = await prisma.user.updateMany({
    where: { username: { in: ['admin', 'secretary'] }, role: 'ADMIN' },
    data: { passwordHash: hash, mustChangePassword: false, isActive: true, tokenVersion: { increment: 1 } },
  });
  await prisma.$disconnect();
  console.log(`✔ كلمة مرور الإدارة مُزامنة لـ ${r.count} حساب (الطول ${value.length}${cleaned.length ? `، نُظّف منها: ${cleaned.join('، ')}` : ''})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
