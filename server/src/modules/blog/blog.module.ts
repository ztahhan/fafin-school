import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post, Res, StreamableFile, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsNotEmpty, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import { AuditService } from '../../core/audit.service';
import { PrismaService } from '../../prisma/prisma.service';
import { FilesModule, FilesService, MEDIA_LIMIT } from '../files/files.module';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const IMAGE = '/api/public/articles/images/';

class ArticleDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب عنوان المقال' }) @MaxLength(150) title: string;
  /** عنوان الرابط بالإنجليزية: قصير وثابت */
  @Trim() @IsString() @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { message: 'الرابط حروف إنجليزية صغيرة وأرقام بينها شرطة، مثل reading-at-six' }) @MaxLength(80) slug: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب ملخص المقال' }) @MaxLength(300) excerpt: string;
  @IsString() @IsNotEmpty({ message: 'اكتب نص المقال' }) @MaxLength(30_000) body: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم الكاتب' }) @MaxLength(100) author: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(40, { each: true }) tags?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(70) seoTitle?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(170) seoDescription?: string;
  @IsOptional() @IsString() @MaxLength(200) coverUrl?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) coverAlt?: string;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  /** موعد الظهور. فارغ مع النشر = الآن */
  @IsOptional() @ValidateIf((o) => o.publishAt !== '') @IsDateString({}, { message: 'تاريخ النشر غير صحيح' }) publishAt?: string;
}

const LIST = { slug: true, title: true, excerpt: true, category: true, tags: true, author: true, coverUrl: true, coverAlt: true, publishAt: true, updatedAt: true } satisfies Prisma.ArticleSelect;

/** المدونة التعليمية: مسودة ثم نشر فوري أو مجدول. المجدول يظهر وحده حين يأتي موعده */
@Injectable()
export class BlogService {
  constructor(private prisma: PrismaService, private audit: AuditService, private files: FilesService) {}

  private live = (): Prisma.ArticleWhereInput => ({ isPublished: true, publishAt: { lte: new Date() } });

  published() {
    return this.prisma.article.findMany({ where: this.live(), orderBy: { publishAt: 'desc' }, take: 500, select: LIST });
  }
  async read(slug: string) {
    const a = await this.prisma.article.findFirst({ where: { slug, ...this.live() }, select: { ...LIST, body: true, seoTitle: true, seoDescription: true } });
    if (!a) throw new NotFoundException('المقال غير موجود');
    return a;
  }

  list() {
    return this.prisma.article.findMany({ orderBy: { updatedAt: 'desc' }, take: 500, select: { ...LIST, id: true, isPublished: true, createdAt: true } });
  }
  async one(id: string) {
    const a = await this.prisma.article.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('المقال غير موجود');
    return a;
  }
  async save(user: AuthUser, id: string | null, d: ArticleDto) {
    const before = id ? await this.one(id) : null;
    const taken = await this.prisma.article.findUnique({ where: { slug: d.slug }, select: { id: true } });
    if (taken && taken.id !== id) throw new ConflictException('هذا الرابط مستعمل في مقال آخر');
    if (d.coverUrl && !d.coverUrl.startsWith(IMAGE)) throw new BadRequestException('ارفع صورة الغلاف إلى المقال');
    const at = d.publishAt ? new Date(d.publishAt) : null;
    const data = {
      title: d.title, slug: d.slug, excerpt: d.excerpt, body: d.body, author: d.author, category: d.category || null,
      tags: [...new Set((d.tags ?? []).map((t) => t.trim()).filter(Boolean))], seoTitle: d.seoTitle || null, seoDescription: d.seoDescription || null, coverUrl: d.coverUrl || null, coverAlt: d.coverAlt || null,
      isPublished: !!d.isPublished,
      // إعادة حفظ مقال منشور لا تغيّر تاريخه
      publishAt: at ?? (d.isPublished ? (before?.isPublished ? before.publishAt : null) ?? new Date() : null),
    };
    const a = id ? await this.prisma.article.update({ where: { id }, data }) : await this.prisma.article.create({ data: { ...data, createdById: user.id } });
    await this.audit.log({ userId: user.id, action: id ? 'ARTICLE_UPDATED' : 'ARTICLE_CREATED', entity: 'Article', entityId: a.id, details: { title: a.title, isPublished: a.isPublished } });
    return a;
  }
  async remove(user: AuthUser, id: string) {
    const a = await this.one(id);
    await this.prisma.article.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'ARTICLE_DELETED', entity: 'Article', entityId: id, details: { title: a.title } });
    return { message: 'تم حذف المقال' };
  }

  async addImage(user: AuthUser, id: string, file?: Express.Multer.File) {
    await this.one(id);
    const a = await this.files.saveMedia(user, file, ['image']);
    await this.prisma.attachment.update({ where: { id: a.id }, data: { articleId: id } });
    return { url: IMAGE + a.id, name: a.originalName };
  }
  /** صور المقالات وحدها عامة. أي مرفق آخر لا يخرج من هنا */
  async image(id: string) {
    const a = await this.prisma.attachment.findFirst({ where: { id, articleId: { not: null }, mimeType: { startsWith: 'image/' } }, select: { mimeType: true, blob: true } });
    if (!a?.blob) throw new NotFoundException('الصورة غير موجودة');
    return { mime: a.mimeType, data: Buffer.from(a.blob.data) };
  }
}

@ApiTags('المدونة')
@Controller()
export class BlogController {
  constructor(private s: BlogService) {}

  @Public() @Get('public/articles') published() { return this.s.published(); }
  @Public() @Get('public/articles/images/:id')
  async image(@Param('id', ParseUUIDPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const i = await this.s.image(id);
    res.set({ 'Content-Type': i.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" });
    return new StreamableFile(i.data);
  }
  @Public() @Get('public/articles/:slug') read(@Param('slug') slug: string) { return this.s.read(slug); }

  @Get('articles') @RequirePermissions('settings.manage') list() { return this.s.list(); }
  @Post('articles') @RequirePermissions('settings.manage') add(@CurrentUser() u: AuthUser, @Body() d: ArticleDto) { return this.s.save(u, null, d); }
  @Get('articles/:id') @RequirePermissions('settings.manage') one(@Param('id', ParseUUIDPipe) id: string) { return this.s.one(id); }
  @Patch('articles/:id') @RequirePermissions('settings.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ArticleDto) { return this.s.save(u, id, d); }
  @Delete('articles/:id') @RequirePermissions('settings.manage') del(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
  @Post('articles/:id/images') @RequirePermissions('settings.manage') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT))
  addImage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @UploadedFile() f: Express.Multer.File) { return this.s.addImage(u, id, f); }
}

@Module({ imports: [FilesModule], controllers: [BlogController], providers: [BlogService] })
export class BlogModule {}
