import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AttendanceStatus, Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { FREE_PERIOD, ScheduleService } from '../schedule/schedule.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { localTime, schoolTz } from '../../common/timezone';
import { attended, toDateOnly, today } from '../../common/utils';
import { CreditsService } from '../credits/credits.service';

class SheetQuery {
  @IsUUID() sectionId: string;
  @IsDateString() date: string;
  /** 1–12 للحصص الأسبوعية، ومن 101 للحصص بوقت حر */
  @Type(() => Number) @IsInt() @Min(1) @Max(9999) periodNo: number;
}
class RecordItem {
  @IsUUID() studentId: string;
  @IsEnum(AttendanceStatus) status: AttendanceStatus;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
  /** الداخل إلى زوم الذي ربطه المعلم بهذا الطالب. فارغ: لا أحد */
  @IsOptional() @IsString() @MaxLength(200) zoomKey?: string;
}
class SheetDto {
  @IsUUID() sectionId: string;
  @IsDateString() date: string;
  @IsInt() @Min(1) @Max(9999) periodNo: number;
  @IsOptional() @IsUUID() sectionSubjectId?: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => RecordItem) records: RecordItem[];
  /** سبب تصحيح حضور محفوظ */
  @IsOptional() @IsString() @MaxLength(300) reason?: string;
}
class ChangesQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}
class RangeQuery {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsUUID() sectionId?: string;
}

export const ATTENDANCE_LABELS: Record<AttendanceStatus, string> = { PRESENT: 'حاضر', ABSENT: 'غائب', LATE: 'متأخر', EXCUSED: 'غياب مبرر', LEFT_EARLY: 'خرج مبكراً', REVIEW: 'يحتاج إلى مراجعة' };
const NOTICES: Partial<Record<AttendanceStatus, string>> = { ABSENT: 'تسجيل غياب', LATE: 'تسجيل تأخر', LEFT_EARLY: 'خروج مبكر من الحصة' };
const plain = (s: string) => s.normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim().toLowerCase();

@Injectable()
export class AttendanceService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService, private schedule: ScheduleService, private credits: CreditsService) {}

  /** معلم الصف، أو معلم هذه الحصة بعينها (البديل) */
  private async assertCanRecord(user: AuthUser, sectionId: string, date: Date, periodNo: number) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    if (user.role === 'TEACHER' && (await this.prisma.scheduledLesson.count({ where: { sectionId, date, periodNo, status: 'SCHEDULED', teacherId: user.teacherId! } }))) return this.prisma.section.findUniqueOrThrow({ where: { id: sectionId }, include: { gradeLevel: true } });
    return this.scope.assertSectionAccess(user, sectionId);
  }

  /** من دخل اجتماع الحصة ومتى. دليل مساعد: لا يغيّر حالة أحد وحده */
  private async zoomActivity(at: { sectionId: string; date: Date; periodNo: number }) {
    const own = await this.prisma.lessonMeeting.findFirst({ where: { lesson: { ...at, status: 'SCHEDULED' } }, select: { attendance: true } });
    const rows = [
      ...(await this.prisma.zoomParticipant.findMany({ where: { meeting: { lesson: { ...at, status: 'SCHEDULED' } } }, orderBy: { joinedAt: 'asc' } })),
      ...((own?.attendance ?? []) as unknown as { key: string; name: string; joinedAt: string; leftAt: string | null }[]).map((x) => ({ ...x, joinedAt: new Date(x.joinedAt), leftAt: x.leftAt ? new Date(x.leftAt) : null })).sort((a, b) => +a.joinedAt - +b.joinedAt),
    ];
    const map = new Map<string, { key: string; name: string; firstJoinAt: Date; lastLeaveAt: Date | null; minutes: number; sessions: number }>();
    for (const r of rows) {
      const x = map.get(r.key) ?? { key: r.key, name: r.name, firstJoinAt: r.joinedAt, lastLeaveAt: null, minutes: 0, sessions: 0 };
      x.sessions++;
      if (r.leftAt) { x.minutes += (+r.leftAt - +r.joinedAt) / 60_000; if (!x.lastLeaveAt || r.leftAt > x.lastLeaveAt) x.lastLeaveAt = r.leftAt; }
      map.set(r.key, x);
    }
    return [...map.values()].map((x) => ({ ...x, minutes: Math.round(x.minutes) }));
  }

  /** حصة بوقت حر: حضورها لمعلمها والإدارة، ولطلابها وحدهم */
  private async freeLesson(user: AuthUser, sectionId: string, date: Date, periodNo: number) {
    if (periodNo < FREE_PERIOD) return null;
    const l = await this.prisma.scheduledLesson.findFirst({ where: { sectionId, date, periodNo }, include: { students: true } });
    if (!l) throw new NotFoundException('الحصة غير موجودة');
    await this.scope.assertLessonAccess(user, l);
    return l;
  }
  /** وقت بداية الحصص بوقت حر، فلا يظهر رقمها الداخلي للمستخدم */
  private async starts(rows: { sectionId: string; date: Date; periodNo: number }[]) {
    const free = rows.filter((r) => r.periodNo >= FREE_PERIOD);
    const lessons = free.length ? await this.prisma.scheduledLesson.findMany({ where: { OR: free.map(({ sectionId, date, periodNo }) => ({ sectionId, date, periodNo })) }, select: { sectionId: true, date: true, periodNo: true, startsAt: true } }) : [];
    const map = new Map(lessons.map((l) => [`${l.sectionId}|${+l.date}|${l.periodNo}`, l.startsAt]));
    return (r: { sectionId: string; date: Date; periodNo: number }) => map.get(`${r.sectionId}|${+r.date}|${r.periodNo}`) ?? null;
  }

  async sheet(user: AuthUser, q: SheetQuery) {
    const date = toDateOnly(q.date);
    const section = await this.assertCanRecord(user, q.sectionId, date, q.periodNo);
    const free = await this.freeLesson(user, q.sectionId, date, q.periodNo), only = free && free.kind !== 'CLASS' ? free.students.map((x) => x.studentId) : undefined;
    const [zoom, session, enrollments, entry] = await Promise.all([
      this.zoomActivity({ sectionId: q.sectionId, date, periodNo: q.periodNo }),
      this.prisma.attendanceSession.findUnique({
        where: { sectionId_date_periodNo: { sectionId: q.sectionId, date, periodNo: q.periodNo } },
        include: { records: { include: { changes: { orderBy: { createdAt: 'desc' } } } }, takenBy: { select: { fullName: true } }, sectionSubject: { include: { subject: true } } },
      }),
      this.prisma.enrollment.findMany({
        where: { sectionId: q.sectionId, studentId: only && { in: only }, student: { status: 'ACTIVE' } },
        include: { student: { select: { id: true, fullName: true, studentNumber: true } } },
        orderBy: { student: { fullName: 'asc' } },
      }),
      this.schedule.lessonAt(q.sectionId, date, q.periodNo),
    ]);
    // الاسم المطابق تماماً يُقترح، وما سواه يختاره المعلم
    const match = (name: string) => { const same = zoom.filter((z) => plain(z.name) === plain(name)); return same.length === 1 ? same[0].key : null; };
    return {
      section,
      session: session && { ...session, records: undefined },
      timetableEntry: entry,
      startsAt: free?.startsAt ?? null,
      zoom,
      students: enrollments.map((e) => {
        const r = session?.records.find((x) => x.studentId === e.studentId);
        return { ...e.student, status: r?.status ?? 'PRESENT', note: r?.note ?? null, recorded: !!r, corrected: r?.changes.length ?? 0, joined: r?.firstJoinAt ? { firstJoinAt: r.firstJoinAt, lastLeaveAt: r.lastLeaveAt, minutes: r.connectedMinutes, sessions: r.joinCount } : null, zoomKey: match(e.student.fullName) };
      }),
    };
  }

  /** حفظ الحضور: جلسة واحدة لكل صف/تاريخ/حصة، وسجل واحد لكل طالب في الجلسة (لا تكرار) */
  async save(user: AuthUser, dto: SheetDto) {
    const date = toDateOnly(dto.date);
    const section = await this.assertCanRecord(user, dto.sectionId, date, dto.periodNo);
    await this.scope.assertYearWritable(section.yearId);
    // يوم سماح لمن يسجل من بلد يسبق توقيت المدرسة
    if (dto.date.slice(0, 10) > new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10)) throw new BadRequestException('لا يمكن تسجيل الحضور لتاريخ مستقبلي');
    const ids = dto.records.map((r) => r.studentId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('يوجد طالب مكرر في القائمة');
    const enrolled = new Set((await this.prisma.enrollment.findMany({ where: { sectionId: dto.sectionId } })).map((e) => e.studentId));
    if (ids.some((id) => !enrolled.has(id))) throw new BadRequestException('أحد الطلاب غير مسجل في هذا الصف');
    const free = await this.freeLesson(user, dto.sectionId, date, dto.periodNo);
    if (free) {
      if (free.status === 'CANCELLED') throw new BadRequestException('أُلغيت هذه الحصة');
      if (+free.startsAt > Date.now() + 15 * 60_000) throw new BadRequestException('لم تبدأ هذه الحصة بعد');
      if (free.kind !== 'CLASS' && ids.some((id) => !free.students.some((x) => x.studentId === id))) throw new BadRequestException('أحد الطلاب ليس من طلاب هذه الحصة');
      dto.sectionSubjectId = free.sectionSubjectId;
    }
    if (dto.sectionSubjectId) {
      const ss = await this.prisma.sectionSubject.findUnique({ where: { id: dto.sectionSubjectId } });
      if (!ss || ss.sectionId !== dto.sectionId) throw new BadRequestException('المادة لا تتبع هذا الصف');
    }

    const zoom = await this.zoomActivity({ sectionId: dto.sectionId, date, periodNo: dto.periodNo });
    const news: { studentId: string; title: string }[] = [];
    let first = false;
    const session = await this.prisma.$transaction(async (tx) => {
      const s = await tx.attendanceSession.upsert({
        where: { sectionId_date_periodNo: { sectionId: dto.sectionId, date, periodNo: dto.periodNo } },
        update: { takenById: user.id, sectionSubjectId: dto.sectionSubjectId ?? undefined },
        create: { sectionId: dto.sectionId, date, periodNo: dto.periodNo, takenById: user.id, sectionSubjectId: dto.sectionSubjectId },
      });
      const prev = await tx.attendanceRecord.findMany({ where: { sessionId: s.id } });
      first = !prev.length;
      for (const r of dto.records) {
        const old = prev.find((p) => p.studentId === r.studentId);
        const title = old?.status === r.status ? undefined : (NOTICES[r.status] ?? (old && r.status !== 'REVIEW' && NOTICES[old.status] ? 'تعديل حالة الحضور' : undefined));
        if (title) news.push({ studentId: r.studentId, title });
        const z = r.zoomKey ? zoom.find((x) => x.key === r.zoomKey) : undefined, evidence = z ? { firstJoinAt: z.firstJoinAt, lastLeaveAt: z.lastLeaveAt, connectedMinutes: z.minutes, joinCount: z.sessions } : {};
        if (old && old.status !== r.status) await tx.attendanceChange.create({ data: { recordId: old.id, fromStatus: old.status, toStatus: r.status, reason: dto.reason?.trim() || null, changedById: user.id } });
        await tx.attendanceRecord.upsert({
          where: { sessionId_studentId: { sessionId: s.id, studentId: r.studentId } },
          update: { status: r.status, note: r.note ?? null, ...evidence },
          create: { sessionId: s.id, studentId: r.studentId, status: r.status, note: r.note ?? null, ...evidence },
        });
      }
      await this.credits.settle(tx, { sectionId: dto.sectionId, date, periodNo: dto.periodNo }, user.id);
      await this.audit.log({
        userId: user.id,
        action: prev.length ? 'ATTENDANCE_UPDATED' : 'ATTENDANCE_RECORDED',
        entity: 'AttendanceSession',
        entityId: s.id,
        details: { date: dto.date, periodNo: dto.periodNo, absent: dto.records.filter((r) => r.status !== 'PRESENT').length, reason: dto.reason },
      }, tx);
      return s;
    }, { timeout: 30_000 });

    for (const r of news) {
      const st = await this.prisma.student.findUnique({ where: { id: r.studentId }, select: { fullName: true } });
      await this.notify.notify(await this.notify.guardianUserIds([r.studentId]), {
        type: 'ATTENDANCE',
        title: r.title,
        body: free ? `${st?.fullName} — ${localTime(free.startsAt, schoolTz()).text}` : `${st?.fullName} — ${dto.date} الحصة ${dto.periodNo}`,
        link: '/parent/attendance',
      });
    }
    if (first && dto.records.some((r) => attended(r.status))) await this.schedule.completed(user, { sectionId: dto.sectionId, date, periodNo: dto.periodNo });
    return { message: 'تم حفظ الحضور والغياب', sessionId: session.id };
  }

  async student(user: AuthUser, studentId: string, q: RangeQuery) {
    await this.scope.assertStudentAccess(user, studentId);
    const year = await this.scope.currentYear();
    const where: Prisma.AttendanceRecordWhereInput = {
      studentId,
      session: { date: { gte: q.from ? toDateOnly(q.from) : year.startDate, lte: q.to ? toDateOnly(q.to) : year.endDate } },
    };
    const records = await this.prisma.attendanceRecord.findMany({
      where,
      include: { session: { include: { sectionSubject: { include: { subject: true } } } } },
      orderBy: [{ session: { date: 'desc' } }, { session: { periodNo: 'asc' } }],
    });
    const summary = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, LEFT_EARLY: 0, REVIEW: 0 } as Record<AttendanceStatus, number>;
    records.forEach((r) => summary[r.status]++);
    const total = records.length - summary.REVIEW, startOf = await this.starts(records.map((r) => r.session));
    return {
      summary,
      total,
      attendanceRate: total ? Math.round(((summary.PRESENT + summary.LATE + summary.LEFT_EARLY) / total) * 1000) / 10 : null,
      records: records.filter((r) => r.status !== 'PRESENT').map((r) => ({
        id: r.id,
        status: r.status,
        label: ATTENDANCE_LABELS[r.status],
        note: r.note,
        date: r.session.date,
        periodNo: r.session.periodNo,
        startsAt: startOf(r.session),
        subject: r.session.sectionSubject?.subject.name ?? null,
      })),
    };
  }

  async sessions(user: AuthUser, q: RangeQuery) {
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const where: Prisma.AttendanceSessionWhereInput = {};
    if (q.sectionId) {
      await this.scope.assertSectionAccess(user, q.sectionId);
      where.sectionId = q.sectionId;
    } else if (user.role === 'TEACHER') {
      where.sectionId = { in: await this.scope.teacherSectionIds(user.teacherId!) };
    }
    const to = q.to ? toDateOnly(q.to) : today();
    const from = q.from ? toDateOnly(q.from) : new Date(to.getTime() - 14 * 86400000);
    where.date = { gte: from, lte: to };
    const sessions = await this.prisma.attendanceSession.findMany({
      where,
      include: {
        section: { include: { gradeLevel: true } },
        sectionSubject: { include: { subject: true } },
        takenBy: { select: { fullName: true } },
        records: { select: { status: true } },
      },
      orderBy: [{ date: 'desc' }, { periodNo: 'asc' }],
      take: 500,
    });
    const startOf = await this.starts(sessions);
    return sessions.map(({ records, ...s }) => ({
      ...s,
      startsAt: startOf(s),
      counts: { total: records.length, absent: records.filter((r) => r.status === 'ABSENT').length, late: records.filter((r) => r.status === 'LATE').length, excused: records.filter((r) => r.status === 'EXCUSED').length },
    }));
  }

  /** كل تصحيح لحضور محفوظ، للإدارة */
  async changes(page = 1) {
    const take = 50;
    const [rows, total] = await Promise.all([this.prisma.attendanceChange.findMany({ orderBy: { createdAt: 'desc' }, skip: (page - 1) * take, take, include: { record: { include: { student: { select: { id: true, fullName: true } }, session: { include: { section: { include: { gradeLevel: true } }, sectionSubject: { include: { subject: true } } } } } } } }), this.prisma.attendanceChange.count()]);
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.flatMap((r) => r.changedById ?? []) } }, select: { id: true, fullName: true } });
    return { page, pageSize: take, total, items: rows.map((r) => ({ id: r.id, from: r.fromStatus, to: r.toStatus, reason: r.reason, createdAt: r.createdAt, by: users.find((u) => u.id === r.changedById)?.fullName ?? null, student: r.record.student, date: r.record.session.date, subject: r.record.session.sectionSubject?.subject.name ?? null, section: { name: r.record.session.section.name, gradeLevel: { name: r.record.session.section.gradeLevel.name } } })) };
  }

  /** حصص الأستاذ اليوم وحالة تسجيل الحضور لكل منها */
  async myToday(user: AuthUser, dateStr?: string) {
    const date = dateStr ? toDateOnly(dateStr) : today();
    const year = await this.scope.currentYear();
    const entries = await this.schedule.teacherDay(user.teacherId!, year.id, date);
    const sessions = await this.prisma.attendanceSession.findMany({
      where: { date, OR: entries.map((e) => ({ sectionId: e.sectionId, periodNo: e.periodNo })) },
      include: { _count: { select: { records: true } } },
    });
    const startOf = await this.starts(entries.map((e) => ({ sectionId: e.sectionId, date, periodNo: e.periodNo })));
    return entries.map((e) => ({ ...e, startsAt: startOf({ sectionId: e.sectionId, date, periodNo: e.periodNo }), recorded: sessions.some((s) => s.sectionId === e.sectionId && s.periodNo === e.periodNo) }));
  }
}

@ApiTags('الحضور والغياب')
@Controller('attendance')
export class AttendanceController {
  constructor(private s: AttendanceService) {}

  @Get('sheet') @RequirePermissions('attendance.record')
  sheet(@CurrentUser() u: AuthUser, @Query() q: SheetQuery) { return this.s.sheet(u, q); }
  @Put('sheet') @RequirePermissions('attendance.record')
  save(@CurrentUser() u: AuthUser, @Body() dto: SheetDto) { return this.s.save(u, dto); }
  @Get('student/:id') @RequirePermissions('attendance.view')
  student(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Query() q: RangeQuery) { return this.s.student(u, id, q); }
  @Get('sessions') @RequirePermissions('attendance.view')
  sessions(@CurrentUser() u: AuthUser, @Query() q: RangeQuery) { return this.s.sessions(u, q); }
  @Get('changes') @Roles('ADMIN') @RequirePermissions('attendance.view')
  changes(@Query() q: ChangesQuery) { return this.s.changes(q.page); }
  @Get('my-today') @Roles('TEACHER')
  myToday(@CurrentUser() u: AuthUser, @Query('date') date?: string) { return this.s.myToday(u, date); }
}

@Module({ controllers: [AttendanceController], providers: [AttendanceService] })
export class AttendanceModule {}
