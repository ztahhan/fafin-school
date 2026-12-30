-- الحذف النهائي صلاحية مستقلة. من كان يحذف قبلها يبقى قادراً: تُمنح للإدارة ولأنواع المدراء المحفوظة صلاحياتها
INSERT INTO "RolePermission" ("role", "permission")
SELECT DISTINCT "role", 'records.delete' FROM "RolePermission" WHERE "role" = 'ADMIN' ON CONFLICT DO NOTHING;
INSERT INTO "AdminRolePermission" ("adminRole", "permission")
SELECT DISTINCT "adminRole", 'records.delete' FROM "AdminRolePermission" ON CONFLICT DO NOTHING;
