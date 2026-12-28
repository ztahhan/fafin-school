import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { BankQuestionType, Difficulty, ExamQuestion, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { paginate, toDateOnly, today } from '../../common/utils';
import { normalizeAnswer } from '../learning/learning.module';

export interface BankInput { subjectId: string; levelId?: string | null; type: BankQuestionType; prompt: string; options?: string[]; answers?: string[]; explanation?: string; difficulty?: Difficulty; objective?: string; tags?: string[]; imageId?: string | null }
export interface ExamInput { sectionSubjectId: string; title: string; instructions?: string; durationMinutes: number; passPercent: number; opensAt?: string | null; closesAt?: string | null; maxAttempts: number; shuffle?: boolean; showAnswers?: boolean }
type Reply = { questionId: string; reply: string[] };
/** مهلة لوصول آخر حفظ من شبكة بطيئة */
const GRACE = 30_000;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** الدرجة الآلية، أو null لما يصححه المعلم */
export function autoGrade(q: Pick<ExamQuestion, 'type' | 'answers' | 'points'>, reply: string[]): number | null {
  if (q.type === 'WRITTEN') return null;
  const n = normalizeAnswer;
  if (q.type === 'MATCH') {
    const ok = q.answers.filter((a, i) => reply[i] && n(reply[i]) === n(a)).length;
    return r2((q.points * ok) / (q.answers.length || 1));
  }
  return reply[0]?.trim() && q.answers.some((a) => n(a) === n(reply[0])) ? q.points : 0;
}

/** خلط ثابت للمحاولة نفسها، فلا يتغير الترتيب مع إعادة التحميل */
function mix<T>(list: T[], seed: string): T[] {
  let h = [...seed].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) | 0, 7);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    h = (Math.imul(h, 1103515245) + 12345) & 0x7fffffff;
    const j = (h >> 8) % (i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const examInclude = { sectionSubject: { include: { subject: { select: { id: true, name: true } }, section: { include: { gradeLevel: { select: { name: true } } } } } }, _count: { select: { questions: true, attempts: true } } } satisfies Prisma.ExamInclude;

@Injectable()
export class ExamsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  // ------------------------------------------------------------ بنك الأسئلة
  private async assertSubject(user: AuthUser, subjectId: string) {
    if (user.role !== 'ADMIN' && !(user.role === 'TEACHER' && (await this.scope.teachesSubject(user.teacherId!, subjectId)))) throw new ForbiddenException(NO_ACCESS);
  }

  private clean(d: BankInput) {
    const list = (a?: string[]) => (a ?? []).map((x) => x.trim()).filter(Boolean);
    let options = list(d.options), answers = list(d.answers);
    const uniq = (a: string[]) => new Set(a.map(normalizeAnswer)).size === a.length;
    if (d.type === 'CHOICE') {
      if (options.length < 2 || !uniq(options)) throw new BadRequestException('اكتب خيارين مختلفين على الأقل');
      if (answers.length !== 1 || !options.includes(answers[0])) throw new BadRequestException('حدد الإجابة الصحيحة من الخيارات');
    } else if (d.type === 'TRUE_FALSE') {
      options = ['صح', 'خطأ'];
      if (answers.length !== 1 || !options.includes(answers[0])) throw new BadRequestException('حدد الإجابة: صح أو خطأ');
    } else if (d.type === 'SHORT') {
      options = [];
      if (!answers.length) throw new BadRequestException('اكتب إجابة مقبولة واحدة على الأقل');
    } else if (d.type === 'MATCH') {
      if (options.length < 2 || options.length !== answers.length || !uniq(options) || !uniq(answers)) throw new BadRequestException('اكتب زوجين مختلفين على الأقل، لكل عنصر مقابل واحد');
    } else {
      options = [];
      answers = [];
    }
    return { subjectId: d.subjectId, levelId: d.levelId || null, type: d.type, prompt: d.prompt, options, answers, explanation: d.explanation || null, difficulty: d.difficulty ?? 'EASY', objective: d.objective || null, tags: [...new Set(list(d.tags))], imageId: d.imageId || null };
  }

  async bank(user: AuthUser, q: { subjectId?: string; levelId?: string; type?: BankQuestionType; difficulty?: Difficulty; tag?: string; search?: string; page?: number; pageSize?: number }) {
    let subject: Prisma.BankQuestionWhereInput = q.subjectId ? { subjectId: q.subjectId } : {};
    if (user.role !== 'ADMIN') {
      const mine = await this.subjects(user);
      subject = { subjectId: { in: mine.map((s) => s.id).filter((id) => !q.subjectId || id === q.subjectId) } };
    }
    const where: Prisma.BankQuestionWhereInput = { archivedAt: null, ...subject, levelId: q.levelId, type: q.type, difficulty: q.difficulty, ...(q.tag ? { tags: { has: q.tag } } : {}), ...(q.search ? { prompt: { contains: q.search, mode: 'insensitive' } } : {}) };
    const p = paginate(q.page, q.pageSize);
    const [items, total] = await Promise.all([
      this.prisma.bankQuestion.findMany({ where, include: { subject: { select: { name: true } }, level: { select: { id: true, name: true } }, _count: { select: { examQuestions: true } } }, orderBy: { createdAt: 'desc' }, skip: p.skip, take: p.take }),
      this.prisma.bankQuestion.count({ where }),
    ]);
    return { items, total, page: p.page, pageSize: p.pageSize };
  }

  subjects(user: AuthUser) {
    return this.prisma.subject.findMany({
      where: { isActive: true, ...(user.role === 'ADMIN' ? {} : { OR: [{ teachers: { some: { teacherId: user.teacherId } } }, { sectionSubjects: { some: { assignments: { some: { teacherId: user.teacherId } } } } }] }) },
      select: { id: true, name: true }, orderBy: { name: 'asc' },
    });
  }

  async saveQuestion(user: AuthUser, id: string | null, dto: BankInput) {
    await this.assertSubject(user, dto.subjectId);
    if (id) {
      const old = await this.prisma.bankQuestion.findUnique({ where: { id } });
      if (!old || old.archivedAt) throw new NotFoundException('السؤال غير موجود');
      await this.assertSubject(user, old.subjectId);
      if (user.role !== 'ADMIN' && old.createdById !== user.id) throw new ForbiddenException('يعدّل السؤال كاتبه أو الإدارة. يمكنك نسخه وتعديل النسخة');
    }
    const data = this.clean(dto);
    if (data.imageId) {
      const img = await this.prisma.attachment.findUnique({ where: { id: data.imageId }, include: { bankQuestion: true } });
      if (!img?.mimeType.startsWith('image/') || (img.bankQuestion ? img.bankQuestion.id !== id : img.uploadedById !== user.id)) throw new BadRequestException('الصورة غير صالحة');
    }
    const q = id ? await this.prisma.bankQuestion.update({ where: { id }, data }) : await this.prisma.bankQuestion.create({ data: { ...data, createdById: user.id } });
    await this.audit.log({ userId: user.id, action: id ? 'BANK_QUESTION_UPDATED' : 'BANK_QUESTION_CREATED', entity: 'BankQuestion', entityId: q.id });
    return q;
  }

  async archiveQuestion(user: AuthUser, id: string) {
    const q = await this.prisma.bankQuestion.findUnique({ where: { id } });
    if (!q) throw new NotFoundException('السؤال غير موجود');
    await this.assertSubject(user, q.subjectId);
    if (user.role !== 'ADMIN' && q.createdById !== user.id) throw new ForbiddenException('يحذف السؤال كاتبه أو الإدارة');
    await this.prisma.bankQuestion.update({ where: { id }, data: { archivedAt: new Date() } });
    await this.audit.log({ userId: user.id, action: 'BANK_QUESTION_ARCHIVED', entity: 'BankQuestion', entityId: id });
    return { message: 'حُذف السؤال من البنك. الاختبارات التي استعملته لا تتغير' };
  }

  /** ما يملأ به المعلم النماذج: مواده ومستوياتها والمستويات التعليمية */
  async options(user: AuthUser) {
    const ids = user.role === 'ADMIN' ? undefined : await this.scope.teacherSectionSubjectIds(user.teacherId!);
    const [subjects, levels, targets] = await Promise.all([
      this.subjects(user),
      this.prisma.learningLevel.findMany({ where: { isActive: true }, orderBy: { order: 'asc' }, select: { id: true, name: true, stage: { select: { name: true } } } }),
      this.prisma.sectionSubject.findMany({ where: { id: ids && { in: ids }, section: { year: { isCurrent: true } } }, include: { subject: { select: { id: true, name: true } }, section: { include: { gradeLevel: true } } }, orderBy: [{ section: { gradeLevel: { number: 'asc' } } }, { subject: { name: 'asc' } }] }),
    ]);
    return { subjects, levels: levels.map((l) => ({ id: l.id, label: `${l.stage.name} — ${l.name}` })), targets: targets.map((t) => ({ id: t.id, subjectId: t.subject.id, label: `${t.subject.name} — ${groupName(t.section)}` })) };
  }

  // ------------------------------------------------------------ بناء الاختبار
  private async managed(user: AuthUser, id: string) {
    const e = await this.prisma.exam.findUnique({ where: { id }, include: examInclude });
    if (!e) throw new NotFoundException('الاختبار غير موجود');
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertSectionSubjectAccess(user, e.sectionSubjectId, 'write');
    return e;
  }

  async exams(user: AuthUser) {
    const ids = user.role === 'ADMIN' ? undefined : await this.scope.teacherSectionSubjectIds(user.teacherId!);
    const [items, waiting] = await Promise.all([
      this.prisma.exam.findMany({ where: { sectionSubjectId: ids && { in: ids } }, include: examInclude, orderBy: { createdAt: 'desc' }, take: 300 }),
      this.prisma.examAttempt.groupBy({ by: ['examId'], where: { status: 'SUBMITTED' }, _count: true }),
    ]);
    const w = new Map(waiting.map((x) => [x.examId, x._count]));
    return items.map((e) => ({ ...e, waiting: w.get(e.id) ?? 0 }));
  }

  async exam(user: AuthUser, id: string) {
    const e = await this.managed(user, id);
    return { ...e, questions: await this.prisma.examQuestion.findMany({ where: { examId: id }, orderBy: { order: 'asc' } }) };
  }

  async saveExam(user: AuthUser, id: string | null, dto: ExamInput) {
    const opensAt = dto.opensAt ? new Date(dto.opensAt) : null, closesAt = dto.closesAt ? new Date(dto.closesAt) : null;
    if (opensAt && closesAt && closesAt <= opensAt) throw new BadRequestException('موعد الإغلاق قبل موعد الفتح');
    const ss = await this.scope.assertSectionSubjectAccess(user, dto.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(ss.section.yearId);
    const data = { ...dto, instructions: dto.instructions || null, opensAt, closesAt };
    if (id) {
      const e = await this.managed(user, id);
      if (e.status !== 'DRAFT' && (e.sectionSubjectId !== dto.sectionSubjectId || e.durationMinutes !== dto.durationMinutes || e.passPercent !== dto.passPercent)) throw new BadRequestException('بعد النشر يمكن تعديل العنوان والتعليمات والمواعيد وعدد المحاولات فقط');
    }
    const e = id ? await this.prisma.exam.update({ where: { id }, data }) : await this.prisma.exam.create({ data: { ...data, createdById: user.id } });
    await this.audit.log({ userId: user.id, action: 'EXAM_SAVED', entity: 'Exam', entityId: e.id, details: { title: e.title } });
    return this.exam(user, e.id);
  }

  /** يستبدل أسئلة المسودة بنسخ من البنك. السؤال الموجود أصلاً يحتفظ بنسخته */
  async setQuestions(user: AuthUser, id: string, items: { id?: string; bankId?: string; points: number; part?: string }[]) {
    const e = await this.managed(user, id);
    if (e.status !== 'DRAFT') throw new BadRequestException('نُشر الاختبار، فلا تتغير أسئلته');
    const [old, bank] = await Promise.all([this.prisma.examQuestion.findMany({ where: { examId: id } }), this.prisma.bankQuestion.findMany({ where: { id: { in: items.flatMap((i) => i.bankId ?? []) }, archivedAt: null, subjectId: e.sectionSubject.subject.id } })]);
    const rows = items.map((i, order) => {
      const src = i.id ? old.find((q) => q.id === i.id) : bank.find((q) => q.id === i.bankId);
      if (!src) throw new BadRequestException('أحد الأسئلة غير متاح لهذه المادة');
      return { examId: id, bankId: 'bankId' in src ? src.bankId : src.id, order, points: i.points, part: i.part || null, type: src.type, prompt: src.prompt, options: src.options, answers: src.answers, explanation: src.explanation, imageId: src.imageId };
    });
    await this.prisma.$transaction([this.prisma.examQuestion.deleteMany({ where: { examId: id } }), this.prisma.examQuestion.createMany({ data: rows })]);
    return this.exam(user, id);
  }

  async publish(user: AuthUser, id: string) {
    const e = await this.managed(user, id);
    if (e.status !== 'DRAFT') throw new BadRequestException('الاختبار منشور من قبل');
    if (!e._count.questions) throw new BadRequestException('أضف أسئلة قبل النشر');
    if (e.closesAt && e.closesAt <= new Date()) throw new BadRequestException('موعد الإغلاق مضى');
    await this.prisma.exam.update({ where: { id }, data: { status: 'PUBLISHED' } });
    await this.audit.log({ userId: user.id, action: 'EXAM_PUBLISHED', entity: 'Exam', entityId: id, details: { title: e.title } });
    await this.notify.notify(await this.notify.sectionGuardianUserIds(e.sectionSubject.sectionId), { type: 'EXAM', title: 'اختبار جديد', body: `${e.title} — ${e.sectionSubject.subject.name}`, link: '/parent/exams' });
    return this.exam(user, id);
  }

  async close(user: AuthUser, id: string) {
    const e = await this.managed(user, id);
    if (e.status !== 'PUBLISHED') throw new BadRequestException('الاختبار غير منشور');
    await this.prisma.exam.update({ where: { id }, data: { status: 'CLOSED' } });
    for (const a of await this.prisma.examAttempt.findMany({ where: { examId: id, status: 'IN_PROGRESS' } })) await this.finish(a.id, 'AUTO_SUBMITTED', user.id);
    await this.audit.log({ userId: user.id, action: 'EXAM_CLOSED', entity: 'Exam', entityId: id, details: { title: e.title } });
    return this.exam(user, id);
  }

  async remove(user: AuthUser, id: string) {
    const e = await this.managed(user, id);
    if (e._count.attempts) throw new BadRequestException('للاختبار محاولات مسجلة. أغلقه بدل حذفه');
    await this.prisma.exam.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'EXAM_DELETED', entity: 'Exam', entityId: id, details: { title: e.title } });
    return { message: 'تم حذف الاختبار' };
  }

  // ------------------------------------------------------------ أداء الاختبار (بإشراف ولي الأمر)
  /** ينهي المحاولات التي انقضى وقتها بما حُفظ منها */
  private async expire(where: Prisma.ExamAttemptWhereInput) {
    const rows = await this.prisma.examAttempt.findMany({ where: { ...where, status: 'IN_PROGRESS', dueAt: { lt: new Date(Date.now() - GRACE) } }, select: { id: true } });
    for (const a of rows) await this.finish(a.id, 'AUTO_SUBMITTED');
  }

  private open(e: { status: string; opensAt: Date | null; closesAt: Date | null }) {
    const now = new Date();
    return e.status === 'PUBLISHED' && (!e.opensAt || e.opensAt <= now) && (!e.closesAt || e.closesAt > now);
  }

  async forStudent(user: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(user, studentId);
    await this.expire({ studentId });
    const enr = await this.prisma.enrollment.findMany({ where: { studentId }, select: { sectionId: true } });
    const items = await this.prisma.exam.findMany({
      where: { status: { not: 'DRAFT' }, sectionSubject: { sectionId: { in: enr.map((x) => x.sectionId) } } },
      include: { ...examInclude, questions: { select: { points: true } }, attempts: { where: { studentId }, orderBy: { number: 'asc' }, select: { id: true, number: true, status: true, onPaper: true, startedAt: true, dueAt: true, submittedAt: true, points: true, maxPoints: true, percent: true, passed: true } } },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
    return items.map(({ questions, _count, ...e }) => {
      // قبل اكتمال التصحيح لا تظهر درجة جزئية
      const attempts = e.attempts.map((a) => (a.status === 'GRADED' ? a : { ...a, points: null, percent: null, passed: null }));
      const active = attempts.find((a) => a.status === 'IN_PROGRESS');
      return { id: e.id, title: e.title, instructions: e.instructions, subject: e.sectionSubject.subject.name, durationMinutes: e.durationMinutes, passPercent: e.passPercent, opensAt: e.opensAt, closesAt: e.closesAt, maxAttempts: e.maxAttempts, questions: _count.questions, maxPoints: questions.reduce((a, q) => a + q.points, 0), attempts, activeId: active?.id ?? null, canStart: !active && this.open(e) && attempts.length < e.maxAttempts };
    });
  }

  async start(user: AuthUser, examId: string, studentId: string) {
    if (user.role !== 'PARENT') throw new ForbiddenException('يبدأ ولي الأمر الاختبار من حسابه بجانب طفله');
    await this.scope.assertStudentAccess(user, studentId);
    await this.expire({ studentId, examId });
    const e = await this.prisma.exam.findUnique({ where: { id: examId }, include: { questions: { select: { points: true } }, sectionSubject: true } });
    if (!e || e.status === 'DRAFT' || !(await this.prisma.enrollment.count({ where: { studentId, sectionId: e.sectionSubject.sectionId } }))) throw new NotFoundException('الاختبار غير موجود');
    if (!this.open(e)) throw new BadRequestException('الاختبار غير مفتوح الآن');
    const past = await this.prisma.examAttempt.findMany({ where: { examId, studentId } });
    const active = past.find((a) => a.status === 'IN_PROGRESS');
    if (active) return this.attempt(user, active.id);
    if (past.length >= e.maxAttempts) throw new BadRequestException('استُعملت كل المحاولات المسموحة');
    const due = new Date(Date.now() + e.durationMinutes * 60_000);
    try {
      const a = await this.prisma.examAttempt.create({ data: { examId, studentId, number: past.length + 1, dueAt: e.closesAt && e.closesAt < due ? e.closesAt : due, maxPoints: e.questions.reduce((n, q) => n + q.points, 0), events: { create: { userId: user.id, type: 'STARTED' } } } });
      return this.attempt(user, a.id);
    } catch (x) {
      if (x instanceof Prisma.PrismaClientKnownRequestError && x.code === 'P2002') throw new ConflictException('بدأ الاختبار في نافذة أخرى. حدّث الصفحة');
      throw x;
    }
  }

  private async load(id: string) {
    const a = await this.prisma.examAttempt.findUnique({ where: { id }, include: { answers: true, student: { select: { id: true, fullName: true } }, exam: { include: { ...examInclude, questions: { orderBy: { order: 'asc' } } } } } });
    if (!a) throw new NotFoundException('المحاولة غير موجودة');
    return a;
  }

  async attempt(user: AuthUser, id: string) {
    await this.expire({ id });
    const a = await this.load(id);
    const staff = user.role !== 'PARENT';
    if (staff) await this.scope.assertSectionSubjectAccess(user, a.exam.sectionSubjectId, 'write');
    else await this.scope.assertStudentAccess(user, a.studentId);
    const graded = a.status === 'GRADED';
    // مع محاولات باقية لا تُكشف الإجابات، وإلا حُفظت للمحاولة التالية
    const last = a.number >= a.exam.maxAttempts || a.exam.status === 'CLOSED';
    const key = staff || (graded && a.exam.showAnswers && last);
    const replies = new Map(a.answers.map((x) => [x.questionId, x]));
    const list = !staff && a.exam.shuffle ? mix(a.exam.questions, a.id) : a.exam.questions;
    return {
      id: a.id, number: a.number, status: a.status, onPaper: a.onPaper, startedAt: a.startedAt, dueAt: a.dueAt, submittedAt: a.submittedAt, secondsLeft: a.status === 'IN_PROGRESS' ? Math.max(0, Math.round((+a.dueAt - Date.now()) / 1000)) : 0,
      student: a.student, exam: { id: a.exam.id, title: a.exam.title, instructions: a.exam.instructions, subject: a.exam.sectionSubject.subject.name, passPercent: a.exam.passPercent },
      maxPoints: a.maxPoints, points: staff || graded ? a.points : null, percent: graded ? a.percent : null, passed: graded ? a.passed : null, feedback: staff || graded ? a.feedback : null,
      questions: list.map((q) => {
        const r = replies.get(q.id);
        return {
          id: q.id, part: q.part, type: q.type, prompt: q.prompt, points: q.points, imageId: q.imageId, options: !staff && a.exam.shuffle && q.type === 'CHOICE' ? mix(q.options, a.id + q.id) : q.options,
          // العمود الثاني يُعرض مخلوطاً دائماً، فترتيبه الأصلي هو الحل
          choices: q.type === 'MATCH' ? mix(q.answers, a.id + q.id) : undefined,
          reply: r?.reply ?? [], ...(key ? { answers: q.answers, explanation: q.explanation } : {}), ...(staff || graded ? { earned: r?.points ?? null, comment: r?.comment ?? null } : {}),
        };
      }),
      events: staff ? await this.prisma.examEvent.findMany({ where: { attemptId: id }, orderBy: { createdAt: 'asc' } }) : undefined,
    };
  }

  private async store(attemptId: string, questions: ExamQuestion[], replies: Reply[]) {
    const known = new Set(questions.map((q) => q.id));
    if (replies.some((r) => !known.has(r.questionId))) throw new BadRequestException('سؤال لا ينتمي إلى هذا الاختبار');
    await this.prisma.$transaction(replies.map((r) => this.prisma.examAnswer.upsert({ where: { attemptId_questionId: { attemptId, questionId: r.questionId } }, create: { attemptId, questionId: r.questionId, reply: r.reply }, update: { reply: r.reply } })));
  }

  private async mine(user: AuthUser, id: string) {
    const a = await this.load(id);
    if (user.role !== 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertStudentAccess(user, a.studentId);
    if (a.status !== 'IN_PROGRESS') throw new BadRequestException('سُلّمت هذه المحاولة');
    return a;
  }

  async save(user: AuthUser, id: string, replies: Reply[]) {
    const a = await this.mine(user, id);
    if (+a.dueAt + GRACE < Date.now()) {
      await this.finish(id, 'AUTO_SUBMITTED');
      throw new BadRequestException('انتهى وقت الاختبار، وسُلّم ما حُفظ من الإجابات');
    }
    await this.store(id, a.exam.questions, replies);
    return { savedAt: new Date() };
  }

  async submit(user: AuthUser, id: string, replies: Reply[]) {
    const a = await this.mine(user, id);
    if (+a.dueAt + GRACE >= Date.now()) await this.store(id, a.exam.questions, replies);
    await this.finish(id, 'SUBMITTED', user.id);
    return this.attempt(user, id);
  }

  /** يصحح ما يُصحح آلياً. updateMany بشرط الحالة يمنع التسليم مرتين */
  private async finish(id: string, type: string, userId?: string) {
    const a = await this.load(id);
    const manual = a.exam.questions.some((q) => q.type === 'WRITTEN');
    const won = await this.prisma.examAttempt.updateMany({ where: { id, status: 'IN_PROGRESS' }, data: { status: 'SUBMITTED', submittedAt: new Date() } });
    if (!won.count) return;
    await this.prisma.examEvent.create({ data: { attemptId: id, userId, type } });
    const replies = new Map((await this.prisma.examAnswer.findMany({ where: { attemptId: id } })).map((r) => [r.questionId, r.reply]));
    for (const q of a.exam.questions) {
      const points = autoGrade(q, replies.get(q.id) ?? []);
      if (points === null) continue;
      await this.prisma.examAnswer.upsert({ where: { attemptId_questionId: { attemptId: id, questionId: q.id } }, create: { attemptId: id, questionId: q.id, reply: [], points, auto: true }, update: { points, auto: true } });
    }
    if (!manual) await this.total(id, null);
    else {
      const teachers = await this.prisma.teachingAssignment.findMany({ where: { sectionSubjectId: a.exam.sectionSubjectId }, select: { teacher: { select: { userId: true } } } });
      await this.notify.notify(teachers.map((t) => t.teacher.userId), { type: 'EXAM', title: 'محاولة اختبار بانتظار التصحيح', body: a.exam.title, link: `/teacher/exams/${a.examId}` });
    }
  }

  private async total(id: string, userId: string | null, feedback?: string) {
    const a = await this.load(id);
    if (a.exam.questions.some((q) => a.answers.find((x) => x.questionId === q.id)?.points == null)) return false;
    const points = r2(a.answers.reduce((n, x) => n + (x.points ?? 0), 0)), percent = a.maxPoints ? Math.round((points / a.maxPoints) * 100) : 0;
    // النجاح من النسبة قبل التقريب، فلا يصير 59.6 ناجحاً من 60
    await this.prisma.examAttempt.update({ where: { id }, data: { status: 'GRADED', points, percent, passed: a.maxPoints > 0 && (points / a.maxPoints) * 100 >= a.exam.passPercent, gradedAt: new Date(), gradedById: userId, ...(feedback === undefined ? {} : { feedback: feedback || null }) } });
    await this.notify.notify(await this.notify.guardianUserIds([a.studentId]), { type: 'EXAM', title: 'صدرت نتيجة اختبار', body: a.exam.title, link: '/parent/exams' });
    return true;
  }

  // ------------------------------------------------------------ التصحيح
  async attempts(user: AuthUser, examId: string) {
    const e = await this.managed(user, examId);
    await this.expire({ examId });
    const [rows, students] = await Promise.all([
      this.prisma.examAttempt.findMany({ where: { examId }, include: { student: { select: { id: true, fullName: true } } }, orderBy: [{ student: { fullName: 'asc' } }, { number: 'asc' }] }),
      this.prisma.student.findMany({ where: { status: 'ACTIVE', enrollments: { some: { sectionId: e.sectionSubject.sectionId } } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }),
    ]);
    return { items: rows, students };
  }

  async grade(user: AuthUser, id: string, dto: { answers: { questionId: string; points: number; comment?: string }[]; feedback?: string }) {
    const a = await this.load(id);
    await this.managed(user, a.examId);
    if (a.status === 'IN_PROGRESS') throw new BadRequestException('لم تُسلّم المحاولة بعد');
    const changes: object[] = [];
    for (const g of dto.answers) {
      const q = a.exam.questions.find((x) => x.id === g.questionId);
      if (!q) throw new BadRequestException('سؤال لا ينتمي إلى هذا الاختبار');
      if (g.points > q.points) throw new BadRequestException(`درجة السؤال ${q.order + 1} أكبر من ${q.points}`);
      const old = a.answers.find((x) => x.questionId === q.id);
      if (old?.points !== g.points || (old?.comment ?? '') !== (g.comment ?? '')) changes.push({ questionId: q.id, from: old?.points ?? null, to: g.points });
    }
    await this.prisma.$transaction([
      ...dto.answers.map((g) => this.prisma.examAnswer.upsert({ where: { attemptId_questionId: { attemptId: id, questionId: g.questionId } }, create: { attemptId: id, questionId: g.questionId, reply: [], points: g.points, comment: g.comment || null }, update: { points: g.points, auto: false, comment: g.comment || null } })),
      this.prisma.examEvent.create({ data: { attemptId: id, userId: user.id, type: a.status === 'GRADED' ? 'REGRADED' : 'GRADED', details: changes as Prisma.InputJsonValue } }),
    ]);
    if (!(await this.total(id, user.id, dto.feedback))) await this.prisma.examAttempt.update({ where: { id }, data: { feedback: dto.feedback || null } });
    await this.audit.log({ userId: user.id, action: 'EXAM_GRADED', entity: 'ExamAttempt', entityId: id, details: { exam: a.exam.title, student: a.student.fullName, changes: changes.length } });
    return this.attempt(user, id);
  }

  /** اختبار ورقي: يدخل المعلم إجابات الطالب، ثم يصحح الكتابي منها */
  async onPaper(user: AuthUser, examId: string, dto: { studentId: string; replies: Reply[] }) {
    const e = await this.managed(user, examId);
    if (e.status === 'DRAFT') throw new BadRequestException('انشر الاختبار أولاً');
    if (!(await this.prisma.enrollment.count({ where: { studentId: dto.studentId, sectionId: e.sectionSubject.sectionId } }))) throw new BadRequestException('الطالب ليس في هذا المستوى');
    await this.expire({ examId, studentId: dto.studentId });
    const [n, questions] = await Promise.all([this.prisma.examAttempt.count({ where: { examId, studentId: dto.studentId } }), this.prisma.examQuestion.findMany({ where: { examId } })]);
    if (n >= e.maxAttempts) throw new BadRequestException('استُعملت كل المحاولات المسموحة');
    const a = await this.prisma.examAttempt.create({ data: { examId, studentId: dto.studentId, number: n + 1, onPaper: true, dueAt: new Date(Date.now() + 60_000), maxPoints: questions.reduce((x, q) => x + q.points, 0), events: { create: { userId: user.id, type: 'ENTERED_ON_PAPER' } } } });
    await this.store(a.id, questions, dto.replies);
    await this.finish(a.id, 'SUBMITTED', user.id);
    return this.attempt(user, a.id);
  }

  /** ينقل أفضل نتيجة لكل طالب إلى دفتر العلامات كتقييم مسودة، فيمر باعتماد الإدارة المعتاد */
  async toGradebook(user: AuthUser, id: string, dto: { termId: string; weight: number }) {
    const e = await this.managed(user, id);
    if (e.assessmentId && (await this.prisma.assessment.count({ where: { id: e.assessmentId } }))) throw new ConflictException('نُقلت نتائج هذا الاختبار من قبل');
    if (await this.prisma.examAttempt.count({ where: { examId: id, status: { not: 'GRADED' } } })) throw new BadRequestException('توجد محاولات لم يكتمل تصحيحها');
    const rows = await this.prisma.examAttempt.findMany({ where: { examId: id } });
    if (!rows.length) throw new BadRequestException('لا نتائج لنقلها');
    const term = await this.prisma.term.findUnique({ where: { id: dto.termId } });
    if (!term || term.yearId !== e.sectionSubject.section.yearId) throw new BadRequestException('الفصل الدراسي غير صحيح');
    const best = new Map<string, number>();
    for (const r of rows) best.set(r.studentId, Math.max(best.get(r.studentId) ?? 0, r.points ?? 0));
    const teacherId = user.teacherId ?? (await this.prisma.teachingAssignment.findFirst({ where: { sectionSubjectId: e.sectionSubjectId } }))?.teacherId ?? null;
    const a = await this.prisma.$transaction(async (tx) => {
      const x = await tx.assessment.create({ data: { sectionSubjectId: e.sectionSubjectId, termId: term.id, teacherId, title: e.title, type: 'QUIZ', maxScore: rows[0].maxPoints, weight: dto.weight, date: today() < toDateOnly(term.endDate) ? today() : term.endDate, scores: { create: [...best].map(([studentId, value]) => ({ studentId, value })) } } });
      await tx.exam.update({ where: { id }, data: { assessmentId: x.id } });
      return x;
    });
    await this.audit.log({ userId: user.id, action: 'EXAM_TO_GRADEBOOK', entity: 'Exam', entityId: id, details: { title: e.title, students: best.size, section: groupName(e.sectionSubject.section) } });
    return { assessmentId: a.id, students: best.size, message: 'نُقلت النتائج مسودة إلى دفتر العلامات' };
  }
}
