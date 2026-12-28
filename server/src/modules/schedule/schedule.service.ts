import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PeriodSlot, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ZoomService } from '../zoom/zoom.module';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz, zonedToUtc } from '../../common/timezone';
import { DAY_NAMES, toDateOnly, today } from '../../common/utils';

const DAY = 86_400_000;
/** تتولد الحصص لهذا العدد من الأيام القادمة، ولا تؤجَّل حصة إلى أبعد منه */
export const HORIZON_DAYS = 60;
const SYNC_EVERY = 5 * 60_000;

const include = {
  sectionSubject: { include: { subject: true } },
  section: { include: { gradeLevel: true } },
  teacher: { include: { user: { select: { id: true, fullName: true } } } },
} satisfies Prisma.ScheduledLessonInclude;
type Lesson = Prisma.ScheduledLessonGetPayload<{ include: typeof include }>;
type Slot = { teacherId: string; sectionId: string; date: Date; periodNo: number };
type AvailabilityRow = { day: number; startTime: string; endTime: string; timezone: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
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

  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService, private zoom: ZoomService) {}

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
      this.prisma.timetableEntry.findMany({ where: { yearId: year.id } }),
      this.slots(),
      this.prisma.schoolSettings.findUnique({ where: { id: 1 } }),
    ]);
    const workDays = settings?.workDays ?? [0, 1, 2, 3, 4];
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
        want.set(`${e.id}|${iso(date)}`, {
          yearId: year.id, sectionId: e.sectionId, sectionSubjectId: e.sectionSubjectId, teacherId: e.teacherId, timetableEntryId: e.id,
          date, periodNo: e.periodNo, startsAt, endsAt: zonedToUtc(date, slot.endTime), room: e.room, originalDate: date, originalPeriodNo: e.periodNo,
        });
      }
    }
    // originalDate فارغ للحصة المنفردة، فلا تدخل هنا. ويشمل حصص سنة سابقة بقيت بعد تغيير السنة الحالية
    const have = await this.prisma.scheduledLesson.findMany({ where: { startsAt: { gt: now }, originalDate: { not: null }, movedAt: null } });
    const drop: string[] = [];
    for (const l of have) {
      const w = l.timetableEntryId ? want.get(`${l.timetableEntryId}|${iso(l.originalDate!)}`) : undefined;
      const same = w && w.teacherId === l.teacherId && w.sectionSubjectId === l.sectionSubjectId && w.sectionId === l.sectionId && (w.room ?? null) === l.room && +w.startsAt === +l.startsAt && +w.endsAt === +l.endsAt;
      if (same || (w && l.status === 'CANCELLED')) want.delete(`${l.timetableEntryId}|${iso(l.originalDate!)}`);
      else drop.push(l.id);
    }
    if (drop.length) await this.zoom.release(drop);
    await this.prisma.$transaction([
      this.prisma.scheduledLesson.deleteMany({ where: { id: { in: drop } } }),
      // الموعد الذي أُجّلت حصته موجود بمفتاحه (entry + originalDate) فلا يتولد مرة ثانية
      this.prisma.scheduledLesson.createMany({ data: [...want.values()], skipDuplicates: true }),
    ]);
    // الحصة المؤجلة تتبع معلمها الجديد إن نُقل إسنادها، ما لم يكن مشغولاً في موعدها (تبقى مع السابق لتقرر الإدارة)
    const byId = new Map(entries.map((e) => [e.id, e]));
    for (const l of await this.prisma.scheduledLesson.findMany({ where: { startsAt: { gt: now }, movedAt: { not: null }, timetableEntryId: { not: null } } })) {
      const e = byId.get(l.timetableEntryId!);
      if (!e || e.teacherId === l.teacherId) continue;
      const busy = await this.prisma.scheduledLesson.count({ where: { teacherId: e.teacherId, date: l.date, periodNo: l.periodNo, status: 'SCHEDULED' } });
      if (!busy) await this.prisma.scheduledLesson.update({ where: { id: l.id }, data: { teacherId: e.teacherId } });
    }
    this.syncedAt = started;
  }

  private horizon() {
    return new Date(today().getTime() + HORIZON_DAYS * DAY);
  }

  private async slots() {
    return new Map((await this.prisma.periodSlot.findMany({ orderBy: { number: 'asc' } })).map((p) => [p.number, p] as [number, PeriodSlot]));
  }

  private canManage(user: AuthUser, l: { teacherId: string; startsAt: Date }) {
    if (l.startsAt <= new Date() || !user.permissions.includes('lessons.manage')) return false;
    return user.role === 'ADMIN' || (user.role === 'TEACHER' && l.teacherId === user.teacherId);
  }

  private view(user: AuthUser, l: Lesson) {
    return {
      id: l.id, date: iso(l.date), periodNo: l.periodNo, startsAt: l.startsAt, endsAt: l.endsAt, room: l.room, status: l.status, reason: l.reason,
      movedFrom: l.movedAt && l.originalDate ? { date: iso(l.originalDate), periodNo: l.originalPeriodNo } : null,
      extra: !l.originalDate,
      subject: l.sectionSubject.subject.name,
      section: { id: l.sectionId, name: l.section.name, gradeLevel: { name: l.section.gradeLevel.name } },
      teacher: { id: l.teacherId, fullName: l.teacher.user.fullName },
      canManage: this.canManage(user, l),
      live: this.zoom.enabled,
    };
  }

  async list(user: AuthUser, q: { from: string; to?: string; sectionId?: string; teacherId?: string; studentId?: string }) {
    const from = toDateOnly(q.from);
    const to = q.to ? toDateOnly(q.to) : new Date(from.getTime() + 6 * DAY);
    if (to < from || to.getTime() - from.getTime() > 45 * DAY) throw new BadRequestException('اختر مدة لا تزيد على 45 يوماً');
    const where: Prisma.ScheduledLessonWhereInput = { date: { gte: from, lte: to } };
    if (user.role === 'ADMIN') Object.assign(where, { sectionId: q.sectionId, teacherId: q.teacherId });
    else if (user.role === 'TEACHER') where.teacherId = user.teacherId!;
    else {
      if (!q.studentId) throw new BadRequestException('يرجى اختيار الابن');
      await this.scope.assertStudentAccess(user, q.studentId);
      where.section = { enrollments: { some: { studentId: q.studentId } } };
    }
    await this.sync();
    const [items, slots] = await Promise.all([this.prisma.scheduledLesson.findMany({ where, include, orderBy: [{ startsAt: 'asc' }, { sectionId: 'asc' }], take: 2000 }), this.slots()]);
    return { timezone: schoolTz(), until: iso(this.horizon()), periods: [...slots.values()], items: items.map((l) => this.view(user, l)) };
  }

  private async editable(user: AuthUser, id: string) {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id }, include });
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

  private async assertFree(s: Slot, exceptId?: string) {
    const clash = await this.prisma.scheduledLesson.findFirst({
      where: { id: { not: exceptId }, status: 'SCHEDULED', date: s.date, periodNo: s.periodNo, OR: [{ teacherId: s.teacherId }, { sectionId: s.sectionId }] },
      include,
    });
    if (!clash) return;
    throw new ConflictException(
      clash.sectionId === s.sectionId
        ? `تعارض: للمستوى حصة ${clash.sectionSubject.subject.name} في هذا الموعد`
        : `تعارض: الأستاذ لديه حصة في ${groupName(clash.section)} في الوقت نفسه`,
    );
  }

  private async availabilityOf(teacherId: string, sectionId: string) {
    const [teacher, students] = await Promise.all([
      this.prisma.availabilitySlot.findMany({ where: { teacherId } }),
      this.prisma.student.findMany({ where: { status: 'ACTIVE', enrollments: { some: { sectionId } }, availability: { some: {} } }, select: { availability: true } }),
    ]);
    return (startsAt: Date, endsAt: Date) => ({
      teacherOk: fits(teacher, startsAt, endsAt),
      busyStudents: students.filter((s) => !fits(s.availability, startsAt, endsAt)).length,
    });
  }

  private async warnings(teacherId: string, sectionId: string, at: { startsAt: Date; endsAt: Date }) {
    const r = (await this.availabilityOf(teacherId, sectionId))(at.startsAt, at.endsAt);
    const out: string[] = [];
    if (!r.teacherOk) out.push('الموعد خارج أوقات توفر المعلم');
    if (r.busyStudents) out.push(`الموعد لا يناسب ${r.busyStudents} من طلاب المستوى`);
    return out;
  }

  /** مواعيد خالية للمعلم والمستوى خلال أسبوعين، الأنسب أولاً */
  async options(user: AuthUser, id: string) {
    const l = await this.editable(user, id);
    await this.sync();
    const start = today(), end = new Date(start.getTime() + 14 * DAY);
    const [slots, settings, year, taken, check] = await Promise.all([
      this.slots(),
      this.prisma.schoolSettings.findUnique({ where: { id: 1 } }),
      this.prisma.academicYear.findUniqueOrThrow({ where: { id: l.yearId } }),
      this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', date: { gte: start, lte: end }, OR: [{ teacherId: l.teacherId }, { sectionId: l.sectionId }] }, select: { date: true, periodNo: true } }),
      this.availabilityOf(l.teacherId, l.sectionId),
    ]);
    const busy = new Set(taken.map((t) => `${iso(t.date)}|${t.periodNo}`));
    const out: { date: string; periodNo: number; startsAt: Date; endsAt: Date; teacherOk: boolean; busyStudents: number }[] = [];
    for (let t = start.getTime(); t <= end.getTime(); t += DAY) {
      const date = new Date(t);
      if (date < year.startDate || date > year.endDate || !(settings?.workDays ?? [0, 1, 2, 3, 4]).includes(date.getUTCDay())) continue;
      for (const s of slots.values()) {
        const startsAt = zonedToUtc(date, s.startTime), endsAt = zonedToUtc(date, s.endTime);
        if (startsAt <= new Date() || busy.has(`${iso(date)}|${s.number}`)) continue;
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
    await this.assertFree({ ...l, ...to }, l.id);
    const warnings = await this.warnings(l.teacherId, l.sectionId, to);
    if (warnings.length && !dto.confirm) return { needsConfirm: true, warnings };
    const back = !!l.originalDate && +l.originalDate === +to.date && l.originalPeriodNo === to.periodNo;
    const r = await this.write(l.id, l.updatedAt, { ...to, movedAt: back ? null : l.originalDate ? new Date() : null, reason: dto.reason || null, changedById: user.id, remindedAt: null });
    await this.zoom.release([id]);
    await this.audit.log({ userId: user.id, action: 'LESSON_MOVED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, from: l.startsAt, to: to.startsAt, reason: dto.reason, warnings } });
    await this.tell(user, r, 'تغيّر موعد حصة', (t) => `${this.name(r)} — من ${t(l.startsAt)} إلى ${t(r.startsAt)}`);
    return { message: 'تم تغيير موعد الحصة وإشعار أولياء الأمور', lesson: this.view(user, r) };
  }

  async cancel(user: AuthUser, id: string, reason: string) {
    const l = await this.editable(user, id);
    if (l.status === 'CANCELLED') throw new BadRequestException('الحصة ملغاة من قبل');
    const r = await this.write(id, l.updatedAt, { status: 'CANCELLED', reason, changedById: user.id });
    await this.zoom.release([id]);
    await this.audit.log({ userId: user.id, action: 'LESSON_CANCELLED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt, reason } });
    await this.tell(user, r, 'أُلغيت حصة', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'تم إلغاء الحصة وإشعار أولياء الأمور', lesson: this.view(user, r) };
  }

  async restore(user: AuthUser, id: string) {
    const l = await this.editable(user, id);
    if (l.status !== 'CANCELLED') throw new BadRequestException('الحصة قائمة وليست ملغاة');
    await this.assertFree(l, l.id);
    const r = await this.write(id, l.updatedAt, { status: 'SCHEDULED', reason: null, changedById: user.id });
    this.touch();
    await this.audit.log({ userId: user.id, action: 'LESSON_RESTORED', entity: 'ScheduledLesson', entityId: id, details: { subject: l.sectionSubject.subject.name, startsAt: l.startsAt } });
    await this.tell(user, r, 'عادت حصة ملغاة إلى موعدها', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'عادت الحصة وأُشعر أولياء الأمور', lesson: this.view(user, r) };
  }

  /** حصة منفردة خارج الجدول الأسبوعي (تعويضية مثلاً) */
  async create(user: AuthUser, dto: { sectionSubjectId: string; teacherId: string; date: string; periodNo: number; room?: string; confirm?: boolean }) {
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId }, include: { section: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في المستوى');
    await this.scope.assertYearWritable(ss.section.yearId);
    if (!(await this.prisma.teachingAssignment.count({ where: { teacherId: dto.teacherId, sectionSubjectId: ss.id } }))) throw new BadRequestException('الأستاذ غير مسند لهذه المادة في هذا المستوى. أسنده أولاً من صفحة توزيع الأساتذة');
    await this.sync();
    const at = await this.target(ss.section.yearId, dto.date, dto.periodNo);
    await this.assertFree({ teacherId: dto.teacherId, sectionId: ss.sectionId, ...at });
    const warnings = await this.warnings(dto.teacherId, ss.sectionId, at);
    if (warnings.length && !dto.confirm) return { needsConfirm: true, warnings };
    const r = await this.guard(() => this.prisma.scheduledLesson.create({ data: { ...at, yearId: ss.section.yearId, sectionId: ss.sectionId, sectionSubjectId: ss.id, teacherId: dto.teacherId, room: dto.room || ss.section.room, changedById: user.id }, include }));
    await this.audit.log({ userId: user.id, action: 'LESSON_ADDED', entity: 'ScheduledLesson', entityId: r.id, details: { subject: r.sectionSubject.subject.name, startsAt: r.startsAt, warnings } });
    await this.tell(user, r, 'حصة إضافية', (t) => `${this.name(r)} — ${t(r.startsAt)}`);
    return { message: 'أُضيفت الحصة وأُشعر أولياء الأمور', lesson: this.view(user, r) };
  }

  /** updatedAt يمنع أن يكتب مستخدم فوق تعديل سبقه */
  private write(id: string, updatedAt: Date, data: Prisma.ScheduledLessonUncheckedUpdateInput) {
    return this.guard(() => this.prisma.scheduledLesson.update({ where: { id, updatedAt }, data, include }));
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

  private name(l: Lesson) {
    return `${l.sectionSubject.subject.name} (${groupName(l.section)})`;
  }

  /** إشعار أولياء أمور المستوى والمعلم، والإدارة إن كان المعلم صاحب التعديل. الوقت بتوقيت كل مستلم */
  private async tell(actor: AuthUser, l: Lesson, title: string, body: (t: (d: Date) => string) => string) {
    const parents = await this.notify.sectionGuardianUserIds(l.sectionId);
    const admins = actor.role === 'TEACHER' ? await this.notify.adminUserIds() : [];
    const links = new Map<string, string>();
    for (const id of admins) links.set(id, '/admin/timetable?view=lessons');
    for (const id of parents) links.set(id, '/parent/timetable');
    links.set(l.teacher.user.id, '/teacher/timetable');
    links.delete(actor.id);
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
      this.prisma.scheduledLesson.findMany({ where: { teacherId, yearId, OR: [{ date }, { originalDate: date }] }, include: rel }),
    ]);
    const gone = new Set(changes.filter((l) => l.timetableEntryId && +l.originalDate! === +date && (l.movedAt || l.status === 'CANCELLED')).map((l) => l.timetableEntryId));
    const added = changes.filter((l) => +l.date === +date && l.status === 'SCHEDULED' && (l.movedAt || !l.timetableEntryId));
    const day = [...entries.filter((e) => !gone.has(e.id)), ...added.map((l) => ({ id: l.id, yearId, sectionId: l.sectionId, sectionSubjectId: l.sectionSubjectId, teacherId, day: date.getUTCDay(), periodNo: l.periodNo, room: l.room, section: l.section, sectionSubject: l.sectionSubject }))];
    return day.sort((a, b) => a.periodNo - b.periodNo);
  }

  /** الحصة القائمة لمستوى في تاريخ ورقم حصة، أو null إن أُلغيت أو أُجّلت */
  async lessonAt(sectionId: string, date: Date, periodNo: number) {
    const rel = { sectionSubject: { include: { subject: true } }, teacher: { include: { user: { select: { fullName: true } } } } } as const;
    const lesson = await this.prisma.scheduledLesson.findFirst({ where: { sectionId, date, periodNo, status: 'SCHEDULED' }, include: rel });
    if (lesson) return lesson;
    const entry = await this.prisma.timetableEntry.findUnique({ where: { sectionId_day_periodNo: { sectionId, day: date.getUTCDay(), periodNo } }, include: rel });
    if (!entry) return null;
    const changed = await this.prisma.scheduledLesson.count({ where: { timetableEntryId: entry.id, originalDate: date, OR: [{ movedAt: { not: null } }, { status: 'CANCELLED' }] } });
    return changed ? null : entry;
  }

  /** حصة أسبوعية جديدة لا يجوز أن تقع فوق حصة نُقلت أو أُضيفت إلى الوقت نفسه */
  async assertWeeklySlotFree(s: { teacherId: string; sectionId: string; day: number; periodNo: number }) {
    const rows = await this.prisma.scheduledLesson.findMany({
      where: { status: 'SCHEDULED', startsAt: { gt: new Date() }, periodNo: s.periodNo, AND: [{ OR: [{ movedAt: { not: null } }, { originalDate: null }] }, { OR: [{ teacherId: s.teacherId }, { sectionId: s.sectionId }] }] },
      include, orderBy: { date: 'asc' },
    });
    const l = rows.find((x) => x.date.getUTCDay() === s.day);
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
