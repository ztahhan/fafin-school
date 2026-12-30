import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { client, createApp, createFixtures, Fixtures, PASSWORD } from './helpers';
import { resetDb } from './reset-db';

/** المدونة: المسودة والمجدول لا يصلان إلى الزوار، وصور المقالات وحدها عامة */
describe('Blog (e2e)', () => {
  let app: NestExpressApplication, f: Fixtures;
  const prisma = new PrismaClient();
  type C = ReturnType<typeof client>;
  let admin: C, teacher: C;
  const pub = (path: string) => request(app.getHttpServer()).get(path);
  const base = { title: 'كيف نقرأ مع الطفل؟', slug: 'reading', excerpt: 'أفكار للقراءة', body: '## بداية\nنص', author: 'فريق حرف', tags: ['قراءة', ' قراءة ', ''] };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    [admin, teacher] = await Promise.all(['admin2', 'teacher1'].map(async (username) => client(app, (await request(app.getHttpServer()).post('/api/auth/login').send({ username, password: PASSWORD }).expect(200)).body.accessToken)));
  }, 60_000);
  afterAll(async () => { await prisma.$disconnect(); await app.close(); });

  it('keeps drafts private, publishes, schedules and unpublishes', async () => {
    const a = (await admin.post('/api/articles', base).expect(201)).body;
    expect(a).toMatchObject({ isPublished: false, publishAt: null, tags: ['قراءة'] });
    expect((await pub('/api/public/articles').expect(200)).body).toEqual([]);
    await pub('/api/public/articles/reading').expect(404);

    const live = (await admin.patch(`/api/articles/${a.id}`, { ...base, isPublished: true }).expect(200)).body;
    const seen = (await pub('/api/public/articles/reading').expect(200)).body;
    expect(seen).toMatchObject({ title: base.title, body: base.body });
    expect(seen).not.toHaveProperty('createdById');
    expect(seen).not.toHaveProperty('id');
    // حفظ مقال منشور لا يغيّر تاريخ نشره
    expect((await admin.patch(`/api/articles/${a.id}`, { ...base, title: 'عنوان أدق', isPublished: true }).expect(200)).body.publishAt).toBe(live.publishAt);

    await admin.patch(`/api/articles/${a.id}`, { ...base, isPublished: true, publishAt: new Date(Date.now() + 3_600_000).toISOString() }).expect(200);
    await pub('/api/public/articles/reading').expect(404);
    await admin.patch(`/api/articles/${a.id}`, { ...base, isPublished: true, publishAt: new Date(Date.now() - 1000).toISOString() }).expect(200);
    expect((await pub('/api/public/articles')).body).toHaveLength(1);
    await admin.patch(`/api/articles/${a.id}`, { ...base, isPublished: false }).expect(200);
    expect((await pub('/api/public/articles')).body).toHaveLength(0);
    expect(await prisma.article.count()).toBe(1);
  });

  it('refuses bad links, duplicates, outside covers and people without the permission', async () => {
    await admin.post('/api/articles', base).expect(409);
    await admin.post('/api/articles', { ...base, slug: 'Bad Slug' }).expect(400);
    await admin.post('/api/articles', { ...base, slug: 'other', coverUrl: 'https://example.com/x.png' }).expect(400);
    await admin.post('/api/articles', { ...base, slug: 'other', body: '' }).expect(400);
    await teacher.get('/api/articles').expect(403);
    await teacher.post('/api/articles', { ...base, slug: 'mine' }).expect(403);
    await pub('/api/articles').expect(401);
  });

  it('serves article images to visitors, and nothing else', async () => {
    const id = (await prisma.article.findFirstOrThrow()).id, token = (await request(app.getHttpServer()).post('/api/auth/login').send({ username: 'admin2', password: PASSWORD })).body.accessToken;
    const up = (path: string) => request(app.getHttpServer()).post(path).set('Authorization', `Bearer ${token}`).attach('file', png, { filename: 'a.png', contentType: 'image/png' });
    const { url } = (await up(`/api/articles/${id}/images`).expect(201)).body;
    const r = await pub(url).expect(200);
    expect(r.headers['content-type']).toContain('image/png');
    await admin.patch(`/api/articles/${id}`, { ...base, coverUrl: url }).expect(200);
    // مرفق عادي لا يُفتح من المسار العام ولو عُرف معرّفه
    const other = await prisma.attachment.create({ data: { originalName: 'x.png', storedName: 'x.png', mimeType: 'image/png', size: png.length, uploadedById: f.admin2.id, blob: { create: { data: new Uint8Array(png) } } } });
    await pub(`/api/public/articles/images/${other.id}`).expect(404);
    await admin.del(`/api/articles/${id}`).expect(200);
    await pub(url).expect(404);
    expect(await prisma.attachment.count({ where: { id: other.id } })).toBe(1);
  });
});
