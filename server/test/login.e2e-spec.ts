import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { loginAttempts, MAX_FAILURES } from '../src/core/login-attempts';
import { findByLogin } from '../src/common/login-id';
import { client, createApp, createFixtures, Fixtures, PASSWORD } from './helpers';
import { resetDb } from './reset-db';
import request from 'supertest';

/** الدخول باسم المستخدم أو الهاتف أو البريد، وتغيير اسم المستخدم */
describe('login by username, phone or email', () => {
  const prisma = new PrismaClient();
  let app: NestExpressApplication, f: Fixtures;
  // كل طلب من عنوان مختلف، فلا يوقفه حد المحاولات للعنوان الواحد
  let ip = 0;
  const post = (path: string, username: string, password = PASSWORD) => request(app.getHttpServer()).post(`/api/auth/${path}`).set('CF-Connecting-IP', `203.0.113.${(ip++ % 250) + 1}`).send({ username, password });
  const web = (username: string, password = PASSWORD) => post('login', username, password);
  const set = (id: string, data: object) => prisma.user.update({ where: { id }, data });
  const names = async (typed: string) => (await findByLogin(prisma, typed)).map((u) => u.username).sort();

  beforeAll(async () => {
    await resetDb();
    f = await createFixtures(prisma);
    process.env.RENDER = 'true';
    app = await createApp();
    delete process.env.RENDER;
    await set(f.parent1.userId, { phone: '+963991234567', email: 'mother_1@harf.test' });
    await set(f.parent2.userId, { phone: '+40771060049', email: 'father@harf.test' });
  }, 60_000);
  beforeEach(() => loginAttempts.clear());
  afterAll(async () => { await prisma.$disconnect(); await app.close(); });

  it('accepts the registered phone in every common form, and the email in any case', async () => {
    for (const typed of ['parent1', ' Parent1 ', '+963991234567', '00963 991 234 567', '963991234567', '0991234567', '0991-234-567', '٠٩٩١٢٣٤٥٦٧', 'mother_1@harf.test', 'Mother_1@Harf.Test']) expect([typed, await names(typed)]).toEqual([typed, ['parent1']]);
    for (const typed of ['0991234567', '+963 991 234 567', 'MOTHER_1@harf.test']) expect((await web(typed).expect(200)).body.user.id).toBe(f.parent1.userId);
    await post('mobile-login', '0991234567').expect(200);
    await post('app-login', 'father@harf.test').expect(200);
  });

  it('finds an old number saved without its country code', async () => {
    await set(f.teacher2.userId, { phone: '0944555666' });
    for (const typed of ['0944555666', '944555666', '+963944555666', '00963944555666', '963944555666']) expect([typed, await names(typed)]).toEqual([typed, ['teacher2']]);
    for (const typed of ['44555666', '+9631944555666', '0963944555666']) expect([typed, await names(typed)]).toEqual([typed, []]);
    await set(f.teacher2.userId, { phone: null });
  });

  it('never matches part of a number, another country or a wildcard', async () => {
    for (const typed of ['1234567', '34567', '+40991234567', '%', '%@%', 'mother%@harf.test', 'motherx1@harf.test', '_______', '+', '0', '', '@']) expect([typed, await names(typed)]).toEqual([typed, []]);
    await web('0991234567', 'wrong').expect(401);
    await web('%@%').expect(401);
  });

  it('tells apart two accounts that share a phone by their passwords', async () => {
    await set(f.teacher1.userId, { phone: '+963991234567', passwordHash: await bcrypt.hash('Teacher#123', 10) });
    expect((await web('0991234567').expect(200)).body.user.id).toBe(f.parent1.userId);
    expect((await web('0991234567', 'Teacher#123').expect(200)).body.user.id).toBe(f.teacher1.userId);
    // كلمة المرور نفسها: التطبيق يختار صاحب دوره، والموقع يطلب اسم المستخدم
    await set(f.teacher1.userId, { passwordHash: await bcrypt.hash(PASSWORD, 10) });
    expect((await post('mobile-login', '0991234567').expect(200)).body.user.id).toBe(f.parent1.userId);
    expect((await post('teacher-mobile-login', '0991234567').expect(200)).body.user.id).toBe(f.teacher1.userId);
    expect((await web('0991234567').expect(401)).body.message).toContain('ادخل باسم المستخدم');
    await web('teacher1').expect(200);
    // حساب موقوف لا يحجب الفعال
    await set(f.teacher1.userId, { isActive: false });
    expect((await web('0991234567').expect(200)).body.user.id).toBe(f.parent1.userId);
    await set(f.teacher1.userId, { isActive: true, phone: null });
  });

  it('counts guesses on the account, whichever way it is named', async () => {
    loginAttempts.set(f.parent1.userId, { count: MAX_FAILURES - 3, until: Date.now() + 60_000 });
    for (const typed of ['parent1', '0991234567', 'mother_1@harf.test']) await web(typed, 'wrong').expect(401);
    for (const typed of ['parent1', '+963991234567', 'mother_1@harf.test']) await web(typed).expect(429);
    loginAttempts.clear();
    await web('0991234567').expect(429); // القفل محفوظ في القاعدة
    await set(f.parent1.userId, { lockedUntil: null });
    // رقم لا حساب له: الرد نفسه، مهما اختلفت كتابته
    loginAttempts.set('?933000111', { count: MAX_FAILURES - 1, until: Date.now() + 60_000 });
    await web('0933000111', 'wrong').expect(401);
    await web('0933 000 111', 'wrong').expect(429);
  });

  it('a locked account does not lock the other one on the same phone', async () => {
    await set(f.teacher1.userId, { phone: '+963991234567', lockedUntil: new Date(Date.now() + 60_000), passwordHash: await bcrypt.hash('Teacher#123', 10) });
    await web('0991234567', 'Teacher#123').expect(429);
    expect((await web('0991234567').expect(200)).body.user.id).toBe(f.parent1.userId);
    await set(f.teacher1.userId, { phone: null, lockedUntil: null, passwordHash: await bcrypt.hash(PASSWORD, 10) });
  });

  it('lets people change their username with their password, and keeps them signed in', async () => {
    const me = client(app, (await web('parent1').expect(200)).body.accessToken);
    const change = (username: string, password = PASSWORD) => me.post('/api/account/username', { username, password });
    await change('umm.ali', 'wrong').expect(400);
    await change('teacher2').expect(409);
    for (const bad of ['ab', '0991234567', 'أم علي', 'a b', 'x@harf.test', 'a'.repeat(41), 'parent1']) await change(bad).expect(400);
    expect((await change(' Umm.Ali ').expect(200)).body.username).toBe('umm.ali');
    expect((await me.get('/api/auth/me').expect(200)).body.username).toBe('umm.ali');
    expect((await me.get('/api/account/preferences').expect(200)).body).toMatchObject({ phone: '+963991234567', address: 'mother_1@harf.test' });
    await web('parent1').expect(401);
    for (const typed of ['umm.ali', '0991234567']) await web(typed).expect(200);
    await me.post('/api/auth/confirm-password', { password: PASSWORD }).expect(200);
    expect(await prisma.auditLog.count({ where: { action: 'USERNAME_CHANGED', entityId: f.parent1.userId } })).toBe(1);
    await request(app.getHttpServer()).post('/api/account/username').set('CF-Connecting-IP', '203.0.113.251').send({ username: 'someone', password: PASSWORD }).expect(401);
  });

  it('a username made of digits cannot take over someone else’s phone login', async () => {
    // اسم قديم من أرقام يطابق رقم شخص آخر: لكل منهما كلمة مروره
    await set(f.teacher2.userId, { username: '0771060049', passwordHash: await bcrypt.hash('Teacher#123', 10) });
    expect((await web('0771060049').expect(200)).body.user.id).toBe(f.parent2.userId);
    expect((await web('0771060049', 'Teacher#123').expect(200)).body.user.id).toBe(f.teacher2.userId);
  });

  it('sends the reset link when the phone is typed', async () => {
    await client(app).post('/api/auth/forgot', { login: '0771060049' }).expect(200);
    await new Promise((r) => setTimeout(r, 300));
    expect(await prisma.passwordReset.findMany({ where: { purpose: 'RESET' }, select: { userId: true, email: true } })).toEqual([{ userId: f.parent2.userId, email: 'father@harf.test' }]);
  });
});
