/**
 * يقلّص البيانات التجريبية مرة واحدة (DEMO_MODE=true فقط): يبقي 5 طلاب و5 معلمين وأولياء أمورهم وشعبتين،
 * ويحذف باقي ما أنشأه seed-demo.ts من طلاب ومعلمين وأولياء أمور وشعب مع علاماتهم وحضورهم وواجباتهم.
 * كل ما أُضيف بعد إنشاء البيانات التجريبية يبقى كما هو. كل شيء في معاملة واحدة: إما أن يتم كاملاً أو لا يتغير شيء.
 *   بلا وسائط: عرض فقط.   --apply: تنفيذ.
 */
import 'dotenv/config';
import { Prisma, PrismaClient } from '@prisma/client';

const ID = 'trim-demo-2026-12-27';
const LAST_DEMO_STUDENT = '20260470';
const KEEP_SUBJECTS = ['MATH', 'AR', 'EN', 'SCI', 'REL'];
const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();
const inIds = (ids: string[]) => ({ in: ids });

class DryRun extends Error {}

async function run(tx: Prisma.TransactionClient) {
  if (await tx.auditLog.findFirst({ where: { action: 'DEMO_DATA_TRIMMED', entityId: ID } })) return console.log('• قُلّصت البيانات التجريبية سابقاً — تخطّي');
  const last = await tx.student.findUnique({ where: { studentNumber: LAST_DEMO_STUDENT } });
  const p1 = await tx.user.findUnique({ where: { username: 'parent1' }, include: { guardian: { include: { students: true } } } });
  const year = await tx.academicYear.findFirst({ where: { isCurrent: true } });
  if (!last || !p1?.guardian?.students.length || !year) return console.log('• لا توجد البيانات التجريبية المتوقعة — لم يُحذف شيء');
  // أنشأ seed-demo.ts المعلمين ثم أولياء الأمور والطلاب بالترتيب، وهذا آخر طالب فيها
  const demo = { createdAt: { lte: last.createdAt } };

  const kids = p1.guardian.students.map((s) => s.studentId);
  const kept = await tx.enrollment.findMany({ where: { yearId: year.id, studentId: inIds(kids) }, select: { sectionId: true } });
  const sections = [...new Set(kept.map((e) => e.sectionId))];
  const mates = await tx.student.findMany({ where: { ...demo, id: { notIn: kids }, enrollments: { some: { yearId: year.id, sectionId: inIds(sections) } } }, orderBy: { studentNumber: 'asc' }, include: { enrollments: { where: { yearId: year.id } } } });
  const students = [...kids];
  const size = new Map(sections.map((id) => [id, kept.filter((e) => e.sectionId === id).length]));
  while (students.length < 5) {
    // التالي من الشعبة الأقل عدداً، ليتوزع الطلاب على الصفين
    const sec = [...size].sort((a, b) => a[1] - b[1])[0][0];
    const next = mates.find((m) => !students.includes(m.id) && m.enrollments[0].sectionId === sec);
    if (!next) break;
    students.push(next.id);
    size.set(sec, size.get(sec)! + 1);
  }

  const teachers: { id: string; subjectId: string }[] = [];
  for (const code of KEEP_SUBJECTS) {
    const opts = await tx.teachingAssignment.findMany({ where: { sectionSubject: { sectionId: inIds(sections), subject: { code } } }, include: { teacher: { include: { user: true } }, sectionSubject: true } });
    const a = opts.sort((x, y) => x.teacher.user.username.localeCompare(y.teacher.user.username, 'en', { numeric: true }))[0];
    if (a) teachers.push({ id: a.teacherId, subjectId: a.sectionSubject.subjectId });
  }
  if (students.length !== 5 || new Set(teachers.map((t) => t.id)).size !== 5) throw new Error(`المتوقع 5 طلاب و5 معلمين، والموجود ${students.length} و${teachers.length} — لم يُحذف شيء`);

  // المعلم الباقي يستلم مادته في الشعبتين، وتُحذف الحصة فقط إن كان مشغولاً في وقتها
  for (const t of teachers) {
    const others = await tx.sectionSubject.findMany({ where: { sectionId: inIds(sections), subjectId: t.subjectId, assignments: { none: { teacherId: t.id } } } });
    for (const ss of others) {
      await tx.teachingAssignment.deleteMany({ where: { sectionSubjectId: ss.id } });
      await tx.teachingAssignment.create({ data: { teacherId: t.id, sectionSubjectId: ss.id } });
      const busy = new Set((await tx.timetableEntry.findMany({ where: { teacherId: t.id, yearId: year.id, sectionId: inIds(sections) } })).map((e) => `${e.day}-${e.periodNo}`));
      // حصصه في الشعب المحذوفة تزول، فلا تعارض معها
      await tx.timetableEntry.deleteMany({ where: { teacherId: t.id, sectionId: { notIn: sections } } });
      for (const e of await tx.timetableEntry.findMany({ where: { sectionSubjectId: ss.id } })) {
        if (busy.has(`${e.day}-${e.periodNo}`)) await tx.timetableEntry.delete({ where: { id: e.id } });
        else await tx.timetableEntry.update({ where: { id: e.id }, data: { teacherId: t.id } });
      }
      await tx.assessment.updateMany({ where: { sectionSubjectId: ss.id }, data: { teacherId: t.id } });
      await tx.homework.updateMany({ where: { sectionSubjectId: ss.id }, data: { teacherId: t.id } });
    }
  }

  const count = async () => ({
    students: await tx.student.count(), teachers: await tx.teacher.count(), parents: await tx.guardian.count(), sections: await tx.section.count(),
    scores: await tx.score.count(), attendance: await tx.attendanceRecord.count(), homework: await tx.homework.count(), admins: await tx.user.count({ where: { role: 'ADMIN' } }),
    lessons: await tx.lesson.count(), questions: await tx.question.count(), inquiries: await tx.inquiry.count(),
  });
  const before = await count();

  await tx.student.deleteMany({ where: { ...demo, id: { notIn: students } } });
  // شعب السنة السابقة كلها، وشعب الحالية عدا الشعبتين وأي شعبة فيها طالب أُضيف لاحقاً أو أُنشئت لاحقاً
  const added = await tx.section.findMany({ where: { OR: [{ enrollments: { some: { student: { createdAt: { gt: last.createdAt } } } } }, { createdAt: { gt: last.createdAt } }] }, select: { id: true } });
  const drop = (await tx.section.findMany({ where: { id: { notIn: [...sections, ...added.map((s) => s.id)] } }, select: { id: true } })).map((s) => s.id);
  await tx.assessment.deleteMany({ where: { sectionSubject: { sectionId: inIds(drop) } } });
  await tx.homework.deleteMany({ where: { sectionSubject: { sectionId: inIds(drop) } } });
  await tx.enrollment.deleteMany({ where: { sectionId: inIds(drop) } });
  await tx.section.deleteMany({ where: { id: inIds(drop) } });
  await tx.user.deleteMany({ where: { ...demo, role: 'TEACHER', teacher: { id: { notIn: teachers.map((t) => t.id) } } } });
  await tx.user.deleteMany({ where: { ...demo, role: 'PARENT', guardian: { students: { none: {} } } } });
  // محادثات فقدت أحد طرفيها
  for (const c of await tx.conversation.findMany({ include: { _count: { select: { participants: true } } } })) if (c._count.participants < 2) await tx.conversation.delete({ where: { id: c.id } });
  for (const y of await tx.academicYear.findMany({ where: { isCurrent: false, sections: { none: {} }, enrollments: { none: {} } } })) {
    await tx.assessment.deleteMany({ where: { term: { yearId: y.id } } });
    await tx.term.deleteMany({ where: { yearId: y.id } });
    await tx.academicYear.delete({ where: { id: y.id } });
  }

  const after = await count();
  console.table({ before, after });
  console.log('الطلاب:', (await tx.student.findMany({ include: { enrollments: { include: { section: { include: { gradeLevel: true } } } }, guardians: { include: { guardian: { include: { user: true } } } } }, orderBy: { studentNumber: 'asc' } })).map((s) => `${s.studentNumber} ${s.fullName} — ${s.enrollments.map((e) => e.section.gradeLevel.name + ' ' + e.section.name)} — ${s.guardians.map((g) => g.guardian.user.username)}`));
  console.log('المعلمون:', (await tx.teacher.findMany({ include: { user: true } })).map((t) => `${t.user.username} ${t.user.fullName} — ${t.specialization}`));
  await tx.auditLog.create({ data: { action: 'DEMO_DATA_TRIMMED', entity: 'System', entityId: ID, details: { before, after } } });
  if (!apply) throw new DryRun();
  console.log('✔ قُلّصت البيانات التجريبية');
}

async function main() {
  if (process.env.DEMO_MODE !== 'true') return console.log('• ليس الوضع التجريبي — تخطّي تقليص البيانات');
  try {
    await prisma.$transaction(run, { timeout: 300_000, maxWait: 30_000 });
  } catch (e) {
    if (e instanceof DryRun) console.log('• عرض فقط: لم يتغير شيء');
    else throw e;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
