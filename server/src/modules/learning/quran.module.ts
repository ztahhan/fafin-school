import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, Injectable, Module, NotFoundException, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { ApiConsumes, ApiTags } from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { ContentStatus, Prisma, TajweedTier } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsDateString, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../../core/audit.service';
import { NotifyService } from '../../core/notify.service';
import { ScopeService } from '../../core/scope.service';
import { CurrentUser, RequirePermissions, Roles } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { toDateOnly, today as schoolToday } from '../../common/utils';
import { FilesModule, FilesService, MEDIA_LIMIT } from '../files/files.module';
import { LearningModule, LearningService } from './learning.module';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const Text = (max: number) => (t: object, k: string) => {
  IsOptional()(t, k);
  Trim()(t, k);
  IsString()(t, k);
  MaxLength(max)(t, k);
};

class NarrationDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الرواية مطلوب' }) @MaxLength(100) name: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم القارئ مطلوب' }) @MaxLength(100) imam: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الراوي مطلوب' }) @MaxLength(100) narrator: string;
  @Text(200) path?: string;
  @Text(300) mushafSource?: string;
  @Text(200) scriptType?: string;
  @Text(1000) notes?: string;
  @Text(150) reviewerName?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() isDefault?: boolean;
  @IsOptional() @IsEnum(ContentStatus) status?: ContentStatus;
}
class NewNarrationDto extends NarrationDto {
  @Trim() @IsString() @Matches(/^[A-Z][A-Z0-9_]{1,30}$/, { message: 'رمز الرواية بأحرف إنجليزية كبيرة' }) code: string;
}
class ImportTextDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب مصدر النص المعتمد' }) @MaxLength(300) source: string;
}
class RuleDto {
  @IsUUID() narrationId: string;
  @IsEnum(TajweedTier) tier: TajweedTier;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الحكم مطلوب' }) @MaxLength(150) title: string;
  @Text(5000) explanation?: string;
  @Text(3000) examples?: string;
  @Text(500) source?: string;
  @IsOptional() @IsInt() @Min(0) order?: number;
}
class ReviewStatusDto {
  @IsEnum(ContentStatus) status: ContentStatus;
  @Text(150) reviewerName?: string;
}
class AudioDto {
  @IsUUID() narrationId: string;
  @Type(() => Number) @IsInt() @Min(1) @Max(114) surahNumber: number;
  @IsOptional() @Transform(({ value }) => (value === '' ? undefined : Number(value))) @IsInt() @Min(1) @Max(286) ayah?: number;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم القارئ مطلوب' }) @MaxLength(150) reciter: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب مصدر التسجيل ورخصة استخدامه' }) @MaxLength(500) license: string;
}
class TrackDto {
  @IsUUID() narrationId: string;
  @IsEnum(TajweedTier) tajweedTier: TajweedTier;
  @Text(2000) plan?: string;
}
class MemorizationDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(114) surahNumber: number;
  @IsInt() @Min(1, { message: 'رقم الآية غير صحيح' }) @Max(286) fromAyah: number;
  @IsInt() @Min(1, { message: 'رقم الآية غير صحيح' }) @Max(286) toAyah: number;
  @IsDateString({}, { message: 'تاريخ البدء غير صحيح' }) startedOn: string;
  @IsOptional() @IsDateString({}, { message: 'تاريخ الإتمام غير صحيح' }) completedOn?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(5) mastery?: number | null;
  @Text(1000) teacherNote?: string;
  @IsOptional() @IsDateString({}, { message: 'تاريخ المراجعة غير صحيح' }) nextReviewOn?: string | null;
}
class ReviewDto {
  @IsDateString({}, { message: 'تاريخ المراجعة غير صحيح' }) reviewedOn: string;
  @IsInt({ message: 'حدد درجة الإتقان' }) @Min(1) @Max(5) mastery: number;
  @Text(1000) note?: string;
  @IsOptional() @IsDateString({}, { message: 'تاريخ المراجعة غير صحيح' }) nextReviewOn?: string | null;
}
class RecitationDto {
  @Type(() => Number) @IsInt() @Min(1) @Max(114) surahNumber: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'رقم الآية غير صحيح' }) @Max(286) fromAyah: number;
  @Type(() => Number) @IsInt() @Min(1, { message: 'رقم الآية غير صحيح' }) @Max(286) toAyah: number;
}
class GradeRecitationDto {
  @IsInt({ message: 'حدد درجة النطق' }) @Min(1) @Max(5) pronunciation: number;
  @IsInt({ message: 'حدد درجة المخارج' }) @Min(1) @Max(5) makharij: number;
  @IsInt({ message: 'حدد درجة التجويد' }) @Min(1) @Max(5) tajweed: number;
  @Text(2000) feedback?: string;
}
class QueueQuery {
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() reviewed?: boolean;
}
class RulesQuery {
  @IsUUID() narrationId: string;
}

const LINE_HINT = 'السطر يُكتب هكذا: رقم السورة|رقم الآية|نص الآية';

@Injectable()
export class QuranService {
  constructor(private prisma: PrismaService, private scope: ScopeService, private audit: AuditService, private notify: NotifyService, private files: FilesService, private learning: LearningService) {}

  // ------------------------------------------------------------ الروايات والسور

  async narrations(u: AuthUser) {
    const admin = u.permissions.includes('curriculum.manage');
    const rows = await this.prisma.quranNarration.findMany({
      where: admin ? {} : { isActive: true },
      orderBy: { order: 'asc' },
      include: { _count: { select: { verses: true, tajweedRules: true, audio: true, tracks: true } } },
    });
    return rows;
  }

  async saveNarration(u: AuthUser, d: NarrationDto | NewNarrationDto, id?: string) {
    if (d.status === 'APPROVED' && !(d.reviewerName && d.mushafSource)) throw new BadRequestException('لاعتماد الرواية اكتب مصدر المصحف واسم المختص الذي راجعها');
    if (d.isDefault && d.isActive === false) throw new BadRequestException('الرواية الافتراضية يجب أن تكون مفعّلة');
    const n = await this.prisma.$transaction(async (tx) => {
      if (d.isDefault) await tx.quranNarration.updateMany({ where: { isDefault: true, ...(id ? { id: { not: id } } : {}) }, data: { isDefault: false } });
      if (id) return tx.quranNarration.update({ where: { id }, data: d });
      const last = await tx.quranNarration.aggregate({ _max: { order: true } });
      return tx.quranNarration.create({ data: { ...(d as NewNarrationDto), order: (last._max.order ?? 0) + 1 } });
    });
    await this.audit.log({ userId: u.id, action: id ? 'QURAN_UPDATE' : 'QURAN_CREATE', entity: 'QuranNarration', entityId: n.id, details: { name: n.name, status: n.status, isActive: n.isActive } });
    return n;
  }

  private async narration(u: AuthUser, id: string) {
    const n = await this.prisma.quranNarration.findUnique({ where: { id } });
    if (!n || (!n.isActive && !u.permissions.includes('curriculum.manage'))) throw new NotFoundException('الرواية غير موجودة');
    return n;
  }

  async surahs(u: AuthUser, narrationId: string) {
    await this.narration(u, narrationId);
    const [rows, counts, verses, audio] = await Promise.all([
      this.prisma.quranSurah.findMany({ orderBy: { number: 'asc' } }),
      this.prisma.quranSurahCount.findMany({ where: { narrationId } }),
      this.prisma.quranVerse.groupBy({ by: ['surahNumber'], where: { narrationId }, _count: true }),
      this.prisma.quranAudio.groupBy({ by: ['surahNumber'], where: { narrationId, ...(u.role === 'PARENT' ? { status: 'APPROVED' } : {}) }, _count: true }),
    ]);
    const ayahs = new Map(counts.map((c) => [c.surahNumber, c.ayahCount]));
    const v = new Map(verses.map((c) => [c.surahNumber, c._count]));
    const a = new Map(audio.map((c) => [c.surahNumber, c._count]));
    return rows.map((s) => ({ number: s.number, surah: s.name, ayahCount: ayahs.get(s.number) ?? null, verses: v.get(s.number) ?? 0, audio: a.get(s.number) ?? 0 }));
  }

  async surah(u: AuthUser, narrationId: string, number: number) {
    const n = await this.narration(u, narrationId);
    const s = await this.prisma.quranSurah.findUnique({ where: { number } });
    if (!s) throw new NotFoundException('السورة غير موجودة');
    const staff = u.role !== 'PARENT';
    const [count, verses, audio] = await Promise.all([
      this.prisma.quranSurahCount.findUnique({ where: { narrationId_surahNumber: { narrationId, surahNumber: number } } }),
      // نص الرواية لا يصل إلى الأهل قبل اعتماد مختص لها
      staff || n.status === 'APPROVED' ? this.prisma.quranVerse.findMany({ where: { narrationId, surahNumber: number }, orderBy: { ayah: 'asc' }, select: { ayah: true, text: true } }) : [],
      this.prisma.quranAudio.findMany({ where: { narrationId, surahNumber: number, ...(staff ? {} : { status: 'APPROVED' }) }, orderBy: [{ reciter: 'asc' }, { ayah: 'asc' }], select: { id: true, ayah: true, reciter: true, license: true, status: true, reviewerName: true, attachmentId: true } }),
    ]);
    return { number, surah: s.name, narration: n.name, mushafSource: n.mushafSource, textStatus: n.status, ayahCount: count?.ayahCount ?? null, verses, audio };
  }

  /**
   * استيراد نص المصحف من ملف موثوق. لا نكتب نصاً قرآنياً في الكود.
   * كل سورة مستوردة تُستبدل كاملة، وتُرفض إن خالف عدد آياتها العدّ المعروف للرواية.
   */
  async importText(u: AuthUser, narrationId: string, d: ImportTextDto, file: Express.Multer.File) {
    if (!file) throw new BadRequestException('لم يتم اختيار ملف');
    const n = await this.narration(u, narrationId);
    const bySurah = new Map<number, string[]>();
    file.buffer.toString('utf8').split(/\r?\n/).forEach((raw, i) => {
      const line = raw.replace(/^\uFEFF/, '').trim();
      if (!line || line.startsWith('#')) return;
      const m = /^(\d{1,3})\|(\d{1,3})\|(.+)$/.exec(line);
      if (!m) throw new BadRequestException(`السطر ${i + 1} غير مفهوم. ${LINE_HINT}`);
      const surah = Number(m[1]);
      if (surah < 1 || surah > 114) throw new BadRequestException(`السطر ${i + 1}: رقم السورة غير صحيح`);
      const list = bySurah.get(surah) ?? [];
      if (Number(m[2]) !== list.length + 1) throw new BadRequestException(`السطر ${i + 1}: الآيات غير متتابعة في السورة ${surah}`);
      list.push(m[3].trim());
      bySurah.set(surah, list);
    });
    if (!bySurah.size) throw new BadRequestException(`لا توجد آيات في النص. ${LINE_HINT}`);
    const counts = await this.prisma.quranSurahCount.findMany({ where: { narrationId } });
    for (const [surah, list] of bySurah) {
      const c = counts.find((x) => x.surahNumber === surah);
      if (c && c.ayahCount !== list.length) throw new BadRequestException(`السورة ${surah}: في النص ${list.length} آية، والعدد المعتمد لهذه الرواية ${c.ayahCount}`);
    }
    const surahs = [...bySurah.keys()];
    await this.prisma.$transaction(
      async (tx) => {
        await tx.quranVerse.deleteMany({ where: { narrationId, surahNumber: { in: surahs } } });
        await tx.quranVerse.createMany({ data: [...bySurah].flatMap(([surahNumber, list]) => list.map((text, i) => ({ narrationId, surahNumber, ayah: i + 1, text }))) });
        const missing = surahs.filter((s) => !counts.some((c) => c.surahNumber === s));
        await tx.quranSurahCount.createMany({ data: missing.map((surahNumber) => ({ narrationId, surahNumber, ayahCount: bySurah.get(surahNumber)!.length })) });
        // نص جديد يعيد الرواية إلى المراجعة
        await tx.quranNarration.update({ where: { id: narrationId }, data: { mushafSource: d.source, status: 'REVIEW', reviewerName: null } });
        await this.audit.log({ userId: u.id, action: 'QURAN_UPDATE', entity: 'QuranNarration', entityId: narrationId, details: { name: n.name, source: d.source, surahs: surahs.length } }, tx);
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
    return { surahs: surahs.length, verses: [...bySurah.values()].reduce((a, l) => a + l.length, 0) };
  }

  // ------------------------------------------------------------ التجويد

  async rules(u: AuthUser, narrationId: string) {
    await this.narration(u, narrationId);
    const rows = await this.prisma.tajweedRule.findMany({ where: { narrationId }, orderBy: [{ tier: 'asc' }, { order: 'asc' }] });
    if (u.role !== 'PARENT') return rows;
    // قبل اعتماد المختص يرى الأهل العنوان فقط
    return rows.map((r) => (r.status === 'APPROVED' ? r : { id: r.id, narrationId, tier: r.tier, title: r.title, order: r.order, status: 'DRAFT', explanation: null, examples: null, source: null, reviewerName: null }));
  }

  async saveRule(u: AuthUser, d: RuleDto, id?: string) {
    await this.narration(u, d.narrationId);
    const old = id ? await this.prisma.tajweedRule.findUnique({ where: { id } }) : null;
    if (id && (!old || old.narrationId !== d.narrationId)) throw new NotFoundException('الحكم غير موجود في هذه الرواية');
    const last = await this.prisma.tajweedRule.aggregate({ where: { narrationId: d.narrationId, tier: d.tier }, _max: { order: true } });
    const data = { ...d, status: (d.explanation ? 'REVIEW' : 'DRAFT') as ContentStatus, reviewerName: null };
    const r = id ? await this.prisma.tajweedRule.update({ where: { id }, data }) : await this.prisma.tajweedRule.create({ data: { ...data, order: d.order ?? (last._max.order ?? -1) + 1 } });
    await this.audit.log({ userId: u.id, action: id ? 'QURAN_UPDATE' : 'QURAN_CREATE', entity: 'TajweedRule', entityId: r.id, details: { title: r.title } });
    return r;
  }

  async ruleStatus(u: AuthUser, id: string, d: ReviewStatusDto) {
    const r = await this.prisma.tajweedRule.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('الحكم غير موجود');
    if (d.status === 'APPROVED' && !(r.explanation && r.source && d.reviewerName)) throw new BadRequestException('للاعتماد يلزم الشرح والمرجع واسم المختص الذي راجعه');
    await this.prisma.tajweedRule.update({ where: { id }, data: { status: d.status, reviewerName: d.status === 'APPROVED' ? d.reviewerName : null } });
    await this.audit.log({ userId: u.id, action: d.status === 'APPROVED' ? 'QURAN_APPROVE' : 'QURAN_UPDATE', entity: 'TajweedRule', entityId: id, details: { title: r.title, status: d.status, reviewerName: d.reviewerName } });
    return { ok: true };
  }

  async deleteRule(u: AuthUser, id: string) {
    const r = await this.prisma.tajweedRule.delete({ where: { id } });
    await this.audit.log({ userId: u.id, action: 'QURAN_DELETE', entity: 'TajweedRule', entityId: id, details: { title: r.title } });
    return { ok: true };
  }

  // ------------------------------------------------------------ التسجيلات المرخصة

  async addAudio(u: AuthUser, d: AudioDto, file: Express.Multer.File) {
    await this.narration(u, d.narrationId);
    await this.checkRange(d.narrationId, d.surahNumber, d.ayah ?? 1, d.ayah ?? 1);
    const a = await this.files.saveMedia(u, file, ['audio']);
    const row = await this.prisma.quranAudio.create({ data: { ...d, attachmentId: a.id } });
    await this.audit.log({ userId: u.id, action: 'QURAN_CREATE', entity: 'QuranAudio', entityId: row.id, details: { surah: d.surahNumber, ayah: d.ayah, reciter: d.reciter } });
    return row;
  }

  async audioStatus(u: AuthUser, id: string, d: ReviewStatusDto) {
    if (d.status === 'APPROVED' && !d.reviewerName) throw new BadRequestException('اكتب اسم المختص الذي راجع التسجيل');
    const a = await this.prisma.quranAudio.update({ where: { id }, data: { status: d.status, reviewerName: d.status === 'APPROVED' ? d.reviewerName : null } });
    await this.audit.log({ userId: u.id, action: d.status === 'APPROVED' ? 'QURAN_APPROVE' : 'QURAN_UPDATE', entity: 'QuranAudio', entityId: id, details: { reciter: a.reciter, status: d.status, reviewerName: d.reviewerName } });
    return { ok: true };
  }

  async deleteAudio(u: AuthUser, id: string) {
    const a = await this.prisma.quranAudio.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('التسجيل غير موجود');
    await this.prisma.attachment.delete({ where: { id: a.attachmentId } });
    await this.audit.log({ userId: u.id, action: 'QURAN_DELETE', entity: 'QuranAudio', entityId: id, details: { reciter: a.reciter } });
    return { ok: true };
  }

  // ------------------------------------------------------------ الطالب

  private async checkRange(narrationId: string, surahNumber: number, from: number, to: number) {
    if (from > to) throw new BadRequestException('آية البداية بعد آية النهاية');
    const c = await this.prisma.quranSurahCount.findUnique({ where: { narrationId_surahNumber: { narrationId, surahNumber } } });
    if (c && to > c.ayahCount) throw new BadRequestException(`عدد آيات السورة ${c.ayahCount} فقط`);
  }

  /** المسار المحفوظ، وإلا فالرواية الافتراضية */
  private async track(studentId: string) {
    const t = await this.prisma.studentQuranTrack.findUnique({ where: { studentId }, include: { narration: true } });
    if (t) return t;
    const narration = await this.prisma.quranNarration.findFirst({ where: { isDefault: true, isActive: true } });
    if (!narration) throw new NotFoundException('لم تُحدَّد رواية افتراضية بعد');
    return { studentId, narrationId: narration.id, narration, tajweedTier: TajweedTier.FOUNDATION, plan: null };
  }

  private activeConsent(studentId: string) {
    return this.prisma.studentConsent.findFirst({ where: { studentId, type: 'VOICE_RECORDING', revokedAt: null }, orderBy: { grantedAt: 'desc' } });
  }

  async student(u: AuthUser, id: string) {
    await this.scope.assertStudentAccess(u, id);
    const quranStaff = u.role !== 'TEACHER' || (await this.scope.isQuranTeacher(u.teacherId!));
    const [t, records, recitations, consent] = await Promise.all([
      this.track(id),
      this.prisma.memorizationRecord.findMany({ where: { studentId: id }, orderBy: [{ completedOn: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], include: { surah: true, narration: { select: { name: true } }, reviews: { orderBy: { reviewedOn: 'desc' } } } }),
      quranStaff ? this.prisma.recitationSubmission.findMany({ where: { studentId: id }, orderBy: { createdAt: 'desc' }, take: 50, include: { surah: true, narration: { select: { name: true } } } }) : [],
      this.activeConsent(id),
    ]);
    const today = schoolToday();
    return {
      track: { narrationId: t.narrationId, narration: t.narration.name, narrationStatus: t.narration.status, tajweedTier: t.tajweedTier, plan: t.plan },
      canAssess: u.role === 'ADMIN' || (u.role === 'TEACHER' && quranStaff),
      consent: consent && { grantedAt: consent.grantedAt },
      memorization: records.map((r) => ({
        id: r.id,
        surahNumber: r.surahNumber,
        surah: r.surah.name,
        narration: r.narration.name,
        fromAyah: r.fromAyah,
        toAyah: r.toAyah,
        startedOn: r.startedOn,
        completedOn: r.completedOn,
        mastery: r.mastery,
        teacherNote: r.teacherNote,
        nextReviewOn: r.nextReviewOn,
        due: !!r.nextReviewOn && r.nextReviewOn <= today,
        reviews: r.reviews.map((v) => ({ id: v.id, reviewedOn: v.reviewedOn, mastery: v.mastery, note: v.note })),
      })),
      recitations: recitations.map((r) => this.recitationView(r)),
    };
  }

  private recitationView(r: Prisma.RecitationSubmissionGetPayload<{ include: { surah: true; narration: { select: { name: true } } } }>) {
    return { id: r.id, surah: r.surah.name, narration: r.narration.name, fromAyah: r.fromAyah, toAyah: r.toAyah, attachmentId: r.attachmentId, pronunciation: r.pronunciation, makharij: r.makharij, tajweed: r.tajweed, feedback: r.feedback, reviewedAt: r.reviewedAt, createdAt: r.createdAt };
  }

  private async assertQuranStaff(u: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    if (u.role === 'TEACHER' && !(await this.scope.isQuranTeacher(u.teacherId!))) throw new ForbiddenException('متابعة القرآن لمعلم القرآن المسؤول عن الطالب');
  }

  async setTrack(u: AuthUser, studentId: string, d: TrackDto) {
    await this.assertQuranStaff(u, studentId);
    const n = await this.prisma.quranNarration.findUnique({ where: { id: d.narrationId } });
    if (!n?.isActive) throw new BadRequestException('الرواية غير مفعّلة');
    const data = { narrationId: d.narrationId, tajweedTier: d.tajweedTier, plan: d.plan || null };
    await this.prisma.studentQuranTrack.upsert({ where: { studentId }, create: { studentId, ...data }, update: data });
    await this.audit.log({ userId: u.id, action: 'QURAN_TRACK', entity: 'Student', entityId: studentId, details: { narration: n.name, tier: d.tajweedTier } });
    await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'QURAN', title: 'تحديث خطة القرآن', body: n.name, link: '/parent/quran' });
    return { ok: true };
  }

  private memorizationData(d: MemorizationDto) {
    const startedOn = toDateOnly(d.startedOn);
    const completedOn = d.completedOn ? toDateOnly(d.completedOn) : null;
    if (completedOn && completedOn < startedOn) throw new BadRequestException('تاريخ الإتمام قبل تاريخ البدء');
    return { surahNumber: d.surahNumber, fromAyah: d.fromAyah, toAyah: d.toAyah, startedOn, completedOn, mastery: d.mastery ?? null, teacherNote: d.teacherNote || null, nextReviewOn: d.nextReviewOn ? toDateOnly(d.nextReviewOn) : null };
  }

  async saveMemorization(u: AuthUser, studentId: string, d: MemorizationDto, id?: string) {
    await this.assertQuranStaff(u, studentId);
    const old = id ? await this.prisma.memorizationRecord.findUnique({ where: { id } }) : null;
    if (id && old?.studentId !== studentId) throw new NotFoundException('سجل الحفظ غير موجود');
    // السجل يبقى على الرواية التي حُفظ بها حتى لو تغيّر مسار الطالب لاحقاً
    const narrationId = old?.narrationId ?? (await this.track(studentId)).narrationId;
    await this.checkRange(narrationId, d.surahNumber, d.fromAyah, d.toAyah);
    const data = this.memorizationData(d);
    const r = id ? await this.prisma.memorizationRecord.update({ where: { id }, data, include: { surah: true } }) : await this.prisma.memorizationRecord.create({ data: { ...data, studentId, narrationId }, include: { surah: true } });
    await this.audit.log({ userId: u.id, action: 'QURAN_MEMORIZATION', entity: 'Student', entityId: studentId, details: { surah: r.surah.name, from: r.fromAyah, to: r.toAyah, completed: !!r.completedOn } });
    if (r.completedOn && !old?.completedOn) {
      await this.learning.awardBadges(studentId);
      await this.notify.notify(await this.notify.guardianUserIds([studentId]), { type: 'QURAN', title: `أتمّ حفظ سورة ${r.surah.name}`, body: `الآيات ${r.fromAyah}–${r.toAyah}`, link: '/parent/quran' });
    }
    return { id: r.id };
  }

  async deleteMemorization(u: AuthUser, studentId: string, id: string) {
    await this.assertQuranStaff(u, studentId);
    const { count } = await this.prisma.memorizationRecord.deleteMany({ where: { id, studentId } });
    if (!count) throw new NotFoundException('سجل الحفظ غير موجود');
    await this.audit.log({ userId: u.id, action: 'QURAN_DELETE', entity: 'MemorizationRecord', entityId: id });
    return { ok: true };
  }

  async addReview(u: AuthUser, studentId: string, id: string, d: ReviewDto) {
    await this.assertQuranStaff(u, studentId);
    const r = await this.prisma.memorizationRecord.findUnique({ where: { id } });
    if (r?.studentId !== studentId) throw new NotFoundException('سجل الحفظ غير موجود');
    const reviewedOn = toDateOnly(d.reviewedOn);
    const nextReviewOn = d.nextReviewOn ? toDateOnly(d.nextReviewOn) : null;
    if (nextReviewOn && nextReviewOn <= reviewedOn) throw new BadRequestException('موعد المراجعة القادمة يجب أن يكون بعد تاريخ هذه المراجعة');
    await this.prisma.$transaction([
      this.prisma.memorizationReview.create({ data: { recordId: id, reviewedOn, mastery: d.mastery, note: d.note || null, nextReviewOn, reviewedById: u.id } }),
      this.prisma.memorizationRecord.update({ where: { id }, data: { mastery: d.mastery, nextReviewOn } }),
    ]);
    await this.audit.log({ userId: u.id, action: 'QURAN_MEMORIZATION', entity: 'Student', entityId: studentId, details: { review: id, mastery: d.mastery } });
    await this.learning.awardBadges(studentId);
    return { ok: true };
  }

  // ------------------------------------------------------------ موافقة ولي الأمر والتلاوة

  async grantConsent(u: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    if (!(await this.activeConsent(studentId))) {
      await this.prisma.studentConsent.create({ data: { studentId, type: 'VOICE_RECORDING', grantedById: u.id } });
      await this.audit.log({ userId: u.id, action: 'CONSENT_GRANT', entity: 'Student', entityId: studentId, details: { type: 'VOICE_RECORDING' } });
    }
    return { ok: true };
  }

  /** سحب الموافقة يحذف تسجيلات الطفل نهائياً */
  async revokeConsent(u: AuthUser, studentId: string) {
    await this.scope.assertStudentAccess(u, studentId);
    const deleted = await this.prisma.$transaction(async (tx) => {
      await tx.studentConsent.updateMany({ where: { studentId, type: 'VOICE_RECORDING', revokedAt: null }, data: { revokedAt: new Date() } });
      const { count } = await tx.attachment.deleteMany({ where: { recitation: { studentId } } });
      await this.audit.log({ userId: u.id, action: 'CONSENT_REVOKE', entity: 'Student', entityId: studentId, details: { type: 'VOICE_RECORDING', deleted: count } }, tx);
      return count;
    });
    return { deleted };
  }

  async submitRecitation(u: AuthUser, studentId: string, d: RecitationDto, file: Express.Multer.File) {
    await this.scope.assertStudentAccess(u, studentId);
    if (!(await this.activeConsent(studentId))) throw new ForbiddenException('يلزم أن توافق أولاً على تسجيل صوت طفلك');
    const pending = await this.prisma.recitationSubmission.count({ where: { studentId, reviewedAt: null } });
    if (pending >= 5) throw new BadRequestException('لديك خمس تلاوات بانتظار المعلم. انتظر تقييمها قبل إرسال غيرها');
    const t = await this.track(studentId);
    await this.checkRange(t.narrationId, d.surahNumber, d.fromAyah, d.toAyah);
    const a = await this.files.saveMedia(u, file, ['audio']);
    const r = await this.prisma.recitationSubmission.create({ data: { ...d, studentId, narrationId: t.narrationId, attachmentId: a.id }, include: { surah: true, narration: { select: { name: true } }, student: { select: { fullName: true } } } });
    await this.audit.log({ userId: u.id, action: 'RECITATION_SUBMIT', entity: 'Student', entityId: studentId, details: { surah: r.surah.name } });
    const teachers = await this.quranTeacherUserIds(studentId);
    // إن لم يُعيَّن معلم قرآن للمستوى بعد تصل التلاوة إلى الإدارة
    await this.notify.notify(teachers.length ? teachers : await this.notify.adminUserIds('learning.assess'), { type: 'QURAN', title: 'تلاوة جديدة بانتظار التقييم', body: `${r.student.fullName} · ${r.surah.name}`, link: teachers.length ? '/teacher/quran' : '/admin/quran' });
    return this.recitationView(r);
  }

  /** معلمو القرآن في مستوى الطالب */
  private async quranTeacherUserIds(studentId: string) {
    const enr = await this.scope.studentEnrollment(studentId);
    if (!enr) return [];
    const quran = { subject: { code: 'QURAN' } };
    const rows = await this.prisma.teacher.findMany({
      where: {
        AND: [
          { OR: [{ assignments: { some: { sectionSubject: { sectionId: enr.sectionId } } } }, { homeroomSections: { some: { id: enr.sectionId } } }] },
          { OR: [{ subjects: { some: quran } }, { assignments: { some: { sectionSubject: quran } } }] },
        ],
      },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  async recitations(u: AuthUser, reviewed?: boolean) {
    if (u.role === 'TEACHER' && !(await this.scope.isQuranTeacher(u.teacherId!))) return [];
    const rows = await this.prisma.recitationSubmission.findMany({
      where: { student: await this.scope.studentScopeWhere(u), reviewedAt: reviewed ? { not: null } : null },
      orderBy: { createdAt: reviewed ? 'desc' : 'asc' },
      take: 100,
      include: { surah: true, narration: { select: { name: true } }, student: { select: { id: true, fullName: true } } },
    });
    return rows.map((r) => ({ ...this.recitationView(r), student: r.student }));
  }

  async gradeRecitation(u: AuthUser, id: string, d: GradeRecitationDto) {
    const r = await this.prisma.recitationSubmission.findUnique({ where: { id }, include: { surah: true } });
    if (!r) throw new NotFoundException('التلاوة غير موجودة');
    await this.scope.assertRecitationAccess(u, r.studentId);
    await this.prisma.recitationSubmission.update({ where: { id }, data: { ...d, feedback: d.feedback || null, reviewedById: u.id, reviewedAt: new Date() } });
    await this.audit.log({ userId: u.id, action: 'RECITATION_GRADE', entity: 'Student', entityId: r.studentId, details: { surah: r.surah.name, ...d } });
    await this.notify.notify(await this.notify.guardianUserIds([r.studentId]), { type: 'QURAN', title: 'قيّم المعلم تلاوة طفلك', body: r.surah.name, link: '/parent/quran' });
    return { ok: true };
  }

  async deleteRecitation(u: AuthUser, id: string) {
    const r = await this.prisma.recitationSubmission.findUnique({ where: { id } });
    if (!r) throw new NotFoundException('التلاوة غير موجودة');
    await this.scope.assertRecitationAccess(u, r.studentId);
    await this.prisma.attachment.delete({ where: { id: r.attachmentId } });
    await this.audit.log({ userId: u.id, action: 'RECITATION_DELETE', entity: 'Student', entityId: r.studentId });
    return { ok: true };
  }
}

@ApiTags('أكاديمية القرآن الكريم')
@Controller('quran')
@RequirePermissions('learning.view')
export class QuranController {
  constructor(private s: QuranService) {}

  @Get('narrations') narrations(@CurrentUser() u: AuthUser) { return this.s.narrations(u); }
  @Post('narrations') @RequirePermissions('curriculum.manage') create(@CurrentUser() u: AuthUser, @Body() d: NewNarrationDto) { return this.s.saveNarration(u, d); }
  @Patch('narrations/:id') @RequirePermissions('curriculum.manage') update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: NarrationDto) { return this.s.saveNarration(u, d, id); }
  @Get('narrations/:id/surahs') surahs(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.surahs(u, id); }
  @Get('narrations/:id/surahs/:n') surah(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('n', ParseIntPipe) n: number) { return this.s.surah(u, id, n); }
  @Post('narrations/:id/import-text') @RequirePermissions('curriculum.manage') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT)) importText(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ImportTextDto, @UploadedFile() file: Express.Multer.File) { return this.s.importText(u, id, d, file); }

  @Get('rules') rules(@CurrentUser() u: AuthUser, @Query() q: RulesQuery) { return this.s.rules(u, q.narrationId); }
  @Post('rules') @RequirePermissions('curriculum.manage') createRule(@CurrentUser() u: AuthUser, @Body() d: RuleDto) { return this.s.saveRule(u, d); }
  @Put('rules/:id') @RequirePermissions('curriculum.manage') updateRule(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: RuleDto) { return this.s.saveRule(u, d, id); }
  @Post('rules/:id/status') @RequirePermissions('curriculum.manage') ruleStatus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReviewStatusDto) { return this.s.ruleStatus(u, id, d); }
  @Delete('rules/:id') @RequirePermissions('curriculum.manage') delRule(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteRule(u, id); }

  @Post('audio') @RequirePermissions('curriculum.manage') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT)) addAudio(@CurrentUser() u: AuthUser, @Body() d: AudioDto, @UploadedFile() file: Express.Multer.File) { return this.s.addAudio(u, d, file); }
  @Post('audio/:id/status') @RequirePermissions('curriculum.manage') audioStatus(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReviewStatusDto) { return this.s.audioStatus(u, id, d); }
  @Delete('audio/:id') @RequirePermissions('curriculum.manage') delAudio(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteAudio(u, id); }

  @Get('students/:id') student(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.student(u, id); }
  @Put('students/:id/track') @RequirePermissions('learning.assess') track(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: TrackDto) { return this.s.setTrack(u, id, d); }
  @Post('students/:id/memorization') @RequirePermissions('learning.assess') addMem(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: MemorizationDto) { return this.s.saveMemorization(u, id, d); }
  @Put('students/:id/memorization/:mid') @RequirePermissions('learning.assess') updMem(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('mid', ParseUUIDPipe) mid: string, @Body() d: MemorizationDto) { return this.s.saveMemorization(u, id, d, mid); }
  @Delete('students/:id/memorization/:mid') @RequirePermissions('learning.assess') delMem(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('mid', ParseUUIDPipe) mid: string) { return this.s.deleteMemorization(u, id, mid); }
  @Post('students/:id/memorization/:mid/reviews') @RequirePermissions('learning.assess') review(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Param('mid', ParseUUIDPipe) mid: string, @Body() d: ReviewDto) { return this.s.addReview(u, id, mid, d); }

  // الموافقة والتسجيل من حساب ولي الأمر وحده
  @Post('students/:id/consent') @Roles('PARENT') grant(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.grantConsent(u, id); }
  @Delete('students/:id/consent') @Roles('PARENT') revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.revokeConsent(u, id); }
  @Post('students/:id/recitations') @Roles('PARENT') @ApiConsumes('multipart/form-data') @UseInterceptors(FileInterceptor('file', MEDIA_LIMIT)) submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: RecitationDto, @UploadedFile() file: Express.Multer.File) { return this.s.submitRecitation(u, id, d, file); }

  @Get('recitations') @RequirePermissions('learning.assess') queue(@CurrentUser() u: AuthUser, @Query() q: QueueQuery) { return this.s.recitations(u, q.reviewed); }
  @Patch('recitations/:id') @RequirePermissions('learning.assess') grade(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: GradeRecitationDto) { return this.s.gradeRecitation(u, id, d); }
  @Delete('recitations/:id') @Roles('ADMIN', 'PARENT') delRecitation(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.deleteRecitation(u, id); }
}

@Module({ imports: [FilesModule, LearningModule], controllers: [QuranController], providers: [QuranService] })
export class QuranModule {}
