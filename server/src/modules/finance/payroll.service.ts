import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { CompensationModel, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { groupName } from '../../core/levels';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { attended, toDateOnly, today } from '../../common/utils';
import { DAY, iso, money } from './finance.service';

type Outcome = 'COMPLETED' | 'ALL_ABSENT' | 'CANCELLED' | 'UNVERIFIED';
interface LessonLine { lessonId: string; date: string; periodNo: number; subject: string; section: string; outcome: Outcome; percent: number; note: string | null; minutes: number; model: CompensationModel | null; amountMinor: number }
interface Details { lessons: LessonLine[]; parts: { model: CompensationModel; from: string; to: string; rateMinor: number; percent: number | null; note: string | null; quantity: number; amountMinor: number }[]; warnings: string[] }

const itemInclude = { teacher: { include: { user: { select: { id: true, fullName: true } } } }, adjustments: { orderBy: { createdAt: 'asc' } }, payments: { orderBy: { createdAt: 'asc' } }, run: true } satisfies Prisma.PayrollItemInclude;
type Item = Prisma.PayrollItemGetPayload<{ include: typeof itemInclude }>;

/**
 * الراتب يُحسب من حصص مثبتة لا مجدولة: الحصة تُحتسب إن سُجل حضورها.
 * المسودة تُعاد حساباتها متى شئت، وبعد الاعتماد تُجمّد نسختها.
 */
@Injectable()
export class PayrollService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService) {}

  private settings() {
    return this.prisma.financeSettings.upsert({ where: { id: 1 }, update: {}, create: { id: 1 } });
  }

  // ------------------------------------------------------------ الاتفاقات
  async agreements() {
    const teachers = await this.prisma.teacher.findMany({ where: { archivedAt: null }, include: { user: { select: { fullName: true } }, compensation: { orderBy: { effectiveFrom: 'desc' } } }, orderBy: { user: { fullName: 'asc' } } });
    return teachers.map((t) => ({ id: t.id, fullName: t.user.fullName, agreements: t.compensation }));
  }

  /** الاتفاق الجديد ينهي السابق في اليوم الذي يسبقه */
  async addAgreement(user: AuthUser, dto: { teacherId: string; model: CompensationModel; rateMinor?: number; percent?: number; note?: string; effectiveFrom: string; endsOn?: string; monthlyMinor?: number; contractId?: string }) {
    const from = toDateOnly(dto.effectiveFrom);
    if (dto.model === 'REVENUE_PERCENT' ? !dto.percent : dto.model !== 'CUSTOM' && !dto.rateMinor) throw new BadRequestException('اكتب قيمة الأجر');
    if (dto.monthlyMinor && !['PER_LESSON', 'PER_HOUR'].includes(dto.model)) throw new BadRequestException('المبلغ الثابت يُضاف إلى أجر الحصة أو الساعة فقط');
    if (dto.model === 'CUSTOM' && !dto.note) throw new BadRequestException('اكتب نص الاتفاق');
    if (!(await this.prisma.teacher.count({ where: { id: dto.teacherId } }))) throw new NotFoundException('الأستاذ غير موجود');
    const last = await this.prisma.compensationAgreement.findFirst({ where: { teacherId: dto.teacherId }, orderBy: { effectiveFrom: 'desc' } });
    if (last && last.effectiveFrom >= from) throw new BadRequestException('يبدأ الاتفاق الجديد بعد بداية الاتفاق السابق');
    await this.assertOpen(from);
    const a = await this.prisma.$transaction(async (tx) => {
      if (last && (!last.endsOn || last.endsOn >= from)) await tx.compensationAgreement.update({ where: { id: last.id }, data: { endsOn: new Date(from.getTime() - DAY) } });
      return tx.compensationAgreement.create({ data: { teacherId: dto.teacherId, model: dto.model, rateMinor: dto.rateMinor ?? 0, percent: dto.model === 'REVENUE_PERCENT' ? dto.percent : null, note: dto.note || null, effectiveFrom: from, endsOn: dto.endsOn ? toDateOnly(dto.endsOn) : null, monthlyMinor: dto.monthlyMinor ?? 0, contractId: dto.contractId ?? null } });
    });
    await this.audit.log({ userId: user.id, action: 'COMPENSATION_ADDED', entity: 'Teacher', entityId: dto.teacherId, details: { ...dto } });
    return a;
  }

  async endAgreement(user: AuthUser, id: string, endsOn: string) {
    const a = await this.prisma.compensationAgreement.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('الاتفاق غير موجود');
    const end = toDateOnly(endsOn);
    if (end < a.effectiveFrom) throw new BadRequestException('تاريخ النهاية قبل البداية');
    await this.assertOpen(end);
    await this.prisma.compensationAgreement.update({ where: { id }, data: { endsOn: end } });
    await this.audit.log({ userId: user.id, action: 'COMPENSATION_ENDED', entity: 'Teacher', entityId: a.teacherId, details: { endsOn } });
    return { message: 'تم إنهاء الاتفاق' };
  }

  private async assertOpen(d: Date) {
    if (await this.prisma.payrollRun.count({ where: { status: 'APPROVED', OR: [{ year: { gt: d.getUTCFullYear() } }, { year: d.getUTCFullYear(), month: { gte: d.getUTCMonth() + 1 } }] } })) throw new BadRequestException('اعتُمدت رواتب هذا الشهر أو بعده، فاختر تاريخاً أحدث');
  }

  // ------------------------------------------------------------ الحساب
  private async calculate(year: number, month: number) {
    const from = new Date(Date.UTC(year, month - 1, 1)), to = new Date(Date.UTC(year, month, 0)), days = to.getUTCDate();
    const [s, agreements, lessons, sessions, payments] = await Promise.all([
      this.settings(),
      this.prisma.compensationAgreement.findMany({ where: { effectiveFrom: { lte: to }, OR: [{ endsOn: null }, { endsOn: { gte: from } }] }, orderBy: { effectiveFrom: 'asc' } }),
      this.prisma.scheduledLesson.findMany({ where: { date: { gte: from, lte: to }, startsAt: { lte: new Date() } }, include: { students: { select: { studentId: true } }, section: { include: { gradeLevel: true, enrollments: { select: { studentId: true } } } }, sectionSubject: { include: { subject: true } } }, orderBy: { startsAt: 'asc' } }),
      this.prisma.attendanceSession.findMany({ where: { date: { gte: from, lte: to } }, select: { sectionId: true, date: true, periodNo: true, records: { select: { status: true } } } }),
      this.prisma.payment.findMany({ where: { receivedOn: { gte: from, lte: to }, kind: { not: 'FAILED' }, method: { not: 'CREDIT' }, invoice: { subscriptionId: { not: null } } }, select: { kind: true, amountMinor: true, invoice: { select: { subscription: { select: { studentId: true } } } } } }),
    ]);
    const taken = new Map(sessions.map((x) => [`${x.sectionId}|${iso(x.date)}|${x.periodNo}`, x.records]));
    const lines = lessons.map((l) => {
      const rec = taken.get(`${l.sectionId}|${iso(l.date)}|${l.periodNo}`);
      const outcome: Outcome = l.status === 'CANCELLED' ? 'CANCELLED' : !rec?.length ? 'UNVERIFIED' : rec.some((r) => attended(r.status)) ? 'COMPLETED' : rec.some((r) => r.status === 'REVIEW') ? 'UNVERIFIED' : 'ALL_ABSENT';
      const percent = l.payPercent ?? { COMPLETED: 100, ALL_ABSENT: s.payAllAbsentPercent, CANCELLED: s.payCancelledPercent, UNVERIFIED: 0 }[outcome];
      return { l, line: { lessonId: l.id, date: iso(l.date), periodNo: l.periodNo, subject: l.sectionSubject.subject.name, section: groupName(l.section), outcome, percent, note: l.payNote, minutes: Math.round((+l.endsAt - +l.startsAt) / 60_000), model: null, amountMinor: 0 } as LessonLine };
    });
    // نصيب كل حصة من اشتراك الطالب: ما حُصّل منه هذا الشهر مقسوماً على حصصه المثبتة كلها
    const cash = new Map<string, number>();
    for (const p of payments) { const id = p.invoice.subscription!.studentId; cash.set(id, (cash.get(id) ?? 0) + (p.kind === 'REFUND' ? -p.amountMinor : p.amountMinor)); }
    const lessonsOf = new Map<string, number>();
    // الحصة الفردية تُحسب من اشتراك طلابها وحدهم
    const studentsIn = (l: (typeof lessons)[number]) => (l.kind === 'CLASS' ? l.section.enrollments : l.students);
    for (const x of lines) if (x.line.percent > 0) for (const e of studentsIn(x.l)) lessonsOf.set(e.studentId, (lessonsOf.get(e.studentId) ?? 0) + x.line.percent);
    const revenue = (x: (typeof lines)[number]) => studentsIn(x.l).reduce((a, e) => a + (Math.max(0, cash.get(e.studentId) ?? 0) * x.line.percent) / (lessonsOf.get(e.studentId) || 1), 0);

    const byTeacher = new Map<string, typeof agreements>();
    for (const a of agreements) byTeacher.set(a.teacherId, [...(byTeacher.get(a.teacherId) ?? []), a]);
    const out: { teacherId: string; baseMinor: number; details: Details }[] = [];
    for (const [teacherId, list] of byTeacher) {
      const mine = lines.filter((x) => x.l.teacherId === teacherId);
      const parts: Details['parts'] = [];
      for (const a of list) {
        const start = a.effectiveFrom > from ? a.effectiveFrom : from, end = a.endsOn && a.endsOn < to ? a.endsOn : to;
        const own = mine.filter((x) => x.l.date >= start && x.l.date <= end);
        let quantity = 0, amount = 0;
        if (a.model === 'MONTHLY') {
          quantity = Math.round((+end - +start) / DAY) + 1;
          amount = (a.rateMinor * quantity) / days;
        } else
          for (const x of own) {
            const share = x.line.percent / 100;
            const v = a.model === 'PER_LESSON' ? a.rateMinor * share : a.model === 'PER_HOUR' ? (a.rateMinor * share * x.line.minutes) / 60 : a.model === 'REVENUE_PERCENT' ? (revenue(x) * a.percent!) / 100 : 0;
            quantity += a.model === 'PER_HOUR' ? (share * x.line.minutes) / 60 : share;
            amount += v;
            x.line.amountMinor = Math.round(v);
          }
        for (const x of own) x.line.model = a.model;
        if (a.monthlyMinor && a.model !== 'MONTHLY') {
          const n = Math.round((+end - +start) / DAY) + 1;
          parts.push({ model: 'MONTHLY', from: iso(start), to: iso(end), rateMinor: a.monthlyMinor, percent: null, note: a.note, quantity: n, amountMinor: Math.round((a.monthlyMinor * n) / days) });
        }
        parts.push({ model: a.model, from: iso(start), to: iso(end), rateMinor: a.rateMinor, percent: a.percent, note: a.note, quantity: Math.round(quantity * 100) / 100, amountMinor: Math.round(amount) });
      }
      const warnings: string[] = [];
      const open = mine.filter((x) => x.line.outcome === 'UNVERIFIED' && x.l.payPercent === null).length;
      if (open) warnings.push(`${open} حصة بلا تسجيل حضور، فلم تُحتسب`);
      if (list.some((a) => a.model === 'CUSTOM')) warnings.push('اتفاق خاص: أضف المبلغ يدوياً');
      out.push({ teacherId, baseMinor: parts.reduce((n, p) => n + p.amountMinor, 0), details: { lessons: mine.map((x) => x.line), parts, warnings } });
    }
    return { items: out, currency: s.currency };
  }

  /** ينشئ مسودة الشهر أو يعيد حسابها، مع بقاء المكافآت والخصومات */
  async prepare(user: AuthUser, year: number, month: number) {
    const from = new Date(Date.UTC(year, month - 1, 1));
    if (from > today()) throw new BadRequestException('لم يبدأ هذا الشهر بعد');
    const { items, currency } = await this.calculate(year, month);
    const run = await this.prisma.$transaction(async (tx) => {
      const r = await tx.payrollRun.upsert({ where: { year_month: { year, month } }, update: {}, create: { year, month, currency } });
      await tx.$queryRaw`SELECT 1 FROM "PayrollRun" WHERE "id" = ${r.id} FOR UPDATE`;
      if ((await tx.payrollRun.findUniqueOrThrow({ where: { id: r.id } })).status === 'APPROVED') throw new ConflictException('اعتُمدت رواتب هذا الشهر ولا يُعاد حسابها');
      for (const i of items) {
        const details = i.details as unknown as Prisma.InputJsonValue;
        await tx.payrollItem.upsert({ where: { runId_teacherId: { runId: r.id, teacherId: i.teacherId } }, update: { baseMinor: i.baseMinor, details }, create: { runId: r.id, teacherId: i.teacherId, baseMinor: i.baseMinor, details } });
      }
      // معلم لم يعد له اتفاق في هذا الشهر
      await tx.payrollItem.updateMany({ where: { runId: r.id, teacherId: { notIn: items.map((i) => i.teacherId) } }, data: { baseMinor: 0, details: { lessons: [], parts: [], warnings: [] } } });
      return tx.payrollRun.update({ where: { id: r.id }, data: { currency } });
    }, { timeout: 30_000 });
    await this.audit.log({ userId: user.id, action: 'PAYROLL_PREPARED', entity: 'PayrollRun', entityId: run.id, details: { year, month, teachers: items.length } });
    return this.run(run.id);
  }

  private view(i: Item) {
    const adj = i.adjustments.reduce((a, x) => a + x.amountMinor, 0), paid = i.payments.reduce((a, x) => a + x.amountMinor, 0);
    const { run, teacher, ...rest } = i;
    return { ...rest, teacher: { id: teacher.id, fullName: teacher.user.fullName }, run: { id: run.id, year: run.year, month: run.month, status: run.status, currency: run.currency }, adjustmentMinor: adj, totalMinor: i.baseMinor + adj, paidMinor: paid, dueMinor: i.baseMinor + adj - paid };
  }

  async runs() {
    const rows = await this.prisma.payrollRun.findMany({ include: { items: { include: { adjustments: true, payments: true } } }, orderBy: [{ year: 'desc' }, { month: 'desc' }] });
    return rows.map(({ items, ...r }) => {
      const total = items.reduce((a, i) => a + i.baseMinor + i.adjustments.reduce((b, x) => b + x.amountMinor, 0), 0), paid = items.reduce((a, i) => a + i.payments.reduce((b, x) => b + x.amountMinor, 0), 0);
      return { ...r, teachers: items.length, totalMinor: total, paidMinor: paid };
    });
  }
  async run(id: string) {
    const r = await this.prisma.payrollRun.findUnique({ where: { id }, include: { items: { include: itemInclude, orderBy: { teacher: { user: { fullName: 'asc' } } } } } });
    if (!r) throw new NotFoundException('كشف الرواتب غير موجود');
    return { ...r, items: r.items.map((i) => this.view(i)) };
  }

  private async item(id: string, tx: Prisma.TransactionClient = this.prisma) {
    const i = await tx.payrollItem.findUnique({ where: { id }, include: itemInclude });
    if (!i) throw new NotFoundException('الراتب غير موجود');
    return i;
  }

  async adjust(user: AuthUser, id: string, dto: { amountMinor: number; reason: string }) {
    const i = await this.item(id);
    if (i.run.status === 'APPROVED') throw new BadRequestException('اعتُمد هذا الكشف. أضف التعديل إلى الشهر التالي');
    if (this.view(i).totalMinor + dto.amountMinor < 0) throw new BadRequestException('الخصم أكبر من الراتب');
    await this.prisma.payrollAdjustment.create({ data: { itemId: id, amountMinor: dto.amountMinor, reason: dto.reason, createdById: user.id } });
    await this.audit.log({ userId: user.id, action: 'PAYROLL_ADJUSTED', entity: 'PayrollItem', entityId: id, details: { ...dto } });
    return this.view(await this.item(id));
  }
  async removeAdjustment(user: AuthUser, id: string) {
    const a = await this.prisma.payrollAdjustment.findUnique({ where: { id }, include: { item: { include: { run: true } } } });
    if (!a) throw new NotFoundException('التعديل غير موجود');
    if (a.item.run.status === 'APPROVED') throw new BadRequestException('اعتُمد هذا الكشف. أضف التعديل إلى الشهر التالي');
    await this.prisma.payrollAdjustment.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'PAYROLL_ADJUSTMENT_REMOVED', entity: 'PayrollItem', entityId: a.itemId, details: { amount: a.amountMinor, reason: a.reason } });
    return this.view(await this.item(a.itemId));
  }

  async approve(user: AuthUser, id: string) {
    const r = await this.prisma.payrollRun.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('كشف الرواتب غير موجود');
    if (new Date(Date.UTC(r.year, r.month, 1)) > today()) throw new BadRequestException('يُعتمد الكشف بعد انتهاء الشهر');
    if (r.status === 'DRAFT') await this.prepare(user, r.year, r.month); // آخر البيانات قبل التجميد
    if (r.status === 'DRAFT' && (await this.run(id)).items.some((i) => i.totalMinor < 0)) throw new BadRequestException('الخصم أكبر من الراتب');
    const done = await this.prisma.payrollRun.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'APPROVED', approvedAt: new Date(), approvedById: user.id } });
    if (!done.count) throw new ConflictException('الكشف معتمد من قبل');
    await this.audit.log({ userId: user.id, action: 'PAYROLL_APPROVED', entity: 'PayrollRun', entityId: id, details: { year: r.year, month: r.month } });
    const run = await this.run(id);
    if ((await this.settings()).teachersSeeEarnings) {
      const users = await this.prisma.teacher.findMany({ where: { id: { in: run.items.map((i) => i.teacher.id) } }, select: { userId: true } });
      await this.notify.notify(users.map((u) => u.userId), { type: 'PAYROLL', title: 'صدر كشف مستحقاتك', body: `${r.year}-${String(r.month).padStart(2, '0')}`, link: '/teacher/earnings' });
    }
    return run;
  }

  async pay(user: AuthUser, id: string, dto: { requestId: string; amountMinor: number; paidOn: string; reference?: string }) {
    const paidOn = toDateOnly(dto.paidOn);
    if (paidOn > today()) throw new BadRequestException('تاريخ الدفع في المستقبل');
    if (await this.prisma.payrollPayment.count({ where: { requestId: dto.requestId } })) return this.view(await this.item(id));
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "PayrollItem" WHERE "id" = ${id} FOR UPDATE`;
      const i = await this.item(id, tx);
      if (i.run.status !== 'APPROVED') throw new BadRequestException('اعتمد الكشف قبل تسجيل الدفع');
      if (dto.amountMinor > this.view(i).dueMinor) throw new BadRequestException('المبلغ أكبر من المستحق');
      await tx.payrollPayment.create({ data: { requestId: dto.requestId, itemId: id, amountMinor: dto.amountMinor, paidOn, reference: dto.reference || null, recordedById: user.id } });
      await this.audit.log({ userId: user.id, action: 'PAYROLL_PAID', entity: 'PayrollItem', entityId: id, details: { amount: dto.amountMinor, reference: dto.reference } }, tx);
    });
    const i = await this.item(id);
    if ((await this.settings()).teachersSeeEarnings) await this.notify.notify([i.teacher.userId], { type: 'PAYROLL', title: 'سُجّلت دفعة من مستحقاتك', body: money(dto.amountMinor, i.run.currency), link: '/teacher/earnings' });
    return this.view(i);
  }

  /** قرار الإدارة في حصة بعينها: غياب المعلم 0، حصة جزئية 50 مثلاً، أو null للعودة إلى السياسة */
  async setLessonPay(user: AuthUser, lessonId: string, dto: { percent: number | null; note?: string }) {
    const l = await this.prisma.scheduledLesson.findUnique({ where: { id: lessonId } });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    if (l.startsAt > new Date()) throw new BadRequestException('لم تبدأ هذه الحصة بعد');
    if (await this.prisma.payrollRun.count({ where: { year: l.date.getUTCFullYear(), month: l.date.getUTCMonth() + 1, status: 'APPROVED' } })) throw new BadRequestException('اعتُمد هذا الكشف. أضف التعديل إلى الشهر التالي');
    await this.prisma.scheduledLesson.update({ where: { id: lessonId }, data: { payPercent: dto.percent, payNote: dto.percent === null ? null : dto.note || null } });
    await this.audit.log({ userId: user.id, action: 'LESSON_PAY_SET', entity: 'ScheduledLesson', entityId: lessonId, details: { ...dto } });
    return this.prepare(user, l.date.getUTCFullYear(), l.date.getUTCMonth() + 1);
  }

  /** المعلم يرى كشوفه المعتمدة فقط، إن سمحت الإدارة */
  async mine(user: AuthUser) {
    if (user.role !== 'TEACHER') throw new ForbiddenException(NO_ACCESS);
    if (!(await this.settings()).teachersSeeEarnings) return { enabled: false, items: [] };
    const items = await this.prisma.payrollItem.findMany({ where: { teacherId: user.teacherId!, run: { status: 'APPROVED' } }, include: itemInclude, orderBy: [{ run: { year: 'desc' } }, { run: { month: 'desc' } }] });
    return { enabled: true, items: items.map((i) => this.view(i)) };
  }
}
