import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { createServer, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { loginAttempts } from '../src/core/login-attempts';
import { UsersService } from '../src/modules/users/users.service';
import { client, createApp, createFixtures, Fixtures, PASSWORD } from './helpers';
import { resetDb } from './reset-db';

/** تعدد المدراء والدعوات والجلسات والصلاحيات. البريد هنا خادم محلي: لا تُرسل أي دعوة حقيقية */
describe('Multi-admin and user management (e2e)', () => {
  let app: NestExpressApplication, server: Server, down = false;
  const prisma = new PrismaClient(), saved = { ...process.env };
  let f: Fixtures;
  type C = ReturnType<typeof client>;
  let boss: C, admin: C, t1: C, p1: C;
  const mails: { to: string[]; text: string; html: string; subject: string }[] = [];
  // لكل طلب عام عنوان مختلف، فلا يقف الاختبار عند حد المحاولات للعنوان الواحد
  let n = 0;
  const pub = (path: string, body: object) => request(app.getHttpServer()).post(path).set('X-Forwarded-For', `10.0.${(n / 250) | 0}.${(n++ % 250) + 1}`).send(body);
  const as = async (u: string, pw = PASSWORD) => client(app, (await pub('/api/auth/login', { username: u, password: pw }).expect(200)).body.accessToken);
  const lastToken = () => mails[mails.length - 1].text.match(/#([\w-]+)/)![1];
  const newAdmin = async (by: C, adminRole: string, username: string) => {
    const r = await by.post('/api/users', { fullName: `${adminRole} تجريبي`, username, password: PASSWORD, adminRole });
    if (r.status === 201) await prisma.user.update({ where: { username }, data: { mustChangePassword: false } });
    return r;
  };

  beforeAll(async () => {
    server = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)).on('end', () => { if (down) { res.writeHead(500); return res.end('{}'); } mails.push(JSON.parse(b)); res.end('{"id":"x"}'); }); });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    Object.assign(process.env, { RESEND_API_KEY: 'test', RESEND_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    const hash = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin2' } })).passwordHash;
    await prisma.user.create({ data: { username: 'boss', role: 'ADMIN', fullName: 'المالك', passwordHash: hash } });
    [boss, admin, t1, p1] = await Promise.all(['boss', 'admin2', 'teacher1', 'parent1'].map((u) => as(u)));
  }, 60_000);
  afterAll(async () => { process.env = saved; server.close(); await prisma.$disconnect(); await app.close(); });

  it('makes the first super admin only from the server setting, once, and never by default', async () => {
    const users = app.get(UsersService);
    expect(await prisma.user.count({ where: { adminRole: 'SUPER' } })).toBe(0);
    expect(await users.firstSuperAdmin(undefined)).toBe(false);
    expect(await users.firstSuperAdmin('teacher1')).toBe(false);
    // بلا مدير أعلى: لا يستطيع مدير أن يعيّن نفسه أو غيره
    await admin.put(`/api/users/${f.admin2.id}/admin-role`, { adminRole: 'SUPER' }).expect(403);
    await newAdmin(admin, 'SUPER', 'evil').then((r) => expect(r.status).toBe(403));
    expect(await users.firstSuperAdmin(' Boss ')).toBe(true);
    expect(await users.firstSuperAdmin('admin2')).toBe(false);
    expect((await boss.get('/api/auth/me').expect(200)).body.adminRole).toBe('SUPER');
    expect((await admin.get('/api/auth/me').expect(200)).body.adminRole).toBe('ADMIN');
  });

  it('creates several administrators, each with the permissions of their role on the server', async () => {
    for (const [r, u] of [['ACADEMIC', 'academic'], ['FINANCIAL', 'money'], ['SUPPORT', 'support'], ['HR', 'hrm'], ['ADMIN', 'admin3']]) expect((await newAdmin(admin, r, u)).status).toBe(201);
    const [ac, fi, su, hr] = await Promise.all(['academic', 'money', 'support', 'hrm'].map((u) => as(u)));
    const allow: [C, string][] = [[ac, '/api/students'], [ac, '/api/schedule/replacements'], [fi, '/api/finance/invoices'], [fi, '/api/credits/ledger'], [su, '/api/guardians'], [hr, '/api/teachers'], [hr, '/api/users'], [fi, `/api/credits/students/${f.s1.id}`]];
    for (const [c, url] of allow) await c.get(url).expect(200);
    const deny: [C, string][] = [
      [ac, '/api/finance/report'], [ac, '/api/payroll/runs'], [ac, '/api/audit'], [ac, '/api/permissions/users'], [fi, '/api/certificates/templates'], [fi, '/api/zoom'], [fi, '/api/audit'],
      [su, '/api/finance/invoices'], [su, `/api/users/${f.admin2.id}`], [su, '/api/privacy/deletions'], [hr, '/api/students'], [hr, `/api/students/${f.s1.id}`], [hr, '/api/guardians'], [hr, `/api/learning/students/${f.s1.id}`], [hr, `/api/center/students/${f.s1.id}`], [hr, `/api/credits/students/${f.s1.id}`],
    ];
    for (const [c, url] of deny) expect([403, 404]).toContain((await c.get(url)).status);
    // المالية ترى الطالب بلا هويته ولا ملاحظاته الصحية
    await prisma.student.update({ where: { id: f.s1.id }, data: { nationalId: 'N-1', healthNotes: 'ربو' } });
    expect(JSON.stringify((await fi.get(`/api/students/${f.s1.id}`).expect(200)).body)).not.toMatch(/N-1|ربو/);
    expect((await ac.get(`/api/students/${f.s1.id}`).expect(200)).body.healthNotes).toBe('ربو');
    // كل دور يرى أنواع الحسابات التي تخصه فقط
    const roles = async (c: C) => [...new Set((await c.get('/api/users?pageSize=100').expect(200)).body.items.map((u: any) => u.role))].sort();
    expect(await roles(hr)).toEqual(['TEACHER']);
    expect(await roles(su)).toEqual(['PARENT', 'TEACHER']);
    expect((await su.get('/api/users/summary').expect(200)).body).toMatchObject({ admins: null, activity: null });
    // لا يصل إشعار إلى من لا يستطيع فتح صفحته
    await p1.post('/api/account/deletion', { password: PASSWORD }).expect(201);
    const to = (await prisma.notification.findMany({ where: { type: 'PRIVACY' }, include: { user: true } })).map((n) => n.user.username);
    expect(to).toContain('boss');
    for (const u of ['money', 'hrm', 'support', 'academic']) expect(to).not.toContain(u);
  });

  it('lets one administrator work everywhere without deleting or touching accounts and roles', async () => {
    expect((await newAdmin(boss, 'ADMIN', 'staff')).status).toBe(201);
    const id = (await prisma.user.findUniqueOrThrow({ where: { username: 'staff' } })).id;
    const no = ['records.delete', 'students.archive', 'teachers.manage', 'guardians.manage', 'users.manage', 'users.create', 'users.edit', 'users.suspend', 'admins.manage', 'permissions.manage', 'privacy.manage'];
    await boss.put(`/api/users/${id}/permissions`, { overrides: no.map((permission) => ({ permission, granted: false })) }).expect(200);
    const staff = await as('staff'), any = '00000000-0000-4000-8000-000000000000';
    for (const u of ['/api/students', '/api/teachers', '/api/guardians', '/api/users', '/api/finance/invoices', '/api/settings']) await staff.get(u).expect(200);
    const s = (await staff.post('/api/subjects', { name: 'مادة تجريبية', code: 'STF' }).expect(201)).body;
    for (const u of [`/api/subjects/${s.id}`, `/api/finance/plans/${any}`, `/api/quran/recitations/${any}`, `/api/announcements/${any}`]) await staff.del(u).expect(403);
    expect(await prisma.subject.count({ where: { id: s.id } })).toBe(1);
    await staff.post('/api/users', { fullName: 'حساب', username: 'extra', password: PASSWORD }).expect(403);
    await staff.post('/api/teachers', { fullName: 'معلم' }).expect(403);
    await staff.post('/api/guardians', { fullName: 'ولي' }).expect(403);
    await staff.patch(`/api/users/${f.admin2.id}`, { fullName: 'اسم' }).expect(403);
    await staff.post(`/api/users/${f.admin2.id}/reset-password`, {}).expect(403);
    await staff.put(`/api/users/${id}/permissions`, { overrides: [] }).expect(403);
    await staff.put('/api/permissions/roles/ADMIN', { permissions: ['records.delete'] }).expect(403);
    // لا يتغير شيء على بقية المدراء، ولا على ما يخص صاحب الحساب
    await admin.del(`/api/subjects/${s.id}`).expect(200);
    await staff.del('/api/devices').expect((r) => expect(r.status).not.toBe(403));
  });

  it('blocks every way to gain more than one already has', async () => {
    const [ac, hr, su] = await Promise.all(['academic', 'hrm', 'support'].map((u) => as(u))), id = async (u: string) => (await prisma.user.findUniqueOrThrow({ where: { username: u } })).id;
    const bossId = await id('boss'), hrId = await id('hrm');
    // لا أحد يمس المدير الأعلى
    for (const c of [admin, ac, hr, su]) {
      await c.patch(`/api/users/${bossId}`, { email: 'me@evil.test' }).expect(403);
      await c.post(`/api/users/${bossId}/reset-password`, {}).expect(403);
      await c.post(`/api/users/${bossId}/recovery-email`).expect(403);
      await c.post(`/api/users/${bossId}/revoke-sessions`).expect(403);
      await c.post(`/api/users/${bossId}/status`, { action: 'SUSPEND', reason: 'xxx' }).expect(403);
      await c.put(`/api/users/${bossId}/admin-role`, { adminRole: 'HR' }).expect(403);
      await c.put(`/api/users/${bossId}/permissions`, { overrides: [] }).expect(403);
    }
    // لا يوسّع أحد نفسه
    await admin.put(`/api/users/${f.admin2.id}/admin-role`, { adminRole: 'HR' }).expect(403);
    await hr.post(`/api/users/${f.admin2.id}/reset-password`, {}).expect(403);
    await hr.put(`/api/users/${hrId}/permissions`, { overrides: [{ permission: 'finance.view', granted: true }] }).expect(403);
    await hr.post('/api/users', { fullName: 'x', adminRole: 'HR' }).expect(403);
    await hr.patch(`/api/users/${f.parent1.userId}`, { email: 'x@evil.test' }).expect(403);
    // مدير بصلاحيات منقوصة لا يدير من هو أوسع منه، ولا يمنح ما نُزع منه
    await boss.put(`/api/users/${await id('admin3')}/permissions`, { overrides: [{ permission: 'finance.view', granted: false }, { permission: 'finance.manage', granted: false }] }).expect(200);
    const a3 = await as('admin3');
    await a3.post(`/api/users/${f.admin2.id}/reset-password`, {}).expect(403);
    expect((await newAdmin(a3, 'FINANCIAL', 'fin2')).status).toBe(403);
    expect((await newAdmin(a3, 'HR', 'hr2')).status).toBe(201);
    await a3.put(`/api/users/${hrId}/permissions`, { overrides: [{ permission: 'finance.view', granted: true }] }).expect(403);
    // الصلاحيات الحرجة للمدير الأعلى وحده
    await admin.put(`/api/users/${hrId}/permissions`, { overrides: [{ permission: 'audit.view', granted: true }] }).expect(403);
    await admin.put('/api/permissions/admin-roles/HR', { permissions: ['users.view', 'users.manage'] }).expect(403);
    await admin.put('/api/permissions/admin-roles/SUPER', { permissions: [] }).expect(400);
    await admin.put(`/api/users/${f.teacher1.userId}/permissions`, { overrides: [{ permission: 'admins.manage', granted: true }] }).expect(400);
    await boss.put(`/api/users/${hrId}/permissions`, { overrides: [{ permission: 'audit.view', granted: true }] }).expect(200);
    await (await as('hrm')).get('/api/audit').expect(200);
    // تغيير النوع يمحو استثناءات النوع السابق
    await boss.put(`/api/users/${hrId}/admin-role`, { adminRole: 'SUPPORT' }).expect(200);
    await (await as('hrm')).get('/api/audit').expect(403);
    await boss.put(`/api/users/${hrId}/admin-role`, { adminRole: 'HR' }).expect(200);
    // تعديل دور كامل يسري على أصحابه فوراً
    const hrPerms = (await admin.get('/api/permissions/catalog').expect(200)).body.adminRoles.HR as string[];
    await admin.put('/api/permissions/admin-roles/HR', { permissions: hrPerms.filter((p) => p !== 'teachers.manage') }).expect(200);
    await (await as('hrm')).post('/api/teachers', { fullName: 'x' }).expect(403);
    await admin.put('/api/permissions/admin-roles/HR', { permissions: hrPerms }).expect(200);
    for (const c of [t1, p1]) for (const url of ['/api/users', '/api/users/summary', '/api/users/export', '/api/users/invitations', '/api/permissions/catalog']) await c.get(url).expect(403);
  });

  it('keeps the last super admin, and lets one super admin appoint and remove another', async () => {
    const b = await prisma.user.findUniqueOrThrow({ where: { username: 'boss' } });
    await boss.post(`/api/users/${b.id}/status`, { action: 'SUSPEND', reason: 'خطأ' }).expect(403);
    await boss.put(`/api/users/${b.id}/admin-role`, { adminRole: 'ADMIN' }).expect(403);
    expect((await newAdmin(boss, 'SUPER', 'boss2')).status).toBe(201);
    const boss2 = await as('boss2');
    await boss2.put(`/api/users/${b.id}/admin-role`, { adminRole: 'ADMIN' }).expect(200);
    await boss.put(`/api/users/${b.id}/admin-role`, { adminRole: 'SUPER' }).expect(403);
    await boss2.put(`/api/users/${b.id}/admin-role`, { adminRole: 'SUPER' }).expect(200);
    await boss.post(`/api/users/${(await prisma.user.findUniqueOrThrow({ where: { username: 'boss2' } })).id}/status`, { action: 'CLOSE', reason: 'غادر' }).expect(200);
    await boss2.get('/api/auth/me').expect(401);
  });

  it('asks for the password again before sensitive actions, also with tokens issued before sessions existed', async () => {
    await prisma.userSession.updateMany({ where: { userId: f.admin2.id }, data: { elevatedUntil: null } });
    const hrId = (await prisma.user.findUniqueOrThrow({ where: { username: 'hrm' } })).id;
    for (const r of [await admin.post(`/api/users/${hrId}/reset-password`, {}), await admin.patch(`/api/users/${hrId}`, { email: 'hr@harf.test' }), await admin.put('/api/permissions/roles/TEACHER', { permissions: [] }), await admin.post('/api/users', { fullName: 'x' })]) {
      expect(r.status).toBe(403);
      expect(r.body.code).toBe('PASSWORD_REQUIRED');
    }
    // حسابات المعلمين والأهل لا تحتاج إلى التأكيد في كل مرة
    await admin.patch(`/api/users/${f.teacher2.userId}`, { fullName: 'أستاذ ثان' }).expect(200);
    await admin.post('/api/auth/confirm-password', { password: 'wrong' }).expect(401);
    await admin.post('/api/auth/confirm-password', { password: PASSWORD }).expect(200);
    await admin.patch(`/api/users/${hrId}`, { email: 'hr@harf.test' }).expect(200);
    const { JwtService } = await import('@nestjs/jwt');
    const u = await prisma.user.findUniqueOrThrow({ where: { id: f.admin2.id } }), old = client(app, await app.get(JwtService).signAsync({ sub: u.id, ver: u.tokenVersion }));
    await old.get('/api/users').expect(200);
    await old.patch(`/api/users/${hrId}`, { email: 'hr2@harf.test' }).expect(403);
    const r = await old.post('/api/auth/confirm-password', { password: PASSWORD }).expect(200);
    expect(String(r.headers['set-cookie'])).toContain('HttpOnly');
  });

  // ---------------------------------------------------------------- الدعوات
  let invitedId: string, token: string;
  it('invites a teacher with a one-time link, never a password, and only the hash is stored', async () => {
    const r = (await admin.post('/api/teachers', { fullName: 'معلم مدعو', username: 'invited', email: 'New@Harf.test', phone: '+40771060949', invite: true, subjectIds: [f.math.id], languages: ['العربية', 'English'], experienceYears: 6, employmentStatus: 'PART_TIME', agreementRef: 'C-12', stages: ['FOUNDATION'], qualification: 'إجازة' }).expect(201)).body;
    invitedId = r.user.id;
    expect(r.invitation).toMatchObject({ sent: true });
    expect(r.credentials.tempPassword).toBeUndefined();
    expect(await prisma.teacher.findUniqueOrThrow({ where: { userId: invitedId }, include: { subjects: true } })).toMatchObject({ languages: ['العربية', 'English'], experienceYears: 6, employmentStatus: 'PART_TIME', agreementRef: 'C-12', stages: ['FOUNDATION'], subjects: [{ subjectId: f.math.id }] });
    expect(mails).toHaveLength(1);
    expect(mails[0].to).toEqual(['new@harf.test']);
    token = lastToken();
    expect(JSON.stringify(r)).not.toContain(token);
    const rows = JSON.stringify([await prisma.invitation.findMany(), await prisma.auditLog.findMany()]);
    expect(rows).not.toContain(token);
    // قبل القبول: لا دخول ولا استعادة كلمة مرور
    await pub('/api/auth/login', { username: 'invited', password: PASSWORD }).expect(401);
    await pub('/api/auth/forgot', { login: 'invited' }).expect(200);
    await admin.post(`/api/users/${invitedId}/reset-password`, {}).expect(400);
    await admin.post(`/api/users/${invitedId}/status`, { action: 'ACTIVATE' }).expect(400);
    expect(mails).toHaveLength(1);
    await admin.post('/api/teachers', { fullName: 'مكرر', email: 'new@harf.test', invite: true }).expect(409);
    await admin.post('/api/teachers', { fullName: 'بلا بريد', invite: true }).expect(400);
    await admin.post('/api/teachers', { fullName: 'كلمة جاهزة', email: 'z@harf.test', password: PASSWORD, invite: true }).expect(400);
  });

  it('replaces the link on resend, stops it on revoke and expiry, and accepts it exactly once', async () => {
    await admin.post(`/api/users/${invitedId}/invite`).expect(200);
    const second = lastToken();
    expect(second).not.toBe(token);
    await pub('/api/auth/invitation', { token }).expect(400);
    expect((await pub('/api/auth/invitation', { token: second }).expect(200)).body).toMatchObject({ username: 'invited', role: 'TEACHER' });
    await admin.post(`/api/users/${invitedId}/invite/revoke`).expect(200);
    await pub('/api/auth/invitation/accept', { token: second, password: PASSWORD }).expect(400);
    await admin.post(`/api/users/${invitedId}/invite/revoke`).expect(400);

    await admin.post(`/api/users/${invitedId}/invite`).expect(200);
    const third = lastToken();
    await prisma.invitation.updateMany({ where: { userId: invitedId, revokedAt: null }, data: { expiresAt: new Date(Date.now() - 1000) } });
    await pub('/api/auth/invitation/accept', { token: third, password: PASSWORD }).expect(400);
    expect((await admin.get('/api/users/invitations?status=EXPIRED').expect(200)).body.items[0]).toMatchObject({ email: 'new@harf.test', createdBy: 'مدير الاختبار' });

    await admin.post(`/api/users/${invitedId}/invite`).expect(200);
    const last = lastToken();
    await pub('/api/auth/invitation/accept', { token: last, password: 'short' }).expect(400);
    const both = await Promise.all([1, 2].map(() => pub('/api/auth/invitation/accept', { token: last, password: 'Mine#12345' })));
    expect(both.map((x) => x.status).sort()).toEqual([200, 400]);
    await pub('/api/auth/invitation/accept', { token: last, password: 'Other#12345' }).expect(400);
    const me = await as('invited', 'Mine#12345');
    expect((await me.get('/api/auth/me').expect(200)).body).toMatchObject({ role: 'TEACHER', mustChangePassword: false });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: invitedId } })).emailVerifiedAt).not.toBeNull();
    await admin.post(`/api/users/${invitedId}/invite`).expect(400);
    const log = (await prisma.auditLog.findMany({ where: { entityId: invitedId } })).map((x) => x.action);
    for (const a of ['INVITATION_SENT', 'INVITATION_RESENT', 'INVITATION_REVOKED', 'INVITATION_ACCEPTED']) expect(log).toContain(a);
  }, 30_000);

  it('limits resends, reports a failed email, and drops the invitation when the address changes', async () => {
    down = true;
    const r = (await admin.post('/api/guardians', { fullName: 'أم مدعوة', email: 'mum@harf.test', country: 'رومانيا', language: 'en', invite: true, children: [{ studentId: f.s2.id, relation: 'الأم' }] }).expect(201)).body;
    expect(r.invitation).toMatchObject({ sent: false });
    down = false;
    await admin.post(`/api/users/${r.user.id}/invite`).expect(200);
    expect(mails[mails.length - 1].subject).toContain('Your invitation');
    const t = lastToken();
    await admin.patch(`/api/users/${r.user.id}`, { email: 'other@harf.test' }).expect(200);
    await pub('/api/auth/invitation', { token: t }).expect(400);
    for (let i = 0; i < 3; i++) await admin.post(`/api/users/${r.user.id}/invite`).expect(200);
    await admin.post(`/api/users/${r.user.id}/invite`).expect(429);
    // دعوة مدير تُلغى حين يوقَف من أرسلها
    await boss.post('/api/users', { fullName: 'مدير ثان', username: 'inviter', password: PASSWORD, adminRole: 'ADMIN' }).expect(201);
    await prisma.user.update({ where: { username: 'inviter' }, data: { mustChangePassword: false } });
    const inviter = await as('inviter');
    await inviter.post('/api/users', { fullName: 'مدعو', email: 'sup@harf.test', adminRole: 'SUPPORT', invite: true }).expect(201);
    const adminToken = lastToken();
    expect((await pub('/api/auth/invitation', { token: adminToken }).expect(200)).body.adminRole).toBe('SUPPORT');
    await boss.post(`/api/users/${(await prisma.user.findUniqueOrThrow({ where: { username: 'inviter' } })).id}/status`, { action: 'SUSPEND', reason: 'مراجعة' }).expect(200);
    await pub('/api/auth/invitation/accept', { token: adminToken, password: PASSWORD }).expect(400);
  }, 30_000);

  // ---------------------------------------------------------------- الحالة والجلسات
  it('suspends, closes and reactivates without losing the record, and ends the sessions at once', async () => {
    const t = await as('invited', 'Mine#12345');
    await admin.post(`/api/users/${invitedId}/status`, { action: 'SUSPEND' }).expect(400);
    await admin.post(`/api/users/${invitedId}/status`, { action: 'SUSPEND', reason: 'مراجعة العقد' }).expect(200);
    await t.get('/api/auth/me').expect(401);
    await pub('/api/auth/login', { username: 'invited', password: 'Mine#12345' }).expect(401);
    expect((await admin.get(`/api/users/${invitedId}`).expect(200)).body).toMatchObject({ status: 'SUSPENDED', suspendReason: 'مراجعة العقد' });
    await admin.post(`/api/users/${invitedId}/status`, { action: 'CLOSE', reason: 'انتهى عقده' }).expect(200);
    expect((await prisma.teacher.findUniqueOrThrow({ where: { userId: invitedId } })).archivedAt).not.toBeNull();
    expect((await admin.get('/api/users?status=CLOSED').expect(200)).body.items.map((u: any) => u.id)).toContain(invitedId);
    await admin.post(`/api/users/${invitedId}/status`, { action: 'ACTIVATE' }).expect(200);
    await as('invited', 'Mine#12345');
    const h = (await boss.get(`/api/users/${invitedId}`).expect(200)).body.history;
    expect(h.find((x: any) => x.action === 'USER_CLOSED')).toMatchObject({ before: { status: 'SUSPENDED' }, after: { status: 'CLOSED' }, details: { reason: 'انتهى عقده' } });
    // المعلم يوقَف بأرشفته أيضاً
    await admin.post(`/api/teachers/${(await prisma.teacher.findUniqueOrThrow({ where: { userId: invitedId } })).id}/archive`).expect(200);
    expect((await admin.get(`/api/users/${invitedId}`).expect(200)).body.status).toBe('CLOSED');
  });

  it('ends one session, all sessions, and the session on logout', async () => {
    const a = await as('teacher2'), b = await as('teacher2'), c = await as('teacher2');
    const list = (await a.get('/api/auth/sessions').expect(200)).body;
    expect(list.filter((s: any) => s.current)).toHaveLength(1);
    await b.post('/api/auth/logout').expect(200);
    await b.get('/api/auth/me').expect(401);
    await a.get('/api/auth/me').expect(200);
    const other = (await a.get('/api/auth/sessions').expect(200)).body.find((s: any) => !s.current);
    await t1.del(`/api/auth/sessions/${other.id}`).expect(404);
    await a.del(`/api/auth/sessions/${other.id}`).expect(200);
    await c.get('/api/auth/me').expect(401);
    const changed = await a.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Fresh#12345' }).expect(200);
    expect(changed.headers['set-cookie']).toBeDefined();
    const d = await as('teacher2', 'Fresh#12345');
    await admin.post(`/api/users/${f.teacher2.userId}/revoke-sessions`).expect(200);
    await d.get('/api/auth/me').expect(401);
  });

  it('locks an account after many failures, even after a restart, until time or an administrator opens it', async () => {
    const uid = f.parent2.userId;
    loginAttempts.set('parent2', { count: 19, until: Date.now() + 60_000 });
    await pub('/api/auth/login', { username: 'parent2', password: 'wrong' }).expect(401);
    loginAttempts.clear(); // إعادة تشغيل الخادم
    await pub('/api/auth/login', { username: 'parent2', password: PASSWORD }).expect(429);
    expect(await prisma.notification.count({ where: { userId: uid, type: 'SECURITY' } })).toBe(1);
    expect((await admin.get(`/api/users/${uid}`).expect(200)).body.locked).toBe(true);
    await admin.post(`/api/users/${uid}/unlock`).expect(200);
    await as('parent2');
  });

  it('sends a recovery link to the owner and never shows a password or hash to an administrator', async () => {
    await prisma.user.update({ where: { id: f.parent2.userId }, data: { email: 'p2@harf.test' } });
    const r = await admin.post(`/api/users/${f.parent2.userId}/recovery-email`).expect(200);
    expect(r.body).toEqual({ message: expect.any(String) });
    const t = lastToken();
    await pub('/api/auth/reset', { token: t, password: 'Again#12345' }).expect(200);
    await as('parent2', 'Again#12345');
    for (const url of ['/api/users?pageSize=100', `/api/users/${f.parent2.userId}`, '/api/users/export', '/api/users/invitations', '/api/audit']) expect(JSON.stringify((await admin.get(url).expect(200)).body)).not.toMatch(/passwordHash|tokenHash|\$2[aby]\$/);
  });

  // ---------------------------------------------------------------- الأسرة
  it('hides a child from a guardian who is linked but not authorized, everywhere', async () => {
    const other = await prisma.guardian.create({ data: { user: { create: { username: 'dad', role: 'PARENT', fullName: 'الأب', passwordHash: (await prisma.user.findUniqueOrThrow({ where: { username: 'boss' } })).passwordHash } } } });
    await admin.post(`/api/guardians/${other.id}/students`, { studentId: f.s1.id, relation: 'الأب' }).expect(201);
    const dad = await as('dad'), kids = async () => (await dad.get('/api/my/children').expect(200)).body.length;
    expect(await kids()).toBe(1);
    await dad.get(`/api/students/${f.s1.id}`).expect(200);
    await admin.post(`/api/guardians/${other.id}/students`, { studentId: f.s1.id, authorized: false, authNote: 'قرار محكمة' }).expect(201);
    expect(await kids()).toBe(0);
    expect((await dad.get('/api/auth/me').expect(200)).body.children).toEqual([]);
    for (const url of [`/api/students/${f.s1.id}`, `/api/attendance/student/${f.s1.id}`, `/api/center/students/${f.s1.id}`, `/api/rewards/students/${f.s1.id}`, `/api/learning/students/${f.s1.id}`, `/api/certificates?studentId=${f.s1.id}`, `/api/credits/students/${f.s1.id}`]) await dad.get(url).expect(403);
    await p1.get(`/api/students/${f.s1.id}`).expect(200);
    await p1.get(`/api/students/${f.s3.id}`).expect(403);
    await t1.get(`/api/students/${f.s3.id}`).expect(403);
    const log = await prisma.auditLog.findFirstOrThrow({ where: { action: 'GUARDIAN_LINK_CHANGED' } });
    expect(log).toMatchObject({ before: { authorized: true }, after: { authorized: false, authNote: 'قرار محكمة' } });
  });

  // ---------------------------------------------------------------- السجل واللوحة
  it('records who changed what with the request, and the database refuses to alter the log', async () => {
    const r = await admin.patch(`/api/users/${f.teacher1.userId}`, { fullName: 'أستاذ الرياضيات الأول' }).expect(200);
    const row = await prisma.auditLog.findFirstOrThrow({ where: { requestId: r.headers['x-request-id'] } });
    expect(row).toMatchObject({ userId: f.admin2.id, entityId: f.teacher1.userId, action: 'USER_UPDATED', before: { fullName: 'أستاذ الرياضيات' }, after: { fullName: 'أستاذ الرياضيات الأول' } });
    expect(row.ip).toBeTruthy();
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: 'X' } })).rejects.toThrow();
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
    await expect(prisma.auditLog.deleteMany({})).rejects.toThrow();
    // فصل اسم من حُذف حسابه مسموح وحده
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { userId: null, action: 'X' } })).rejects.toThrow();
    const t = await prisma.user.create({ data: { username: 'gone', role: 'PARENT', fullName: 'x', passwordHash: 'x' } }), a = await prisma.auditLog.create({ data: { userId: t.id, action: 'T', entity: 'User' } });
    await prisma.user.delete({ where: { id: t.id } });
    expect((await prisma.auditLog.findUniqueOrThrow({ where: { id: a.id } })).userId).toBeNull();
  });

  it('counts, filters, pages and exports the accounts', async () => {
    const s = (await boss.get('/api/users/summary').expect(200)).body;
    expect(s).toMatchObject({ students: 3, hasSuper: true });
    expect(s.admins).toBe(await prisma.user.count({ where: { role: 'ADMIN', isActive: true } }));
    expect(s.suspended).toBeGreaterThan(0);
    expect(s.activity.length).toBeGreaterThan(0);
    const p = (await boss.get('/api/users?role=ADMIN&adminRole=HR&pageSize=1').expect(200)).body;
    expect(p).toMatchObject({ total: 2, pageSize: 1 });
    expect((await boss.get('/api/users?search=mum').expect(200)).body.total + (await boss.get('/api/users?search=other@harf').expect(200)).body.total).toBe(1);
    await boss.get('/api/users?role=NOPE').expect(400);
    const n = (await boss.get('/api/users/export?role=TEACHER').expect(200)).body;
    expect(n.every((x: any) => x.role === 'TEACHER')).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: 'USERS_EXPORTED' } })).toBeGreaterThan(0);
  });
});
