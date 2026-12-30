import { Body, Controller, Delete, Get, Global, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CompensationModel, PaymentMethod } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, ArrayUnique, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, NotEquals, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { FinanceService } from './finance.service';
import { MarketingService } from './marketing.service';
import { PayrollService } from './payroll.service';
import { PricingService } from './pricing.service';
import { ContractsController, ExpensesController, PaymentsController, ProfitsController } from './accounting.controllers';
import { ContractsService } from './contracts.service';
import { ExpensesService } from './expenses.service';
import { PaymentsService } from './payments.service';
import { ProfitsService } from './profits.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
/** 10 ملايين من العملة: حد يمنع أصفاراً زائدة بالخطأ ويبقى ضمن مدى العدد في قاعدة البيانات */
const MAX = 1_000_000_000;

class SettingsDto {
  @IsOptional() @Matches(/^[A-Z]{3}$/, { message: 'رمز العملة ثلاثة أحرف مثل USD' }) currency?: string;
  @IsOptional() @Matches(/^[A-Z0-9]{1,10}$/, { message: 'بادئة الفاتورة أحرف إنكليزية كبيرة أو أرقام' }) invoicePrefix?: string;
  @IsOptional() @IsInt() @Min(0) @Max(120) invoiceDueDays?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(1000) paymentInstructions?: string;
  @IsOptional() @IsBoolean() referralEnabled?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) referralRewardMinor?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) referralMinPaidMinor?: number;
  @IsOptional() @IsBoolean() teachersSeeEarnings?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(100) payAllAbsentPercent?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) payCancelledPercent?: number;
  @IsOptional() @IsInt() @Min(0) @Max(100) maxDiscountPercent?: number;
  @IsOptional() @IsBoolean() trialEnabled?: boolean;
}
const OUTCOMES = ['CONSUME', 'REFUND'];
/** ما تركته الإدارة فارغاً لا يُخمَّن: يظهر في قائمة القرارات */
class CreditRulesDto {
  @IsOptional() @IsIn(OUTCOMES) absent?: 'CONSUME' | 'REFUND';
  @IsOptional() @IsIn(OUTCOMES) excused?: 'CONSUME' | 'REFUND';
  @IsOptional() @IsIn(OUTCOMES) platformCancel?: 'CONSUME' | 'REFUND';
  @IsOptional() @IsIn(OUTCOMES) familyCancelEarly?: 'CONSUME' | 'REFUND';
  @IsOptional() @IsIn(OUTCOMES) familyCancelLate?: 'CONSUME' | 'REFUND';
  @IsOptional() @IsInt() @Min(0) @Max(168) cancelHours?: number;
  @IsOptional() @IsIn(['EXPIRE', 'CARRY']) unused?: 'EXPIRE' | 'CARRY';
}
class PlanDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الباقة مطلوب' }) @MaxLength(100) name: string;
  @IsOptional() @Trim() @IsString() @MaxLength(500) description?: string;
  @IsInt() @Min(0) @Max(MAX) priceMinor: number;
  @IsInt() @Min(1) @Max(24) months: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
  @IsOptional() @Trim() @Matches(/^([a-z0-9][a-z0-9._]{0,99})?$/, { message: 'معرّف منتج Google Play غير صحيح' }) playProductId?: string;
  /** فارغ: الباقة لا تعدّ الحصص */
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsInt() @Min(1) @Max(500) lessonCredits?: number | null;
  @IsOptional() @IsIn(['TOTAL', 'MONTH']) creditPeriod?: string;
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(['CLASS', 'GROUP', 'INDIVIDUAL'], { each: true }) creditKinds?: string[];
  @IsOptional() @ValidateNested() @Type(() => CreditRulesDto) creditRules?: CreditRulesDto;
  /** السعر لهذا العدد من الأسابيع. فارغ: باقة بالأشهر */
  @ValidateIf((_, v) => v !== null && v !== undefined) @IsInt() @Min(1) @Max(52) weeks?: number | null;
  /** وحدة السعر. MONTH: months شهراً، كل شهر أربعة أسابيع. YEAR: سنة واحدة */
  @IsOptional() @IsIn(['WEEK', 'MONTH', 'YEAR']) period?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60) note?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(60) noteEn?: string;
  @IsOptional() @IsIn(['GENERAL', 'SUBJECT', 'BUNDLE', 'CUSTOM']) kind?: string;
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID('all', { each: true }) gradeLevelIds?: string[];
  @IsOptional() @IsBoolean() showOnSite?: boolean;
}
class RuleDto {
  @IsIn(['SIBLING', 'OFFER', 'SPECIAL']) kind: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الخصم مطلوب' }) @MaxLength(100) name: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) nameEn?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(300) description?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(300) descriptionEn?: string;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(100) percent?: number | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(MAX) amountMinor?: number | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(MAX) maxMinor?: number | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(2) @Max(10) siblingNo?: number | null;
  @ValidateIf((_, v) => v != null) @IsUUID() guardianId?: string | null;
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID('all', { each: true }) planIds?: string[];
  @IsOptional() @IsArray() @ArrayUnique() @IsUUID('all', { each: true }) gradeLevelIds?: string[];
  @IsOptional() @IsDateString() startsOn?: string;
  @IsOptional() @IsDateString() endsOn?: string;
  @IsOptional() @IsBoolean() firstInvoiceOnly?: boolean;
  @IsOptional() @IsBoolean() stackable?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() showOnSite?: boolean;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
class QuoteDto {
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(52) weeks?: number;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() guardianId?: string;
  @IsOptional() @IsUUID() gradeLevelId?: string;
  @IsOptional() @IsInt() @Min(1) @Max(10) siblingNo?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(30) discountCode?: string;
}
class PageQuery {
  @IsOptional() @IsIn(['PENDING', 'ACTIVE', 'UPCOMING', 'ENDING', 'EXPIRED', 'CANCELLED', 'OPEN', 'PAID', 'VOID', 'OVERDUE']) state?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsUUID() studentId?: string;
  @IsOptional() @IsUUID() guardianId?: string;
  @IsOptional() @Type(() => Number) @IsInt() page?: number;
  @IsOptional() @Type(() => Number) @IsInt() pageSize?: number;
}
class SubscribeDto {
  @IsUUID() studentId: string;
  /** باقة، أو مواد يُحسب لها أرخص سعر */
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(20) @IsUUID('all', { each: true }) subjectIds?: string[];
  @IsOptional() @IsInt() @Min(1) @Max(52) weeks?: number;
  @IsDateString() startsOn: string;
  @IsOptional() @IsUUID() guardianId?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(30) discountCode?: string;
}
class RenewDto {
  @IsOptional() @Trim() @IsString() @MaxLength(30) discountCode?: string;
}
class ReasonDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class LineDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200) text: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
}
class InvoiceDto {
  @IsUUID() guardianId: string;
  @IsArray() @ArrayNotEmpty({ message: 'أضف بنداً واحداً على الأقل' }) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => LineDto) lines: LineDto[];
  @IsOptional() @IsDateString() dueOn?: string;
}
class PayDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsEnum(PaymentMethod) method: PaymentMethod;
  @IsDateString() receivedOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(300) note?: string;
  @IsOptional() @IsBoolean() failed?: boolean;
}
class RefundDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsEnum(PaymentMethod) method: PaymentMethod;
  @IsDateString() receivedOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) note: string;
}
class SignedAmountDto {
  @IsInt() @Min(-MAX) @Max(MAX) @NotEquals(0) amountMinor: number;
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class RangeQuery {
  @IsDateString() from: string;
  @IsDateString() to: string;
}

@ApiTags('المالية')
@Controller('finance')
export class FinanceController {
  constructor(private s: FinanceService) {}
  @Get('my') my(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Get('settings') @RequirePermissions('finance.view') settings() { return this.s.settings(); }
  @Patch('settings') @RequirePermissions('finance.manage') update(@CurrentUser() u: AuthUser, @Body() d: SettingsDto) { return this.s.updateSettings(u, d); }
  @Get('plans') @RequirePermissions('finance.view') plans() { return this.s.plans(); }
  @Post('plans') @RequirePermissions('finance.manage') addPlan(@CurrentUser() u: AuthUser, @Body() d: PlanDto) { return this.s.savePlan(u, null, d); }
  @Put('plans/:id') @RequirePermissions('finance.manage') editPlan(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: PlanDto) { return this.s.savePlan(u, id, d); }
  @Delete('plans/:id') @RequirePermissions('finance.manage') delPlan(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removePlan(u, id); }
  @Get('subscriptions') @RequirePermissions('finance.view') subs(@Query() q: PageQuery) { return this.s.subscriptions(q); }
  @Post('subscriptions') @RequirePermissions('subscriptions.manage') sub(@CurrentUser() u: AuthUser, @Body() d: SubscribeDto) { return this.s.subscribe(u, d); }
  @Post('subscriptions/:id/renew') @RequirePermissions('subscriptions.manage') renew(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: RenewDto) { return this.s.renew(u, id, d); }
  @Post('subscriptions/:id/cancel') @HttpCode(200) @RequirePermissions('subscriptions.manage') cancel(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.cancelSubscription(u, id, d.reason); }
  @Get('invoices') @RequirePermissions('finance.view') invoices(@Query() q: PageQuery) { return this.s.invoices(q); }
  @Post('invoices') @RequirePermissions('finance.manage') invoice(@CurrentUser() u: AuthUser, @Body() d: InvoiceDto) { return this.s.createInvoice(u, d); }
  @Get('invoices/:id') one(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.invoice(u, id); }
  @Post('invoices/:id/pay') @HttpCode(200) @RequirePermissions('finance.manage') pay(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: PayDto) { return this.s.pay(u, id, d); }
  @Post('invoices/:id/refund') @HttpCode(200) @RequirePermissions('finance.manage') refund(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: RefundDto) { return this.s.refund(u, id, d); }
  @Post('invoices/:id/void') @HttpCode(200) @RequirePermissions('finance.manage') voidIt(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.voidInvoice(u, id, d.reason); }
  @Post('credit/:guardianId') @HttpCode(200) @RequirePermissions('finance.manage') credit(@CurrentUser() u: AuthUser, @Param('guardianId', ParseUUIDPipe) id: string, @Body() d: SignedAmountDto) { return this.s.addCredit(u, id, d); }
  @Get('report') @RequirePermissions('finance.view') report(@Query() q: RangeQuery) { return this.s.report(q.from, q.to); }
}

class CodeDto {
  @Trim() @Matches(/^[A-Za-z0-9_-]{3,30}$/, { message: 'الرمز من 3 إلى 30 حرفاً إنكليزياً أو رقماً' }) code: string;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(100) percent?: number | null;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(MAX) amountMinor?: number | null;
  @IsOptional() @IsDateString() startsOn?: string;
  @IsOptional() @IsDateString() endsOn?: string;
  @ValidateIf((_, v) => v != null) @IsInt() @Min(1) @Max(1_000_000) maxUses?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(1000) maxPerGuardian?: number;
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) planIds?: string[];
  @IsOptional() @IsBoolean() firstPaymentOnly?: boolean;
  @IsOptional() @IsBoolean() stackable?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @ValidateIf((_, v) => v != null) @IsUUID() campaignId?: string | null;
}
class CheckDto {
  @Trim() @IsString() @MaxLength(30) code: string;
  @IsUUID() guardianId: string;
  @IsUUID() planId: string;
}
class CampaignDto {
  @Trim() @IsString() @IsNotEmpty({ message: 'اسم الحملة مطلوب' }) @MaxLength(100) name: string;
  @Matches(/^[a-z0-9-]{2,40}$/, { message: 'رابط الحملة أحرف إنكليزية صغيرة وأرقام وشرطات' }) slug: string;
  @Trim() @IsString() @IsNotEmpty() @MaxLength(50) channel: string;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) costMinor?: number;
  @IsOptional() @IsDateString() startsOn?: string;
  @IsOptional() @IsDateString() endsOn?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class LinkDto {
  @Trim() @IsString() @MaxLength(20) code: string;
  @IsUUID() guardianId: string;
}

@ApiTags('التسويق')
@Controller('marketing')
@RequirePermissions('marketing.manage')
export class MarketingController {
  constructor(private s: MarketingService) {}
  @Get('codes') codes() { return this.s.codes(); }
  @Post('codes') addCode(@CurrentUser() u: AuthUser, @Body() d: CodeDto) { return this.s.saveCode(u, null, d); }
  @Put('codes/:id') editCode(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: CodeDto) { return this.s.saveCode(u, id, d); }
  @Get('campaigns') campaigns() { return this.s.campaigns(); }
  @Post('campaigns') addCampaign(@CurrentUser() u: AuthUser, @Body() d: CampaignDto) { return this.s.saveCampaign(u, null, d); }
  @Put('campaigns/:id') editCampaign(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: CampaignDto) { return this.s.saveCampaign(u, id, d); }
  @Get('sources') sources() { return this.s.sources(); }
  @Get('referrals') referrals() { return this.s.referrals(); }
  @Post('referrals') link(@CurrentUser() u: AuthUser, @Body() d: LinkDto) { return this.s.linkByAdmin(u, d); }
  @Post('referrals/:id/reject') @HttpCode(200) reject(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.rejectReferral(u, id, d.reason); }
}

/** قواعد الخصم التلقائية، ومعاينة السعر */
@ApiTags('المالية')
@Controller('finance/pricing')
export class PricingController {
  constructor(private s: PricingService) {}
  @Post('quote') @HttpCode(200) @RequirePermissions('subscriptions.manage') quote(@Body() d: QuoteDto) { return this.s.quote(d); }
  @Get('rules') @RequirePermissions('finance.view') rules() { return this.s.ruleList(); }
  @Post('rules') @RequirePermissions('marketing.manage') add(@CurrentUser() u: AuthUser, @Body() d: RuleDto) { return this.s.saveRule(u, null, d); }
  @Put('rules/:id') @RequirePermissions('marketing.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: RuleDto) { return this.s.saveRule(u, id, d); }
  @Delete('rules/:id') @RequirePermissions('marketing.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeRule(u, id); }
}

/** تجربة الرمز قبل إنشاء الاشتراك، لمن يدير المالية ولو لم يدر التسويق */
@ApiTags('المالية')
@Controller('finance/discount')
export class DiscountCheckController {
  constructor(private s: MarketingService) {}
  @Post('check') @HttpCode(200) @RequirePermissions('finance.manage') check(@Body() d: CheckDto) { return this.s.check(d); }
}

class AgreementDto {
  @IsUUID() teacherId: string;
  @IsEnum(CompensationModel) model: CompensationModel;
  @IsOptional() @IsInt() @Min(0) @Max(MAX) rateMinor?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) percent?: number;
  /** مبلغ شهري ثابت مع أجر الحصة أو الساعة */
  @IsOptional() @IsInt() @Min(0) @Max(MAX) monthlyMinor?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
  @IsDateString() effectiveFrom: string;
}
class EndDto {
  @IsDateString() endsOn: string;
}
class MonthDto {
  @IsInt() @Min(2020) @Max(2100) year: number;
  @IsInt() @Min(1) @Max(12) month: number;
}
class PayrollPayDto {
  @IsUUID() requestId: string;
  @IsInt() @Min(1) @Max(MAX) amountMinor: number;
  @IsDateString() paidOn: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
}
class LessonPayDto {
  @ValidateIf((_, v) => v !== null) @IsInt() @Min(0) @Max(100) percent: number | null;
  @IsOptional() @Trim() @IsString() @MaxLength(200) note?: string;
}

@ApiTags('رواتب المعلمين')
@Controller('payroll')
export class PayrollController {
  constructor(private s: PayrollService) {}
  @Get('my') my(@CurrentUser() u: AuthUser) { return this.s.mine(u); }
  @Get('agreements') @RequirePermissions('payroll.manage') agreements() { return this.s.agreements(); }
  @Post('agreements') @RequirePermissions('payroll.manage') add(@CurrentUser() u: AuthUser, @Body() d: AgreementDto) { return this.s.addAgreement(u, d); }
  @Post('agreements/:id/end') @HttpCode(200) @RequirePermissions('payroll.manage') end(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: EndDto) { return this.s.endAgreement(u, id, d.endsOn); }
  @Get('runs') @RequirePermissions('payroll.manage') runs() { return this.s.runs(); }
  @Post('runs') @HttpCode(200) @RequirePermissions('payroll.manage') prepare(@CurrentUser() u: AuthUser, @Body() d: MonthDto) { return this.s.prepare(u, d.year, d.month); }
  @Get('runs/:id') @RequirePermissions('payroll.manage') run(@Param('id', ParseUUIDPipe) id: string) { return this.s.run(id); }
  @Post('runs/:id/approve') @HttpCode(200) @RequirePermissions('payroll.manage') approve(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.approve(u, id); }
  @Post('items/:id/adjust') @HttpCode(200) @RequirePermissions('payroll.manage') adjust(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: SignedAmountDto) { return this.s.adjust(u, id, d); }
  @Delete('adjustments/:id') @RequirePermissions('payroll.manage') unadjust(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.removeAdjustment(u, id); }
  @Post('items/:id/pay') @HttpCode(200) @RequirePermissions('payroll.manage') pay(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: PayrollPayDto) { return this.s.pay(u, id, d); }
  @Put('lessons/:id') @RequirePermissions('payroll.manage') lesson(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: LessonPayDto) { return this.s.setLessonPay(u, id, d); }
}

@Global()
@Module({ controllers: [PaymentsController, ExpensesController, ContractsController, ProfitsController, PricingController, DiscountCheckController, FinanceController, MarketingController, PayrollController], providers: [FinanceService, MarketingService, PayrollService, PricingService, PaymentsService, ExpensesService, ContractsService, ProfitsService], exports: [ExpensesService, ContractsService, FinanceService, MarketingService, PricingService, PayrollService] })
export class FinanceModule {}
