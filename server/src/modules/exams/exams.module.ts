import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BankQuestionType, Difficulty } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEnum, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { ExamsService } from './exams.service';

const Trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
class BankQuery {
  @IsOptional() @IsUUID() subjectId?: string;
  @IsOptional() @IsUUID() levelId?: string;
  @IsOptional() @IsEnum(BankQuestionType) type?: BankQuestionType;
  @IsOptional() @IsEnum(Difficulty) difficulty?: Difficulty;
  @IsOptional() @IsString() @MaxLength(50) tag?: string;
  @IsOptional() @Trim() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @Type(() => Number) @IsInt() page?: number;
  @IsOptional() @Type(() => Number) @IsInt() pageSize?: number;
}
class QuestionDto {
  @IsUUID() subjectId: string;
  @ValidateIf((_, v) => v != null) @IsUUID() levelId?: string | null;
  @IsEnum(BankQuestionType) type: BankQuestionType;
  @Trim() @IsString() @IsNotEmpty({ message: 'نص السؤال مطلوب' }) @MaxLength(2000) prompt: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(300, { each: true }) options?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(300, { each: true }) answers?: string[];
  @IsOptional() @Trim() @IsString() @MaxLength(1000) explanation?: string;
  @IsOptional() @IsEnum(Difficulty) difficulty?: Difficulty;
  @IsOptional() @Trim() @IsString() @MaxLength(300) objective?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(50, { each: true }) tags?: string[];
  @ValidateIf((_, v) => v != null) @IsUUID() imageId?: string | null;
}
class ExamDto {
  @IsUUID() sectionSubjectId: string;
  @Trim() @IsString() @IsNotEmpty({ message: 'عنوان الاختبار مطلوب' }) @MaxLength(150) title: string;
  @IsOptional() @Trim() @IsString() @MaxLength(2000) instructions?: string;
  @IsInt() @Min(1) @Max(300) durationMinutes: number;
  @IsInt() @Min(1) @Max(100) passPercent: number;
  @ValidateIf((_, v) => v != null) @IsDateString() opensAt?: string | null;
  @ValidateIf((_, v) => v != null) @IsDateString() closesAt?: string | null;
  @IsInt() @Min(1) @Max(10) maxAttempts: number;
  @IsOptional() @IsBoolean() shuffle?: boolean;
  @IsOptional() @IsBoolean() showAnswers?: boolean;
}
class ExamItemDto {
  @IsOptional() @IsUUID() id?: string;
  @IsOptional() @IsUUID() bankId?: string;
  @IsInt() @Min(1) @Max(100) points: number;
  @IsOptional() @Trim() @IsString() @MaxLength(100) part?: string;
}
class ExamItemsDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ExamItemDto) items: ExamItemDto[];
}
class StudentDto {
  @IsUUID() studentId: string;
}
class ReplyDto {
  @IsUUID() questionId: string;
  @IsArray() @ArrayMaxSize(10) @IsString({ each: true }) @MaxLength(5000, { each: true }) reply: string[];
}
class RepliesDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => ReplyDto) replies: ReplyDto[];
}
class PaperDto extends RepliesDto {
  @IsUUID() studentId: string;
}
class GradeItemDto {
  @IsUUID() questionId: string;
  @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) points: number;
  @IsOptional() @Trim() @IsString() @MaxLength(500) comment?: string;
}
class GradeDto {
  @IsArray() @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => GradeItemDto) answers: GradeItemDto[];
  @IsOptional() @Trim() @IsString() @MaxLength(1000) feedback?: string;
}
class GradebookDto {
  @IsUUID() termId: string;
  @IsNumber() @Min(0.1) @Max(100) weight: number;
}
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('الاختبارات وبنك الأسئلة')
@Controller('exams')
export class ExamsController {
  constructor(private s: ExamsService) {}
  @Get('bank') @RequirePermissions('exams.manage') bank(@CurrentUser() u: AuthUser, @Query() q: BankQuery) { return this.s.bank(u, q); }
  @Get('options') @RequirePermissions('exams.manage') options(@CurrentUser() u: AuthUser) { return this.s.options(u); }
  @Post('bank') @RequirePermissions('exams.manage') addQ(@CurrentUser() u: AuthUser, @Body() d: QuestionDto) { return this.s.saveQuestion(u, null, d); }
  @Put('bank/:id') @RequirePermissions('exams.manage') editQ(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: QuestionDto) { return this.s.saveQuestion(u, id, d); }
  @Delete('bank/:id') @RequirePermissions('exams.manage') delQ(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.archiveQuestion(u, id); }

  @Get('student/:id') @RequirePermissions('assessments.view') forStudent(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.forStudent(u, id); }
  @Get('attempts/:id') @RequirePermissions('assessments.view') attempt(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.attempt(u, id); }
  @Put('attempts/:id') @RequirePermissions('assessments.view') save(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: RepliesDto) { return this.s.save(u, id, d.replies); }
  @Post('attempts/:id/submit') @HttpCode(200) @RequirePermissions('assessments.view') submit(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: RepliesDto) { return this.s.submit(u, id, d.replies); }
  @Post('attempts/:id/grade') @HttpCode(200) @RequirePermissions('exams.manage') grade(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: GradeDto) { return this.s.grade(u, id, d); }

  @Get() @RequirePermissions('exams.manage') list(@CurrentUser() u: AuthUser) { return this.s.exams(u); }
  @Post() @RequirePermissions('exams.manage') add(@CurrentUser() u: AuthUser, @Body() d: ExamDto) { return this.s.saveExam(u, null, d); }
  @Get(':id') @RequirePermissions('exams.manage') one(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.exam(u, id); }
  @Put(':id') @RequirePermissions('exams.manage') edit(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: ExamDto) { return this.s.saveExam(u, id, d); }
  @Delete(':id') @RequirePermissions('exams.manage') del(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.remove(u, id); }
  @Put(':id/questions') @RequirePermissions('exams.manage') questions(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: ExamItemsDto) { return this.s.setQuestions(u, id, d.items); }
  @Post(':id/publish') @HttpCode(200) @RequirePermissions('exams.manage') publish(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.publish(u, id); }
  @Post(':id/close') @HttpCode(200) @RequirePermissions('exams.manage') close(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.close(u, id); }
  @Get(':id/attempts') @RequirePermissions('exams.manage') attempts(@CurrentUser() u: AuthUser, @Id() id: string) { return this.s.attempts(u, id); }
  @Post(':id/paper') @HttpCode(200) @RequirePermissions('exams.manage') paper(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: PaperDto) { return this.s.onPaper(u, id, d); }
  @Post(':id/gradebook') @HttpCode(200) @RequirePermissions('exams.manage', 'assessments.manage') gradebook(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: GradebookDto) { return this.s.toGradebook(u, id, d); }
  @Post(':id/start') @HttpCode(200) @RequirePermissions('assessments.view') start(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: StudentDto) { return this.s.start(u, id, d.studentId); }
}

@Module({ controllers: [ExamsController], providers: [ExamsService], exports: [ExamsService] })
export class ExamsModule {}
