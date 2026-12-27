import { Body, Controller, Get, Global, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsEmail, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min, ValidateNested } from 'class-validator';
import { CurrentUser, RequirePermissions } from '../../common/decorators';
import type { AuthUser } from '../../common/auth-user';
import { IsPhone } from '../../common/phone';
import { UsersService } from './users.service';

class ListUsersQuery {
  @IsOptional() @IsEnum(Role) role?: Role;
  @IsOptional() @IsString() search?: string;
  @IsOptional() @IsString() active?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) pageSize?: number;
}

class CreateAdminDto {
  @IsString() @IsNotEmpty({ message: 'الاسم مطلوب' }) @MaxLength(150) fullName: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) email?: string;
}

class UpdateUserDto {
  @IsOptional() @IsString() @MaxLength(150) fullName?: string;
  @IsOptional() @IsString() @MaxLength(40) username?: string;
  @IsOptional() @IsPhone() phone?: string;
  @IsOptional() @IsEmail({}, { message: 'البريد الإلكتروني غير صالح' }) email?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

class ResetPasswordDto {
  @IsOptional() @IsString() @MaxLength(200) newPassword?: string;
}

class RolePermissionsDto {
  @IsArray() @IsString({ each: true }) permissions: string[];
}

class OverrideItem {
  @IsString() permission: string;
  @IsBoolean() granted: boolean;
}
class UserPermissionsDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => OverrideItem) overrides: OverrideItem[];
}

@ApiTags('المستخدمون والصلاحيات')
@Controller()
export class UsersController {
  constructor(private users: UsersService) {}

  @Get('users')
  @RequirePermissions('users.manage')
  list(@Query() q: ListUsersQuery) {
    return this.users.list(q);
  }

  @Post('users')
  @RequirePermissions('users.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAdminDto) {
    return this.users.createAdmin(u, { ...dto, role: 'ADMIN' });
  }

  @Patch('users/:id')
  @RequirePermissions('users.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(u, id, dto);
  }

  @Post('users/:id/reset-password')
  @HttpCode(200)
  @RequirePermissions('users.manage')
  reset(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ResetPasswordDto) {
    return this.users.resetPassword(u, id, dto.newPassword);
  }

  @Post('users/:id/revoke-sessions')
  @HttpCode(200)
  @RequirePermissions('users.manage')
  revoke(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.users.revokeSessions(u, id);
  }

  @Get('permissions/catalog')
  @RequirePermissions('permissions.manage')
  catalog() {
    return this.users.catalog();
  }

  @Put('permissions/roles/:role')
  @RequirePermissions('permissions.manage')
  setRole(@CurrentUser() u: AuthUser, @Param('role', new ParseEnumPipe(Role)) role: Role, @Body() dto: RolePermissionsDto) {
    return this.users.setRolePermissions(u, role, dto.permissions);
  }

  @Get('users/:id/permissions')
  @RequirePermissions('permissions.manage')
  userPerms(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.userPermissions(id);
  }

  @Put('users/:id/permissions')
  @RequirePermissions('permissions.manage')
  setUserPerms(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UserPermissionsDto) {
    return this.users.setUserPermissions(u, id, dto.overrides);
  }
}

@Global()
@Module({ controllers: [UsersController], providers: [UsersService], exports: [UsersService] })
export class UsersModule {}
