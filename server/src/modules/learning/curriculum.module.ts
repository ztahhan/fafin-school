import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { ActivityType, ContentStatus, CurriculumStatus, Difficulty, Prisma, QuestionPurpose, QuestionType, QuizKind, QuranTrackType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUrl, IsUUID, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly } from '../../common/utils';
import { FilesModule, FilesService, MEDIA_LIMIT } from '../files/files.module';
import { syncLevelsAndGroups } from '../../core/levels';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** قائمة نصوص قصيرة: تُحذف الأسطر الفارغة */
const Lines = () => Transform(({ value }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)).filter((v) => v !== '') : value));

class StageDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم المرحلة مطلوب' }) @MaxLength(80) name: string;
  @IsInt() @Min(2) @Max(25) minAge: number;
  @IsInt() @Min(2) @Max(25) maxAge: number;
  @IsOptional() @Trim() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(200, { each: true }) goals?: string[];
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class LevelDto {
  @IsUUID() stageId: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الصف مطلوب' }) @MaxLength(80) name: string;
  @IsInt() @Min(2) @Max(25) age: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** مفتوح للتسجيل ويظهر في الموقع */
  @IsOptional() @IsBoolean() isOpen?: boolean;
}
class CurriculumDto {
  @IsUUID() subjectId: string;
  @IsOptional() @IsUUID() narrationId?: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان المنهج مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) source?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
}
class UpdateCurriculumDto {
  @IsOptional() @Trim() @IsString() @IsNotEmpty({ message: 'عنوان المنهج مطلوب' }) @MaxLength(150) title?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) source?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
  @IsOptional() @IsEnum(CurriculumStatus) status?: CurriculumStatus;
}
class UnitDto {
  @IsUUID() curriculumId: string;
  @IsUUID() levelId: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(4) termNo: number;
  @IsOptional() @IsEnum(QuranTrackType) track?: QuranTrackType;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان الوحدة مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) description?: string;
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(20) @IsString({ each: true }) @MaxLength(300, { each: true }) objectives?: string[];
  @IsOptional() @IsBoolean() isVisible?: boolean;
}
class ActivityDto {
  @IsEnum(ActivityType) type: ActivityType;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان النشاط مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) instructions?: string;
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(12) @IsString({ each: true }) @MaxLength(200, { each: true }) items?: string[];
}
class QuestionDto {
  @IsOptional() @IsEnum(QuestionPurpose) purpose?: QuestionPurpose;
  @IsEnum(QuestionType) type: QuestionType;
  @Trim() @IsString() @IsNotEmpty({ message: 'نص السؤال مطلوب' }) @MaxLength(1000) prompt: string;
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(6) @IsString({ each: true }) @MaxLength(300, { each: true }) options?: string[];
  @Trim() @IsString() @IsNotEmpty({ message: 'حدد الإجابة الصحيحة لكل سؤال' }) @MaxLength(300) answer: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) explanation?: string;
  @IsOptional() @IsUUID() levelId?: string;
}
class LessonDto {
  @IsUUID() unitId: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الدرس مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) summary?: string;
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(300, { each: true }) objectives?: string[];
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(300, { each: true }) skills?: string[];
  @IsOptional() @Lines() @IsArray() @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(300, { each: true }) prerequisites?: string[];
  @IsOptional() @IsString() @MaxLength(30000) content?: string;
  @IsOptional() @Transform(({ value }) => (value === '' ? undefined : value)) @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'رابط الفيديو يجب أن يبدأ بـ https' }) @MaxLength(500) videoUrl?: string;
  @IsOptional() @IsEnum(Difficulty) difficulty?: Difficulty;
  @IsOptional() @IsInt() @Min(5, { message: 'المدة بين 5 و180 دقيقة' }) @Max(180, { message: 'المدة بين 5 و180 دقيقة' }) durationMinutes?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(500) masteryCriteria?: string;
  @IsOptional() @IsInt() @Min(50, { message: 'نسبة الإتقان بين 50 و100' }) @Max(100, { message: 'نسبة الإتقان بين 50 و100' }) masteryPercent?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) source?: string;
  @IsOptional() @IsBoolean() isVisible?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => ActivityDto) activities?: ActivityDto[];
  @IsOptional() @IsArray() @ArrayMaxSize(40) @ValidateNested({ each: true }) @Type(() => QuestionDto) questions?: QuestionDto[];
}
class QuizDto {
  @IsUUID() curriculumId: string;
  @IsOptional() @IsUUID() unitId?: string;
  @IsEnum(QuizKind) kind: QuizKind;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان الاختبار مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @IsInt() @Min(30) @Max(100) passPercent?: number;
  @IsArray() @ArrayMaxSize(120) @ValidateNested({ each: true }) @Type(() => QuestionDto) questions: QuestionDto[];
}
class StatusDto {
  @IsEnum(ContentStatus) status: ContentStatus;
  @IsOptional() @Trim() @IsString() @MaxLength(150) reviewerName?: string;
}
class VisibleDto {
  @IsBoolean() isVisible: boolean;
}
class ReorderDto {
  @IsIn(['stages', 'levels', 'curricula', 'units', 'lessons']) kind: 'stages' | 'levels' | 'curricula' | 'units' | 'lessons';
  @IsArray() @ArrayMaxSize(300) @IsUUID(undefined, { each: true }) ids: string[];
}
class ChallengeDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان التحدي مطلوب' }) @MaxLength(120) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsUUID() stageId?: string;
  @IsInt() @Min(1) @Max(30) targetLessons: number;
  @IsInt() @Min(0) @Max(200) points: number;
  @IsDateString({}, { message: 'تاريخ البداية غير صحيح' }) startsOn: string;
  @IsDateString({}, { message: 'تاريخ النهاية غير صحيح' }) endsOn: string;
}
class UnitsQuery {
  @IsUUID() curriculumId: string;
  @IsOptional() @IsUUID() levelId?: string;
}
class CodeDto extends StageDto {
  @Trim() @IsString() @Matches(/^[A-Z][A-Z0-9_]{1,30}$/, { message: 'رمز المرحلة بأحرف إنجليزية كبيرة' }) code: string;
}

export const QURAN_CODE = 'QURAN';
const byOrder = { order: 'asc' as const };

/** يتحقق من أن كل سؤال قابل للتصحيح قبل حفظه */
function questionRows(list: QuestionDto[], placement = false) {
  return list.map((q, order) => {
    const options = q.type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : q.type === 'CHOICE' ? (q.options ?? []) : [];
    if (q.type === 'CHOICE' && (options.length < 2 || new Set(options).size !== options.length)) throw new BadRequestException(`السؤال ${order + 1}: أضف خيارين مختلفين على الأقل`);
    if (q.type !== 'INPUT' && !options.includes(q.answer)) throw new BadRequestException(`السؤال ${order + 1}: الإجابة الصحيحة ليست ضمن الخيارات`);
    if (placement && !q.levelId) throw new BadRequestException(`السؤال ${order + 1}: حدد مستوى السؤال`);
    return { type: q.type, purpose: q.purpose ?? QuestionPurpose.ASSESSMENT, prompt: q.prompt, options, answer: q.answer, explanation: q.explanation || null, levelId: placement ? q.levelId : null, order };
  });
}

function activityRows(list: ActivityDto[]) {
  return list.map((a, order) => {
    const items = a.type === 'HANDS_ON' ? [] : (a.items ?? []);
    if (a.type !== 'HANDS_ON' && items.length < 2) throw new BadRequestException(`النشاط «${a.title}»: أضف عنصرين على الأقل`);
    if (a.type === 'MATCH' && items.some((i) => i.split('::').filter((x) => x.trim()).length !== 2)) throw new BadRequestException(`النشاط «${a.title}»: اكتب طرفي كل زوج`);
    return { type: a.type, title: a.title, instructions: a.instructions || null, items, order };
  });
}

@Injectable()
export class CurriculumService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private files: FilesService) {}

  private isManager(u: AuthUser) {
    return u.permissions.includes('curriculum.manage');
  }

  /** المعلم يضيف في مواده فقط */
  private async assertSubject(u: AuthUser, subjectId: string) {
    if (this.isManager(u)) return;
    if (u.role === 'TEACHER' && (await this.scope.teachesSubject(u.teacherId!, subjectId))) return;
    throw new ForbiddenException('يمكنك إضافة المحتوى في المواد التي تدرّسها فقط');
  }

  // ------------------------------------------------------------ القوائم

  async stages() {
    return this.prisma.ageStage.findMany({ orderBy: byOrder, include: { levels: { orderBy: byOrder } } });
  }

  async curricula(u: AuthUser) {
    const rows = await this.prisma.curriculum.findMany({
      where: this.isManager(u) ? {} : { status: { not: 'ARCHIVED' } },
      orderBy: [byOrder, { version: 'desc' }],
      include: {
        subject: { select: { id: true, name: true, code: true } },
        narration: { select: { id: true, name: true } },
        units: { select: { levelId: true, lessons: { select: { status: true } } } },
      },
    });
    const teaches = new Set<string>();
    if (u.role === 'TEACHER') for (const id of new Set(rows.map((r) => r.subjectId))) if (await this.scope.teachesSubject(u.teacherId!, id)) teaches.add(id);
    return rows.map(({ units, ...c }) => {
      const lessons = units.flatMap((x) => x.lessons);
      const count = (s: ContentStatus) => lessons.filter((l) => l.status === s).length;
      return { ...c, canEdit: this.isManager(u) || teaches.has(c.subjectId), units: units.length, levels: new Set(units.map((x) => x.levelId)).size, lessons: { total: lessons.length, draft: count('DRAFT'), review: count('REVIEW'), approved: count('APPROVED') } };
    });
  }

  async units(q: UnitsQuery) {
    return this.prisma.curriculumUnit.findMany({
      where: { curriculumId: q.curriculumId, levelId: q.levelId },
      orderBy: [{ level: byOrder }, { termNo: 'asc' }, byOrder],
      include: {
        lessons: { orderBy: byOrder, select: { id: true, title: true, summary: true, status: true, isVisible: true, difficulty: true, durationMinutes: true, order: true, _count: { select: { questions: true, activities: true, attachments: true } } } },
        quizzes: { orderBy: { createdAt: 'asc' }, select: { id: true, title: true, status: true, _count: { select: { questions: true } } } },
      },
    });
  }

  // ------------------------------------------------------------ المراحل والصفوف

  async createStage(u: AuthUser, d: CodeDto) {
    this.checkAges(d);
    const last = await this.prisma.ageStage.aggregate({ _max: { order: true } });
    const s = await this.prisma.ageStage.create({ data: { ...d, goals: d.goals ?? [], order: (last._max.order ?? 0) + 1 } });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_CREATE', entity: 'AgeStage', entityId: s.id, details: { name: s.name } });
    return s;
  }

  private checkAges(d: StageDto) {
    if (d.minAge > d.maxAge) throw new BadRequestException('أصغر عمر يجب ألا يتجاوز أكبر عمر');
  }

  async updateStage(u: AuthUser, id: string, d: StageDto) {
    this.checkAges(d);
    const s = await this.prisma.ageStage.update({ where: { id }, data: { ...d, goals: d.goals ?? undefined } });
    await this.prisma.$transaction(syncLevelsAndGroups);
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'AgeStage', entityId: id, details: { name: s.name } });
    return s;
  }

  async createLevel(u: AuthUser, d: LevelDto) {
    const last = await this.prisma.learningLevel.aggregate({ _max: { order: true } });
    const l = await this.prisma.$transaction(async (tx) => {
      const level = await tx.learningLevel.create({ data: { ...d, order: (last._max.order ?? 0) + 1 } });
      await syncLevelsAndGroups(tx);
      return level;
    });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_CREATE', entity: 'LearningLevel', entityId: l.id, details: { name: l.name } });
    return l;
  }

  async updateLevel(u: AuthUser, id: string, d: LevelDto) {
    const l = await this.prisma.$transaction(async (tx) => {
      const level = await tx.learningLevel.update({ where: { id }, data: d });
      await syncLevelsAndGroups(tx);
      return level;
    });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'LearningLevel', entityId: id, details: { name: l.name } });
    return l;
  }

  /** المرحلة أو الصف لا يُحذف ما دام مرتبطاً بمحتوى أو طلاب */
  async remove(u: AuthUser, entity: 'AgeStage' | 'LearningLevel' | 'CurriculumUnit' | 'Lesson' | 'Quiz' | 'WeeklyChallenge', id: string) {
    const p = this.prisma;
    if (entity === 'AgeStage') await p.ageStage.delete({ where: { id } });
    if (entity === 'LearningLevel') {
      const inUse = await p.section.count({ where: { gradeLevel: { learningLevelId: id }, OR: [{ enrollments: { some: {} } }, { attendance: { some: {} } }, { subjects: { some: { OR: [{ assessments: { some: {} } }, { homework: { some: {} } }] } } }] } });
      if (inUse) throw new ConflictException('في هذا الصف طلاب أو علامات أو حضور، فلا يمكن حذفه. أخفِه بدلاً من ذلك');
      await p.$transaction([
        p.section.deleteMany({ where: { gradeLevel: { learningLevelId: id } } }),
        p.gradeLevel.deleteMany({ where: { learningLevelId: id } }),
        p.learningLevel.delete({ where: { id } }),
      ]);
    }
    if (entity === 'WeeklyChallenge') await p.weeklyChallenge.delete({ where: { id } });
    if (entity === 'Quiz') await p.quiz.delete({ where: { id } });
    if (entity === 'CurriculumUnit' || entity === 'Lesson') {
      const used = await p.lessonProgress.count({ where: entity === 'Lesson' ? { lessonId: id } : { lesson: { unitId: id } } });
      if (used) throw new ConflictException('تعلّم طلاب من هذا المحتوى، فلا يمكن حذفه. أخفِه بدلاً من ذلك ليبقى سجلهم محفوظاً');
      if (entity === 'Lesson') await p.lesson.delete({ where: { id } });
      else await p.curriculumUnit.delete({ where: { id } });
    }
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_DELETE', entity, entityId: id });
    return { ok: true };
  }

  // ------------------------------------------------------------ المناهج وإصداراتها

  async createCurriculum(u: AuthUser, d: CurriculumDto) {
    const subject = await this.prisma.subject.findUnique({ where: { id: d.subjectId } });
    if (!subject) throw new NotFoundException('المادة غير موجودة');
    if ((subject.code === QURAN_CODE) !== !!d.narrationId) throw new BadRequestException(d.narrationId ? 'الرواية تُحدَّد لمنهج القرآن فقط' : 'حدد الرواية لمنهج القرآن');
    const [last, order] = await Promise.all([
      this.prisma.curriculum.aggregate({ where: { subjectId: d.subjectId, narrationId: d.narrationId ?? null }, _max: { version: true } }),
      this.prisma.curriculum.aggregate({ _max: { order: true } }),
    ]);
    const c = await this.prisma.curriculum.create({ data: { ...d, version: (last._max.version ?? 0) + 1, order: (order._max.order ?? 0) + 1 } });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_CREATE', entity: 'Curriculum', entityId: c.id, details: { title: c.title, version: c.version } });
    return c;
  }

  async updateCurriculum(u: AuthUser, id: string, d: UpdateCurriculumDto) {
    const c = await this.prisma.curriculum.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('المنهج غير موجود');
    await this.prisma.$transaction(async (tx) => {
      // إصدار واحد فعال لكل مادة ورواية؛ السابق يُؤرشف ويبقى سجل الطلاب فيه
      if (d.status === 'ACTIVE') await tx.curriculum.updateMany({ where: { subjectId: c.subjectId, narrationId: c.narrationId, status: 'ACTIVE', id: { not: id } }, data: { status: 'ARCHIVED' } });
      await tx.curriculum.update({ where: { id }, data: d });
      await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'Curriculum', entityId: id, details: { title: c.title, version: c.version, status: d.status } }, tx);
    });
    return { ok: true };
  }

  /** إصدار جديد: نسخة مسودة كاملة تُعدَّل دون أن يتأثر الإصدار الفعال */
  async cloneCurriculum(u: AuthUser, id: string) {
    const src = await this.prisma.curriculum.findUnique({
      where: { id },
      include: {
        units: { include: { lessons: { include: { activities: true, questions: true, attachments: { include: { blob: true } } } }, quizzes: { include: { questions: true } } } },
        quizzes: { where: { unitId: null }, include: { questions: true } },
      },
    });
    if (!src) throw new NotFoundException('المنهج غير موجود');
    const last = await this.prisma.curriculum.aggregate({ where: { subjectId: src.subjectId, narrationId: src.narrationId }, _max: { version: true } });
    const copyQ = (qs: (typeof src.quizzes)[number]['questions']) => ({
      create: qs.map(({ id: _i, lessonId: _l, quizId: _q, levelId, ...q }) => ({ ...q, ...(levelId ? { level: { connect: { id: levelId } } } : {}) })),
    });
    const copy = await this.prisma.$transaction(
      async (tx) => {
        const c = await tx.curriculum.create({
          data: { subjectId: src.subjectId, narrationId: src.narrationId, title: src.title, version: (last._max.version ?? 0) + 1, source: src.source, notes: src.notes, order: src.order },
        });
        for (const { id: _u, curriculumId: _c, lessons, quizzes, ...unit } of src.units) {
          const nu = await tx.curriculumUnit.create({ data: { ...unit, curriculumId: c.id } });
          for (const { id: _l, unitId: _un, activities, questions, attachments, createdAt: _ca, updatedAt: _ua, ...lesson } of lessons)
            await tx.lesson.create({
              data: {
                ...lesson,
                unitId: nu.id,
                activities: { create: activities.map(({ id: _a, lessonId: _al, ...a }) => a) },
                questions: copyQ(questions),
                attachments: { create: attachments.filter((a) => a.blob).map((a) => ({ originalName: a.originalName, storedName: `${randomUUID()}${extname(a.storedName)}`, mimeType: a.mimeType, size: a.size, uploadedById: a.uploadedById, blob: { create: { data: a.blob!.data } } })) },
              },
            });
          for (const z of quizzes) await tx.quiz.create({ data: { curriculumId: c.id, unitId: nu.id, kind: z.kind, title: z.title, passPercent: z.passPercent, status: z.status, questions: copyQ(z.questions) } });
        }
        for (const z of src.quizzes) await tx.quiz.create({ data: { curriculumId: c.id, kind: z.kind, title: z.title, passPercent: z.passPercent, status: z.status, questions: copyQ(z.questions) } });
        await this.audit.log({ userId: u.id, action: 'CURRICULUM_CREATE', entity: 'Curriculum', entityId: c.id, details: { title: c.title, version: c.version, from: src.version } }, tx);
        return c;
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    return copy;
  }

  async deleteCurriculum(u: AuthUser, id: string) {
    const c = await this.prisma.curriculum.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('المنهج غير موجود');
    if (c.status !== 'DRAFT') throw new ConflictException('يمكن حذف المسودات فقط. أرشِف المنهج بدلاً من ذلك');
    if (await this.prisma.lessonProgress.count({ where: { lesson: { unit: { curriculumId: id } } } })) throw new ConflictException('تعلّم طلاب من هذا المحتوى، فلا يمكن حذفه. أخفِه بدلاً من ذلك ليبقى سجلهم محفوظاً');
    await this.prisma.curriculum.delete({ where: { id } });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_DELETE', entity: 'Curriculum', entityId: id, details: { title: c.title, version: c.version } });
    return { ok: true };
  }

  // ------------------------------------------------------------ الوحدات

  async saveUnit(u: AuthUser, d: UnitDto, id?: string) {
    const c = await this.prisma.curriculum.findUnique({ where: { id: d.curriculumId } });
    if (!c) throw new NotFoundException('المنهج غير موجود');
    if (!!c.narrationId !== !!d.track) throw new BadRequestException(c.narrationId ? 'حدد محور الوحدة القرآنية' : 'المحور للمنهج القرآني فقط');
    const { curriculumId, ...data } = d;
    if (id) {
      const old = await this.prisma.curriculumUnit.findUnique({ where: { id } });
      if (!old || old.curriculumId !== curriculumId) throw new NotFoundException('الوحدة غير موجودة');
    }
    const last = await this.prisma.curriculumUnit.aggregate({ where: { curriculumId, levelId: d.levelId }, _max: { order: true } });
    const unit = id ? await this.prisma.curriculumUnit.update({ where: { id }, data }) : await this.prisma.curriculumUnit.create({ data: { ...data, curriculumId, objectives: d.objectives ?? [], order: (last._max.order ?? -1) + 1 } });
    await this.audit.log({ userId: u.id, action: id ? 'CURRICULUM_UPDATE' : 'CURRICULUM_CREATE', entity: 'CurriculumUnit', entityId: unit.id, details: { title: unit.title } });
    return unit;
  }

  // ------------------------------------------------------------ الدروس

  private lessonInclude = {
    unit: { include: { curriculum: { include: { subject: { select: { id: true, name: true, code: true } }, narration: { select: { id: true, name: true } } } }, level: { select: { id: true, name: true, order: true } } } },
    activities: { orderBy: byOrder },
    questions: { orderBy: byOrder },
    attachments: { orderBy: { createdAt: 'asc' }, select: { id: true, originalName: true, mimeType: true, size: true } },
    approvedBy: { select: { fullName: true } },
  } satisfies Prisma.LessonInclude;

  async lesson(u: AuthUser, id: string) {
    const l = await this.prisma.lesson.findUnique({ where: { id }, include: this.lessonInclude });
    if (!l) throw new NotFoundException('الدرس غير موجود');
    const teaches = this.isManager(u) || (await this.scope.teachesSubject(u.teacherId ?? '', l.unit.curriculum.subjectId));
    return { ...l, canEdit: this.isManager(u) || (teaches && l.status !== 'APPROVED'), problems: this.problems(l) };
  }

  /** ما ينقص الدرس حتى يصلح للاعتماد */
  private problems(l: { summary: string | null; objectives: string[]; content: string | null; masteryCriteria: string | null; questions: { purpose: QuestionPurpose }[]; activities: unknown[] }) {
    const out: string[] = [];
    if (!l.summary) out.push('الوصف المختصر');
    if (!l.objectives.length) out.push('الأهداف التعليمية');
    if (!l.content?.trim()) out.push('المحتوى التعليمي');
    if (!l.activities.length) out.push('نشاط واحد على الأقل');
    if (l.questions.filter((q) => q.purpose === 'ASSESSMENT').length < 3) out.push('ثلاثة أسئلة تقييم على الأقل');
    if (!l.masteryCriteria) out.push('معايير الإتقان');
    return out;
  }

  async saveLesson(u: AuthUser, d: LessonDto, id?: string) {
    const unit = await this.prisma.curriculumUnit.findUnique({ where: { id: d.unitId }, include: { curriculum: true } });
    if (!unit) throw new NotFoundException('الوحدة غير موجودة');
    await this.assertSubject(u, unit.curriculum.subjectId);
    const { unitId, activities, questions, isVisible, videoUrl, ...rest } = d;
    const acts = activities && activityRows(activities);
    const qs = questions && questionRows(questions);
    if (id) {
      const old = await this.prisma.lesson.findUnique({ where: { id }, include: { unit: { include: { curriculum: true } } } });
      if (!old) throw new NotFoundException('الدرس غير موجود');
      await this.assertSubject(u, old.unit.curriculum.subjectId);
      if (old.unit.curriculumId !== unit.curriculumId) throw new BadRequestException('لا يمكن نقل الدرس إلى منهج آخر');
      if (old.status === 'APPROVED' && !this.isManager(u)) throw new ForbiddenException('الدرس معتمد، ولا يعدّله إلا من يدير المناهج');
      await this.prisma.$transaction(async (tx) => {
        if (acts) {
          await tx.lessonActivity.deleteMany({ where: { lessonId: id } });
          await tx.lessonActivity.createMany({ data: acts.map((a) => ({ ...a, lessonId: id })) });
        }
        if (qs) {
          await tx.question.deleteMany({ where: { lessonId: id } });
          await tx.question.createMany({ data: qs.map((q) => ({ ...q, lessonId: id })) });
        }
        await tx.lesson.update({
          where: { id },
          // أي تعديل على درس معتمد يعيده إلى المراجعة: لا يصل الأهل إلى محتوى لم يُراجَع
          data: { ...rest, unitId, videoUrl: videoUrl ?? null, ...(this.isManager(u) && isVisible !== undefined ? { isVisible } : {}), ...(old.status === 'APPROVED' ? { status: 'REVIEW', approvedById: null, approvedAt: null, reviewerName: null } : {}) },
        });
        await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'Lesson', entityId: id, details: { title: d.title } }, tx);
      });
      return { id };
    }
    const last = await this.prisma.lesson.aggregate({ where: { unitId }, _max: { order: true } });
    const l = await this.prisma.lesson.create({
      data: { ...rest, unitId, videoUrl, objectives: d.objectives ?? [], skills: d.skills ?? [], prerequisites: d.prerequisites ?? [], order: (last._max.order ?? -1) + 1, activities: acts && { create: acts }, questions: qs && { createMany: { data: qs } } },
    });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_CREATE', entity: 'Lesson', entityId: l.id, details: { title: l.title } });
    return { id: l.id };
  }

  async setLessonStatus(u: AuthUser, id: string, d: StatusDto) {
    const l = await this.prisma.lesson.findUnique({ where: { id }, include: { questions: true, activities: true, unit: { include: { curriculum: true } } } });
    if (!l) throw new NotFoundException('الدرس غير موجود');
    await this.assertSubject(u, l.unit.curriculum.subjectId);
    if (!this.isManager(u) && (d.status === 'APPROVED' || l.status === 'APPROVED')) throw new ForbiddenException('اعتماد المحتوى لمن يدير المناهج فقط');
    if (d.status !== 'DRAFT') {
      const missing = this.problems(l);
      if (missing.length) throw new BadRequestException(`الدرس غير مكتمل. ينقصه: ${missing.join('، ')}`);
    }
    if (d.status === 'APPROVED' && l.unit.curriculum.narrationId && !d.reviewerName) throw new BadRequestException('اكتب اسم المختص في القراءات والتجويد الذي راجع الدرس');
    const approved = d.status === 'APPROVED';
    await this.prisma.lesson.update({ where: { id }, data: { status: d.status, reviewerName: approved ? d.reviewerName || null : null, approvedById: approved ? u.id : null, approvedAt: approved ? new Date() : null } });
    await this.audit.log({ userId: u.id, action: approved ? 'CURRICULUM_APPROVE' : 'CURRICULUM_UPDATE', entity: 'Lesson', entityId: id, details: { title: l.title, status: d.status, reviewerName: d.reviewerName } });
    return { ok: true };
  }

  /** اعتماد دروس الوحدة المكتملة واختباراتها دفعة واحدة. لا يشمل القرآن: كل درس فيه يُراجَع باسم مختص */
  async approveUnit(u: AuthUser, id: string) {
    const unit = await this.prisma.curriculumUnit.findUnique({ where: { id }, include: { curriculum: true, lessons: { where: { status: 'REVIEW' }, include: { questions: true, activities: true } } } });
    if (!unit) throw new NotFoundException('الوحدة غير موجودة');
    if (unit.curriculum.narrationId) throw new BadRequestException('دروس القرآن تُعتمد درساً درساً باسم المختص المراجع');
    const ready = unit.lessons.filter((l) => !this.problems(l).length).map((l) => l.id);
    const [lessons, quizzes] = await this.prisma.$transaction([
      this.prisma.lesson.updateMany({ where: { id: { in: ready } }, data: { status: 'APPROVED', approvedById: u.id, approvedAt: new Date() } }),
      this.prisma.quiz.updateMany({ where: { unitId: id, status: 'REVIEW' }, data: { status: 'APPROVED' } }),
    ]);
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_APPROVE', entity: 'CurriculumUnit', entityId: id, details: { title: unit.title, lessons: lessons.count, quizzes: quizzes.count } });
    return { lessons: lessons.count, quizzes: quizzes.count };
  }

  async setLessonVisible(u: AuthUser, id: string, isVisible: boolean) {
    await this.prisma.lesson.update({ where: { id }, data: { isVisible } });
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'Lesson', entityId: id, details: { isVisible } });
    return { ok: true };
  }

  private async editableLesson(u: AuthUser, id: string) {
    const l = await this.prisma.lesson.findUnique({ where: { id }, include: { unit: { include: { curriculum: true } } } });
    if (!l) throw new NotFoundException('الدرس غير موجود');
    await this.assertSubject(u, l.unit.curriculum.subjectId);
    if (l.status === 'APPROVED' && !this.isManager(u)) throw new ForbiddenException('الدرس معتمد، ولا يعدّله إلا من يدير المناهج');
    return l;
  }

  async addMedia(u: AuthUser, id: string, file: Express.Multer.File) {
    const l = await this.editableLesson(u, id);
    const a = await this.files.saveMedia(u, file, ['image', 'audio'], id);
    if (l.status === 'APPROVED') await this.prisma.lesson.update({ where: { id }, data: { status: 'REVIEW', approvedById: null, approvedAt: null, reviewerName: null } });
    return a;
  }

  async removeMedia(u: AuthUser, id: string, attachmentId: string) {
    await this.editableLesson(u, id);
    const { count } = await this.prisma.attachment.deleteMany({ where: { id: attachmentId, lessonId: id } });
    if (!count) throw new NotFoundException('الملف غير موجود');
    return { ok: true };
  }

  // ------------------------------------------------------------ الاختبارات

  async quizzes(curriculumId: string) {
    return this.prisma.quiz.findMany({ where: { curriculumId, kind: 'PLACEMENT' }, orderBy: { createdAt: 'asc' }, select: { id: true, title: true, kind: true, status: true, _count: { select: { questions: true } } } });
  }

  async quiz(u: AuthUser, id: string) {
    const q = await this.prisma.quiz.findUnique({ where: { id }, include: { questions: { orderBy: byOrder }, curriculum: { select: { id: true, title: true, subjectId: true, narrationId: true } }, unit: { select: { id: true, title: true } } } });
    if (!q) throw new NotFoundException('الاختبار غير موجود');
    const teaches = this.isManager(u) || (await this.scope.teachesSubject(u.teacherId ?? '', q.curriculum.subjectId));
    return { ...q, canEdit: this.isManager(u) || (teaches && q.status !== 'APPROVED') };
  }

  async saveQuiz(u: AuthUser, d: QuizDto, id?: string) {
    const c = await this.prisma.curriculum.findUnique({ where: { id: d.curriculumId } });
    if (!c) throw new NotFoundException('المنهج غير موجود');
    await this.assertSubject(u, c.subjectId);
    if ((d.kind === 'UNIT') !== !!d.unitId) throw new BadRequestException('اختبار الوحدة يرتبط بوحدة، واختبار تحديد المستوى يرتبط بالمنهج كله');
    if (d.unitId && !(await this.prisma.curriculumUnit.count({ where: { id: d.unitId, curriculumId: d.curriculumId } }))) throw new NotFoundException('الوحدة غير موجودة');
    const rows = questionRows(d.questions, d.kind === 'PLACEMENT');
    if (id) {
      const old = await this.prisma.quiz.findUnique({ where: { id } });
      if (!old || old.curriculumId !== d.curriculumId || old.kind !== d.kind) throw new NotFoundException('الاختبار غير موجود');
      if (old.status === 'APPROVED' && !this.isManager(u)) throw new ForbiddenException('الاختبار معتمد، ولا يعدّله إلا من يدير المناهج');
      await this.prisma.$transaction([
        this.prisma.question.deleteMany({ where: { quizId: id } }),
        this.prisma.question.createMany({ data: rows.map((q) => ({ ...q, quizId: id })) }),
        this.prisma.quiz.update({ where: { id }, data: { title: d.title, passPercent: d.passPercent, status: old.status === 'APPROVED' ? 'REVIEW' : undefined } }),
      ]);
    } else {
      const q = await this.prisma.quiz.create({ data: { curriculumId: d.curriculumId, unitId: d.unitId, kind: d.kind, title: d.title, passPercent: d.passPercent, questions: { createMany: { data: rows } } } });
      id = q.id;
    }
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'Quiz', entityId: id, details: { title: d.title } });
    return { id };
  }

  async setQuizStatus(u: AuthUser, id: string, d: StatusDto) {
    const q = await this.prisma.quiz.findUnique({ where: { id }, include: { curriculum: true, _count: { select: { questions: true } } } });
    if (!q) throw new NotFoundException('الاختبار غير موجود');
    await this.assertSubject(u, q.curriculum.subjectId);
    if (!this.isManager(u) && (d.status === 'APPROVED' || q.status === 'APPROVED')) throw new ForbiddenException('اعتماد المحتوى لمن يدير المناهج فقط');
    if (d.status !== 'DRAFT' && q._count.questions < 3) throw new BadRequestException('أضف ثلاثة أسئلة على الأقل');
    if (d.status === 'APPROVED' && q.curriculum.narrationId && !d.reviewerName) throw new BadRequestException('اكتب اسم المختص في القراءات والتجويد الذي راجع الاختبار');
    await this.prisma.quiz.update({ where: { id }, data: { status: d.status } });
    await this.audit.log({ userId: u.id, action: d.status === 'APPROVED' ? 'CURRICULUM_APPROVE' : 'CURRICULUM_UPDATE', entity: 'Quiz', entityId: id, details: { title: q.title, status: d.status, reviewerName: d.reviewerName } });
    return { ok: true };
  }

  // ------------------------------------------------------------ الترتيب والتحديات

  async reorder(u: AuthUser, d: ReorderDto) {
    const p = this.prisma;
    if (d.kind === 'levels') {
      // الترتيب فريد: مرور مؤقت بقيم سالبة لتجنب التعارض. يجب إرسال كل الصفوف
      if (new Set(d.ids).size !== (await p.learningLevel.count())) throw new BadRequestException('أرسل جميع الصفوف بترتيبها الجديد');
      await p.$transaction([
        ...d.ids.map((id, i) => p.learningLevel.update({ where: { id }, data: { order: -(i + 1) } })),
        ...d.ids.map((id, i) => p.learningLevel.update({ where: { id }, data: { order: i + 1 } })),
      ]);
      await p.$transaction(syncLevelsAndGroups);
    } else {
      await p.$transaction(
        d.ids.map((id, order) => {
          const args = { where: { id }, data: { order } };
          return (d.kind === 'stages' ? p.ageStage.update(args) : d.kind === 'curricula' ? p.curriculum.update(args) : d.kind === 'units' ? p.curriculumUnit.update(args) : p.lesson.update(args)) as Prisma.PrismaPromise<unknown>;
        }),
      );
    }
    await this.audit.log({ userId: u.id, action: 'CURRICULUM_UPDATE', entity: 'Curriculum', details: { reorder: d.kind, count: d.ids.length } });
    return { ok: true };
  }

  challenges() {
    return this.prisma.weeklyChallenge.findMany({ orderBy: { startsOn: 'desc' }, take: 50, include: { stage: { select: { id: true, name: true } } } });
  }

  async saveChallenge(u: AuthUser, d: ChallengeDto, id?: string) {
    const data = { ...d, stageId: d.stageId ?? null, startsOn: toDateOnly(d.startsOn), endsOn: toDateOnly(d.endsOn) };
    if (data.endsOn < data.startsOn) throw new BadRequestException('تاريخ النهاية قبل تاريخ البداية');
    const c = id ? await this.prisma.weeklyChallenge.update({ where: { id }, data }) : await this.prisma.weeklyChallenge.create({ data });
    await this.audit.log({ userId: u.id, action: id ? 'CURRICULUM_UPDATE' : 'CURRICULUM_CREATE', entity: 'WeeklyChallenge', entityId: c.id, details: { title: c.title } });
    return c;
  }
}

@ApiTags('المناهج')
@Controller('curriculum')
export class CurriculumController {
  constructor(private s: CurriculumService) {}

  @Get('stages') @RequirePermissions('learning.view') stages() { return this.s.stages(); }
  @Post('stages') @RequirePermissions('curriculum.manage') createStage(@CurrentUser() u: AuthUser, @Body() d: CodeDto) { return this.s.createStage(u, d); }
  @Patch('stages/:id') @RequirePermissions('curriculum.manage') updateStage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: StageDto) { return this.s.updateStage(u, id, d); }
  @Delete('stages/:id') @RequirePermissions('curriculum.manage') delStage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'AgeStage', id); }
  @Post('levels') @RequirePermissions('curriculum.manage') createLevel(@CurrentUser() u: AuthUser, @Body() d: LevelDto) { return this.s.createLevel(u, d); }
  @Patch('levels/:id') @RequirePermissions('curriculum.manage') updateLevel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: LevelDto) { return this.s.updateLevel(u, id, d); }
  @Delete('levels/:id') @RequirePermissions('curriculum.manage') delLevel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'LearningLevel', id); }
  @Post('reorder') @RequirePermissions('curriculum.manage') reorder(@CurrentUser() u: AuthUser, @Body() d: ReorderDto) { return this.s.reorder(u, d); }

  @Get('curricula') @RequirePermissions('curriculum.contribute') curricula(@CurrentUser() u: AuthUser) { return this.s.curricula(u); }
  @Post('curricula') @RequirePermissions('curriculum.manage') createCurriculum(@CurrentUser() u: AuthUser, @Body() d: CurriculumDto) { return this.s.createCurriculum(u, d); }
  @Patch('curricula/:id') @RequirePermissions('curriculum.manage') updateCurriculum(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: UpdateCurriculumDto) { return this.s.updateCurriculum(u, id, d); }
  @Post('curricula/:id/clone') @RequirePermissions('curriculum.manage') clone(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.cloneCurriculum(u, id); }
  @Delete('curricula/:id') @RequirePermissions('curriculum.manage') delCurriculum(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteCurriculum(u, id); }
  @Get('curricula/:id/quizzes') @RequirePermissions('curriculum.contribute') quizzes(@Param('id', ParseUUIDPipe) id: string) { return this.s.quizzes(id); }

  @Get('units') @RequirePermissions('curriculum.contribute') units(@Query() q: UnitsQuery) { return this.s.units(q); }
  @Post('units') @RequirePermissions('curriculum.manage') createUnit(@CurrentUser() u: AuthUser, @Body() d: UnitDto) { return this.s.saveUnit(u, d); }
  @Put('units/:id') @RequirePermissions('curriculum.manage') updateUnit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: UnitDto) { return this.s.saveUnit(u, d, id); }
  @Post('units/:id/approve') @RequirePermissions('curriculum.manage') approveUnit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.approveUnit(u, id); }
  @Delete('units/:id') @RequirePermissions('curriculum.manage') delUnit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'CurriculumUnit', id); }

  @Get('lessons/:id') @RequirePermissions('curriculum.contribute') lesson(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.lesson(u, id); }
  @Post('lessons') @RequirePermissions('curriculum.contribute') createLesson(@CurrentUser() u: AuthUser, @Body() d: LessonDto) { return this.s.saveLesson(u, d); }
  @Put('lessons/:id') @RequirePermissions('curriculum.contribute') updateLesson(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: LessonDto) { return this.s.saveLesson(u, d, id); }
  @Post('lessons/:id/status') @RequirePermissions('curriculum.contribute') lessonStatus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: StatusDto) { return this.s.setLessonStatus(u, id, d); }
  @Patch('lessons/:id/visible') @RequirePermissions('curriculum.manage') lessonVisible(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: VisibleDto) { return this.s.setLessonVisible(u, id, d.isVisible); }
  @Post('lessons/:id/media') @RequirePermissions('curriculum.contribute') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT)) addMedia(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() file: Express.Multer.File) { return this.s.addMedia(u, id, file); }
  @Delete('lessons/:id/media/:fileId') @RequirePermissions('curriculum.contribute') delMedia(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string) { return this.s.removeMedia(u, id, fileId); }
  @Delete('lessons/:id') @RequirePermissions('curriculum.manage') delLesson(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'Lesson', id); }

  @Get('quizzes/:id') @RequirePermissions('curriculum.contribute') quiz(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.quiz(u, id); }
  @Post('quizzes') @RequirePermissions('curriculum.contribute') createQuiz(@CurrentUser() u: AuthUser, @Body() d: QuizDto) { return this.s.saveQuiz(u, d); }
  @Put('quizzes/:id') @RequirePermissions('curriculum.contribute') updateQuiz(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: QuizDto) { return this.s.saveQuiz(u, d, id); }
  @Post('quizzes/:id/status') @RequirePermissions('curriculum.contribute') quizStatus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: StatusDto) { return this.s.setQuizStatus(u, id, d); }
  @Delete('quizzes/:id') @RequirePermissions('curriculum.manage') delQuiz(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'Quiz', id); }

  @Get('challenges') @RequirePermissions('curriculum.manage') challenges() { return this.s.challenges(); }
  @Post('challenges') @RequirePermissions('curriculum.manage') createChallenge(@CurrentUser() u: AuthUser, @Body() d: ChallengeDto) { return this.s.saveChallenge(u, d); }
  @Put('challenges/:id') @RequirePermissions('curriculum.manage') updateChallenge(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ChallengeDto) { return this.s.saveChallenge(u, d, id); }
  @Delete('challenges/:id') @RequirePermissions('curriculum.manage') delChallenge(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, 'WeeklyChallenge', id); }
}

@Module({ imports: [FilesModule], controllers: [CurriculumController], providers: [CurriculumService] })
export class CurriculumModule {}
