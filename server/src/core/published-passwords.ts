import type { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';

/** كلمات مرور ظهرت في ملفات المستودع حين كان عاماً، فلا تصلح لأي حساب على الموقع الحي */
export const PUBLISHED_PASSWORDS = ['Demo@1234', 'Fafin@2026', 'ChangeMe!2026'];
const CHECK_ID = 'published-passwords-2026-12-28';

/**
 * يُغلق كل حساب ما زال يستخدم كلمة مرور منشورة: تُستبدل بقيمة عشوائية لا يعرفها أحد وتُنهى جلساته.
 * لا يُحذف حساب ولا بيانات، وتعيد الإدارة فتحه من «المستخدمون ← إعادة تعيين كلمة المرور».
 * إن لم يبقَ حساب إدارة بكلمة مرور سليمة فلا يُغلق حساب الإدارة الأساسي، بل يُبلَّغ عنه، حتى لا تُقفل المنصة على أصحابها.
 */
export async function closePublishedPasswords(prisma: PrismaClient): Promise<{ closed: string[]; keptAdmin?: string }> {
  // الفحص بطيء عمداً (bcrypt)، فيكفي مرة واحدة: كلمات المرور هذه مرفوضة عند تعيين أي كلمة جديدة
  if (await prisma.auditLog.findFirst({ where: { action: 'PUBLISHED_PASSWORDS_CHECKED', entityId: CHECK_ID } })) return { closed: [] };
  const users = await prisma.user.findMany({ select: { id: true, username: true, role: true, isActive: true, passwordHash: true }, orderBy: { createdAt: 'asc' } });
  const exposed: typeof users = [];
  for (const u of users) {
    for (const p of PUBLISHED_PASSWORDS) {
      if (await bcrypt.compare(p, u.passwordHash)) {
        exposed.push(u);
        break;
      }
    }
  }
  const safeAdmin = users.some((u) => u.role === 'ADMIN' && u.isActive && !exposed.includes(u));
  const keptAdmin = safeAdmin ? undefined : exposed.find((u) => u.role === 'ADMIN' && u.isActive);
  const closed: string[] = [];
  for (const u of exposed) {
    if (u === keptAdmin) continue;
    await prisma.$transaction([
      prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash(randomBytes(32).toString('base64url'), 10), mustChangePassword: true, tokenVersion: { increment: 1 } } }),
      prisma.auditLog.create({ data: { action: 'PUBLISHED_PASSWORD_CLOSED', entity: 'User', entityId: u.id, details: { username: u.username } } }),
    ]);
    closed.push(u.username);
  }
  if (!keptAdmin) await prisma.auditLog.create({ data: { action: 'PUBLISHED_PASSWORDS_CHECKED', entity: 'System', entityId: CHECK_ID, details: { closed: closed.length } } });
  return { closed, keptAdmin: keptAdmin?.username };
}
