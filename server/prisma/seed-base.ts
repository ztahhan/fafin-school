/**
 * البيانات الأساسية اللازمة لتشغيل النظام الحقيقي (وليست بيانات تجريبية):
 *  - إعدادات المدرسة
 *  - الصفوف من الأول حتى الثاني عشر وتوزيعها على الحلقتين
 *  - قائمة المواد الأساسية والمنهاج الافتراضي لكل صف (قابلة للتعديل من الإدارة)
 *  - جدول الحصص الافتراضي
 *  - الصلاحيات الافتراضية للأدوار
 *  - حساب المدير الأول (يُطلب تغيير كلمة مروره عند أول دخول)
 * التشغيل آمن للتكرار (idempotent): لا يغيّر بيانات موجودة.
 */
import 'dotenv/config';
import { PrismaClient, Role, Stage } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { DEFAULT_ROLE_PERMISSIONS } from '../src/common/permissions';

const prisma = new PrismaClient();

const GRADE_NAMES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];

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

/** المنهاج الافتراضي: [رمز المادة، حصص أسبوعية، المعامل] */
function curriculumFor(grade: number): [string, number, number][] {
  if (grade <= 4) return [['AR', 7, 2], ['MATH', 5, 2], ['SCI', 2, 1], ['EN', 3, 1], ['REL', 2, 1], ['ART', 1, 1], ['MUS', 1, 1], ['PE', 2, 1]];
  if (grade <= 6) return [['AR', 6, 2], ['MATH', 5, 2], ['SCI', 3, 1], ['EN', 3, 1], ['FR', 2, 1], ['SOC', 2, 1], ['REL', 2, 1], ['ART', 1, 1], ['PE', 2, 1], ['IT', 1, 1]];
  if (grade <= 9) return [['AR', 5, 2], ['MATH', 5, 2], ['SCI', 4, 2], ['EN', 3, 1], ['FR', 2, 1], ['SOC', 3, 1], ['REL', 2, 1], ['PE', 2, 1], ['IT', 1, 1]];
  return [['AR', 4, 2], ['MATH', 5, 2], ['PHY', 3, 2], ['CHEM', 3, 1], ['BIO', 2, 1], ['EN', 3, 1], ['FR', 2, 1], ['SOC', 2, 1], ['REL', 2, 1], ['PE', 1, 1], ['IT', 1, 1]];
}

async function main() {
  await prisma.schoolSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1, schoolName: 'منصة حرف التعليمية' } });

  for (let n = 1; n <= 12; n++) {
    await prisma.gradeLevel.upsert({
      where: { number: n },
      update: {},
      // التوزيع الابتدائي الرسمي (26 شعبة): الأول والثاني 4، الثالث–العاشر 2، الحادي عشر والثاني عشر 1
      // قيمة ابتدائية فقط تُعدَّل من لوحة الإدارة (الصفوف والشعب)
      create: { number: n, name: `الصف ${GRADE_NAMES[n - 1]}`, stage: n <= 6 ? Stage.CYCLE1 : Stage.CYCLE2, defaultSections: n <= 2 ? 4 : n >= 11 ? 1 : 2 },
    });
  }

  for (const s of SUBJECTS) await prisma.subject.upsert({ where: { code: s.code }, update: {}, create: s });

  const subjects = await prisma.subject.findMany();
  const levels = await prisma.gradeLevel.findMany();
  for (const lvl of levels) {
    const exists = await prisma.gradeSubject.count({ where: { gradeLevelId: lvl.id } });
    if (exists) continue;
    for (const [code, weeklyPeriods, coefficient] of curriculumFor(lvl.number)) {
      const subj = subjects.find((s) => s.code === code);
      if (subj) await prisma.gradeSubject.create({ data: { gradeLevelId: lvl.id, subjectId: subj.id, weeklyPeriods, coefficient } });
    }
  }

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
