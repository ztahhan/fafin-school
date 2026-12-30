import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { HomeworkStudentStatus, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ownFiles } from '../../core/attachments';
import { schoolTz, zonedToUtc } from '../../common/timezone';

class HomeworkDto {
  @IsUUID() sectionSubjectId: string;
  @IsString() @IsNotEmpty({ message: 'عنوان الواجب مطلوب' }) @MaxLength(200) title: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsDateString({}, { message: 'موعد التسليم مطلوب' }) dueDate: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
  /** الواجب نفسه لشعب أخرى (كل شعب الصف مثلاً): نسخة لكل شعبة */
  @IsOptional() @IsArray() @ArrayMaxSize(20) @ArrayUnique() @IsUUID('all', { each: true }) alsoSectionSubjectIds?: string[];
  /** فارغة: كل طلاب الشعبة */
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID('all', { each: true }) studentIds?: string[];
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsNumber() @Min(1) @Max(1000) maxScore?: number | null;
  @IsOptional() @IsBoolean() allowLate?: boolean;
  @IsOptional() @IsBoolean() allowResubmit?: boolean;
}
class SubmitDto {
  @IsUUID() studentId: string;
  @IsOptional() @IsString() @MaxLength(5000) text?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10, { message: 'عشرة ملفات على الأكثر' }) @ArrayUnique() @IsUUID('all', { each: true }) attachmentIds?: string[];
}
class ReviewDto {
  @IsIn(['REVIEWING', 'GRADED', 'RESUBMIT']) status: string;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsNumber() @Min(0) @Max(1000) score?: number | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsInt() @Min(1) @Max(5) stars?: number | null;
  @IsOptional() @IsString() @MaxLength(2000) feedback?: string;
}
class UpdateHomeworkDto {
  @IsOptional() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsUUID('all', { each: true }) studentIds?: string[];
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsNumber() @Min(1) @Max(1000) maxScore?: number | null;
  @IsOptional() @IsBoolean() allowLate?: boolean;
  @IsOptional() @IsBoolean() allowResubmit?: boolean;
  @IsOptional() @IsString() @MaxLength(200) title?: string;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @IsOptional() @IsDateString() dueDate?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
}
class StatusItem {
  @IsUUID() studentId: string;
  @IsEnum(HomeworkStudentStatus) status: HomeworkStudentStatus;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}
class StatusesDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => StatusItem) items: StatusItem[];
}
class HomeworkQuery {
  @IsOptional() @IsUUID() sectionSubjectId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsString() when?: 'upcoming' | 'past';
}

const include = {
  sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } },
  teacher: { include: { user: { select: { fullName: true } } } },
  attachments: { select: { id: true, originalName: true, size: true, mimeType: true } },
  targets: { select: { studentId: true } },
  _count: { select: { statuses: true, submissions: { where: { status: { in: ['SUBMITTED', 'REVIEWING'] } } } } },
} satisfies Prisma.HomeworkInclude;
const submission = { include: { attachments: { select: { id: true, originalName: true, size: true, mimeType: true } } }, orderBy: { number: 'desc' as const } };
type State = 'PENDING' | 'SUBMITTED' | 'LATE' | 'REVIEWING' | 'GRADED' | 'RESUBMIT' | 'MISSING';

/** موعد كُتب تاريخاً بلا ساعة ينتهي بنهاية ذلك اليوم بتوقيت المدرسة */
export const dueEnd = (d: Date) => (d.toISOString().endsWith('T00:00:00.000Z') ? new Date(+zonedToUtc(d, '23:59', schoolTz()) + 59_000) : d);
/** حالة الواجب لطالب: من آخر تسليم إن وُجد، وإلا مما سجله المعلم يدوياً */
export function stateOf(h: { dueDate: Date }, last?: { status: string; late: boolean } | null, manual?: HomeworkStudentStatus): State {
  if (last && ['REVIEWING', 'GRADED', 'RESUBMIT'].includes(last.status)) return last.status as State;
  if (last) return last.late ? 'LATE' : 'SUBMITTED';
  return manual && manual !== 'PENDING' ? manual : dueEnd(h.dueDate) < new Date() ? 'MISSING' : 'PENDING';
}

@Injectable()
export class HomeworkService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  async list(user: AuthUser, q: HomeworkQuery) {
    const where: Prisma.HomeworkWhereInput = {
      ...(q.sectionSubjectId ? { sectionSubjectId: q.sectionSubjectId } : {}),
      ...(q.sectionId ? { sectionSubject: { sectionId: q.sectionId } } : {}),
      ...(q.when === 'upcoming' ? { dueDate: { gte: new Date() } } : q.when === 'past' ? { dueDate: { lt: new Date() } } : {}),
    };
    const year = await this.scope.currentYear();
    if (user.role === 'TEACHER') {
      where.AND = [{ sectionSubjectId: { in: await this.scope.teacherSectionSubjectIds(user.teacherId!) } }];
    } else if (user.role === 'PARENT') {
      let studentIds = await this.scope.parentStudentIds(user.guardianId!);
      if (q.studentId) {
        if (!studentIds.includes(q.studentId)) throw new ForbiddenException(NO_ACCESS);
        studentIds = [q.studentId];
      }
      const enr = await this.prisma.enrollment.findMany({ where: { studentId: { in: studentIds }, yearId: year.id } });
      where.AND = [{ sectionSubject: { sectionId: { in: enr.map((e) => e.sectionId) } } }, { OR: [{ targets: { none: {} } }, { targets: { some: { studentId: { in: studentIds } } } }] }];
      const items = await this.prisma.homework.findMany({
        where,
        include: { ...include, statuses: { where: { studentId: { in: studentIds } } }, submissions: { where: { studentId: { in: studentIds } }, ...submission } },
        orderBy: { dueDate: 'desc' },
        take: 200,
      });
      // ربط كل واجب بالابن المعني
      return items.map((h) => ({
        ...h,
        children: enr.filter((e) => e.sectionId === h.sectionSubject.sectionId && this.aimed(h, e.studentId)).map((e) => {
          const status = h.statuses.find((s) => s.studentId === e.studentId)?.status ?? 'PENDING', last = h.submissions.find((s) => s.studentId === e.studentId);
          return { studentId: e.studentId, status, state: stateOf(h, last, status), last: last && this.brief(last) };
        }),
        statuses: undefined, submissions: undefined, targets: undefined, _count: { statuses: h._count.statuses },
      }));
    } else {
      where.sectionSubject = { ...(where.sectionSubject as object), section: { yearId: year.id } };
    }
    return this.prisma.homework.findMany({ where, include, orderBy: { dueDate: 'desc' }, take: 300 });
  }

  async get(user: AuthUser, id: string) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'read');
    if (user.role === 'PARENT') {
      const kids = await this.scope.parentStudentIds(user.guardianId!);
      const [statuses, subs, students] = await Promise.all([
        this.prisma.homeworkStatus.findMany({ where: { homeworkId: id, studentId: { in: kids } } }),
        this.prisma.homeworkSubmission.findMany({ where: { homeworkId: id, studentId: { in: kids } }, ...submission }),
        this.prisma.student.findMany({ where: { id: { in: kids }, enrollments: { some: { sectionId: h.sectionSubject.sectionId } } }, select: { id: true, fullName: true } }),
      ]);
      const mine = students.filter((s) => this.aimed(h, s.id));
      if (!mine.length) throw new ForbiddenException(NO_ACCESS);
      return {
        ...h, statuses, targets: undefined, _count: { statuses: h._count.statuses },
        children: mine.map((s) => {
          const own = subs.filter((x) => x.studentId === s.id), state = stateOf(h, own[0], statuses.find((x) => x.studentId === s.id)?.status);
          return { ...s, state, canSubmit: !this.blocked(h, own[0]), submissions: own };
        }),
      };
    }
    const [enrollments, statuses, subs] = await Promise.all([

      this.prisma.enrollment.findMany({
        where: { sectionId: h.sectionSubject.sectionId, student: { status: 'ACTIVE' } },
        include: { student: { select: { id: true, fullName: true, studentNumber: true } } },
        orderBy: { student: { fullName: 'asc' } },
      }),
      this.prisma.homeworkStatus.findMany({ where: { homeworkId: id } }),
      this.prisma.homeworkSubmission.findMany({ where: { homeworkId: id }, ...submission }),
    ]);
    return {
      ...h,
      students: enrollments.filter((e) => this.aimed(h, e.studentId)).map((e) => {
        const st = statuses.find((s) => s.studentId === e.studentId), own = subs.filter((x) => x.studentId === e.studentId);
        return { ...e.student, status: st?.status ?? 'PENDING', note: st?.note ?? null, state: stateOf(h, own[0], st?.status), submissions: own };
      }),
    };
  }

  /** هل الواجب لهذا الطالب؟ بلا اختيار: لكل طلاب الشعبة */
  private aimed = (h: { targets: { studentId: string }[] }, studentId: string) => !h.targets.length || h.targets.some((t) => t.studentId === studentId);
  private brief = (s: { id: string; status: string; score: number | null; stars: number | null; feedback: string | null; submittedAt: Date }) => ({ id: s.id, status: s.status, score: s.score, stars: s.stars, feedback: s.feedback, submittedAt: s.submittedAt });
  /** ما يمنع التسليم الآن */
  private blocked(h: { dueDate: Date; allowLate: boolean; allowResubmit: boolean }, last?: { status: string }) {
    if (last?.status === 'GRADED') return 'صُحّح هذا الواجب، فلا يُستبدل';
    if (last?.status === 'REVIEWING') return 'بدأ المعلم مراجعة التسليم، فلا يُستبدل الآن';
    if (last?.status === 'SUBMITTED' && !h.allowResubmit) return 'سُلّم هذا الواجب، ولا يسمح المعلم باستبداله';
    if (last?.status !== 'RESUBMIT' && !h.allowLate && dueEnd(h.dueDate) < new Date()) return 'انتهى موعد التسليم، ولا يقبل هذا الواجب التسليم المتأخر';
    return null;
  }

  /** تسليم ولي الأمر عن طفله. كل تسليم سطر جديد، والسابق يبقى في السجل */
  async submit(user: AuthUser, id: string, d: SubmitDto) {
    if (user.role !== 'PARENT') throw new ForbiddenException('يسلّم الواجب ولي الأمر من حسابه');
    if (!d.text?.trim() && !d.attachmentIds?.length) throw new BadRequestException('اكتب الإجابة أو أرفق صورة أو ملفاً');
    await this.scope.assertStudentAccess(user, d.studentId);
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { ...include, sectionSubject: { include: { subject: true, section: true } } } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    if (!this.aimed(h, d.studentId) || !(await this.prisma.enrollment.count({ where: { sectionId: h.sectionSubject.sectionId, studentId: d.studentId } }))) throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    const late = dueEnd(h.dueDate) < new Date();
    const s = await this.prisma.$transaction(async (tx) => {
      // قفل الطالب: ضغطتان معاً لا تنشئان تسليمين
      await tx.$queryRaw`SELECT 1 FROM "Student" WHERE "id" = ${d.studentId} FOR UPDATE`;
      const last = await tx.homeworkSubmission.findFirst({ where: { homeworkId: id, studentId: d.studentId }, orderBy: { number: 'desc' } });
      const stop = this.blocked(h, last ?? undefined);
      if (stop) throw new BadRequestException(stop);
      const files = await ownFiles(tx, user, d.attachmentIds ?? []);
      if (last?.status === 'SUBMITTED') await tx.homeworkSubmission.update({ where: { id: last.id }, data: { status: 'REPLACED' } });
      const row = await tx.homeworkSubmission.create({ data: { homeworkId: id, studentId: d.studentId, number: (last?.number ?? 0) + 1, text: d.text?.trim() || null, late: last?.status === 'RESUBMIT' ? last.late : late, submittedById: user.id, attachments: { connect: files.map((f) => ({ id: f.id })) } } });
      await this.mark(tx, id, d.studentId, row.late ? 'LATE' : 'SUBMITTED', null);
      return row;
    });
    const teachers = h.teacherId ? [{ teacherId: h.teacherId }] : await this.prisma.teachingAssignment.findMany({ where: { sectionSubjectId: h.sectionSubjectId }, select: { teacherId: true } });
    const users = await this.prisma.teacher.findMany({ where: { id: { in: teachers.map((t) => t.teacherId) } }, select: { userId: true } });
    const st = await this.prisma.student.findUniqueOrThrow({ where: { id: d.studentId }, select: { fullName: true } });
    await this.notify.notify(users.map((u) => u.userId), { type: 'HOMEWORK_SUBMITTED', title: 'تسليم واجب', body: `${st.fullName} — ${h.title}`, link: '/teacher/homework' });
    return { message: s.late ? 'وصل التسليم، وهو بعد الموعد' : 'وصل التسليم إلى المعلم', id: s.id, late: s.late };
  }

  /** الجدول القديم يبقى متزامناً: يقرؤه تطبيق الهاتف والتقارير */
  private mark(tx: Prisma.TransactionClient, homeworkId: string, studentId: string, status: HomeworkStudentStatus, note: string | null) {
    return tx.homeworkStatus.upsert({ where: { homeworkId_studentId: { homeworkId, studentId } }, update: { status, note }, create: { homeworkId, studentId, status, note } });
  }

  async review(user: AuthUser, submissionId: string, d: ReviewDto) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const s = await this.prisma.homeworkSubmission.findUnique({ where: { id: submissionId }, include: { homework: { include: { sectionSubject: { include: { section: true, subject: true } } } }, student: { select: { fullName: true } } } });
    if (!s) throw new NotFoundException('التسليم غير موجود');
    await this.scope.assertSectionSubjectAccess(user, s.homework.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(s.homework.sectionSubject.section.yearId);
    const max = s.homework.maxScore, feedback = d.feedback?.trim() || null;
    if (d.score != null && max === null) throw new BadRequestException('هذا الواجب بلا علامة');
    if (d.score != null && d.score > max!) throw new BadRequestException(`العلامة أكبر من ${max}`);
    if (d.status === 'GRADED' && max !== null && d.score == null) throw new BadRequestException('اكتب العلامة');
    if (d.status === 'RESUBMIT' && !feedback) throw new BadRequestException('اكتب للطالب ما الذي يعيده');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.homeworkSubmission.updateMany({ where: { id: submissionId, status: { not: 'REPLACED' }, homework: { submissions: { none: { studentId: s.studentId, number: { gt: s.number } } } } }, data: { status: d.status, score: d.status === 'GRADED' ? (d.score ?? null) : null, stars: d.status === 'GRADED' ? (d.stars ?? null) : null, feedback, gradedById: user.id, gradedAt: d.status === 'REVIEWING' ? null : new Date() } });
      if (!r.count) throw new BadRequestException('أرسل الطالب تسليماً أحدث. راجع التسليم الأخير');
      await this.mark(tx, s.homeworkId, s.studentId, d.status === 'RESUBMIT' ? 'PENDING' : s.late ? 'LATE' : 'SUBMITTED', feedback?.slice(0, 300) ?? null);
      await this.audit.log({ userId: user.id, action: 'HOMEWORK_REVIEWED', entity: 'Homework', entityId: s.homeworkId, details: { studentId: s.studentId, status: d.status, score: d.score } }, tx);
    });
    if (d.status !== 'REVIEWING' && s.status !== d.status) await this.notify.notify(await this.notify.guardianUserIds([s.studentId]), { type: 'HOMEWORK_GRADED', title: d.status === 'GRADED' ? 'صُحّح الواجب' : 'الواجب يحتاج إلى إعادة', body: `${s.student.fullName} — ${s.homework.title}`, link: '/parent/homework' });
    return { message: { REVIEWING: 'التسليم قيد المراجعة', GRADED: 'حُفظ التصحيح وأُشعر ولي الأمر', RESUBMIT: 'طُلبت إعادة الواجب وأُشعر ولي الأمر' }[d.status] };
  }

  /** مهمة دورية: واجب يحل موعده خلال يوم ولم يُسلَّم. تذكير واحد */
  async remindDue(now = new Date()) {
    const rows = await this.prisma.homework.findMany({ where: { remindedAt: null, dueDate: { gte: new Date(+now - 86_400_000), lte: new Date(+now + 86_400_000) }, createdAt: { lt: new Date(+now - 6 * 3600_000) }, sectionSubject: { section: { year: { isCurrent: true } } } }, include: { targets: true, statuses: true, sectionSubject: { include: { subject: true, section: { include: { enrollments: { where: { student: { status: 'ACTIVE' } } } } } } } } });
    let n = 0;
    for (const h of rows) {
      const end = dueEnd(h.dueDate);
      if (end <= now || +end > +now + 86_400_000 || !(await this.prisma.homework.updateMany({ where: { id: h.id, remindedAt: null }, data: { remindedAt: now } })).count) continue;
      const left = h.sectionSubject.section.enrollments.map((e) => e.studentId).filter((s) => this.aimed(h, s) && !['SUBMITTED', 'LATE'].includes(h.statuses.find((x) => x.studentId === s)?.status ?? ''));
      await this.notify.notify(await this.notify.guardianUserIds(left), { type: 'HOMEWORK_DUE', title: 'يقترب موعد تسليم واجب', body: `${h.sectionSubject.subject.name} — ${h.title}`, link: '/parent/homework' });
      n++;
    }
    return n;
  }

  /** الطلاب المختارون من طلاب الشعبة نفسها */
  private async setTargets(tx: Prisma.TransactionClient, homeworkId: string, sectionId: string, ids?: string[]) {
    if (!ids) return;
    if (ids.length && (await tx.enrollment.count({ where: { sectionId, studentId: { in: ids } } })) !== ids.length) throw new BadRequestException('أحد الطلاب غير مسجل في الصف');
    await tx.homeworkTarget.deleteMany({ where: { homeworkId } });
    if (ids.length) await tx.homeworkTarget.createMany({ data: ids.map((studentId) => ({ homeworkId, studentId })) });
  }

  private async attach(tx: Prisma.TransactionClient, user: AuthUser, homeworkId: string, ids?: string[]) {
    if (!ids) return;
    const files = await tx.attachment.findMany({ where: { id: { in: ids } } });
    if (files.some((f) => f.uploadedById !== user.id && user.role !== 'ADMIN')) throw new ForbiddenException('لا يمكنك إرفاق ملفات لم ترفعها');
    if (files.some((f) => f.messageId || f.submissionId || f.announcementId || (f.homeworkId && f.homeworkId !== homeworkId))) throw new BadRequestException('أحد المرفقات مستخدم مسبقاً');
    await tx.attachment.updateMany({ where: { homeworkId, id: { notIn: ids } }, data: { homeworkId: null } });
    await tx.attachment.updateMany({ where: { id: { in: ids } }, data: { homeworkId } });
  }

  async create(user: AuthUser, dto: HomeworkDto) {
    const also = (dto.alsoSectionSubjectIds ?? []).filter((x) => x !== dto.sectionSubjectId);
    if (also.length && dto.studentIds?.length) throw new BadRequestException('اختيار طلاب محددين يكون لشعبة واحدة');
    // الصلاحية على كل الشعب قبل إنشاء أي واجب
    for (const x of also) await this.scope.assertSectionSubjectAccess(user, x, 'write');
    const first = await this.createOne(user, dto);
    for (const sectionSubjectId of also) await this.createOne(user, { ...dto, sectionSubjectId, attachmentIds: await this.copies(user, dto.attachmentIds) });
    return first;
  }
  private async copies(user: AuthUser, ids: string[] = []) {
    const files = await this.prisma.attachment.findMany({ where: { id: { in: ids } }, include: { blob: true } });
    const out: string[] = [];
    for (const { blob, originalName, mimeType, size, storedName } of files) out.push((await this.prisma.attachment.create({ data: { originalName, mimeType, size, storedName: `${randomUUID()}${extname(storedName)}`, uploadedById: user.id, blob: blob ? { create: { data: blob.data } } : undefined } })).id);
    return out;
  }
  private async createOne(user: AuthUser, dto: HomeworkDto) {
    const ss = await this.scope.assertSectionSubjectAccess(user, dto.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(ss.section.yearId);
    const due = new Date(dto.dueDate);
    const h = await this.prisma.$transaction(async (tx) => {
      const created = await tx.homework.create({
        data: { sectionSubjectId: dto.sectionSubjectId, title: dto.title, description: dto.description, dueDate: due, teacherId: user.teacherId ?? null, maxScore: dto.maxScore ?? null, allowLate: dto.allowLate, allowResubmit: dto.allowResubmit },
      });
      await this.setTargets(tx, created.id, ss.sectionId, dto.studentIds);
      await this.attach(tx, user, created.id, dto.attachmentIds);
      await this.audit.log({ userId: user.id, action: 'HOMEWORK_CREATED', entity: 'Homework', entityId: created.id, details: { title: dto.title, sectionSubjectId: dto.sectionSubjectId } }, tx);
      return created;
    });
    await this.notify.notify(dto.studentIds?.length ? await this.notify.guardianUserIds(dto.studentIds) : await this.notify.sectionGuardianUserIds(ss.sectionId), {
      type: 'HOMEWORK_NEW',
      title: `واجب جديد: ${ss.subject.name}`,
      body: `${dto.title} — التسليم ${due.toLocaleDateString('ar-SY')}`,
      link: '/parent/homework',
    });
    return this.prisma.homework.findUnique({ where: { id: h.id }, include });
  }

  async update(user: AuthUser, id: string, dto: UpdateHomeworkDto) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    await this.prisma.$transaction(async (tx) => {
      await tx.homework.update({ where: { id }, data: { title: dto.title, description: dto.description, dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined, remindedAt: dto.dueDate ? null : undefined, maxScore: dto.maxScore, allowLate: dto.allowLate, allowResubmit: dto.allowResubmit } });
      await this.setTargets(tx, id, h.sectionSubject.sectionId, dto.studentIds);
      await this.attach(tx, user, id, dto.attachmentIds);
      await this.audit.log({ userId: user.id, action: 'HOMEWORK_UPDATED', entity: 'Homework', entityId: id, details: { ...dto } }, tx);
    });
    return this.prisma.homework.findUnique({ where: { id }, include });
  }

  async remove(user: AuthUser, id: string) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } } } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    if (await this.prisma.homeworkSubmission.count({ where: { homeworkId: id } })) throw new BadRequestException('سلّم طلاب هذا الواجب، فلا يُحذف مع أعمالهم');
    await this.prisma.homework.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'HOMEWORK_DELETED', entity: 'Homework', entityId: id, details: { title: h.title } });
    return { message: 'تم حذف الواجب' };
  }

  async setStatuses(user: AuthUser, id: string, dto: StatusesDto) {
    const h = await this.prisma.homework.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true } }, statuses: true } });
    if (!h) throw new NotFoundException('الواجب غير موجود');
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertSectionSubjectAccess(user, h.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(h.sectionSubject.section.yearId);
    const enrolled = new Set((await this.prisma.enrollment.findMany({ where: { sectionId: h.sectionSubject.sectionId } })).map((e) => e.studentId));
    if (dto.items.some((i) => !enrolled.has(i.studentId))) throw new BadRequestException('أحد الطلاب غير مسجل في الصف');
    await this.prisma.$transaction(
      dto.items.map((i) =>
        this.prisma.homeworkStatus.upsert({
          where: { homeworkId_studentId: { homeworkId: id, studentId: i.studentId } },
          update: { status: i.status, note: i.note ?? null },
          create: { homeworkId: id, studentId: i.studentId, status: i.status, note: i.note ?? null },
        }),
      ),
    );
    // إعادة الحفظ لا تكرر إشعار من أُشعر أهله سابقاً
    const missing = dto.items.filter((i) => i.status === 'MISSING' && h.statuses.find((s) => s.studentId === i.studentId)?.status !== 'MISSING').map((i) => i.studentId);
    if (missing.length) {
      await this.notify.notify(await this.notify.guardianUserIds(missing), { type: 'HOMEWORK_MISSING', title: 'واجب غير مسلّم', body: h.title, link: '/parent/homework' });
    }
    await this.audit.log({ userId: user.id, action: 'HOMEWORK_STATUSES_UPDATED', entity: 'Homework', entityId: id, details: { count: dto.items.length } });
    return { message: 'تم حفظ حالة التسليم' };
  }
}

@ApiTags('الواجبات')
@Controller('homework')
export class HomeworkController {
  constructor(private s: HomeworkService) {}

  @Get() @RequirePermissions('homework.view')
  list(@CurrentUser() u: AuthUser, @Query() q: HomeworkQuery) { return this.s.list(u, q); }
  @Get(':id') @RequirePermissions('homework.view')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post(':id/submissions') @RequirePermissions('homework.view')
  submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SubmitDto) { return this.s.submit(u, id, dto); }
  @Post('submissions/:id/review') @HttpCode(200) @RequirePermissions('homework.manage')
  review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReviewDto) { return this.s.review(u, id, dto); }
  @Post() @RequirePermissions('homework.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: HomeworkDto) { return this.s.create(u, dto); }
  @Patch(':id') @RequirePermissions('homework.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHomeworkDto) { return this.s.update(u, id, dto); }
  @Delete(':id') @RequirePermissions('homework.manage')
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Put(':id/statuses') @RequirePermissions('homework.manage')
  statuses(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: StatusesDto) { return this.s.setStatuses(u, id, dto); }
}

@Module({ controllers: [HomeworkController], providers: [HomeworkService], exports: [HomeworkService] })
export class HomeworkModule {}
