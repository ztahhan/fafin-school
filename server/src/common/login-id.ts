import { BadRequestException } from '@nestjs/common';
import type { Prisma, PrismaClient, User } from '@prisma/client';
import { normalizePhone } from './phone';

/** أكثر ما يُفحص من حسابات تتشارك هاتفاً أو بريداً */
const MAX_SHARED = 5;

/** حرف واحد على الأقل: اسم كله أرقام يلتبس برقم هاتف شخص آخر عند الدخول */
export function cleanUsername(v: string) {
  const username = v.trim().toLowerCase();
  if (!/^(?=.*[a-z])[a-z0-9._-]{3,40}$/.test(username)) throw new BadRequestException('اسم المستخدم من 3 إلى 40 خانة: أحرف إنجليزية وأرقام، وفيه حرف واحد على الأقل');
  return username;
}

/** صورة واحدة لما يُكتب في خانة الدخول، مهما اختلفت كتابة الرقم */
export function loginKey(login: string) {
  const phone = normalizePhone(login);
  return /^\+?\d{7,15}$/.test(phone) ? phone.replace(/^[+0]+/, '') : login.trim().toLowerCase();
}

/**
 * الحسابات التي يدل عليها ما كُتب في خانة الدخول: اسم المستخدم، أو البريد، أو الهاتف برمز البلد أو بدونه.
 * الهاتف والبريد قد يتشاركهما حسابان (الأب والأم، أو معلم هو ولي أمر)، فالنتيجة قائمة وكلمة المرور تميّز بينها.
 */
export async function findByLogin(prisma: Pick<PrismaClient, 'user'>, login: string, where: Prisma.UserWhereInput = {}): Promise<User[]> {
  const name = login.trim().toLowerCase(), phone = normalizePhone(login);
  // أرقام قديمة حُفظت بلا رمز البلد (0991…): تُطابق ما كُتب بعد حذف رمزه
  const old = [1, 2, 3].map((n) => `0${phone.replace('+', '').slice(n)}`).filter((p) => /^0[1-9]\d{6,}$/.test(p));
  const or: Prisma.UserWhereInput[] = [{ username: name }];
  let same = (u: User) => u.username === name;
  if (/^[^\s@%\\]+@[^\s@%\\]+$/.test(name)) {
    or.push({ email: { equals: name, mode: 'insensitive' } });
    same = (u) => u.email?.toLowerCase() === name;
  } else if (/^\+\d{7,15}$/.test(phone)) {
    or.push({ phone: { in: [phone, ...old] } });
    same = (u) => [phone, ...old].includes(u.phone ?? '');
  } else if (/^\d{7,15}$/.test(phone) && phone.replace(/^0+/, '').length >= 7) {
    // بلا رمز البلد: الباقي قبل الرقم رمز بلد لا جزء من رقم آخر
    const local = phone.replace(/^0+/, ''), whole = new RegExp(`^\\+?([1-9]\\d{0,2})?0?${local}$`);
    const intl = phone.startsWith('0') ? [] : old;
    or.push({ phone: { endsWith: local } }, { phone: { in: intl } });
    same = (u) => u.username === name || whole.test(u.phone ?? '') || intl.includes(u.phone ?? '');
  }
  const rows = await prisma.user.findMany({ where: { AND: [where, { OR: or }] }, orderBy: [{ isActive: 'desc' }, { createdAt: 'asc' }], take: 50 });
  return rows.filter(same).slice(0, MAX_SHARED);
}
