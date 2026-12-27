import type { Prisma } from '@prisma/client';

/** المستوى، ومعه رقم المجموعة إن وُجدت أكثر من مجموعة قديمة للمستوى نفسه */
export const groupName = (s: { name: string; gradeLevel: { name: string } }) => (s.name ? `${s.gradeLevel.name} — مجموعة ${s.name}` : s.gradeLevel.name);

/** الحصص الأسبوعية الابتدائية لمواد المناهج؛ تعدّلها الإدارة من خطة المواد */
const PERIODS: Record<string, [weekly: number, coefficient: number]> = {
  AR: [5, 2], MATH: [5, 2], EN: [3, 1], SCI: [3, 1], SOC: [2, 1], IT: [1, 1], ETH: [1, 1], ART: [1, 1], FIN: [1, 1], QURAN: [3, 1],
};

/** العمر في السنة الدراسية: فرق السنوات، فلا يفترق أبناء العام الواحد */
export const schoolAge = (birthDate: Date, yearStart: Date) => yearStart.getUTCFullYear() - birthDate.getUTCFullYear();

/** يطابق مستويات الإدارة مع مستويات المناهج: الاسم والترتيب والمرحلة، وينشئ الناقص بمواد منهجه */
export async function syncLevels(tx: Prisma.TransactionClient) {
  const levels = await tx.learningLevel.findMany({ orderBy: { order: 'asc' }, include: { stage: true, gradeLevel: true, units: { select: { curriculum: { select: { subject: { select: { id: true, code: true } } } } } } } });
  // الترتيب فريد: قيم سالبة مؤقتة لتجنب التعارض عند تبديل مستويين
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

/** لكل مستوى مجموعة طلاب واحدة في السنة: تُنشأ تلقائياً بمواد خطته، فلا شعب تديرها الإدارة */
export async function ensureLevelGroups(tx: Prisma.TransactionClient, yearId: string) {
  const missing = await tx.gradeLevel.findMany({ where: { sections: { none: { yearId } } }, include: { subjects: true } });
  for (const g of missing) {
    await tx.section.create({
      data: { yearId, gradeLevelId: g.id, subjects: { create: g.subjects.map((s) => ({ subjectId: s.subjectId, weeklyPeriods: s.weeklyPeriods, coefficient: s.coefficient })) } },
    });
  }
  return missing.length;
}

/** بعد تعديل المراحل أو المستويات: مزامنة ثم مجموعات السنوات المفتوحة */
export async function syncLevelsAndGroups(tx: Prisma.TransactionClient) {
  await syncLevels(tx);
  for (const y of await tx.academicYear.findMany({ where: { status: { not: 'ARCHIVED' } }, select: { id: true } })) await ensureLevelGroups(tx, y.id);
}
