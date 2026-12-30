import { BadRequestException, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Req, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { PrismaService } from '../../prisma/prisma.service';
import { NO_ACCESS, ScopeService } from '../../core/scope.service';
import { CurrentUser } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';

const ALLOWED: Record<string, string[]> = {
  'application/pdf': ['.pdf'],
  'image/png': ['.png'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/webp': ['.webp'],
  'text/plain': ['.txt'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'application/vnd.ms-powerpoint': ['.ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': ['.pptx'],
  'application/zip': ['.zip'],
};

/** أنواع الصوت مقبولة في وسائط التعلم والتلاوة فقط، لا في الرسائل */
const AUDIO: Record<string, string> = {
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/ogg': '.ogg',
  'audio/webm': '.webm',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
};
const IMAGE: Record<string, string> = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

/** حد وسائط التعلم: تُحفظ في قاعدة البيانات فيبقى حجمها محدوداً */
export const MEDIA_LIMIT = { storage: memoryStorage(), limits: { fileSize: 6 * 1024 * 1024 } };

/** فحص بسيط لتوقيع الملف للتأكد من تطابق المحتوى مع النوع المعلن */
function magicOk(buf: Buffer, mime: string) {
  const hex = buf.subarray(0, 8).toString('hex');
  if (mime === 'application/pdf') return buf.subarray(0, 4).toString() === '%PDF';
  if (mime === 'image/png') return hex.startsWith('89504e47');
  if (mime === 'image/jpeg') return hex.startsWith('ffd8ff');
  if (mime === 'image/webp') return buf.subarray(8, 12).toString() === 'WEBP';
  if (mime.includes('openxmlformats') || mime === 'application/zip') return hex.startsWith('504b0304');
  if (['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint'].includes(mime)) return hex.startsWith('d0cf11e0');
  if (mime === 'audio/mpeg') return buf.subarray(0, 3).toString() === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  if (mime === 'audio/mp4' || mime === 'audio/x-m4a') return buf.subarray(4, 8).toString() === 'ftyp';
  if (mime === 'audio/ogg') return buf.subarray(0, 4).toString() === 'OggS';
  if (mime === 'audio/webm') return hex.startsWith('1a45dfa3');
  if (mime === 'audio/wav' || mime === 'audio/x-wav') return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WAVE';
  if (mime === 'text/plain') return !buf.subarray(0, 512).includes(0);
  return false;
}

/** ما يرفعه غير الإدارة في يوم واحد. المرفقات تُحفظ في قاعدة البيانات، فلا يجوز أن يملأها حساب واحد */
const DAILY_BYTES = 60 * 1024 * 1024;

export function uploadDir() {
  const dir = resolve(process.env.UPLOAD_DIR || './storage/uploads');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

@Injectable()
export class FilesService {
  constructor(private prisma: PrismaService, private scope: ScopeService) {}

  async save(user: AuthUser, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('لم يتم اختيار ملف');
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = extname(originalName).toLowerCase();
    const allowedExt = ALLOWED[file.mimetype];
    if (!allowedExt || !allowedExt.includes(ext)) throw new BadRequestException('نوع الملف غير مسموح. الأنواع المسموحة: PDF، صور، Word، Excel، PowerPoint، نص، ZIP');
    if (!magicOk(file.buffer, file.mimetype)) throw new BadRequestException('محتوى الملف لا يطابق نوعه');
    if (user.role !== 'ADMIN') {
      const used = await this.prisma.attachment.aggregate({ where: { uploadedById: user.id, createdAt: { gt: new Date(Date.now() - 86_400_000) } }, _sum: { size: true } });
      if ((used._sum.size ?? 0) + file.size > DAILY_BYTES) throw new BadRequestException('وصلت إلى الحد اليومي لرفع الملفات. حاول غداً');
    }
    // قرص الاستضافة يُمسح مع كل نشر، لذلك يُحفظ المحتوى في قاعدة البيانات
    return this.prisma.attachment.create({
      data: { originalName: originalName.slice(0, 200), storedName: `${randomUUID()}${ext}`, mimeType: file.mimetype, size: file.size, uploadedById: user.id, blob: { create: { data: new Uint8Array(file.buffer) } } },
      select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true },
    });
  }

  /** يحفظ صوتاً أو صورة تعليمية داخل قاعدة البيانات، فلا تضيع مع إعادة النشر */
  async saveMedia(user: AuthUser, file: Express.Multer.File | undefined, kinds: ('audio' | 'image')[], lessonId?: string) {
    if (!file) throw new BadRequestException('لم يتم اختيار ملف');
    const mime = file.mimetype.split(';')[0].trim().toLowerCase();
    const ext = (kinds.includes('audio') && AUDIO[mime]) || (kinds.includes('image') && IMAGE[mime]);
    if (!ext) throw new BadRequestException(kinds.includes('image') ? 'الملف يجب أن يكون صورة أو تسجيلاً صوتياً' : 'الملف يجب أن يكون تسجيلاً صوتياً');
    if (!magicOk(file.buffer, mime)) throw new BadRequestException('محتوى الملف لا يطابق نوعه');
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 200) || `media${ext}`;
    return this.prisma.attachment.create({
      data: { originalName, storedName: `${randomUUID()}${ext}`, mimeType: mime, size: file.size, uploadedById: user.id, lessonId, blob: { create: { data: new Uint8Array(file.buffer) } } },
      select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true },
    });
  }

  /** التحقق من حق المستخدم في تنزيل المرفق */
  async assertAccess(user: AuthUser, id: string) {
    const a = await this.prisma.attachment.findUnique({
      where: { id },
      include: { homework: true, submission: { include: { homework: { select: { sectionSubjectId: true } } } }, announcement: true, paymentProof: { select: { guardianId: true } }, paymentAccount: { select: { isActive: true } }, expense: { select: { id: true } }, contract: { select: { teacherId: true, status: true, signSentAt: true } }, libraryItem: { select: { id: true } }, message: { include: { conversation: { include: { participants: true } } } }, lesson: true, recitation: true, quranAudio: true, designAsset: true },
    });
    if (!a) throw new NotFoundException('الملف غير موجود');
    // تسجيل الطفل خاص: يُتحقق منه قبل أي قاعدة أخرى، حتى لو كان المستخدم من رفعه
    if (a.recitation) {
      await this.scope.assertRecitationAccess(user, a.recitation.studentId);
      return a;
    }
    if (a.uploadedById === user.id) return a;
    // المدير يفتح ما تسمح به صلاحياته. رسائل الناس لمن يراجع البلاغات فقط
    if (user.role === 'ADMIN') {
      const need = a.message ? 'moderation.manage' : a.paymentProof || a.expense || a.paymentAccount ? 'finance.view' : a.contract ? 'contracts.manage' : a.homework || a.submission ? 'homework.view' : a.lesson || a.quranAudio ? 'learning.view' : null;
      if (!need || user.permissions.includes(need) || a.message?.conversation.participants.some((p) => p.userId === user.id)) return a;
      throw new ForbiddenException(NO_ACCESS);
    }
    if (a.paymentProof) return this.only(a.paymentProof.guardianId === user.guardianId, a);
    if (a.paymentAccount) return this.only(user.role === 'PARENT' && a.paymentAccount.isActive, a);
    if (a.contract) return this.only(!!user.teacherId && a.contract.teacherId === user.teacherId && (a.contract.status !== 'DRAFT' || !!a.contract.signSentAt), a);
    if (a.expense) throw new ForbiddenException(NO_ACCESS);
    if (a.submission) {
      if (user.role === 'PARENT') await this.scope.assertStudentAccess(user, a.submission.studentId);
      else await this.scope.assertSectionSubjectAccess(user, a.submission.homework.sectionSubjectId, 'read');
      return a;
    }
    if (a.announcement) return this.only(!!(await this.prisma.announcement.count({ where: { AND: [{ id: a.announcement.id }, await this.scope.announcementWhere(user)] } })), a);
    if (a.libraryItem) return this.only(!!(await this.prisma.libraryItem.count({ where: { AND: [{ id: a.libraryItem.id }, await this.scope.libraryWhere(user)] } })), a);
    // رسوم الشهادات والأوسمة بلا بيانات شخصية
    if (a.designAsset) return a;
    if (a.homework) {
      await this.scope.assertSectionSubjectAccess(user, a.homework.sectionSubjectId, 'read');
      return a;
    }
    if (a.lesson && user.permissions.includes('learning.view') && (user.role !== 'PARENT' || (a.lesson.status === 'APPROVED' && a.lesson.isVisible))) return a;
    if (a.quranAudio && user.permissions.includes('learning.view') && (user.role !== 'PARENT' || a.quranAudio.status === 'APPROVED')) return a;
    if (a.message && !a.message.hiddenAt && a.message.conversation.participants.some((p) => p.userId === user.id)) return a;
    if (a.mimeType.startsWith('image/') && (await this.canSeeQuestionImage(user, id))) return a;
    throw new ForbiddenException(NO_ACCESS);
  }

  private only<T>(ok: boolean, a: T): T {
    if (!ok) throw new ForbiddenException(NO_ACCESS);
    return a;
  }

  /** صورة السؤال تظهر لولي الأمر داخل اختبار بدأه طفله فقط */
  private async canSeeQuestionImage(user: AuthUser, imageId: string) {
    if (user.role === 'PARENT') return !!(await this.prisma.examAttempt.count({ where: { student: { guardians: { some: { guardianId: user.guardianId, authorized: true } } }, exam: { questions: { some: { imageId } } } } }));
    const q = await this.prisma.bankQuestion.findUnique({ where: { imageId } });
    return !!q && user.role === 'TEACHER' && this.scope.teachesSubject(user.teacherId!, q.subjectId);
  }

  async blob(attachmentId: string) {
    const b = await this.prisma.attachmentBlob.findUnique({ where: { attachmentId } });
    return b && Buffer.from(b.data);
  }
}

@ApiTags('الملفات والمرفقات')
@Controller('files')
export class FilesController {
  constructor(private s: FilesService) {}

  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB) || 10) * 1024 * 1024 } }))
  upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.s.save(u, file);
  }

  /** بث الوسائط داخل الصفحة. متصفح Safari لا يشغّل الصوت دون دعم Range */
  private media(req: Request, res: Response, mime: string, buf: Buffer) {
    res.set({ 'Content-Type': mime, 'Content-Disposition': 'inline', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (m && (m[1] || m[2])) {
      const start = m[1] ? Number(m[1]) : Math.max(0, buf.length - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
      if (start > end) {
        res.status(416).set('Content-Range', `bytes */${buf.length}`);
        return new StreamableFile(Buffer.alloc(0));
      }
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${buf.length}`);
      return new StreamableFile(buf.subarray(start, end + 1));
    }
    return new StreamableFile(buf);
  }

  @Get(':id')
  async download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const a = await this.s.assertAccess(u, id);
    const blob = await this.s.blob(id);
    const isMedia = !a.homeworkId && !a.messageId && /^(audio|image)\//.test(a.mimeType);
    if (blob && isMedia) return this.media(req, res, a.mimeType, blob);
    // المرفقات الأقدم محفوظة على القرص
    const path = join(uploadDir(), a.storedName);
    if (!blob && !existsSync(path)) throw new NotFoundException('الملف غير موجود على الخادم');
    res.set({
      'Content-Type': a.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.originalName)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return blob ? new StreamableFile(blob) : new StreamableFile(createReadStream(path));
  }
}

@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
