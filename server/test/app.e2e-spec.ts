import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { generateKeyPairSync } from 'node:crypto';
import { NotifyService } from '../src/core/notify.service';
import { today } from '../src/common/utils';
import { PlayService } from '../src/modules/app-client/play.service';
import { client, createApp, createFixtures, Fixtures, login, PASSWORD } from './helpers';
import { resetDb } from './reset-db';

/** Google هنا بديل محلي: لا يثبت الاختبار أن حساب Firebase أو Google Play الحقيقي يعمل */
describe('Android app endpoints (e2e)', () => {
  let app: NestExpressApplication, f: Fixtures, notify: NotifyService, play: PlayService;
  const prisma = new PrismaClient(), saved = { ...process.env }, realFetch = global.fetch;
  type C = ReturnType<typeof client>;
  let admin: C, t1: C, p1: C, p2: C;
  const pushes: { token: string; notification: { title: string; body: string }; data: { link: string } }[] = [], acks: string[] = [];
  const subs: Record<string, object> = {};
  const wait = async (ok: () => boolean) => { for (let i = 0; i < 60 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); };

  beforeAll(async () => {
    const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' });
    process.env.FCM_SERVICE_ACCOUNT = Buffer.from(JSON.stringify({ client_email: 'x@test', private_key: pem, project_id: 'harf-test' })).toString('base64');
    global.fetch = (async (u: string, o: RequestInit = {}) => {
      const json = (s: number, j: object) => new Response(JSON.stringify(j), { status: s });
      if (u.startsWith('https://oauth2')) return json(200, { access_token: 'tok', expires_in: 3600 });
      if (u.startsWith('https://fcm')) { const m = JSON.parse(o.body as string).message; pushes.push(m); return m.token === 'gone' ? json(404, { error: { details: [{ errorCode: 'UNREGISTERED' }] } }) : json(200, {}); }
      if (u.includes(':acknowledge')) { acks.push(u); return json(200, {}); }
      if (u.includes('/subscriptionsv2/tokens/')) { const s = subs[u.split('/').pop()!]; return s ? json(200, s) : json(404, {}); }
      return realFetch(u, o);
    }) as typeof fetch;
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    notify = app.get(NotifyService);
    play = app.get(PlayService);
    [admin, t1, p1, p2] = await Promise.all(['admin2', 'teacher1', 'parent1', 'parent2'].map(async (u) => client(app, await login(app, u))));
  }, 60_000);
  afterAll(async () => {
    global.fetch = realFetch;
    process.env = saved;
    await prisma.$disconnect();
    await app.close();
  });

  it('pushes a general text only, to live sessions of the right user, and forgets removed apps', async () => {
    for (const token of ['p1-phone', 'gone']) await p1.post('/api/devices', { token, lang: 'en' }).expect(200);
    await p2.post('/api/devices', { token: 'p2-phone', lang: 'ar' }).expect(200);
    await notify.notify([f.parent1.userId], { type: 'GRADES_PUBLISHED', title: 'علامات', body: 'طالب أول: 95', link: '/parent/grades' });
    await wait(() => pushes.length === 2);
    expect(pushes.map((p) => p.token).sort()).toEqual(['gone', 'p1-phone']);
    expect(pushes[0].notification).toEqual({ title: 'New grades', body: 'Open Harf to see the details.' });
    expect(pushes[0].data).toEqual({ link: '/parent/grades' });
    expect(JSON.stringify(pushes)).not.toContain('95');
    await new Promise((r) => setTimeout(r, 100));
    expect(await prisma.pushDevice.count({ where: { token: 'gone' } })).toBe(0);
  });

  it('stops after sign-out, moves the phone to the next account, and respects ended sessions and muted types', async () => {
    const send = async (id: string, type = 'EXAM') => { pushes.length = 0; await notify.notify([id], { type, title: 'x', link: '/parent/exams' }); await new Promise((r) => setTimeout(r, 150)); return pushes.map((p) => p.token); };
    await p2.del('/api/devices').send({ token: 'p1-phone' }).expect(200);
    expect(await send(f.parent1.userId)).toEqual(['p1-phone']);
    await p1.put('/api/account/preferences', { mutedTypes: ['EXAM'], email: false, reminders: true }).expect(200);
    expect(await send(f.parent1.userId)).toEqual([]);
    expect(await send(f.parent1.userId, 'NOTE')).toEqual(['p1-phone']);
    await prisma.user.update({ where: { id: f.parent1.userId }, data: { tokenVersion: { increment: 1 } } });
    expect(await send(f.parent1.userId, 'NOTE')).toEqual([]);
    p1 = client(app, await login(app, 'parent1'));
    await p1.post('/api/devices', { token: 'p2-phone', lang: 'ar' }).expect(200);
    expect(await send(f.parent2.userId)).toEqual([]);
    await p1.del('/api/devices').send({ token: 'p2-phone' }).expect(200);
    expect(await prisma.pushDevice.count({ where: { token: 'p2-phone' } })).toBe(0);
  });

  it('keeps in-app purchases closed until both the key and the switch are set', async () => {
    expect((await p1.get('/api/app/config').expect(200)).body).toEqual({ minVersion: 1, push: true, billing: false });
    expect((await p1.get('/api/play/catalog').expect(200)).body.enabled).toBe(false);
    await p1.post('/api/play/purchases', { token: 'tok-1' }).expect(503);
  });

  it('trusts only Google about a purchase: owner, product, dates, renewal and refund', async () => {
    process.env.PLAY_SERVICE_ACCOUNT = process.env.FCM_SERVICE_ACCOUNT;
    process.env.PLAY_BILLING = 'true';
    await admin.post('/api/finance/plans', { name: 'شهرية', priceMinor: 5000, months: 1, playProductId: 'Bad Id' }).expect(400);
    await admin.post('/api/finance/plans', { name: 'شهرية', priceMinor: 5000, months: 1, playProductId: 'harf_monthly' }).expect(201);
    const cat = (await p1.get('/api/play/catalog').expect(200)).body;
    expect(cat).toMatchObject({ enabled: true, plans: [{ playProductId: 'harf_monthly' }] });
    expect((await t1.get('/api/play/catalog').expect(200)).body.enabled).toBe(false);
    const kid = cat.children[0], in30 = new Date(Date.now() + 30 * 86400_000), in60 = new Date(Date.now() + 60 * 86400_000);
    const g = (state: string, expiry: Date, productId = 'harf_monthly') => ({ subscriptionState: `SUBSCRIPTION_STATE_${state}`, latestOrderId: 'GPA.1', acknowledgementState: 'ACKNOWLEDGEMENT_STATE_PENDING', lineItems: [{ productId, expiryTime: expiry.toISOString(), autoRenewingPlan: { autoRenewEnabled: true } }], externalAccountIdentifiers: { obfuscatedExternalAccountId: kid.accountId } });
    subs['tok-1'] = g('ACTIVE', in30);
    subs['tok-x'] = g('ACTIVE', in30, 'other_product');
    subs['tok-p'] = g('PENDING', in30);
    await p1.post('/api/play/purchases', { token: 'forged' }).expect(400);
    await p1.post('/api/play/purchases', { token: 'tok-x' }).expect(400);
    await p2.post('/api/play/purchases', { token: 'tok-1' }).expect(403);
    await t1.post('/api/play/purchases', { token: 'tok-1' }).expect(403);
    expect((await p1.post('/api/play/purchases', { token: 'tok-p' }).expect(200)).body.active).toBe(false);
    const both = await Promise.all([1, 2].map(() => p1.post('/api/play/purchases', { token: 'tok-1' })));
    expect(both.map((r) => [r.status, r.body.active])).toEqual([[200, true], [200, true]]);
    expect(acks.length).toBeGreaterThan(0);
    const mine = async () => (await p1.get('/api/finance/my').expect(200)).body.subscriptions;
    expect(await mine()).toHaveLength(1);
    expect((await mine())[0]).toMatchObject({ state: 'ACTIVE', studentId: kid.id, endsOn: `${in30.toISOString().slice(0, 10)}T00:00:00.000Z` });
    // تجديد ثم استرداد، كلاهما يصل من الفحص الدوري لا من الهاتف
    const later = new Date(Date.now() + 2 * 86400_000);
    subs['tok-1'] = g('ACTIVE', in60);
    await play.sync(later);
    expect((await mine())[0].endsOn.slice(0, 10)).toBe(in60.toISOString().slice(0, 10));
    subs['tok-1'] = g('EXPIRED', new Date(Date.now() - 86400_000));
    await play.sync(later);
    expect(await prisma.playPurchase.findUnique({ where: { token: 'tok-1' } })).toMatchObject({ state: 'EXPIRED' });
    // بتاريخ المنصة لا بتاريخ UTC: بينهما ساعات يختلف فيها اليوم
    expect(new Date((await mine())[0].endsOn) <= today()).toBe(true);
  });

  it('serves the same routes under /api/v1 with a bearer token for every role', async () => {
    const request = (await import('supertest')).default;
    for (const u of ['admin2', 'teacher1', 'parent1']) {
      const r = await request(app.getHttpServer()).post('/api/v1/auth/app-login').send({ username: u, password: PASSWORD }).expect(200);
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${r.body.accessToken}`).expect(200);
    }
  });
});
