import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LessonKind, Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz, zonedToUtc } from '../../common/timezone';
import { toDateOnly } from '../../common/utils';
import { ZoomService } from '../zoom/zoom.module';
import { MeetingsService } from '../meetings/meetings.service';
import { include, iso, Lesson, ScheduleService, Span, studentsOf, Tx, Who } from './schedule.service';
import { CancelBy, CreditsService } from '../credits/credits.service';
import { ReplacementService } from './replacement.service';
import { scheduleSettings, Warning } from './settings';

const DAY = 86_400_000, MIN = 60_000;
const MAX_OCCURRENCES = 200;
export type Scope = 'ONE' | 'FOLLOWING' | 'ALL';
interface Repeat { frequency: 'DAILY' | 'WEEKLY'; interval?: number; weekdays?: number[]; until?: string; count?: number }
interface Plan {
  sectionSubjectId: string; teacherId?: string; studentIds?: string[]; title?: string; description?: string; date: string; startTime: string; durationMinutes: number; timezone?: string;
  room?: string; online?: boolean; meetingProvider?: string | null; repeat?: Repeat; skipDates?: string[]; overrides?: { date: string; startTime: string }[]; confirm?: boolean; isTrial?: boolean; makeupForId?: string;
}
/** موعد واحد في الفحص. issues تمنع الحفظ، و warnings تحتاج إلى تأكيد */
interface Occurrence extends Span { date: string; startTime: string; issues: string[]; warnings: string[]; lessonId?: string }

/** الحصص بوقت حر والسلاسل المتكررة والغياب والتعارضات. القواعد المشتركة (التعارض والإشعار) في ScheduleService */
@Injectable()
export class PlannerService {
  constructor(private prisma: PrismaService, private s: ScheduleService, private scope: ScopeService, private audit: AuditService, private notify: NotifyService, private zoom: ZoomService, private credits: CreditsService, private replacements: ReplacementService, private meetings: MeetingsService) {}

  // ------------------------------------------------------------ المواعيد
  /** تواريخ التكرار بتقويم المنطقة الزمنية المختارة. الأسبوع يبدأ الأحد */
  private dates(start: string, r?: Repeat): string[] {
    const first = toDateOnly(start);
    if (!r) return [iso(first)];
    if (!r.until && !r.count) throw new BadRequestException('حدد تاريخ نهاية التكرار أو عدد الحصص');
    const until = r.until ? toDateOnly(r.until) : null, step = r.interval ?? 1, max = r.count ?? MAX_OCCURRENCES;
    if (until && until < first) throw new BadRequestException('نهاية التكرار قبل بدايته');
    const week = new Date(+first - first.getUTCDay() * DAY), days = r.weekdays?.length ? r.weekdays : [first.getUTCDay()];
    const out: string[] = [];
    for (let t = +first; out.length < max && (!until || t <= +until); t += DAY) {
      const n = Math.round((t - +first) / DAY);
      // سنتان تكفيان أي تكرار مسموح، وتوقفان الحلقة
      if (n > 730) break;
      if (r.frequency === 'DAILY' ? n % step === 0 : days.includes(new Date(t).getUTCDay()) && Math.floor((t - +week) / (7 * DAY)) % step === 0) out.push(iso(new Date(t)));
      if (out.length > MAX_OCCURRENCES) break;
    }
    if (!r.count && out.length >= MAX_OCCURRENCES) throw new BadRequestException(`أكثر عدد للحصص في سلسلة واحدة ${MAX_OCCURRENCES}`);
    if (!out.length) throw new BadRequestException('لا موعد يطابق التكرار المختار');
    return out;
  }

  private at(date: string, startTime: string, minutes: number, tz: string): Occurrence {
    const startsAt = zonedToUtc(toDateOnly(date), startTime, tz), local = localTime(startsAt, tz);
    // ساعة تختفي عند بدء التوقيت الصيفي
    const issues = local.time === startTime && local.date === date ? [] : ['هذه الساعة غير موجودة في هذا اليوم بسبب تغيير التوقيت'];
    return { date, startTime, startsAt, endsAt: new Date(+startsAt + minutes * MIN), issues, warnings: [] };
  }

  /** يملأ issues و warnings لكل موعد. يُستدعى مرة للعرض ومرة داخل القفل قبل الحفظ */
  private async examine(tx: Tx, who: Who, list: Occurrence[], o: { except?: string[]; online?: boolean; provider?: string | null; warn?: boolean; credit?: string[] | null; user?: AuthUser } = {}) {
    const must = o.user && o.user.role !== 'ADMIN' ? (await scheduleSettings(this.prisma)).mandatoryChecks : [];
    const year = await tx.academicYear.findUniqueOrThrow({ where: { id: who.yearId } }), now = new Date();
    const clashes = await this.s.clashes(tx, who, list, o.except);
    const warnings = o.warn ? await this.s.warnings(who, list, o) : [];
    const sorted = [...list].sort((a, b) => +a.startsAt - +b.startsAt);
    list.forEach((x, i) => {
      const day = toDateOnly(localTime(x.startsAt, schoolTz()).date);
      if (x.startsAt <= now) x.issues.push('هذا الموعد مضى');
      if (day < year.startDate || day > year.endDate) x.issues.push('الموعد خارج السنة الدراسية');
      const next = sorted[sorted.indexOf(x) + 1];
      if (next && next.startsAt < x.endsAt) x.issues.push('يتداخل مع الحصة التالية في السلسلة نفسها');
      x.issues.push(...new Set(clashes[i].map((c) => c.message)));
      const notes = warnings[i] ?? [];
      // ما تفرضه الإدارة يمنع المعلم، وما بقي تنبيه يؤكده
      x.issues.push(...notes.filter((w) => must.includes(w.code)).map((w) => w.message));
      x.warnings = notes.filter((w) => !must.includes(w.code)).map((w) => w.message);
    });
    return list;
  }

  /** المادة والمعلم والطلاب، ضمن صلاحية صاحب الطلب */
  private async who(user: AuthUser, d: { sectionSubjectId: string; teacherId?: string; studentIds?: string[] }) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: d.sectionSubjectId }, include: { section: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في الصف');
    const teacherId = user.role === 'TEACHER' ? user.teacherId! : d.teacherId;
    if (!teacherId) throw new BadRequestException('اختر المعلم');
    if (user.role === 'TEACHER' && d.teacherId && d.teacherId !== teacherId) throw new ForbiddenException(NO_ACCESS);
    await this.assertTeaches(user, teacherId, ss.id);
    await this.scope.assertYearWritable(ss.section.yearId);
    const students = await this.participants(ss.sectionId, d.studentIds);
    return { ss, who: { yearId: ss.section.yearId, teacherId, sectionId: ss.sectionId, students } as Who };
  }
  private async assertTeaches(user: AuthUser, teacherId: string, sectionSubjectId: string) {
    if (await this.prisma.teachingAssignment.count({ where: { teacherId, sectionSubjectId, teacher: { user: { isActive: true } } } })) return;
    if (user.role === 'TEACHER') throw new ForbiddenException(NO_ACCESS);
    throw new BadRequestException('الأستاذ غير مسند لهذه المادة في هذا الصف. أسنده أولاً من صفحة توزيع الأساتذة');
  }
  private async participants(sectionId: string, ids?: string[]) {
    if (!ids?.length) return null;
    if ((await this.prisma.student.count({ where: { id: { in: ids }, status: 'ACTIVE', enrollments: { some: { sectionId } } } })) !== ids.length) throw new BadRequestException('أحد الطلاب غير مسجل في هذا الصف');
    return ids;
  }
  private kind = (students: string[] | null): LessonKind => (!students ? 'CLASS' : students.length === 1 ? 'INDIVIDUAL' : 'GROUP');

  private occurrences(d: Plan) {
    const tz = d.timezone ?? schoolTz(), over = new Map((d.overrides ?? []).map((o) => [o.date.slice(0, 10), o.startTime]));
    const skip = new Set((d.skipDates ?? []).map((x) => x.slice(0, 10)));
    const list = this.dates(d.date, d.repeat).filter((x) => !skip.has(x)).map((x) => this.at(x, over.get(x) ?? d.startTime, d.durationMinutes, tz));
    if (!list.length) throw new BadRequestException('لم يبقَ أي موعد بعد حذف التواريخ');
    return { tz, list };
  }

  /** فحص بلا حفظ: كل موعد وما يمنعه وما ينبّه إليه */
  async check(user: AuthUser, d: Plan) {
    const { who } = await this.who(user, d);
    await this.s.sync();
    return { occurrences: await this.examine(this.prisma, who, this.occurrences(d).list, { online: d.online ?? true, provider: d.meetingProvider, warn: true, credit: d.isTrial ? null : who.students, user }) };
  }

  async create(user: AuthUser, d: Plan) {
    const { ss, who } = await this.who(user, d), online = d.online ?? true, credit = d.isTrial ? null : who.students;
    await this.special(d, who);
    if (online) await this.meetings.assertChoice(d.meetingProvider);
    await this.s.sync();
    const first = await this.examine(this.prisma, who, this.occurrences(d).list, { online, provider: d.meetingProvider, warn: true, credit, user });
    const stop = this.stop(first, !!d.repeat, d.confirm);
    if (stop) return stop;

    const { tz, list } = this.occurrences(d), kind = this.kind(who.students);
    const ids = await this.s.locked(async (tx) => {
      await this.special(d, who, tx);
      // الفحص الحاسم هنا: ما حُجز بين الفحص الأول والقفل يظهر الآن
      const bad = (await this.examine(tx, who, list, { online, provider: d.meetingProvider, warn: true, user })).find((x) => x.issues.length);
      if (bad) throw new ConflictException(bad.issues[0]);
      const series = d.repeat && (await tx.lessonSeries.create({
        data: { frequency: d.repeat.frequency, interval: d.repeat.interval ?? 1, weekdays: d.repeat.weekdays ?? [], startDate: toDateOnly(d.date), until: d.repeat.until ? toDateOnly(d.repeat.until) : null, count: d.repeat.count ?? null, startTime: d.startTime, durationMinutes: d.durationMinutes, timezone: tz, createdById: user.id },
      }));
      const next = this.periods(tx), now = new Date();
      const rows: Prisma.ScheduledLessonCreateManyInput[] = [];
      for (const x of list) {
        const date = toDateOnly(localTime(x.startsAt, schoolTz()).date);
        rows.push({
          id: randomUUID(), yearId: who.yearId, sectionId: who.sectionId, sectionSubjectId: ss.id, teacherId: who.teacherId, date, periodNo: await next(date), startsAt: x.startsAt, endsAt: x.endsAt,
          room: d.room || null, title: d.title || null, description: d.description || null, kind, online, meetingProvider: online ? (d.meetingProvider ?? null) : null, seriesId: series ? series.id : null, createdById: user.id, changedById: user.id,
          // الإشعار بالحصة يكفي الآن، فلا يلحقه تذكير حلّ وقته قبل إنشائها
          remindedAt: now, confirmedAt: now, isTrial: !!d.isTrial, makeupForId: d.makeupForId ?? null,
        });
      }
      // تعويض سابق أُلغي يترك مكانه للجديد
      if (d.makeupForId) await tx.scheduledLesson.updateMany({ where: { makeupForId: d.makeupForId, status: 'CANCELLED' }, data: { makeupForId: null } });
      await tx.scheduledLesson.createMany({ data: rows });
      if (who.students) await tx.lessonStudent.createMany({ data: rows.flatMap((r) => who.students!.map((studentId) => ({ lessonId: r.id!, studentId }))) });
      // التجريبية مجانية. والتعويض عن حصة خُصمت لا يُخصم مرة ثانية
      const paid = d.makeupForId ? (await tx.lessonCreditUse.findMany({ where: { lessonId: d.makeupForId, state: 'CHARGED' }, select: { studentId: true } })).map((x) => x.studentId) : [];
      if (!d.isTrial) await this.credits.reserve(tx, rows.map((r) => ({ id: r.id!, date: r.date as Date, kind })), who.students?.filter((x) => !paid.includes(x)) ?? null, user.id);
      return rows.map((r) => r.id!);
    });

    const soon = new Date(Date.now() + (await scheduleSettings(this.prisma)).zoomAheadHours * 60 * MIN);
    // الحصة المفردة يُنشأ اجتماعها الآن، والسلسلة تُنشأ اجتماعاتها كلما اقترب موعدها فلا تستهلك حد زوم اليومي
    const zoomError = online ? await this.zoom.prepareLessons(d.repeat ? ids.filter((_, i) => list[i].startsAt <= soon) : ids, { quiet: user.role === 'ADMIN', notifyReady: true }) : null;
    const l = await this.find(ids[0]);
    await this.audit.log({ userId: user.id, action: 'LESSON_ADDED', entity: 'ScheduledLesson', entityId: l.id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt, kind, count: ids.length, series: l.seriesId } });
    await this.s.tell(user, l, 'CREATED', d.repeat ? 'حصص متكررة جديدة' : d.isTrial ? 'حصة تجريبية مجانية' : d.makeupForId ? 'حصة تعويض' : 'حصة جديدة', (t) => (d.repeat ? `${this.s.name(l)} — عدد الحصص ${ids.length}، من ${t(list[0].startsAt)} إلى ${t(list[list.length - 1].startsAt)}` : `${this.s.name(l)} — ${t(l.startsAt)}`));
    return { message: d.repeat ? `أُضيفت الحصص، وعددها ${ids.length}` : 'أُضيفت الحصة', count: ids.length, lesson: this.s.view(user, l), zoomWarning: zoomError };
  }

  /** شروط الحصة التجريبية وحصة التعويض. تُفحص مرة قبل الحفظ ومرة داخل القفل */
  private async special(d: Plan, who: Who, tx: Tx = this.prisma) {
    if (d.repeat && (d.isTrial || d.makeupForId)) throw new BadRequestException('الحصة التجريبية وحصة التعويض لا تتكرران');
    if (d.isTrial) {
      if (who.students?.length !== 1) throw new BadRequestException('الحصة التجريبية لطالب واحد');
      if (!((await tx.financeSettings.findUnique({ where: { id: 1 } }))?.trialEnabled ?? true)) throw new BadRequestException('الحصص التجريبية متوقفة من إعدادات الأسعار');
      if (await tx.scheduledLesson.count({ where: { isTrial: true, status: 'SCHEDULED', students: { some: { studentId: who.students[0] } } } })) throw new ConflictException('أخذ هذا الطالب حصته التجريبية المجانية');
    }
    if (d.makeupForId) {
      const old = await tx.scheduledLesson.findUnique({ where: { id: d.makeupForId }, include: { makeup: { select: { status: true } } } });
      if (!old || old.sectionSubjectId !== d.sectionSubjectId) throw new BadRequestException('حصة التعويض تكون للمادة والشعبة نفسيهما');
      if (old.status !== 'CANCELLED') throw new BadRequestException('التعويض يكون عن حصة ملغاة');
      if (old.makeup && old.makeup.status !== 'CANCELLED') throw new ConflictException('لهذه الحصة تعويض من قبل');
    }
  }

  /** ما يوقف الحفظ: تعارض في حصة مفردة خطأ، وفي سلسلة قائمة يختار المستخدم منها ما يتخطاه */
  private stop(list: Occurrence[], many: boolean, confirm?: boolean) {
    const bad = list.filter((x) => x.issues.length);
    if (bad.length && many) return { needsResolution: true, occurrences: list };
    if (bad.length) throw bad[0].issues.some((x) => x.startsWith('تعارض')) ? new ConflictException(bad[0].issues.find((x) => x.startsWith('تعارض'))) : new BadRequestException(bad[0].issues[0]);
    const warnings = [...new Set(list.flatMap((x) => x.warnings.map((w) => (many ? `${x.date}: ${w}` : w))))];
    if (warnings.length && !confirm) return { needsConfirm: true, warnings: warnings.slice(0, 10) };
    return null;
  }

  /** أرقام متتالية للتاريخ الواحد دون استعلام لكل حصة مكررة */
  private periods(tx: Tx) {
    const used = new Map<number, number>();
    return async (date: Date) => {
      const n = used.has(+date) ? used.get(+date)! + 1 : await this.s.freePeriod(tx, date);
      used.set(+date, n);
      return n;
    };
  }

  // ------------------------------------------------------------ التعديل
  private async find(id: string) {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id }, include });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    return l;
  }

  /** الحصص القادمة التي يشملها التعديل. ما مضى وما أُلغي لا يُمس */
  private async targets(user: AuthUser, id: string, scope: Scope = 'ONE') {
    const l = await this.s.editable(user, id);
    if (l.status === 'CANCELLED') throw new BadRequestException('الحصة ملغاة. أعدها أولاً ثم غيّر موعدها');
    if (scope === 'ONE' || !l.seriesId) return { l, all: [l] };
    const all = await this.prisma.scheduledLesson.findMany({ where: { seriesId: l.seriesId, status: 'SCHEDULED', startsAt: { gt: new Date(), ...(scope === 'FOLLOWING' ? { gte: l.startsAt } : {}) } }, include, orderBy: { startsAt: 'asc' } });
    // نقل حصة من السلسلة إلى معلم آخر يخرجها من صلاحية المعلم الأول
    return { l, all: user.role === 'ADMIN' ? all : all.filter((x) => x.teacherId === user.teacherId) };
  }

  /** حصص السلسلة قد يختلف معلمها أو طلابها بعد تعديل بعضها، فيُفحص كل فريق وحده */
  private groups<T>(rows: T[], who: (x: T) => Who) {
    const map = new Map<string, { who: Who; rows: T[] }>();
    for (const x of rows) {
      const w = who(x), key = JSON.stringify([w.teacherId, w.students && [...w.students].sort()]);
      map.set(key, { who: w, rows: [...(map.get(key)?.rows ?? []), x] });
    }
    return [...map.values()];
  }

  /** إلى وقت حر. في السلسلة: كل حصة تتحرك بعدد الأيام نفسه وتأخذ الساعة الجديدة */
  async move(user: AuthUser, id: string, d: { date: string; startTime: string; durationMinutes?: number; timezone?: string; scope?: Scope; skipDates?: string[]; reason?: string; confirm?: boolean }) {
    const { l, all } = await this.targets(user, id, d.scope), many = all.length > 1;
    await this.s.sync();
    const tz = d.timezone ?? schoolTz(), shift = +toDateOnly(d.date) - +toDateOnly(localTime(l.startsAt, tz).date);
    const skip = new Set((d.skipDates ?? []).map((x) => x.slice(0, 10)));
    const plan = () => all.map((x) => ({ x, to: { ...this.at(iso(new Date(+toDateOnly(localTime(x.startsAt, tz).date) + shift)), d.startTime, d.durationMinutes ?? Math.round((+x.endsAt - +x.startsAt) / MIN), tz), lessonId: x.id } })).filter((p) => !skip.has(p.to.date));
    const moves = plan();
    if (!moves.length) throw new BadRequestException('لم يبقَ أي موعد بعد حذف التواريخ');
    if (moves.every((p) => +p.to.startsAt === +p.x.startsAt && +p.to.endsAt === +p.x.endsAt)) throw new BadRequestException('هذا هو موعد الحصة الحالي');
    const except = moves.map((p) => p.x.id);
    const examine = async (tx: Tx, list: typeof moves, warn: boolean) => {
      for (const g of this.groups(list, (p) => ({ ...p.x, students: studentsOf(p.x) }))) await this.examine(tx, g.who, g.rows.map((p) => p.to), { except, online: l.online, provider: l.meetingProvider, warn, user });
      return list.map((p) => p.to);
    };
    const stop = this.stop(await examine(this.prisma, moves, true), many, d.confirm);
    if (stop) return stop;
    const changed = await this.s.locked(async (tx) => {
      const fresh = plan(), bad = (await examine(tx, fresh, user.role !== 'ADMIN')).find((x) => x.issues.length);
      if (bad) throw new ConflictException(bad.issues[0]);
      const next = this.periods(tx), now = new Date(), out: Lesson[] = [];
      for (const { x, to } of fresh) {
        const date = toDateOnly(localTime(to.startsAt, schoolTz()).date), same = +date === +x.date && x.periodNo > 100;
        out.push(await this.s.write(tx, x.id, x.updatedAt, { date, periodNo: same ? x.periodNo : await next(date), startsAt: to.startsAt, endsAt: to.endsAt, movedAt: now, previousStartsAt: x.startsAt, confirmedAt: now, reason: d.reason || null, changedById: user.id, remindedAt: now }));
      }
      await this.credits.mark(tx, out.map((x) => x.id), 'RESCHEDULED', user.id);
      return out;
    });
    await this.zoom.reschedule(changed.map((x) => x.id));
    const r = changed.find((x) => x.id === id) ?? changed[0], old = all.find((x) => x.id === r.id)!;
    await this.audit.log({ userId: user.id, action: 'LESSON_MOVED', entity: 'ScheduledLesson', entityId: r.id, details: { subject: r.sectionSubject.subject.name, from: old.startsAt, to: r.startsAt, reason: d.reason, count: changed.length } });
    await this.s.tell(user, r, 'MOVED', many ? 'تغيّر موعد حصص متكررة' : 'تغيّر موعد حصة', (t) => `${this.s.name(r)} — من ${t(old.startsAt)} إلى ${t(r.startsAt)}${many ? `. عدد الحصص ${changed.length}` : ''}`);
    return { message: many ? `تغيّر موعد الحصص، وعددها ${changed.length}` : 'تم تغيير موعد الحصة وإشعار أولياء الأمور', count: changed.length, lesson: this.s.view(user, r) };
  }

  async cancel(user: AuthUser, id: string, reason: string, scope: Scope, by?: CancelBy) {
    const { l, all } = await this.targets(user, id, scope);
    const ids = all.map((x) => x.id);
    await this.s.locked(async (tx) => {
      await this.credits.cancelled(tx, all, by, user.id);
      await tx.scheduledLesson.updateMany({ where: { id: { in: ids }, status: 'SCHEDULED', startsAt: { gt: new Date() } }, data: { status: 'CANCELLED', reason, changedById: user.id } });
    });
    await this.zoom.cancelled(ids);
    await this.audit.log({ userId: user.id, action: 'LESSON_CANCELLED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt, reason, requestedBy: by, count: ids.length } });
    await this.s.tell(user, l, 'CANCELLED', 'أُلغيت حصص متكررة', (t) => `${this.s.name(l)} — عدد الحصص ${ids.length}، من ${t(all[0].startsAt)} إلى ${t(all[all.length - 1].startsAt)}`);
    return { message: `أُلغيت الحصص، وعددها ${ids.length}`, count: ids.length, lesson: this.s.view(user, await this.find(id)) };
  }

  async confirm(user: AuthUser, id: string, scope?: Scope) {
    const { l, all } = await this.targets(user, id, scope);
    const ids = all.filter((x) => !x.confirmedAt).map((x) => x.id);
    if (!ids.length) throw new BadRequestException('الحصة مؤكدة من قبل');
    await this.prisma.scheduledLesson.updateMany({ where: { id: { in: ids }, status: 'SCHEDULED' }, data: { confirmedAt: new Date(), changedById: user.id } });
    await this.audit.log({ userId: user.id, action: 'LESSON_CONFIRMED', entity: 'ScheduledLesson', entityId: id, details: { count: ids.length } });
    await this.s.tell(user, l, 'CONFIRMED', 'تأكدت حصة', (t) => `${this.s.name(l)} — ${t(l.startsAt)}${ids.length > 1 ? `. عدد الحصص ${ids.length}` : ''}`);
    // الاجتماع يُنشأ بعد الاعتماد لا قبله
    const soon = Date.now() + (await scheduleSettings(this.prisma)).zoomAheadHours * 60 * MIN;
    const zoomWarning = await this.zoom.prepareLessons(ids.length === 1 ? ids : all.filter((x) => ids.includes(x.id) && +x.startsAt <= soon).map((x) => x.id), { quiet: user.role === 'ADMIN', notifyReady: true });
    return { message: 'تأكدت الحصة وأُشعر أولياء الأمور', lesson: this.s.view(user, await this.find(id)), zoomWarning };
  }

  /** تعديل التفاصيل والمعلم والطلاب. حصة الجدول المعدلة تُثبَّت فلا يعيدها الجدول إلى أصلها */
  async edit(user: AuthUser, id: string, d: { title?: string; description?: string; room?: string; online?: boolean; meetingProvider?: string | null; teacherId?: string; studentIds?: string[]; scope?: Scope; confirm?: boolean }) {
    const { l, all } = await this.targets(user, id, d.scope);
    const teacher = d.teacherId && d.teacherId !== l.teacherId ? d.teacherId : undefined;
    if (teacher && !user.permissions.includes('timetable.manage')) throw new ForbiddenException(NO_ACCESS);
    if (teacher) await this.assertTeaches(user, teacher, l.sectionSubjectId);
    const people = d.studentIds !== undefined, students = people ? await this.participants(l.sectionId, d.studentIds) : studentsOf(l);
    if (people && l.timetableEntryId && students) throw new BadRequestException('حصة الجدول الأسبوعي لكل طلاب الصف. أضف حصة للطلاب المختارين بدلاً منها');
    const online = d.online ?? l.online, provider = d.meetingProvider === undefined ? l.meetingProvider : d.meetingProvider, platform = online && provider !== l.meetingProvider;
    if (platform) await this.meetings.assertChoice(provider);
    const ids = all.map((x) => x.id), groups = teacher || people || platform ? this.groups(all, (x) => ({ ...x, teacherId: teacher ?? x.teacherId, students: people ? students : studentsOf(x) })) : [];
    await this.s.sync();
    const had = studentsOf(l) ?? [], notes: Warning[] = [];
    // مضيف زوم المركزي يبقى مع الحصة وإن تغيّر معلمها، فلا يُنبَّه إليه من جديد
    const next = teacher && online ? await this.prisma.teacher.findUnique({ where: { id: teacher } }) : null, host = platform || (!!next && this.meetings.mode({ meetingProvider: provider, teacher: next }) !== null);
    for (const g of groups) notes.push(...(await this.s.warnings(g.who, g.rows, { except: ids, online: online && host, provider, credit: people && students ? students.filter((x) => !had.includes(x)) : null })).flat().filter((w) => teacher || people || w.code === 'ZOOM'));
    const stop = await this.s.gate(user, notes, d.confirm);
    if (stop) return stop;
    await this.s.locked(async (tx) => {
      for (const g of groups) {
        const [clash] = (await this.s.clashes(tx, g.who, g.rows, ids)).flat();
        if (clash) throw new ConflictException(clash.message);
      }
      for (const x of all)
        await this.s.write(tx, x.id, x.updatedAt, {
          title: d.title === undefined ? undefined : d.title || null, description: d.description === undefined ? undefined : d.description || null, room: d.room === undefined ? undefined : d.room || null,
          online: d.online, meetingProvider: d.meetingProvider, teacherId: teacher, kind: people ? this.kind(students) : undefined, changedById: user.id, isPinned: x.timetableEntryId ? true : undefined, confirmedAt: teacher ? new Date() : undefined,
        });
      if (people) {
        await tx.lessonStudent.deleteMany({ where: { lessonId: { in: ids } } });
        if (students) await tx.lessonStudent.createMany({ data: ids.flatMap((lessonId) => students.map((studentId) => ({ lessonId, studentId }))) });
        await this.credits.studentsChanged(tx, all.map((x) => ({ id: x.id, date: x.date, kind: this.kind(students) })), students, user.id);
      }
      if (teacher) await this.replaced(tx, user, all, teacher);
    });
    let zoomWarning: string | null = null;
    if (d.online === false) await this.zoom.release(ids);
    else if (teacher || platform) zoomWarning = await this.zoom.moved(ids, platform ? user : undefined);
    else if (d.online && !l.online) zoomWarning = await this.zoom.prepareLessons([id]);
    const r = await this.find(id);
    await this.audit.log({ userId: user.id, action: 'LESSON_EDITED', entity: 'ScheduledLesson', entityId: id, details: { fields: Object.keys(d).filter((k) => k !== 'scope' && k !== 'confirm'), count: ids.length } });
    if (teacher) {
      await this.s.tell(user, r, 'TEACHER', 'تغيّر معلم الحصة', (t) => `${this.s.name(r)} — ${t(r.startsAt)}. المعلم: ${r.teacher.user.fullName}`);
      const old = l.teacher.user;
      if (old.id !== user.id) await this.notify.notify([old.id], { type: 'LESSON', title: 'نُقلت حصة إلى معلم آخر', body: `${this.s.name(r)} — ${localTime(r.startsAt, schoolTz()).text}`, link: '/teacher/timetable' });
    } else if (people) await this.s.tell(user, r, 'CREATED', 'تغيّر طلاب حصة', (t) => `${this.s.name(r)} — ${t(r.startsAt)}`);
    return { message: ids.length > 1 ? `حُفظ التعديل على الحصص، وعددها ${ids.length}` : 'حُفظ التعديل', lesson: this.s.view(user, r), zoomWarning };
  }

  /** تغيير المعلم يدوياً يغلق طلب البديل المفتوح، ويبقى في تاريخ الحصة */
  private async replaced(tx: Tx, user: AuthUser, lessons: Lesson[], toTeacherId: string) {
    const done = { status: 'ASSIGNED', toTeacherId, resolvedById: user.id, resolvedAt: new Date() };
    for (const l of lessons.filter((x) => x.teacherId !== toTeacherId)) {
      const { count } = await tx.lessonReplacement.updateMany({ where: { lessonId: l.id, status: 'PENDING' }, data: done });
      if (!count) await tx.lessonReplacement.create({ data: { ...done, lessonId: l.id, fromTeacherId: l.teacherId, reason: 'تغيير من الإدارة', requestedById: user.id } });
    }
    await this.credits.mark(tx, lessons.map((l) => l.id), 'REPLACED', user.id);
  }

  // ------------------------------------------------------------ حدود المعلم ومواده المفضلة
  async limits(user: AuthUser, id?: string) {
    const teacherId = user.role === 'TEACHER' ? user.teacherId! : user.role === 'ADMIN' ? id : undefined;
    const t = teacherId && (await this.prisma.teacher.findUnique({ where: { id: teacherId }, include: { subjects: { include: { subject: { select: { id: true, name: true } } } } } }));
    if (!t) throw new NotFoundException('الأستاذ غير موجود');
    return { teacherId, maxDailyMinutes: t.maxDailyMinutes, maxWeeklyMinutes: t.maxWeeklyMinutes, stages: t.stages, canSubstitute: t.canSubstitute, weekMinutes: await this.s.weekMinutes(t.id, toDateOnly(localTime(new Date(), schoolTz()).date)), subjects: t.subjects.map((x) => ({ ...x.subject, preferred: x.preferred })) };
  }
  async setLimits(user: AuthUser, id: string | undefined, d: { maxDailyMinutes: number | null; maxWeeklyMinutes: number | null; preferred: string[]; stages?: string[]; canSubstitute?: boolean }) {
    const now = await this.limits(user, id), teacherId = now.teacherId!;
    if (user.role === 'ADMIN' && !user.permissions.includes('timetable.manage')) throw new ForbiddenException(NO_ACCESS);
    if (user.role !== 'ADMIN' && (d.stages !== undefined || d.canSubstitute !== undefined)) throw new ForbiddenException(NO_ACCESS);
    if (d.preferred.some((x) => !now.subjects.some((s) => s.id === x))) throw new BadRequestException('اختر من المواد المسندة إلى المعلم');
    await this.prisma.$transaction([
      this.prisma.teacher.update({ where: { id: teacherId }, data: { maxDailyMinutes: d.maxDailyMinutes, maxWeeklyMinutes: d.maxWeeklyMinutes, stages: d.stages, canSubstitute: d.canSubstitute } }),
      this.prisma.teacherSubject.updateMany({ where: { teacherId }, data: { preferred: false } }),
      this.prisma.teacherSubject.updateMany({ where: { teacherId, subjectId: { in: d.preferred } }, data: { preferred: true } }),
    ]);
    await this.audit.log({ userId: user.id, action: 'TEACHER_LIMITS_UPDATED', entity: 'Teacher', entityId: teacherId, details: d });
    return { message: 'حُفظت حدود التدريس' };
  }

  // ------------------------------------------------------------ العرض
  async detail(user: AuthUser, id: string) {
    const l = await this.find(id);
    await this.scope.assertLessonAccess(user, l);
    const children = user.role === 'PARENT' ? await this.scope.parentStudentIds(user.guardianId!) : undefined;
    const records = (await this.s.recordsOf([l]))(l), staff = user.role !== 'PARENT';
    const [series, people, extra] = await Promise.all([
      l.seriesId ? this.prisma.lessonSeries.findUnique({ where: { id: l.seriesId } }) : null,
      staff && l.kind === 'CLASS' ? this.prisma.student.findMany({ where: { status: 'ACTIVE', enrollments: { some: { sectionId: l.sectionId } } }, select: { id: true, fullName: true }, orderBy: { fullName: 'asc' } }) : null,
      this.prisma.scheduledLesson.findUniqueOrThrow({ where: { id }, select: { createdAt: true, updatedAt: true, description: true, createdBy: { select: { fullName: true } }, changedBy: { select: { fullName: true } } } }),
    ]);
    const view = this.s.view(user, l, { ...(await scheduleSettings(this.prisma)), records, children });
    const students = (people ?? view.students).map((s) => ({ ...s, attendance: records?.find((r) => r.studentId === s.id)?.status ?? null }));
    return {
      ...view, timezone: schoolTz(), description: extra.description, sectionSubjectId: l.sectionSubjectId, students, fromTimetable: !!l.timetableEntryId,
      series: series && { frequency: series.frequency, interval: series.interval, weekdays: series.weekdays, until: series.until, count: series.count, total: await this.prisma.scheduledLesson.count({ where: { seriesId: series.id } }), left: await this.prisma.scheduledLesson.count({ where: { seriesId: series.id, status: 'SCHEDULED', startsAt: { gt: new Date() } } }) },
      createdAt: extra.createdAt, updatedAt: extra.updatedAt, createdBy: staff ? (extra.createdBy?.fullName ?? null) : null, changedBy: staff ? (extra.changedBy?.fullName ?? null) : null,
    };
  }

  /** ما يحق للمستخدم اختياره عند إضافة حصة: المعلم يرى مواده وحدها */
  async choices(user: AuthUser) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const rows = await this.prisma.teachingAssignment.findMany({
      where: { teacherId: user.role === 'TEACHER' ? user.teacherId! : undefined, sectionSubject: { section: { year: { isCurrent: true } } }, teacher: { user: { isActive: true } } },
      include: { teacher: { include: { user: { select: { fullName: true } } } }, sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true, enrollments: { where: { student: { status: 'ACTIVE' } }, select: { student: { select: { id: true, fullName: true } } }, orderBy: { student: { fullName: 'asc' } } } } } } } },
    });
    const sections = new Map(rows.map((r) => [r.sectionSubject.sectionId, r.sectionSubject.section]));
    return {
      timezone: schoolTz(),
      assignments: rows.map((r) => ({ sectionSubjectId: r.sectionSubjectId, teacherId: r.teacherId, teacher: r.teacher.user.fullName, subject: r.sectionSubject.subject.name, sectionId: r.sectionSubject.sectionId, section: groupName(r.sectionSubject.section) })),
      sections: [...sections.values()].sort((a, b) => a.gradeLevel.number - b.gradeLevel.number).map((s) => ({ id: s.id, name: groupName(s), students: s.enrollments.map((e) => e.student) })),
    };
  }

  /** حصص قائمة متداخلة، أو في غياب معتمد، أو بلا اجتماع. تنتج عن تغيير أوقات الجدول أو اعتماد غياب بعد وضع الحصص */
  async conflicts(user: AuthUser) {
    await this.s.sync();
    const now = new Date();
    const [lessons, leaves] = await Promise.all([
      this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', endsAt: { gt: now } }, include, orderBy: { startsAt: 'asc' }, take: 5000 }),
      this.prisma.teacherLeave.findMany({ where: { status: 'APPROVED', endsAt: { gt: now } } }),
    ]);
    const out: { kind: 'TEACHER' | 'STUDENT' | 'LEAVE' | 'ZOOM'; lessons: Lesson[] }[] = [];
    const active: Lesson[] = [];
    for (const l of lessons) {
      for (let i = active.length - 1; i >= 0; i--) if (active[i].endsAt <= l.startsAt) active.splice(i, 1);
      for (const a of active) {
        if (a.teacherId === l.teacherId) out.push({ kind: 'TEACHER', lessons: [a, l] });
        const x = studentsOf(a), y = studentsOf(l);
        if (a.sectionId === l.sectionId && (!x || !y || x.some((s) => y.includes(s)))) out.push({ kind: 'STUDENT', lessons: [a, l] });
      }
      active.push(l);
      if (leaves.some((v) => v.teacherId === l.teacherId && v.startsAt < l.endsAt && v.endsAt > l.startsAt)) out.push({ kind: 'LEAVE', lessons: [l] });
      if (l.zoomError && !l.zoom && l.online) out.push({ kind: 'ZOOM', lessons: [l] });
    }
    return out.slice(0, 200).map((c) => ({ kind: c.kind, lessons: c.lessons.map((l) => this.s.view(user, l)) }));
  }

  // ------------------------------------------------------------ غياب المعلم
  leaves(user: AuthUser, teacherId?: string) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    return this.prisma.teacherLeave.findMany({
      where: { teacherId: user.role === 'TEACHER' ? user.teacherId! : teacherId, endsAt: { gt: new Date(Date.now() - 30 * DAY) } }, orderBy: { startsAt: 'asc' }, take: 200,
      select: { id: true, teacherId: true, startsAt: true, endsAt: true, note: true, status: true, teacher: { select: { user: { select: { fullName: true } } } } },
    });
  }
  private affected(l: { teacherId: string; startsAt: Date; endsAt: Date }) {
    return this.prisma.scheduledLesson.count({ where: { teacherId: l.teacherId, status: 'SCHEDULED', startsAt: { lt: l.endsAt, gt: new Date() }, endsAt: { gt: l.startsAt } } });
  }
  /** طلب المعلم ينتظر الإدارة، وما تضيفه الإدارة معتمد فوراً */
  async addLeave(user: AuthUser, d: { teacherId?: string; startsAt: string; endsAt: string; note?: string }) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const admin = user.role === 'ADMIN' && user.permissions.includes('timetable.manage'), teacherId = user.role === 'TEACHER' ? user.teacherId! : d.teacherId;
    if (!teacherId || !(await this.prisma.teacher.count({ where: { id: teacherId } }))) throw new BadRequestException('اختر المعلم');
    const startsAt = new Date(d.startsAt), endsAt = new Date(d.endsAt);
    if (endsAt <= startsAt) throw new BadRequestException('وقت النهاية يجب أن يكون بعد وقت البداية');
    if (endsAt <= new Date()) throw new BadRequestException('اختر موعداً قادماً');
    const r = await this.prisma.teacherLeave.create({ data: { teacherId, startsAt, endsAt, note: d.note || null, status: admin ? 'APPROVED' : 'PENDING', decidedById: admin ? user.id : null }, include: { teacher: { include: { user: true } } } });
    await this.audit.log({ userId: user.id, action: 'TEACHER_LEAVE_ADDED', entity: 'Teacher', entityId: teacherId, details: { startsAt, endsAt, status: r.status } });
    if (!admin) await this.notify.notify(await this.notify.adminUserIds('timetable.manage'), { type: 'LEAVE', title: 'طلب غياب من معلم', body: r.teacher.user.fullName, link: '/admin/timetable?view=leaves' });
    const n = await this.affected(r);
    if (admin) await this.replacements.coverLeaves(r.id);
    return { message: admin ? 'سُجّل غياب المعلم' : 'أُرسل الطلب إلى الإدارة', id: r.id, affected: n };
  }
  async decideLeave(user: AuthUser, id: string, status: 'APPROVED' | 'REJECTED') {
    const l = await this.prisma.teacherLeave.findUnique({ where: { id }, include: { teacher: true } });
    if (!l) throw new NotFoundException('الطلب غير موجود');
    if (l.status === status) throw new BadRequestException('هذا هو قرار الطلب الحالي');
    await this.prisma.teacherLeave.update({ where: { id }, data: { status, decidedById: user.id } });
    await this.audit.log({ userId: user.id, action: 'TEACHER_LEAVE_DECIDED', entity: 'Teacher', entityId: l.teacherId, details: { status } });
    await this.notify.notify([l.teacher.userId], { type: 'LEAVE', title: status === 'APPROVED' ? 'اعتُمد طلب غيابك' : 'رُفض طلب غيابك', link: '/teacher/timetable' });
    if (status === 'APPROVED') await this.replacements.coverLeaves(id);
    else await this.replacements.withdraw(id, user.id);
    return { message: status === 'APPROVED' ? 'اعتُمد الغياب' : 'رُفض الطلب', affected: status === 'APPROVED' ? await this.affected(l) : 0 };
  }
  async removeLeave(user: AuthUser, id: string) {
    const l = await this.prisma.teacherLeave.findUnique({ where: { id } });
    if (!l) throw new NotFoundException('الطلب غير موجود');
    if (user.role !== 'ADMIN' && l.teacherId !== user.teacherId) throw new ForbiddenException(NO_ACCESS);
    if (user.role !== 'ADMIN' && l.status === 'APPROVED') throw new BadRequestException('اعتمدت الإدارة هذا الغياب. تواصل معها لإلغائه');
    await this.replacements.withdraw(id, user.id);
    await this.prisma.teacherLeave.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'TEACHER_LEAVE_REMOVED', entity: 'Teacher', entityId: l.teacherId });
    return { message: 'حُذف الطلب' };
  }

  // ------------------------------------------------------------ الإعدادات
  settings() {
    return scheduleSettings(this.prisma);
  }
  async setSettings(user: AuthUser, d: { joinBefore: number; joinAfter: number; reminders: number[]; breakMinutes: number; zoomAheadHours: number; events: string[]; replacementMode?: string; replacementOrder?: string[]; mandatoryChecks?: string[]; requireSubscription?: boolean }) {
    const data = { ...d, reminders: [...d.reminders].sort((a, b) => b - a) };
    await this.prisma.scheduleSettings.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
    await this.audit.log({ userId: user.id, action: 'SCHEDULE_SETTINGS_UPDATED', entity: 'ScheduleSettings', entityId: '1', details: data });
    return { message: 'حُفظت إعدادات الحصص' };
  }
}
