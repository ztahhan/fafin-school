import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { client, createApp, createFixtures, Fixtures, login } from './helpers';
import { resetDb } from './reset-db';

const PUBLIC = [
  'GET /api/health', 'GET /api/app/config', 'GET /api/public/site', 'GET /api/public/library', 'POST /api/public/inquiries', 'POST /api/public/applications', 'POST /api/public/zoom/webhook', 'GET /api/public/certificates/{serial}',
  // المقالات المنشورة وصورها فقط (المسودات يفحصها blog)
  'GET /api/public/articles', 'GET /api/public/articles/{slug}', 'GET /api/public/articles/images/{id}',
  'POST /api/auth/login', 'POST /api/auth/logout', 'POST /api/auth/mobile-login', 'POST /api/auth/teacher-mobile-login', 'POST /api/auth/app-login',
  'POST /api/auth/forgot', 'POST /api/auth/reset', 'POST /api/auth/verify-email', 'POST /api/auth/invitation', 'POST /api/auth/invitation/accept',
];
const NIL = '00000000-0000-4000-8000-000000000000';
/** ما لا يجوز لولي أمر أن يصل إليه مهما كانت الصلاحيات الافتراضية */
const STAFF = /\/(finance|payroll|marketing|zoom|users|audit|privacy|moderation|settings|dashboard\/admin|dashboard\/teacher|analytics\/platform|analytics\/teachers|certificates\/templates|exams\/bank|exams\/options|inquiries|applications|articles)(\/|$)/;

describe('Every API route (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  let routes: { method: string; path: string }[];

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    routes = Object.entries(doc.paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => ({ method: m.toUpperCase(), path })));
  });
  afterAll(async () => { await prisma.$disconnect(); await app.close(); });

  const call = (r: { method: string; path: string }, token?: string) => {
    const q = request(app.getHttpServer())[r.method.toLowerCase() as 'get'](r.path.replace(/\{[^}]+\}/g, NIL));
    return token ? q.set('Authorization', `Bearer ${token}`) : q;
  };

  it('answers 401 to a visitor on everything that is not on the short public list', async () => {
    expect(routes.length).toBeGreaterThan(200);
    expect(PUBLIC.filter((p) => !routes.some((r) => `${r.method} ${r.path}` === p))).toEqual([]);
    const open: string[] = [];
    for (const r of routes) {
      const name = `${r.method} ${r.path}`;
      if (!PUBLIC.includes(name) && (await call(r)).status !== 401) open.push(name);
    }
    expect(open).toEqual([]);
  }, 60_000);

  it('refuses parents on every administration route', async () => {
    const token = await login(app, 'parent1');
    // فواتير ولي الأمر وانضمامه إلى حصة ابنه له أصلاً (ويفحصهما finance وlive)، وإعدادات المنصة العامة بلا أسرار
    const own = /\/finance\/my|\/finance\/invoices\/\{id\}(\/proof)?$|\/finance\/accounts$|\/zoom\/lessons\/\{id\}\/(join|link)$/;
  
    const open: string[] = [];
    let n = 0;
    for (const r of routes) {
      if (!STAFF.test(r.path) || own.test(r.path) || (r.method === 'GET' && r.path === '/api/settings') || PUBLIC.includes(`${r.method} ${r.path}`)) continue;
      n++;
      const s = (await call(r, token)).status;
      if (s !== 403) open.push(`${r.method} ${r.path} ${s}`);
    }
    expect(n).toBeGreaterThan(40);
    expect(open).toEqual([]);
  }, 60_000);

  it('reports health without details, and the same routes under /api/v1', async () => {
    expect((await request(app.getHttpServer()).get('/api/health').expect(200)).body).toEqual({ status: 'ok' });
    await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer()).get('/api/v1/students').expect(401);
  });

  it('gives exam options within the teacher scope and dashboard work by permission', async () => {
    const t = client(app, await login(app, 'teacher1')), a = client(app, await login(app, 'admin2'));
    const o = (await t.get('/api/exams/options').expect(200)).body;
    expect(o.targets.map((x: { id: string }) => x.id)).toEqual([f.ssAMath.id]);
    expect((await a.get('/api/exams/options').expect(200)).body.targets).toHaveLength(3);
    const w = (await a.get('/api/dashboard/admin').expect(200)).body.work;
    expect(w.finance).toMatchObject({ collectedMinor: 0, outstandingMinor: 0 });
    expect(w.todo).toEqual({ inquiries: 0, applications: 0, exams: 0, reports: 0, deletions: 0 });
  });
});
