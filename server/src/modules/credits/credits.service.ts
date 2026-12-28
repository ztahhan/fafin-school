import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { LessonKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { ScopeService } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { attended, today } from '../../common/utils';

type Tx = Prisma.TransactionClient;
const DAY = 86_400_000;
export type Outcome = 'CONSUME' | 'REFUND';
/** قرارات الإدارة لكل باقة. الناقص منها لا يُخمَّن: يذهب إلى قائمة القرارات */
export interface CreditRules { absent?: Outcome; excused?: Outcome; platformCancel?: Outcome; familyCancelEarly?: Outcome; familyCancelLate?: Outcome; cancelHours?: number; unused?: 'EXPIRE' | 'CARRY' }
export type CancelBy = 'PLATFORM' | 'FAMILY';
type Holder = 'RESERVED' | 'CHARGED' | 'REVIEW';
const holds = (s: string) => ['RESERVED', 'CHARGED', 'REVIEW'].includes(s);

const useInclude = { bucket: { include: { subscription: { include: { plan: true } } } } } satisfies Prisma.LessonCreditUseInclude;
type Use = Prisma.LessonCreditUseGetPayload<{ include: typeof useInclude }>;

function addMonths(d: Date, n: number) {
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, Math.min(d.getUTCDate(), last)));
}

/**
 * رصيد الحصص. لكل طالب وحصة استعمال واحد (LessonCreditUse)، وكل حركة سطر في دفتر لا يُعدّل.
 * الرصيد يُحجز عند الحجز، ويُحسم أو يُعاد من سجل الحضور وقواعد الباقة.
 */
@Injectable()
export class CreditsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService) {}

  // ------------------------------------------------------------ الدفتر
  /** قفل الرصيد ثم الحركة. المفتاح المكرر لا يغيّر شيئاً، والرصيد لا ينزل عن صفر */
  private async post(tx: Tx, bucketId: string, e: { key: string; type: string; quantity: number; lessonId?: string; reason?: string; actorId?: string | null }) {
    await tx.$queryRaw`SELECT 1 FROM "LessonCreditBucket" WHERE "id" = ${bucketId} FOR UPDATE`;
    const done = await tx.lessonCreditEntry.findUnique({ where: { key: e.key } });
    if (done) return done;
    const b = await tx.lessonCreditBucket.findUniqueOrThrow({ where: { id: bucketId } }), after = b.balance + e.quantity;
    if (after < 0) throw new BadRequestException('رصيد الحصص لا يكفي');
    await tx.lessonCreditBucket.update({ where: { id: bucketId }, data: { balance: after } });
    return tx.lessonCreditEntry.create({ data: { key: e.key, bucketId, studentId: b.studentId, subscriptionId: b.subscriptionId, lessonId: e.lessonId, type: e.type, quantity: e.quantity, balanceBefore: b.balance, balanceAfter: after, reason: e.reason, actorId: e.actorId ?? null } });
  }

  /** ينشئ أرصدة الاشتراك المفعّل مرة واحدة. old: اشتراك سبق عدّ حصص الباقة، بقرار الإدارة */
  private async open(tx: Tx, studentId: string, old?: { subscriptionId: string; actorId: string }) {
    const subs = await tx.subscription.findMany({ where: { id: old?.subscriptionId, studentId, status: 'ACTIVE', creditBuckets: { none: {} }, endsOn: { gte: today() }, plan: { lessonCredits: { not: null } } }, include: { plan: true } });
    for (const s of subs) {
      if (!old && (!s.plan.creditsSince || s.createdAt < s.plan.creditsSince)) continue;
      await tx.$queryRaw`SELECT 1 FROM "Subscription" WHERE "id" = ${s.id} FOR UPDATE`;
      const parts: { startsOn: Date; endsOn: Date }[] = [];
      if (s.plan.creditPeriod === 'MONTH') for (let i = 0; addMonths(s.startsOn, i) <= s.endsOn; i++) parts.push({ startsOn: addMonths(s.startsOn, i), endsOn: new Date(Math.min(+addMonths(s.startsOn, i + 1) - DAY, +s.endsOn)) });
      else parts.push({ startsOn: s.startsOn, endsOn: s.endsOn });
      for (const p of parts) {
        if (p.endsOn < today() || (await tx.lessonCreditBucket.count({ where: { subscriptionId: s.id, startsOn: p.startsOn } }))) continue;
        const b = await tx.lessonCreditBucket.create({ data: { ...p, subscriptionId: s.id, studentId, granted: s.plan.lessonCredits!, balance: 0 } });
        await this.post(tx, b.id, { key: `grant:${b.id}`, type: 'GRANTED', quantity: s.plan.lessonCredits!, reason: s.plan.name, actorId: old?.actorId });
      }
    }
    return subs.length;
  }

  private buckets(tx: Tx, studentIds: string[], kind: LessonKind) {
    return tx.lessonCreditBucket.findMany({ where: { studentId: { in: studentIds }, closedAt: null, subscription: { status: 'ACTIVE', plan: { creditKinds: { has: kind } } } }, orderBy: [{ endsOn: 'asc' }, { startsOn: 'asc' }] });
  }
  private covers = (b: { startsOn: Date; endsOn: Date }, date: Date) => b.startsOn <= date && b.endsOn >= date;

  // ------------------------------------------------------------ قبل الحجز
  /** لكل تاريخ: ما ينقص الطلاب. يحسب الحصص المتتالية معاً، فسلسلة من 8 حصص لا تمر برصيد 5 */
  async check(studentIds: string[] | null, dates: Date[], kind: LessonKind): Promise<string[][]> {
    if (!studentIds?.length) return dates.map(() => []);
    const s = await this.prisma.scheduleSettings.findUnique({ where: { id: 1 }, select: { requireSubscription: true } });
    await this.prisma.$transaction(async (tx) => { for (const id of studentIds) await this.open(tx, id); });
    const [rows, subs, students] = await Promise.all([
      this.buckets(this.prisma, studentIds, kind),
      this.prisma.subscription.findMany({ where: { studentId: { in: studentIds }, status: 'ACTIVE' }, include: { plan: true } }),
      this.prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, fullName: true } }),
    ]);
    const left = new Map(rows.map((b) => [b.id, b.balance]));
    return dates.map((date) => {
      const out: string[] = [];
      for (const st of students) {
        const mine = subs.filter((x) => x.studentId === st.id && this.covers(x, date)), here = rows.filter((b) => b.studentId === st.id && this.covers(b, date));
        if (!mine.length) { if (s?.requireSubscription) out.push(`لا اشتراك فعّال للطالب ${st.fullName} في هذا التاريخ`); continue; }
        // باقة أخرى فعّالة لا تعدّ الحصص تكفي وحدها
        if (!here.length || mine.some((x) => !x.plan.lessonCredits)) continue;
        const b = here.find((x) => left.get(x.id)! > 0);
        if (b) left.set(b.id, left.get(b.id)! - 1);
        else out.push(`انتهى رصيد حصص الطالب ${st.fullName}`);
      }
      return out;
    });
  }

  // ------------------------------------------------------------ دورة الحصة
  private async pick(tx: Tx, studentId: string, date: Date, kind: LessonKind) {
    await this.open(tx, studentId);
    if (await tx.subscription.count({ where: { studentId, status: 'ACTIVE', startsOn: { lte: date }, endsOn: { gte: date }, plan: { lessonCredits: null } } })) return { any: null, free: null };
    const rows = (await this.buckets(tx, [studentId], kind)).filter((b) => this.covers(b, date));
    return { any: rows[0] ?? null, free: rows.find((b) => b.balance > 0) ?? null };
  }

  /** حجز رصيد كل طالب مختار. من لا رصيد له (تجاوز الإدارة) لا يُحجز له شيء */
  async reserve(tx: Tx, lessons: { id: string; date: Date; kind: LessonKind }[], studentIds: string[] | null, actorId: string | null, restored = false) {
    if (!studentIds) return;
    // حصة أُلغيت ثم عادت: ما حُسم أو عُلّق بسبب الإلغاء يرجع حجزاً عادياً
    if (restored) for (const u of await tx.lessonCreditUse.findMany({ where: { lessonId: { in: lessons.map((l) => l.id) }, studentId: { in: studentIds }, state: { in: ['CHARGED', 'REVIEW'] } }, include: useInclude })) await this.turn(tx, u, 'RESERVED', 'RESERVED', actorId, null);
    for (const l of lessons) for (const studentId of studentIds) await this.hold(tx, l, studentId, actorId);
  }
  private async hold(tx: Tx, l: { id: string; date: Date; kind: LessonKind }, studentId: string, actorId: string | null): Promise<Use | null> {
    const old = await tx.lessonCreditUse.findUnique({ where: { lessonId_studentId: { lessonId: l.id, studentId } }, include: useInclude });
    if (old && holds(old.state)) return old;
    const { free } = await this.pick(tx, studentId, l.date, l.kind);
    if (!free) return old;
    const use = old ? await tx.lessonCreditUse.update({ where: { id: old.id }, data: { state: 'RESERVED', bucketId: free.id, note: null, decided: null, version: { increment: 1 } }, include: useInclude })
      : await tx.lessonCreditUse.create({ data: { lessonId: l.id, studentId, bucketId: free.id, state: 'RESERVED' }, include: useInclude });
    await this.post(tx, free.id, { key: `use:${use.id}:${use.version}`, type: 'RESERVED', quantity: -1, lessonId: l.id, actorId });
    return use;
  }

  private async turn(tx: Tx, u: Use, to: Holder | 'RELEASED', type: string, actorId: string | null, note: string | null, decided?: string | null) {
    if (u.state === to) { if (u.note !== note) await tx.lessonCreditUse.update({ where: { id: u.id }, data: { note } }); return; }
    const quantity = (holds(u.state) ? 1 : 0) - (to === 'RELEASED' ? 0 : 1);
    // لا رصيد لإعادة الحسم بعد تصحيح الحضور: يبقى القرار للإدارة
    if (quantity < 0 && u.bucket.balance < 1) return void (await tx.lessonCreditUse.update({ where: { id: u.id }, data: { note: 'لا رصيد كافياً لحسم هذه الحصة' } }));
    const n = await tx.lessonCreditUse.update({ where: { id: u.id }, data: { state: to, note, decided: decided ?? null, version: { increment: 1 } } });
    if (to !== 'REVIEW' || quantity) await this.post(tx, u.bucketId, { key: `use:${u.id}:${n.version}`, type, quantity, lessonId: u.lessonId, reason: note ?? undefined, actorId });
  }
  private apply(tx: Tx, u: Use, rule: Outcome | undefined, basis: string, why: string, types: [string, string], actorId: string | null) {
    // قرار سابق للإدارة على السبب نفسه يبقى
    if (u.decided === basis) return;
    if (!rule) return this.turn(tx, u, 'REVIEW', 'REVIEW', actorId, why);
    return rule === 'CONSUME' ? this.turn(tx, u, 'CHARGED', types[0], actorId, null) : this.turn(tx, u, 'RELEASED', types[1], actorId, null);
  }
  private rules = (u: Use) => (u.bucket.subscription.plan.creditRules ?? {}) as CreditRules;

  /** بعد حفظ الحضور أو تصحيحه */
  async settle(tx: Tx, at: { sectionId: string; date: Date; periodNo: number }, actorId: string | null) {
    const l = await tx.scheduledLesson.findFirst({ where: { ...at, status: 'SCHEDULED' }, select: { id: true, date: true, kind: true } });
    if (!l) return;
    const [session, uses] = await Promise.all([
      tx.attendanceSession.findUnique({ where: { sectionId_date_periodNo: at }, include: { records: { select: { studentId: true, status: true } } } }),
      tx.lessonCreditUse.findMany({ where: { lessonId: l.id }, include: useInclude }),
    ]);
    for (const r of session?.records ?? []) {
      let u: Use | null = uses.find((x) => x.studentId === r.studentId) ?? null;
      if (!u) {
        if (r.status === 'REVIEW') continue;
        const { any, free } = await this.pick(tx, r.studentId, l.date, l.kind);
        if (!any) continue;
        const rule = (await tx.subscription.findUniqueOrThrow({ where: { id: any.subscriptionId }, include: { plan: true } })).plan.creditRules as CreditRules | null;
        if ((r.status === 'ABSENT' && rule?.absent === 'REFUND') || (r.status === 'EXCUSED' && rule?.excused === 'REFUND')) continue;
        if (!free) { await tx.lessonCreditUse.create({ data: { lessonId: l.id, studentId: r.studentId, bucketId: any.id, state: 'RELEASED', note: 'لا رصيد كافياً لحسم هذه الحصة' } }); continue; }
        u = await this.hold(tx, l, r.studentId, actorId);
        if (!u) continue;
      }
      if (attended(r.status)) await this.apply(tx, u, 'CONSUME', r.status, '', ['COMPLETED', ''], actorId);
      else if (r.status === 'REVIEW') await this.apply(tx, u, undefined, r.status, 'الحضور يحتاج إلى مراجعة', ['', ''], actorId);
      else {
        const absent = r.status === 'ABSENT';
        await this.apply(tx, u, absent ? this.rules(u).absent : this.rules(u).excused, r.status, absent ? 'غاب الطالب، ولا قاعدة للغياب في الباقة' : 'غياب مبرر، ولا قاعدة له في الباقة', ['CONSUMED', 'REFUNDED'], actorId);
      }
    }
  }

  /** عند إلغاء الحصص. by: من طلب الإلغاء، وبدونه يقرر الموظف لاحقاً */
  async cancelled(tx: Tx, lessons: { id: string; startsAt: Date }[], by: CancelBy | undefined, actorId: string | null) {
    const uses = await tx.lessonCreditUse.findMany({ where: { lessonId: { in: lessons.map((l) => l.id) } }, include: useInclude });
    for (const u of uses.filter((x) => holds(x.state))) {
      const r = this.rules(u), hours = (+lessons.find((l) => l.id === u.lessonId)!.startsAt - Date.now()) / 3_600_000;
      const early = r.cancelHours === undefined ? undefined : hours >= r.cancelHours;
      const rule = by === 'PLATFORM' ? r.platformCancel : by === 'FAMILY' ? (early === undefined ? undefined : early ? r.familyCancelEarly : r.familyCancelLate) : undefined;
      await this.apply(tx, u, rule, 'CANCELLED', by ? 'أُلغيت الحصة، ولا قاعدة لهذا الإلغاء في الباقة' : 'أُلغيت الحصة ولم يُحدد من طلب الإلغاء', ['CONSUMED', 'CANCELLED'], actorId);
    }
  }
  /** حركة بلا أثر على الرصيد: تغيير موعد أو معلم */
  async mark(tx: Tx, lessonIds: string[], type: 'RESCHEDULED' | 'REPLACED', actorId: string | null) {
    for (const u of await tx.lessonCreditUse.findMany({ where: { lessonId: { in: lessonIds }, state: 'RESERVED' } })) {
      const n = await tx.lessonCreditUse.update({ where: { id: u.id }, data: { version: { increment: 1 } } });
      await this.post(tx, u.bucketId, { key: `use:${u.id}:${n.version}`, type, quantity: 0, lessonId: u.lessonId, actorId });
    }
  }
  /** تغيّر طلاب الحصة: من أُزيل يعود رصيده، ومن أُضيف يُحجز له */
  async studentsChanged(tx: Tx, lessons: { id: string; date: Date; kind: LessonKind }[], studentIds: string[] | null, actorId: string | null) {
    const uses = await tx.lessonCreditUse.findMany({ where: { lessonId: { in: lessons.map((l) => l.id) }, state: 'RESERVED', studentId: { notIn: studentIds ?? [] } }, include: useInclude });
    for (const u of uses) await this.turn(tx, u, 'RELEASED', 'REFUNDED', actorId, 'أُزيل الطالب من الحصة');
    await this.reserve(tx, lessons, studentIds, actorId);
  }

  // ------------------------------------------------------------ نهاية المدة
  /** الرصيد الباقي بعد نهاية مدته. بلا قاعدة يبقى في قائمة القرارات */
  async closeEnded() {
    const rows = await this.prisma.lessonCreditBucket.findMany({ where: { closedAt: null, endsOn: { lt: today() }, uses: { none: { state: { in: ['RESERVED', 'REVIEW'] } } } }, include: { subscription: { include: { plan: true } } }, take: 200 });
    let n = 0;
    for (const b of rows) {
      const rule = (b.subscription.plan.creditRules as CreditRules | null)?.unused;
      if (b.balance && !rule) continue;
      if (await this.close(b.id, rule ?? 'EXPIRE', null)) n++;
    }
    return n;
  }
  private close(id: string, action: 'EXPIRE' | 'CARRY', actorId: string | null) {
    return this.prisma.$transaction(async (tx) => {
      const b = await tx.lessonCreditBucket.findUniqueOrThrow({ where: { id }, include: { subscription: { include: { renewal: true } } } });
      if (b.closedAt) return false;
      if (b.balance && action === 'CARRY') {
        const next = (await tx.lessonCreditBucket.findFirst({ where: { subscriptionId: b.subscriptionId, startsOn: { gt: b.endsOn }, closedAt: null }, orderBy: { startsOn: 'asc' } }))
          ?? (b.subscription.renewal ? (await this.open(tx, b.studentId), await tx.lessonCreditBucket.findFirst({ where: { subscriptionId: b.subscription.renewal.id, closedAt: null }, orderBy: { startsOn: 'asc' } })) : null);
        // لا مدة تالية بعد: ينتظر التجديد
        if (!next) return false;
        await this.post(tx, b.id, { key: `carry-out:${b.id}`, type: 'CARRIED', quantity: -b.balance, actorId });
        await this.post(tx, next.id, { key: `carry-in:${b.id}`, type: 'CARRIED', quantity: b.balance, actorId });
      } else if (b.balance) await this.post(tx, b.id, { key: `expire:${b.id}`, type: 'EXPIRED', quantity: -b.balance, actorId });
      await tx.lessonCreditBucket.update({ where: { id }, data: { closedAt: new Date() } });
      return true;
    });
  }

  // ------------------------------------------------------------ الإدارة
  async decide(user: AuthUser, useId: string, action: Outcome, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "LessonCreditUse" WHERE "id" = ${useId} FOR UPDATE`;
      const u = await tx.lessonCreditUse.findUnique({ where: { id: useId }, include: { ...useInclude, lesson: true } });
      if (!u) throw new NotFoundException('السجل غير موجود');
      if (u.state !== 'REVIEW' && !u.note) throw new BadRequestException('لا قرار مطلوب لهذه الحصة');
      if (action === 'CONSUME' && !holds(u.state) && u.bucket.balance < 1) throw new BadRequestException('رصيد الحصص لا يكفي. أضف رصيداً أولاً');
      const s = await tx.attendanceSession.findUnique({ where: { sectionId_date_periodNo: { sectionId: u.lesson.sectionId, date: u.lesson.date, periodNo: u.lesson.periodNo } }, include: { records: { where: { studentId: u.studentId } } } });
      const basis = u.lesson.status === 'CANCELLED' ? 'CANCELLED' : (s?.records[0]?.status ?? 'NONE');
      if (action === 'REFUND' && u.state === 'RELEASED') await tx.lessonCreditUse.update({ where: { id: useId }, data: { note: null, decided: basis } });
      else await this.turn(tx, u, action === 'CONSUME' ? 'CHARGED' : 'RELEASED', action === 'CONSUME' ? 'CONSUMED' : 'REFUNDED', user.id, reason, basis);
      // القرار نُفّذ، فلا يبقى في قائمة الانتظار
      await tx.lessonCreditUse.update({ where: { id: useId }, data: { note: null } });
      await this.audit.log({ userId: user.id, action: 'CREDIT_DECIDED', entity: 'LessonCreditUse', entityId: useId, details: { action, reason } }, tx);
    });
    return { message: 'نُفّذ القرار' };
  }
  async adjust(user: AuthUser, bucketId: string, d: { requestId: string; quantity: number; reason: string }) {
    if (!(await this.prisma.lessonCreditBucket.count({ where: { id: bucketId } }))) throw new NotFoundException('الرصيد غير موجود');
    await this.prisma.$transaction(async (tx) => {
      const b = await tx.lessonCreditBucket.findUniqueOrThrow({ where: { id: bucketId } });
      if (b.closedAt) throw new BadRequestException('أُغلق رصيد هذه المدة');
      await this.post(tx, bucketId, { key: `adjust:${d.requestId}`, type: 'ADJUSTED', quantity: d.quantity, reason: d.reason, actorId: user.id });
      await this.audit.log({ userId: user.id, action: 'LESSON_CREDIT_ADJUSTED', entity: 'LessonCreditBucket', entityId: bucketId, details: { quantity: d.quantity, reason: d.reason } }, tx);
    });
    return { message: 'عُدّل رصيد الحصص' };
  }
  async unused(user: AuthUser, id: string, action: 'EXPIRE' | 'CARRY') {
    const b = await this.prisma.lessonCreditBucket.findUnique({ where: { id } });
    if (!b || b.closedAt || b.endsOn >= today()) throw new BadRequestException('لا رصيد منتهياً ينتظر قراراً هنا');
    if (await this.prisma.lessonCreditUse.count({ where: { bucketId: id, state: { in: ['RESERVED', 'REVIEW'] } } })) throw new BadRequestException('في هذه المدة حصص لم تُحسم بعد');
    if (!(await this.close(id, action, user.id))) throw new BadRequestException('لا مدة تالية يُنقل إليها الرصيد');
    await this.audit.log({ userId: user.id, action: 'CREDIT_DECIDED', entity: 'LessonCreditBucket', entityId: id, details: { action } });
    return { message: 'نُفّذ القرار' };
  }
  /** منح رصيد لاشتراكات سبقت عدّ حصص الباقة */
  async grantExisting(user: AuthUser, planId: string) {
    const plan = await this.prisma.plan.findUnique({ where: { id: planId } });
    if (!plan?.lessonCredits) throw new BadRequestException('حدد عدد حصص الباقة أولاً');
    const subs = await this.prisma.subscription.findMany({ where: { planId, status: 'ACTIVE', endsOn: { gte: today() }, creditBuckets: { none: {} } } });
    for (const s of subs) await this.prisma.$transaction((tx) => this.open(tx, s.studentId, { subscriptionId: s.id, actorId: user.id }));
    await this.audit.log({ userId: user.id, action: 'CREDIT_GRANTED', entity: 'Plan', entityId: planId, details: { count: subs.length } });
    return { message: `مُنح الرصيد لاشتراكات عددها ${subs.length}`, count: subs.length };
  }

  // ------------------------------------------------------------ العرض
  async student(user: AuthUser, studentId: string) {
    if (user.role === 'TEACHER' || (user.role === 'ADMIN' && !user.permissions.includes('finance.view'))) throw new ForbiddenException('لا تملك صلاحية الوصول إلى هذه البيانات');
    await this.scope.assertStudentAccess(user, studentId);
    await this.prisma.$transaction((tx) => this.open(tx, studentId));
    const [buckets, entries, held] = await Promise.all([
      this.prisma.lessonCreditBucket.findMany({ where: { studentId }, orderBy: { startsOn: 'desc' }, take: 40, include: { subscription: { select: { status: true, plan: { select: { name: true } } } } } }),
      this.prisma.lessonCreditEntry.findMany({ where: { studentId }, orderBy: { seq: 'desc' }, take: 200 }),
      this.prisma.lessonCreditUse.groupBy({ by: ['bucketId'], where: { studentId, state: { in: ['RESERVED', 'REVIEW'] } }, _count: true }),
    ]);
    const t = today(), usable = (b: (typeof buckets)[number]) => !b.closedAt && b.subscription.status === 'ACTIVE' && this.covers(b, t);
    return {
      available: buckets.filter(usable).reduce((a, b) => a + b.balance, 0), counted: buckets.some(usable),
      buckets: buckets.map((b) => ({ id: b.id, plan: b.subscription.plan.name, startsOn: b.startsOn, endsOn: b.endsOn, granted: b.granted, balance: b.balance, reserved: held.find((h) => h.bucketId === b.id)?._count ?? 0, current: usable(b), closed: !!b.closedAt })),
      entries: await this.describe(entries),
    };
  }
  private async describe(rows: Prisma.LessonCreditEntryGetPayload<object>[]) {
    const [lessons, actors] = await Promise.all([
      this.prisma.scheduledLesson.findMany({ where: { id: { in: rows.flatMap((r) => r.lessonId ?? []) } }, select: { id: true, startsAt: true, sectionSubject: { select: { subject: { select: { name: true } } } } } }),
      this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.actorId ?? []) } }, select: { id: true, fullName: true } }),
    ]);
    return rows.map((r) => { const l = lessons.find((x) => x.id === r.lessonId); return { id: r.id, seq: r.seq, bucketId: r.bucketId, type: r.type, quantity: r.quantity, balanceBefore: r.balanceBefore, balanceAfter: r.balanceAfter, reason: r.reason, createdAt: r.createdAt, actor: actors.find((a) => a.id === r.actorId)?.fullName ?? null, lesson: l ? { id: l.id, subject: l.sectionSubject.subject.name, startsAt: l.startsAt } : null }; });
  }
  async ledger(q: { page?: number; type?: string; search?: string }) {
    const page = q.page ?? 1, take = 50, where: Prisma.LessonCreditEntryWhereInput = { type: q.type, ...(q.search ? { student: { fullName: { contains: q.search, mode: 'insensitive' } } } : {}) };
    const [rows, total] = await Promise.all([this.prisma.lessonCreditEntry.findMany({ where, orderBy: { seq: 'desc' }, skip: (page - 1) * take, take, include: { student: { select: { id: true, fullName: true } } } }), this.prisma.lessonCreditEntry.count({ where })]);
    const items = await this.describe(rows);
    return { items: items.map((x, i) => ({ ...x, student: rows[i].student })), total, page, pageSize: take };
  }
  async decisions() {
    const [uses, unused, plans] = await Promise.all([
      this.prisma.lessonCreditUse.findMany({ where: { note: { not: null }, OR: [{ state: 'REVIEW' }, { state: 'RELEASED', note: 'لا رصيد كافياً لحسم هذه الحصة' }] }, orderBy: { updatedAt: 'asc' }, take: 200, include: { student: { select: { id: true, fullName: true } }, bucket: { include: { subscription: { include: { plan: { select: { name: true } } } } } }, lesson: { include: { sectionSubject: { include: { subject: true } }, section: { include: { gradeLevel: true } } } } } }),
      this.prisma.lessonCreditBucket.findMany({ where: { closedAt: null, balance: { gt: 0 }, endsOn: { lt: today() } }, orderBy: { endsOn: 'asc' }, take: 200, include: { student: { select: { id: true, fullName: true } }, subscription: { include: { plan: true } } } }),
      this.prisma.plan.findMany({ where: { isActive: true, lessonCredits: { not: null } } }),
    ]);
    const need: (keyof CreditRules)[] = ['absent', 'excused', 'platformCancel', 'familyCancelEarly', 'familyCancelLate', 'cancelHours', 'unused'];
    return {
      uses: uses.map((u) => ({ id: u.id, student: u.student, note: u.note, held: holds(u.state), plan: u.bucket.subscription.plan.name, balance: u.bucket.balance, lesson: { id: u.lessonId, startsAt: u.lesson.startsAt, subject: u.lesson.sectionSubject.subject.name, section: groupName(u.lesson.section) } })),
      unused: unused.map((b) => ({ id: b.id, student: b.student, plan: b.subscription.plan.name, balance: b.balance, endsOn: b.endsOn, waiting: (b.subscription.plan.creditRules as CreditRules | null)?.unused === 'CARRY' })),
      plans: plans.map((p) => ({ id: p.id, name: p.name, missing: need.filter((k) => (p.creditRules as CreditRules | null)?.[k] === undefined) })).filter((p) => p.missing.length),
    };
  }
}
