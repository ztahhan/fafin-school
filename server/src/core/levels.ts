import type { Prisma } from '@prisma/client';

/** الصف والشعبة: «الصف الأول — الشعبة الصباحية» أو «الصف الأول — شعبة أ». بلا اسم: الصف وحده */
export const sectionLabel = (name: string) => (name.startsWith('ال') ? `الشعبة ${name}` : `شعبة ${name}`);
export const groupName = (s: { name: string; gradeLevel: { name: string } }) => (s.name ? `${s.gradeLevel.name} — ${sectionLabel(s.name)}` : s.gradeLevel.name);

/** الشعبتان الابتدائيتان لكل صف جديد. الوقت والسعة والأيام تعدّلها الإدارة */
export const DEFAULT_SECTIONS = [
  { name: 'الصباحية', shift: 'MORNING', startTime: '10:00', capacity: 6 },
  { name: 'المسائية', shift: 'EVENING', startTime: '15:00', capacity: 6 },
] as const;

/** الحصص الأسبوعية الابتدائية لمواد المناهج؛ تعدّلها الإدارة من خطة المواد */
const PERIODS: Record<string, [weekly: number, coefficient: number]> = {
  AR: [5, 2], MATH: [5, 2], EN: [3, 1], SCI: [3, 1], SOC: [2, 1], IT: [1, 1], ETH: [1, 1], ART: [1, 1], FIN: [1, 1], QURAN: [3, 1],
};

/** العمر في السنة الدراسية: فرق السنوات، فلا يفترق أبناء العام الواحد */
export const schoolAge = (birthDate: Date, yearStart: Date) => yearStart.getUTCFullYear() - birthDate.getUTCFullYear();

/** يطابق مستويات الإدارة مع مستويات المناهج: الاسم والترتيب والمرحلة، وينشئ الناقص بمواد منهجه */
export async function syncLevels(tx: Prisma.TransactionClient) {
  const levels = await tx.learningLevel.findMany({ orderBy: { order: 'asc' }, include: { stage: true, gradeLevel: true, units: { select: { curriculum: { select: { subject: { select: { id: true, code: true } } } } } } } });
  // الترتيب فريد: قيم سالبة مؤقتة لتجنب التعارض عند تبديل صفين
  for (const l of levels) if (l.gradeLevel && l.gradeLevel.number !== l.order) await tx.gradeLevel.update({ where: { id: l.gradeLevel.id }, data: { number: -l.order } });
  for (const l of levels) {
    const data = { number: l.order, name: l.name, stage: l.stage.code };
    if (l.gradeLevel) {
      await tx.gradeLevel.update({ where: { id: l.gradeLevel.id }, data });
      continue;
    }
    const subjects = new Map(l.units.map((u) => [u.curriculum.subject.id, u.curriculum.subject.code]));
    await tx.gradeLevel.create({
      data: { ...data, learningLevelId: l.id, subjects: { create: [...subjects].map(([subjectId, code]) => ({ subjectId, weeklyPeriods: PERIODS[code]?.[0] ?? 2, coefficient: PERIODS[code]?.[1] ?? 1 })) } },
    });
  }
}

/** صف بلا شعب في السنة يأخذ شعب آخر سنة له بأوقاتها وسعتها، وإن كان جديداً فشعبتين صباحية ومسائية */
export async function ensureLevelGroups(tx: Prisma.TransactionClient, yearId: string) {
  const missing = await tx.gradeLevel.findMany({ where: { sections: { none: { yearId } } }, include: { subjects: true, sections: { where: { isActive: true }, orderBy: { year: { startDate: 'desc' } } } } });
  for (const g of missing) {
    const last = g.sections.filter((s) => s.yearId === g.sections[0].yearId);
    const from = last.length ? last.map((s) => ({ name: s.name, shift: s.shift, startTime: s.startTime, capacity: s.capacity, weekdays: s.weekdays, room: s.room })) : DEFAULT_SECTIONS;
    for (const s of from) await tx.section.create({ data: { ...s, yearId, gradeLevelId: g.id, subjects: { create: planOf(g.subjects) } } });
  }
  return missing.length;
}
export const planOf = (subjects: { subjectId: string; weeklyPeriods: number; coefficient: number }[]) => subjects.map((s) => ({ subjectId: s.subjectId, weeklyPeriods: s.weeklyPeriods, coefficient: s.coefficient }));

/** بعد تعديل المراحل أو الصفوف: مزامنة ثم مجموعات السنوات المفتوحة */
export async function syncLevelsAndGroups(tx: Prisma.TransactionClient) {
  await syncLevels(tx);
  for (const y of await tx.academicYear.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { id: true } })) await ensureLevelGroups(tx, y.id);
}
