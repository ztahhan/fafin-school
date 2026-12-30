import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ownFiles } from '../../core/attachments';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today } from '../../common/utils';
import { DAY, iso } from './finance.service';
import { PayrollService } from './payroll.service';

export interface ContractInput {
  teacherId: string; title: string; startsOn: string; endsOn?: string | null; payModel: string; monthlyMinor?: number; rateMinor?: number; rateUnit?: string | null; weeklyHours?: number | null; weeklyLessons?: number | null;
  subjectIds?: string[]; sectionIds?: string[]; terms?: string; fileId?: string | null;
}
const include = { teacher: { select: { id: true, userId: true, user: { select: { fullName: true } } } }, file: { select: { id: true, originalName: true, mimeType: true, size: true } }, agreements: { select: { id: true, effectiveFrom: true, endsOn: true } } } satisfies Prisma.TeacherContractInclude;
type Row = Prisma.TeacherContractGetPayload<{ include: typeof include }>;
/** الإشعار قبل انتهاء العقد بهذا العدد من الأيام */
const NOTICE = 30;

/** عقود المعلمين. تفعيل العقد ينشئ اتفاق الأجر الذي تحسب منه الرواتب، فلا يُكتب الأجر في مكانين */
@Injectable()
export class ContractsService {
  constructor(private prisma: PrismaService, private audit: AuditService, private notify: NotifyService, private payroll: PayrollService) {}

  private state(c: { status: string; startsOn: Date; endsOn: Date | null }) {
    if (c.status !== 'ACTIVE') return c.status;
    const t = today();
    if (c.endsOn && c.endsOn < t) return 'EXPIRED';
    if (c.endsOn && +c.endsOn - +t <= NOTICE * DAY) return 'EXPIRING';
    return c.startsOn > t ? 'UPCOMING' : 'ACTIVE';
  }
  private async views(rows: Row[]) {
    const [subjects, sections, fs] = await Promise.all([
      this.prisma.subject.findMany({ where: { id: { in: rows.flatMap((r) => r.subjectIds) } }, select: { id: true, name: true } }),
      this.prisma.section.findMany({ where: { id: { in: rows.flatMap((r) => r.sectionIds) } }, include: { gradeLevel: true } }),
      this.prisma.financeSettings.findUnique({ where: { id: 1 } }),
    ]);
    return rows.map(({ teacher, ...c }) => ({ ...c, state: this.state(c), currency: fs?.currency ?? 'USD', teacher: { id: teacher.id, fullName: teacher.user.fullName }, subjects: subjects.filter((x) => c.subjectIds.includes(x.id)), sections: sections.filter((x) => c.sectionIds.includes(x.id)).map((x) => ({ id: x.id, name: groupName(x) })) }));
  }

  /** المعلم يرى عقوده المفعّلة وحده */
  async list(user: AuthUser, teacherId?: string) {
    const where: Prisma.TeacherContractWhereInput = user.role === 'TEACHER' ? { teacherId: user.teacherId!, status: { not: 'DRAFT' } } : { teacherId };
    if (user.role === 'PARENT' || (user.role === 'ADMIN' && !user.permissions.includes('contracts.manage'))) throw new ForbiddenException(NO_ACCESS);
    return this.views(await this.prisma.teacherContract.findMany({ where, include, orderBy: { startsOn: 'desc' } }));
  }
  private async row(id: string) {
    const c = await this.prisma.teacherContract.findUnique({ where: { id }, include });
    if (!c) throw new NotFoundException('العقد غير موجود');
    return c;
  }
  async one(id: string) {
    const [v] = await this.views([await this.row(id)]);
    const history = await this.prisma.auditLog.findMany({ where: { entity: 'TeacherContract', entityId: id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, action: true, details: true, createdAt: true, user: { select: { fullName: true } } } });
    return { ...v, history };
  }

  private check(d: ContractInput) {
    const startsOn = toDateOnly(d.startsOn), endsOn = d.endsOn ? toDateOnly(d.endsOn) : null;
    if (endsOn && endsOn < startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    const monthlyMinor = ['MONTHLY', 'MIXED'].includes(d.payModel) ? (d.monthlyMinor ?? 0) : 0, rateMinor = d.payModel === 'MONTHLY' ? 0 : (d.rateMinor ?? 0);
    if (d.payModel === 'MONTHLY' ? !monthlyMinor : !rateMinor || (d.payModel === 'MIXED' && !monthlyMinor)) throw new BadRequestException('اكتب قيمة الأجر');
    if (d.payModel === 'MIXED' && !d.rateUnit) throw new BadRequestException('حدد وحدة الأجر المتغير: الحصة أو الساعة');
    return { title: d.title, startsOn, endsOn, payModel: d.payModel, monthlyMinor, rateMinor, rateUnit: d.payModel === 'MIXED' ? d.rateUnit : null, weeklyHours: d.weeklyHours ?? null, weeklyLessons: d.weeklyLessons ?? null, subjectIds: d.subjectIds ?? [], sectionIds: d.sectionIds ?? [], terms: d.terms || null };
  }

  async save(user: AuthUser, id: string | null, d: ContractInput) {
    const old = id ? await this.row(id) : null, data = this.check(d);
    if (old && old.status !== 'DRAFT') {
      // العقد المفعّل: ما يمس الأجر والمدة لا يتغير، يُنهى ويُكتب غيره
      if (old.teacherId !== d.teacherId || +old.startsOn !== +data.startsOn || (old.endsOn?.getTime() ?? 0) !== (data.endsOn?.getTime() ?? 0) || old.payModel !== data.payModel || old.monthlyMinor !== data.monthlyMinor || old.rateMinor !== data.rateMinor || old.rateUnit !== data.rateUnit) throw new ConflictException('لا يتغير أجر عقد مفعّل ولا مدته. أنهِه وأنشئ عقداً جديداً');
    }
    if (!(await this.prisma.teacher.count({ where: { id: d.teacherId, archivedAt: null } }))) throw new BadRequestException('الأستاذ غير موجود أو مؤرشف');
    const c = await this.prisma.$transaction(async (tx) => {
      if (d.fileId && d.fileId !== old?.fileId) await ownFiles(tx, user, [d.fileId]);
      const row = old
        ? await tx.teacherContract.update({ where: { id: old.id }, data: { ...data, teacherId: d.teacherId, fileId: d.fileId === undefined ? undefined : d.fileId } })
        : await tx.teacherContract.create({ data: { ...data, teacherId: d.teacherId, fileId: d.fileId ?? null, createdById: user.id, number: await this.number(tx) } });
      await this.audit.log({ userId: user.id, action: old ? 'CONTRACT_UPDATED' : 'CONTRACT_CREATED', entity: 'TeacherContract', entityId: row.id, details: { number: row.number, ...d }, before: old ? { title: old.title, terms: old.terms, fileId: old.fileId, weeklyHours: old.weeklyHours, weeklyLessons: old.weeklyLessons } : undefined }, tx);
      return row;
    });
    return this.one(c.id);
  }
  private async number(tx: Prisma.TransactionClient) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(727011)`;
    const prefix = `C-${today().getUTCFullYear()}-`, last = await tx.teacherContract.findFirst({ where: { number: { startsWith: prefix } }, orderBy: { number: 'desc' } });
    return `${prefix}${String((last ? Number(last.number.slice(prefix.length)) : 0) + 1).padStart(4, '0')}`;
  }

  async activate(user: AuthUser, id: string) {
    const c = await this.row(id);
    if (c.status !== 'DRAFT') throw new ConflictException('فُعّل هذا العقد من قبل');
    if (await this.prisma.teacherContract.count({ where: { teacherId: c.teacherId, status: 'ACTIVE', id: { not: id }, startsOn: { lte: c.endsOn ?? undefined }, OR: [{ endsOn: null }, { endsOn: { gte: c.startsOn } }] } })) throw new ConflictException('للمعلم عقد مفعّل في هذه المدة. أنهِه أولاً');
    const model = c.payModel === 'MIXED' ? (c.rateUnit as 'PER_LESSON' | 'PER_HOUR') : (c.payModel as 'MONTHLY' | 'PER_LESSON' | 'PER_HOUR');
    // الحجز أولاً: ضغطتان معاً لا تنشئان اتفاقين
    if (!(await this.prisma.teacherContract.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'ACTIVE', activatedAt: new Date() } })).count) throw new ConflictException('فُعّل هذا العقد من قبل');
    try {
      await this.payroll.addAgreement(user, { teacherId: c.teacherId, model, rateMinor: model === 'MONTHLY' ? c.monthlyMinor : c.rateMinor, monthlyMinor: c.payModel === 'MIXED' ? c.monthlyMinor : 0, contractId: c.id, note: `العقد ${c.number}`, effectiveFrom: iso(c.startsOn), endsOn: c.endsOn ? iso(c.endsOn) : undefined });
    } catch (e) {
      await this.prisma.teacherContract.update({ where: { id }, data: { status: 'DRAFT', activatedAt: null } });
      throw e;
    }
    await this.audit.log({ userId: user.id, action: 'CONTRACT_ACTIVATED', entity: 'TeacherContract', entityId: id, details: { number: c.number } });
    await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title: 'فُعّل عقدك', body: `${c.number} — ${c.title}`, link: '/teacher/earnings' });
    return this.one(id);
  }

  async end(user: AuthUser, id: string, d: { endsOn: string; reason: string }) {
    const c = await this.row(id), end = toDateOnly(d.endsOn);
    if (c.status !== 'ACTIVE') throw new BadRequestException('يُنهى العقد المفعّل فقط');
    if (end < c.startsOn) throw new BadRequestException('تاريخ النهاية قبل البداية');
    if (c.endsOn && end > c.endsOn) throw new BadRequestException('هذا التاريخ بعد نهاية العقد. لتمديده أنشئ عقداً جديداً');
    for (const a of c.agreements) if (!a.endsOn || a.endsOn > end) await this.payroll.endAgreement(user, a.id, d.endsOn);
    await this.prisma.teacherContract.update({ where: { id }, data: { endsOn: end, endReason: d.reason, endedAt: new Date(), status: end < today() ? 'ENDED' : 'ACTIVE' } });
    await this.audit.log({ userId: user.id, action: 'CONTRACT_ENDED', entity: 'TeacherContract', entityId: id, details: { number: c.number, endsOn: d.endsOn, reason: d.reason }, before: { endsOn: c.endsOn && iso(c.endsOn) } });
    return this.one(id);
  }

  async remove(user: AuthUser, id: string) {
    const c = await this.row(id);
    if (c.status !== 'DRAFT') throw new ConflictException('تُحذف المسودة فقط. العقد المفعّل يُنهى ويبقى في السجل');
    await this.prisma.teacherContract.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'CONTRACT_DELETED', entity: 'TeacherContract', entityId: id, details: { number: c.number } });
    return { message: 'حُذفت المسودة' };
  }

  /** مهمة دورية: عقد يقترب من نهايته، مرة واحدة */
  async remindExpiring() {
    const t = today(), rows = await this.prisma.teacherContract.findMany({ where: { status: 'ACTIVE', expiryNotifiedAt: null, endsOn: { gte: t, lte: new Date(+t + NOTICE * DAY) } }, include });
    if (!rows.length) return 0;
    const admins = await this.notify.adminUserIds('contracts.manage');
    for (const c of rows) {
      if (!(await this.prisma.teacherContract.updateMany({ where: { id: c.id, expiryNotifiedAt: null }, data: { expiryNotifiedAt: new Date() } })).count) continue;
      await this.notify.notify(admins, { type: 'CONTRACT', title: 'عقد يقترب من نهايته', body: `${c.teacher.user.fullName} — ${c.number} — ${iso(c.endsOn!)}`, link: '/admin/payroll?tab=contracts' });
      await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title: 'عقدك يقترب من نهايته', body: `${c.number} — ${iso(c.endsOn!)}`, link: '/teacher/earnings' });
    }
    return rows.length;
  }
}
