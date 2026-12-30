import { Body, Controller, Delete, Get, Headers, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, Equals, IsBoolean, IsDateString, IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { CurrentUser, RecentPassword, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ContractsService } from './contracts.service';
import { EXPENSE_CATEGORIES, ExpensesService } from './expenses.service';
import { PaymentsService } from './payments.service';
import { ProfitsService } from './profits.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const Nullable = () => ValidateIf((_, v) => v !== null && v !== undefined);
const MAX = 1_000_000_000;

class PageDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}
class ReasonDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(500) reason: string;
}

// ------------------------------------------------------------ حسابات الدفع والإثباتات
class AccountDto {
  @IsIn(['SHAM_CASH', 'BANK', 'CASH']) kind: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الحساب مطلوب' }) @MaxLength(100) name: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) holder?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) number?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) bankName?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(50) iban?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(20) swift?: string;
  @IsOptional() @Matches(/^[A-Z]{3}$/, { message: 'رمز العملة ثلاثة أحرف مثل USD' }) currency?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) instructions?: string;
  @Nullable() @IsUUID() qrId?: string | null;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
class ProofDto {
  @IsUUID() accountId: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsDateString({}, { message: 'تاريخ الدفع مطلوب' }) paidOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
  /** تلزم لكل طريقة إلا النقد */
  @IsOptional() @IsUUID('all', { message: 'أرفق صورة الإثبات' }) attachmentId?: string;
}
class ApproveProofDto {
  @IsOptional() @IsInt() @Min(1) @Max(MAX) amountMinor?: number;
}
class ProofQuery extends PageDto {
  @IsOptional() @IsIn(['PENDING', 'APPROVED', 'REJECTED']) status?: string;
}

@ApiTags('المالية')
@Controller('finance')
export class PaymentsController {
  constructor(private s: PaymentsService) {}
  @Get('accounts') accounts(@CurrentUser() u: AuthUser) { return this.s.accounts(u); }
  @Post('accounts') @RequirePermissions('finance.manage') add(@CurrentUser() u: AuthUser, @Body() d: AccountDto) { return this.s.saveAccount(u, null, d); }
  @Put('accounts/:id') @RequirePermissions('finance.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: AccountDto) { return this.s.saveAccount(u, id, d); }
  @Delete('accounts/:id') @RequirePermissions('finance.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeAccount(u, id); }
  @Post('invoices/:id/proof') submit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ProofDto) { return this.s.submit(u, id, d); }
  @Get('proofs') @RequirePermissions('finance.view') proofs(@Query() q: ProofQuery) { return this.s.proofs(q); }
  @Post('proofs/:id/approve') @HttpCode(200) @RequirePermissions('payments.approve') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ApproveProofDto) { return this.s.approve(u, id, d); }
  @Post('proofs/:id/reject') @HttpCode(200) @RequirePermissions('payments.approve') reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.reject(u, id, d.reason); }
}

// ------------------------------------------------------------ المصروفات وصافي الربح
class ExpenseDto {
  @IsUUID() requestId: string;
  @IsIn(EXPENSE_CATEGORIES) category: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب وصف المصروف' }) @MaxLength(200) title: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsDateString() spentOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(150) vendor?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
  @IsOptional() @IsUUID() receiptId?: string;
}
class ExpenseQuery extends PageDto {
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(EXPENSE_CATEGORIES) category?: string;
}
class RangeDto {
  @IsDateString() from: string;
  @IsDateString() to: string;
}

@ApiTags('المالية')
@Controller('finance')
export class ExpensesController {
  constructor(private s: ExpensesService) {}
  @Get('expenses') @RequirePermissions('finance.view') list(@Query() q: ExpenseQuery) { return this.s.list(q); }
  @Post('expenses') @RequirePermissions('expenses.manage') add(@CurrentUser() u: AuthUser, @Body() d: ExpenseDto) { return this.s.add(u, d); }
  @Post('expenses/:id/void') @HttpCode(200) @RequirePermissions('expenses.manage') void(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.void(u, id, d.reason); }
  @Get('net') @RequirePermissions('finance.view') net(@Query() q: RangeDto) { return this.s.report(q.from, q.to); }
}

// ------------------------------------------------------------ العقود
class ContractDto {
  @IsUUID() teacherId: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان العقد مطلوب' }) @MaxLength(200) title: string;
  @IsDateString({}, { message: 'تاريخ البداية مطلوب' }) startsOn: string;
  @Nullable() @IsDateString() endsOn?: string | null;
  @IsIn(['MONTHLY', 'PER_LESSON', 'PER_HOUR', 'MIXED']) payModel: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) monthlyMinor?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) rateMinor?: number;
  @Nullable() @IsIn(['PER_LESSON', 'PER_HOUR']) rateUnit?: string | null;
  @Nullable() @IsNumber() @Min(0) @Max(100) weeklyHours?: number | null;
  @Nullable() @IsInt() @Min(0) @Max(100) weeklyLessons?: number | null;
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(100) @IsUUID('all', { each: true }) sectionIds?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(10000) terms?: string;
  @Nullable() @IsUUID() fileId?: string | null;
}
class EndContractDto extends ReasonDto {
  @IsDateString() endsOn: string;
}
class SignContractDto {
  /** بصمة النص الذي عُرض على الموقّع */
  @IsString() @Matches(/^[0-9a-f]{64}$/) hash: string;
  @Trim() @IsString() @MinLength(3, { message: 'اكتب اسمك الكامل' }) @MaxLength(120) name: string;
  @IsOptional() @Trim() @IsString() @MaxLength(120) title?: string;
  /** أوامر حركة وخط وأرقام وحدها */
  @IsOptional() @IsString() @MinLength(40, { message: 'ارسم توقيعك كاملاً' }) @MaxLength(40000) @Matches(/^M[ML0-9. ]+$/) path?: string;
  @Equals(true, { message: 'وافق على العقد قبل توقيعه' }) agree: boolean;
}
class DraftQuery {
  @IsUUID() teacherId: string;
}
class ContractQuery {
  @IsOptional() @IsUUID() teacherId?: string;
}

@ApiTags('عقود المعلمين')
@Controller('contracts')
export class ContractsController {
  constructor(private s: ContractsService) {}
  /** المعلم يرى عقوده، والإدارة بصلاحيتها. التحقق في الخدمة */
  @Get() list(@CurrentUser() u: AuthUser, @Query() q: ContractQuery) { return this.s.list(u, q.teacherId); }
  /** بيانات المعلم جاهزة لعقد جديد */
  @Get('draft') @RequirePermissions('contracts.manage') draft(@Query() q: DraftQuery) { return this.s.draft(q.teacherId); }
  @Get(':id') @RequirePermissions('contracts.manage') one(@Param('id', ParseUUIDPipe) id: string) { return this.s.one(id); }
  @Post() @RequirePermissions('contracts.manage') add(@CurrentUser() u: AuthUser, @Body() d: ContractDto) { return this.s.save(u, null, d); }
  @Put(':id') @RequirePermissions('contracts.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ContractDto) { return this.s.save(u, id, d); }
  @Post(':id/activate') @HttpCode(200) @RequirePermissions('contracts.manage') activate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.activate(u, id); }
  @Post(':id/send') @HttpCode(200) @RequirePermissions('contracts.manage') send(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.send(u, id); }
  /** المعلم عن نفسه، وصاحب صلاحية العقود عن المنصة. التحقق في الخدمة */
  @Post(':id/sign') @HttpCode(200) @RecentPassword() sign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: SignContractDto, @Headers('user-agent') userAgent?: string) { return this.s.sign(u, id, { ...d, userAgent }); }
  @Post(':id/withdraw') @HttpCode(200) withdraw(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.withdraw(u, id, d.reason); }
  @Post(':id/end') @HttpCode(200) @RequirePermissions('contracts.manage') end(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: EndContractDto) { return this.s.end(u, id, d); }
  @Delete(':id') @RequirePermissions('contracts.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

// ------------------------------------------------------------ حصص الأرباح
class PartnerDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم المستفيد مطلوب' }) @MaxLength(150) name: string;
  @Nullable() @IsUUID() teacherId?: string | null;
  /** بالنقاط الأساسية: 1250 تعني 12.5% */
  @IsInt() @Min(1) @Max(10_000) shareBp: number;
  @IsDateString() startsOn: string;
  @Nullable() @IsDateString() endsOn?: string | null;
  @IsIn(['MONTHLY', 'QUARTERLY', 'YEARLY']) cadence: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) conditions?: string;
}
class PeriodDto {
  @IsIn(['MONTHLY', 'QUARTERLY', 'YEARLY']) cadence: string;
  @IsDateString() from: string;
}
class SharePayDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsDateString() paidOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
}

@ApiTags('حصص الأرباح')
@Controller('profits')
@RequirePermissions('profits.manage')
export class ProfitsController {
  constructor(private s: ProfitsService) {}
  @Get() overview() { return this.s.overview(); }
  @Post('partners') add(@CurrentUser() u: AuthUser, @Body() d: PartnerDto) { return this.s.savePartner(u, null, d); }
  @Put('partners/:id') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: PartnerDto) { return this.s.savePartner(u, id, d); }
  @Post('periods') @HttpCode(200) prepare(@CurrentUser() u: AuthUser, @Body() d: PeriodDto) { return this.s.prepare(u, d); }
  @Post('periods/:id/approve') @HttpCode(200) approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.approve(u, id); }
  @Post('shares/:id/pay') @HttpCode(200) pay(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: SharePayDto) { return this.s.pay(u, id, d); }
}
