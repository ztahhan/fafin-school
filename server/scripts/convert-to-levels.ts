/**
 * ينقل البيانات مرة واحدة من الصفوف الاثني عشر والشعب إلى المستويات التسعة حسب العمر، ثم يحذف الصفوف القديمة.
 *  - الصف الأول عمره 6 سنوات فيقابل المستوى الثالث، وهكذا. من تجاوز 12 سنة يدخل آخر مستوى.
 *  - المواد والعلامات والحضور والواجبات والجدول تنتقل مع مجموعتها كما هي.
 *  - كل طالب معروف تاريخ ميلاده يُسجَّل في السنة الحالية في مستوى عمره.
 * معاملة واحدة: إما أن تتم كاملة أو لا يتغير شيء. بلا --apply: عرض فقط.
 */
import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';
import { ensureLevelGroups, groupName, schoolAge, syncLevels } from '../src/core/levels';

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();
class DryRun extends Error {}

async function run(tx: Prisma.TransactionClient) {
  const old = await tx.gradeLevel.findMany({ where: { learningLevelId: null }, orderBy: { number: 'asc' } });
  if (!old.length) return console.log('• المستويات مطبّقة — تخطّي');
  for (const g of [...old].reverse()) await tx.gradeLevel.update({ where: { id: g.id }, data: { number: g.number + 1000 } });
  await syncLevels(tx);
  const levels = await tx.gradeLevel.findMany({ where: { learningLevelId: { not: null } }, orderBy: { number: 'asc' }, include: { learningLevel: true, subjects: true } });
  if (!levels.length) throw new Error('لا توجد مستويات تعليمية — شغّل seed-curriculum أولاً');
  const forAge = (age: number) => levels.reduce((best, l) => (Math.abs(l.learningLevel!.age - age) < Math.abs(best.learningLevel!.age - age) ? l : best));

  const counts = async () => JSON.stringify({ students: await tx.student.count(), enrollments: await tx.enrollment.count(), scores: await tx.score.count(), attendance: await tx.attendanceRecord.count(), homework: await tx.homework.count(), assessments: await tx.assessment.count() });
  const before = await counts();

  const currentYear = await tx.academicYear.findFirst({ where: { isCurrent: true } });
  const used = new Map<string, number>();
  for (const g of old) {
    const target = forAge(g.number + 5);
    const sections = await tx.section.findMany({ where: { gradeLevelId: g.id }, orderBy: [{ enrollments: { _count: 'desc' } }, { name: 'asc' }], include: { _count: { select: { enrollments: true, attendance: true } }, subjects: { include: { _count: { select: { assessments: true, homework: true } } } } } });
    for (const s of sections) {
      if (!s._count.enrollments && !s._count.attendance && s.subjects.every((x) => !x._count.assessments && !x._count.homework)) {
        await tx.section.delete({ where: { id: s.id } });
        continue;
      }
      const key = `${s.yearId}:${target.id}`;
      const n = (used.get(key) ?? 0) + 1;
      used.set(key, n);
      // المجموعة الثانية للمستوى نفسه تبقى برقم، فلا تختلط علاماتها وحضورها بالأولى
      await tx.section.update({ where: { id: s.id }, data: { gradeLevelId: target.id, name: n === 1 ? '' : String(n), capacity: 200 } });
      const have = new Set(s.subjects.map((x) => x.subjectId));
      // ما يُدرَّس فعلاً (كالتربية الدينية) يبقى ضمن خطة المستوى
      if (s.yearId === currentYear?.id) await tx.gradeSubject.createMany({ data: s.subjects.map((x) => ({ gradeLevelId: target.id, subjectId: x.subjectId, weeklyPeriods: x.weeklyPeriods, coefficient: x.coefficient })), skipDuplicates: true });
      await tx.sectionSubject.createMany({ data: target.subjects.filter((x) => !have.has(x.subjectId)).map((x) => ({ sectionId: s.id, subjectId: x.subjectId, weeklyPeriods: x.weeklyPeriods, coefficient: x.coefficient })) });
    }
    await tx.announcement.updateMany({ where: { gradeLevelId: g.id }, data: { gradeLevelId: target.id } });
    await tx.inquiry.updateMany({ where: { gradeLevelId: g.id }, data: { gradeLevelId: target.id } });
    await tx.gradeLevel.delete({ where: { id: g.id } });
  }

  for (const y of await tx.academicYear.findMany({ where: { status: { not: 'ARCHIVED' } } })) await ensureLevelGroups(tx, y.id);
  const year = currentYear;
  const rows = year ? await tx.enrollment.findMany({ where: { yearId: year.id }, include: { student: true, section: true } }) : [];
  let moved = 0;
  for (const e of rows) {
    if (!e.student.birthDate) continue;
    const target = forAge(schoolAge(e.student.birthDate, year!.startDate));
    if (e.section.gradeLevelId === target.id) continue;
    const group = await tx.section.findFirstOrThrow({ where: { yearId: year!.id, gradeLevelId: target.id }, orderBy: { name: 'asc' } });
    await tx.enrollment.update({ where: { id: e.id }, data: { sectionId: group.id } });
    moved++;
  }

  const after = await counts();
  if (before !== after) throw new Error(`تغيّرت الأعداد: ${before} ← ${after}`);
  console.log(after, `· انتقل حسب العمر: ${moved}`);
  const list = await tx.enrollment.findMany({ where: { year: { isCurrent: true } }, include: { student: true, section: { include: { gradeLevel: true } } }, orderBy: { student: { studentNumber: 'asc' } }, take: 10 });
  for (const e of list) console.log(`  ${e.student.fullName} (${e.student.birthDate ? schoolAge(e.student.birthDate, year!.startDate) : '؟'}) ← ${groupName(e.section)}`);
  await tx.auditLog.create({ data: { action: 'LEVELS_REPLACED_GRADES', entity: 'System', details: { grades: old.length, moved } } });
  if (!apply) throw new DryRun();
  console.log('✔ حلّت المستويات محل الصفوف والشعب');
}

prisma
  .$transaction(run, { timeout: 300_000, maxWait: 30_000 })
  .catch((e) => {
    if (e instanceof DryRun) return console.log('• عرض فقط: لم يتغير شيء');
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
