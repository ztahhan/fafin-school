import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './common/decorators';
import { PrismaService } from './prisma/prisma.service';

/** لخدمات المراقبة: يجيب 200 ما دام الخادم وقاعدة البيانات يعملان، ولا يكشف أي تفصيل */
@ApiTags('الحالة')
@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}
  @Public() @SkipThrottle() @Get() async health() {
    try { await this.prisma.$queryRaw`SELECT 1`; } catch { throw new ServiceUnavailableException('قاعدة البيانات لا تستجيب'); }
    return { status: 'ok' };
  }
}
