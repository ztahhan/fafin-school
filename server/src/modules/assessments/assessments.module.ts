import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AssessmentStatus, AssessmentType, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsEnum, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly } from '../../common/utils';
import { GradingService } from './grading.service';

export const ASSESSMENT_TYPE_LABELS: Record<AssessmentType, string> = {
  QUIZ: 'اختبار قصير',
  ORAL: 'شفهي',
  HOMEWORK: 'وظيفة',
  PROJECT: 'مشروع',
  PARTICIPATION: 'مشاركة',
  MIDTERM: 'امتحان نصفي',
  FINAL: 'امتحان نهائي',
};

class AssessmentDto {
  @IsUUID() sectionSubjectId: string;
  @IsUUID() termId: string;
  @IsString() @IsNotEmpty({ message: 'عنوان التقييم مطلوب' }) @MaxLength(150) title: string;
  @IsEnum(AssessmentType) type: AssessmentType;
  @IsNumber() @Min(1, { message: 'العلامة العظمى يجب أن تكون 1 على الأقل' }) @Max(1000) maxScore: number;
  @IsNumber() @Min(0) @Max(100, { message: 'الوزن بين 0 و 100' }) weight: number;
  @IsDateString() date: string;
}
class UpdateAssessmentDto {
  @IsOptional() @IsString() @MaxLength(150) title?: string;
  @IsOptional() @IsEnum(AssessmentType) type?: AssessmentType;
  @IsOptional() @IsNumber() @Min(1) @Max(1000) maxScore?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100) weight?: number;
  @IsOptional() @IsDateString() date?: string;
}
class ScoreItem {
  @IsUUID() studentId: string;
  @IsOptional() @IsNumber({}, { message: 'العلامة يجب أن تكون رقماً' }) value?: number | null;
  @IsOptional() @IsBoolean() absent?: boolean;
  @IsOptional() @IsString() @MaxLength(300) comment?: string;
}
class ScoresDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ScoreItem) scores: ScoreItem[];
}
class NoteDto {
  @IsString() @MinLength(3, { message: 'يرجى كتابة ملاحظة توضيحية' }) @MaxLength(1000) note: string;
}
class ReasonDto {
  @IsString() @MinLength(10, { message: 'يجب توثيق سبب إعادة الفتح (10 أحرف على الأقل)' }) @MaxLength(1000) reason: string;
}
class ListQuery {
  @IsOptional() @IsUUID() sectionSubjectId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsUUID() termId?: string;
  @IsOptional() @IsEnum(AssessmentStatus) status?: AssessmentStatus;
}

const listInclude = {
  term: { select: { id: true, name: true } },
  teacher: { include: { user: { select: { fullName: true } } } },
  sectionSubject: { include: { subject: true, section: { include: { gradeLevel: true } } } },
  _count: { select: { scores: true } },
} satisfies Prisma.AssessmentInclude;

@Injectable()
export class AssessmentsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private scope: ScopeService,
    private notify: NotifyService,
    private grading: GradingService,
  ) {}

  private async load(id: string) {
    const a = await this.prisma.assessment.findUnique({ where: { id }, include: { sectionSubject: { include: { section: true, subject: true } }, term: true } });
    if (!a) throw new NotFoundException('التقييم غير موجود');
    return a;
  }

  async list(user: AuthUser, q: ListQuery) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const where: Prisma.AssessmentWhereInput = {
      ...(q.sectionSubjectId ? { sectionSubjectId: q.sectionSubjectId } : {}),
      ...(q.sectionId ? { sectionSubject: { sectionId: q.sectionId } } : {}),
      ...(q.termId ? { termId: q.termId } : {}),
      ...(q.status ? { status: q.status } : {}),
    };
    if (user.role === 'TEACHER') {
      const ids = await this.scope.teacherSectionSubjectIds(user.teacherId!);
      where.AND = [{ sectionSubjectId: { in: ids } }];
    } else if (!q.termId && !q.sectionSubjectId && !q.status) {
      const year = await this.scope.currentYear();
      where.term = { yearId: year.id };
    }
    return this.prisma.assessment.findMany({ where, include: listInclude, orderBy: [{ date: 'desc' }, { createdAt: 'desc' }], take: 500 });
  }

  /** تفاصيل التقييم مع قائمة طلاب المستوى وعلاماتهم */
  async get(user: AuthUser, id: string) {
    const a = await this.load(id);
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    const [full, enrollments] = await Promise.all([
      this.prisma.assessment.findUnique({ where: { id }, include: { ...listInclude, scores: true, approvedBy: { select: { fullName: true } } } }),
      this.prisma.enrollment.findMany({
        where: { sectionId: a.sectionSubject.sectionId, student: { status: 'ACTIVE' } },
        include: { student: { select: { id: true, fullName: true, studentNumber: true } } },
        orderBy: { student: { fullName: 'asc' } },
      }),
    ]);
    // نضيف أيضاً طلاباً لديهم علامات وغادروا المستوى لاحقاً
    const students = enrollments.map((e) => e.student);
    const missing = full!.scores.filter((s) => !students.some((st) => st.id === s.studentId)).map((s) => s.studentId);
    if (missing.length) {
      const extra = await this.prisma.student.findMany({ where: { id: { in: missing } }, select: { id: true, fullName: true, studentNumber: true } });
      students.push(...extra);
    }
    return { ...full, students, typeLabel: ASSESSMENT_TYPE_LABELS[a.type] };
  }

  async create(user: AuthUser, dto: AssessmentDto) {
    const ss = await this.scope.assertSectionSubjectAccess(user, dto.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(ss.section.yearId);
    const term = await this.prisma.term.findUnique({ where: { id: dto.termId } });
    if (!term || term.yearId !== ss.section.yearId) throw new BadRequestException('الفصل الدراسي لا يتبع سنة هذا المستوى');
    const a = await this.prisma.assessment.create({
      data: { ...dto, date: toDateOnly(dto.date), teacherId: user.teacherId ?? (await this.firstTeacher(dto.sectionSubjectId)) },
      include: listInclude,
    });
    await this.audit.log({ userId: user.id, action: 'ASSESSMENT_CREATED', entity: 'Assessment', entityId: a.id, details: { ...dto } });
    return a;
  }

  private async firstTeacher(sectionSubjectId: string) {
    const a = await this.prisma.teachingAssignment.findFirst({ where: { sectionSubjectId } });
    return a?.teacherId ?? null;
  }

  private assertEditable(a: { status: AssessmentStatus }) {
    if (a.status === 'APPROVED') throw new ForbiddenException('العلامات معتمدة ولا يمكن تعديلها إلا بإعادة فتح إدارية موثقة');
    if (a.status === 'SUBMITTED') throw new ForbiddenException('التقييم مرسل للاعتماد. لا يمكن التعديل حتى تتم إعادته من الإدارة');
  }

  async update(user: AuthUser, id: string, dto: UpdateAssessmentDto) {
    const a = await this.load(id);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    this.assertEditable(a);
    if (dto.maxScore !== undefined) {
      const over = await this.prisma.score.count({ where: { assessmentId: id, value: { gt: dto.maxScore } } });
      if (over) throw new BadRequestException('توجد علامات مُدخلة أكبر من العلامة العظمى الجديدة');
    }
    const updated = await this.prisma.assessment.update({ where: { id }, data: { ...dto, date: dto.date ? toDateOnly(dto.date) : undefined }, include: listInclude });
    await this.audit.log({ userId: user.id, action: 'ASSESSMENT_UPDATED', entity: 'Assessment', entityId: id, details: { before: { title: a.title, maxScore: a.maxScore, weight: a.weight, type: a.type }, after: { ...dto } } });
    return updated;
  }

  async remove(user: AuthUser, id: string) {
    const a = await this.load(id);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    this.assertEditable(a);
    const scores = await this.prisma.score.findMany({ where: { assessmentId: id } });
    await this.prisma.$transaction(async (tx) => {
      await tx.assessment.delete({ where: { id } });
      await this.audit.log({ userId: user.id, action: 'ASSESSMENT_DELETED', entity: 'Assessment', entityId: id, details: { title: a.title, scores: scores.map((s) => ({ studentId: s.studentId, value: s.value, absent: s.absent })) } }, tx);
    });
    return { message: 'تم حذف التقييم' };
  }

  async saveScores(user: AuthUser, id: string, dto: ScoresDto) {
    const a = await this.load(id);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    this.assertEditable(a);
    const enrolled = await this.prisma.enrollment.findMany({ where: { sectionId: a.sectionSubject.sectionId }, select: { studentId: true } });
    const existing = await this.prisma.score.findMany({ where: { assessmentId: id } });
    // من غادر المستوى وله علامة سابقة يبقى في القائمة ويُحفظ معها
    const allowed = new Set([...enrolled, ...existing].map((e) => e.studentId));
    for (const s of dto.scores) {
      if (!allowed.has(s.studentId)) throw new BadRequestException('أحد الطلاب غير مسجل في هذا المستوى');
      if (s.value !== null && s.value !== undefined && (s.value < 0 || s.value > a.maxScore)) {
        throw new BadRequestException(`العلامة يجب أن تكون بين 0 و ${a.maxScore}`);
      }
    }
    const changes: { studentId: string; from: unknown; to: unknown }[] = [];
    await this.prisma.$transaction(async (tx) => {
      for (const s of dto.scores) {
        const value = s.absent ? null : (s.value ?? null);
        const prev = existing.find((e) => e.studentId === s.studentId);
        const same = prev && prev.value === value && prev.absent === !!s.absent && (prev.comment ?? '') === (s.comment ?? '');
        if (same) continue;
        if (!prev && value === null && !s.absent && !s.comment) continue;
        changes.push({ studentId: s.studentId, from: prev ? { value: prev.value, absent: prev.absent } : null, to: { value, absent: !!s.absent } });
        await tx.score.upsert({
          where: { assessmentId_studentId: { assessmentId: id, studentId: s.studentId } },
          update: { value, absent: !!s.absent, comment: s.comment ?? null },
          create: { assessmentId: id, studentId: s.studentId, value, absent: !!s.absent, comment: s.comment ?? null },
        });
      }
      if (changes.length) {
        await this.audit.log({ userId: user.id, action: 'SCORES_UPDATED', entity: 'Assessment', entityId: id, details: { changes } }, tx);
      }
    });
    return { message: changes.length ? `تم حفظ ${changes.length} علامة` : 'لا توجد تغييرات للحفظ', changed: changes.length };
  }

  async submit(user: AuthUser, id: string) {
    const a = await this.load(id);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    if (a.status !== 'DRAFT') throw new BadRequestException('يمكن إرسال المسودات فقط للاعتماد');
    const inLevel = { status: 'ACTIVE' as const, enrollments: { some: { sectionId: a.sectionSubject.sectionId } } };
    const [students, scored] = await Promise.all([
      this.prisma.enrollment.count({ where: { sectionId: a.sectionSubject.sectionId, student: { status: 'ACTIVE' } } }),
      this.prisma.score.count({ where: { assessmentId: id, student: inLevel, OR: [{ value: { not: null } }, { absent: true }] } }),
    ]);
    if (scored < students) throw new BadRequestException(`لم تُدخل علامات ${students - scored} طالب. أدخل العلامة أو حدد "غائب" لكل طالب`);
    await this.prisma.assessment.update({ where: { id }, data: { status: 'SUBMITTED', submittedAt: new Date(), reviewNote: null } });
    await this.audit.log({ userId: user.id, action: 'ASSESSMENT_SUBMITTED', entity: 'Assessment', entityId: id });
    await this.notify.notify(await this.notify.adminUserIds('grades.approve'), {
      type: 'GRADES_PENDING',
      title: 'علامات بانتظار الاعتماد',
      body: `${a.title} - ${a.sectionSubject.subject.name}`,
      link: `/admin/grades/${id}`,
    });
    return { message: 'تم إرسال العلامات إلى الإدارة للاعتماد' };
  }

  async approve(user: AuthUser, id: string) {
    const a = await this.load(id);
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    if (a.status !== 'SUBMITTED') throw new BadRequestException('يمكن اعتماد التقييمات المرسلة فقط');
    await this.prisma.$transaction(async (tx) => {
      await tx.assessment.update({ where: { id }, data: { status: 'APPROVED', approvedAt: new Date(), approvedById: user.id } });
      await this.audit.log({ userId: user.id, action: 'ASSESSMENT_APPROVED', entity: 'Assessment', entityId: id }, tx);
    });
    const teacherUser = a.teacherId ? await this.prisma.teacher.findUnique({ where: { id: a.teacherId }, select: { userId: true } }) : null;
    await this.notify.notify([teacherUser?.userId], { type: 'GRADES_APPROVED', title: 'تم اعتماد العلامات', body: a.title, link: `/teacher/assessments/${id}` });
    const scored = await this.prisma.score.findMany({ where: { assessmentId: id }, select: { studentId: true } });
    await this.notify.notify(await this.notify.guardianUserIds(scored.map((s) => s.studentId)), {
      type: 'GRADES_PUBLISHED',
      title: 'علامات جديدة',
      body: `${a.sectionSubject.subject.name}: ${a.title}`,
      link: '/parent/grades',
    });
    return { message: 'تم اعتماد العلامات وأصبحت ظاهرة لأولياء الأمور' };
  }

  async returnToTeacher(user: AuthUser, id: string, note: string) {
    const a = await this.load(id);
    if (a.status !== 'SUBMITTED') throw new BadRequestException('يمكن إعادة التقييمات المرسلة فقط');
    await this.prisma.assessment.update({ where: { id }, data: { status: 'DRAFT', reviewNote: note } });
    await this.audit.log({ userId: user.id, action: 'ASSESSMENT_RETURNED', entity: 'Assessment', entityId: id, details: { note } });
    const t = a.teacherId ? await this.prisma.teacher.findUnique({ where: { id: a.teacherId }, select: { userId: true } }) : null;
    await this.notify.notify([t?.userId], { type: 'GRADES_RETURNED', title: 'أعيدت العلامات للمراجعة', body: `${a.title}: ${note}`, link: `/teacher/assessments/${id}` });
    return { message: 'تمت إعادة التقييم إلى الأستاذ للتعديل' };
  }

  /** إجراء إداري موثق: إعادة فتح علامات معتمدة مع سبب إلزامي يُحفظ في السجل */
  async reopen(user: AuthUser, id: string, reason: string) {
    const a = await this.load(id);
    if (a.status !== 'APPROVED') throw new BadRequestException('التقييم غير معتمد أصلاً');
    await this.scope.assertYearWritable(a.sectionSubject.section.yearId);
    const scores = await this.prisma.score.findMany({ where: { assessmentId: id } });
    await this.prisma.$transaction(async (tx) => {
      await tx.assessment.update({ where: { id }, data: { status: 'DRAFT', approvedAt: null, approvedById: null, reviewNote: `أعيد فتحه: ${reason}` } });
      await this.audit.log({
        userId: user.id,
        action: 'GRADES_REOPENED',
        entity: 'Assessment',
        entityId: id,
        details: { reason, snapshot: scores.map((s) => ({ studentId: s.studentId, value: s.value, absent: s.absent })) },
      }, tx);
    });
    const t = a.teacherId ? await this.prisma.teacher.findUnique({ where: { id: a.teacherId }, select: { userId: true } }) : null;
    await this.notify.notify([t?.userId], { type: 'GRADES_REOPENED', title: 'أعيد فتح علامات معتمدة للتعديل', body: `${a.title}: ${reason}`, link: `/teacher/assessments/${id}` });
    return { message: 'تمت إعادة فتح التقييم وتوثيق السبب. لن تظهر العلامات لأولياء الأمور حتى يُعاد اعتمادها' };
  }

  async history(user: AuthUser, id: string) {
    const a = await this.load(id);
    await this.scope.assertSectionSubjectAccess(user, a.sectionSubjectId, 'write');
    return this.prisma.auditLog.findMany({
      where: { entity: 'Assessment', entityId: id },
      include: { user: { select: { fullName: true, role: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** سجل علامات مادة في مستوى: الطلاب × التقييمات مع معدل الفصل */
  async gradebook(user: AuthUser, sectionSubjectId: string, termId?: string) {
    const ss = await this.scope.assertSectionSubjectAccess(user, sectionSubjectId, 'write');
    const term = termId ? await this.prisma.term.findUnique({ where: { id: termId } }) : null;
    const assessments = await this.prisma.assessment.findMany({
      where: { sectionSubjectId, ...(termId ? { termId } : {}) },
      include: { scores: true, term: { select: { name: true } } },
      orderBy: { date: 'asc' },
    });
    const results = await this.grading.sectionResults(ss.sectionId, { approvedOnly: false, sectionSubjectIds: [sectionSubjectId] });
    return {
      sectionSubject: ss,
      term,
      terms: results.terms,
      assessments: assessments.map((a) => ({ ...a, typeLabel: ASSESSMENT_TYPE_LABELS[a.type] })),
      students: results.results.map((r) => ({ id: r.studentId, fullName: r.fullName, studentNumber: r.studentNumber, terms: r.subjects[0]?.terms ?? {}, year: r.subjects[0]?.year ?? null })),
      passMark: results.passMark,
    };
  }

  /** علامات طالب: ولي الأمر يرى المعتمد فقط، والأستاذ يرى مواده فقط */
  async studentGrades(user: AuthUser, studentId: string, yearId?: string) {
    await this.scope.assertStudentAccess(user, studentId);
    const enr = await this.scope.studentEnrollment(studentId, yearId);
    if (!enr) return { enrollment: null, subjects: [], terms: [] };
    const approvedOnly = user.role === 'PARENT';
    let ssIds: string[] | undefined;
    if (user.role === 'TEACHER') {
      ssIds = (await this.scope.teacherSectionSubjectIds(user.teacherId!)).filter(Boolean);
      const sectionSS = await this.prisma.sectionSubject.findMany({ where: { sectionId: enr.sectionId, id: { in: ssIds } }, select: { id: true } });
      ssIds = sectionSS.map((s) => s.id);
    }
    const res = await this.grading.sectionResults(enr.sectionId, { approvedOnly, studentIds: [studentId], sectionSubjectIds: ssIds });
    const statuses: AssessmentStatus[] = approvedOnly ? ['APPROVED'] : ['DRAFT', 'SUBMITTED', 'APPROVED'];
    const assessments = await this.prisma.assessment.findMany({
      where: { sectionSubject: { sectionId: enr.sectionId, ...(ssIds ? { id: { in: ssIds } } : {}) }, status: { in: statuses } },
      include: { scores: { where: { studentId } }, sectionSubject: { include: { subject: true } }, term: { select: { id: true, name: true } } },
      orderBy: { date: 'asc' },
    });
    const rank = user.role === 'TEACHER' ? null : await this.grading.studentRank(enr.sectionId, studentId, approvedOnly);
    return {
      enrollment: enr,
      terms: res.terms,
      passMark: res.passMark,
      result: res.results[0] ?? null,
      rank,
      assessments: assessments.map((a) => ({
        id: a.id,
        title: a.title,
        type: a.type,
        typeLabel: ASSESSMENT_TYPE_LABELS[a.type],
        date: a.date,
        maxScore: a.maxScore,
        weight: a.weight,
        status: a.status,
        subject: a.sectionSubject.subject.name,
        sectionSubjectId: a.sectionSubjectId,
        term: a.term,
        score: a.scores[0] ? { value: a.scores[0].value, absent: a.scores[0].absent, comment: a.scores[0].comment } : null,
      })),
    };
  }
}

@ApiTags('العلامات والاختبارات')
@Controller()
export class AssessmentsController {
  constructor(private s: AssessmentsService) {}

  @Get('assessments') @RequirePermissions('assessments.view')
  list(@CurrentUser() u: AuthUser, @Query() q: ListQuery) { return this.s.list(u, q); }
  @Get('assessments/:id') @RequirePermissions('assessments.view')
  get(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.get(u, id); }
  @Post('assessments') @RequirePermissions('assessments.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: AssessmentDto) { return this.s.create(u, dto); }
  @Patch('assessments/:id') @RequirePermissions('assessments.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAssessmentDto) { return this.s.update(u, id, dto); }
  @Delete('assessments/:id') @RequirePermissions('assessments.manage')
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Put('assessments/:id/scores') @RequirePermissions('grades.enter')
  scores(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ScoresDto) { return this.s.saveScores(u, id, dto); }
  @Post('assessments/:id/submit') @HttpCode(200) @RequirePermissions('grades.enter')
  submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.submit(u, id); }
  @Post('assessments/:id/approve') @HttpCode(200) @RequirePermissions('grades.approve')
  approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.approve(u, id); }
  @Post('assessments/:id/return') @HttpCode(200) @RequirePermissions('grades.approve')
  ret(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: NoteDto) { return this.s.returnToTeacher(u, id, dto.note); }
  @Post('assessments/:id/reopen') @HttpCode(200) @RequirePermissions('grades.reopen')
  reopen(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) { return this.s.reopen(u, id, dto.reason); }
  @Get('assessments/:id/history') @RequirePermissions('assessments.view')
  history(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.history(u, id); }

  @Get('gradebook/:sectionSubjectId') @RequirePermissions('assessments.view')
  gradebook(@CurrentUser() u: AuthUser, @Param('sectionSubjectId', ParseUUIDPipe) id: string, @Query('termId') termId?: string) { return this.s.gradebook(u, id, termId); }

  @Get('grades/student/:studentId') @RequirePermissions('assessments.view')
  student(@CurrentUser() u: AuthUser, @Param('studentId', ParseUUIDPipe) id: string, @Query('yearId') yearId?: string) { return this.s.studentGrades(u, id, yearId); }
}

@Module({ controllers: [AssessmentsController], providers: [AssessmentsService, GradingService], exports: [GradingService] })
export class AssessmentsModule {}
