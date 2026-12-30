import { Body, Controller, Delete, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Request } from 'express';
import { CurrentUser, Public, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ZoomService } from './zoom.service';

export { ZoomService } from './zoom.service';

class HostDto {
  @IsEmail({}, { message: 'اكتب بريداً إلكترونياً صحيحاً' }) @MaxLength(150) email: string;
  @IsOptional() @IsString() @MaxLength(100) name?: string;
}
class HostUpdateDto {
  @IsBoolean() isActive: boolean;
}
class MeetingDto {
  @IsOptional() @IsUUID() hostId?: string;
}

@ApiTags('زوم')
@Controller()
export class ZoomController {
  constructor(private s: ZoomService) {}
  @Get('zoom') @RequirePermissions('zoom.manage') status() { return this.s.status(); }
  @Post('zoom/hosts') @RequirePermissions('zoom.manage') add(@CurrentUser() u: AuthUser, @Body() d: HostDto) { return this.s.addHost(u, d); }
  @Patch('zoom/hosts/:id') @RequirePermissions('zoom.manage') set(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: HostUpdateDto) { return this.s.setHost(u, id, d.isActive); }
  @Post('zoom/hosts/:id/check') @HttpCode(200) @RequirePermissions('zoom.manage') check(@Param('id', ParseUUIDPipe) id: string) { return this.s.checkHost(id); }
  @Delete('zoom/hosts/:id') @RequirePermissions('zoom.manage') del(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeHost(u, id); }

  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('zoom/lessons/:id/join') @HttpCode(200) @RequirePermissions('timetable.view') join(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.join(u, id); }
  /** رابط الدخول للنسخ، لمن له حق في الحصة فقط */
  @Get('zoom/lessons/:id/link') @RequirePermissions('timetable.view') link(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.link(u, id); }
  @Get('zoom/lessons/:id/meeting') @RequirePermissions('lessons.manage') meeting(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.meeting(u, id); }
  @Post('zoom/lessons/:id/meeting') @HttpCode(200) @RequirePermissions('lessons.manage') setMeeting(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: MeetingDto) { return this.s.setMeeting(u, id, d.hostId); }
  @Post('zoom/lessons/:id/meeting/sync') @HttpCode(200) @RequirePermissions('lessons.manage') sync(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.sync(u, id); }
  @Delete('zoom/lessons/:id/meeting') @RequirePermissions('lessons.manage') removeMeeting(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeMeeting(u, id); }

  @Public() @Post('public/zoom/webhook') @HttpCode(200)
  hook(@Req() req: RawBodyRequest<Request>) { return this.s.webhook(req.rawBody, req.header('x-zm-signature'), req.header('x-zm-request-timestamp')); }
}

@Global()
@Module({ controllers: [ZoomController], providers: [ZoomService], exports: [ZoomService] })
export class ZoomModule {}
