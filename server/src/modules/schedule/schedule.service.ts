import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AttendanceStatus, LessonKind, PeriodSlot, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ZoomService } from '../zoom/zoom.module';
import { MeetingsService } from '../meetings/meetings.service';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz, zonedToUtc } from '../../common/timezone';
import { attended, DAY_NAMES, toDateOnly, today } from '../../common/utils';
import { CancelBy, CreditsService } from '../credits/credits.service';
import { LessonEvent, scheduleSettings, Warning } from './settings';

const DAY = 86_400_000;
/** تتولد الحصص لهذا العدد من الأيام القادمة، ولا تؤجَّل حصة إلى أبعد منه */
export const HORIZON_DAYS = 60;
const SYNC_EVERY = 5 * 60_000;

/** الحصص بوقت حر تأخذ أرقاماً من 101 فصاعداً، فيبقى ربط الحضور والرواتب بالتاريخ والرقم صحيحاً */
export const FREE_PERIOD = 101;
export const include = {
  sectionSubject: { include: { subject: true } },
  section: { include: { gradeLevel: true } },
  teacher: { include: { user: { select: { id: true, fullName: true } } } },
  students: { select: { student: { select: { id: true, fullName: true } } } },
  zoom: { select: { status: true } },
  meeting: { select: { status: true, provider: true } },
  meetingSync: { select: { state: true } },
  replacements: { where: { status: 'PENDING' }, select: { id: true } },
} satisfies Prisma.ScheduledLessonInclude;
export type Lesson = Prisma.ScheduledLessonGetPayload<{ include: typeof include }>;
export type Tx = Prisma.TransactionClient;
/** من تشغله الحصة. students فارغة: كل طلاب الصف */
export type Who = { yearId: string; teacherId: string; sectionId: string; students: string[] | null };
export type Span = { startsAt: Date; endsAt: Date };
export type Clash = { kind: 'LEVEL' | 'STUDENT' | 'TEACHER' | 'LEAVE'; message: string; lessonId?: string };
type AvailabilityRow = { day: number; startTime: string; endTime: string; timezone: string };
type Records = { studentId: string; status: AttendanceStatus }[];
export const STATES = ['SCHEDULED', 'CONFIRMED', 'RESCHEDULED', 'REPLACEMENT_PENDING', 'ZOOM_FAILED', 'IN_PROGRESS', 'ENDED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] as const;
export type LessonState = (typeof STATES)[number];
export const studentsOf = (l: Pick<Lesson, 'kind' | 'students'>) => (l.kind === 'CLASS' ? null : l.students.map((x) => x.student.id));
const overlaps = (a: Span, b: Span) => a.startsAt < b.endsAt && a.endsAt > b.startsAt;

export const iso = (d: Date) => d.toISOString().slice(0, 10);
/** بلا أوقات مسجلة: لا قيد. الحصة مناسبة إن وقعت كاملة داخل وقت واحد بتوقيت صاحبه */
const fits = (rows: AvailabilityRow[], startsAt: Date, endsAt: Date) =>
  !rows.length ||
  rows.some((r) => {
    const a = localTime(startsAt, r.timezone), b = localTime(endsAt, r.timezone);
    return a.date === b.date && a.day === r.day && a.time >= r.startTime && b.time <= r.endTime;
  });

@Injectable()
export class ScheduleService {
  private syncedAt = 0;
  private running: Promise<void> | null = null;

  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService, private zoom: ZoomService, private credits: CreditsService, private meetings: MeetingsService) {}

  /** كل كتابة على المواعيد تمر من قفل واحد: فحص التعارض والحفظ لا يفصل بينهما طلب آخر */
  locked<T>(fn: (tx: Tx) => Promise<T>) {
    return this.guard(() => this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(727002)`;
      return fn(tx);
    }, { timeout: 30_000, maxWait: 30_000 }));
  }

  /** يُستدعى بعد أي تعديل على الجدول الأسبوعي أو أوقات الحصص أو السنة، فتُحدَّث الحصص عند أول قراءة */
  touch() {
    this.syncedAt = 0;
  }

  /** يطابق الحصص القادمة مع الجدول الأسبوعي. لا يمس حصة مضت، ولا حصة أُجّلت أو أُلغيت */
  async sync() {
    if (Date.now() - this.syncedAt < SYNC_EVERY) return;
    this.running ??= this.doSync().finally(() => { this.running = null; });
    await this.running;
  }

  private async doSync() {
    const started = Date.now();
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true } });
    if (!year || year.status === 'ARCHIVED') return;
    const [entries, slots, settings] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { yearId: year.id, section: { isActive: true } }, include: { sectionSubject: { select: { subjectId: true } }, section: { select: { gradeLevelId: true } } } }),
      this.slots(),
      this.prisma.schoolSettings.findUnique({ where: { id: 1 } }),
    ]);
    const workDays = settings?.workDays ?? [0, 1, 2, 3, 4];
    const minutes = new Map((await this.prisma.gradeSubject.findMany({ where: { minutes: { not: null } } })).map((x) => [`${x.gradeLevelId}|${x.subjectId}`, x.minutes!]));
    const now = new Date();
    const first = Math.max(today().getTime(), year.startDate.getTime());
    const last = Math.min(this.horizon().getTime(), year.endDate.getTime());
    const want = new Map<string, Prisma.ScheduledLessonCreateManyInput>();
    for (let t = first; t <= last; t += DAY) {
      const date = new Date(t), day = date.getUTCDay();
      if (!workDays.includes(day)) continue;
      for (const e of entries) {
        const slot = e.day === day && slots.get(e.periodNo);
        if (!slot) continue;
        const startsAt = zonedToUtc(date, slot.startTime);
        if (startsAt <= now) continue;
        // مدة المادة في خطة الصف تقصّر الحصة ولا تتجاوز بها نهاية الفترة
        const slotEnd = zonedToUtc(date, slot.endTime), length = minutes.get(`${e.section.gradeLevelId}|${e.sectionSubject.subjectId}`);
        const endsAt = length ? new Date(Math.min(+slotEnd, +startsAt + length * 60_000)) : slotEnd;
        want.set(`${e.id}|${iso(date)}`, {
          yearId: year.id, sectionId: e.sectionId, sectionSubjectId: e.sectionSubjectId, teacherId: e.teacherId, timetableEntryId: e.id,
          date, periodNo: e.periodNo, startsAt, endsAt, room: e.room, originalDate: date, originalPeriodNo: e.periodNo,
          // الجدول الأسبوعي فُحص عند وضعه
          confirmedAt: now,
        });
      }
    }
    // originalDate فارغ للحصة المنفردة، فلا تدخل هنا. ويشمل حصص سنة سابقة بقيت بعد تغيير السنة الحالية
    const have = await this.prisma.scheduledLesson.findMany({ where: { startsAt: { gt: now }, originalDate: { not: null }, movedAt: null, isPinned: false } });
    const drop: string[] = [];
    for (const l of have) {
      const w = l.timetableEntryId ? want.get(`${l.timetableEntryId}|${iso(l.originalDate!)}`) : undefined;
      const same = w && w.teacherId === l.teacherId && w.sectionSubjectId === l.sectionSubjectId && w.sectionId === l.sectionId && (w.room ?? null) === l.room && +w.startsAt === +l.startsAt && +w.endsAt === +l.endsAt;
      if (same || (w && l.status === 'CANCELLED')) want.delete(`${l.timetableEntryId}|${iso(l.originalDate!)}`);
      else drop.push(l.id);
    }
    if (drop.length) await this.zoom.release(drop);
    await this.locked(async (tx) => {
      await tx.scheduledLesson.deleteMany({ where: { id: { in: drop } } });
      // الموعد الذي أُجّلت حصته موجود بمفتاحه (entry + originalDate) فلا يتولد مرة ثانية
      await tx.scheduledLesson.createMany({ data: [...want.values()], skipDuplicates: true });
    });
    // الحصة المؤجلة تتبع معلمها الجديد إن نُقل إسنادها، ما لم يكن مشغولاً في موعدها (تبقى مع السابق لتقرر الإدارة)
    const byId = new Map(entries.map((e) => [e.id, e]));
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { startsAt: { gt: now }, movedAt: { not: null }, isPinned: false, timetableEntryId: { not: null } } })) {
      const e = byId.get(l.timetableEntryId!);
      if (!e || e.teacherId === l.teacherId) continue;
      const busy = await this.prisma.scheduledLesson.count({ where: { teacherId: e.teacherId, startsAt: { lt: l.endsAt }, endsAt: { gt: l.startsAt }, status: 'SCHEDULED' } });
      if (busy) continue;
      await this.prisma.scheduledLesson.update({ where: { id: l.id }, data: { teacherId: e.teacherId } });
      await this.zoom.moved([l.id]);
    }
    this.syncedAt = started;
  }

  horizon() {
    return new Date(today().getTime() + HORIZON_DAYS * DAY);
  }

  async slots() {
    return new Map((await this.prisma.periodSlot.findMany({ orderBy: { number: 'asc' } })).map((p) => [p.number, p] as [number, PeriodSlot]));
  }

  canManage(user: AuthUser, l: { teacherId: string; startsAt: Date }) {
    if (l.startsAt <= new Date() || !user.permissions.includes('lessons.manage')) return false;
    return user.role === 'ADMIN' || (user.role === 'TEACHER' && l.teacherId === user.teacherId);
  }

  /** الحالة تُحسب ولا تُحفظ: «تمت» و«لم يحضر أحد» من سجل الحضور وحده، فلا تتعارض مع الرواتب والتقارير */
  state(l: Lesson, records?: Records, staff = true, now = new Date()): LessonState {
    if (l.status === 'CANCELLED') return 'CANCELLED';
    if (records?.length) return records.some((r) => attended(r.status)) ? 'COMPLETED' : records.some((r) => r.status === 'REVIEW') ? 'ENDED' : 'NO_SHOW';
    if (l.endsAt <= now) return 'ENDED';
    if (l.startsAt <= now) return 'IN_PROGRESS';
    // للموظفين فقط: ولي الأمر يُبلَّغ حين يُحسم الأمر
    if (staff && l.replacements.length) return 'REPLACEMENT_PENDING';
    if (staff && l.online && l.zoomError && !l.zoom && !l.meeting) return 'ZOOM_FAILED';
    return l.movedAt ? 'RESCHEDULED' : l.confirmedAt ? 'CONFIRMED' : 'SCHEDULED';
  }

  /** children: أبناء ولي الأمر. لا يرى أسماء غيرهم ولا حضورهم */
  view(user: AuthUser, l: Lesson, x: { records?: Records; children?: string[]; joinBefore?: number; joinAfter?: number } = {}) {
    const staff = user.role !== 'PARENT', mine = (id: string) => staff || !!x.children?.includes(id);
    const count = (s: AttendanceStatus) => x.records!.filter((r) => r.status === s).length;
    const mode = this.meetings.mode(l), provider = l.meeting?.provider ?? (l.zoom ? 'CENTRAL' : mode === 'OFF' ? 'LINK' : (mode ?? 'CENTRAL'));
    return {
      id: l.id, date: iso(l.date), periodNo: l.periodNo, startsAt: l.startsAt, endsAt: l.endsAt, room: l.room, status: l.status, reason: l.reason,
      movedFrom: l.movedAt && l.originalDate ? { date: iso(l.originalDate), periodNo: l.originalPeriodNo } : null,
      extra: !l.originalDate,
      subject: l.sectionSubject.subject.name,
      section: { id: l.sectionId, name: l.section.name, gradeLevel: { name: l.section.gradeLevel.name } },
      teacher: { id: l.teacherId, fullName: l.teacher.user.fullName },
      canManage: this.canManage(user, l),
      live: l.online && (!!l.meeting || !!l.zoom || this.zoom.live(l)), isTrial: l.isTrial, makeupForId: l.makeupForId, meetingProvider: provider,
      // platform: ما اختير لهذه الحصة وحدها. فارغ: المعتاد لمعلمها
      platform: l.meetingProvider, syncState: staff && l.online ? (l.meetingSync?.state ?? null) : null,
      title: l.title, kind: l.kind, online: l.online, state: this.state(l, x.records, staff), subjectId: l.sectionSubject.subjectId, stage: l.section.gradeLevel.stage,
      durationMinutes: Math.round((+l.endsAt - +l.startsAt) / 60_000), seriesId: l.seriesId, previousStartsAt: l.previousStartsAt, freeTime: l.periodNo >= FREE_PERIOD,
      students: l.students.map((s) => s.student).filter((s) => mine(s.id)),
      attendance: staff ? (x.records?.length ? { present: count('PRESENT'), late: count('LATE'), absent: count('ABSENT'), excused: count('EXCUSED'), leftEarly: count('LEFT_EARLY'), review: count('REVIEW') } : null) : null,
      childAttendance: staff ? null : (x.records?.find((r) => mine(r.studentId))?.status ?? null),
      zoom: !l.online ? 'OFF' : l.meeting ? l.meeting.status : l.zoom ? l.zoom.status : provider === 'LINK' ? 'CREATED' : staff && l.zoomError ? 'ERROR' : 'PENDING',
      zoomError: staff ? l.zoomError : null,
      joinOpensAt: new Date(+l.startsAt - (x.joinBefore ?? 15) * 60_000), joinClosesAt: new Date(+l.endsAt + (x.joinAfter ?? 15) * 60_000),
    };
  }

  /** سجلات الحضور لمجموعة حصص، بالمفتاح نفسه الذي تعتمده الرواتب */
  async recordsOf(lessons: { sectionId: string; date: Date; periodNo: number }[]) {
    if (!lessons.length) return () => undefined;
    const t = lessons.map((l) => +l.date);
    const rows = await this.prisma.attendanceSession.findMany({ where: { sectionId: { in: [...new Set(lessons.map((l) => l.sectionId))] }, date: { gte: new Date(Math.min(...t)), lte: new Date(Math.max(...t)) } }, select: { sectionId: true, date: true, periodNo: true, records: { select: { studentId: true, status: true } } } });
    const map = new Map(rows.map((r) => [`${r.sectionId}|${+r.date}|${r.periodNo}`, r.records]));
    return (l: { sectionId: string; date: Date; periodNo: number }) => map.get(`${l.sectionId}|${+l.date}|${l.periodNo}`);
  }

  private hasStudent(ids: string[]): Prisma.ScheduledLessonWhereInput {
    return { OR: [{ kind: 'CLASS', section: { enrollments: { some: { studentId: { in: ids } } } } }, { students: { some: { studentId: { in: ids } } } }] };
  }

  async list(user: AuthUser, q: { from: string; to?: string; sectionId?: string; teacherId?: string; studentId?: string; guardianId?: string; subjectId?: string; stage?: string; kind?: LessonKind; state?: LessonState; q?: string }) {
    const from = toDateOnly(q.from);
    const to = q.to ? toDateOnly(q.to) : new Date(from.getTime() + 6 * DAY);
    if (to < from || to.getTime() - from.getTime() > 45 * DAY) throw new BadRequestException('اختر مدة لا تزيد على 45 يوماً');
    const where: Prisma.ScheduledLessonWhereInput = { date: { gte: from, lte: to } };
    const and: Prisma.ScheduledLessonWhereInput[] = [];
    if (user.role === 'ADMIN') Object.assign(where, { sectionId: q.sectionId, teacherId: q.teacherId });
    else if (user.role === 'TEACHER') Object.assign(where, { sectionId: q.sectionId, teacherId: user.teacherId! });
    else {
      if (!q.studentId) throw new BadRequestException('يرجى اختيار الابن');
      await this.scope.assertStudentAccess(user, q.studentId);
    }
    if (q.studentId) and.push(this.hasStudent([q.studentId]));
    if (q.guardianId && user.role === 'ADMIN') and.push(this.hasStudent(await this.scope.parentStudentIds(q.guardianId)));
    if (q.subjectId) and.push({ sectionSubject: { subjectId: q.subjectId } });
    if (q.kind) and.push({ kind: q.kind });
    if (q.stage) and.push({ section: { gradeLevel: { stage: q.stage } } });
    if (q.q) {
      const has = { contains: q.q, mode: 'insensitive' as const };
      const or: Prisma.ScheduledLessonWhereInput[] = [{ title: has }, { sectionSubject: { subject: { name: has } } }, { teacher: { user: { fullName: has } } }];
      if (user.role !== 'PARENT') or.push({ students: { some: { student: { fullName: has } } } });
      and.push({ OR: or });
    }
    where.AND = and;
    await this.sync();
    const [items, slots, s] = await Promise.all([this.prisma.scheduledLesson.findMany({ where, include, orderBy: [{ startsAt: 'asc' }, { sectionId: 'asc' }], take: 5000 }), this.slots(), scheduleSettings(this.prisma)]);
    const records = await this.recordsOf(items), children = user.role === 'PARENT' ? [q.studentId!] : undefined;
    const views = items.map((l) => this.view(user, l, { ...s, records: records(l), children }));
    return { timezone: schoolTz(), until: iso(this.horizon()), periods: [...slots.values()], items: q.state ? views.filter((v) => v.state === q.state) : views };
  }

  async editable(user: AuthUser, id: string, tx: Tx = this.prisma) {
    const l = await tx.scheduledLesson.findUnique({ where: { id }, include });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    if (user.role !== 'ADMIN' && !(user.role === 'TEACHER' && l.teacherId === user.teacherId)) throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertYearWritable(l.yearId);
    if (l.startsAt <= new Date()) throw new BadRequestException('بدأت هذه الحصة أو انتهت، فلا يمكن تعديل موعدها');
    return l;
  }

  /** التاريخ المختار صالح: بعد الآن، وضمن المدة والسنة، ورقم الحصة معرّف */
  private async target(yearId: string, dateStr: string, periodNo: number) {
    const date = toDateOnly(dateStr);
    const [slots, year] = await Promise.all([this.slots(), this.prisma.academicYear.findUniqueOrThrow({ where: { id: yearId } })]);
    const slot = slots.get(periodNo);
    if (!slot) throw new BadRequestException('رقم الحصة غير معرّف في جدول الحصص');
    const startsAt = zonedToUtc(date, slot.startTime), endsAt = zonedToUtc(date, slot.endTime);
    if (startsAt <= new Date()) throw new BadRequestException('اختر موعداً قادماً');
    if (date > this.horizon()) throw new BadRequestException(`اختر موعداً خلال ${HORIZON_DAYS} يوماً`);
    if (date < year.startDate || date > year.endDate) throw new BadRequestException('الموعد خارج السنة الدراسية');
    return { date, periodNo, startsAt, endsAt };
  }

  /**
   * ما يتعارض مع كل موعد بالوقت الفعلي: حصص المعلم، وحصص الطلاب أنفسهم، وغياب المعلم المعتمد.
   * وتشمل حصص الجدول الأسبوعي التي لم تتولد بعد (أبعد من 60 يوماً أو أُضيفت للتو). تُستدعى داخل locked
   */
  async clashes(tx: Tx, who: Who, spans: Span[], except: string[] = []): Promise<Clash[][]> {
    if (!spans.length) return [];
    const from = new Date(Math.min(...spans.map((s) => +s.startsAt))), to = new Date(Math.max(...spans.map((s) => +s.endsAt)));
    const either = { OR: [{ teacherId: who.teacherId }, { sectionId: who.sectionId }] };
    const [lessons, entries, slots, settings, leaves] = await Promise.all([
      tx.scheduledLesson.findMany({ where: { id: { notIn: except }, status: 'SCHEDULED', startsAt: { lt: to }, endsAt: { gt: from }, ...either }, include }),
      tx.timetableEntry.findMany({ where: { yearId: who.yearId, ...either }, include: { sectionSubject: { include: { subject: true } }, section: { include: { gradeLevel: true } } } }),
      this.slots(),
      tx.schoolSettings.findUnique({ where: { id: 1 } }),
      tx.teacherLeave.findMany({ where: { teacherId: who.teacherId, status: 'APPROVED', startsAt: { lt: to }, endsAt: { gt: from } } }),
    ]);
    const made = new Set((await tx.scheduledLesson.findMany({ where: { timetableEntryId: { in: entries.map((e) => e.id) }, originalDate: { gte: new Date(+from - 2 * DAY), lte: new Date(+to + 2 * DAY) } }, select: { timetableEntryId: true, originalDate: true } })).map((l) => `${l.timetableEntryId}|${iso(l.originalDate!)}`));
    const workDays = settings?.workDays ?? [0, 1, 2, 3, 4];
    const describe = (l: { teacherId: string; sectionId: string; section: Lesson['section']; sectionSubject: Lesson['sectionSubject'] }, students: string[] | null): Omit<Clash, 'lessonId'> | null => {
      const subject = l.sectionSubject.subject.name;
      if (l.sectionId === who.sectionId) {
        if (!students && !who.students) return { kind: 'LEVEL', message: `تعارض: للصف حصة ${subject} في هذا الموعد` };
        // حصتان في الصف نفسه: التعارض للطلاب المشتركين فقط
        const shared = !students || !who.students || students.some((s) => who.students!.includes(s));
        if (shared) return { kind: 'STUDENT', message: `تعارض: لأحد طلاب الحصة حصة ${subject} في هذا الموعد` };
      }
      return l.teacherId === who.teacherId ? { kind: 'TEACHER', message: `تعارض: الأستاذ لديه حصة في ${groupName(l.section)} في الوقت نفسه` } : null;
    };
    return spans.map((s) => {
      const out: Clash[] = [];
      for (const l of lessons) {
        const c = overlaps(l, s) && describe(l, studentsOf(l));
        if (c) out.push({ ...c, lessonId: l.id });
      }
      for (const day of new Set([localTime(s.startsAt, schoolTz()).date, localTime(new Date(+s.endsAt - 1), schoolTz()).date])) {
        const date = toDateOnly(day);
        if (!workDays.includes(date.getUTCDay())) continue;
        for (const e of entries) {
          const slot = e.day === date.getUTCDay() && !made.has(`${e.id}|${day}`) && slots.get(e.periodNo);
          const c = slot && overlaps({ startsAt: zonedToUtc(date, slot.startTime), endsAt: zonedToUtc(date, slot.endTime) }, s) && describe(e, null);
          if (c) out.push(c);
        }
      }
      if (leaves.some((x) => overlaps(x, s))) out.push({ kind: 'LEAVE', message: 'تعارض: المعلم في إجازة أو ارتباط معتمد في هذا الموعد' });
      return out;
    });
  }

  private async assertFree(tx: Tx, l: Who, at: Span, exceptId?: string) {
    const [first] = (await this.clashes(tx, l, [at], exceptId ? [exceptId] : []))[0];
    if (first) throw new ConflictException(first.message);
  }

  /** أول رقم خالٍ للحصص بوقت حر في تاريخ. داخل locked */
  async freePeriod(tx: Tx, date: Date) {
    const top = await tx.scheduledLesson.aggregate({ where: { date }, _max: { periodNo: true } });
    return Math.max(FREE_PERIOD - 1, top._max.periodNo ?? 0) + 1;
  }

  private async availabilityOf(teacherId: string, sectionId: string, only: string[] | null = null) {
    const [teacher, students] = await Promise.all([
      this.prisma.availabilitySlot.findMany({ where: { teacherId } }),
      this.prisma.student.findMany({ where: { id: only ? { in: only } : undefined, status: 'ACTIVE', enrollments: { some: { sectionId } }, availability: { some: {} } }, select: { availability: true } }),
    ]);
    return (startsAt: Date, endsAt: Date) => ({
      teacherOk: fits(teacher, startsAt, endsAt),
      busyStudents: students.filter((s) => !fits(s.availability, startsAt, endsAt)).length,
    });
  }

  private weekStart = (d: Date) => new Date(+d - d.getUTCDay() * DAY);
  /** دقائق حصص المعلم القائمة في أسبوع هذا التاريخ. الأسبوع يبدأ الأحد */
  async weekMinutes(teacherId: string, date: Date, tx: Tx = this.prisma) {
    const from = this.weekStart(date);
    const rows = await tx.scheduledLesson.findMany({ where: { teacherId, status: 'SCHEDULED', date: { gte: from, lt: new Date(+from + 7 * DAY) } }, select: { startsAt: true, endsAt: true } });
    return rows.reduce((n, l) => n + (+l.endsAt - +l.startsAt) / 60_000, 0);
  }
  /** ما يتجاوز حد المعلم اليومي أو الأسبوعي، مع حساب مواعيد الطلب نفسه معاً */
  private async loads(teacherId: string, spans: Span[], except: string[]): Promise<string[]> {
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId }, select: { maxDailyMinutes: true, maxWeeklyMinutes: true } });
    if (!t?.maxDailyMinutes && !t?.maxWeeklyMinutes) return spans.map(() => '');
    const own = spans.map((s) => ({ ...s, day: toDateOnly(localTime(s.startsAt, schoolTz()).date) })), days = own.map((x) => +x.day);
    const rows = await this.prisma.scheduledLesson.findMany({ where: { teacherId, status: 'SCHEDULED', id: { notIn: except }, date: { gte: this.weekStart(new Date(Math.min(...days))), lt: new Date(Math.max(...days) + 7 * DAY) } }, select: { startsAt: true, endsAt: true, date: true } });
    const all = [...rows.map((r) => ({ ...r, day: r.date })), ...own], sum = (f: (x: { day: Date }) => boolean) => all.filter(f).reduce((n, l) => n + (+l.endsAt - +l.startsAt) / 60_000, 0);
    return own.map((s) => {
      if (t.maxDailyMinutes && sum((x) => +x.day === +s.day) > t.maxDailyMinutes) return `يتجاوز المعلم حدّه اليومي (${t.maxDailyMinutes} دقيقة)`;
      return t.maxWeeklyMinutes && sum((x) => +this.weekStart(x.day) === +this.weekStart(s.day)) > t.maxWeeklyMinutes ? `يتجاوز المعلم حدّه الأسبوعي (${t.maxWeeklyMinutes} دقيقة)` : '';
    });
  }

  /** ما يحتاج إلى تأكيد الإدارة، ويمنع المعلم إن كان إلزامياً: أوقات التوفر، والراحة، والحد، ومضيفو زوم، ورصيد الحصص */
  async warnings(who: Who, spans: Span[], o: { except?: string[]; online?: boolean; provider?: string | null; credit?: string[] | null } = {}): Promise<Warning[][]> {
    if (!spans.length) return [];
    await this.meetings.options();
    const picked = { meetingProvider: o.provider ?? null, teacher: await this.prisma.teacher.findUniqueOrThrow({ where: { id: who.teacherId } }) }, mode = this.meetings.mode(picked);
    const s = await scheduleSettings(this.prisma), gap = s.breakMinutes * 60_000, online = !!o.online && this.zoom.enabled && mode === null;
    const near = { status: 'SCHEDULED' as const, id: { notIn: o.except ?? [] }, startsAt: { lt: new Date(Math.max(...spans.map((x) => +x.endsAt)) + gap) }, endsAt: { gt: new Date(Math.min(...spans.map((x) => +x.startsAt)) - gap) } };
    const kind: LessonKind = !who.students ? 'CLASS' : who.students.length === 1 ? 'INDIVIDUAL' : 'GROUP';
    const [accounts, loads, credit, check, close, live, hosts] = await Promise.all([
      o.online && mode ? this.meetings.warnings(picked, spans, o.except) : spans.map(() => ''),
      this.loads(who.teacherId, spans, o.except ?? []),
      this.credits.check(o.credit ?? null, spans.map((x) => toDateOnly(localTime(x.startsAt, schoolTz()).date)), kind),
      this.availabilityOf(who.teacherId, who.sectionId, who.students),
      gap ? this.prisma.scheduledLesson.findMany({ where: { ...near, teacherId: who.teacherId }, select: { startsAt: true, endsAt: true } }) : [],
      online ? this.prisma.scheduledLesson.findMany({ where: { ...near, online: true, meeting: null }, select: { startsAt: true, endsAt: true, meetingProvider: true, teacher: true } }).then((rows) => rows.filter((x) => this.meetings.mode(x) === null)) : [],
      online ? this.prisma.zoomHost.count({ where: { isActive: true, OR: [{ licenseType: null }, { licenseType: 2 }] } }) : 0,
    ]);
    return spans.map((x, i) => {
      const r = check(x.startsAt, x.endsAt), out: Warning[] = [], add = (code: Warning['code'], message: string) => out.push({ code, message });
      if (!r.teacherOk) add('TEACHER_TIME', 'الموعد خارج أوقات توفر المعلم');
      // غياب بعض طلاب الصف تنبيه، وغياب الطلاب المختارين للحصة مانع
      if (r.busyStudents) add(who.students ? 'STUDENT_TIME' : 'CLASS_TIME', `الموعد لا يناسب ${r.busyStudents} من طلاب الصف`);
      if (loads[i]) add('LOAD', loads[i]);
      for (const c of credit[i]) add('CREDIT', c);
      if (close.some((l) => overlaps(l, { startsAt: new Date(+x.startsAt - gap), endsAt: new Date(+x.endsAt + gap) }))) add('BREAK', `راحة المعلم بين الحصتين أقل من ${s.breakMinutes} دقيقة`);
      if (accounts[i]) add('ZOOM', accounts[i]);
      if (online && live.filter((l) => overlaps(l, x)).length >= hosts) add('ZOOM', 'الحصص المباشرة في هذا الوقت أكثر من مضيفي Zoom المتاحين');
      return out;
    });
  }

  /** المعلم لا يتجاوز الفحوص الإلزامية. الإدارة تؤكد، ويُسجَّل ما تجاوزته */
  async gate(user: AuthUser, list: Warning[], confirm?: boolean): Promise<{ needsConfirm: true; warnings: string[] } | null> {
    if (user.role !== 'ADMIN') {
      const must = (await scheduleSettings(this.prisma)).mandatoryChecks, hard = list.find((w) => must.includes(w.code));
      if (hard) throw new BadRequestException(`${hard.message}. اختر موعداً آخر أو راجع الإدارة`);
    }
    return list.length && !confirm ? { needsConfirm: true, warnings: [...new Set(list.map((w) => w.message))] } : null;
  }

  /** مواعيد خالية للمعلم والصف خلال أسبوعين، الأنسب أولاً */
  async options(user: AuthUser, id: string) {
    const l = await this.editable(user, id);
    await this.sync();
    const start = today(), end = new Date(start.getTime() + 14 * DAY);
    const [slots, settings, year, taken, check] = await Promise.all([
      this.slots(),
      this.prisma.schoolSettings.findUnique({ where: { id: 1 } }),
      this.prisma.academicYear.findUniqueOrThrow({ where: { id: l.yearId } }),
      this.prisma.scheduledLesson.findMany({ where: { id: { not: l.id }, status: 'SCHEDULED', date: { gte: start, lte: end }, OR: [{ teacherId: l.teacherId }, { sectionId: l.sectionId }] }, include }),
      this.availabilityOf(l.teacherId, l.sectionId, studentsOf(l)),
    ]);
    const leaves = await this.prisma.teacherLeave.findMany({ where: { teacherId: l.teacherId, status: 'APPROVED', endsAt: { gt: new Date() } } });
    const own = studentsOf(l);
    const busy = [...leaves, l, ...taken.filter((t) => t.teacherId === l.teacherId || !own || !studentsOf(t) || studentsOf(t)!.some((s) => own.includes(s)))];
    const out: { date: string; periodNo: number; startsAt: Date; endsAt: Date; teacherOk: boolean; busyStudents: number }[] = [];
    for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
      const date = new Date(t);
      if (date < year.startDate || date > year.endDate || !(settings?.workDays ?? [0, 1, 2, 3, 4]).includes(date.getUTCDay())) continue;
      for (const s of slots.values()) {
        const startsAt = zonedToUtc(date, s.startTime), endsAt = zonedToUtc(date, s.endTime);
        if (startsAt <= new Date() || busy.some((t) => overlaps(t, { startsAt, endsAt }))) continue;
        out.push({ date: iso(date), periodNo: s.number, startsAt, endsAt, ...check(startsAt, endsAt) });
      }
    }
    return out.sort((a, b) => Number(b.teacherOk) - Number(a.teacherOk) || a.busyStudents - b.busyStudents || +a.startsAt - +b.startsAt).slice(0, 12);
  }

  async move(user: AuthUser, id: string, dto: { date: string; periodNo: number; reason?: string; confirm?: boolean }) {
    const l = await this.editable(user, id);
    if (l.status === 'CANCELLED') throw new BadRequestException('الحصة ملغاة. أعدها أولاً ثم غيّر موعدها');
    await this.sync();
    const to = await this.target(l.yearId, dto.date, dto.periodNo);
    if (+to.startsAt === +l.startsAt) throw new BadRequestException('هذا هو موعد الحصة الحالي');
    const who = { ...l, students: studentsOf(l) };
    await this.assertFree(this.prisma, who, to, l.id);
    const [warnings] = await this.warnings(who, [to], { except: [l.id], online: l.online, provider: l.meetingProvider }), stop = await this.gate(user, warnings, dto.confirm);
    if (stop) return stop;
    const back = !!l.originalDate && +l.originalDate === +to.date && l.originalPeriodNo === to.periodNo;
    const r = await this.locked(async (tx) => {
      await this.assertFree(tx, who, to, l.id);
      await this.credits.mark(tx, [l.id], 'RESCHEDULED', user.id);
      return this.write(tx, l.id, l.updatedAt, { ...to, movedAt: back ? null : new Date(), previousStartsAt: back ? null : l.startsAt, confirmedAt: new Date(), reason: dto.reason || null, changedById: user.id, remindedAt: new Date() });
    });
    await this.zoom.reschedule([id]);
    await this.audit.log({ userId: user.id, action: 'LESSON_MOVED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, from: l.startsAt, to: to.startsAt, reason: dto.reason, warnings: warnings.map((w) => w.message) } });
    await this.tell(user, r, 'MOVED', 'تغيّر موعد حصة', (t) => `${this.name(r)} — من ${t(l.startsAt)} إلى ${t(r.startsAt)}`);
    return { message: 'تم تغيير موعد الحصة وإشعار أولياء الأمور', lesson: this.view(user, r) };
  }

  async cancel(user: AuthUser, id: string, reason: string, by?: CancelBy) {
    const l = await this.editable(user, id);
    if (l.status === 'CANCELLED') throw new BadRequestException('الحصة ملغاة من قبل');
    const r = await this.locked(async (tx) => {
      await this.credits.cancelled(tx, [l], by, user.id);
      return this.write(tx, id, l.updatedAt, { status: 'CANCELLED', reason, changedById: user.id });
    });
    await this.zoom.cancelled([id]);
    await this.audit.log({ userId: user.id, action: 'LESSON_CANCELLED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt, reason, requestedBy: by } });
    await this.tell(user, r, 'CANCELLED', 'أُلغيت حصة', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'تم إلغاء الحصة وإشعار أولياء الأمور', lesson: this.view(user, r) };
  }

  async restore(user: AuthUser, id: string) {
    const l = await this.editable(user, id);
    if (l.status !== 'CANCELLED') throw new BadRequestException('الحصة قائمة وليست ملغاة');
    const r = await this.locked(async (tx) => {
      await this.assertFree(tx, { ...l, students: studentsOf(l) }, l, l.id);
      await this.credits.reserve(tx, [l], studentsOf(l), user.id, true);
      return this.write(tx, id, l.updatedAt, { status: 'SCHEDULED', reason: null, changedById: user.id });
    });
    this.touch();
    const zoomWarning = l.online ? await this.zoom.restored(id, user.role === 'ADMIN') : null;
    await this.audit.log({ userId: user.id, action: 'LESSON_RESTORED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt } });
    await this.tell(user, r, 'CREATED', 'عادت حصة ملغاة إلى موعدها', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'عادت الحصة وأُشعر أولياء الأمور', lesson: this.view(user, r), zoomWarning };
  }

  /** حصة منفردة خارج الجدول الأسبوعي (تعويضية مثلاً) */
  async create(user: AuthUser, dto: { sectionSubjectId: string; teacherId: string; date: string; periodNo: number; room?: string; confirm?: boolean }) {
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId }, include: { section: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في الصف');
    await this.scope.assertYearWritable(ss.section.yearId);
    if (!(await this.prisma.teachingAssignment.count({ where: { teacherId: dto.teacherId, sectionSubjectId: ss.id } }))) throw new BadRequestException('الأستاذ غير مسند لهذه المادة في هذا الصف. أسنده أولاً من صفحة توزيع الأساتذة');
    await this.sync();
    const at = await this.target(ss.section.yearId, dto.date, dto.periodNo);
    const who = { yearId: ss.section.yearId, teacherId: dto.teacherId, sectionId: ss.sectionId, students: null };
    await this.assertFree(this.prisma, who, at);
    const [warnings] = await this.warnings(who, [at], { online: true }), stop = await this.gate(user, warnings, dto.confirm);
    if (stop) return stop;
    const r = await this.locked(async (tx) => {
      await this.assertFree(tx, who, at);
      return tx.scheduledLesson.create({ data: { ...at, yearId: ss.section.yearId, sectionId: ss.sectionId, sectionSubjectId: ss.id, teacherId: dto.teacherId, room: dto.room || ss.section.room, changedById: user.id, createdById: user.id, remindedAt: new Date(), confirmedAt: new Date() }, include });
    });
    await this.audit.log({ userId: user.id, action: 'LESSON_ADDED', entity: 'ScheduledLesson', entityId: r.id, details: { subject: r.sectionSubject.subject.name, startsAt: r.startsAt, warnings: warnings.map((w) => w.message) } });
    await this.tell(user, r, 'CREATED', 'حصة إضافية', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'أُضيفت الحصة وأُشعر أولياء الأمور', lesson: this.view(user, r) };
  }

  /** updatedAt يمنع أن يكتب مستخدم فوق تعديل سبقه */
  write(tx: Tx, id: string, updatedAt: Date, data: Prisma.ScheduledLessonUncheckedUpdateInput) {
    return tx.scheduledLesson.update({ where: { id, updatedAt }, data, include });
  }

  private async guard<T>(fn: () => Promise<T>) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new ConflictException('حُجز هذا الموعد قبل لحظات. اختر موعداً آخر');
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') throw new ConflictException('تغيّرت هذه الحصة قبل لحظات. حدّث الصفحة وأعد المحاولة');
      throw e;
    }
  }

  name(l: Lesson) {
    return `${l.sectionSubject.subject.name} (${groupName(l.section)})`;
  }

  /** إشعار أولياء أمور طلاب الحصة والمعلم، والإدارة إن كان المعلم صاحب التعديل. الوقت بتوقيت كل مستلم */
  async tell(actor: AuthUser | null, l: Lesson, event: LessonEvent, title: string, body: (t: (d: Date) => string) => string) {
    if (!(await scheduleSettings(this.prisma)).events.includes(event)) return;
    const parents = await this.notify.lessonGuardianUserIds(l);
    const admins = actor?.role === 'TEACHER' ? await this.notify.adminUserIds('timetable.manage') : [];
    const links = new Map<string, string>();
    for (const id of admins) links.set(id, '/admin/timetable?view=lessons');
    for (const id of parents) links.set(id, '/parent/timetable');
    links.set(l.teacher.user.id, '/teacher/timetable');
    if (actor) links.delete(actor.id);
    const users = await this.prisma.user.findMany({ where: { id: { in: [...links.keys()] }, isActive: true }, select: { id: true, timezone: true } });
    const groups = new Map<string, { ids: string[]; tz: string; link: string }>();
    for (const u of users) {
      const tz = u.timezone ?? schoolTz(), link = links.get(u.id)!;
      const g = groups.get(`${tz}|${link}`) ?? { ids: [], tz, link };
      g.ids.push(u.id);
      groups.set(`${tz}|${link}`, g);
    }
    for (const g of groups.values()) await this.notify.notify(g.ids, { type: 'LESSON', title, body: body((d) => localTime(d, g.tz).text), link: g.link });
  }

  // ------------------------------------------------------------ للحضور ولوحة المعلم

  /**
   * حصص المعلم في يوم: الجدول الأسبوعي بعد تطبيق التأجيل والإلغاء والحصص الإضافية.
   * يعتمد الجدول أساساً ليبقى صحيحاً للأيام التي سبقت تفعيل الحصص المؤرخة.
   */
  async teacherDay(teacherId: string, yearId: string, date: Date) {
    const rel = { section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } as const;
    const [entries, changes] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { teacherId, yearId, day: date.getUTCDay() }, include: rel }),
      this.prisma.scheduledLesson.findMany({ where: { yearId, OR: [{ teacherId, date }, { originalDate: date, OR: [{ teacherId }, { timetableEntry: { teacherId } }] }] }, include: rel }),
    ]);
    const gone = new Set(changes.filter((l) => l.timetableEntryId && +l.originalDate! === +date && (l.movedAt || l.isPinned || l.status === 'CANCELLED')).map((l) => l.timetableEntryId));
    const added = changes.filter((l) => l.teacherId === teacherId && +l.date === +date && l.status === 'SCHEDULED' && (l.movedAt || l.isPinned || !l.timetableEntryId));
    const day = [...entries.filter((e) => !gone.has(e.id)), ...added.map((l) => ({ id: l.id, yearId, sectionId: l.sectionId, sectionSubjectId: l.sectionSubjectId, teacherId, day: date.getUTCDay(), periodNo: l.periodNo, room: l.room, section: l.section, sectionSubject: l.sectionSubject }))];
    return day.sort((a, b) => a.periodNo - b.periodNo);
  }

  /** الحصة القائمة لصف في تاريخ ورقم حصة، أو null إن أُلغيت أو أُجّلت */
  async lessonAt(sectionId: string, date: Date, periodNo: number) {
    const rel = { sectionSubject: { include: { subject: true } }, teacher: { include: { user: { select: { fullName: true } } } } } as const;
    const lesson = await this.prisma.scheduledLesson.findFirst({ where: { sectionId, date, periodNo, status: 'SCHEDULED' }, include: rel });
    if (lesson) return lesson;
    const entry = await this.prisma.timetableEntry.findUnique({ where: { sectionId_day_periodNo: { sectionId, day: date.getUTCDay(), periodNo } }, include: rel });
    if (!entry) return null;
    const changed = await this.prisma.scheduledLesson.count({ where: { timetableEntryId: entry.id, originalDate: date, OR: [{ movedAt: { not: null } }, { status: 'CANCELLED' }] } });
    return changed ? null : entry;
  }

  /** عند أول تسجيل لحضورها. الإشعار متوقف ما لم تشغّله الإدارة */
  async completed(actor: AuthUser, at: { sectionId: string; date: Date; periodNo: number }) {
    const l = await this.prisma.scheduledLesson.findFirst({ where: { ...at, status: 'SCHEDULED' }, include });
    if (l) await this.tell(actor, l, 'COMPLETED', 'انتهت حصة وسُجّل حضورها', (t) => `${this.name(l)} — ${t(l.startsAt)}`);
  }

  /** حصة أسبوعية جديدة لا يجوز أن تقع فوق حصة نُقلت أو أُضيفت إلى الوقت نفسه */
  async assertWeeklySlotFree(s: { teacherId: string; sectionId: string; day: number; periodNo: number }, tx: Tx = this.prisma) {
    const rows = await tx.scheduledLesson.findMany({
      where: { status: 'SCHEDULED', startsAt: { gt: new Date() }, AND: [{ OR: [{ movedAt: { not: null } }, { isPinned: true }, { originalDate: null }] }, { OR: [{ teacherId: s.teacherId }, { sectionId: s.sectionId }] }] },
      include, orderBy: { date: 'asc' },
    });
    const slot = (await this.slots()).get(s.periodNo);
    const hits = (x: Lesson) => [x.date, new Date(+x.date + DAY)].some((d) => d.getUTCDay() === s.day && !!slot && overlaps(x, { startsAt: zonedToUtc(d, slot.startTime), endsAt: zonedToUtc(d, slot.endTime) }));
    const l = rows.find(hits);
    if (l) throw new ConflictException(`تعارض: توجد حصة ${l.sectionSubject.subject.name} مؤجلة أو إضافية في ${DAY_NAMES[s.day]} ${iso(l.date)} الحصة ${s.periodNo}`);
  }

  // ------------------------------------------------------------ أوقات التوفر

  private async owner(user: AuthUser, q: { teacherId?: string; studentId?: string }) {
    if (user.role === 'TEACHER') return { teacherId: user.teacherId! };
    if (q.studentId) {
      await this.scope.assertStudentAccess(user, q.studentId);
      return { studentId: q.studentId };
    }
    if (user.role !== 'ADMIN') throw new BadRequestException('يرجى اختيار الابن');
    if (!q.teacherId || !(await this.prisma.teacher.count({ where: { id: q.teacherId } }))) throw new NotFoundException('الأستاذ غير موجود');
    return { teacherId: q.teacherId };
  }

  async availability(user: AuthUser, q: { teacherId?: string; studentId?: string }) {
    return this.prisma.availabilitySlot.findMany({ where: await this.owner(user, q), orderBy: [{ day: 'asc' }, { startTime: 'asc' }] });
  }

  async setAvailability(user: AuthUser, q: { teacherId?: string; studentId?: string }, dto: { timezone: string; slots: { day: number; startTime: string; endTime: string }[] }) {
    const own = await this.owner(user, q);
    const sorted = [...dto.slots].sort((a, b) => a.day - b.day || a.startTime.localeCompare(b.startTime));
    sorted.forEach((s, i) => {
      if (s.endTime <= s.startTime) throw new BadRequestException('وقت النهاية يجب أن يكون بعد وقت البداية');
      const p = sorted[i - 1];
      if (p && p.day === s.day && p.endTime > s.startTime) throw new BadRequestException(`يوجد وقتان متداخلان يوم ${DAY_NAMES[s.day]}`);
    });
    await this.prisma.$transaction([
      this.prisma.availabilitySlot.deleteMany({ where: own }),
      this.prisma.availabilitySlot.createMany({ data: sorted.map(({ day, startTime, endTime }) => ({ ...own, day, startTime, endTime, timezone: dto.timezone })) }),
    ]);
    await this.audit.log({ userId: user.id, action: 'AVAILABILITY_UPDATED', entity: own.teacherId ? 'Teacher' : 'Student', entityId: own.teacherId ?? own.studentId, details: { slots: sorted.length, timezone: dto.timezone } });
    return { message: 'تم حفظ أوقات التوفر' };
  }

  async setTimezone(user: AuthUser, timezone: string) {
    await this.prisma.user.updateMany({ where: { id: user.id, OR: [{ timezone: null }, { timezone: { not: timezone } }] }, data: { timezone } });
    return { timezone };
  }
}
