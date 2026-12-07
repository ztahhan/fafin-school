/**
 * النسخة التجريبية المنشورة فقط (DEMO_MODE=true):
 * تعيين كلمة مرور مؤقتة لحسابَي الإدارة (admin و secretary) مرة واحدة فقط لكل RESET_ID،
 * مع إلزام تغييرها عند أول دخول. تُسجَّل العملية في سجل التدقيق فلا تتكرر في عمليات النشر اللاحقة،
 * وبالتالي لا تُلغى كلمة المرور التي يختارها المدير بعد ذلك.
 * لا تُحفظ كلمة المرور نصاً في الشيفرة — فقط بصمتها (bcrypt).
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

const RESET_ID = 'temp-reset-2026-12-07';
const TEMP_PASSWORD_HASH = '$2b$10$yPrN9s.ivSyCgDahnQJQQuPyLd3d3bhsLQvJAEMaOd5oisxGkiCHy';

async function main() {
  if (process.env.DEMO_MODE !== 'true') return console.log('• ليس الوضع التجريبي — تخطّي إعادة تعيين كلمة مرور الإدارة');
  const prisma = new PrismaClient();
  try {
    const done = await prisma.auditLog.findFirst({ where: { action: 'ADMIN_TEMP_PASSWORD_RESET', entityId: RESET_ID } });
    if (done) return console.log(`• كلمة المرور المؤقتة (${RESET_ID}) طُبّقت سابقاً — لا تغيير`);
    const r = await prisma.user.updateMany({
      where: { username: { in: ['admin', 'secretary'] }, role: 'ADMIN' },
      data: { passwordHash: TEMP_PASSWORD_HASH, mustChangePassword: true, isActive: true, tokenVersion: { increment: 1 } },
    });
    await prisma.auditLog.create({
      data: { action: 'ADMIN_TEMP_PASSWORD_RESET', entity: 'User', entityId: RESET_ID, details: { accounts: r.count } },
    });
    console.log(`✔ عُيّنت كلمة مرور مؤقتة لـ ${r.count} حساب إدارة (${RESET_ID}) — يُطلب تغييرها عند أول دخول`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
