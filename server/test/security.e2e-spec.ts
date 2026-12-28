import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { closePublishedPasswords } from '../src/core/published-passwords';
import { client, createApp, createFixtures, Fixtures, login, PASSWORD } from './helpers';
import { resetDb } from './reset-db';

/** المرحلة الأولى: دفعة الأمان */
describe('Security hardening (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  const signIn = (a: NestExpressApplication, username: string, password: string, ip: string) => request(a.getHttpServer()).post('/api/auth/login').set('CF-Connecting-IP', ip).send({ username, password });

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('stops guessing one account from many addresses, without revealing which usernames exist', async () => {
    process.env.RENDER = 'true';
    const hosted = await createApp();
    try {
      for (const name of ['teacher2', 'no-such-user']) {
        for (let i = 0; i < 20; i++) await signIn(hosted, name, 'wrong', `203.0.113.${i + 1}`).expect(401);
        const r = await signIn(hosted, name, PASSWORD, '203.0.113.200').expect(429);
        expect(r.body.message).toBe('محاولات كثيرة، يرجى الانتظار قليلاً');
      }
      await signIn(hosted, 'teacher1', PASSWORD, '203.0.113.201').expect(200);
    } finally {
      delete process.env.RENDER;
      await hosted.close();
    }
  }, 30_000);

  it('refuses a publicly known password', async () => {
    const parent = client(app, await login(app, 'parent2'));
    const r = await parent.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'Demo@1234' }).expect(400);
    expect(r.body.message).toContain('معروفة للعامة');
  });

  it('limits what one account can upload in a day', async () => {
    const token = await login(app, 'parent1');
    const up = () => request(app.getHttpServer()).post('/api/files').set('Authorization', `Bearer ${token}`).attach('file', Buffer.from('hello'), { filename: 'a.txt', contentType: 'text/plain' });
    await up().expect(201);
    await prisma.attachment.create({ data: { originalName: 'big', storedName: 'big', mimeType: 'text/plain', size: 60 * 1024 * 1024, uploadedById: f.parent1.userId } });
    expect((await up().expect(400)).body.message).toContain('الحد اليومي');
    await prisma.attachment.deleteMany({ where: { uploadedById: f.parent1.userId } });
  });

  it('closes accounts that still use a published password, once, and keeps everything else', async () => {
    const known = await bcrypt.hash('Demo@1234', 10);
    const temp = await bcrypt.hash('Fafin@2026', 10);
    const secretary = await prisma.user.create({ data: { username: 'secretary', role: 'ADMIN', fullName: 'أمانة السر', passwordHash: temp, mustChangePassword: true } });
    await prisma.user.update({ where: { id: f.teacher1.userId }, data: { passwordHash: known } });
    await prisma.user.updateMany({ where: { username: 'admin' }, data: { passwordHash: temp } });
    const oldToken = await login(app, 'teacher1', 'Demo@1234');
    const before = await prisma.user.count();

    // لا حساب إدارة سليماً: يبقى الأول مفتوحاً حتى لا تُقفل المنصة على أصحابها
    await prisma.user.update({ where: { id: f.admin2.id }, data: { isActive: false } });
    const first = await closePublishedPasswords(prisma);
    expect(first).toEqual({ closed: expect.arrayContaining(['teacher1', 'secretary']), keptAdmin: 'admin' });
    await client(app, oldToken).get('/api/auth/me').expect(401);
    await login(app, 'admin', 'Fafin@2026');

    await prisma.user.update({ where: { id: f.admin2.id }, data: { isActive: true } });
    expect(await closePublishedPasswords(prisma)).toEqual({ closed: ['admin'], keptAdmin: undefined });
    expect(await closePublishedPasswords(prisma)).toEqual({ closed: [] });
    expect(await prisma.user.count()).toBe(before);

    // تعيد الإدارة فتح الحساب من صفحة المستخدمين
    const admin = client(app, await login(app, 'admin2'));
    const r = await admin.post(`/api/users/${secretary.id}/reset-password`).expect((x) => expect(x.status).toBeLessThan(300));
    await login(app, 'secretary', r.body.tempPassword);
    await login(app, 'parent1');
  }, 30_000);
});
