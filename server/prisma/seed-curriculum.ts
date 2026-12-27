/**
 * يضيف المراحل والمستويات والمناهج وأكاديمية القرآن إلى قاعدة قائمة أو جديدة.
 *  - يعمل مرة واحدة: إن وُجدت مراحل عمرية لا يفعل شيئاً، فلا يمس تعديلات الإدارة.
 *  - لا يعدّل ولا يحذف أي سجل قائم؛ يضيف المواد الناقصة فقط.
 *  - الدروس المكتوبة تدخل بحالة «بانتظار المراجعة»، والعناوين وحدها «قيد الإعداد». لا شيء معتمد تلقائياً.
 *  - لا نص قرآنياً هنا ولا شرح لأحكام التجويد: يضيفهما المختص من لوحة الإدارة.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma, PrismaClient, QuranTrackType, TajweedTier } from '@prisma/client';
import { parseCurriculum, parsePlacement } from './curriculum/parse';
import { MATH_QUIZZES } from './curriculum/math-quiz';
import { NARRATIONS, RULES, SURAHS, quranUnits } from './curriculum/quran';
import { syncLevelsAndGroups } from '../src/core/levels';

const prisma = new PrismaClient();
const read = (f: string) => readFileSync(join(__dirname, 'curriculum', f), 'utf8');

const STAGES = [
  { code: 'FOUNDATION', name: 'التأسيس', minAge: 4, maxAge: 6, goals: ['التهيئة المدرسية', 'تأسيس القراءة واللغة', 'تأسيس المفاهيم الرياضية', 'تنمية المهارات الحركية والإبداعية', 'اكتشاف العالم المحيط', 'بناء العلاقة الإيجابية مع القرآن الكريم', 'التعلم من خلال اللعب والتفاعل'] },
  { code: 'DEVELOPMENT', name: 'البناء', minAge: 7, maxAge: 9, goals: ['تطوير القراءة والكتابة', 'إتقان العمليات الحسابية', 'بناء أساس علمي', 'تطوير اللغة الإنجليزية', 'اكتساب المهارات الاجتماعية', 'تنمية التفكير المنطقي', 'تحسين القراءة القرآنية والحفظ والتجويد الأساسي'] },
  { code: 'MASTERY', name: 'التمكين', minAge: 10, maxAge: 12, goals: ['تطوير المعرفة الأكاديمية', 'التفكير النقدي والتحليلي', 'الاستقلالية في التعلم', 'البحث والمشاريع العلمية', 'البرمجة والتقنية', 'تطوير اللغات', 'إتقان التلاوة والتجويد والتقدم في الحفظ'] },
];
const ORDINALS = ['الأول', 'الثاني', 'الثالث'];

/** المواد القائمة يُعاد استخدامها بأسمائها؛ العنوان هنا اسم المنهج */
const CURRICULA = [
  { code: 'AR', subject: 'اللغة العربية', title: 'اللغة العربية' },
  { code: 'MATH', subject: 'الرياضيات', title: 'الرياضيات' },
  { code: 'EN', subject: 'اللغة الإنجليزية', title: 'اللغة الإنجليزية' },
  { code: 'SCI', subject: 'العلوم', title: 'العلوم' },
  { code: 'SOC', subject: 'الدراسات الاجتماعية', title: 'التاريخ والجغرافيا' },
  { code: 'IT', subject: 'المعلوماتية', title: 'الحاسوب والتقنية والبرمجة' },
  { code: 'ETH', subject: 'الأخلاق والمهارات الحياتية', title: 'الأخلاق والمهارات الحياتية' },
  { code: 'ART', subject: 'التربية الفنية', title: 'الفن والإبداع' },
  { code: 'FIN', subject: 'الثقافة المالية', title: 'الثقافة المالية' },
];
const SOURCE = 'محتوى أصلي من إعداد منصة حرف، لم تعتمده جهة تعليمية رسمية، وينتظر المراجعة التربوية';

async function main() {
  if (await prisma.ageStage.count()) {
    console.log('• المناهج موجودة — تخطّي');
    return;
  }
  const levelIds: string[] = [];
  const data = {
    stages: [] as Prisma.AgeStageCreateManyInput[],
    levels: [] as Prisma.LearningLevelCreateManyInput[],
    curricula: [] as Prisma.CurriculumCreateManyInput[],
    units: [] as Prisma.CurriculumUnitCreateManyInput[],
    lessons: [] as Prisma.LessonCreateManyInput[],
    activities: [] as Prisma.LessonActivityCreateManyInput[],
    quizzes: [] as Prisma.QuizCreateManyInput[],
    questions: [] as Prisma.QuestionCreateManyInput[],
  };
  STAGES.forEach((s, i) => {
    const id = randomUUID();
    data.stages.push({ id, ...s, order: i });
    ORDINALS.forEach((o, k) => {
      const levelId = randomUUID();
      levelIds.push(levelId);
      data.levels.push({ id: levelId, stageId: id, name: `${s.name} — المستوى ${o}`, age: s.minAge + k, order: i * 3 + k + 1 });
    });
  });

  const subjects = new Map((await prisma.subject.findMany()).map((s) => [s.code, s.id]));
  const newSubjects = [...CURRICULA, { code: 'QURAN', subject: 'القرآن الكريم' }].filter((c) => !subjects.has(c.code)).map((c) => ({ id: randomUUID(), code: c.code, name: c.subject }));
  newSubjects.forEach((s) => subjects.set(s.code, s.id));

  const placement = parsePlacement(read('placement.txt'));
  CURRICULA.forEach((c, order) => {
    const curriculumId = randomUUID();
    data.curricula.push({ id: curriculumId, subjectId: subjects.get(c.code)!, title: c.title, status: 'ACTIVE', source: SOURCE, order });
    parseCurriculum(read(`${c.code}.txt`), c.code).forEach((u, i) => {
      const unitId = randomUUID();
      data.units.push({ id: unitId, curriculumId, levelId: levelIds[u.level - 1], termNo: u.termNo, title: u.title, description: u.description, objectives: u.objectives, order: i });
      u.lessons.forEach((l, li) => {
        const lessonId = randomUUID();
        const { activities, questions, ...lesson } = l;
        data.lessons.push({ id: lessonId, unitId, order: li, source: l.content ? SOURCE : null, ...lesson });
        activities.forEach((a, order) => data.activities.push({ lessonId, order, ...a }));
        questions.forEach((q, order) => data.questions.push({ lessonId, order, ...q }));
      });
    });
    if (c.code === 'MATH')
      MATH_QUIZZES.forEach((questions, i) => {
        const unit = data.units.find((u) => u.curriculumId === curriculumId && u.levelId === levelIds[i])!;
        const quizId = randomUUID();
        data.quizzes.push({ id: quizId, curriculumId, unitId: unit.id, kind: 'UNIT', title: `اختبار وحدة: ${unit.title}`, status: 'REVIEW' });
        questions.forEach((q, order) => data.questions.push({ quizId, order, type: q.options ? 'CHOICE' : 'INPUT', prompt: q.prompt, options: q.options ?? [], answer: q.answer, explanation: q.explanation }));
      });
    const p = placement.get(c.code);
    if (p) {
      const quizId = randomUUID();
      data.quizzes.push({ id: quizId, curriculumId, kind: 'PLACEMENT', title: `تحديد المستوى في ${c.title}`, status: 'REVIEW' });
      p.forEach(({ level, ...q }, order) => data.questions.push({ quizId, levelId: levelIds[level - 1], order, ...q }));
    }
  });

  const narrations = NARRATIONS.map((n, order) => ({ id: randomUUID(), ...n, order }));
  const hafs = narrations.find((n) => n.code === 'HAFS')!;
  // الروايتان المفعّلتان: لكل منهما منهج وأحكام مستقلة، وكلها عناوين تنتظر المختص
  const active = narrations.filter((n) => n.isActive);
  active.forEach((n, k) => {
    const curriculumId = randomUUID();
    data.curricula.push({ id: curriculumId, subjectId: subjects.get('QURAN')!, narrationId: n.id, title: `أكاديمية القرآن الكريم — ${n.name}`, status: 'ACTIVE', source: 'منهج متكامل من إعداد حرف، ينتظر مختصاً في القراءات والتجويد', order: CURRICULA.length + k });
    quranUnits().forEach((u, i) => {
      const unitId = randomUUID();
      data.units.push({ id: unitId, curriculumId, levelId: levelIds[u.level - 1], track: u.track as QuranTrackType, title: u.title, objectives: u.objectives, order: i });
      u.lessons.forEach((title, li) => data.lessons.push({ id: randomUUID(), unitId, title, order: li, objectives: [], skills: [], prerequisites: [], status: 'DRAFT' }));
    });
  });

  if (SURAHS.length !== 114 || SURAHS.reduce((a, s) => a + s[1], 0) !== 6236) throw new Error('قائمة السور غير صحيحة');

  await prisma.$transaction(
    async (tx) => {
      await tx.subject.createMany({ data: newSubjects });
      await tx.ageStage.createMany({ data: data.stages });
      await tx.learningLevel.createMany({ data: data.levels });
      await tx.quranNarration.createMany({ data: narrations });
      await tx.quranSurah.createMany({ data: SURAHS.map(([name], i) => ({ number: i + 1, name })) });
      // عدّ الآيات هنا هو العدّ الكوفي المعمول به في رواية حفص. رواية ورش تتبع عدّاً آخر يُملأ مع نصها المعتمد
      await tx.quranSurahCount.createMany({ data: SURAHS.map(([, ayahCount], i) => ({ narrationId: hafs.id, surahNumber: i + 1, ayahCount })) });
      await tx.tajweedRule.createMany({ data: active.flatMap((n) => (Object.keys(RULES) as TajweedTier[]).flatMap((tier) => RULES[tier].map((title, order) => ({ narrationId: n.id, tier, title, order })))) });
      await tx.curriculum.createMany({ data: data.curricula });
      await tx.curriculumUnit.createMany({ data: data.units });
      await tx.lesson.createMany({ data: data.lessons });
      await tx.lessonActivity.createMany({ data: data.activities });
      await tx.quiz.createMany({ data: data.quizzes });
      await tx.question.createMany({ data: data.questions });
      // قاعدة جديدة: المستويات هي أساس التسجيل. في القواعد القديمة ينقلها scripts/convert-to-levels.ts
      if (!(await tx.gradeLevel.count())) await syncLevelsAndGroups(tx);
    },
    { timeout: 120_000, maxWait: 20_000 },
  );
  console.log(`✔ المناهج: ${data.levels.length} مستويات، ${data.curricula.length} منهجاً، ${data.units.length} وحدة، ${data.lessons.length} درساً (${data.lessons.filter((l) => l.content).length} مكتوبة بانتظار المراجعة)، ${data.questions.length} سؤالاً`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
