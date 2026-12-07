import { BadRequestException, Controller, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import type { Response } from 'express';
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

/** فحص بسيط لتوقيع الملف للتأكد من تطابق المحتوى مع النوع المعلن */
function magicOk(buf: Buffer, mime: string) {
  const hex = buf.subarray(0, 8).toString('hex');
  if (mime === 'application/pdf') return buf.subarray(0, 4).toString() === '%PDF';
  if (mime === 'image/png') return hex.startsWith('89504e47');
  if (mime === 'image/jpeg') return hex.startsWith('ffd8ff');
  if (mime === 'image/webp') return buf.subarray(8, 12).toString() === 'WEBP';
  if (mime.includes('openxmlformats') || mime === 'application/zip') return hex.startsWith('504b0304');
  if (['application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint'].includes(mime)) return hex.startsWith('d0cf11e0');
  if (mime === 'text/plain') return !buf.subarray(0, 512).includes(0);
  return false;
}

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
    const storedName = `${randomUUID()}${ext}`;
    writeFileSync(join(uploadDir(), storedName), file.buffer);
    return this.prisma.attachment.create({
      data: { originalName: originalName.slice(0, 200), storedName, mimeType: file.mimetype, size: file.size, uploadedById: user.id },
      select: { id: true, originalName: true, mimeType: true, size: true, createdAt: true },
    });
  }

  /** التحقق من حق المستخدم في تنزيل المرفق */
  async assertAccess(user: AuthUser, id: string) {
    const a = await this.prisma.attachment.findUnique({
      where: { id },
      include: { homework: true, message: { include: { conversation: { include: { participants: true } } } } },
    });
    if (!a) throw new NotFoundException('الملف غير موجود');
    if (a.uploadedById === user.id || user.role === 'ADMIN') return a;
    if (a.homework) {
      await this.scope.assertSectionSubjectAccess(user, a.homework.sectionSubjectId, 'read');
      return a;
    }
    if (a.message && a.message.conversation.participants.some((p) => p.userId === user.id)) return a;
    throw new ForbiddenException(NO_ACCESS);
  }
}

@ApiTags('الملفات والمرفقات')
@Controller('files')
export class FilesController {
  constructor(private s: FilesService) {}

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: (Number(process.env.MAX_UPLOAD_MB) || 10) * 1024 * 1024 } }))
  upload(@CurrentUser() u: AuthUser, @UploadedFile() file: Express.Multer.File) {
    return this.s.save(u, file);
  }

  @Get(':id')
  async download(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const a = await this.s.assertAccess(u, id);
    const path = join(uploadDir(), a.storedName);
    if (!existsSync(path)) throw new NotFoundException('الملف غير موجود على الخادم');
    res.set({
      'Content-Type': a.mimeType,
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(a.originalName)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    return new StreamableFile(createReadStream(path));
  }
}

@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
