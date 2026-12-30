import { Body, Controller, Delete, Get, Global, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { ZoomService } from '../zoom/zoom.module';
import { MeetingsService } from './meetings.service';
import { Provider, PROVIDERS } from './providers';
import { SYNC_STATES } from './sync.service';
import { MeetingsCoreModule } from './core.module';

const opt = () => ValidateIf((_, v) => v !== null && v !== undefined);
class ConnectDto { @IsIn(PROVIDERS, { message: 'اختر Google Meet أو Zoom' }) provider: Provider }
class CallbackDto {
  @IsString() @IsNotEmpty() @MaxLength(4000) code: string;
  @IsString() @IsNotEmpty() @MaxLength(2000) state: string;
}
class AccountDto {
  @opt() @IsInt() @Min(5) @Max(1800) maxMinutes?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(120) breakMinutes?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class ChoiceDto {
  @IsIn(['CENTRAL', 'LINK', ...PROVIDERS]) provider: string;
  @opt() @IsUUID() accountId?: string | null;
  @opt() @IsString() @MaxLength(500) link?: string | null;
}

class SettingsDto {
  @IsBoolean() zoomEnabled: boolean;
  @IsBoolean() googleEnabled: boolean;
  @IsIn(PROVIDERS) defaultProvider: string;
  @IsBoolean() autoCreate: boolean;
  @IsBoolean() autoReschedule: boolean;
  @IsBoolean() autoCancel: boolean;
  @IsBoolean() autoNotify: boolean;
  @IsBoolean() waitingRoom: boolean;
  @IsBoolean() passcode: boolean;
  @IsBoolean() muteOnEntry: boolean;
}
class SyncQuery {
  @IsOptional() @IsIn(PROVIDERS) provider?: string;
  @IsOptional() @IsIn(SYNC_STATES) state?: string;
}
class LogQuery { @IsOptional() @IsIn(['true', 'false']) failed?: string }
class OptionsQuery { @IsOptional() @IsUUID() teacherId?: string }

/** تغيير المزوّد ينقل اجتماعات الحصص القادمة إليه، بلا تعديل في الكود */
@Injectable()
export class MeetingSwitch {
  constructor(private prisma: PrismaService, readonly zoom: ZoomService) {}
  async after(teacherIds: string[], lessonIds: string[] = []) {
    const ids = (await this.prisma.scheduledLesson.findMany({ where: { status: 'SCHEDULED', online: true, startsAt: { gt: new Date(Date.now() + 5 * 60_000) }, OR: [{ id: { in: lessonIds } }, { teacherId: { in: teacherIds }, OR: [{ zoom: { status: { not: 'STARTED' } } }, { meeting: { status: { not: 'STARTED' } } }, { meeting: null, zoom: null, meetingSync: { isNot: null } }] }] }, select: { id: true } })).map((l) => l.id);
    if (ids.length) await this.zoom.moved(ids);
  }
}

@ApiTags('حسابات الاجتماعات')
@Controller('meetings')
export class MeetingsController {
  constructor(private s: MeetingsService, private moved: MeetingSwitch) {}
  @Get('accounts') @RequirePermissions('zoom.manage') overview() { return this.s.overview(); }
  @Patch('accounts/:id') @RequirePermissions('zoom.manage') save(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: AccountDto) { return this.s.saveAccount(u, id, d); }
  @Post('accounts/:id/check') @HttpCode(200) @RequirePermissions('zoom.manage') check(@Param('id', ParseUUIDPipe) id: string) { return this.s.check(id); }
  @Put('teachers/:id') @RequirePermissions('zoom.manage')
  async teacher(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ChoiceDto) { const r = await this.s.choose(u, id, d); await this.moved.after([id]); return r; }

  // المعلم يدير حسابه، والإدارة تربط حسابات المنصة
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('connect') @HttpCode(200) @RequirePermissions('lessons.manage') connect(@CurrentUser() u: AuthUser, @Body() d: ConnectDto) { return this.s.connect(u, d.provider); }
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('callback') @HttpCode(200) @RequirePermissions('lessons.manage')
  async callback(@CurrentUser() u: AuthUser, @Body() d: CallbackDto) { const r = await this.s.callback(u, d.code, d.state); if (u.teacherId) await this.moved.after([u.teacherId]); else await this.moved.zoom.maintain(); return r; }
  @Delete('accounts/:id') @RequirePermissions('lessons.manage')
  async disconnect(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { const r = await this.s.disconnect(u, id); await this.moved.after(r.teacherIds, r.lessonIds); return { message: r.message }; }
  // إعدادات المنصة ولوحة المزامنة
  @Get('settings') @RequirePermissions('zoom.manage') settings() { return this.s.settings(); }
  /** ما كان ينتظر منصة مفعّلة يُنشأ الآن */
  @Put('settings') @RequirePermissions('zoom.manage') async saveSettings(@CurrentUser() u: AuthUser, @Body() d: SettingsDto) { const r = await this.s.saveSettings(u, d); await this.moved.zoom.maintain(); return r; }
  @Get('sync') @RequirePermissions('zoom.manage') list(@Query() q: SyncQuery) { return this.s.list(q); }
  @Get('log') @RequirePermissions('zoom.manage') logs(@Query() q: LogQuery) { return this.s.logs({ failed: q.failed === 'true' }); }
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('sync/:lessonId/retry') @HttpCode(200) @RequirePermissions('zoom.manage') retry(@CurrentUser() u: AuthUser, @Param('lessonId', ParseUUIDPipe) id: string) { return this.moved.zoom.retry(u, id); }
  @Get('options') @RequirePermissions('lessons.manage') options(@CurrentUser() u: AuthUser, @Query() q: OptionsQuery) { return this.s.choices(u, q.teacherId); }
  @Get('mine') @RequirePermissions('lessons.manage') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Put('mine') @RequirePermissions('lessons.manage')
  async choose(@CurrentUser() u: AuthUser, @Body() d: ChoiceDto) { const r = await this.s.choose(u, u.teacherId ?? '', d); await this.moved.after([u.teacherId!]); return r; }
}

@Global()
@Module({ imports: [MeetingsCoreModule], controllers: [MeetingsController], providers: [MeetingSwitch], exports: [MeetingSwitch] })
export class MeetingsModule {}
