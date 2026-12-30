import { Body, Controller, Get, Global, HttpCode, Logger, Module, OnApplicationBootstrap, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminRole, Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsUUID, ArrayMaxSize, IsArray, IsBoolean, IsDateString, IsEmail, IsEnum, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, MinLength, ValidateIf, ValidateNested } from 'class-validator';
import { CurrentUser, Public, RecentPassword, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone } from '../../common/phone';
import { AccountModule, AccountService } from '../account/account.module';
import { InvitationsService } from './invitations.service';
import { Status, UsersService } from './users.service';

const LANGS = ['ar', 'en'];
class ListUsersQuery {
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsEnum(AdminRole) adminRole?: AdminRole;
  @IsOptional() @IsIn(['ACTIVE', 'INVITED', 'SUSPENDED', 'CLOSED']) status?: Status;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() active?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
  @IsOptional() @IsIn(['created', 'name', 'login']) sort?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}
class InvitationsQuery {
  @IsOptional() @IsIn(['PENDING', 'EXPIRED', 'ACCEPTED', 'REVOKED']) status?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

class CreateAdminDto {
  @IsString() @IsNotEmpty({ message: 'الاسم مطلوب' }) @MaxLength(150) fullName: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) @MaxLength(150) email?: string;
  @IsOptional() @IsIn(LANGS) language?: string;
  @IsOptional() @IsEnum(AdminRole) adminRole?: AdminRole;
  @IsOptional() @IsBoolean() invite?: boolean;
  /** طلب الانضمام المقبول الذي يُنشأ منه الحساب */
  @IsOptional() @IsUUID() applicationId?: string;
}

class UpdateUserDto {
  @IsOptional() @IsString() @MaxLength(150) fullName?: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) @MaxLength(150) email?: string;
  @IsOptional() @IsIn(LANGS) language?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
class StatusDto {
  @IsIn(['ACTIVATE', 'SUSPEND', 'CLOSE']) action: 'ACTIVATE' | 'SUSPEND' | 'CLOSE';
  @ValidateIf((o: StatusDto) => o.action !== 'ACTIVATE') @IsString() @MinLength(3, { message: 'اكتب السبب' }) @MaxLength(300) reason?: string;
}
class AdminRoleDto {
  @IsEnum(AdminRole) adminRole: AdminRole;
}

class ResetPasswordDto {
  @IsOptional() @IsString() @MaxLength(200) newPassword?: string;
}

class RolePermissionsDto {
  @IsArray() @ArrayMaxSize(200) @IsString({ each: true }) permissions: string[];
}

class OverrideItem {
  @IsString() permission: string;
  @IsBoolean() granted: boolean;
}
class UserPermissionsDto {
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => OverrideItem) overrides: OverrideItem[];
}
class TokenDto {
  @IsString() @MaxLength(100) token: string;
}
class AcceptDto extends TokenDto {
  @IsString() @MaxLength(200) password: string;
}
const Id = () => Param('id', ParseUUIDPipe);

@ApiTags('المستخدمون والصلاحيات')
@Controller()
export class UsersController {
  constructor(private users: UsersService, private invitations: InvitationsService, private account: AccountService) {}

  @Get('users') @RequirePermissions('users.view')
  list(@CurrentUser() u: AuthUser, @Query() q: ListUsersQuery) { return this.users.list(u, q); }
  @Get('users/summary') @RequirePermissions('users.view')
  summary(@CurrentUser() u: AuthUser) { return this.users.summary(u); }
  @Get('users/export') @RequirePermissions('users.view', 'reports.export')
  export(@CurrentUser() u: AuthUser, @Query() q: ListUsersQuery) { return this.users.export(u, q); }
  @Get('users/invitations') @RequirePermissions('users.view')
  invites(@CurrentUser() u: AuthUser, @Query() q: InvitationsQuery) { return this.invitations.list({ ...q, roles: this.users.visible(u) }); }

  @Post('users') @RequirePermissions('users.create', 'admins.manage')
  async create(@CurrentUser() u: AuthUser, @Body() dto: CreateAdminDto) {
    const r = await this.users.createAdmin(u, dto);
    return { ...r, invitation: dto.invite ? await this.invitations.send(u, r.user.id) : null };
  }
  @Get('users/:id') @RequirePermissions('users.view')
  one(@CurrentUser() u: AuthUser, @Id() id: string) { return this.users.one(u, id); }
  /** الصلاحية الدقيقة (تعديل أو إيقاف، ونوع الحساب) تُفحص في الخدمة */
  @Patch('users/:id') @RequirePermissions('users.view')
  update(@CurrentUser() u: AuthUser, @Id() id: string, @Body() dto: UpdateUserDto) { return this.users.update(u, id, dto); }
  @Post('users/:id/status') @HttpCode(200) @RequirePermissions('users.suspend')
  status(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: StatusDto) { return this.users.setStatus(u, id, d.action, d.reason); }
  @Put('users/:id/admin-role') @RequirePermissions('admins.manage') @RecentPassword()
  adminRole(@CurrentUser() u: AuthUser, @Id() id: string, @Body() d: AdminRoleDto) { return this.users.setAdminRole(u, id, d.adminRole); }

  @Post('users/:id/reset-password') @HttpCode(200) @RequirePermissions('users.edit')
  reset(@CurrentUser() u: AuthUser, @Id() id: string, @Body() dto: ResetPasswordDto) { return this.users.resetPassword(u, id, dto.newPassword); }
  @Post('users/:id/recovery-email') @HttpCode(200) @RequirePermissions('users.edit')
  async recover(@CurrentUser() u: AuthUser, @Id() id: string) { return this.account.recover(u, await this.users.assertRecoverable(u, id)); }
  @Post('users/:id/unlock') @HttpCode(200) @RequirePermissions('users.edit')
  unlock(@CurrentUser() u: AuthUser, @Id() id: string) { return this.users.unlock(u, id); }
  @Post('users/:id/revoke-sessions') @HttpCode(200) @RequirePermissions('users.edit')
  revoke(@CurrentUser() u: AuthUser, @Id() id: string) { return this.users.revokeSessions(u, id); }

  @Post('users/:id/invite') @HttpCode(200) @RequirePermissions('users.create')
  async invite(@CurrentUser() u: AuthUser, @Id() id: string) { await this.users.assertInvitable(u, id); return this.invitations.send(u, id); }
  @Post('users/:id/invite/revoke') @HttpCode(200) @RequirePermissions('users.create')
  async uninvite(@CurrentUser() u: AuthUser, @Id() id: string) { await this.users.assertInvitable(u, id); return this.invitations.revoke(u, id); }

  // الرمز في جسم الطلب لا في عنوانه، فلا يصل إلى السجلات
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('auth/invitation') @HttpCode(200)
  checkInvite(@Body() d: TokenDto) { return this.invitations.check(d.token); }
  @Public() @Throttle({ default: { limit: 10, ttl: 60_000 } }) @Post('auth/invitation/accept') @HttpCode(200)
  accept(@Body() d: AcceptDto) { return this.invitations.accept(d.token, d.password); }

  @Get('permissions/catalog') @RequirePermissions('users.view')
  catalog(@CurrentUser() u: AuthUser) { return this.users.catalog(u); }
  @Put('permissions/roles/:role') @RequirePermissions('permissions.manage') @RecentPassword()
  setRole(@CurrentUser() u: AuthUser, @Param('role', new ParseEnumPipe(Role)) role: Role, @Body() dto: RolePermissionsDto) { return this.users.setRolePermissions(u, role, dto.permissions); }
  @Put('permissions/admin-roles/:role') @RequirePermissions('permissions.manage') @RecentPassword()
  setAdminRolePerms(@CurrentUser() u: AuthUser, @Param('role', new ParseEnumPipe(AdminRole)) role: AdminRole, @Body() dto: RolePermissionsDto) { return this.users.setAdminRolePermissions(u, role, dto.permissions); }
  @Get('users/:id/permissions') @RequirePermissions('permissions.manage')
  userPerms(@Id() id: string) { return this.users.userPermissions(id); }
  @Put('users/:id/permissions') @RequirePermissions('permissions.manage') @RecentPassword()
  setUserPerms(@CurrentUser() u: AuthUser, @Id() id: string, @Body() dto: UserPermissionsDto) { return this.users.setUserPermissions(u, id, dto.overrides); }
}

@Global()
@Module({ imports: [AccountModule], controllers: [UsersController], providers: [UsersService, InvitationsService], exports: [UsersService, InvitationsService] })
export class UsersModule implements OnApplicationBootstrap {
  private logger = new Logger('Users');
  constructor(private users: UsersService) {}
  async onApplicationBootstrap() {
    if (await this.users.firstSuperAdmin()) this.logger.log('عُيّن المدير الأعلى الأول من إعدادات الخادم');
  }
}
