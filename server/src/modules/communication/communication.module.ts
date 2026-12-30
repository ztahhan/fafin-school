import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Audience, Prisma } from '@prisma/client';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, ValidateIf, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ownFiles } from '../../core/attachments';

// =================================================================== الإعلانات
class AnnouncementDto {
  @IsString() @IsNotEmpty({ message: 'عنوان الإعلان مطلوب' }) @MaxLength(200) title: string;
  @IsString() @IsNotEmpty({ message: 'نص الإعلان مطلوب' }) @MaxLength(5000) body: string;
  @IsEnum(Audience) audience: Audience;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsBoolean() pinned?: boolean;
  /** مدة النشر. فارغة: الآن وبلا نهاية */
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsDateString() startsAt?: string | null;
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsDateString() endsAt?: string | null;
  @IsOptional() @IsIn(['NORMAL', 'IMPORTANT', 'URGENT']) priority?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() notify?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsUUID('all', { each: true }) attachmentIds?: string[];
}

export const AUDIENCE_LABELS: Record<Audience, string> = { ALL: 'الجميع', TEACHERS: 'الأساتذة', PARENTS: 'أولياء الأمور', GRADE: 'صف محدد', SECTION: 'شعبة محددة' };

// =================================================================== الرسائل
class NewConversationDto {
  @IsArray() @ArrayNotEmpty({ message: 'اختر مستلماً واحداً على الأقل' }) @IsUUID('all', { each: true }) recipientIds: string[];
  @IsString() @IsNotEmpty({ message: 'موضوع الرسالة مطلوب' }) @MaxLength(200) subject: string;
  @IsString() @IsNotEmpty({ message: 'نص الرسالة مطلوب' }) @MaxLength(5000) body: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
}
class ReplyDto {
  @IsString() @IsNotEmpty({ message: 'نص الرسالة مطلوب' }) @MaxLength(5000) body: string;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) attachmentIds?: string[];
}

class ReportDto {
  @IsString() @IsNotEmpty({ message: 'اكتب سبب البلاغ' }) @MaxLength(500) reason: string;
}
class ResolveDto {
  @IsBoolean() hide: boolean;
  @IsOptional() @IsString() @MaxLength(500) resolution?: string;
}

export interface Contact {
  userId: string;
  fullName: string;
  role: string;
  hint?: string;
}

@Injectable()
export class CommunicationService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  // ------------------------------------------------------------- الإعلانات
  async announcements(user: AuthUser) {
    const items = await this.prisma.announcement.findMany({
      where: await this.scope.announcementWhere(user),
      include: { author: { select: { fullName: true, role: true } }, section: { include: { gradeLevel: true } }, gradeLevel: true, attachments: { select: { id: true, originalName: true, size: true, mimeType: true } } },
      orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
    const now = new Date(), rank = (a: { pinned: boolean; priority: string }) => (a.pinned ? 0 : 3) + ['URGENT', 'IMPORTANT', 'NORMAL'].indexOf(a.priority);
    const state = (a: (typeof items)[number]) => (!a.isActive ? 'HIDDEN' : a.startsAt && a.startsAt > now ? 'SCHEDULED' : a.endsAt && a.endsAt <= now ? 'ENDED' : 'LIVE');
    // المثبت أولاً، ثم العاجل فالمهم، ثم الأحدث
    return items.map((a) => ({ ...a, state: state(a), audienceLabel: AUDIENCE_LABELS[a.audience] })).sort((a, b) => rank(a) - rank(b));
  }

  private async audienceUserIds(dto: { audience: Audience; sectionId?: string | null; gradeLevelId?: string | null }): Promise<string[]> {
    const active = { isActive: true };
    if (dto.audience === 'ALL') return (await this.prisma.user.findMany({ where: { ...active, role: { in: ['TEACHER', 'PARENT'] } }, select: { id: true } })).map((u) => u.id);
    if (dto.audience === 'TEACHERS') return (await this.prisma.user.findMany({ where: { ...active, role: 'TEACHER' }, select: { id: true } })).map((u) => u.id);
    if (dto.audience === 'PARENTS') return (await this.prisma.user.findMany({ where: { ...active, role: 'PARENT' }, select: { id: true } })).map((u) => u.id);
    const year = await this.scope.currentYear();
    const sectionIds = dto.audience === 'SECTION' ? [dto.sectionId!] : (await this.prisma.section.findMany({ where: { gradeLevelId: dto.gradeLevelId!, yearId: year.id }, select: { id: true } })).map((s) => s.id);
    const enr = await this.prisma.enrollment.findMany({ where: { sectionId: { in: sectionIds } }, select: { studentId: true } });
    const parents = await this.notify.guardianUserIds(enr.map((e) => e.studentId));
    const teachers = await this.prisma.teacher.findMany({
      where: { OR: [{ assignments: { some: { sectionSubject: { sectionId: { in: sectionIds } } } } }, { homeroomSections: { some: { id: { in: sectionIds } } } }] },
      select: { userId: true },
    });
    return [...parents, ...teachers.map((t) => t.userId)];
  }

  /** تحقق الجمهور والمدة. الأستاذ ينشر لشعبه فقط */
  private async checked(user: AuthUser, dto: AnnouncementDto) {
    if (dto.audience === 'SECTION' && !dto.sectionId) throw new BadRequestException('اختر الشعبة');
    if (dto.audience === 'GRADE' && !dto.gradeLevelId) throw new BadRequestException('اختر الصف');
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : null, endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (endsAt && endsAt <= (startsAt ?? new Date(0))) throw new BadRequestException('نهاية النشر قبل بدايته');
    if (user.role !== 'ADMIN') {
      if (dto.audience !== 'SECTION') throw new ForbiddenException('يمكن للأستاذ نشر الإعلانات لصفوفه فقط');
      if (!(await this.scope.teacherSectionIds(user.teacherId!)).includes(dto.sectionId!)) throw new ForbiddenException(NO_ACCESS);
    }
    return { title: dto.title, body: dto.body, audience: dto.audience, sectionId: dto.audience === 'SECTION' ? dto.sectionId! : null, gradeLevelId: dto.audience === 'GRADE' ? dto.gradeLevelId! : null, pinned: user.role === 'ADMIN' && !!dto.pinned, startsAt, endsAt, priority: dto.priority ?? 'NORMAL', isActive: dto.isActive ?? true, notify: dto.notify ?? true };
  }

  async createAnnouncement(user: AuthUser, dto: AnnouncementDto) {
    const data = await this.checked(user, dto);
    const a = await this.prisma.$transaction(async (tx) => {
      const files = await ownFiles(tx, user, dto.attachmentIds ?? []);
      const row = await tx.announcement.create({ data: { ...data, authorId: user.id, attachments: { connect: files.map((f) => ({ id: f.id })) } } });
      await this.audit.log({ userId: user.id, action: 'ANNOUNCEMENT_CREATED', entity: 'Announcement', entityId: row.id, details: { title: dto.title, audience: dto.audience } }, tx);
      return row;
    });
    await this.publishDue(a.id);
    return a;
  }

  /** تعديل بلا إشعار ثانٍ. إعلان لم يحن موعده يُشعَر أهله حين يحين */
  async updateAnnouncement(user: AuthUser, id: string, dto: AnnouncementDto) {
    const old = await this.prisma.announcement.findUnique({ where: { id }, include: { attachments: { select: { id: true } } } });
    if (!old) throw new NotFoundException('الإعلان غير موجود');
    if (user.role !== 'ADMIN' && old.authorId !== user.id) throw new ForbiddenException('يعدّل الإعلان كاتبه أو الإدارة فقط');
    const data = await this.checked(user, dto), keep = old.attachments.map((x) => x.id), ids = dto.attachmentIds ?? keep;
    const a = await this.prisma.$transaction(async (tx) => {
      const added = await ownFiles(tx, user, ids.filter((x) => !keep.includes(x)));
      const row = await tx.announcement.update({ where: { id }, data: { ...data, attachments: { disconnect: keep.filter((x) => !ids.includes(x)).map((x) => ({ id: x })), connect: added.map((f) => ({ id: f.id })) } } });
      await this.audit.log({ userId: user.id, action: 'ANNOUNCEMENT_UPDATED', entity: 'Announcement', entityId: id, details: { title: dto.title, audience: dto.audience, isActive: row.isActive }, before: { title: old.title, body: old.body, audience: old.audience, isActive: old.isActive } }, tx);
      return row;
    });
    await this.publishDue(id);
    return a;
  }

  /** إشعارات ما حان نشره، مرة واحدة لكل إعلان. تعمل عند الحفظ وفي المهمة الدورية */
  async publishDue(id?: string, now = new Date()) {
    const due = await this.prisma.announcement.findMany({ where: { id, notifiedAt: null, notify: true, isActive: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] } });
    for (const a of due) {
      if (!(await this.prisma.announcement.updateMany({ where: { id: a.id, notifiedAt: null }, data: { notifiedAt: now } })).count) continue;
      const targets = (await this.audienceUserIds(a)).filter((x) => x !== a.authorId);
      await this.notify.notify(targets, { type: 'ANNOUNCEMENT', title: `إعلان: ${a.title}`, body: a.body.slice(0, 150), link: '/announcements' });
    }
    return due.length;
  }

  async togglePin(user: AuthUser, id: string, pinned: boolean) {
    const a = await this.prisma.announcement.update({ where: { id }, data: { pinned } });
    await this.audit.log({ userId: user.id, action: 'ANNOUNCEMENT_PINNED', entity: 'Announcement', entityId: id, details: { pinned } });
    return a;
  }

  async deleteAnnouncement(user: AuthUser, id: string) {
    const a = await this.prisma.announcement.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('الإعلان غير موجود');
    if (user.role !== 'ADMIN' && a.authorId !== user.id) throw new ForbiddenException('يمكن حذف الإعلان من كاتبه أو الإدارة فقط');
    await this.prisma.announcement.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'ANNOUNCEMENT_DELETED', entity: 'Announcement', entityId: id, details: { title: a.title } });
    return { message: 'تم حذف الإعلان' };
  }

  // ------------------------------------------------------------- الرسائل
  /** جهات الاتصال المسموحة حسب الدور ونطاق البيانات */
  async contacts(user: AuthUser, search?: string): Promise<Contact[]> {
    // من لا يستعمل الرسائل من المدراء لا يظهر لأولياء الأمور والمعلمين
    const admins = await this.prisma.user.findMany({ where: { id: { in: await this.notify.adminUserIds('messages.use'), not: user.id } }, select: { id: true, fullName: true } });
    const adminContacts: Contact[] = admins.map((a) => ({ userId: a.id, fullName: a.fullName, role: 'ADMIN', hint: 'الإدارة' }));
    let list: Contact[] = [];
    if (user.role === 'ADMIN') {
      const users = await this.prisma.user.findMany({
        where: { isActive: true, id: { not: user.id }, ...(search ? { fullName: { contains: search, mode: 'insensitive' } } : {}) },
        select: { id: true, fullName: true, role: true, guardian: { select: { students: { select: { student: { select: { fullName: true } } } } } } },
        take: 50,
        orderBy: { fullName: 'asc' },
      });
      list = users.map((u) => ({
        userId: u.id,
        fullName: u.fullName,
        role: u.role,
        hint: u.role === 'PARENT' && !user.permissions.includes('guardians.view') ? 'ولي أمر' : u.role === 'PARENT' ? `ولي أمر: ${u.guardian?.students.map((s) => s.student.fullName).join('، ')}` : u.role === 'TEACHER' ? 'أستاذ' : 'الإدارة',
      }));
      return list;
    }
    if (user.role === 'TEACHER') {
      const year = await this.scope.currentYear();
      const sectionIds = await this.scope.teacherSectionIds(user.teacherId!, year.id);
      const rows = await this.prisma.studentGuardian.findMany({
        where: { authorized: true, student: { status: 'ACTIVE', enrollments: { some: { sectionId: { in: sectionIds } } } }, guardian: { user: { isActive: true } } },
        select: { relation: true, student: { select: { fullName: true } }, guardian: { select: { userId: true, user: { select: { fullName: true } } } } },
      });
      const map = new Map<string, Contact>();
      for (const r of rows) {
        const c = map.get(r.guardian.userId) ?? { userId: r.guardian.userId, fullName: r.guardian.user.fullName, role: 'PARENT', hint: '' };
        c.hint = [c.hint, `${r.relation} ${r.student.fullName}`].filter(Boolean).join('، ');
        map.set(r.guardian.userId, c);
      }
      list = [...adminContacts, ...map.values()];
    }
    if (user.role === 'PARENT') {
      const year = await this.scope.currentYear();
      const sectionIds = await this.scope.parentSectionIds(user.guardianId!, year.id);
      const teachers = await this.prisma.teachingAssignment.findMany({
        where: { sectionSubject: { sectionId: { in: sectionIds } }, teacher: { archivedAt: null, user: { isActive: true } } },
        select: { teacher: { select: { userId: true, user: { select: { fullName: true } } } }, sectionSubject: { select: { subject: { select: { name: true } } } } },
      });
      const map = new Map<string, Contact>();
      for (const t of teachers) {
        const c = map.get(t.teacher.userId) ?? { userId: t.teacher.userId, fullName: t.teacher.user.fullName, role: 'TEACHER', hint: '' };
        if (!c.hint?.includes(t.sectionSubject.subject.name)) c.hint = [c.hint, t.sectionSubject.subject.name].filter(Boolean).join('، ');
        map.set(t.teacher.userId, c);
      }
      list = [...adminContacts, ...map.values()];
    }
    return search ? list.filter((c) => c.fullName.includes(search) || c.hint?.includes(search)) : list;
  }

  async conversations(user: AuthUser) {
    const convs = await this.prisma.conversation.findMany({
      where: { participants: { some: { userId: user.id } } },
      include: {
        participants: { include: { user: { select: { id: true, fullName: true, role: true } } } },
        messages: { orderBy: { createdAt: 'desc' }, take: 1, include: { sender: { select: { fullName: true } } } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 100,
    });
    return Promise.all(
      convs.map(async (c) => {
        const me = c.participants.find((p) => p.userId === user.id);
        const unread = await this.prisma.message.count({
          where: { conversationId: c.id, senderId: { not: user.id }, ...(me?.lastReadAt ? { createdAt: { gt: me.lastReadAt } } : {}) },
        });
        return {
          id: c.id,
          subject: c.subject,
          updatedAt: c.updatedAt,
          participants: c.participants.filter((p) => p.userId !== user.id).map((p) => p.user),
          lastMessage: c.messages[0]?.hiddenAt ? { ...c.messages[0], body: 'أخفت الإدارة هذه الرسالة' } : (c.messages[0] ?? null),
          unread,
        };
      }),
    );
  }

  private async attach(tx: Prisma.TransactionClient, user: AuthUser, messageId: string, ids?: string[]) {
    if (!ids?.length) return;
    const files = await tx.attachment.findMany({ where: { id: { in: ids } } });
    if (files.length !== ids.length || files.some((f) => f.uploadedById !== user.id || f.homeworkId || f.messageId)) {
      throw new BadRequestException('مرفقات غير صالحة');
    }
    await tx.attachment.updateMany({ where: { id: { in: ids } }, data: { messageId } });
  }

  async startConversation(user: AuthUser, dto: NewConversationDto) {
    dto.recipientIds = [...new Set(dto.recipientIds)].filter((id) => id !== user.id);
    if (!dto.recipientIds.length) throw new BadRequestException('اختر مستلماً واحداً على الأقل');
    const allowed = new Set((await this.contacts(user)).map((c) => c.userId));
    if (user.role === 'ADMIN') {
      const n = await this.prisma.user.count({ where: { id: { in: dto.recipientIds }, isActive: true } });
      if (n !== dto.recipientIds.length) throw new BadRequestException('أحد المستلمين غير موجود');
    } else if (dto.recipientIds.some((id) => !allowed.has(id))) {
      throw new ForbiddenException('لا يمكنك مراسلة هذا المستخدم');
    }
    if (dto.studentId) await this.scope.assertStudentAccess(user, dto.studentId);
    const conv = await this.prisma.$transaction(async (tx) => {
      const c = await tx.conversation.create({
        data: {
          subject: dto.subject,
          studentId: dto.studentId,
          participants: { create: [{ userId: user.id, lastReadAt: new Date() }, ...dto.recipientIds.map((userId) => ({ userId }))] },
        },
      });
      const m = await tx.message.create({ data: { conversationId: c.id, senderId: user.id, body: dto.body } });
      await this.attach(tx, user, m.id, dto.attachmentIds);
      return c;
    });
    await this.notify.notify(dto.recipientIds, { type: 'MESSAGE', title: `رسالة جديدة من ${user.fullName}`, body: dto.subject, link: `/messages?c=${conv.id}` });
    return conv;
  }

  private async assertParticipant(user: AuthUser, id: string) {
    const p = await this.prisma.conversationParticipant.findUnique({ where: { conversationId_userId: { conversationId: id, userId: user.id } } });
    if (!p) throw new ForbiddenException(NO_ACCESS);
    return p;
  }

  async conversation(user: AuthUser, id: string) {
    await this.assertParticipant(user, id);
    const c = await this.prisma.conversation.findUnique({
      where: { id },
      include: {
        participants: { include: { user: { select: { id: true, fullName: true, role: true } } } },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, fullName: true, role: true } }, attachments: { select: { id: true, originalName: true, size: true } } },
        },
      },
    });
    await this.prisma.conversationParticipant.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { lastReadAt: new Date() } });
    // ما أخفته الإدارة لا يصل نصه ولا مرفقاته إلى أي طرف
    return c && { ...c, messages: c.messages.map((m) => (m.hiddenAt ? { ...m, body: 'أخفت الإدارة هذه الرسالة', attachments: [] } : m)) };
  }

  async reply(user: AuthUser, id: string, dto: ReplyDto) {
    await this.assertParticipant(user, id);
    const conv = await this.prisma.conversation.findUnique({ where: { id }, include: { participants: true } });
    const m = await this.prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({ data: { conversationId: id, senderId: user.id, body: dto.body } });
      await this.attach(tx, user, msg.id, dto.attachmentIds);
      await tx.conversation.update({ where: { id }, data: { updatedAt: new Date() } });
      await tx.conversationParticipant.update({ where: { conversationId_userId: { conversationId: id, userId: user.id } }, data: { lastReadAt: new Date() } });
      return msg;
    });
    await this.notify.notify(conv!.participants.filter((p) => p.userId !== user.id).map((p) => p.userId), {
      type: 'MESSAGE',
      title: `رد جديد من ${user.fullName}`,
      body: conv!.subject,
      link: `/messages?c=${id}`,
    });
    return m;
  }

  /** البلاغ يحفظ نص الرسالة وقت إرساله، ولا يُبلَّغ إلا عن رسالة الطرف الآخر */
  async report(user: AuthUser, messageId: string, reason: string) {
    const m = await this.prisma.message.findUnique({ where: { id: messageId } });
    if (!m) throw new NotFoundException('الرسالة غير موجودة');
    await this.assertParticipant(user, m.conversationId);
    if (m.senderId === user.id) throw new BadRequestException('لا يمكن الإبلاغ عن رسالتك');
    if (await this.prisma.messageReport.count({ where: { messageId, reporterId: user.id } })) throw new BadRequestException('أبلغت عن هذه الرسالة من قبل');
    const r = await this.prisma.messageReport.create({ data: { messageId, reporterId: user.id, reason, snapshot: m.body } });
    await this.audit.log({ userId: user.id, action: 'MESSAGE_REPORTED', entity: 'MessageReport', entityId: r.id });
    await this.notify.notify(await this.notify.adminUserIds('moderation.manage'), { type: 'REPORT', title: 'بلاغ عن رسالة', link: '/admin/moderation' });
    return { message: 'وصل بلاغك إلى الإدارة' };
  }

  async reports(status?: string) {
    const rows = await this.prisma.messageReport.findMany({ where: status === 'OPEN' ? { status: 'OPEN' } : status ? { status: { not: 'OPEN' } } : {}, orderBy: { createdAt: 'desc' }, take: 200, include: { message: { select: { hiddenAt: true, createdAt: true, sender: { select: { fullName: true, role: true } }, conversation: { select: { subject: true } } } } } });
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.reporterId) } }, select: { id: true, fullName: true, role: true } });
    return rows.map((r) => ({ ...r, reporter: users.find((u) => u.id === r.reporterId) ?? null }));
  }

  async resolveReport(user: AuthUser, id: string, dto: ResolveDto) {
    const r = await this.prisma.messageReport.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('البلاغ غير موجود');
    if (r.status !== 'OPEN') throw new BadRequestException('عولج هذا البلاغ من قبل');
    await this.prisma.$transaction([
      this.prisma.messageReport.updateMany({ where: { messageId: r.messageId, status: 'OPEN' }, data: { status: dto.hide ? 'RESOLVED' : 'DISMISSED', resolution: dto.resolution || null, resolvedById: user.id, resolvedAt: new Date() } }),
      ...(dto.hide ? [this.prisma.message.update({ where: { id: r.messageId }, data: { hiddenAt: new Date() } })] : []),
    ]);
    await this.audit.log({ userId: user.id, action: 'REPORT_RESOLVED', entity: 'MessageReport', entityId: id, details: { hidden: dto.hide } });
    await this.notify.notify([r.reporterId], { type: 'REPORT_RESULT', title: 'راجعت الإدارة بلاغك', body: dto.hide ? 'أُخفيت الرسالة' : 'لم نجد في الرسالة مخالفة', link: '/messages' });
    return { message: 'تم إغلاق البلاغ' };
  }

  async unreadMessages(user: AuthUser) {
    const parts = await this.prisma.conversationParticipant.findMany({ where: { userId: user.id } });
    let total = 0;
    for (const p of parts) {
      total += await this.prisma.message.count({
        where: { conversationId: p.conversationId, senderId: { not: user.id }, ...(p.lastReadAt ? { createdAt: { gt: p.lastReadAt } } : {}) },
      });
    }
    return { count: total };
  }

  // ------------------------------------------------------------- الإشعارات
  notifications(user: AuthUser, unread?: boolean) {
    return this.prisma.notification.findMany({ where: { userId: user.id, ...(unread ? { readAt: null } : {}) }, orderBy: { createdAt: 'desc' }, take: 100 });
  }
  async notificationCount(user: AuthUser) {
    return { count: await this.prisma.notification.count({ where: { userId: user.id, readAt: null } }) };
  }
  async markRead(user: AuthUser, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
    if (!r.count) throw new NotFoundException('الإشعار غير موجود');
    return { message: 'تم' };
  }
  async markAllRead(user: AuthUser) {
    await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return { message: 'تم تعليم جميع الإشعارات كمقروءة' };
  }
}

@ApiTags('الإعلانات والرسائل والإشعارات')
@Controller()
export class CommunicationController {
  constructor(private s: CommunicationService) {}

  @Get('announcements') @RequirePermissions('announcements.view')
  announcements(@CurrentUser() u: AuthUser) { return this.s.announcements(u); }
  @Post('announcements') @RequirePermissions('announcements.manage')
  createAnnouncement(@CurrentUser() u: AuthUser, @Body() dto: AnnouncementDto) { return this.s.createAnnouncement(u, dto); }
  @Put('announcements/:id') @RequirePermissions('announcements.manage')
  editAnnouncement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AnnouncementDto) { return this.s.updateAnnouncement(u, id, dto); }
  @Patch('announcements/:id/pin') @RequirePermissions('settings.manage')
  pin(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body('pinned') pinned: boolean) { return this.s.togglePin(u, id, !!pinned); }
  @Delete('announcements/:id') @RequirePermissions('announcements.manage')
  deleteAnnouncement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteAnnouncement(u, id); }

  @Get('messages/contacts') @RequirePermissions('messages.use')
  contacts(@CurrentUser() u: AuthUser, @Query('search') search?: string) { return this.s.contacts(u, search); }
  @Get('messages/conversations') @RequirePermissions('messages.use')
  conversations(@CurrentUser() u: AuthUser) { return this.s.conversations(u); }
  @Post('messages/conversations') @RequirePermissions('messages.use')
  start(@CurrentUser() u: AuthUser, @Body() dto: NewConversationDto) { return this.s.startConversation(u, dto); }
  @Get('messages/conversations/:id') @RequirePermissions('messages.use')
  conversation(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.conversation(u, id); }
  @Post('messages/conversations/:id') @RequirePermissions('messages.use')
  reply(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto) { return this.s.reply(u, id, dto); }
  @Post('messages/:id/report') @RequirePermissions('messages.use')
  report(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReportDto) { return this.s.report(u, id, dto.reason); }
  @Get('moderation/reports') @RequirePermissions('moderation.manage')
  reports(@Query('status') status?: string) { return this.s.reports(status); }
  @Patch('moderation/reports/:id') @RequirePermissions('moderation.manage')
  resolve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResolveDto) { return this.s.resolveReport(u, id, dto); }
  @Get('messages/unread-count')
  unread(@CurrentUser() u: AuthUser) { return this.s.unreadMessages(u); }

  @Get('notifications')
  notifications(@CurrentUser() u: AuthUser, @Query('unread') unread?: string) { return this.s.notifications(u, unread === 'true'); }
  @Get('notifications/count')
  count(@CurrentUser() u: AuthUser) { return this.s.notificationCount(u); }
  @Post('notifications/read-all') @HttpCode(200)
  readAll(@CurrentUser() u: AuthUser) { return this.s.markAllRead(u); }
  @Post('notifications/:id/read') @HttpCode(200)
  read(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.markRead(u, id); }
}

@Module({ controllers: [CommunicationController], providers: [CommunicationService], exports: [CommunicationService] })
export class CommunicationModule {}
