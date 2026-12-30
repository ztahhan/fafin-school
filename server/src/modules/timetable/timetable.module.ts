import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, HttpCode } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { DAY_NAMES } from '../../common/utils';
import { groupName } from '../../core/levels';
import { ScheduleService } from '../schedule/schedule.service';

class EntryDto {
  @IsUUID() sectionSubjectId: string;
  @IsUUID() teacherId: string;
  @IsInt() @Min(0) @Max(6) day: number;
  @IsInt() @Min(1) @Max(12) periodNo: number;
  @IsOptional() @IsString() @MaxLength(30) room?: string;
}

class GenerateDto {
  /** بلا apply: معاينة فقط */
  @IsOptional() @IsBoolean() apply?: boolean;
}

const entryInclude = {
  sectionSubject: { include: { subject: true } },
  teacher: { include: { user: { select: { fullName: true } } } },
  section: { include: { gradeLevel: true } },
} as const;

@Injectable()
export class TimetableService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private schedule: ScheduleService) {}

  private async meta() {
    const [settings, periods] = await Promise.all([
      this.prisma.schoolSettings.findUnique({ where: { id: 1 } }),
      this.prisma.periodSlot.findMany({ orderBy: { number: 'asc' } }),
    ]);
    const workDays = settings?.workDays ?? [0, 1, 2, 3, 4];
    return { days: workDays.map((d) => ({ day: d, name: DAY_NAMES[d] })), periods };
  }

  async forSection(user: AuthUser, sectionId: string) {
    const section = await this.scope.assertSectionAccess(user, sectionId);
    const [entries, subjects, meta] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { sectionId }, include: entryInclude }),
      this.prisma.sectionSubject.findMany({
        where: { sectionId },
        include: { subject: true, assignments: { include: { teacher: { include: { user: { select: { fullName: true } } } } } }, _count: { select: { timetable: true } } },
      }),
      this.meta(),
    ]);
    return { section, entries, subjects, ...meta };
  }

  async forTeacher(teacherId: string, yearId?: string) {
    const yid = await this.scope.resolveYearId(yearId);
    const [entries, meta, teacher] = await Promise.all([
      this.prisma.timetableEntry.findMany({ where: { teacherId, yearId: yid }, include: entryInclude }),
      this.meta(),
      this.prisma.teacher.findUnique({ where: { id: teacherId }, include: { user: { select: { fullName: true } } } }),
    ]);
    if (!teacher) throw new NotFoundException('الأستاذ غير موجود');
    return { teacher, entries, ...meta };
  }

  async mine(user: AuthUser, studentId?: string) {
    if (user.role === 'TEACHER') return this.forTeacher(user.teacherId!);
    if (user.role === 'PARENT') {
      if (!studentId) throw new BadRequestException('يرجى اختيار الابن');
      await this.scope.assertStudentAccess(user, studentId);
      const enr = await this.scope.studentEnrollment(studentId);
      if (!enr) return { entries: [], ...(await this.meta()) };
      return this.forSection(user, enr.sectionId);
    }
    throw new ForbiddenException(NO_ACCESS);
  }

  async create(actor: AuthUser, dto: EntryDto) {
    const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId }, include: { section: { include: { gradeLevel: true } }, subject: true } });
    if (!ss) throw new NotFoundException('المادة غير موجودة في الصف');
    await this.scope.assertYearWritable(ss.section.yearId);
    const assigned = await this.prisma.teachingAssignment.findUnique({ where: { teacherId_sectionSubjectId: { teacherId: dto.teacherId, sectionSubjectId: ss.id } } });
    if (!assigned) throw new BadRequestException('الأستاذ غير مسند لهذه المادة في هذا الصف. أسنده أولاً من صفحة توزيع الأساتذة');
    const { days, periods } = await this.meta();
    if (!days.some((d) => d.day === dto.day)) throw new BadRequestException('اليوم المختار ليس من أيام الدوام');
    if (!periods.some((p) => p.number === dto.periodNo)) throw new BadRequestException('رقم الحصة غير معرّف في جدول الحصص');

    // التحقق من التعارضات برسائل واضحة (مع وجود قيود فريدة في قاعدة البيانات كضمان إضافي)
    const sectionClash = await this.prisma.timetableEntry.findUnique({
      where: { sectionId_day_periodNo: { sectionId: ss.sectionId, day: dto.day, periodNo: dto.periodNo } },
      include: { sectionSubject: { include: { subject: true } } },
    });
    if (sectionClash) {
      throw new ConflictException(`تعارض: للصف حصة ${sectionClash.sectionSubject.subject.name} يوم ${DAY_NAMES[dto.day]} الحصة ${dto.periodNo}`);
    }
    const teacherClash = await this.prisma.timetableEntry.findUnique({
      where: { teacherId_yearId_day_periodNo: { teacherId: dto.teacherId, yearId: ss.section.yearId, day: dto.day, periodNo: dto.periodNo } },
      include: { section: { include: { gradeLevel: true } } },
    });
    if (teacherClash) {
      throw new ConflictException(`تعارض: الأستاذ لديه حصة في ${groupName(teacherClash.section)} في الوقت نفسه`);
    }
    const e = await this.schedule.locked(async (tx) => {
      await this.schedule.assertWeeklySlotFree({ teacherId: dto.teacherId, sectionId: ss.sectionId, day: dto.day, periodNo: dto.periodNo }, tx);
      return tx.timetableEntry.create({
        data: { yearId: ss.section.yearId, sectionId: ss.sectionId, sectionSubjectId: ss.id, teacherId: dto.teacherId, day: dto.day, periodNo: dto.periodNo, room: dto.room ?? ss.section.room },
        include: entryInclude,
      });
    });
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'TIMETABLE_ENTRY_CREATED', entity: 'TimetableEntry', entityId: e.id, details: { ...dto } });
    return e;
  }

  /**
   * يكمل جدول الشعبة من خطتها: يوزّع الحصص الناقصة على أيامها ابتداءً من وقت بدايتها، بلا تعارض للمعلم أو للشعبة.
   * لا يغيّر حصة موضوعة. بلا apply يعيد المقترح وحده
   */
  async generate(actor: AuthUser, sectionId: string, apply = false) {
    const s = await this.prisma.section.findUnique({ where: { id: sectionId }, include: { gradeLevel: true, subjects: { include: { subject: true, timetable: true, assignments: { include: { teacher: { include: { user: { select: { fullName: true } } } } } } } } } });
    if (!s) throw new NotFoundException('الشعبة غير موجودة');
    await this.scope.assertYearWritable(s.yearId);
    const { days, periods } = await this.meta();
    const slots = periods.filter((p) => (!s.startTime || p.startTime >= s.startTime) && (s.shift !== 'MORNING' || p.startTime < '14:00') && (s.shift !== 'EVENING' || p.startTime >= '14:00'));
    const open = (s.weekdays.length ? days.filter((d) => s.weekdays.includes(d.day)) : days).map((d) => d.day);
    const problems: string[] = [], placed: { day: number; periodNo: number; subject: string; teacher: string; sectionSubjectId: string; teacherId: string }[] = [];
    if (!slots.length) problems.push('لا أوقات حصص في فترة هذه الشعبة. أضفها من الإعدادات');
    if (!open.length) problems.push('أيام الشعبة ليست من أيام الدوام');
    const time = new Map(periods.map((p) => [p.number, p])), cross = (a: number, b: number) => { const x = time.get(a), y = time.get(b); return !!x && !!y && x.startTime < y.endTime && x.endTime > y.startTime; };
    const teacherIds = [...new Set(s.subjects.flatMap((x) => x.assignments.map((a) => a.teacherId)))];
    const busy = (await this.prisma.timetableEntry.findMany({ where: { yearId: s.yearId, OR: [{ sectionId }, { teacherId: { in: teacherIds } }] } })).map((e) => ({ day: e.day, periodNo: e.periodNo, sectionId: e.sectionId, teacherId: e.teacherId, sectionSubjectId: e.sectionSubjectId }));
    const needs = s.subjects.map((x) => ({ x, left: Math.max(0, x.weeklyPeriods - x.timetable.length), teacher: x.assignments.map((a) => a.teacher).sort((a, b) => busy.filter((e) => e.teacherId === a.id).length - busy.filter((e) => e.teacherId === b.id).length)[0] }));
    for (const n of needs) if (n.left && !n.teacher) problems.push(`${n.x.subject.name}: لا معلم مسنداً`);
    const queue = needs.filter((n) => n.left && n.teacher);
    while (slots.length && open.length && queue.some((n) => n.left)) {
      // المادة التي بقي لها أكثر تُوضع أولاً، فتتوزع على الأسبوع
      const n = queue.reduce((a, b) => (b.left > a.left ? b : a)), t = n.teacher;
      let best: { day: number; periodNo: number; cost: number } | null = null;
      for (const day of open) {
        const today = busy.filter((e) => e.sectionId === sectionId && e.day === day), same = today.filter((e) => e.sectionSubjectId === n.x.id).length;
        for (const [i, p] of slots.entries()) {
          if (busy.some((e) => e.day === day && (e.sectionId === sectionId || e.teacherId === t.id) && cross(e.periodNo, p.number))) continue;
          const cost = same * 1000 + today.length * 20 + i;
          if (best && best.cost <= cost) continue;
          if (await this.schedule.assertWeeklySlotFree({ teacherId: t.id, sectionId, day, periodNo: p.number }).then(() => false, () => true)) continue;
          best = { day, periodNo: p.number, cost };
        }
      }
      if (!best) { problems.push(`${n.x.subject.name}: لا وقت خالياً للحصص الباقية وعددها ${n.left}`); n.left = 0; continue; }
      n.left--;
      busy.push({ day: best.day, periodNo: best.periodNo, sectionId, teacherId: t.id, sectionSubjectId: n.x.id });
      placed.push({ day: best.day, periodNo: best.periodNo, subject: n.x.subject.name, teacher: t.user.fullName, sectionSubjectId: n.x.id, teacherId: t.id });
    }
    if (apply && placed.length) {
      await this.schedule.locked((tx) => tx.timetableEntry.createMany({ data: placed.map((p) => ({ yearId: s.yearId, sectionId, sectionSubjectId: p.sectionSubjectId, teacherId: p.teacherId, day: p.day, periodNo: p.periodNo, room: s.room })) }));
      this.schedule.touch();
      await this.audit.log({ userId: actor.id, action: 'TIMETABLE_GENERATED', entity: 'Section', entityId: sectionId, details: { section: groupName(s), count: placed.length } });
    }
    return { placed: placed.sort((a, b) => a.day - b.day || a.periodNo - b.periodNo), problems, applied: apply && placed.length > 0 };
  }

  async remove(actor: AuthUser, id: string) {
    const e = await this.prisma.timetableEntry.findUnique({ where: { id } });
    if (!e) throw new NotFoundException('الحصة غير موجودة');
    await this.scope.assertYearWritable(e.yearId);
    await this.prisma.timetableEntry.delete({ where: { id } });
    this.schedule.touch();
    await this.audit.log({ userId: actor.id, action: 'TIMETABLE_ENTRY_DELETED', entity: 'TimetableEntry', entityId: id, details: { sectionId: e.sectionId, day: e.day, periodNo: e.periodNo } });
    return { message: 'تم حذف الحصة من الجدول' };
  }
}

@ApiTags('الجدول الدراسي')
@Controller('timetable')
export class TimetableController {
  constructor(private s: TimetableService) {}

  @Get('my') @RequirePermissions('timetable.view')
  mine(@CurrentUser() u: AuthUser, @Query('studentId') studentId?: string) { return this.s.mine(u, studentId); }

  @Get('section/:id') @RequirePermissions('timetable.view')
  section(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.forSection(u, id); }

  @Get('teacher/:id') @RequirePermissions('timetable.manage')
  teacher(@Param('id', ParseUUIDPipe) id: string, @Query('yearId') yearId?: string) { return this.s.forTeacher(id, yearId); }

  @Post('section/:id/generate') @HttpCode(200) @RequirePermissions('timetable.manage')
  generate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: GenerateDto) { return this.s.generate(u, id, dto.apply); }

  @Post() @RequirePermissions('timetable.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: EntryDto) { return this.s.create(u, dto); }

  @Delete(':id') @RequirePermissions('timetable.manage')
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@Module({ controllers: [TimetableController], providers: [TimetableService] })
export class TimetableModule {}
