import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz } from '../../common/timezone';
import { CreditsService } from '../credits/credits.service';
import { ZoomService } from '../zoom/zoom.module';
import { include, Lesson, ScheduleService, studentsOf, Tx } from './schedule.service';
import { scheduleSettings } from './settings';

/** معايير المفاضلة، تُطبّق بالترتيب الذي تختاره الإدارة */
export const CRITERIA = ['SAME_LEVEL', 'PREFERRED', 'KNOWS_LEVEL', 'LOW_LOAD'] as const;
interface Candidate { teacherId: string; fullName: string; eligible: boolean; reasons: string[]; sameLevel: boolean; preferred: boolean; knowsLevel: boolean; weekMinutes: number }

/** بديل المعلم الغائب: البحث والمفاضلة والتعيين. لا يُلغي حصة ولا يعيّن من لا يدرّس المادة */
@Injectable()
export class ReplacementService {
  constructor(private prisma: PrismaService, private s: ScheduleService, private audit: AuditService, private notify: NotifyService, private credits: CreditsService, private zoom: ZoomService) {}

  private async lesson(id: string, tx: Tx = this.prisma) {
    const l = await tx.scheduledLesson.findUnique({ where: { id }, include });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    return l;
  }

  /** كل من يدرّس المادة، ومن لا يصلح منهم وسببه */
  async candidates(l: Lesson, tx: Tx = this.prisma): Promise<Candidate[]> {
    const subjectId = l.sectionSubject.subjectId, stage = l.section.gradeLevel.stage;
    const before = await tx.lessonReplacement.findMany({ where: { lessonId: l.id }, select: { fromTeacherId: true } });
    const rows = await tx.teacher.findMany({
      where: { id: { notIn: [l.teacherId, ...before.map((x) => x.fromTeacherId)] }, archivedAt: null, canSubstitute: true, user: { isActive: true }, OR: [{ subjects: { some: { subjectId } } }, { assignments: { some: { sectionSubject: { subjectId } } } }] },
      include: { user: { select: { fullName: true } }, subjects: { where: { subjectId } }, assignments: { where: { sectionSubject: { sectionId: l.sectionId } }, select: { sectionSubjectId: true } } },
    });
    const out: Candidate[] = [];
    for (const t of rows) {
      const who = { yearId: l.yearId, teacherId: t.id, sectionId: l.sectionId, students: studentsOf(l) };
      const clash = (await this.s.clashes(tx, who, [l], [l.id]))[0], soft = (await this.s.warnings(who, [l], { except: [l.id] }))[0].filter((w) => ['TEACHER_TIME', 'BREAK', 'LOAD'].includes(w.code));
      const reasons = [...(t.stages.length && !t.stages.includes(stage) ? ['المرحلة العمرية ليست من مراحله'] : []), ...new Set(clash.map((c) => c.message)), ...soft.map((w) => w.message)];
      out.push({ teacherId: t.id, fullName: t.user.fullName, eligible: !reasons.length, reasons, sameLevel: t.assignments.some((a) => a.sectionSubjectId === l.sectionSubjectId), preferred: t.subjects.some((x) => x.preferred), knowsLevel: t.assignments.length > 0, weekMinutes: await this.s.weekMinutes(t.id, l.date, tx) });
    }
    const order = (await scheduleSettings(this.prisma)).replacementOrder, score = (c: Candidate, k: string) => (k === 'SAME_LEVEL' ? Number(c.sameLevel) : k === 'PREFERRED' ? Number(c.preferred) : k === 'KNOWS_LEVEL' ? Number(c.knowsLevel) : -c.weekMinutes);
    return out.sort((a, b) => Number(b.eligible) - Number(a.eligible) || order.reduce((n, k) => n || score(b, k) - score(a, k), 0) || a.fullName.localeCompare(b.fullName, 'ar'));
  }

  // ------------------------------------------------------------ الطلب
  /** المعلم يبلّغ أنه لا يستطيع إعطاء حصة بعينها، أو تطلب الإدارة بديلاً */
  async report(user: AuthUser, lessonId: string, reason: string) {
    const l = await this.s.editable(user, lessonId);
    if (l.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
    if (user.role === 'ADMIN' && !user.permissions.includes('timetable.manage')) throw new ForbiddenException(NO_ACCESS);
    if (l.replacements.length) throw new ConflictException('طُلب بديل لهذه الحصة من قبل');
    const r = await this.open(l, { reason, requestedById: user.id });
    return { message: r.assigned ? `عُيّن ${r.assigned} بديلاً` : 'سُجّل الطلب وأُبلغت الإدارة', id: r.id, assigned: r.assigned };
  }

  /** يفتح الطلب، ثم يعيّن الأنسب إن فوّضت الإدارة النظام، وإلا يرفعه إليها */
  private async open(l: Lesson, d: { reason: string; leaveId?: string; requestedById: string | null; quiet?: boolean }) {
    const r = await this.s.locked(async (tx) => {
      if (await tx.lessonReplacement.count({ where: { lessonId: l.id, status: 'PENDING' } })) return null;
      return tx.lessonReplacement.create({ data: { lessonId: l.id, fromTeacherId: l.teacherId, reason: d.reason, leaveId: d.leaveId, requestedById: d.requestedById } });
    });
    if (!r) return { id: null, assigned: null, best: null };
    await this.audit.log({ userId: d.requestedById, action: 'REPLACEMENT_REQUESTED', entity: 'ScheduledLesson', entityId: l.id, details: { teacher: l.teacher.user.fullName, startsAt: l.startsAt, reason: d.reason } });
    const best = (await this.candidates(l)).find((c) => c.eligible);
    if (best && (await scheduleSettings(this.prisma)).replacementMode === 'AUTO') {
      try {
        await this.assign(null, r.id, best.teacherId);
        return { id: r.id, assigned: best.fullName, best: best.fullName };
      } catch {
        // انشغل بين البحث والتعيين: يبقى الطلب للإدارة
      }
    }
    if (!d.quiet) await this.notify.notify(await this.notify.adminUserIds('timetable.manage'), { type: 'REPLACEMENT', title: best ? 'حصة تحتاج إلى بديل' : 'لا بديل متاحاً لحصة', body: `${this.s.name(l)} — ${localTime(l.startsAt, schoolTz()).text}${best ? `. الأنسب: ${best.fullName}` : ''}`, link: '/admin/timetable?view=replacements' });
    return { id: r.id, assigned: null, best: best?.fullName ?? null };
  }

  /** كل حصة قائمة في غياب معتمد. يُعاد دورياً لأن حصص الجدول تتولد لاحقاً */
  async coverLeaves(leaveId?: string) {
    if ((await scheduleSettings(this.prisma)).replacementMode === 'OFF') return 0;
    const now = new Date();
    const leaves = await this.prisma.teacherLeave.findMany({ where: { id: leaveId, status: 'APPROVED', endsAt: { gt: now } } });
    let n = 0;
    for (const v of leaves) {
      const lessons = await this.prisma.scheduledLesson.findMany({ where: { teacherId: v.teacherId, status: 'SCHEDULED', startsAt: { gt: now, lt: v.endsAt }, endsAt: { gt: v.startsAt }, replacements: { none: { fromTeacherId: v.teacherId, status: { in: ['PENDING', 'DISMISSED'] } } } }, include, orderBy: { startsAt: 'asc' } });
      let waiting = 0, none = 0;
      for (const l of lessons) {
        const r = await this.open(l, { reason: v.note || 'غياب معتمد', leaveId: v.id, requestedById: v.decidedById, quiet: true });
        if (r.id && !r.assigned) { waiting++; if (!r.best) none++; }
        n++;
      }
      // إشعار واحد للغياب كله، لا إشعار لكل حصة
      if (waiting) await this.notify.notify(await this.notify.adminUserIds('timetable.manage'), { type: 'REPLACEMENT', title: 'حصص تحتاج إلى بديل', body: `${lessons[0].teacher.user.fullName} — عدد الحصص ${waiting}${none ? `، منها بلا بديل متاح ${none}` : ''}`, link: '/admin/timetable?view=replacements' });
    }
    return n;
  }
  /** رُفض الغياب أو حُذف: لا حاجة إلى بديل لم يُعيّن بعد */
  withdraw(leaveId: string, userId: string) {
    return this.prisma.lessonReplacement.updateMany({ where: { leaveId, status: 'PENDING' }, data: { status: 'DISMISSED', resolvedAt: new Date(), resolvedById: userId } });
  }
  /** بدأت الحصة أو أُلغيت ولم يُعيّن بديل */
  expire() {
    return this.prisma.lessonReplacement.updateMany({ where: { status: 'PENDING', lesson: { OR: [{ startsAt: { lte: new Date() } }, { status: 'CANCELLED' }] } }, data: { status: 'EXPIRED', resolvedAt: new Date() } });
  }

  // ------------------------------------------------------------ القرار
  /** user فارغ: عيّنه النظام بتفويض الإدارة. force: تجاوز الإدارة لأوقات البديل أو حدّه، لا للمادة ولا للتعارض */
  async assign(user: AuthUser | null, id: string, teacherId: string, force = false) {
    const r = await this.prisma.lessonReplacement.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('الطلب غير موجود');
    const old = await this.lesson(r.lessonId);
    const done = await this.s.locked(async (tx) => {
      const now = await tx.lessonReplacement.findUniqueOrThrow({ where: { id } }), l = await this.lesson(r.lessonId, tx);
      if (now.status !== 'PENDING') throw new ConflictException('حُسم هذا الطلب من قبل');
      if (l.status === 'CANCELLED' || l.startsAt <= new Date()) throw new BadRequestException('بدأت هذه الحصة أو أُلغيت');
      const c = (await this.candidates(l, tx)).find((x) => x.teacherId === teacherId);
      if (!c) throw new BadRequestException('هذا المعلم لا يدرّس المادة أو لا يقبل الإنابة');
      if (!c.eligible) {
        const hard = c.reasons.find((x) => x.startsWith('تعارض'));
        if (hard) throw new ConflictException(hard);
        if (!force) return { needsConfirm: true as const, warnings: c.reasons };
      }
      const lesson = await this.s.write(tx, l.id, l.updatedAt, { teacherId, isPinned: l.timetableEntryId ? true : undefined, confirmedAt: new Date(), changedById: user?.id ?? null });
      await tx.lessonReplacement.update({ where: { id }, data: { status: 'ASSIGNED', toTeacherId: teacherId, automatic: !user, resolvedById: user?.id, resolvedAt: new Date(), basis: { sameLevel: c.sameLevel, preferred: c.preferred, knowsLevel: c.knowsLevel, weekMinutes: c.weekMinutes, overridden: c.reasons } } });
      await this.credits.mark(tx, [l.id], 'REPLACED', user?.id ?? null);
      return { lesson, name: c.fullName };
    });
    if ('needsConfirm' in done) return done;
    // الاجتماع ينتقل مع الحصة: مضيفه المعلم البديل لا الغائب
    await this.zoom.moved([r.lessonId]);
    const l = done.lesson!, at = localTime(l.startsAt, schoolTz()).text;
    await this.audit.log({ userId: user?.id, action: 'TEACHER_REPLACED', entity: 'ScheduledLesson', entityId: l.id, details: { from: old.teacher.user.fullName, to: done.name, startsAt: l.startsAt, reason: r.reason, automatic: !user } });
    await this.s.tell(user, l, 'TEACHER', 'معلم بديل للحصة', (t) => `${this.s.name(l)} — ${t(l.startsAt)}. المعلم: ${done.name}`);
    await this.notify.notify([old.teacher.user.id], { type: 'REPLACEMENT', title: 'عُيّن بديل لحصتك', body: `${this.s.name(l)} — ${at}`, link: '/teacher/timetable' });
    if (!user) await this.notify.notify(await this.notify.adminUserIds('timetable.manage'), { type: 'REPLACEMENT', title: 'عيّن النظام معلماً بديلاً', body: `${this.s.name(l)} — ${at}. ${done.name}`, link: '/admin/timetable?view=replacements' });
    return { message: 'عُيّن المعلم البديل وأُبلغ أولياء الأمور' };
  }

  async dismiss(user: AuthUser, id: string) {
    const r = await this.prisma.lessonReplacement.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'DISMISSED', resolvedById: user.id, resolvedAt: new Date() } });
    if (!r.count) throw new BadRequestException('حُسم هذا الطلب من قبل');
    await this.audit.log({ userId: user.id, action: 'REPLACEMENT_DISMISSED', entity: 'LessonReplacement', entityId: id });
    return { message: 'أُغلق الطلب وبقيت الحصة مع معلمها' };
  }

  async list(user: AuthUser, status?: string) {
    const rows = await this.prisma.lessonReplacement.findMany({ where: { status }, orderBy: [{ createdAt: 'desc' }], take: 200, include: { lesson: { include }, fromTeacher: { include: { user: { select: { fullName: true } } } }, toTeacher: { include: { user: { select: { fullName: true } } } } } });
    const actors = await this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.resolvedById ?? []) } }, select: { id: true, fullName: true } });
    return rows.map((r) => ({ id: r.id, status: r.status, reason: r.reason, automatic: r.automatic, createdAt: r.createdAt, resolvedAt: r.resolvedAt, resolvedBy: actors.find((a) => a.id === r.resolvedById)?.fullName ?? null, from: r.fromTeacher.user.fullName, to: r.toTeacher?.user.fullName ?? null, lesson: this.s.view(user, r.lesson) }));
  }
  async options(id: string) {
    const r = await this.prisma.lessonReplacement.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('الطلب غير موجود');
    return this.candidates(await this.lesson(r.lessonId));
  }
  /** تاريخ معلمي الحصة، للموظفين */
  history(user: AuthUser, lessonId: string) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    return this.prisma.lessonReplacement.findMany({ where: { lessonId }, orderBy: { createdAt: 'asc' }, select: { id: true, status: true, reason: true, automatic: true, createdAt: true, resolvedAt: true, fromTeacher: { select: { user: { select: { fullName: true } } } }, toTeacher: { select: { user: { select: { fullName: true } } } } } });
  }
}
