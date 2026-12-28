import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AttemptKind, LearningLevel, Prisma, Question, Skill } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today as schoolToday } from '../../common/utils';
import { QURAN_CODE } from './curriculum.module';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class AnswerDto {
  @IsUUID() questionId: string;
  @IsString() @MaxLength(300) value: string;
}
class AttemptDto {
  @IsArray() @ArrayMaxSize(150) @ValidateNested({ each: true }) @Type(() => AnswerDto) answers: AnswerDto[];
}
class SetLevelDto {
  @IsUUID() subjectId: string;
  @IsUUID() levelId: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
}
class SkillDto {
  @IsUUID() subjectId: string;
  @IsEnum(Skill) skill: Skill;
  @IsInt({ message: 'النتيجة رقم بين 0 و100' }) @Min(0, { message: 'النتيجة رقم بين 0 و100' }) @Max(100, { message: 'النتيجة رقم بين 0 و100' }) percent: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) strengths?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) weaknesses?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) reviewPlan?: string;
}
class PathQuery {
  @IsOptional() @IsUUID() levelId?: string;
}
class GroupQuery {
  @IsUUID() sectionId: string;
  @IsUUID() curriculumId: string;
}
class WeekQuery {
  @IsOptional() @IsDateString() from?: string;
}

const DAY = 86_400_000;
const byOrder = { order: 'asc' as const };
const LEVEL_PASS = 60;

/** النقاط على الإتقان وإكمال الوحدات، ولا شيء منها على السرعة أو على حفظ القرآن */
export const POINTS = { LESSON: 10, UNIT: 20, QUIZ: 15 };
const RANKS = [
  { from: 0, name: 'بذرة' },
  { from: 50, name: 'برعم' },
  { from: 150, name: 'غرسة' },
  { from: 350, name: 'شجرة' },
  { from: 700, name: 'بستان' },
];
export function rankOf(points: number) {
  const i = RANKS.filter((r) => points >= r.from).length - 1;
  const next = RANKS[i + 1];
  return { rank: RANKS[i].name, nextRank: next?.name ?? null, nextAt: next?.from ?? null };
}

export function normalizeAnswer(s: string) {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[٫,]/g, '.')
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function ageOn(birth: Date | null, now = new Date()) {
  if (!birth) return null;
  const age = now.getUTCFullYear() - birth.getUTCFullYear();
  const before = now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate());
  return before ? age - 1 : age;
}

/** السؤال كما يراه الطفل: دون الإجابة */
const publicQuestion = (q: Question) => ({ id: q.id, type: q.type, prompt: q.prompt, options: q.options });

@Injectable()
export class LearningService {
  constructor(private prisma: PrismaService, private scope: ScopeService, private audit: AuditService, private notify: NotifyService) {}

  private levels() {
    return this.prisma.learningLevel.findMany({ where: { isActive: true }, orderBy: byOrder, include: { stage: { select: { id: true, name: true } } } });
  }

  private levelByAge<T extends LearningLevel>(levels: T[], age: number | null) {
    return (age != null && levels.find((l) => l.age === age)) || null;
  }

  /** يقيّم المعلم في مواده فقط، ومعلم القرآن وحده يقيّم القرآن */
  private async assertAssess(u: AuthUser, studentId: string, subjectId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    if (u.role === 'TEACHER' && !(await this.scope.teachesSubject(u.teacherId!, subjectId))) throw new ForbiddenException('يمكنك تقييم الطالب في المواد التي تدرّسها فقط');
  }

  /** المناهج الفعالة للطالب. منهج القرآن هو منهج روايته وحدها */
  private async activeCurricula(studentId: string) {
    const [track, rows] = await Promise.all([
      this.prisma.studentQuranTrack.findUnique({ where: { studentId } }),
      this.prisma.curriculum.findMany({ where: { status: 'ACTIVE' }, orderBy: byOrder, include: { subject: { select: { id: true, name: true, code: true } }, narration: { select: { id: true, name: true, isDefault: true } } } }),
    ]);
    return rows.filter((c) => !c.narration || (track ? c.narrationId === track.narrationId : c.narration.isDefault));
  }

  // ------------------------------------------------------------ نظرة عامة

  async overview(u: AuthUser, id: string) {
    await this.scope.assertStudentAccess(u, id);
    const student = await this.prisma.student.findUniqueOrThrow({ where: { id }, select: { id: true, fullName: true, birthDate: true } });
    const [levels, curricula, current, progress, attempts, skills, points, badges] = await Promise.all([
      this.levels(),
      this.activeCurricula(id),
      this.prisma.studentSubjectLevel.findMany({ where: { studentId: id, isCurrent: true } }),
      this.prisma.lessonProgress.findMany({ where: { studentId: id }, include: { lesson: { select: { id: true, title: true, masteryPercent: true, status: true, isVisible: true, unit: { select: { curriculum: { select: { subjectId: true } } } } } } } }),
      this.prisma.learningAttempt.findMany({ where: { studentId: id }, orderBy: { createdAt: 'desc' }, take: 60, include: { subject: { select: { name: true } }, suggestedLevel: { select: { name: true } } } }),
      this.prisma.skillAssessment.findMany({ where: { studentId: id }, orderBy: { createdAt: 'desc' }, take: 30, include: { subject: { select: { name: true } } } }),
      this.prisma.studentPoint.aggregate({ where: { studentId: id }, _sum: { points: true } }),
      this.prisma.studentBadge.findMany({ where: { studentId: id }, orderBy: { awardedAt: 'desc' } }),
    ]);
    const age = ageOn(student.birthDate);
    const byAge = this.levelByAge(levels, age);
    const [lessonCounts, placements] = await Promise.all([
      this.prisma.lesson.findMany({ where: { status: 'APPROVED', isVisible: true, unit: { isVisible: true, curriculumId: { in: curricula.map((c) => c.id) } } }, select: { id: true, unit: { select: { curriculumId: true, levelId: true } } } }),
      this.prisma.quiz.findMany({ where: { kind: 'PLACEMENT', status: 'APPROVED', curriculumId: { in: curricula.map((c) => c.id) } }, select: { curriculumId: true } }),
    ]);
    const mastered = new Set(progress.filter((p) => p.masteredAt).map((p) => p.lessonId));

    const subjects = curricula.map((c) => {
      const cur = current.find((x) => x.subjectId === c.subjectId);
      const level = (cur && levels.find((l) => l.id === cur.levelId)) || byAge;
      const lessons = lessonCounts.filter((l) => l.unit.curriculumId === c.id && l.unit.levelId === level?.id);
      const mine = progress.filter((p) => p.lesson.unit.curriculum.subjectId === c.subjectId && p.attempts);
      const avg = mine.length ? Math.round(mine.reduce((s, p) => s + p.bestPercent, 0) / mine.length) : null;
      return {
        curriculumId: c.id,
        subjectId: c.subjectId,
        code: c.subject.code,
        title: c.title,
        narration: c.narration?.name ?? null,
        level: level && { id: level.id, name: level.name, order: level.order, stageName: level.stage.name },
        levelSource: cur?.source ?? (level ? 'AGE' : null),
        levelNote: cur?.note ?? null,
        lessons: lessons.length,
        mastered: lessons.filter((l) => mastered.has(l.id)).length,
        average: avg,
        hasPlacement: placements.some((p) => p.curriculumId === c.id),
        lastPlacementAt: attempts.find((a) => a.kind === 'PLACEMENT' && a.subjectId === c.subjectId)?.createdAt ?? null,
      };
    });
    const total = points._sum.points ?? 0;
    return {
      student: { id: student.id, fullName: student.fullName },
      age,
      stage: byAge ? { name: byAge.stage.name, level: byAge.name } : null,
      subjects,
      points: total,
      ...rankOf(total),
      badges: badges.map((b) => ({ code: b.code, awardedAt: b.awardedAt })),
      challenge: await this.challenge(id, byAge?.stage.id ?? null),
      strengths: subjects.filter((s) => s.average != null && s.average >= 85).map((s) => s.title),
      weaknesses: subjects.filter((s) => s.average != null && s.average < 60).map((s) => s.title),
      // دروس حاولها الطفل ولم يتقنها بعد: هي المراجعة المقترحة
      review: progress
        .filter((p) => !p.masteredAt && p.attempts && p.lesson.status === 'APPROVED' && p.lesson.isVisible)
        .sort((a, b) => a.bestPercent - b.bestPercent)
        .slice(0, 6)
        .map((p) => ({ lessonId: p.lessonId, title: p.lesson.title, bestPercent: p.bestPercent, masteryPercent: p.lesson.masteryPercent })),
      attempts: attempts.slice(0, 20).map((a) => ({ id: a.id, kind: a.kind, title: a.title, subject: a.subject.name, correct: a.correct, total: a.total, percent: a.percent, suggestedLevel: a.suggestedLevel?.name ?? null, createdAt: a.createdAt })),
      skills: skills.map((s) => ({ id: s.id, skill: s.skill, subject: s.subject.name, percent: s.percent, strengths: s.strengths, weaknesses: s.weaknesses, reviewPlan: s.reviewPlan, createdAt: s.createdAt })),
    };
  }

  private async challenge(studentId: string, stageId: string | null) {
    const today = schoolToday();
    const c = await this.prisma.weeklyChallenge.findFirst({ where: { startsOn: { lte: today }, endsOn: { gte: today }, OR: [{ stageId: null }, ...(stageId ? [{ stageId }] : [])] }, orderBy: { startsOn: 'desc' } });
    if (!c) return null;
    const done = await this.prisma.lessonProgress.count({ where: { studentId, masteredAt: { gte: c.startsOn, lt: new Date(c.endsOn.getTime() + DAY) } } });
    return { id: c.id, title: c.title, description: c.description, target: c.targetLessons, done: Math.min(done, c.targetLessons), points: c.points, endsOn: c.endsOn };
  }

  // ------------------------------------------------------------ مسار المادة والدرس

  async path(u: AuthUser, studentId: string, curriculumId: string, levelId?: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const c = (await this.activeCurricula(studentId)).find((x) => x.id === curriculumId);
    if (!c) throw new NotFoundException('المنهج غير موجود');
    const [levels, cur, student] = await Promise.all([
      this.levels(),
      this.prisma.studentSubjectLevel.findFirst({ where: { studentId, subjectId: c.subjectId, isCurrent: true } }),
      this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { birthDate: true } }),
    ]);
    const mine = levels.find((l) => l.id === cur?.levelId) ?? this.levelByAge(levels, ageOn(student.birthDate));
    const level = levels.find((l) => l.id === levelId) ?? mine ?? levels[0];
    if (!level) throw new NotFoundException('لم تُعرَّف المستويات بعد');
    const units = await this.prisma.curriculumUnit.findMany({
      where: { curriculumId, levelId: level.id, isVisible: true },
      orderBy: [{ termNo: 'asc' }, byOrder],
      include: {
        lessons: { where: { isVisible: true }, orderBy: byOrder, select: { id: true, title: true, summary: true, status: true, difficulty: true, durationMinutes: true, masteryPercent: true, progress: { where: { studentId }, select: { bestPercent: true, attempts: true, masteredAt: true } } } },
        quizzes: { where: { status: 'APPROVED' }, select: { id: true, title: true, passPercent: true, _count: { select: { questions: true } }, attempts: { where: { studentId }, orderBy: { percent: 'desc' }, take: 1, select: { percent: true } } } },
      },
    });
    return {
      curriculum: { id: c.id, title: c.title, subject: c.subject.name, code: c.subject.code, narration: c.narration?.name ?? null },
      levels: levels.map((l) => ({ id: l.id, name: l.name, stageName: l.stage.name })),
      level: { id: level.id, name: level.name },
      studentLevelId: mine?.id ?? null,
      units: units.map(({ lessons, quizzes, ...x }) => ({
        id: x.id,
        title: x.title,
        description: x.description,
        termNo: x.termNo,
        track: x.track,
        objectives: x.objectives,
        // غير المعتمد يظهر عنواناً فقط مع علامة «قيد الإعداد»
        lessons: lessons.map(({ progress, status, ...l }) => ({ ...l, ready: status === 'APPROVED', bestPercent: progress[0]?.bestPercent ?? null, attempts: progress[0]?.attempts ?? 0, mastered: !!progress[0]?.masteredAt })),
        quizzes: quizzes.map((q) => ({ id: q.id, title: q.title, passPercent: q.passPercent, questions: q._count.questions, bestPercent: q.attempts[0]?.percent ?? null })),
      })),
    };
  }

  private async openLesson(studentId: string, lessonId: string) {
    const l = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: { unit: { include: { curriculum: { include: { subject: true, narration: { select: { name: true } } } }, level: true } }, activities: { orderBy: byOrder }, questions: { orderBy: byOrder }, attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, originalName: true, mimeType: true } } },
    });
    const c = l?.unit.curriculum;
    if (!l || !c || l.status !== 'APPROVED' || !l.isVisible || !l.unit.isVisible || c.status !== 'ACTIVE') throw new NotFoundException('هذا الدرس غير متاح حالياً');
    if (c.narrationId && !(await this.activeCurricula(studentId)).some((x) => x.id === c.id)) throw new ForbiddenException('هذا الدرس لرواية غير رواية الطالب');
    return l;
  }

  async lesson(u: AuthUser, studentId: string, lessonId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const l = await this.openLesson(studentId, lessonId);
    const progress = await this.prisma.lessonProgress.findUnique({ where: { studentId_lessonId: { studentId, lessonId } } });
    const next = await this.prisma.lesson.findFirst({ where: { unitId: l.unitId, order: { gt: l.order }, status: 'APPROVED', isVisible: true }, orderBy: byOrder, select: { id: true, title: true } });
    return {
      id: l.id,
      title: l.title,
      summary: l.summary,
      objectives: l.objectives,
      skills: l.skills,
      prerequisites: l.prerequisites,
      content: l.content,
      videoUrl: l.videoUrl,
      difficulty: l.difficulty,
      durationMinutes: l.durationMinutes,
      masteryCriteria: l.masteryCriteria,
      masteryPercent: l.masteryPercent,
      reviewerName: l.reviewerName,
      unit: { id: l.unit.id, title: l.unit.title },
      level: { name: l.unit.level.name, age: l.unit.level.age },
      curriculum: { id: l.unit.curriculumId, title: l.unit.curriculum.title, code: l.unit.curriculum.subject.code, narration: l.unit.curriculum.narration?.name ?? null },
      attachments: l.attachments,
      activities: l.activities.map((a) => ({ id: a.id, type: a.type, title: a.title, instructions: a.instructions, items: a.items })),
      exercises: l.questions.filter((q) => q.purpose === 'EXERCISE').map((q) => ({ ...publicQuestion(q), answer: q.answer, explanation: q.explanation })),
      questions: l.questions.filter((q) => q.purpose === 'ASSESSMENT').map(publicQuestion),
      progress: progress && { bestPercent: progress.bestPercent, attempts: progress.attempts, mastered: !!progress.masteredAt },
      next,
    };
  }

  private grade(questions: Question[], answers: AnswerDto[]) {
    if (!questions.length) throw new BadRequestException('لا توجد أسئلة في هذا التقييم');
    const given = new Map(answers.map((a) => [a.questionId, a.value]));
    if ([...given.keys()].some((id) => !questions.some((q) => q.id === id))) throw new BadRequestException('تغيّرت أسئلة التقييم. أعد فتح الصفحة');
    const details = questions.map((q) => {
      const value = given.get(q.id) ?? '';
      return { questionId: q.id, levelId: q.levelId, prompt: q.prompt, given: value, answer: q.answer, explanation: q.explanation, ok: !!value.trim() && normalizeAnswer(value) === normalizeAnswer(q.answer) };
    });
    const correct = details.filter((d) => d.ok).length;
    return { details, correct, total: questions.length, percent: Math.round((correct / questions.length) * 100) };
  }

  private results = (d: { questionId: string; ok: boolean; answer: string; explanation: string | null }[]) => d.map(({ questionId, ok, answer, explanation }) => ({ questionId, ok, answer, explanation }));

  async attemptLesson(u: AuthUser, studentId: string, lessonId: string, dto: AttemptDto) {
    await this.scope.assertStudentAccess(u, studentId);
    const l = await this.openLesson(studentId, lessonId);
    const g = this.grade(l.questions.filter((q) => q.purpose === 'ASSESSMENT'), dto.answers);
    const mastered = g.percent >= l.masteryPercent;
    const subjectId = l.unit.curriculum.subjectId;
    const quran = l.unit.curriculum.subject.code === QURAN_CODE;
    const earned = await this.prisma.$transaction(async (tx) => {
      await tx.learningAttempt.create({ data: { studentId, subjectId, kind: AttemptKind.LESSON, lessonId, title: l.title, correct: g.correct, total: g.total, percent: g.percent, answers: g.details as unknown as Prisma.InputJsonValue } });
      const p = await tx.lessonProgress.upsert({ where: { studentId_lessonId: { studentId, lessonId } }, create: { studentId, lessonId, bestPercent: g.percent, attempts: 1, masteredAt: mastered ? new Date() : null }, update: { attempts: { increment: 1 } } });
      if (p.attempts > 1) await tx.lessonProgress.update({ where: { studentId_lessonId: { studentId, lessonId } }, data: { bestPercent: Math.max(p.bestPercent, g.percent), masteredAt: p.masteredAt ?? (mastered ? new Date() : null) } });
      if (!mastered) return 0;
      let pts = quran ? 0 : await this.award(tx, studentId, 'LESSON', lessonId, POINTS.LESSON);
      const [all, done] = await Promise.all([
        tx.lesson.count({ where: { unitId: l.unitId, isVisible: true } }),
        tx.lessonProgress.count({ where: { studentId, masteredAt: { not: null }, lesson: { unitId: l.unitId, isVisible: true, status: 'APPROVED' } } }),
      ]);
      if (!quran && all === done) pts += await this.award(tx, studentId, 'UNIT', l.unitId, POINTS.UNIT);
      return pts;
    });
    const extra = mastered ? await this.challengeReward(studentId) : 0;
    const badges = mastered ? await this.awardBadges(studentId) : [];
    return { ...g, details: undefined, results: this.results(g.details), mastered, masteryPercent: l.masteryPercent, points: earned + extra, badges };
  }

  private async award(tx: Prisma.TransactionClient, studentId: string, reason: string, ref: string, points: number) {
    const { count } = await tx.studentPoint.createMany({ data: [{ studentId, reason, ref, points }], skipDuplicates: true });
    return count ? points : 0;
  }

  private async challengeReward(studentId: string) {
    const s = await this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { birthDate: true } });
    const byAge = this.levelByAge(await this.levels(), ageOn(s.birthDate));
    const c = await this.challenge(studentId, byAge?.stageId ?? null);
    return c && c.done >= c.target ? this.award(this.prisma, studentId, 'CHALLENGE', c.id, c.points) : 0;
  }

  /** الشارات خاصة بالطفل: لا ترتيب ولا مقارنة بغيره */
  async awardBadges(studentId: string) {
    const [mastered, surahs, reviews, have] = await Promise.all([
      this.prisma.lessonProgress.findMany({ where: { studentId, masteredAt: { not: null } }, select: { attempts: true, lesson: { select: { unit: { select: { curriculum: { select: { subject: { select: { code: true } } } } } } } } } }),
      this.prisma.memorizationRecord.count({ where: { studentId, completedOn: { not: null } } }),
      this.prisma.memorizationReview.count({ where: { record: { studentId } } }),
      this.prisma.studentBadge.findMany({ where: { studentId }, select: { code: true } }),
    ]);
    const codes = mastered.map((m) => m.lesson.unit.curriculum.subject.code);
    const n = (c: string) => codes.filter((x) => x === c).length;
    const earned: [string, boolean][] = [
      ['FIRST_LESSON', mastered.length >= 1],
      ['LESSONS_10', mastered.length >= 10],
      ['LESSONS_50', mastered.length >= 50],
      ['EXPLORER', new Set(codes).size >= 4],
      ['PERSEVERANCE', mastered.some((m) => m.attempts >= 3)],
      ['READER', n('AR') >= 5],
      ['MATHEMATICIAN', n('MATH') >= 5],
      ['SCIENTIST', n('SCI') >= 5],
      ['QURAN_FIRST', surahs >= 1],
      ['QURAN_FIVE', surahs >= 5],
      ['QURAN_REVIEWER', reviews >= 5],
    ];
    const fresh = earned.filter(([code, ok]) => ok && !have.some((h) => h.code === code)).map(([code]) => code);
    if (fresh.length) await this.prisma.studentBadge.createMany({ data: fresh.map((code) => ({ studentId, code })), skipDuplicates: true });
    return fresh;
  }

  // ------------------------------------------------------------ اختبار الوحدة وتحديد المستوى

  private async openQuiz(studentId: string, quizId: string) {
    const q = await this.prisma.quiz.findUnique({ where: { id: quizId }, include: { questions: { orderBy: byOrder }, unit: true, curriculum: { include: { subject: true } } } });
    if (!q || q.kind !== 'UNIT' || q.status !== 'APPROVED' || !q.unit?.isVisible || !(await this.activeCurricula(studentId)).some((c) => c.id === q.curriculumId)) throw new NotFoundException('هذا الاختبار غير متاح حالياً');
    return q;
  }

  async quiz(u: AuthUser, studentId: string, quizId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const q = await this.openQuiz(studentId, quizId);
    return { id: q.id, title: q.title, passPercent: q.passPercent, curriculumId: q.curriculumId, code: q.curriculum.subject.code, questions: q.questions.map(publicQuestion) };
  }

  async attemptQuiz(u: AuthUser, studentId: string, quizId: string, dto: AttemptDto) {
    await this.scope.assertStudentAccess(u, studentId);
    const q = await this.openQuiz(studentId, quizId);
    const g = this.grade(q.questions, dto.answers);
    const passed = g.percent >= q.passPercent;
    await this.prisma.learningAttempt.create({ data: { studentId, subjectId: q.curriculum.subjectId, kind: AttemptKind.UNIT, quizId, title: q.title, correct: g.correct, total: g.total, percent: g.percent, answers: g.details as unknown as Prisma.InputJsonValue } });
    const points = passed && q.curriculum.subject.code !== QURAN_CODE ? await this.award(this.prisma, studentId, 'QUIZ', quizId, POINTS.QUIZ) : 0;
    return { correct: g.correct, total: g.total, percent: g.percent, results: this.results(g.details), mastered: passed, masteryPercent: q.passPercent, points, badges: [] as string[] };
  }

  /** أسئلة حول مستوى الطفل: مستويان أدنى ومستويان أعلى */
  private async placementSet(studentId: string, curriculumId: string) {
    const c = (await this.activeCurricula(studentId)).find((x) => x.id === curriculumId);
    const quiz = c && (await this.prisma.quiz.findFirst({ where: { curriculumId, kind: 'PLACEMENT', status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, include: { questions: { orderBy: byOrder } } }));
    if (!c || !quiz) throw new NotFoundException('اختبار تحديد المستوى لهذه المادة لم يُعتمد بعد');
    const levels = await this.levels();
    const [cur, s] = await Promise.all([
      this.prisma.studentSubjectLevel.findFirst({ where: { studentId, subjectId: c.subjectId, isCurrent: true } }),
      this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { birthDate: true } }),
    ]);
    const age = ageOn(s.birthDate);
    let base = levels.findIndex((l) => l.id === cur?.levelId);
    if (base < 0) base = levels.findIndex((l) => l.id === this.levelByAge(levels, age)?.id);
    if (base < 0) base = age != null && levels.length && age > levels[levels.length - 1].age ? levels.length - 1 : 0;
    const window = levels.slice(Math.max(0, base - 2), base + 3);
    const questions = window.flatMap((l) => quiz.questions.filter((q) => q.levelId === l.id));
    return { c, quiz, window, questions, cur };
  }

  async placement(u: AuthUser, studentId: string, curriculumId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const { c, quiz, questions } = await this.placementSet(studentId, curriculumId);
    return { id: quiz.id, title: quiz.title, curriculumId, code: c.subject.code, questions: questions.map(publicQuestion) };
  }

  async attemptPlacement(u: AuthUser, studentId: string, curriculumId: string, dto: AttemptDto) {
    await this.scope.assertStudentAccess(u, studentId);
    const { c, quiz, window, questions, cur } = await this.placementSet(studentId, curriculumId);
    const g = this.grade(questions, dto.answers);
    const tested = window.filter((l) => questions.some((q) => q.levelId === l.id));
    // المستوى المقترح: أول مستوى لم يتقنه الطفل بعد
    const passed = (l: LearningLevel) => {
      const d = g.details.filter((x) => x.levelId === l.id);
      return (d.filter((x) => x.ok).length / d.length) * 100 >= LEVEL_PASS;
    };
    const suggested = tested.find((l) => !passed(l)) ?? tested[tested.length - 1];
    // قرار المعلم أو الإدارة لا يغيّره الاختبار؛ يبقى اقتراحاً لهم
    const applied = !cur || cur.source === 'PLACEMENT';
    await this.prisma.$transaction(async (tx) => {
      await tx.learningAttempt.create({ data: { studentId, subjectId: c.subjectId, kind: AttemptKind.PLACEMENT, quizId: quiz.id, title: quiz.title, correct: g.correct, total: g.total, percent: g.percent, suggestedLevelId: suggested.id, answers: g.details as unknown as Prisma.InputJsonValue } });
      if (applied && cur?.levelId !== suggested.id) await this.putLevel(tx, { studentId, subjectId: c.subjectId, levelId: suggested.id, source: 'PLACEMENT', setById: u.id });
    });
    return { correct: g.correct, total: g.total, percent: g.percent, suggestedLevel: { id: suggested.id, name: suggested.name, stageName: suggested.stage.name }, applied };
  }

  private async putLevel(tx: Prisma.TransactionClient, data: Prisma.StudentSubjectLevelUncheckedCreateInput) {
    await tx.studentSubjectLevel.updateMany({ where: { studentId: data.studentId, subjectId: data.subjectId, isCurrent: true }, data: { isCurrent: false } });
    await tx.studentSubjectLevel.create({ data });
  }

  // ------------------------------------------------------------ المعلم والإدارة

  async setLevel(u: AuthUser, studentId: string, d: SetLevelDto) {
    await this.assertAssess(u, studentId, d.subjectId);
    const [level, subject] = await Promise.all([this.prisma.learningLevel.findUnique({ where: { id: d.levelId } }), this.prisma.subject.findUnique({ where: { id: d.subjectId } })]);
    if (!level || !subject) throw new NotFoundException('المستوى أو المادة غير موجودة');
    await this.prisma.$transaction(async (tx) => {
      await this.putLevel(tx, { studentId, subjectId: d.subjectId, levelId: d.levelId, note: d.note || null, source: u.role === 'ADMIN' ? 'ADMIN' : 'TEACHER', setById: u.id });
      await this.audit.log({ userId: u.id, action: 'LEARNING_LEVEL', entity: 'Student', entityId: studentId, details: { subject: subject.name, level: level.name } }, tx);
    });
    await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'LEARNING', title: `تحديد المستوى في ${subject.name}`, body: level.name, link: '/parent/learning' });
    return { ok: true };
  }

  async levelHistory(u: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const rows = await this.prisma.studentSubjectLevel.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 100, include: { subject: { select: { name: true } }, level: { select: { name: true } } } });
    return rows.map((r) => ({ id: r.id, subject: r.subject.name, level: r.level.name, source: r.source, note: r.note, isCurrent: r.isCurrent, createdAt: r.createdAt }));
  }

  async assessSkill(u: AuthUser, studentId: string, d: SkillDto) {
    await this.assertAssess(u, studentId, d.subjectId);
    const subject = await this.prisma.subject.findUnique({ where: { id: d.subjectId } });
    if (!subject) throw new NotFoundException('المادة غير موجودة');
    if (d.skill.startsWith('QURAN_') !== (subject.code === QURAN_CODE)) throw new BadRequestException('المهارة لا تناسب المادة المختارة');
    const a = await this.prisma.skillAssessment.create({ data: { ...d, studentId, assessedById: u.id } });
    await this.audit.log({ userId: u.id, action: 'LEARNING_ASSESS', entity: 'Student', entityId: studentId, details: { subject: subject.name, skill: d.skill, percent: d.percent } });
    await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'LEARNING', title: `تقييم جديد في ${subject.name}`, body: `${d.percent}%`, link: '/parent/learning' });
    return { id: a.id };
  }

  /** أداء مستوى في مادة: كل طالب بمستواه الفعلي */
  async group(u: AuthUser, q: GroupQuery) {
    await this.scope.assertSectionAccess(u, q.sectionId);
    if (u.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const c = await this.prisma.curriculum.findUnique({ where: { id: q.curriculumId } });
    if (!c) throw new NotFoundException('المنهج غير موجود');
    const [levels, students, approved] = await Promise.all([
      this.levels(),
      this.prisma.student.findMany({
        where: { status: 'ACTIVE', enrollments: { some: { sectionId: q.sectionId } } },
        orderBy: { fullName: 'asc' },
        select: {
          id: true,
          fullName: true,
          birthDate: true,
          subjectLevels: { where: { subjectId: c.subjectId, isCurrent: true } },
          lessonProgress: { where: { lesson: { unit: { curriculumId: c.id } } }, select: { lessonId: true, bestPercent: true, masteredAt: true, updatedAt: true } },
        },
      }),
      this.prisma.lesson.findMany({ where: { status: 'APPROVED', isVisible: true, unit: { curriculumId: c.id, isVisible: true } }, select: { id: true, unit: { select: { levelId: true } } } }),
    ]);
    const rows = students.map((s) => {
      const cur = s.subjectLevels[0];
      const level = levels.find((l) => l.id === cur?.levelId) ?? this.levelByAge(levels, ageOn(s.birthDate));
      const lessons = approved.filter((l) => l.unit.levelId === level?.id).map((l) => l.id);
      const p = s.lessonProgress;
      return {
        id: s.id,
        fullName: s.fullName,
        level: level && { id: level.id, name: level.name, order: level.order },
        levelSource: cur?.source ?? (level ? 'AGE' : null),
        lessons: lessons.length,
        mastered: p.filter((x) => x.masteredAt && lessons.includes(x.lessonId)).length,
        average: p.length ? Math.round(p.reduce((a, x) => a + x.bestPercent, 0) / p.length) : null,
        lastActivity: p.reduce<Date | null>((m, x) => (!m || x.updatedAt > m ? x.updatedAt : m), null),
      };
    });
    const withAvg = rows.filter((r) => r.average != null);
    return {
      students: rows,
      active: withAvg.length,
      average: withAvg.length ? Math.round(withAvg.reduce((a, r) => a + r.average!, 0) / withAvg.length) : null,
      byLevel: levels.map((l) => ({ id: l.id, name: l.name, count: rows.filter((r) => r.level?.id === l.id).length })).filter((l) => l.count),
    };
  }

  async weekly(u: AuthUser, studentId: string, fromStr?: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const from = fromStr ? toDateOnly(fromStr) : new Date(schoolToday().getTime() - 6 * DAY);
    const to = new Date(from.getTime() + 7 * DAY);
    const range = { gte: from, lt: to };
    const enr = await this.scope.studentEnrollment(studentId);
    const [mastered, attempts, points, badges, homework, attendance, skills, memorized, reviews, upcoming] = await Promise.all([
      this.prisma.lessonProgress.findMany({ where: { studentId, masteredAt: range }, orderBy: { masteredAt: 'asc' }, include: { lesson: { select: { title: true, unit: { select: { curriculum: { select: { title: true } } } } } } } }),
      this.prisma.learningAttempt.findMany({ where: { studentId, createdAt: range }, orderBy: { createdAt: 'asc' }, include: { subject: { select: { name: true } } } }),
      this.prisma.studentPoint.aggregate({ where: { studentId, createdAt: range }, _sum: { points: true } }),
      this.prisma.studentBadge.findMany({ where: { studentId, awardedAt: range } }),
      enr ? this.prisma.homework.findMany({ where: { sectionSubject: { sectionId: enr.sectionId }, dueDate: range }, orderBy: { dueDate: 'asc' }, include: { statuses: { where: { studentId } }, sectionSubject: { select: { subject: { select: { name: true } } } } } }) : [],
      this.prisma.attendanceRecord.groupBy({ by: ['status'], where: { studentId, session: { date: range } }, _count: true }),
      this.prisma.skillAssessment.findMany({ where: { studentId, createdAt: range }, include: { subject: { select: { name: true } } } }),
      this.prisma.memorizationRecord.findMany({ where: { studentId, completedOn: range }, include: { surah: true } }),
      this.prisma.memorizationReview.findMany({ where: { record: { studentId }, reviewedOn: range }, include: { record: { include: { surah: true } } } }),
      this.prisma.memorizationRecord.findMany({ where: { studentId, nextReviewOn: { gte: schoolToday() } }, orderBy: { nextReviewOn: 'asc' }, take: 5, include: { surah: true } }),
    ]);
    const att = (s: string) => attendance.find((a) => a.status === s)?._count ?? 0;
    return {
      from,
      to: new Date(to.getTime() - DAY),
      mastered: mastered.map((m) => ({ title: m.lesson.title, subject: m.lesson.unit.curriculum.title, bestPercent: m.bestPercent })),
      attempts: attempts.map((a) => ({ id: a.id, kind: a.kind, title: a.title, subject: a.subject.name, percent: a.percent, createdAt: a.createdAt })),
      points: points._sum.points ?? 0,
      badges: badges.map((b) => b.code),
      homework: homework.map((h) => ({ id: h.id, title: h.title, subject: h.sectionSubject.subject.name, dueDate: h.dueDate, status: h.statuses[0]?.status ?? 'PENDING' })),
      attendance: { present: att('PRESENT'), absent: att('ABSENT'), late: att('LATE'), excused: att('EXCUSED'), leftEarly: att('LEFT_EARLY') },
      skills: skills.map((s) => ({ id: s.id, skill: s.skill, subject: s.subject.name, percent: s.percent })),
      quran: {
        memorized: memorized.map((m) => ({ surah: m.surah.name, fromAyah: m.fromAyah, toAyah: m.toAyah })),
        reviews: reviews.map((r) => ({ surah: r.record.surah.name, mastery: r.mastery, reviewedOn: r.reviewedOn })),
        upcoming: upcoming.map((m) => ({ surah: m.surah.name, fromAyah: m.fromAyah, toAyah: m.toAyah, nextReviewOn: m.nextReviewOn })),
      },
    };
  }
}

@ApiTags('التعلم وتقدم الطالب')
@Controller('learning')
@RequirePermissions('learning.view')
export class LearningController {
  constructor(private s: LearningService) {}

  @Get('group') @Roles('ADMIN', 'TEACHER') @RequirePermissions('learning.view') group(@CurrentUser() u: AuthUser, @Query() q: GroupQuery) { return this.s.group(u, q); }
  @Get('students/:id') overview(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.overview(u, id); }
  @Get('students/:id/weekly') weekly(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: WeekQuery) { return this.s.weekly(u, id, q.from); }
  @Get('students/:id/levels') levels(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.levelHistory(u, id); }
  @Post('students/:id/levels') @RequirePermissions('learning.assess') setLevel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: SetLevelDto) { return this.s.setLevel(u, id, d); }
  @Post('students/:id/skills') @RequirePermissions('learning.assess') skill(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: SkillDto) { return this.s.assessSkill(u, id, d); }
  @Get('students/:id/curricula/:cid') path(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('cid', ParseUUIDPipe) cid: string, @Query() q: PathQuery) { return this.s.path(u, id, cid, q.levelId); }
  @Get('students/:id/lessons/:lid') lesson(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('lid', ParseUUIDPipe) lid: string) { return this.s.lesson(u, id, lid); }
  // لا يحل التقييم إلا الطفل من حساب ولي أمره
  @Post('students/:id/lessons/:lid/attempt') @Roles('PARENT') attempt(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('lid', ParseUUIDPipe) lid: string, @Body() d: AttemptDto) { return this.s.attemptLesson(u, id, lid, d); }
  @Get('students/:id/quizzes/:qid') quiz(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('qid', ParseUUIDPipe) qid: string) { return this.s.quiz(u, id, qid); }
  @Post('students/:id/quizzes/:qid/attempt') @Roles('PARENT') attemptQuiz(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('qid', ParseUUIDPipe) qid: string, @Body() d: AttemptDto) { return this.s.attemptQuiz(u, id, qid, d); }
  @Get('students/:id/placement/:cid') placement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('cid', ParseUUIDPipe) cid: string) { return this.s.placement(u, id, cid); }
  @Post('students/:id/placement/:cid/attempt') @Roles('PARENT') attemptPlacement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('cid', ParseUUIDPipe) cid: string, @Body() d: AttemptDto) { return this.s.attemptPlacement(u, id, cid, d); }
}

@Module({ controllers: [LearningController], providers: [LearningService], exports: [LearningService] })
export class LearningModule {}
