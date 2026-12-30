import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ownFiles } from '../../core/attachments';
import { AuditService } from '../../core/audit.service';
import { groupName } from '../../core/levels';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS } from '../../core/scope.service';
import { requestContext } from '../../core/request-context';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today } from '../../common/utils';
import { DAY, iso } from './finance.service';
import { PayrollService } from './payroll.service';

export interface ContractInput {
  teacherId: string; title: string; startsOn: string; endsOn?: string | null; payModel: string; monthlyMinor?: number; rateMinor?: number; rateUnit?: string | null; weeklyHours?: number | null; weeklyLessons?: number | null;
  subjectIds?: string[]; sectionIds?: string[]; terms?: string; fileId?: string | null;
}
const include = { teacher: { select: { id: true, userId: true, specialization: true, qualification: true, experienceYears: true, user: { select: { fullName: true, phone: true, email: true } } } }, file: { select: { id: true, originalName: true, mimeType: true, size: true } }, agreements: { select: { id: true, effectiveFrom: true, endsOn: true } }, signatures: { where: { voidedAt: null }, orderBy: { signedAt: 'asc' } } } satisfies Prisma.TeacherContractInclude;
const partyOf = (t: { specialization: string | null; qualification: string | null; experienceYears: number | null; user: { phone: string | null; email: string | null } }) => ({ phone: t.user.phone, email: t.user.email, specialization: t.specialization, qualification: t.qualification, experienceYears: t.experienceYears });
type Row = Prisma.TeacherContractGetPayload<{ include: typeof include }>;
const hash = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
export type Party = 'TEACHER' | 'PLATFORM';
export interface SignInput { hash: string; name: string; title?: string; path?: string; userAgent?: string }
/** ما يقرؤه الطرفان في العقد: تغييره بعد الإرسال يلغي طلب التوقيع */
const TERMS = ['teacherId', 'title', 'startsOn', 'endsOn', 'payModel', 'monthlyMinor', 'rateMinor', 'rateUnit', 'weeklyHours', 'weeklyLessons', 'subjectIds', 'sectionIds', 'terms'] as const;
const termsOf = (c: Record<(typeof TERMS)[number], unknown>) => JSON.stringify(TERMS.map((k) => c[k] ?? null));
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
  private async views(rows: Row[], admin: boolean) {
    const [subjects, sections, fs] = await Promise.all([
      this.prisma.subject.findMany({ where: { id: { in: rows.flatMap((r) => r.subjectIds) } }, select: { id: true, name: true } }),
      this.prisma.section.findMany({ where: { id: { in: rows.flatMap((r) => r.sectionIds) } }, include: { gradeLevel: true } }),
      this.prisma.financeSettings.findUnique({ where: { id: 1 } }),
    ]);
    return rows.map(({ teacher, signContent, signatures, ...c }) => ({ ...c, signing: this.signing(signContent, c.signSentAt, signatures, admin), state: this.state(c), currency: fs?.currency ?? 'USD', teacher: { id: teacher.id, fullName: teacher.user.fullName, ...partyOf(teacher) }, subjects: subjects.filter((x) => c.subjectIds.includes(x.id)), sections: sections.filter((x) => c.sectionIds.includes(x.id)).map((x) => ({ id: x.id, name: groupName(x) })) }));
  }

  /** حال التوقيع. البصمة تُحسب من جديد كل مرة، فيظهر أي تغيير في نص وُقّع */
  private signing(content: string | null, sentAt: Date | null, rows: Row['signatures'], admin: boolean) {
    if (!content || !sentAt) return null;
    const h = hash(content);
    return {
      sentAt, content: JSON.parse(content) as Record<string, unknown>, hash: h, intact: rows.every((r) => r.contentHash === h && hash(r.content) === h), complete: rows.length === 2,
      signatures: rows.map((r) => ({ party: r.party, name: r.signerName, title: r.signerTitle, path: r.path, signedAt: r.signedAt, ...(admin ? { ip: r.ip, userAgent: r.userAgent } : {}) })),
    };
  }

  /** المعلم يرى عقوده المفعّلة، وما أُرسل إليه ليوقّعه */
  async list(user: AuthUser, teacherId?: string) {
    const where: Prisma.TeacherContractWhereInput = user.role === 'TEACHER' ? { teacherId: user.teacherId!, OR: [{ status: { not: 'DRAFT' } }, { signSentAt: { not: null } }] } : { teacherId };
    if (user.role === 'PARENT' || (user.role === 'ADMIN' && !user.permissions.includes('contracts.manage'))) throw new ForbiddenException(NO_ACCESS);
    return this.views(await this.prisma.teacherContract.findMany({ where, include, orderBy: { startsOn: 'desc' } }), user.role === 'ADMIN');
  }
  private async row(id: string) {
    const c = await this.prisma.teacherContract.findUnique({ where: { id }, include });
    if (!c) throw new NotFoundException('العقد غير موجود');
    return c;
  }
  async one(id: string) {
    const [v] = await this.views([await this.row(id)], true);
    const history = await this.prisma.auditLog.findMany({ where: { entity: 'TeacherContract', entityId: id }, orderBy: { createdAt: 'desc' }, take: 100, select: { id: true, action: true, details: true, createdAt: true, user: { select: { fullName: true } } } });
    return { ...v, history };
  }

  /** ما تعرفه المنصة عن المعلم مما يدخل في عقده: موادّه وشعبه وحصصه وآخر أجر متفق عليه. لا يُحفظ شيء هنا */
  async draft(teacherId: string) {
    const year = await this.prisma.academicYear.findFirst({ where: { isCurrent: true }, select: { id: true } });
    const t = await this.prisma.teacher.findUnique({ where: { id: teacherId }, include: { user: { select: { fullName: true, phone: true, email: true } }, subjects: { select: { subjectId: true } }, assignments: { where: { sectionSubject: { section: { yearId: year?.id ?? '', isActive: true } } }, select: { sectionSubject: { select: { subjectId: true, sectionId: true } } } }, contracts: { orderBy: { startsOn: 'desc' }, take: 1 } } });
    if (!t || t.archivedAt) throw new NotFoundException('الأستاذ غير موجود أو مؤرشف');
    const now = today(), open = { teacherId, OR: [{ endsOn: null }, { endsOn: { gte: now } }] };
    const [weeklyLessons, agreement, active] = await Promise.all([
      year ? this.prisma.timetableEntry.count({ where: { teacherId, yearId: year.id } }) : 0,
      this.prisma.compensationAgreement.findFirst({ where: { ...open, effectiveFrom: { lte: now }, model: { notIn: ['REVENUE_PERCENT', 'CUSTOM'] } }, orderBy: { effectiveFrom: 'desc' } }),
      this.prisma.teacherContract.findFirst({ where: { ...open, status: 'ACTIVE' }, select: { number: true, endsOn: true } }),
    ]);
    const last = t.contracts[0], a = t.assignments.map((x) => x.sectionSubject), unique = (l: string[]) => [...new Set(l)];
    const pay = agreement ? { payModel: agreement.model !== 'MONTHLY' && agreement.monthlyMinor ? 'MIXED' : (agreement.model as string), monthlyMinor: agreement.model === 'MONTHLY' ? agreement.rateMinor : agreement.monthlyMinor, rateMinor: agreement.model === 'MONTHLY' ? 0 : agreement.rateMinor, rateUnit: agreement.model === 'MONTHLY' ? null : (agreement.model as string) }
      : last ? { payModel: last.payModel, monthlyMinor: last.monthlyMinor, rateMinor: last.rateMinor, rateUnit: last.rateUnit } : null;
    // عقد ساري له نهاية: الجديد يبدأ بعده بيوم
    const start = active?.endsOn ? new Date(+active.endsOn + DAY) : t.hireDate && t.hireDate > now ? t.hireDate : now;
    return { teacher: { id: t.id, fullName: t.user.fullName, ...partyOf(t) }, startsOn: iso(start), subjectIds: unique([...a.map((x) => x.subjectId), ...t.subjects.map((x) => x.subjectId)]), sectionIds: unique(a.map((x) => x.sectionId)), weeklyLessons: weeklyLessons || null, pay, active };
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
      if (old && row.signSentAt && termsOf(row) !== termsOf(old)) {
        if (await tx.contractSignature.count({ where: { contractId: old.id, voidedAt: null } })) throw new ConflictException('وُقّع هذا العقد، فلا يتغير نصه. اسحب طلب التوقيع أولاً');
        await tx.teacherContract.update({ where: { id: old.id }, data: { signSentAt: null, signContent: null } });
      }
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
    if (c.signSentAt && c.signatures.length < 2) throw new ConflictException('أُرسل العقد للتوقيع ولم يكتمل. أكمل التوقيع أو اسحب الطلب أولاً');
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
    await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title: 'فُعّل عقدك', body: `${c.number} — ${c.title}`, link: '/teacher/contracts' });
    return this.one(id);
  }

  // ------------------------------------------------------------ التوقيع الإلكتروني
  /** يجمّد نص العقد كما هو الآن ويطلب توقيع المعلم */
  async send(user: AuthUser, id: string) {
    const row = await this.row(id), [c] = await this.views([row], true);
    if (c.status === 'ENDED') throw new BadRequestException('أُنهي هذا العقد');
    const content = JSON.stringify({
      v: 2, number: c.number, title: c.title, teacher: c.teacher.fullName, party: partyOf(row.teacher), startsOn: iso(c.startsOn), endsOn: c.endsOn && iso(c.endsOn), payModel: c.payModel, monthlyMinor: c.monthlyMinor, rateMinor: c.rateMinor, rateUnit: c.rateUnit, currency: c.currency,
      weeklyHours: c.weeklyHours, weeklyLessons: c.weeklyLessons, subjects: c.subjects.map((x) => x.name), sections: c.sections.map((x) => x.name), terms: c.terms,
    });
    // updatedAt: تعديل وصل بين القراءة والتجميد يوقف الإرسال، فلا يُجمّد نص قديم
    if (!(await this.prisma.teacherContract.updateMany({ where: { id, signSentAt: null, updatedAt: row.updatedAt }, data: { signSentAt: new Date(), signContent: content } })).count) throw new ConflictException('أُرسل العقد للتوقيع من قبل، أو تغيّر الآن. حدّث الصفحة');
    await this.audit.log({ userId: user.id, action: 'CONTRACT_SENT', entity: 'TeacherContract', entityId: id, details: { number: c.number, hash: hash(content) } });
    await this.notify.notify([row.teacher.userId], { type: 'CONTRACT', title: 'عقد ينتظر توقيعك', body: `${c.number} — ${c.title}`, link: '/teacher/contracts' });
    return this.one(id);
  }

  /** المعلم يوقّع عقده وحده، وصاحب صلاحية العقود يوقّع عن المنصة */
  async sign(user: AuthUser, id: string, d: SignInput) {
    const c = await this.row(id), party: Party = user.role === 'TEACHER' ? 'TEACHER' : 'PLATFORM';
    if (party === 'TEACHER' ? c.teacherId !== user.teacherId : user.role !== 'ADMIN' || !user.permissions.includes('contracts.manage')) throw new ForbiddenException(NO_ACCESS);
    if (party === 'PLATFORM' && !d.title) throw new BadRequestException('اكتب صفتك في المنصة');
    const both = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TeacherContract" WHERE id = ${id} FOR UPDATE`;
      const now = await tx.teacherContract.findUniqueOrThrow({ where: { id }, include: { signatures: { where: { voidedAt: null } } } });
      if (!now.signSentAt || !now.signContent) throw new ConflictException('هذا العقد غير مطروح للتوقيع الآن');
      if (now.status === 'ENDED') throw new BadRequestException('أُنهي هذا العقد');
      if (hash(now.signContent) !== d.hash) throw new ConflictException('تغيّر نص العقد بعد أن فتحته. حدّث الصفحة واقرأه من جديد');
      if (now.signatures.some((x) => x.party === party)) throw new ConflictException('وقّع هذا الطرف من قبل');
      await tx.contractSignature.create({ data: { contractId: id, party, userId: user.id, signerName: d.name, signerTitle: d.title || null, path: d.path || null, content: now.signContent, contentHash: d.hash, ip: requestContext.getStore()?.ip(), userAgent: d.userAgent?.slice(0, 200) } });
      await this.audit.log({ userId: user.id, action: 'CONTRACT_SIGNED', entity: 'TeacherContract', entityId: id, details: { number: c.number, party, name: d.name, hash: d.hash } }, tx);
      return now.signatures.length === 1;
    });
    const body = `${c.number} — ${c.title}`, title = both ? 'اكتمل توقيع العقد' : party === 'TEACHER' ? 'وقّع المعلم عقده' : 'وقّعت المنصة عقدك';
    if (both || party === 'TEACHER') await this.notify.notify((await this.notify.adminUserIds('contracts.manage')).filter((x) => x !== user.id), { type: 'CONTRACT', title, body: `${c.teacher.user.fullName} — ${body}`, link: '/admin/contracts' });
    if (party === 'PLATFORM') await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title, body, link: '/teacher/contracts' });
    return party === 'PLATFORM' ? this.one(id) : (await this.views([await this.row(id)], false))[0];
  }

  /** سحب الطلب من الإدارة، أو اعتذار المعلم عن التوقيع. ما وُقّع يبقى في السجل ملغى */
  async withdraw(user: AuthUser, id: string, reason: string) {
    const c = await this.row(id), teacher = user.role === 'TEACHER';
    if (teacher ? c.teacherId !== user.teacherId : user.role !== 'ADMIN' || !user.permissions.includes('contracts.manage')) throw new ForbiddenException(NO_ACCESS);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "TeacherContract" WHERE id = ${id} FOR UPDATE`;
      const now = await tx.teacherContract.findUniqueOrThrow({ where: { id }, include: { signatures: { where: { voidedAt: null } } } });
      if (!now.signSentAt) throw new ConflictException('هذا العقد غير مطروح للتوقيع الآن');
      if (teacher && now.signatures.some((x) => x.party === 'TEACHER')) throw new ConflictException('وقّعت هذا العقد. راجع الإدارة لأي تغيير');
      if (now.signatures.length === 2 && now.status !== 'DRAFT') throw new ConflictException('هذا العقد موقّع وساري. لتغييره أنهِه وأنشئ عقداً جديداً');
      await tx.contractSignature.updateMany({ where: { contractId: id, voidedAt: null }, data: { voidedAt: new Date(), voidReason: reason } });
      await tx.teacherContract.update({ where: { id }, data: { signSentAt: null, signContent: null } });
      await this.audit.log({ userId: user.id, action: teacher ? 'CONTRACT_DECLINED' : 'CONTRACT_WITHDRAWN', entity: 'TeacherContract', entityId: id, details: { number: c.number, reason, voided: now.signatures.length } }, tx);
    });
    const body = `${c.number} — ${reason}`;
    if (teacher) await this.notify.notify(await this.notify.adminUserIds('contracts.manage'), { type: 'CONTRACT', title: 'اعتذر المعلم عن توقيع العقد', body: `${c.teacher.user.fullName} — ${body}`, link: '/admin/contracts' });
    else await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title: 'سُحب طلب توقيع العقد', body, link: '/teacher/contracts' });
    return { message: teacher ? 'وصلت ملاحظتك إلى الإدارة' : 'سُحب طلب التوقيع. عدّل العقد ثم أرسله من جديد' };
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
    if (await this.prisma.contractSignature.count({ where: { contractId: id } })) throw new ConflictException('على هذا العقد توقيع محفوظ في سجله، فلا يُحذف');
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
      await this.notify.notify(admins, { type: 'CONTRACT', title: 'عقد يقترب من نهايته', body: `${c.teacher.user.fullName} — ${c.number} — ${iso(c.endsOn!)}`, link: '/admin/contracts' });
      await this.notify.notify([c.teacher.userId], { type: 'CONTRACT', title: 'عقدك يقترب من نهايته', body: `${c.number} — ${iso(c.endsOn!)}`, link: '/teacher/contracts' });
    }
    return rows.length;
  }
}
