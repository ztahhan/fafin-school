import { Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { NoteCategory, Prisma } from '@prisma/client';
import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';

class NoteDto {
  @IsUUID() studentId: string;
  @IsEnum(NoteCategory) category: NoteCategory;
  @IsString() @IsNotEmpty({ message: 'نص الملاحظة مطلوب' }) @MaxLength(3000) content: string;
  @IsOptional() @IsBoolean() visibleToParent?: boolean;
}
class UpdateNoteDto {
  @IsOptional() @IsEnum(NoteCategory) category?: NoteCategory;
  @IsOptional() @IsString() @MaxLength(3000) content?: string;
  @IsOptional() @IsBoolean() visibleToParent?: boolean;
}
class NotesQuery {
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() sectionId?: string;
  @IsOptional() @IsEnum(NoteCategory) category?: NoteCategory;
}

export const NOTE_LABELS: Record<NoteCategory, string> = { ACADEMIC: 'أكاديمية', BEHAVIOR: 'سلوكية', POSITIVE: 'إيجابية', HEALTH: 'صحية', GENERAL: 'عامة' };

@Injectable()
export class NotesService {
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService, private notify: NotifyService) {}

  async list(user: AuthUser, q: NotesQuery) {
    if (q.studentId) await this.scope.assertStudentAccess(user, q.studentId);
    const studentWhere = await this.scope.studentScopeWhere(user);
    const where: Prisma.StudentNoteWhereInput = {
      student: { AND: [studentWhere, q.sectionId ? { enrollments: { some: { sectionId: q.sectionId } } } : {}] },
      ...(q.studentId ? { studentId: q.studentId } : {}),
      ...(q.category ? { category: q.category } : {}),
      ...(user.role === 'PARENT' ? { visibleToParent: true } : {}),
    };
    const notes = await this.prisma.studentNote.findMany({
      where,
      include: { student: { select: { id: true, fullName: true } }, author: { select: { id: true, fullName: true, role: true } } },
      orderBy: { createdAt: 'desc' },
      take: 300,
    });
    return notes.map((n) => ({ ...n, categoryLabel: NOTE_LABELS[n.category] }));
  }

  async create(user: AuthUser, dto: NoteDto) {
    await this.scope.assertStudentAccess(user, dto.studentId);
    if (user.role === 'PARENT') throw new ForbiddenException(NO_ACCESS);
    const note = await this.prisma.studentNote.create({ data: { ...dto, visibleToParent: !!dto.visibleToParent, authorId: user.id }, include: { student: { select: { fullName: true } } } });
    await this.audit.log({ userId: user.id, action: 'NOTE_CREATED', entity: 'StudentNote', entityId: note.id, details: { studentId: dto.studentId, category: dto.category, visibleToParent: !!dto.visibleToParent } });
    if (dto.visibleToParent) {
      await this.notify.notify(await this.notify.guardianUserIds([dto.studentId]), {
        type: 'NOTE',
        title: `ملاحظة ${NOTE_LABELS[dto.category]} جديدة`,
        body: `${note.student.fullName}: ${dto.content.slice(0, 120)}`,
        link: '/parent/notes',
      });
    }
    return note;
  }

  private async own(user: AuthUser, id: string) {
    const n = await this.prisma.studentNote.findUnique({ where: { id } });
    if (!n) throw new NotFoundException('الملاحظة غير موجودة');
    if (user.role !== 'ADMIN' && n.authorId !== user.id) throw new ForbiddenException('يمكن تعديل الملاحظة من كاتبها أو الإدارة فقط');
    return n;
  }

  async update(user: AuthUser, id: string, dto: UpdateNoteDto) {
    const before = await this.own(user, id);
    const n = await this.prisma.studentNote.update({ where: { id }, data: dto });
    await this.audit.log({ userId: user.id, action: 'NOTE_UPDATED', entity: 'StudentNote', entityId: id, details: { before: { content: before.content, visibleToParent: before.visibleToParent }, after: { ...dto } } });
    return n;
  }

  async remove(user: AuthUser, id: string) {
    const n = await this.own(user, id);
    await this.prisma.studentNote.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'NOTE_DELETED', entity: 'StudentNote', entityId: id, details: { studentId: n.studentId, content: n.content } });
    return { message: 'تم حذف الملاحظة' };
  }
}

@ApiTags('الملاحظات')
@Controller('notes')
export class NotesController {
  constructor(private s: NotesService) {}
  @Get() @RequirePermissions('notes.view')
  list(@CurrentUser() u: AuthUser, @Query() q: NotesQuery) { return this.s.list(u, q); }
  @Post() @RequirePermissions('notes.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: NoteDto) { return this.s.create(u, dto); }
  @Patch(':id') @RequirePermissions('notes.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateNoteDto) { return this.s.update(u, id, dto); }
  @Delete(':id') @RequirePermissions('notes.manage')
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@Module({ controllers: [NotesController], providers: [NotesService] })
export class NotesModule {}
