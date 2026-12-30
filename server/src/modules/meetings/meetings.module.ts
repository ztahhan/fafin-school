import { Body, Controller, Delete, Get, Global, HttpCode, Injectable, Module, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { PrismaService } from '../../prisma/prisma.service';
import { ZoomService } from '../zoom/zoom.module';
import { MeetingsService } from './meetings.service';
import { Provider, PROVIDERS } from './providers';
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

/** تغيير المزوّد ينقل اجتماعات الحصص القادمة إليه، بلا تعديل في الكود */
@Injectable()
export class MeetingSwitch {
  constructor(private prisma: PrismaService, private zoom: ZoomService) {}
  async after(teacherIds: string[]) {
    const ids = (await this.prisma.scheduledLesson.findMany({ where: { teacherId: { in: teacherIds }, status: 'SCHEDULED', online: true, startsAt: { gt: new Date(Date.now() + 5 * 60_000) }, OR: [{ zoom: { status: { not: 'STARTED' } } }, { meeting: { isNot: null } }] }, select: { id: true } })).map((l) => l.id);
    if (!ids.length) return;
    await this.zoom.release(ids);
    await this.zoom.prepareLessons(ids, { quiet: true });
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
  async callback(@CurrentUser() u: AuthUser, @Body() d: CallbackDto) { const r = await this.s.callback(u, d.code, d.state); if (u.teacherId) await this.moved.after([u.teacherId]); return r; }
  @Delete('accounts/:id') @RequirePermissions('lessons.manage')
  async disconnect(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { const r = await this.s.disconnect(u, id); await this.moved.after(r.teacherIds); return { message: r.message }; }
  @Get('mine') @RequirePermissions('lessons.manage') mine(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Put('mine') @RequirePermissions('lessons.manage')
  async choose(@CurrentUser() u: AuthUser, @Body() d: ChoiceDto) { const r = await this.s.choose(u, u.teacherId ?? '', d); await this.moved.after([u.teacherId!]); return r; }
}

@Global()
@Module({ imports: [MeetingsCoreModule], controllers: [MeetingsController], providers: [MeetingSwitch] })
export class MeetingsModule {}
