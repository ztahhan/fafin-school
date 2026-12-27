/**
 * ⚠️ بيانات تجريبية فقط ⚠️
 * يُشغَّل هذا الملف حصراً على قاعدة البيانات التجريبية (fafin_demo) عبر:
 *     npm run demo:setup
 * ويرفض العمل إذا لم يكن DEMO_MODE=true، حتى لا تختلط البيانات التجريبية بالحقيقية.
 */
import 'dotenv/config';
import { AssessmentStatus, AssessmentType, AttendanceStatus, NoteCategory, PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { readDemoAdminPassword } from '../scripts/admin-password';

if (process.env.DEMO_MODE !== 'true' || process.env.DATABASE_URL === undefined || !process.env.DATABASE_URL.includes('fafin_demo')) {
  console.error('✖ يجب تشغيل البيانات التجريبية على قاعدة fafin_demo فقط عبر: npm run demo:setup');
  process.exit(1);
}

const prisma = new PrismaClient();
export const DEMO_PASSWORD = 'Demo@1234';

// مولد أرقام عشوائية ثابت (للحصول على نفس البيانات في كل مرة)
let seed = 20261207;
const rand = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const pick = <T>(arr: T[]) => arr[Math.floor(rand() * arr.length)];
const between = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1));
const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

const MALE = ['محمد', 'أحمد', 'علي', 'عمر', 'خالد', 'يوسف', 'حسن', 'إبراهيم', 'سامر', 'كريم', 'رامي', 'مازن', 'طارق', 'باسل', 'ليث', 'آدم', 'زيد', 'جود', 'نزار', 'وسيم', 'فادي', 'مالك', 'تيم', 'هادي', 'قصي', 'أنس', 'حمزة', 'عبد الله', 'ماهر', 'سليم'];
const FEMALE = ['فاطمة', 'مريم', 'سارة', 'لين', 'نور', 'جنى', 'ريم', 'هبة', 'رنا', 'سلمى', 'ليال', 'شام', 'تالا', 'ميار', 'دانة', 'غنى', 'ياسمين', 'رهف', 'لمى', 'آية', 'بتول', 'حلا', 'ميس', 'زينب', 'روان', 'سدرة', 'جوري', 'لانا', 'ندى', 'هيا'];
const FAMILY = ['الأحمد', 'الخطيب', 'الحسن', 'العلي', 'المصري', 'الشامي', 'حداد', 'النجار', 'السيد', 'الحلبي', 'الزعبي', 'قاسم', 'العمر', 'الرفاعي', 'الجابر', 'سليمان', 'الصالح', 'يونس', 'عيسى', 'درويش', 'الحمصي', 'منصور', 'الكردي', 'عثمان', 'العبد الله', 'الحسين', 'بكري', 'شحادة', 'نصر', 'الدباغ', 'حمدان', 'زيدان', 'الأيوبي', 'خليل', 'سعيد', 'الطويل'];

const TEACHER_PLAN: [string, number][] = [
  ['MATH', 6], ['AR', 6], ['EN', 4], ['SCI', 3], ['PHY', 1], ['CHEM', 1], ['BIO', 1], ['FR', 3], ['SOC', 3], ['REL', 3], ['ART', 1], ['PE', 2], ['IT', 1],
];
/** أسماء الشعب بالترتيب */
const SECTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
const SPEC: Record<string, string> = { MATH: 'رياضيات', AR: 'لغة عربية', EN: 'لغة إنجليزية', SCI: 'علوم', PHY: 'فيزياء', CHEM: 'كيمياء', BIO: 'علم أحياء', FR: 'لغة فرنسية', SOC: 'دراسات اجتماعية', REL: 'تربية دينية', ART: 'تربية فنية وموسيقية', PE: 'تربية رياضية', IT: 'معلوماتية' };

async function main() {
  if ((await prisma.student.count()) > 0 || (await prisma.academicYear.count()) > 0) {
    console.error('✖ قاعدة البيانات التجريبية تحتوي على بيانات مسبقاً. لإعادة إنشائها من الصفر شغّل: npm run demo:reset');
    process.exit(1);
  }
  console.log('… إنشاء البيانات التجريبية');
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
  await prisma.schoolSettings.update({ where: { id: 1 }, data: { schoolName: 'منصة حرف التعليمية', principalName: 'أ. سمير الحداد', phone: '+40 771 050 355', whatsapp: '+40 771 050 355', address: 'سوريا، حلب\nرومانيا، تيميشوارا\nالسويد، يوتبوري' } });

  const subjects = await prisma.subject.findMany();
  const subj = (code: string) => subjects.find((s) => s.code === code)!;
  const levels = await prisma.gradeLevel.findMany({ orderBy: { number: 'asc' }, include: { subjects: true } });

  // ------------------------------------------------------------ السنوات
  const prevYear = await prisma.academicYear.create({ data: { name: '2025-2026', startDate: d('2025-09-01'), endDate: d('2026-06-15') } });
  const prevTerms = await Promise.all([
    prisma.term.create({ data: { yearId: prevYear.id, name: 'الفصل الأول', order: 1, startDate: d('2025-09-01'), endDate: d('2026-01-20'), weight: 50 } }),
    prisma.term.create({ data: { yearId: prevYear.id, name: 'الفصل الثاني', order: 2, startDate: d('2026-02-01'), endDate: d('2026-06-15'), weight: 50 } }),
  ]);
  const year = await prisma.academicYear.create({ data: { name: '2026-2027', startDate: d('2026-09-01'), endDate: d('2027-06-15'), isCurrent: true } });
  const term1 = await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الأول', order: 1, startDate: d('2026-09-01'), endDate: d('2027-01-20'), weight: 50, isCurrent: true } });
  await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الثاني', order: 2, startDate: d('2027-02-01'), endDate: d('2027-06-15'), weight: 50 } });

  // ------------------------------------------------------------ الأساتذة
  const teachers: { id: string; userId: string; code: string; load: number }[] = [];
  let tn = 1;
  for (const [code, count] of TEACHER_PLAN) {
    for (let i = 0; i < count; i++) {
      const female = rand() < 0.5;
      const name = `${female ? 'أ. ' + pick(FEMALE) : 'أ. ' + pick(MALE)} ${pick(FAMILY)}`;
      const u = await prisma.user.create({ data: { username: `teacher${tn}`, fullName: name, role: 'TEACHER', passwordHash: hash, phone: `+9639${between(30000000, 99999999)}` } });
      const t = await prisma.teacher.create({ data: { userId: u.id, employeeNumber: `T-${String(tn).padStart(3, '0')}`, specialization: SPEC[code], qualification: pick(['إجازة جامعية', 'دبلوم تأهيل تربوي', 'ماجستير']), hireDate: d(`20${between(10, 24)}-09-01`) } });
      teachers.push({ id: t.id, userId: u.id, code, load: 0 });
      // المواد المعتمدة للمعلم (أستاذ التربية الفنية يدرّس الموسيقى أيضاً)
      const codes = code === 'ART' ? ['ART', 'MUS'] : [code];
      for (const c of codes) {
        const sid = subjects.find((s) => s.code === c)?.id;
        if (sid) await prisma.teacherSubject.create({ data: { teacherId: t.id, subjectId: sid } });
      }
      tn++;
    }
  }
  // العدد المطلوب من المعلمين لكل مادة (بعض المواد أقل من المطلوب لإظهار النقص)
  for (const [code, count] of TEACHER_PLAN) {
    const required = code === 'EN' || code === 'SCI' ? count + 1 : count;
    await prisma.subject.updateMany({ where: { code }, data: { requiredTeachers: required } });
  }
  const teacherFor = (code: string, periods: number) => {
    const effective = code === 'MUS' ? 'ART' : code;
    const pool = teachers.filter((t) => t.code === effective).sort((a, b) => a.load - b.load);
    const t = pool[0];
    t.load += periods;
    return t;
  };

  // ------------------------------------------------------------ الشعب (السنة الحالية والسابقة)
  const sections: { id: string; grade: number; name: string; ss: { id: string; code: string; weekly: number; teacherId: string; teacherUserId: string }[] }[] = [];
  // عدد الشعب حسب التوزيع المعتمد لكل صف (الأول والثاني 4 شعب، وبقية الصفوف شعبتان)
  const namesFor = (n: number) => SECTION_LETTERS.slice(0, n);
  for (const lvl of levels) {
    for (const [i, name] of namesFor(lvl.defaultSections).entries()) {
      const homeroom = undefined as string | undefined;
      const sec = await prisma.section.create({ data: { yearId: year.id, gradeLevelId: lvl.id, name, capacity: 30, room: `${lvl.number}0${i + 1}`, homeroomTeacherId: homeroom } });
      const ssList: (typeof sections)[number]['ss'] = [];
      for (const gs of lvl.subjects) {
        const ss = await prisma.sectionSubject.create({ data: { sectionId: sec.id, subjectId: gs.subjectId, weeklyPeriods: gs.weeklyPeriods, coefficient: gs.coefficient } });
        const code = subjects.find((s) => s.id === gs.subjectId)!.code;
        const t = teacherFor(code, gs.weeklyPeriods);
        await prisma.teachingAssignment.create({ data: { teacherId: t.id, sectionSubjectId: ss.id } });
        ssList.push({ id: ss.id, code, weekly: gs.weeklyPeriods, teacherId: t.id, teacherUserId: t.userId });
      }
      // مربي الصف: أستاذ اللغة العربية للشعبة
      const ar = ssList.find((s) => s.code === 'AR');
      if (ar) await prisma.section.update({ where: { id: sec.id }, data: { homeroomTeacherId: ar.teacherId } });
      sections.push({ id: sec.id, grade: lvl.number, name, ss: ssList });
    }
  }
  const prevSections = new Map<string, { id: string; ss: { id: string; code: string }[] }>();
  for (const lvl of levels.filter((l) => l.number <= 11)) {
    for (const name of namesFor(lvl.defaultSections)) {
      const sec = await prisma.section.create({ data: { yearId: prevYear.id, gradeLevelId: lvl.id, name, capacity: 30 } });
      const ssList: { id: string; code: string }[] = [];
      for (const gs of lvl.subjects) {
        const ss = await prisma.sectionSubject.create({ data: { sectionId: sec.id, subjectId: gs.subjectId, weeklyPeriods: gs.weeklyPeriods, coefficient: gs.coefficient } });
        ssList.push({ id: ss.id, code: subjects.find((s) => s.id === gs.subjectId)!.code });
      }
      prevSections.set(`${lvl.number}-${name}`, { id: sec.id, ss: ssList });
    }
  }

  // ------------------------------------------------------------ الجدول المدرسي (خوارزمية جشعة بلا تعارضات)
  const days = [0, 1, 2, 3, 4];
  const periods = [1, 2, 3, 4, 5, 6, 7];
  const teacherBusy = new Set<string>();
  const entries: { yearId: string; sectionId: string; sectionSubjectId: string; teacherId: string; day: number; periodNo: number }[] = [];
  const sectionBusy = new Map<string, Set<string>>();
  const perDay = new Map<string, number>();
  const pending: { sec: (typeof sections)[number]; n: (typeof sections)[number]['ss'][number] }[] = [];
  const place = (sec: (typeof sections)[number], n: (typeof sections)[number]['ss'][number], maxPerDay: number) => {
    const busy = sectionBusy.get(sec.id) ?? new Set<string>();
    sectionBusy.set(sec.id, busy);
    const slots = days.flatMap((dd) => periods.map((p) => [dd, p] as const)).sort(() => rand() - 0.5);
    const slot = slots.find(([dd, p]) => !busy.has(`${dd}-${p}`) && !teacherBusy.has(`${n.teacherId}-${dd}-${p}`) && (perDay.get(`${n.id}-${dd}`) ?? 0) < maxPerDay);
    if (!slot) return false;
    const [dd, p] = slot;
    busy.add(`${dd}-${p}`);
    teacherBusy.add(`${n.teacherId}-${dd}-${p}`);
    perDay.set(`${n.id}-${dd}`, (perDay.get(`${n.id}-${dd}`) ?? 0) + 1);
    entries.push({ yearId: year.id, sectionId: sec.id, sectionSubjectId: n.id, teacherId: n.teacherId, day: dd, periodNo: p });
    return true;
  };
  // الجولة الأولى: حصتان كحد أقصى للمادة في اليوم
  for (const sec of sections) {
    const needs = sec.ss.flatMap((s) => Array.from({ length: s.weekly }, () => s)).sort(() => rand() - 0.5).sort((a, b) => b.weekly - a.weekly);
    for (const n of needs) if (!place(sec, n, 2)) pending.push({ sec, n });
  }
  // الجولة الثانية: ما تبقى يُوزَّع بثلاث حصص كحد أقصى في اليوم، ثم بأي خانة حرة
  for (const limit of [3, 7]) {
    for (let i = pending.length - 1; i >= 0; i--) if (place(pending[i].sec, pending[i].n, limit)) pending.splice(i, 1);
  }
  // الجولة الثالثة: تبديل حصة قائمة في الشعبة لتحرير وقت المعلم المشغول
  for (let i = pending.length - 1; i >= 0; i--) {
    const { sec, n } = pending[i];
    const busy = sectionBusy.get(sec.id)!;
    const free = days.flatMap((dd) => periods.map((p) => [dd, p] as const)).filter(([dd, p]) => !busy.has(`${dd}-${p}`));
    let done = false;
    for (const [fd, fp] of free) {
      // خانة حرة للشعبة لكن المعلم n مشغول فيها: ابحث عن حصة أخرى للشعبة يستطيع معلمها الانتقال إلى الخانة الحرة، ويكون n متاحاً مكانها
      for (const e of entries.filter((x) => x.sectionId === sec.id)) {
        if (teacherBusy.has(`${e.teacherId}-${fd}-${fp}`) || teacherBusy.has(`${n.teacherId}-${e.day}-${e.periodNo}`)) continue;
        teacherBusy.delete(`${e.teacherId}-${e.day}-${e.periodNo}`);
        teacherBusy.add(`${e.teacherId}-${fd}-${fp}`);
        busy.add(`${fd}-${fp}`);
        teacherBusy.add(`${n.teacherId}-${e.day}-${e.periodNo}`);
        entries.push({ yearId: year.id, sectionId: sec.id, sectionSubjectId: n.id, teacherId: n.teacherId, day: e.day, periodNo: e.periodNo });
        e.day = fd;
        e.periodNo = fp;
        done = true;
        break;
      }
      if (done) break;
    }
    if (done) pending.splice(i, 1);
  }
  if (pending.length) console.warn(`⚠ تعذر وضع ${pending.length} حصة في الجدول دون تعارض`);
  await prisma.timetableEntry.createMany({ data: entries });

  // ------------------------------------------------------------ العائلات والطلاب وأولياء الأمور
  const sectionCount = new Map<string, number>();
  const students: { id: string; sectionId: string; grade: number; ability: number; sectionName: string }[] = [];
  let pn = 1;
  let sn = 1;
  while (students.length < 470) {
    const family = pick(FAMILY);
    const fatherName = pick(MALE);
    const motherName = `${pick(FEMALE)} ${pick(FAMILY)}`;
    const kids = pn === 1 ? 2 : rand() < 0.5 ? 1 : rand() < 0.7 ? 2 : 3;
    const fatherUser = await prisma.user.create({ data: { username: `parent${pn}`, fullName: `${fatherName} ${family}`, role: 'PARENT', passwordHash: hash, phone: `+9639${between(30000000, 99999999)}` } });
    const father = await prisma.guardian.create({ data: { userId: fatherUser.id, occupation: pick(['مهندس', 'طبيب', 'تاجر', 'موظف', 'معلم', 'محامي', 'صيدلاني', 'أعمال حرة']), address: pick(['المزة', 'كفرسوسة', 'المالكي', 'أبو رمانة', 'الميدان', 'باب توما', 'دمر']) } });
    pn++;
    let mother: { id: string } | null = null;
    if (rand() < 0.25) {
      const mu = await prisma.user.create({ data: { username: `parent${pn}`, fullName: motherName, role: 'PARENT', passwordHash: hash, phone: `+9639${between(30000000, 99999999)}` } });
      mother = await prisma.guardian.create({ data: { userId: mu.id } });
      pn++;
    }
    const grades = new Set<number>();
    while (grades.size < kids) grades.add(between(1, 12));
    for (const g of grades) {
      const female = rand() < 0.5;
      const first = female ? pick(FEMALE) : pick(MALE);
      const candidates = sections.filter((s) => s.grade === g && (sectionCount.get(s.id) ?? 0) < 26).sort((a, b) => (sectionCount.get(a.id) ?? 0) - (sectionCount.get(b.id) ?? 0));
      if (!candidates.length) continue;
      const sec = candidates[0];
      sectionCount.set(sec.id, (sectionCount.get(sec.id) ?? 0) + 1);
      const birthYear = 2026 - 6 - g + 1;
      const st = await prisma.student.create({
        data: {
          studentNumber: `2026${String(sn++).padStart(4, '0')}`,
          firstName: first,
          fatherName,
          lastName: family,
          motherName,
          fullName: `${first} ${fatherName} ${family}`,
          gender: female ? 'FEMALE' : 'MALE',
          birthDate: d(`${birthYear}-${String(between(1, 12)).padStart(2, '0')}-${String(between(1, 28)).padStart(2, '0')}`),
          birthPlace: 'دمشق',
          nationality: 'سوري',
          enrollmentDate: d('2026-09-01'),
          address: 'دمشق',
          healthNotes: rand() < 0.05 ? 'حساسية من الفول السوداني' : null,
          guardians: { create: [{ guardianId: father.id, relation: 'الأب', isPrimary: true }, ...(mother ? [{ guardianId: mother.id, relation: 'الأم' }] : [])] },
          enrollments: { create: { yearId: year.id, sectionId: sec.id } },
        },
      });
      const prev = prevSections.get(`${g - 1}-${sec.name}`);
      if (prev) await prisma.enrollment.create({ data: { studentId: st.id, yearId: prevYear.id, sectionId: prev.id } });
      students.push({ id: st.id, sectionId: sec.id, grade: g, ability: 0.45 + rand() * 0.53, sectionName: sec.name });
    }
  }
  // طالب مؤرشف كمثال
  await prisma.student.update({ where: { id: students[students.length - 1].id }, data: { status: 'TRANSFERRED', archivedAt: new Date(), archiveReason: 'انتقل إلى مدرسة أخرى (مثال تجريبي)' } });

  const scoreFor = (ability: number, max: number) => {
    const v = Math.max(0, Math.min(1, ability + (rand() - 0.5) * 0.25));
    return Math.round(v * max * 2) / 2;
  };

  // ------------------------------------------------------------ علامات السنة السابقة (معتمدة ومؤرشفة)
  for (const [key, prev] of prevSections) {
    const [g, name] = key.split('-');
    const kids = students.filter((s) => s.grade === Number(g) + 1 && s.sectionName === name);
    for (const ss of prev.ss) {
      for (const t of prevTerms) {
        const a = await prisma.assessment.create({
          data: { sectionSubjectId: ss.id, termId: t.id, title: `امتحان ${t.name}`, type: 'FINAL', maxScore: 100, weight: 100, date: t.endDate, status: 'APPROVED', approvedAt: t.endDate, approvedById: admin.id, submittedAt: t.endDate },
        });
        await prisma.score.createMany({ data: kids.map((k) => ({ assessmentId: a.id, studentId: k.id, value: scoreFor(k.ability, 100) })) });
      }
    }
  }
  await prisma.academicYear.update({ where: { id: prevYear.id }, data: { status: 'ARCHIVED' } });

  // ------------------------------------------------------------ تقييمات الفصل الحالي
  const plan: { title: string; type: AssessmentType; max: number; weight: number; date: string }[] = [
    { title: 'اختبار قصير 1', type: 'QUIZ', max: 20, weight: 15, date: '2026-10-08' },
    { title: 'تقييم شفهي', type: 'ORAL', max: 10, weight: 10, date: '2026-10-29' },
    { title: 'مشاركة صفية', type: 'PARTICIPATION', max: 10, weight: 10, date: '2026-11-12' },
    { title: 'المذاكرة النصفية', type: 'MIDTERM', max: 100, weight: 30, date: '2026-12-01' },
  ];
  for (const sec of sections) {
    const kids = students.filter((s) => s.sectionId === sec.id);
    for (const ss of sec.ss) {
      for (let i = 0; i < plan.length; i++) {
        const p = plan[i];
        let status: AssessmentStatus = 'APPROVED';
        if (i === 3) status = rand() < 0.4 ? 'APPROVED' : rand() < 0.6 ? 'SUBMITTED' : 'DRAFT';
        const a = await prisma.assessment.create({
          data: {
            sectionSubjectId: ss.id, termId: term1.id, teacherId: ss.teacherId, title: p.title, type: p.type, maxScore: p.max, weight: p.weight, date: d(p.date), status,
            submittedAt: status !== 'DRAFT' ? d(p.date) : null,
            approvedAt: status === 'APPROVED' ? d(p.date) : null,
            approvedById: status === 'APPROVED' ? admin.id : null,
          },
        });
        const partial = status === 'DRAFT' && rand() < 0.5;
        await prisma.score.createMany({
          data: kids
            .filter(() => !partial || rand() < 0.6)
            .map((k) => {
              const absent = rand() < 0.02;
              return { assessmentId: a.id, studentId: k.id, absent, value: absent ? null : scoreFor(k.ability, p.max) };
            }),
        });
      }
    }
  }

  // ------------------------------------------------------------ الحضور والغياب (آخر أسبوعين)
  const today = d(new Date().toISOString().slice(0, 10));
  const schoolDays: Date[] = [];
  for (let i = 1; schoolDays.length < 10 && i < 30; i++) {
    const dt = new Date(today.getTime() - i * 86400000);
    if (days.includes(dt.getUTCDay())) schoolDays.push(dt);
  }
  for (const sec of sections) {
    const kids = students.filter((s) => s.sectionId === sec.id);
    for (const dt of schoolDays) {
      for (const periodNo of [1, 2]) {
        const entry = entries.find((e) => e.sectionId === sec.id && e.day === dt.getUTCDay() && e.periodNo === periodNo);
        const teacherUser = entry ? sec.ss.find((s) => s.id === entry.sectionSubjectId)?.teacherUserId : undefined;
        const session = await prisma.attendanceSession.create({ data: { sectionId: sec.id, date: dt, periodNo, sectionSubjectId: entry?.sectionSubjectId, takenById: teacherUser ?? admin.id } });
        await prisma.attendanceRecord.createMany({
          data: kids.map((k) => {
            const r = rand();
            const status: AttendanceStatus = r < 0.05 ? 'ABSENT' : r < 0.08 ? 'LATE' : r < 0.095 ? 'EXCUSED' : 'PRESENT';
            return { sessionId: session.id, studentId: k.id, status };
          }),
        });
      }
    }
  }

  // ------------------------------------------------------------ الواجبات
  const hwTitles: Record<string, string[]> = {
    AR: ['حل تمارين درس القراءة', 'كتابة موضوع تعبير', 'حفظ قصيدة'],
    MATH: ['حل تمارين الصفحة 45', 'مسائل الكسور', 'ورقة عمل المعادلات'],
    EN: ['Workbook page 20', 'Write a short paragraph', 'Vocabulary list unit 4'],
    SCI: ['بحث عن دورة الماء', 'رسم الخلية', 'تجربة منزلية بسيطة'],
    PHY: ['مسائل الحركة', 'تقرير تجربة النواس'],
  };
  for (const sec of sections) {
    const kids = students.filter((s) => s.sectionId === sec.id);
    for (const ss of sec.ss.filter((s) => hwTitles[s.code])) {
      const past = await prisma.homework.create({ data: { sectionSubjectId: ss.id, teacherId: ss.teacherId, title: pick(hwTitles[ss.code]), description: 'يرجى إنجاز الواجب في الدفتر وإحضاره في الحصة القادمة.', assignedAt: d('2026-11-20'), dueDate: d('2026-11-26') } });
      await prisma.homeworkStatus.createMany({
        data: kids.map((k) => {
          const r = rand();
          return { homeworkId: past.id, studentId: k.id, status: r < 0.8 ? 'SUBMITTED' : r < 0.9 ? 'LATE' : 'MISSING' };
        }),
      });
      await prisma.homework.create({ data: { sectionSubjectId: ss.id, teacherId: ss.teacherId, title: pick(hwTitles[ss.code]), description: 'واجب للأسبوع الحالي.', assignedAt: d('2026-12-03'), dueDate: new Date(today.getTime() + between(2, 8) * 86400000 + 12 * 3600000) } });
    }
  }

  // ------------------------------------------------------------ الملاحظات
  const noteTexts: [NoteCategory, string, boolean][] = [
    ['POSITIVE', 'مشاركة متميزة في الحصة واهتمام واضح بالمادة.', true],
    ['ACADEMIC', 'يحتاج إلى مزيد من التدريب على المسائل الكلامية.', true],
    ['BEHAVIOR', 'يكثر الحديث أثناء الشرح، تم تنبيهه.', true],
    ['GENERAL', 'تأخر في إحضار الأدوات المدرسية.', false],
    ['POSITIVE', 'تحسن ملحوظ في مستوى الكتابة.', true],
    ['HEALTH', 'شعر بتوعك خلال الحصة الثالثة وتم إبلاغ الإدارة.', true],
  ];
  for (let i = 0; i < 140; i++) {
    const st = pick(students);
    const sec = sections.find((s) => s.id === st.sectionId)!;
    const ss = pick(sec.ss);
    const [category, content, visibleToParent] = pick(noteTexts);
    await prisma.studentNote.create({ data: { studentId: st.id, authorId: ss.teacherUserId, category, content, visibleToParent, createdAt: new Date(today.getTime() - between(1, 40) * 86400000) } });
  }

  // ------------------------------------------------------------ الإعلانات والرسائل والإشعارات
  await prisma.announcement.createMany({
    data: [
      { title: 'مرحباً بكم في منصة حرف التعليمية', body: 'يسرنا إطلاق المنصة الإلكترونية لمتابعة العلامات والحضور والواجبات. لأي استفسار يرجى التواصل مع الإدارة عبر قسم الرسائل.', audience: 'ALL', pinned: true, authorId: admin.id },
      { title: 'اجتماع أولياء الأمور', body: 'يعقد اجتماع أولياء الأمور يوم الخميس القادم الساعة 12:30 في قاعة الاجتماعات.', audience: 'PARENTS', authorId: admin.id },
      { title: 'تسليم علامات المذاكرة النصفية', body: 'يرجى من جميع الأساتذة إدخال علامات المذاكرة النصفية وإرسالها للاعتماد قبل نهاية الأسبوع.', audience: 'TEACHERS', authorId: admin.id },
      { title: 'عطلة رسمية', body: 'تتوقف الدروس يوم الأحد القادم بمناسبة العطلة الرسمية.', audience: 'ALL', authorId: admin.id },
    ],
  });
  const firstSecond = sections.find((s) => s.grade === 2 && s.name === 'أ')!;
  await prisma.announcement.create({ data: { title: 'رحلة علمية', body: 'رحلة علمية لطلاب الصف الثاني إلى المتحف الوطني الأسبوع القادم.', audience: 'GRADE', gradeLevelId: levels[1].id, authorId: admin.id } });
  await prisma.announcement.create({ data: { title: 'مسابقة الرياضيات', body: 'مسابقة رياضيات داخل الشعبة يوم الثلاثاء.', audience: 'SECTION', sectionId: firstSecond.id, authorId: firstSecond.ss.find((s) => s.code === 'MATH')!.teacherUserId } });

  // محادثة بين ولي الأمر الأول وأستاذ أحد أبنائه
  const p1 = await prisma.user.findUniqueOrThrow({ where: { username: 'parent1' }, include: { guardian: { include: { students: true } } } });
  const kid = students.find((s) => s.id === p1.guardian!.students[0].studentId)!;
  const kidSec = sections.find((s) => s.id === kid.sectionId)!;
  const tUser = kidSec.ss.find((s) => s.code === 'MATH')!.teacherUserId;
  await prisma.conversation.create({
    data: {
      subject: 'استفسار عن مستوى الرياضيات',
      studentId: kid.id,
      participants: { create: [{ userId: p1.id, lastReadAt: new Date() }, { userId: tUser }] },
      messages: {
        create: [
          { senderId: p1.id, body: 'مرحباً أستاذ، أرجو إعلامي بمستوى ابني في مادة الرياضيات وكيف يمكنني مساعدته في المنزل.', createdAt: new Date(Date.now() - 2 * 86400000) },
          { senderId: tUser, body: 'أهلاً بك، مستواه جيد عموماً لكنه يحتاج تدريباً إضافياً على المسائل الكلامية. أنصح بحل تمرينين يومياً.', createdAt: new Date(Date.now() - 86400000) },
        ],
      },
    },
  });
  const t1 = await prisma.user.findUniqueOrThrow({ where: { username: 'teacher1' } });
  await prisma.conversation.create({
    data: {
      subject: 'جدول المراقبة للامتحانات',
      participants: { create: [{ userId: admin.id, lastReadAt: new Date() }, { userId: t1.id }] },
      messages: { create: [{ senderId: admin.id, body: 'يرجى الاطلاع على جدول المراقبة المرفق لاحقاً وتأكيد مواعيدك.' }] },
    },
  });
  await prisma.notification.createMany({
    data: [
      { userId: p1.id, type: 'ANNOUNCEMENT', title: 'إعلان: اجتماع أولياء الأمور', link: '/announcements' },
      { userId: t1.id, type: 'MESSAGE', title: 'رسالة جديدة من الإدارة', body: 'جدول المراقبة للامتحانات', link: '/messages' },
    ],
  });

  console.log(`✔ تم: ${students.length} طالباً، ${teachers.length} أستاذاً، ${pn - 1} حساب ولي أمر، ${sections.length} شعبة، ${entries.length} حصة في الجدول`);
  console.log(`  كلمة المرور لجميع الحسابات التجريبية: ${DEMO_PASSWORD}  (admin / teacher1 / parent1)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
