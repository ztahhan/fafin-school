import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Achievement, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { ATTENDED, toDateOnly, today } from '../../common/utils';
import { rankOf } from '../learning/learning.module';
import { DesignService } from './design.module';
import { SUGGESTED } from './suggested';

const DAY = 86_400_000;
/** الشروط المتاحة. لا شرط يرتبط بالشراء، والمشاركة منفصلة عن التعلم */
export const RULES = {
  LESSONS_ATTENDED: 'PARTICIPATION', HOMEWORK_DONE: 'PARTICIPATION', POINTS: 'PARTICIPATION',
  LESSONS_MASTERED: 'LEARNING', CURRICULUM_DONE: 'LEARNING', EXAMS_PASSED: 'LEARNING', SKILL_PERCENT: 'LEARNING', QURAN_MEMORIZED: 'LEARNING', CERTIFICATES: 'LEARNING',
  MANUAL: null,
} as const;
/** قيمة واحدة تُقارن بالمطلوب، لا عدد يتكرر */
const PERCENT = ['CURRICULUM_DONE', 'SKILL_PERCENT'];
type Input = Omit<Prisma.AchievementUncheckedCreateInput, 'startsOn' | 'endsOn' | 'designIds'> & { startsOn?: string | null; endsOn?: string | null; designIds?: string[] };

/** محرك الإنجازات: تعريفها، وتقييم شروطها، ومنحها، ومعرض الطالب */
@Injectable()
export class AchievementsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private scope: ScopeService, private designs: DesignService) {}

  // ------------------------------------------------------------ التعريف
  list() {
    return this.prisma.achievement.findMany({ orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }], include: { _count: { select: { awards: { where: { status: 'GRANTED' } } } } } });
  }
  async save(user: AuthUser, id: string | null, d: Input) {
    const old = id ? await this.prisma.achievement.findUnique({ where: { id }, include: { _count: { select: { awards: true } } } }) : null;
    if (id && !old) throw new NotFoundException('الإنجاز غير موجود');
    if (old?._count.awards && old.rule !== d.rule) throw new BadRequestException('مُنح هذا الإنجاز لطلاب، فلا يتغير شرطه. أنشئ إنجازاً جديداً');
    if (['MEDAL', 'TROPHY'].includes(d.kind) && !d.tier) throw new BadRequestException('اختر ذهبية أو فضية أو برونزية');
    if (d.rule === 'CURRICULUM_DONE' && !d.curriculumId) throw new BadRequestException('اختر المنهاج');
    if (d.rule === 'SKILL_PERCENT' && !d.skill) throw new BadRequestException('اختر المهارة');
    if (PERCENT.includes(d.rule) && (d.target ?? 0) > 100) throw new BadRequestException('النسبة لا تزيد على 100');
    if (d.startsOn && d.endsOn && d.endsOn < d.startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (d.designIds?.length) await this.designs.assertUsable(d.designIds, 'REWARD');
    const data = {
      ...d, tier: ['MEDAL', 'TROPHY'].includes(d.kind) ? d.tier : null, startsOn: d.startsOn ? toDateOnly(d.startsOn) : null, endsOn: d.endsOn ? toDateOnly(d.endsOn) : null, maxAwards: PERCENT.includes(d.rule) ? 1 : d.maxAwards,
      // فئة الإنجاز من شرطه: الحضور لا يُعرض إتقاناً
      category: RULES[d.rule as keyof typeof RULES] ?? d.category ?? 'PARTICIPATION',
    };
    const r = id ? await this.prisma.achievement.update({ where: { id }, data }) : await this.prisma.achievement.create({ data });
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENT_SAVED', entity: 'Achievement', entityId: r.id, details: { name: r.nameAr, rule: r.rule, target: r.target, active: r.isActive } });
    return r;
  }
  async remove(user: AuthUser, id: string) {
    if (await this.prisma.studentAward.count({ where: { achievementId: id } })) throw new BadRequestException('مُنح هذا الإنجاز لطلاب. أوقفه بدل حذفه');
    await this.prisma.achievement.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENT_DELETED', entity: 'Achievement', entityId: id });
    return { message: 'حُذف الإنجاز' };
  }
  /** تُضاف متوقفة. تكرار الضغط لا يكررها ولا يغيّر ما عدّلته الإدارة */
  async addSuggested(user: AuthUser) {
    const subjects = new Map((await this.prisma.subject.findMany({ where: { code: { in: SUGGESTED.flatMap((s) => s.subject ?? []) } }, select: { id: true, code: true } })).map((s) => [s.code, s.id]));
    const rows = SUGGESTED.filter((s) => !s.subject || subjects.has(s.subject)).map(({ ar, en, subject, ...s }, i) => ({ ...s, nameAr: ar[0], descriptionAr: ar[1], nameEn: en[0], descriptionEn: en[1], subjectId: subject ? subjects.get(subject) : null, category: RULES[s.rule as keyof typeof RULES]!, sortOrder: i }));
    const { count } = await this.prisma.achievement.createMany({ data: rows, skipDuplicates: true });
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENTS_SUGGESTED', entity: 'Achievement', details: { count } });
    return { message: count ? `أُضيفت إنجازات عددها ${count}، وهي متوقفة حتى تشغّلها` : 'المجموعة المقترحة مضافة من قبل', count };
  }

  // ------------------------------------------------------------ الشروط
  /** كم حقق الطالب من شرط الإنجاز، ضمن مدته إن حُددت */
  private async measure(studentId: string, a: Achievement): Promise<number> {
    const at = a.startsOn || a.endsOn ? { gte: a.startsOn ?? undefined, lt: a.endsOn ? new Date(+a.endsOn + DAY) : undefined } : undefined, subject = a.subjectId ?? undefined;
    switch (a.rule) {
      case 'LESSONS_ATTENDED': return this.prisma.attendanceRecord.count({ where: { studentId, status: { in: [...ATTENDED] }, session: { date: at, ...(subject ? { sectionSubject: { subjectId: subject } } : {}) } } });
      case 'HOMEWORK_DONE': return this.prisma.homeworkStatus.count({ where: { studentId, status: { in: ['SUBMITTED', 'LATE'] }, updatedAt: at, ...(subject ? { homework: { sectionSubject: { subjectId: subject } } } : {}) } });
      case 'POINTS': return (await this.prisma.studentPoint.aggregate({ where: { studentId, createdAt: at }, _sum: { points: true } }))._sum.points ?? 0;
      case 'LESSONS_MASTERED': return this.prisma.lessonProgress.count({ where: { studentId, masteredAt: at ?? { not: null }, lesson: { unit: { curriculumId: a.curriculumId ?? undefined, ...(subject ? { curriculum: { subjectId: subject } } : {}) } } } });
      case 'CURRICULUM_DONE': {
        const enr = await this.scope.studentEnrollment(studentId);
        const where = { status: 'APPROVED' as const, isVisible: true, unit: { curriculumId: a.curriculumId!, isVisible: true, levelId: enr?.section.gradeLevel.learningLevelId ?? undefined } };
        const [all, done] = await Promise.all([this.prisma.lesson.count({ where }), this.prisma.lessonProgress.count({ where: { studentId, masteredAt: { not: null }, lesson: where } })]);
        return all ? Math.floor((done / all) * 100) : 0;
      }
      case 'EXAMS_PASSED': return (await this.prisma.examAttempt.findMany({ where: { studentId, status: 'GRADED', passed: true, examId: a.examId ?? undefined, gradedAt: at, ...(subject ? { exam: { sectionSubject: { subjectId: subject } } } : {}) }, distinct: ['examId'], select: { examId: true } })).length;
      case 'SKILL_PERCENT': return (await this.prisma.skillAssessment.findFirst({ where: { studentId, skill: a.skill!, subjectId: subject, createdAt: at }, orderBy: { createdAt: 'desc' } }))?.percent ?? 0;
      case 'QURAN_MEMORIZED': return this.prisma.memorizationRecord.count({ where: { studentId, completedOn: at ?? { not: null } } });
      case 'CERTIFICATES': return this.prisma.certificate.count({ where: { studentId, status: 'ISSUED', issuedOn: at } });
      default: return 0;
    }
  }
  private times = (a: Achievement, value: number) => Math.min(a.maxAwards, PERCENT.includes(a.rule) ? Number(value >= a.target) : Math.floor(value / a.target));

  /** يمنح ما تحقق ولم يُمنح. الرقم المتسلسل فريد، فلا يتكرر مع طلبين معاً، وما أُلغي لا يعود وحده */
  async evaluate(studentId: string, defs?: Achievement[]) {
    const list = defs ?? (await this.active());
    if (!list.length) return { stage: await this.designs.stageOf(studentId), progress: new Map<string, number>() };
    const stage = await this.designs.stageOf(studentId), progress = new Map<string, number>();
    const have = await this.prisma.studentAward.groupBy({ by: ['achievementId'], where: { studentId }, _count: true });
    for (const a of list.filter((x) => !x.stage || x.stage === stage)) {
      const n = have.find((h) => h.achievementId === a.id)?._count ?? 0;
      if (n >= a.maxAwards) continue;
      const value = await this.measure(studentId, a);
      progress.set(a.id, value);
      for (let seq = n + 1; seq <= this.times(a, value); seq++) await this.give(a, studentId, stage, { seq, automatic: true });
    }
    return { stage, progress };
  }
  private active() {
    const t = today();
    return this.prisma.achievement.findMany({ where: { isActive: true, rule: { not: 'MANUAL' }, AND: [{ OR: [{ startsOn: null }, { startsOn: { lte: t } }] }, { OR: [{ endsOn: null }, { endsOn: { gte: new Date(+t - 7 * DAY) } }] }] } });
  }
  async evaluateAll() {
    const defs = await this.active();
    if (!defs.length) return 0;
    const students = await this.prisma.student.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
    for (const s of students) await this.evaluate(s.id, defs);
    return students.length;
  }

  private async give(a: Achievement, studentId: string, stage: string, o: { seq: number; automatic: boolean; note?: string; by?: string }) {
    const pending = a.needsApproval;
    const snapshot = { kind: a.kind, tier: a.tier, category: a.category, icon: a.icon, nameAr: a.nameAr, nameEn: a.nameEn, descriptionAr: a.descriptionAr, descriptionEn: a.descriptionEn, design: await this.designs.pick('REWARD', a.designIds, stage) };
    const { count } = await this.prisma.studentAward.createMany({ data: [{ achievementId: a.id, studentId, seq: o.seq, status: pending ? 'PENDING' : 'GRANTED', stage, snapshot, automatic: o.automatic, note: o.note, awardedById: o.by, grantedAt: pending ? null : new Date() }], skipDuplicates: true });
    if (!count) return false;
    if (pending) await this.notify.notify(await this.notify.adminUserIds('rewards.manage'), { type: 'REWARD_PENDING', title: 'إنجاز ينتظر الاعتماد', body: a.nameAr, link: '/admin/rewards?tab=awards' });
    else await this.tell(studentId, a.nameAr);
    return true;
  }
  private async tell(studentId: string, name: string) {
    await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'ACHIEVEMENT', title: 'إنجاز جديد', body: name, link: '/parent/achievements' });
  }

  // ------------------------------------------------------------ المنح والقرار
  async award(user: AuthUser, d: { achievementId: string; studentIds: string[]; note?: string }) {
    const a = await this.prisma.achievement.findUnique({ where: { id: d.achievementId } });
    if (!a?.isActive) throw new BadRequestException('الإنجاز متوقف أو غير موجود');
    if (a.rule !== 'MANUAL' && user.role !== 'ADMIN') throw new ForbiddenException('هذا الإنجاز يُمنح تلقائياً عند تحقق شرطه');
    let n = 0;
    for (const studentId of new Set(d.studentIds)) {
      await this.scope.assertStudentAccess(user, studentId);
      const stage = await this.designs.stageOf(studentId);
      if (a.stage && a.stage !== stage) throw new BadRequestException('هذا الإنجاز لمرحلة عمرية أخرى');
      const last = await this.prisma.studentAward.aggregate({ where: { achievementId: a.id, studentId }, _max: { seq: true } }), seq = (last._max.seq ?? 0) + 1;
      if (seq > a.maxAwards) throw new BadRequestException('نال الطالب هذا الإنجاز من قبل');
      if (await this.give(a, studentId, stage, { seq, automatic: false, note: d.note, by: user.id })) n++;
    }
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENT_AWARDED', entity: 'Achievement', entityId: a.id, details: { students: d.studentIds, note: d.note } });
    return { message: a.needsApproval ? 'أُرسل الإنجاز إلى الإدارة للاعتماد' : 'مُنح الإنجاز', count: n };
  }
  async decide(user: AuthUser, id: string, approve: boolean) {
    const a = await this.prisma.studentAward.findUnique({ where: { id }, include: { achievement: true } });
    const r = await this.prisma.studentAward.updateMany({ where: { id, status: 'PENDING' }, data: approve ? { status: 'GRANTED', grantedAt: new Date(), awardedById: user.id } : { status: 'REJECTED', awardedById: user.id } });
    if (!a || !r.count) throw new BadRequestException('حُسم هذا الطلب من قبل');
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENT_DECIDED', entity: 'StudentAward', entityId: id, details: { approve } });
    if (approve) await this.tell(a.studentId, a.achievement.nameAr);
    return { message: approve ? 'اعتُمد الإنجاز' : 'رُفض الإنجاز' };
  }
  async revoke(user: AuthUser, id: string, reason: string) {
    const r = await this.prisma.studentAward.updateMany({ where: { id, status: 'GRANTED' }, data: { status: 'REVOKED', revokedAt: new Date(), revokeReason: reason } });
    if (!r.count) throw new BadRequestException('الإنجاز غير ممنوح');
    await this.audit.log({ userId: user.id, action: 'ACHIEVEMENT_REVOKED', entity: 'StudentAward', entityId: id, details: { reason } });
    return { message: 'سُحب الإنجاز وبقي في السجل' };
  }
  async awards(q: { status?: string; page?: number; search?: string }) {
    const page = q.page ?? 1, take = 50, where: Prisma.StudentAwardWhereInput = { status: q.status, ...(q.search ? { student: { fullName: { contains: q.search, mode: 'insensitive' } } } : {}) };
    const [items, total] = await Promise.all([this.prisma.studentAward.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take, include: { student: { select: { id: true, fullName: true } } } }), this.prisma.studentAward.count({ where })]);
    return { items, total, page, pageSize: take };
  }
  async setStage(user: AuthUser, studentId: string, stage: string | null) {
    await this.scope.assertStudentAccess(user, studentId);
    await this.prisma.student.update({ where: { id: studentId }, data: { rewardStage: stage } });
    await this.audit.log({ userId: user.id, action: 'REWARD_STAGE_SET', entity: 'Student', entityId: studentId, details: { stage } });
    return { message: 'يُطبّق التصميم على المكافآت القادمة، وتبقى السابقة كما هي' };
  }

  // ------------------------------------------------------------ معرض الطالب
  /** لا مقارنة بطفل آخر: ما ناله الطالب، وما بقي له */
  async gallery(user: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(user, studentId);
    const defs = await this.active(), { stage, progress } = await this.evaluate(studentId, defs), t = today();
    const [student, awards, badges, points, soon, certificates] = await Promise.all([
      this.prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { id: true, fullName: true, rewardStage: true } }),
      this.prisma.studentAward.findMany({ where: { studentId, status: 'GRANTED' }, orderBy: { grantedAt: 'desc' }, select: { id: true, achievementId: true, seq: true, stage: true, snapshot: true, note: true, grantedAt: true } }),
      this.prisma.studentBadge.findMany({ where: { studentId }, orderBy: { awardedAt: 'desc' } }),
      this.prisma.studentPoint.aggregate({ where: { studentId }, _sum: { points: true } }),
      this.prisma.achievement.findMany({ where: { isActive: true, startsOn: { gt: t }, OR: [{ stage: null }, { stage }] }, orderBy: { startsOn: 'asc' }, take: 20 }),
      this.prisma.certificate.count({ where: { studentId, status: 'ISSUED' } }),
    ]);
    const face = (a: Achievement) => ({ id: a.id, kind: a.kind, tier: a.tier, category: a.category, icon: a.icon, nameAr: a.nameAr, nameEn: a.nameEn, descriptionAr: a.descriptionAr, descriptionEn: a.descriptionEn, rule: a.rule, target: a.target });
    const total = points._sum.points ?? 0, open = defs.filter((a) => progress.has(a.id) && !(a.endsOn && a.endsOn < t));
    return {
      student: { id: student.id, fullName: student.fullName }, stage, chosenStage: user.role === 'ADMIN' ? student.rewardStage : undefined, points: total, ...rankOf(total), certificates,
      earned: awards.map((a) => ({ ...a, note: a.note })),
      badges: badges.map((b) => ({ code: b.code, awardedAt: b.awardedAt })),
      locked: await Promise.all(open.map(async (a) => {
        const count = awards.filter((x) => x.achievementId === a.id).length, value = progress.get(a.id)!;
        return { ...face(a), value: Math.min(value, a.target * (count + 1)), next: a.target * (PERCENT.includes(a.rule) ? 1 : count + 1), endsOn: a.endsOn, design: await this.designs.pick('REWARD', a.designIds, stage) };
      })).then((l) => l.filter((x) => x.value < x.next).sort((a, b) => b.value / b.next - a.value / a.next)),
      upcoming: soon.map((a) => ({ ...face(a), startsOn: a.startsOn })),
    };
  }
}
