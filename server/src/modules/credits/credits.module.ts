import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, NotEquals } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { CreditsService } from './credits.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const TYPES = ['GRANTED', 'RESERVED', 'COMPLETED', 'CONSUMED', 'CANCELLED', 'REFUNDED', 'RESCHEDULED', 'REPLACED', 'ADJUSTED', 'EXPIRED', 'CARRIED'];
class DecideDto {
  @IsIn(['CONSUME', 'REFUND']) action: 'CONSUME' | 'REFUND';
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class AdjustDto {
  /** مفتاح العملية: الضغط المزدوج لا يكررها */
  @IsUUID() requestId: string;
  @IsInt() @Min(-500) @Max(500) @NotEquals(0) quantity: number;
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class UnusedDto {
  @IsIn(['EXPIRE', 'CARRY']) action: 'EXPIRE' | 'CARRY';
}
class LedgerQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @IsIn(TYPES) type?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
}

@ApiTags('رصيد الحصص')
@Controller('credits')
export class CreditsController {
  constructor(private s: CreditsService) {}
  /** الإدارة المالية، أو ولي الأمر لأبنائه. الفحص في الخدمة */
  @Get('students/:id') student(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.student(u, id); }
  @Get('ledger') @RequirePermissions('finance.view') ledger(@Query() q: LedgerQuery) { return this.s.ledger(q); }
  @Get('decisions') @RequirePermissions('finance.view') decisions() { return this.s.decisions(); }
  @Post('uses/:id/decide') @HttpCode(200) @RequirePermissions('subscriptions.manage') decide(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: DecideDto) { return this.s.decide(u, id, d.action, d.reason); }
  @Post('buckets/:id/adjust') @HttpCode(200) @RequirePermissions('subscriptions.manage') adjust(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: AdjustDto) { return this.s.adjust(u, id, d); }
  @Post('buckets/:id/unused') @HttpCode(200) @RequirePermissions('subscriptions.manage') unused(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: UnusedDto) { return this.s.unused(u, id, d.action); }
  @Post('plans/:id/grant') @HttpCode(200) @RequirePermissions('subscriptions.manage') grant(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.grantExisting(u, id); }
}

@Global()
@Module({ controllers: [CreditsController], providers: [CreditsService], exports: [CreditsService] })
export class CreditsModule {}
