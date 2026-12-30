import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpCode, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Post, Put, Query, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ownFiles } from '../../core/attachments';
import { AuditService } from '../../core/audit.service';
import { ScopeService } from '../../core/scope.service';
import { PrismaService } from '../../prisma/prisma.service';

const TYPES = ['VIDEO', 'LESSON', 'WORKSHEET', 'IMAGE', 'PDF', 'ACTIVITY', 'ENRICHMENT'];
const HOUR = 3600_000;
const opt = () => ValidateIf((_, v) => v !== null && v !== undefined);
const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

class ItemDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان المادة مطلوب' }) @MaxLength(200) title: string;
  @opt() @Trim() @IsString() @MaxLength(2000) description?: string | null;
  @IsIn(TYPES) type: string;
  /** رابط رسمي أو ملف مرفوع، أحدهما فقط */
  @opt() @Trim() @IsString() @MaxLength(500) url?: string | null;
  @opt() @IsUUID() fileId?: string | null;
  @opt() @IsUUID() subjectId?: string | null;
  @opt() @IsUUID() stageId?: string | null;
  @opt() @IsUUID() levelId?: string | null;
  @opt() @IsUUID() unitId?: string | null;
  @opt() @IsUUID() lessonId?: string | null;
  @opt() @IsInt() @Min(3) @Max(18) minAge?: number | null;
  @opt() @IsInt() @Min(3) @Max(18) maxAge?: number | null;
  @IsOptional() @IsBoolean() isPublished?: boolean;
  @IsOptional() @IsBoolean() isPublic?: boolean;
}
class ListQuery {
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsUUID() stageId?: string;
  @IsOptional() @IsUUID() levelId?: string;
  @IsOptional() @IsUUID() unitId?: string;
  @IsOptional() @IsUUID() lessonId?: string;
  @IsOptional() @IsIn(TYPES) type?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @Matches(/^\d{1,2}$/) age?: string;
}
class OrderDto { @IsArray() @ArrayMaxSize(500) @IsUUID('all', { each: true }) ids: string[] }
class ChannelDto {
  @opt() @Matches(/^UC[\w-]{22}$/, { message: 'رقم القناة يبدأ بـ UC وطوله 24 خانة' }) externalId?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() autoPublish?: boolean;
}

/** المصدر ومعرّف المادة من رابطها الرسمي. لا يُنسخ الفيديو، بل يُعرض من مصدره */
export function parseLink(raw: string): { source: string; url: string; externalId: string | null; thumbnailUrl: string | null } {
  let u: URL;
  try { u = new URL(raw); } catch { throw new BadRequestException('الرابط غير صحيح'); }
  if (u.protocol !== 'https:' || u.username) throw new BadRequestException('الرابط يجب أن يبدأ بـ https://');
  const host = u.hostname.replace(/^(www|m|web)\./, ''), path = u.pathname;
  const yt = host === 'youtu.be' ? path.slice(1) : host === 'youtube.com' || host === 'youtube-nocookie.com' ? (u.searchParams.get('v') ?? path.match(/^\/(?:shorts|embed|live)\/([^/]+)/)?.[1]) : undefined;
  if (yt && /^[\w-]{11}$/.test(yt)) return { source: 'YOUTUBE', url: `https://www.youtube.com/watch?v=${yt}`, externalId: yt, thumbnailUrl: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` };
  const id = (source: string, re: RegExp) => { const m = path.match(re)?.[1]; return { source, url: `${u.origin}${path}${source === 'FACEBOOK' && u.searchParams.has('v') ? `?v=${u.searchParams.get('v')}` : ''}`, externalId: m ?? (source === 'FACEBOOK' ? u.searchParams.get('v') : null), thumbnailUrl: null }; };
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return id('TIKTOK', /\/video\/(\d+)/);
  if (host === 'instagram.com') return id('INSTAGRAM', /^\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([\w-]+)/);
  if (host === 'facebook.com' || host === 'fb.watch') return id('FACEBOOK', /\/(?:reel|videos|posts)\/(?:[^/]+\/)?(\w+)/);
  return { source: 'LINK', url: u.toString(), externalId: null, thumbnailUrl: null };
}

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(?:lt|gt|quot|apos|#39|amp);/g, (m) => ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'", '&amp;': '&' })[m]!);
export function parseFeed(xml: string) {
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, e]) => {
    const get = (tag: string) => decode(e.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1] ?? '').trim(), id = get('yt:videoId');
    return /^[\w-]{11}$/.test(id) ? [{ id, title: get('title').slice(0, 200), description: get('media:description').slice(0, 2000), publishedAt: new Date(get('published') || Date.now()) }] : [];
  });
}

@Injectable()
export class LibraryService {
  private logger = new Logger('Library');
  constructor(private prisma: PrismaService, private audit: AuditService, private scope: ScopeService) {}

  private filter(q: ListQuery): Prisma.LibraryItemWhereInput {
    const age = q.age ? Number(q.age) : null;
    return {
      type: q.type, subjectId: q.subjectId, stageId: q.stageId, levelId: q.levelId, unitId: q.unitId, lessonId: q.lessonId,
      AND: [
        q.q ? { OR: [{ title: { contains: q.q, mode: 'insensitive' } }, { description: { contains: q.q, mode: 'insensitive' } }] } : {},
        age ? { OR: [{ minAge: null }, { minAge: { lte: age } }] } : {}, age ? { OR: [{ maxAge: null }, { maxAge: { gte: age } }] } : {},
      ],
    };
  }
  private read(where: Prisma.LibraryItemWhereInput, take = 500) {
    return this.prisma.libraryItem.findMany({ where, take, orderBy: [{ sortOrder: 'asc' }, { publishedAt: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }], include: { file: { select: { id: true, originalName: true, size: true, mimeType: true } } } });
  }
  async list(user: AuthUser, q: ListQuery) {
    const manage = user.permissions.includes('library.manage');
    const [items, subjects, stages, levels, channels] = await Promise.all([
      this.read({ AND: [await this.scope.libraryWhere(user), this.filter(q)] }),
      this.prisma.subject.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
      this.prisma.ageStage.findMany({ orderBy: { order: 'asc' }, select: { id: true, name: true } }),
      this.prisma.learningLevel.findMany({ where: { isActive: true }, orderBy: { order: 'asc' }, select: { id: true, name: true, age: true, stageId: true, isOpen: true } }),
      this.prisma.libraryChannel.findMany({ where: manage ? {} : { isActive: true }, orderBy: { source: 'asc' }, select: manage ? undefined : { source: true, url: true } }),
    ]);
    return { items, subjects, stages, levels, channels };
  }
  /** للموقع: ما اختارت الإدارة عرضه للجميع، بلا ملفات داخلية */
  async site() {
    const rows = await this.read({ isPublished: true, isPublic: true, url: { not: null } }, 24);
    return rows.map((r) => ({ id: r.id, title: r.title, description: r.description, type: r.type, source: r.source, url: r.url, thumbnailUrl: r.thumbnailUrl }));
  }

  /** الدرس يحدد وحدته، والوحدة منهاجها، والصف مرحلته: لا يُحفظ تصنيف متناقض */
  private async place(d: ItemDto) {
    let { subjectId = null, stageId = null, levelId = null, unitId = null } = d;
    const lessonId = d.lessonId ?? null;
    if (lessonId) {
      const l = await this.prisma.lesson.findUnique({ where: { id: lessonId }, select: { unitId: true } });
      if (!l) throw new BadRequestException('الدرس غير موجود');
      unitId = l.unitId;
    }
    if (unitId) {
      const c = await this.prisma.curriculumUnit.findUnique({ where: { id: unitId }, select: { levelId: true, curriculum: { select: { subjectId: true } } } });
      if (!c) throw new BadRequestException('الوحدة غير موجودة');
      subjectId = c.curriculum.subjectId;
      levelId = c.levelId;
    }
    if (levelId) {
      const l = await this.prisma.learningLevel.findUnique({ where: { id: levelId }, select: { stageId: true } });
      if (!l) throw new BadRequestException('الصف غير موجود');
      stageId = l.stageId;
    }
    if (d.minAge && d.maxAge && d.minAge > d.maxAge) throw new BadRequestException('أصغر عمر أكبر من أكبر عمر');
    return { subjectId, stageId, levelId, unitId, lessonId };
  }
  async save(user: AuthUser, id: string | null, d: ItemDto) {
    const old = id ? await this.prisma.libraryItem.findUnique({ where: { id } }) : null;
    if (id && !old) throw new NotFoundException('المادة غير موجودة');
    if (!!d.url === !!d.fileId) throw new BadRequestException('أضف رابطاً أو ملفاً، أحدهما فقط');
    const link = d.url ? parseLink(d.url) : { source: 'FILE', url: null, externalId: null, thumbnailUrl: null };
    if (link.externalId && (await this.prisma.libraryItem.count({ where: { source: link.source, externalId: link.externalId, id: id ? { not: id } : undefined } }))) throw new ConflictException('هذه المادة موجودة في المكتبة');
    if (d.isPublic && d.fileId) throw new BadRequestException('يعرض الموقع الروابط الرسمية فقط، والملفات للمسجلين');
    const place = await this.place(d), isPublished = d.isPublished ?? old?.isPublished ?? false;
    const r = await this.prisma.$transaction(async (tx) => {
      if (d.fileId && d.fileId !== old?.fileId) await ownFiles(tx, user, [d.fileId]);
      const data = { title: d.title, description: d.description || null, type: d.type, ...link, thumbnailUrl: link.thumbnailUrl ?? (old?.url === link.url ? old.thumbnailUrl : null), fileId: d.fileId ?? null, ...place, minAge: d.minAge ?? null, maxAge: d.maxAge ?? null, isPublished, isPublic: d.isPublic ?? old?.isPublic ?? false, publishedAt: isPublished ? (old?.publishedAt ?? new Date()) : (old?.publishedAt ?? null) };
      const row = id ? await tx.libraryItem.update({ where: { id }, data }) : await tx.libraryItem.create({ data: { ...data, createdById: user.id } });
      await this.audit.log({ userId: user.id, action: 'LIBRARY_ITEM_SAVED', entity: 'LibraryItem', entityId: row.id, details: { title: row.title, isPublished, isPublic: row.isPublic } }, tx);
      return row;
    });
    return r;
  }
  async order(ids: string[]) {
    await this.prisma.$transaction(ids.map((id, i) => this.prisma.libraryItem.updateMany({ where: { id }, data: { sortOrder: i + 1 } })));
    return { message: 'حُفظ الترتيب' };
  }
  async remove(user: AuthUser, id: string) {
    const old = await this.prisma.libraryItem.findUnique({ where: { id } });
    if (!old) throw new NotFoundException('المادة غير موجودة');
    await this.prisma.libraryItem.delete({ where: { id } });
    await this.audit.log({ userId: user.id, action: 'LIBRARY_ITEM_DELETED', entity: 'LibraryItem', entityId: id, details: { title: old.title } });
    return { message: 'حُذفت المادة من المكتبة' };
  }

  // ------------------------------------------------------------ القنوات
  async channel(user: AuthUser, id: string, d: ChannelDto) {
    const c = await this.prisma.libraryChannel.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('القناة غير موجودة');
    const r = await this.prisma.libraryChannel.update({ where: { id }, data: { externalId: c.source === 'YOUTUBE' ? d.externalId : undefined, isActive: d.isActive, autoPublish: d.autoPublish } });
    await this.audit.log({ userId: user.id, action: 'LIBRARY_CHANNEL_SAVED', entity: 'LibraryChannel', entityId: id, details: { source: c.source, ...d } });
    return r;
  }
  /**
   * يوتيوب ينشر خلاصة رسمية مفتوحة بآخر 15 فيديو. فيسبوك وإنستغرام وتيك توك لا تتيح القراءة بلا مفاتيح يملكها صاحب الحساب،
   * فتُضاف موادها برابطها
   */
  async sync(id: string) {
    const c = await this.prisma.libraryChannel.findUnique({ where: { id } });
    if (!c) throw new NotFoundException('القناة غير موجودة');
    if (c.source !== 'YOUTUBE') throw new BadRequestException('المزامنة التلقائية ليوتيوب فقط. أضف مواد هذه القناة بروابطها');
    if (!c.externalId) throw new BadRequestException('اكتب رقم قناة يوتيوب أولاً');
    let feed: ReturnType<typeof parseFeed>;
    try {
      const r = await fetch(`${process.env.YOUTUBE_FEED_URL || 'https://www.youtube.com/feeds/videos.xml'}?channel_id=${c.externalId}`, { signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error(`feed ${r.status}`);
      feed = parseFeed(await r.text());
    } catch (e) {
      this.logger.warn((e as Error).message);
      await this.prisma.libraryChannel.update({ where: { id }, data: { lastError: 'تعذرت قراءة القناة' } });
      throw new ServiceUnavailableException('تعذرت قراءة القناة. حاول بعد قليل');
    }
    // الموجود لا يُمس: ما صنّفته الإدارة أو أخفته يبقى كما هو
    const { count } = await this.prisma.libraryItem.createMany({
      data: feed.map((v) => ({ title: v.title, description: v.description || null, type: 'VIDEO', source: 'YOUTUBE', url: `https://www.youtube.com/watch?v=${v.id}`, externalId: v.id, thumbnailUrl: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, isPublished: c.autoPublish, isPublic: c.autoPublish, publishedAt: v.publishedAt })),
      skipDuplicates: true,
    });
    await this.prisma.libraryChannel.update({ where: { id }, data: { syncedAt: new Date(), lastError: null } });
    return { message: count ? `أُضيفت فيديوهات جديدة، وعددها ${count}` : 'لا فيديوهات جديدة', added: count };
  }
  async syncDue(now = new Date()) {
    for (const c of await this.prisma.libraryChannel.findMany({ where: { source: 'YOUTUBE', isActive: true, externalId: { not: null }, OR: [{ syncedAt: null }, { syncedAt: { lt: new Date(+now - 6 * HOUR) } }] } })) await this.sync(c.id).catch(() => undefined);
  }
}

@ApiTags('المكتبة المركزية')
@Controller()
export class LibraryController {
  constructor(private s: LibraryService) {}
  @Public() @Get('public/library') site() { return this.s.site(); }
  @Get('library') @RequirePermissions('learning.view') list(@CurrentUser() u: AuthUser, @Query() q: ListQuery) { return this.s.list(u, q); }
  @Post('library') @RequirePermissions('library.manage') add(@CurrentUser() u: AuthUser, @Body() d: ItemDto) { return this.s.save(u, null, d); }
  @Put('library/order') @RequirePermissions('library.manage') order(@Body() d: OrderDto) { return this.s.order(d.ids); }
  @Put('library/channels/:id') @RequirePermissions('library.manage') channel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ChannelDto) { return this.s.channel(u, id, d); }
  @Post('library/channels/:id/sync') @HttpCode(200) @RequirePermissions('library.manage') sync(@Param('id', ParseUUIDPipe) id: string) { return this.s.sync(id); }
  @Put('library/:id') @RequirePermissions('library.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ItemDto) { return this.s.save(u, id, d); }
  @Delete('library/:id') @RequirePermissions('library.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@Module({ controllers: [LibraryController], providers: [LibraryService], exports: [LibraryService] })
export class LibraryModule {}
