/**
 * البيانات الأساسية اللازمة لتشغيل النظام الحقيقي (وليست بيانات تجريبية):
 *  - إعدادات المدرسة
 *  - قائمة المواد الأساسية (قابلة للتعديل من الإدارة). المستويات وخططها في seed-curriculum.ts
 *  - جدول الحصص الافتراضي
 *  - الصلاحيات الافتراضية للأدوار
 *  - حساب المدير الأول (يُطلب تغيير كلمة مروره عند أول دخول)
 * التشغيل آمن للتكرار (idempotent): لا يغيّر بيانات موجودة.
 */
import 'dotenv/config';
import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/common/permissions';

const prisma = new PrismaClient();

export const SUBJECTS: { code: string; name: string }[] = [
  { code: 'AR', name: 'اللغة العربية' },
  { code: 'MATH', name: 'الرياضيات' },
  { code: 'SCI', name: 'العلوم' },
  { code: 'PHY', name: 'الفيزياء' },
  { code: 'CHEM', name: 'الكيمياء' },
  { code: 'BIO', name: 'علم الأحياء' },
  { code: 'EN', name: 'اللغة الإنجليزية' },
  { code: 'FR', name: 'اللغة الفرنسية' },
  { code: 'SOC', name: 'الدراسات الاجتماعية' },
  { code: 'REL', name: 'التربية الدينية' },
  { code: 'ART', name: 'التربية الفنية' },
  { code: 'MUS', name: 'التربية الموسيقية' },
  { code: 'PE', name: 'التربية الرياضية' },
  { code: 'IT', name: 'المعلوماتية' },
];

async function main() {
  await prisma.schoolSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, schoolName: 'منصة حرف التعليمية' } });

  for (const s of SUBJECTS) await prisma.subject.upsert({ where: { code: s.code }, update: {}, create: s });

  if (!(await prisma.periodSlot.count())) {
    const times = [['08:00', '08:45'], ['08:50', '09:35'], ['09:40', '10:25'], ['10:45', '11:30'], ['11:35', '12:20'], ['12:25', '13:10'], ['13:15', '14:00']];
    await prisma.periodSlot.createMany({ data: times.map(([startTime, endTime], i) => ({ number: i + 1, startTime, endTime })) });
  }

  for (const role of Object.keys(DEFAULT_ROLE_PERMISSIONS) as Role[]) {
    if (await prisma.rolePermission.count({ where: { role } })) continue;
    await prisma.rolePermission.createMany({ data: DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ role, permission })) });
  }

  if (!(await prisma.user.count({ where: { role: 'ADMIN' } }))) {
    const username = (process.env.INITIAL_ADMIN_USERNAME || 'admin').toLowerCase();
    const password = process.env.INITIAL_ADMIN_PASSWORD || 'ChangeMe!2026';
    await prisma.user.create({
      data: { username, fullName: 'مدير النظام', role: 'ADMIN', passwordHash: await bcrypt.hash(password, 10), mustChangePassword: true },
    });
    console.log(`✔ أُنشئ حساب المدير "${username}" — سيُطلب تغيير كلمة المرور عند أول دخول`);
  }
  console.log('✔ تم تجهيز البيانات الأساسية');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
