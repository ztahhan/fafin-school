import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Skill } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsBoolean, IsDateString, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateIf } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { AchievementsService, RULES } from './achievements.service';
import { DesignModule, STAGES } from './design.module';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
const Maybe = () => ValidateIf((_, v) => v !== null && v !== undefined);
class AchievementDto {
  @IsIn(['BADGE', 'MEDAL', 'TROPHY', 'ITEM']) kind: string;
  @Maybe() @IsIn(['GOLD', 'SILVER', 'BRONZE']) tier?: string | null;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم الإنجاز بالعربية' }) @MaxLength(80) nameAr: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'اكتب اسم الإنجاز بالإنجليزية' }) @MaxLength(80) nameEn: string;
  @Trim() @IsString() @MaxLength(200) descriptionAr: string;
  @Trim() @IsString() @MaxLength(200) descriptionEn: string;
  @Matches(/^[a-z0-9_-]{1,40}$/i) icon: string;
  /** للإنجاز اليدوي فقط، وغيره تحدده طبيعة شرطه */
  @IsOptional() @IsIn(['PARTICIPATION', 'LEARNING']) category: string;
  @Maybe() @IsIn(STAGES) stage?: string | null;
  @IsIn(Object.keys(RULES)) rule: string;
  @IsInt() @Min(1) @Max(100_000) target: number;
  @Maybe() @IsUUID() subjectId?: string | null;
  @Maybe() @IsUUID() curriculumId?: string | null;
  @Maybe() @IsUUID() examId?: string | null;
  @Maybe() @IsEnum(Skill) skill?: Skill | null;
  @Maybe() @IsDateString() startsOn?: string | null;
  @Maybe() @IsDateString() endsOn?: string | null;
  @IsBoolean() isActive: boolean;
  @IsBoolean() needsApproval: boolean;
  @IsInt() @Min(1) @Max(100) maxAwards: number;
  @IsOptional() @IsArray() @ArrayMaxSize(12) @IsUUID('all', { each: true }) designIds?: string[];
  @IsOptional() @IsInt() @Min(0) @Max(9999) sortOrder?: number;
}
class AwardDto {
  @IsUUID() achievementId: string;
  @IsArray() @ArrayNotEmpty({ message: 'اختر طالباً واحداً على الأقل' }) @ArrayMaxSize(100) @IsUUID('all', { each: true }) studentIds: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(300) note?: string;
}
class ApproveDto {
  @IsBoolean() approve: boolean;
}
class ReasonDto {
  @Trim() @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason: string;
}
class StageDto {
  @Maybe() @IsIn(STAGES) stage: string | null;
}
class AwardsQuery {
  @IsOptional() @IsIn(['PENDING', 'GRANTED', 'REVOKED', 'REJECTED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
}

@ApiTags('المكافآت والإنجازات')
@Controller('rewards')
export class RewardsController {
  constructor(private s: AchievementsService) {}
  /** المعلم يحتاج إلى القائمة ليمنح اليدوي منها */
  @Get() @RequirePermissions('rewards.award') list() { return this.s.list(); }
  @Post() @RequirePermissions('rewards.manage') add(@CurrentUser() u: AuthUser, @Body() d: AchievementDto) { return this.s.save(u, null, d); }
  @Post('suggested') @HttpCode(200) @RequirePermissions('rewards.manage') suggested(@CurrentUser() u: AuthUser) { return this.s.addSuggested(u); }
  @Get('awards') @RequirePermissions('rewards.manage') awards(@Query() q: AwardsQuery) { return this.s.awards(q); }
  @Post('awards') @RequirePermissions('rewards.award') award(@CurrentUser() u: AuthUser, @Body() d: AwardDto) { return this.s.award(u, d); }
  @Post('awards/:id/decide') @HttpCode(200) @RequirePermissions('rewards.manage') decide(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ApproveDto) { return this.s.decide(u, id, d.approve); }
  @Post('awards/:id/revoke') @HttpCode(200) @RequirePermissions('rewards.manage') revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: ReasonDto) { return this.s.revoke(u, id, d.reason); }
  @Get('students/:id') @RequirePermissions('learning.view') gallery(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.gallery(u, id); }
  @Put('students/:id/stage') @RequirePermissions('rewards.manage') stage(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: StageDto) { return this.s.setStage(u, id, d.stage); }
  @Put(':id') @RequirePermissions('rewards.manage') edit(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() d: AchievementDto) { return this.s.save(u, id, d); }
  @Delete(':id') @RequirePermissions('rewards.manage') remove(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) { return this.s.remove(u, id); }
}

@Module({ imports: [DesignModule], controllers: [RewardsController], providers: [AchievementsService], exports: [AchievementsService] })
export class RewardsModule {}
