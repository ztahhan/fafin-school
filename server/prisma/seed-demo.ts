/**
 * ⚠️ بيانات تجريبية فقط ⚠️
 * خمسة طلاب من أعمار مختلفة في المراحل الثلاث، وخمسة معلمين، وأولياء أمورهم.
 * يُشغَّل هذا الملف حصراً على قاعدة البيانات التجريبية (fafin_demo) عبر:
 *     npm run demo:setup
 * ويرفض العمل إذا لم يكن DEMO_MODE=true، حتى لا تختلط البيانات التجريبية بالحقيقية.
 */
import 'dotenv/config';
import { AssessmentType, Gender, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { readDemoAdminPassword } from '../scripts/admin-password';
import { ensureLevelGroups, schoolAge } from '../src/core/levels';

if (process.env.DEMO_MODE !== 'true' || process.env.DATABASE_URL === undefined || !process.env.DATABASE_URL.includes('fafin_demo')) {
  console.error('✖ يجب تشغيل البيانات التجريبية على قاعدة fafin_demo فقط عبر: npm run demo:setup');
  process.exit(1);
}

const prisma = new PrismaClient();
// على الاستضافة العامة لا تُستخدم الكلمة المعروفة: تفتح الإدارة كل حساب من صفحة المستخدمين
const DEMO_PASSWORD = process.env.RENDER ? randomBytes(24).toString('base64url') : 'Demo@1234';
const DAY = 86400000;
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const TEACHERS = [
  { code: 'MATH', name: 'أ. أحمد حمدان', spec: 'رياضيات' },
  { code: 'AR', name: 'أ. عبد الله الجابر', spec: 'لغة عربية' },
  { code: 'EN', name: 'أ. ياسمين نصر', spec: 'لغة إنجليزية' },
  { code: 'SCI', name: 'أ. لانا عثمان', spec: 'علوم' },
  { code: 'QURAN', name: 'أ. ميس سعيد', spec: 'قرآن كريم' },
];
/** كل عائلة حساب ولي أمر واحد؛ للأول ولدان في مرحلتين مختلفتين */
const FAMILIES: { father: string; last: string; kids: { first: string; gender: Gender; birth: string }[] }[] = [
  { father: 'هادي', last: 'الحسين', kids: [{ first: 'ندى', gender: 'FEMALE', birth: '2016-04-12' }, { first: 'آدم', gender: 'MALE', birth: '2019-02-03' }] },
  { father: 'سامر', last: 'الدباغ', kids: [{ first: 'تيم', gender: 'MALE', birth: '2021-05-20' }] },
  { father: 'ماهر', last: 'زيدان', kids: [{ first: 'أنس', gender: 'MALE', birth: '2014-03-09' }] },
  { father: 'محمد', last: 'العلي', kids: [{ first: 'لمى', gender: 'FEMALE', birth: '2018-06-27' }] },
];

async function main() {
  if ((await prisma.student.count()) > 0 || (await prisma.academicYear.count()) > 0) {
    console.error('✖ قاعدة البيانات التجريبية تحتوي على بيانات مسبقاً. لإعادة إنشائها من الصفر شغّل: npm run demo:reset');
    process.exit(1);
  }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  // عند النشر العام: كلمة مرور خاصة لحسابات الإدارة (admin و secretary) بدلاً من كلمة المرور التجريبية المعروفة
  const adminPassword = readDemoAdminPassword().value;
  if (adminPassword !== undefined && adminPassword.length < 10) {
    console.error('✖ DEMO_ADMIN_PASSWORD يجب أن تكون 10 أحرف على الأقل');
    process.exit(1);
  }
  const adminHash = adminPassword ? await bcrypt.hash(adminPassword, 10) : hash;
  const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
  await prisma.user.update({ where: { id: admin.id }, data: { passwordHash: adminHash, mustChangePassword: false, fullName: 'إدارة منصة حرف (تجريبي)' } });
  await prisma.user.create({ data: { username: 'secretary', fullName: 'أمانة السر (تجريبي)', role: 'ADMIN', passwordHash: adminHash } });
  await prisma.schoolSettings.update({ where: { id: 1 }, data: { schoolName: 'منصة حرف التعليمية', phone: '+40 771 060 949', whatsapp: '+40 771 060 949', email: 'info@harfp.online', supportEmail: 'support@harfp.online', facebookUrl: 'https://www.facebook.com/profile.php?id=61597869371901', instagramUrl: 'https://www.instagram.com/harf.platform/', address: 'سوريا، حلب\nرومانيا، تيميشوارا\nالسويد، يوتبوري' } });

  const year = await prisma.academicYear.create({ data: { name: '2026-2027', startDate: d('2026-09-01'), endDate: d('2027-06-15'), isCurrent: true } });
  const term = await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الأول', order: 1, startDate: d('2026-09-01'), endDate: d('2027-01-20'), weight: 50, isCurrent: true } });
  await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الثاني', order: 2, startDate: d('2027-02-01'), endDate: d('2027-06-15'), weight: 50 } });
  await prisma.$transaction((tx) => ensureLevelGroups(tx, year.id));
  const groups = await prisma.section.findMany({ where: { yearId: year.id }, include: { gradeLevel: { include: { learningLevel: true } }, subjects: { include: { subject: true } } } });

  const teachers = new Map<string, { id: string; userId: string }>();
  for (const [i, t] of TEACHERS.entries()) {
    const subject = await prisma.subject.findUniqueOrThrow({ where: { code: t.code } });
    const row = await prisma.teacher.create({
      data: {
        user: { create: { username: `teacher${i + 1}`, fullName: t.name, role: 'TEACHER', passwordHash: hash } },
        employeeNumber: `T-${String(i + 1).padStart(3, '0')}`, specialization: t.spec, qualification: 'إجازة جامعية', hireDate: d('2022-09-01'),
        subjects: { create: { subjectId: subject.id } },
        assignments: { create: groups.flatMap((g) => g.subjects.filter((s) => s.subjectId === subject.id).map((s) => ({ sectionSubjectId: s.id }))) },
      },
    });
    teachers.set(t.code, { id: row.id, userId: row.userId });
  }

  const students: { id: string; groupId: string; ability: number }[] = [];
  for (const [i, f] of FAMILIES.entries()) {
    const parent = await prisma.guardian.create({ data: { user: { create: { username: `parent${i + 1}`, fullName: `${f.father} ${f.last}`, role: 'PARENT', passwordHash: hash } } } });
    for (const k of f.kids) {
      const n = students.length + 1;
      const group = groups.find((g) => g.gradeLevel.learningLevel!.age === schoolAge(d(k.birth), year.startDate))!;
      const s = await prisma.student.create({
        data: {
          studentNumber: `2026${String(n).padStart(4, '0')}`, firstName: k.first, fatherName: f.father, lastName: f.last, fullName: `${k.first} ${f.father} ${f.last}`, gender: k.gender, birthDate: d(k.birth), enrollmentDate: d('2026-09-01'),
          guardians: { create: { guardianId: parent.id, relation: 'الأب', isPrimary: true } }, enrollments: { create: { yearId: year.id, sectionId: group.id } },
        },
      });
      students.push({ id: s.id, groupId: group.id, ability: 0.62 + n * 0.07 });
    }
  }

  // الجدول للمستويات التي فيها طلاب: كل معلم في مستوى واحد في كل حصة
  const active = groups.filter((g) => students.some((s) => s.groupId === g.id));
  const settings = await prisma.schoolSettings.findUniqueOrThrow({ where: { id: 1 } });
  const taught = (g: (typeof groups)[number]) => g.subjects.filter((s) => teachers.has(s.subject.code));
  const entries: { yearId: string; sectionId: string; sectionSubjectId: string; teacherId: string; day: number; periodNo: number }[] = [];
  for (const day of settings.workDays) {
    for (let p = 0; p < TEACHERS.length; p++) {
      active.forEach((g, i) => {
        const ss = taught(g).find((s) => s.subject.code === TEACHERS[(p + i) % TEACHERS.length].code);
        if (ss) entries.push({ yearId: year.id, sectionId: g.id, sectionSubjectId: ss.id, teacherId: teachers.get(ss.subject.code)!.id, day, periodNo: p + 1 });
      });
    }
  }
  await prisma.timetableEntry.createMany({ data: entries });

  const plan: { title: string; type: AssessmentType; max: number; weight: number; date: string }[] = [
    { title: 'اختبار قصير 1', type: 'QUIZ', max: 20, weight: 15, date: '2026-10-08' },
    { title: 'المذاكرة النصفية', type: 'MIDTERM', max: 100, weight: 30, date: '2026-12-01' },
  ];
  const today = d(new Date().toISOString().slice(0, 10));
  for (const g of active) {
    const kids = students.filter((s) => s.groupId === g.id);
    for (const [i, ss] of taught(g).filter((s) => s.subject.code !== 'QURAN').entries()) {
      const teacher = teachers.get(ss.subject.code)!;
      for (const p of plan) {
        // مثال واحد بانتظار اعتماد الإدارة في كل مستوى
        const approved = p.type === 'QUIZ' || i > 0;
        await prisma.assessment.create({
          data: {
            sectionSubjectId: ss.id, termId: term.id, teacherId: teacher.id, title: p.title, type: p.type, maxScore: p.max, weight: p.weight, date: d(p.date), submittedAt: d(p.date),
            ...(approved ? { status: 'APPROVED', approvedAt: d(p.date), approvedById: admin.id } : { status: 'SUBMITTED' }),
            scores: { create: kids.map((k) => ({ studentId: k.id, value: Math.round(Math.min(0.98, k.ability - i * 0.04) * p.max) })) },
          },
        });
      }
      await prisma.homework.create({
        data: { sectionSubjectId: ss.id, teacherId: teacher.id, title: `واجب ${ss.subject.name}`, description: 'واجب تجريبي للأسبوع الحالي.', assignedAt: today, dueDate: new Date(today.getTime() + (i + 2) * DAY) },
      });
    }
    for (let i = 1, done = 0; done < 5; i++) {
      const date = new Date(today.getTime() - i * DAY);
      if (!settings.workDays.includes(date.getUTCDay())) continue;
      done++;
      const e = entries.find((x) => x.sectionId === g.id && x.day === date.getUTCDay() && x.periodNo === 1);
      await prisma.attendanceSession.create({
        data: { sectionId: g.id, date, periodNo: 1, sectionSubjectId: e?.sectionSubjectId, takenById: admin.id, records: { create: kids.map((k) => ({ studentId: k.id, status: done === 3 ? 'LATE' : 'PRESENT' })) } },
      });
    }
  }

  const teacher1 = teachers.get('MATH')!;
  await prisma.studentNote.create({ data: { studentId: students[0].id, authorId: teacher1.userId, category: 'POSITIVE', content: 'مشاركة متميزة في الحصة واهتمام واضح بالمادة.', visibleToParent: true } });
  await prisma.announcement.create({ data: { title: 'مرحباً بكم في منصة حرف التعليمية', body: 'هنا تتابعون التعلّم والعلامات والحضور والواجبات. لأي استفسار راسلوا الإدارة من قسم الرسائل.', audience: 'ALL', pinned: true, authorId: admin.id } });
  const parent1 = await prisma.user.findUniqueOrThrow({ where: { username: 'parent1' } });
  await prisma.conversation.create({
    data: {
      subject: 'استفسار عن مستوى الرياضيات', studentId: students[0].id,
      participants: { create: [{ userId: parent1.id, lastReadAt: new Date() }, { userId: teacher1.userId }] },
      messages: { create: [{ senderId: parent1.id, body: 'مرحباً أستاذ، كيف مستوى ندى في الرياضيات؟' }] },
    },
  });
  console.log(`✔ تم: ${students.length} طلاب، ${teachers.size} معلمين، ${FAMILIES.length} أولياء أمور، ${groups.length} مستويات`);
  console.log(`  كلمة المرور لجميع الحسابات التجريبية: ${DEMO_PASSWORD}  (admin / teacher1 / parent1)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
