import type { Prisma } from '@prisma/client';
import { DEFAULT_SECTIONS, ensureLevelGroups, planOf, syncLevels } from './levels';

type Tx = Prisma.TransactionClient;
/** يُكتب مرة واحدة في سجل العمليات، فلا تعود القيم الابتدائية بعد أن تعدّلها الإدارة */
export const LAUNCHED = 'STAGE_LAUNCHED';

const STAGE = { code: 'DEVELOPMENT', name: 'مرحلة بناء', minAge: 6, maxAge: 9 };
const GRADES = [
  { age: 6, name: 'الصف الأول' },
  { age: 7, name: 'الصف الثاني' },
  { age: 8, name: 'الصف الثالث' },
  { age: 9, name: 'الصف الرابع' },
];
/** الحصص الأسبوعية الابتدائية، ومدة الحصة بالدقائق */
const PLAN = [
  { code: 'MATH', name: 'الرياضيات', weekly: 3, coefficient: 2 },
  { code: 'AR', name: 'اللغة العربية', weekly: 3, coefficient: 2 },
  { code: 'EN', name: 'اللغة الإنجليزية', weekly: 2, coefficient: 1 },
  { code: 'QURAN', name: 'القرآن الكريم', weekly: 2, coefficient: 1 },
];
const MINUTES = 45;
const SLOTS = [['10:00', '10:45'], ['10:50', '11:35'], ['11:40', '12:25'], ['12:30', '13:15'], ['15:00', '15:45'], ['15:50', '16:35'], ['16:40', '17:25'], ['17:30', '18:15']];
const WEEK_PRICE = 500, BUNDLE_PRICE = 1500;
const LINKS = {
  email: 'info@harfp.online', facebookUrl: 'https://www.facebook.com/profile.php?id=61597869371901', instagramUrl: 'https://www.instagram.com/harf.platform/',
  youtubeUrl: 'https://www.youtube.com/@harf.platform', tiktokUrl: 'https://www.tiktok.com/@harf.platform', whatsapp: '+40771060949', slogan: 'حرف... لكل طفل موهبة تستحق أن تنمو',
};

/**
 * تجهيز مرحلة الإطلاق: أربعة صفوف لأعمار 6–9، بشعبتين وخطة مواد وأوقات وأسعار.
 * لا يحذف طالباً ولا تسجيلاً ولا سجلاً، ولا يغيّر معرّفاً: يعيد تسمية المستويات القائمة ويضيف الناقص.
 * القيم نقطة بداية تعدّلها الإدارة، ولذلك يعمل مرة واحدة
 */
export async function launchStage(tx: Tx) {
  if (await tx.auditLog.count({ where: { action: LAUNCHED } })) return null;
  const stage = await tx.ageStage.findUnique({ where: { code: STAGE.code } });
  if (!stage) throw new Error('لا توجد مراحل تعليمية — شغّل seed-curriculum أولاً');
  await tx.ageStage.update({ where: { id: stage.id }, data: { name: STAGE.name, minAge: STAGE.minAge, maxAge: STAGE.maxAge } });
  await tx.ageStage.updateMany({ where: { code: 'FOUNDATION', maxAge: { gte: STAGE.minAge } }, data: { maxAge: STAGE.minAge - 1 } });

  const levels = await tx.learningLevel.findMany({ orderBy: { order: 'asc' } });
  const mine: string[] = [];
  for (const g of GRADES) {
    const l = levels.find((x) => x.age === g.age);
    if (!l) throw new Error(`لا مستوى لعمر ${g.age}`);
    await tx.learningLevel.update({ where: { id: l.id }, data: { name: g.name, stageId: stage.id, isActive: true, isOpen: true } });
    mine.push(l.id);
  }
  // بقية الأعمار تبقى بطلابها ومحتواها، ولا تُعرض للتسجيل حتى تفتحها الإدارة
  await tx.learningLevel.updateMany({ where: { id: { notIn: mine } }, data: { isOpen: false } });
  await syncLevels(tx);

  for (const p of PLAN) await tx.subject.upsert({ where: { code: p.code }, update: {}, create: { code: p.code, name: p.name } });
  const subjects = await tx.subject.findMany({ where: { code: { in: PLAN.map((p) => p.code) } } }), idOf = (code: string) => subjects.find((s) => s.code === code)!.id;
  const plan = PLAN.map((p) => ({ subjectId: idOf(p.code), weeklyPeriods: p.weekly, coefficient: p.coefficient, minutes: MINUTES }));
  const grades = await tx.gradeLevel.findMany({ where: { learningLevelId: { in: mine } }, orderBy: { number: 'asc' }, include: { subjects: { include: { subject: { select: { code: true } } } } } });
  const before = grades.map((g) => ({ grade: g.name, plan: g.subjects.map((s) => `${s.subject.code}:${s.weeklyPeriods}`).join(' ') }));
  for (const g of grades) {
    await tx.gradeSubject.deleteMany({ where: { gradeLevelId: g.id, subjectId: { notIn: plan.map((p) => p.subjectId) } } });
    for (const p of plan) await tx.gradeSubject.upsert({ where: { gradeLevelId_subjectId: { gradeLevelId: g.id, subjectId: p.subjectId } }, update: p, create: { ...p, gradeLevelId: g.id } });
  }

  const years = await tx.academicYear.findMany({ where: { status: { not: 'ARCHIVED' } } });
  for (const y of years) {
    await ensureLevelGroups(tx, y.id);
    for (const g of grades) {
      const [morning] = DEFAULT_SECTIONS;
      const rows = await tx.section.findMany({ where: { yearId: y.id, gradeLevelId: g.id }, orderBy: [{ name: 'asc' }], include: { _count: { select: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } });
      const plain = rows.find((s) => !s.name);
      // مجموعة الصف القائمة تصبح الشعبة الصباحية بطلابها وسجلاتها
      if (plain && !rows.some((s) => s.name === morning.name)) await tx.section.update({ where: { id: plain.id }, data: { ...morning, capacity: Math.max(morning.capacity, plain._count.enrollments) } });
      for (const d of DEFAULT_SECTIONS)
        if (!(await tx.section.count({ where: { yearId: y.id, gradeLevelId: g.id, name: d.name } }))) await tx.section.create({ data: { ...d, yearId: y.id, gradeLevelId: g.id, subjects: { create: planOf(plan) } } });
      for (const s of await tx.section.findMany({ where: { yearId: y.id, gradeLevelId: g.id }, include: { subjects: { include: { _count: { select: { assessments: true, homework: true, attendance: true, assignments: true, timetable: true, lessons: true, exams: true } } } } } })) {
        for (const p of planOf(plan)) await tx.sectionSubject.upsert({ where: { sectionId_subjectId: { sectionId: s.id, subjectId: p.subjectId } }, update: { weeklyPeriods: p.weeklyPeriods }, create: { sectionId: s.id, ...p } });
        const extra = s.subjects.filter((x) => !plan.some((p) => p.subjectId === x.subjectId) && Object.values(x._count).every((n) => !n));
        await tx.sectionSubject.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
      }
    }
  }

  await periods(tx);
  await prices(tx, idOf);
  await rewards(tx, idOf);
  const s = await tx.schoolSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  // ما كتبته الإدارة لا يُستبدل
  const empty = Object.fromEntries(Object.entries(LINKS).filter(([k]) => !s[k as keyof typeof s]));
  if (Object.keys(empty).length) await tx.schoolSettings.update({ where: { id: 1 }, data: empty });
  for (const [source, url] of [['YOUTUBE', LINKS.youtubeUrl], ['FACEBOOK', LINKS.facebookUrl], ['INSTAGRAM', LINKS.instagramUrl], ['TIKTOK', LINKS.tiktokUrl]]) await tx.libraryChannel.upsert({ where: { source }, update: {}, create: { source, url, externalId: source === 'YOUTUBE' ? YOUTUBE_ID : null } });
  await tx.auditLog.create({ data: { action: LAUNCHED, entity: 'AgeStage', entityId: stage.id, details: { grades: GRADES.map((g) => g.name), before } } });
  return { grades: grades.length, years: years.length };
}

/** رقم القناة الرسمية، تُقرأ به خلاصتها المفتوحة */
const YOUTUBE_ID = 'UCq_DL9rx2Y0gb1dJ35yGMbw';

/** الشارات والشهادات التي طلبتها الإدارة لبداية المرحلة. النصوص والشروط تُعدَّل من لوحة الإدارة */
async function rewards(tx: Tx, idOf: (code: string) => string) {
  const badge = { kind: 'BADGE', isActive: true };
  const badges = [
    { code: 'STAR_MATH', icon: 'abacus', category: 'LEARNING', rule: 'LESSONS_MASTERED', target: 5, subjectId: idOf('MATH'), nameAr: 'نجم الرياضيات', nameEn: 'Maths star', descriptionAr: 'أتقن خمسة دروس في الرياضيات', descriptionEn: 'Mastered five maths lessons' },
    { code: 'TOP_READER', icon: 'letter', category: 'LEARNING', rule: 'LESSONS_MASTERED', target: 5, subjectId: idOf('AR'), nameAr: 'قارئ متميز', nameEn: 'Outstanding reader', descriptionAr: 'أتقن خمسة دروس في اللغة العربية', descriptionEn: 'Mastered five Arabic lessons' },
    { code: 'HOMEWORK_HERO', icon: 'pencil', category: 'LEARNING', rule: 'HOMEWORK_DONE', target: 5, nameAr: 'بطل الواجبات', nameEn: 'Homework hero', descriptionAr: 'سلّم خمسة واجبات', descriptionEn: 'Handed in five assignments' },
    { code: 'ATTENDANCE_STAR', icon: 'calendar', category: 'PARTICIPATION', rule: 'LESSONS_ATTENDED', target: 20, nameAr: 'نجم الحضور', nameEn: 'Attendance star', descriptionAr: 'حضر عشرين حصة', descriptionEn: 'Attended twenty classes' },
    { code: 'WEEK_WIN', icon: 'star', category: 'PARTICIPATION', rule: 'MANUAL', target: 1, maxAwards: 60, nameAr: 'إنجاز الأسبوع', nameEn: 'Achievement of the week', descriptionAr: 'يمنحها المعلم لأجمل إنجاز في الأسبوع', descriptionEn: 'Given by the teacher for the best work of the week' },
    { code: 'BIG_PROGRESS', icon: 'rocket', category: 'LEARNING', rule: 'MANUAL', target: 1, maxAwards: 20, nameAr: 'تقدم ملحوظ', nameEn: 'Remarkable progress', descriptionAr: 'يمنحها المعلم لمن تحسّن تحسناً واضحاً', descriptionEn: 'Given by the teacher for clear improvement' },
  ];
  await tx.achievement.createMany({ data: badges.map((b, i) => ({ ...badge, ...b, sortOrder: i })), skipDuplicates: true });

  const certs = [
    { name: 'شهادة إتمام', title: 'شهادة إتمام', titleEn: 'Certificate of Completion', category: 'COURSE', body: 'تشهد منصة حرف التعليمية بأن {student} أتمّ {course} بنجاح.', bodyEn: 'Harf certifies that {student} has successfully completed {course}.' },
    { name: 'شهادة تميز', title: 'شهادة تميز', titleEn: 'Certificate of Excellence', category: 'SPECIAL', body: 'تقدّم منصة حرف التعليمية هذه الشهادة إلى {student} تقديراً لتميّزه في {course}.', bodyEn: 'Presented to {student} for excellence in {course}.' },
    { name: 'شهادة حضور', title: 'شهادة حضور', titleEn: 'Certificate of Attendance', category: 'COURSE', body: 'تقدّم منصة حرف التعليمية هذه الشهادة إلى {student} تقديراً لالتزامه بحضور {course}.', bodyEn: 'Presented to {student} for committed attendance in {course}.', rule: 'ATTENDANCE' as const, minAttendance: 90 },
    { name: 'شهادة إنجاز', title: 'شهادة إنجاز', titleEn: 'Certificate of Achievement', category: 'SKILL', body: 'تقدّم منصة حرف التعليمية هذه الشهادة إلى {student} تقديراً لإنجازه في {course}.', bodyEn: 'Presented to {student} for an achievement in {course}.' },
    { name: 'شهادة تفوق في مادة', title: 'شهادة تفوق', titleEn: 'Certificate of Subject Excellence', category: 'SKILL', body: 'تقدّم منصة حرف التعليمية هذه الشهادة إلى {student} تقديراً لتفوّقه في {course}.', bodyEn: 'Presented to {student} for outstanding results in {course}.', course: 'المادة', courseEn: 'the subject' },
    { name: 'شهادة مشاركة', title: 'شهادة مشاركة', titleEn: 'Certificate of Participation', category: 'SPECIAL', body: 'تشكر منصة حرف التعليمية {student} على مشاركته في {course}.', bodyEn: 'Harf thanks {student} for taking part in {course}.' },
  ];
  const have = (await tx.certificateTemplate.findMany({ select: { name: true } })).map((t) => t.name);
  await tx.certificateTemplate.createMany({ data: certs.filter((c) => !have.includes(c.name)).map((c) => ({ course: 'مرحلة بناء', courseEn: 'the Building stage', layout: 'PLAYFUL', usesDesign: true, ...c })) });
}

/** أوقات الفترتين. الأوقات القائمة لا تتغير إن كان في الجدول أو الحضور ما يستند إليها: يُضاف الناقص بعدها */
async function periods(tx: Tx) {
  const have = await tx.periodSlot.findMany({ orderBy: { number: 'asc' } });
  const used = (await tx.timetableEntry.count()) + (await tx.attendanceSession.count()) + (await tx.scheduledLesson.count({ where: { periodNo: { lt: 100 } } }));
  if (!used) {
    await tx.periodSlot.deleteMany({});
    await tx.periodSlot.createMany({ data: SLOTS.map(([startTime, endTime], i) => ({ number: i + 1, startTime, endTime })) });
    return;
  }
  let n = have.length ? have[have.length - 1].number : 0;
  for (const [startTime, endTime] of SLOTS) {
    if (have.some((p) => p.startTime < endTime && p.endTime > startTime) || n >= 12) continue;
    await tx.periodSlot.create({ data: { number: ++n, startTime, endTime } });
  }
}

async function prices(tx: Tx, idOf: (code: string) => string) {
  const fs = await tx.financeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  if (fs.currency !== 'USD') return;
  const base = { weeks: 1, months: 1, showOnSite: true };
  let order = 0;
  for (const p of PLAN) await tx.plan.create({ data: { ...base, kind: 'SUBJECT', name: `${p.name} — أسبوعي`, priceMinor: WEEK_PRICE, subjectIds: [idOf(p.code)], sortOrder: order++ } });
  await tx.plan.create({ data: { ...base, kind: 'BUNDLE', name: 'الباقة الكاملة — أسبوعي', description: 'المواد الأربع معاً', priceMinor: BUNDLE_PRICE, subjectIds: PLAN.map((p) => idOf(p.code)), sortOrder: order } });
  const sibling = { kind: 'SIBLING', isActive: true, showOnSite: true, stackable: true };
  await tx.discountRule.createMany({
    data: [
      { ...sibling, name: 'خصم الطفل الثاني', nameEn: 'Second child discount', percent: 10, siblingNo: 2, sortOrder: 0 },
      { ...sibling, name: 'خصم الطفل الثالث وما بعده', nameEn: 'Third child and more', percent: 15, siblingNo: 3, sortOrder: 1 },
      // عرضان جاهزان متوقفان: نسبتهما ومدتهما وإعلانهما قرار الإدارة
      { kind: 'OFFER', name: 'عرض الافتتاح', nameEn: 'Opening offer', percent: 50, startsOn: new Date('2027-01-20'), endsOn: new Date('2027-02-20'), firstInvoiceOnly: true, sortOrder: 2 },
      { kind: 'OFFER', name: 'عرض رأس السنة', nameEn: 'New Year offer', percent: 20, startsOn: new Date('2027-01-01'), endsOn: new Date('2027-01-19'), firstInvoiceOnly: true, sortOrder: 3 },
    ],
  });
}
