import { Body, Controller, Delete, Get, HttpCode, Module, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { AuthUser } from '../../common/auth-user';
import { CurrentUser, Public } from '../../common/decorators';
import { PushService } from '../../core/push.service';
import { PrismaService } from '../../prisma/prisma.service';
import { PlayService } from './play.service';

class TokenDto {
  @IsString() @IsNotEmpty() @MaxLength(4096) token: string;
}
class DeviceDto extends TokenDto {
  @IsIn(['ar', 'en']) lang: string;
}

@ApiTags('تطبيق الهاتف')
@Controller()
export class AppClientController {
  constructor(private prisma: PrismaService, private push: PushService, private play: PlayService) {}

  /** أقل إصدار مسموح، لإيقاف نسخة فيها عطل خطير من الخادم */
  @Public() @Get('app/config') config() {
    return { minVersion: Number(process.env.APP_MIN_VERSION) || 1, push: this.push.enabled, billing: this.play.enabled };
  }

  /** الرمز لجهاز واحد: دخول حساب آخر من الهاتف نفسه ينقل الإشعارات إليه */
  @Post('devices') @HttpCode(200) async add(@CurrentUser() u: AuthUser, @Body() d: DeviceDto) {
    const { tokenVersion: ver } = await this.prisma.user.findUniqueOrThrow({ where: { id: u.id }, select: { tokenVersion: true } });
    const data = { userId: u.id, lang: d.lang, ver, seenAt: new Date() };
    await this.prisma.pushDevice.upsert({ where: { token: d.token }, update: data, create: { token: d.token, ...data } });
    return { ok: true };
  }
  @Delete('devices') async remove(@CurrentUser() u: AuthUser, @Body() d: TokenDto) {
    await this.prisma.pushDevice.deleteMany({ where: { token: d.token, userId: u.id } });
    return { ok: true };
  }

  @Get('play/catalog') catalog(@CurrentUser() u: AuthUser) { return this.play.catalog(u); }
  @Throttle({ default: { limit: 20, ttl: 60_000 } }) @Post('play/purchases') @HttpCode(200) claim(@CurrentUser() u: AuthUser, @Body() d: TokenDto) { return this.play.claim(u, d.token); }
}

@Module({ controllers: [AppClientController], providers: [PlayService], exports: [PlayService] })
export class AppClientModule {}
