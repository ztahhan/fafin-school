import { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { execSync } from 'node:child_process';
import request from 'supertest';
import { client, createApp, createFixtures, Fixtures, login, todayIso } from './helpers';
import { resetDb } from './reset-db';

/** المناهج، مستوى الطالب المستقل لكل مادة، وأكاديمية القرآن وخصوصية تسجيلات الأطفال */
describe('Curriculum and Quran academy (e2e)', () => {
  let app: NestExpressApplication;
  const prisma = new PrismaClient();
  let f: Fixtures;
  let admin: ReturnType<typeof client>;
  let t1: ReturnType<typeof client>;
  let t2: ReturnType<typeof client>;
  let p1: ReturnType<typeof client>;
  let p2: ReturnType<typeof client>;
  const tokens: Record<string, string> = {};
  let math: { id: string; subjectId: string };
  let lessonId: string;
  const S = (id: string) => `/api/learning/students/${id}`;
  const WEBM = Buffer.concat([Buffer.from('1a45dfa3', 'hex'), Buffer.alloc(2000, 7)]);
  const upload = (who: string, url: string, fields: Record<string, string>, file: Buffer = WEBM, type = 'audio/webm') => {
    const r = request(app.getHttpServer()).post(url).set('Authorization', `Bearer ${tokens[who]}`);
    for (const [k, v] of Object.entries(fields)) r.field(k, v);
    return r.attach('file', file, { filename: 'recitation.webm', contentType: type });
  };
  const levelOf = (order: number) => prisma.learningLevel.findUniqueOrThrow({ where: { order } });

  beforeAll(async () => {
    await resetDb();
    app = await createApp();
    f = await createFixtures(prisma);
    for (const u of ['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2']) tokens[u] = await login(app, u);
    [admin, t1, t2, p1, p2] = ['admin2', 'teacher1', 'teacher2', 'parent1', 'parent2'].map((u) => client(app, tokens[u]));
    math = await prisma.curriculum.findFirstOrThrow({ where: { subjectId: f.math.id } });
    // عمر الطالب الأول 8 سنوات
    const birth = new Date();
    birth.setUTCFullYear(birth.getUTCFullYear() - 8);
    birth.setUTCDate(birth.getUTCDate() - 30);
    await prisma.student.update({ where: { id: f.s1.id }, data: { birthDate: birth } });
  }, 60_000);
  afterAll(async () => {
    await prisma.$disconnect();
    await app.close();
  });

  it('seeds three stages, nine levels, and units with lessons for every subject and level', async () => {
    const stages = (await admin.get('/api/curriculum/stages').expect(200)).body as { levels: { age: number }[] }[];
    expect(stages.map((s) => s.levels.map((l) => l.age))).toEqual([[4, 5, 6], [7, 8, 9], [10, 11, 12]]);
    const units = await prisma.curriculumUnit.findMany({ include: { level: true, curriculum: { include: { subject: true } }, lessons: true } });
    for (const code of ['AR', 'MATH', 'EN', 'SCI', 'SOC', 'IT', 'ETH', 'ART', 'FIN', 'QURAN'])
      for (let order = 1; order <= 9; order++) {
        const n = units.filter((u) => u.curriculum.subject.code === code && u.level.order === order);
        expect([code, order, n.length > 0 && n.every((u) => u.lessons.length > 0)]).toEqual([code, order, !(code === 'FIN' && order <= 3)]);
      }
    // لا محتوى معتمد تلقائياً، ولا نص قرآني ولا شرح تجويد مختلق
    expect(await prisma.lesson.count({ where: { status: 'APPROVED' } })).toBe(0);
    expect(await prisma.quranVerse.count()).toBe(0);
    expect(await prisma.tajweedRule.count({ where: { OR: [{ explanation: { not: null } }, { status: { not: 'DRAFT' } }] } })).toBe(0);
  });

  it('never overwrites existing curricula when the seed runs again', async () => {
    const before = await prisma.lesson.count();
    execSync('npx tsx prisma/seed-curriculum.ts', { env: process.env, cwd: `${__dirname}/..` });
    expect(await prisma.lesson.count()).toBe(before);
  });

  it('hides content from parents until it is approved, and lets only managers approve it', async () => {
    const level5 = await levelOf(5);
    const unit = await prisma.curriculumUnit.findFirstOrThrow({ where: { curriculumId: math.id, levelId: level5.id }, orderBy: { order: 'asc' }, include: { lessons: { orderBy: { order: 'asc' } } } });
    lessonId = unit.lessons[0].id;
    await p1.get(`${S(f.s1.id)}/lessons/${lessonId}`).expect(404);
    const path = (await p1.get(`${S(f.s1.id)}/curricula/${math.id}`).expect(200)).body;
    expect(path.level.id).toBe(level5.id); // المستوى من العمر ما لم يُحدَّد غيره
    expect(path.units[0].lessons.every((l: { ready: boolean }) => !l.ready)).toBe(true);
    for (const c of [t1, p1]) await c.post(`/api/curriculum/units/${unit.id}/approve`).expect(403);
    await t1.post(`/api/curriculum/lessons/${lessonId}/status`, { status: 'APPROVED' }).expect(403);
    // العنوان وحده لا يُعتمد
    await admin.post(`/api/curriculum/lessons/${unit.lessons[1].id}/status`, { status: 'APPROVED' }).expect(400);
    const r = (await admin.post(`/api/curriculum/units/${unit.id}/approve`).expect(201)).body;
    expect(r).toEqual({ lessons: 1, quizzes: 1 });
    const l = (await p1.get(`${S(f.s1.id)}/lessons/${lessonId}`).expect(200)).body;
    expect(l.questions.length).toBeGreaterThanOrEqual(4);
    expect(l.questions.every((q: object) => !('answer' in q))).toBe(true); // الإجابات لا تصل إلى المتصفح
  });

  it('grades in the server, keeps every attempt, and rewards mastery once', async () => {
    const qs = await prisma.question.findMany({ where: { lessonId, purpose: 'ASSESSMENT' } });
    const answers = qs.map((q) => ({ questionId: q.id, value: q.answer }));
    const url = `${S(f.s1.id)}/lessons/${lessonId}/attempt`;
    await t1.post(url, { answers }).expect(403);
    await p2.post(url, { answers }).expect(403);
    const bad = (await p1.post(url, { answers: [] }).expect(201)).body;
    expect(bad).toMatchObject({ percent: 0, mastered: false, points: 0 });
    let o = (await p1.get(S(f.s1.id)).expect(200)).body;
    expect(o.review.map((r: { lessonId: string }) => r.lessonId)).toEqual([lessonId]);
    const good = (await p1.post(url, { answers }).expect(201)).body;
    expect(good).toMatchObject({ percent: 100, mastered: true, points: 10 });
    expect(good.badges).toContain('FIRST_LESSON');
    expect((await p1.post(url, { answers }).expect(201)).body.points).toBe(0);
    await p1.post(url, { answers: [{ questionId: f.s1.id, value: 'x' }] }).expect(400);
    o = (await p1.get(S(f.s1.id)).expect(200)).body;
    expect(o.points).toBe(10);
    expect(o.review).toEqual([]);
    expect(o.attempts.length).toBe(3);
    expect(await prisma.lessonProgress.findFirst({ where: { studentId: f.s1.id, lessonId } })).toMatchObject({ bestPercent: 100, attempts: 3 });
    // لا يُحذف درس تعلّم منه طالب
    await admin.del(`/api/curriculum/lessons/${lessonId}`).expect(409);
  });

  it('accepts Arabic digits and grades unit quizzes', async () => {
    const quiz = await prisma.quiz.findFirstOrThrow({ where: { kind: 'UNIT', status: 'APPROVED' }, include: { questions: true } });
    const ar = (s: string) => s.replace(/\d/g, (d) => String.fromCharCode(0x660 + Number(d)));
    const r = (await p1.post(`${S(f.s1.id)}/quizzes/${quiz.id}/attempt`, { answers: quiz.questions.map((q) => ({ questionId: q.id, value: ar(q.answer) })) }).expect(201)).body;
    expect(r).toMatchObject({ percent: 100, mastered: true, points: 15 });
  });

  it('keeps an independent level per subject, with history', async () => {
    const [l3, l6] = [await levelOf(3), await levelOf(6)];
    await t1.post(`${S(f.s1.id)}/levels`, { subjectId: f.arabic.id, levelId: l3.id }).expect(403); // ليست مادته
    await t1.post(`${S(f.s3.id)}/levels`, { subjectId: f.math.id, levelId: l3.id }).expect(403); // ليس طالبه
    await p1.post(`${S(f.s1.id)}/levels`, { subjectId: f.math.id, levelId: l3.id }).expect(403);
    await t1.post(`${S(f.s1.id)}/levels`, { subjectId: f.math.id, levelId: l6.id, note: 'متقدم' }).expect(201);
    await t2.post(`${S(f.s1.id)}/levels`, { subjectId: f.arabic.id, levelId: l3.id }).expect(201);
    const o = (await p1.get(S(f.s1.id)).expect(200)).body;
    const by = (c: string) => o.subjects.find((s: { code: string }) => s.code === c).level.order;
    expect([by('MATH'), by('AR'), by('SCI')]).toEqual([6, 3, 5]);
    await admin.post(`${S(f.s1.id)}/levels`, { subjectId: f.math.id, levelId: l3.id }).expect(201);
    expect(await prisma.studentSubjectLevel.count({ where: { studentId: f.s1.id, subjectId: f.math.id } })).toBe(2);
    expect(await prisma.studentSubjectLevel.count({ where: { studentId: f.s1.id, subjectId: f.math.id, isCurrent: true } })).toBe(1);
  });

  it('places a student by the first level not yet mastered, without overriding the teacher', async () => {
    const sci = await prisma.curriculum.findFirstOrThrow({ where: { subject: { code: 'SCI' } } });
    const url = `${S(f.s1.id)}/placement/${sci.id}`;
    await p1.get(url).expect(404); // لم يُعتمد بعد
    const quiz = await prisma.quiz.findFirstOrThrow({ where: { curriculumId: sci.id, kind: 'PLACEMENT' }, include: { questions: { include: { level: true } } } });
    await admin.post(`/api/curriculum/quizzes/${quiz.id}/status`, { status: 'APPROVED' }).expect(201);
    const shown = (await p1.get(url).expect(200)).body.questions as { id: string }[];
    expect(shown.length).toBe(15); // خمسة مستويات حول مستوى العمر
    const answer = (upTo: number) => shown.map(({ id }) => { const q = quiz.questions.find((x) => x.id === id)!; return { questionId: id, value: q.level!.order <= upTo ? q.answer : '' }; });
    const r = (await p1.post(`${url}/attempt`, { answers: answer(3) }).expect(201)).body;
    expect(r.applied).toBe(true);
    expect(r.suggestedLevel.id).toBe((await levelOf(4)).id);
    const [mathPlacement] = await prisma.quiz.findMany({ where: { curriculumId: math.id, kind: 'PLACEMENT' }, include: { questions: true } });
    await admin.post(`/api/curriculum/quizzes/${mathPlacement.id}/status`, { status: 'APPROVED' }).expect(201);
    const m = (await p1.post(`${S(f.s1.id)}/placement/${math.id}/attempt`, { answers: [] }).expect(201)).body;
    expect(m.applied).toBe(false);
  });

  it('lets a teacher draft a full lesson in their own subject, and sends edited approved lessons back to review', async () => {
    const unit = await prisma.curriculumUnit.findFirstOrThrow({ where: { curriculumId: math.id } });
    const arUnit = await prisma.curriculumUnit.findFirstOrThrow({ where: { curriculum: { subjectId: f.arabic.id } } });
    const q = { type: 'CHOICE', prompt: '1 + 1 = ؟', options: ['2', '3'], answer: '2' };
    const body = { unitId: unit.id, title: 'درس المعلم', summary: 'وصف', objectives: ['هدف'], content: 'محتوى', masteryCriteria: '75%', activities: [{ type: 'ORDER', title: 'رتب', items: ['1', '2'] }], questions: [q, q, q] };
    await t1.post('/api/curriculum/lessons', { ...body, unitId: arUnit.id }).expect(403);
    await p1.post('/api/curriculum/lessons', body).expect(403);
    await t1.post('/api/curriculum/lessons', { ...body, questions: [{ ...q, answer: '9' }] }).expect(400);
    const { id } = (await t1.post('/api/curriculum/lessons', body).expect(201)).body;
    await t1.post(`/api/curriculum/lessons/${id}/status`, { status: 'REVIEW' }).expect(201);
    await admin.post(`/api/curriculum/lessons/${id}/status`, { status: 'APPROVED' }).expect(201);
    await t1.put(`/api/curriculum/lessons/${id}`, body).expect(403);
    await admin.put(`/api/curriculum/lessons/${id}`, { ...body, title: 'معدل' }).expect(200);
    expect((await prisma.lesson.findUniqueOrThrow({ where: { id } })).status).toBe('REVIEW');
    await admin.del(`/api/curriculum/lessons/${id}`).expect(200);
  });

  it('versions a curriculum without touching student records', async () => {
    const progress = await prisma.lessonProgress.count();
    const copy = (await admin.post(`/api/curriculum/curricula/${math.id}/clone`).expect(201)).body;
    expect(copy).toMatchObject({ version: 2, status: 'DRAFT' });
    const n = (id: string) => prisma.question.count({ where: { OR: [{ lesson: { unit: { curriculumId: id } } }, { quiz: { curriculumId: id } }] } });
    expect(await n(copy.id)).toBe(await n(math.id));
    await admin.patch(`/api/curriculum/curricula/${copy.id}`, { status: 'ACTIVE' }).expect(200);
    expect((await prisma.curriculum.findUniqueOrThrow({ where: { id: math.id } })).status).toBe('ARCHIVED');
    expect(await prisma.lessonProgress.count()).toBe(progress);
    await admin.patch(`/api/curriculum/curricula/${math.id}`, { status: 'ACTIVE' }).expect(200);
    await admin.patch(`/api/curriculum/curricula/${copy.id}`, { status: 'DRAFT' }).expect(200);
    await admin.del(`/api/curriculum/curricula/${copy.id}`).expect(200);
  });

  it('adds a new age stage and level without code changes, and reorders levels', async () => {
    const s = (await admin.post('/api/curriculum/stages', { code: 'TEENS', name: 'اليافعون', minAge: 13, maxAge: 15 }).expect(201)).body;
    const l = (await admin.post('/api/curriculum/levels', { stageId: s.id, name: 'اليافعون 1', age: 13 }).expect(201)).body;
    expect(l.order).toBe(10);
    const ids = (await prisma.learningLevel.findMany({ orderBy: { order: 'asc' } })).map((x) => x.id);
    await admin.post('/api/curriculum/reorder', { kind: 'levels', ids }).expect(201);
    await admin.post('/api/curriculum/reorder', { kind: 'levels', ids: ids.slice(1) }).expect(400);
    await admin.del(`/api/curriculum/stages/${s.id}`).expect(409);
    await admin.del(`/api/curriculum/levels/${l.id}`).expect(200);
    await admin.del(`/api/curriculum/stages/${s.id}`).expect(200);
  });

  describe('Quran academy', () => {
    let hafs: { id: string };
    let warsh: { id: string };
    let recitation: { id: string; attachmentId: string };
    beforeAll(async () => {
      hafs = await prisma.quranNarration.findUniqueOrThrow({ where: { code: 'HAFS' } });
      warsh = await prisma.quranNarration.findUniqueOrThrow({ where: { code: 'WARSH' } });
      const quran = await prisma.subject.findUniqueOrThrow({ where: { code: 'QURAN' } });
      await prisma.teacherSubject.create({ data: { teacherId: f.teacher2.id, subjectId: quran.id } }); // معلم القرآن
    });

    it('keeps narrations separate and needs a named specialist to approve them', async () => {
      const list = (await p1.get('/api/quran/narrations').expect(200)).body as { code: string }[];
      expect(list.map((n) => n.code)).toEqual(['HAFS', 'WARSH']);
      const src = { source: 'ملف اختبار' };
      const send = (id: string, text: string) => upload('admin2', `/api/quran/narrations/${id}/import-text`, src, Buffer.from(text), 'text/plain');
      await send(hafs.id, '108|1|x\n108|2|y').expect(400); // ينقص آية عن عدّ الرواية
      await send(hafs.id, '108|1|x\n108|3|y').expect(400);
      expect((await send(hafs.id, '108|1|نص 1\n108|2|نص 2\n108|3|نص 3').expect(201)).body).toEqual({ surahs: 1, verses: 3 });
      expect(await prisma.quranVerse.count({ where: { narrationId: warsh.id } })).toBe(0);
      const s = (c: typeof p1) => c.get(`/api/quran/narrations/${hafs.id}/surahs/108`).expect(200).then((r) => r.body.verses.length);
      expect([await s(t2), await s(p1)]).toEqual([3, 0]);
      const n = { name: 'حفص عن عاصم', imam: 'عاصم', narrator: 'حفص', mushafSource: 'ملف اختبار', status: 'APPROVED' };
      await admin.patch(`/api/quran/narrations/${hafs.id}`, n).expect(400);
      await admin.patch(`/api/quran/narrations/${hafs.id}`, { ...n, reviewerName: 'مختص' }).expect(200);
      expect(await s(p1)).toBe(3);
      const rule = await prisma.tajweedRule.findFirstOrThrow({ where: { narrationId: warsh.id } });
      await admin.post(`/api/quran/rules/${rule.id}/status`, { status: 'APPROVED', reviewerName: 'مختص' }).expect(400);
      await admin.put(`/api/quran/rules/${rule.id}`, { narrationId: hafs.id, tier: rule.tier, title: rule.title }).expect(404);
      const more = (await admin.post('/api/quran/narrations', { code: 'SHUBA', name: 'شعبة عن عاصم', imam: 'عاصم', narrator: 'شعبة' }).expect(201)).body;
      expect(more.isActive).toBe(false);
    });

    it('records memorization and revision for the Quran teacher only', async () => {
      const url = `/api/quran/students/${f.s1.id}`;
      const rec = { surahNumber: 108, fromAyah: 1, toAyah: 3, startedOn: '2026-12-01' };
      await t1.post(`${url}/memorization`, rec).expect(403); // معلم رياضيات
      await p1.post(`${url}/memorization`, rec).expect(403);
      await t2.post(`${url}/memorization`, { ...rec, toAyah: 4 }).expect(400);
      const { id } = (await t2.post(`${url}/memorization`, rec).expect(201)).body;
      await t2.put(`${url}/memorization/${id}`, { ...rec, completedOn: '2026-12-10', mastery: 4 }).expect(200);
      await t2.post(`${url}/memorization/${id}/reviews`, { reviewedOn: '2026-12-12', mastery: 5, nextReviewOn: '2026-12-11' }).expect(400);
      await t2.post(`${url}/memorization/${id}/reviews`, { reviewedOn: '2026-12-12', mastery: 5, nextReviewOn: '2026-12-20' }).expect(201);
      await t2.put(`${url}/track`, { narrationId: warsh.id, tajweedTier: 'INTERMEDIATE', plan: 'خطة' }).expect(200);
      const q = (await p1.get(url).expect(200)).body;
      expect(q.track).toMatchObject({ narration: 'ورش عن نافع', tajweedTier: 'INTERMEDIATE' });
      // السجل السابق يبقى على روايته
      expect(q.memorization[0]).toMatchObject({ narration: 'حفص عن عاصم', mastery: 5 });
      expect(q.memorization[0].reviews.length).toBe(1);
      const o = (await p1.get(S(f.s1.id)).expect(200)).body;
      expect(o.badges.map((b: { code: string }) => b.code)).toContain('QURAN_FIRST');
      expect(o.subjects.filter((s: { code: string }) => s.code === 'QURAN').map((s: { narration: string }) => s.narration)).toEqual(['ورش عن نافع']);
      await p2.get(url).expect(403);
    });

    it('records a child only with guardian consent, and keeps the voice private', async () => {
      const url = `/api/quran/students/${f.s1.id}`;
      const range = { surahNumber: '1', fromAyah: '1', toAyah: '7' };
      await upload('parent1', `${url}/recitations`, range).expect(403);
      await t2.post(`${url}/consent`).expect(403); // الموافقة لولي الأمر وحده
      await p1.post(`${url}/consent`).expect(201);
      await upload('parent1', `${url}/recitations`, range, Buffer.from('not audio')).expect(400);
      recitation = (await upload('parent1', `${url}/recitations`, range).expect(201)).body;
      const file = `/api/files/${recitation.attachmentId}`;
      for (const c of [p1, t2, admin]) await c.get(file).expect(200);
      for (const c of [p2, t1]) await c.get(file).expect(403);
      await client(app).get(file).expect(401);
      const part = await request(app.getHttpServer()).get(file).set('Authorization', `Bearer ${tokens.parent1}`).set('Range', 'bytes=0-99').expect(206);
      expect(part.headers['content-range']).toBe(`bytes 0-99/${WEBM.length}`);
      expect((await t1.get(url).expect(200)).body.recitations).toEqual([]);
      expect((await t1.get('/api/quran/recitations').expect(200)).body).toEqual([]);
      expect((await t2.get('/api/quran/recitations').expect(200)).body.length).toBe(1);
      expect(await prisma.notification.count({ where: { userId: f.teacher2.userId, type: 'QURAN' } })).toBe(1);
    });

    it('lets the Quran teacher grade a recitation', async () => {
      const g = { pronunciation: 4, makharij: 3, tajweed: 4, feedback: 'أحسنت' };
      await t1.patch(`/api/quran/recitations/${recitation.id}`, g).expect(403);
      await t2.patch(`/api/quran/recitations/${recitation.id}`, { ...g, tajweed: 9 }).expect(400);
      await t2.patch(`/api/quran/recitations/${recitation.id}`, g).expect(200);
      expect((await p1.get(`/api/quran/students/${f.s1.id}`).expect(200)).body.recitations[0]).toMatchObject(g);
    });

    it('deletes the recordings when consent is withdrawn', async () => {
      expect((await p1.del(`/api/quran/students/${f.s1.id}/consent`).expect(200)).body).toEqual({ deleted: 1 });
      expect(await prisma.attachmentBlob.count({ where: { attachmentId: recitation.attachmentId } })).toBe(0);
      expect(await prisma.recitationSubmission.count()).toBe(0);
      await upload('parent1', `/api/quran/students/${f.s1.id}/recitations`, { surahNumber: '1', fromAyah: '1', toAyah: '7' }).expect(403);
      expect(await prisma.studentConsent.count({ where: { revokedAt: { not: null } } })).toBe(1); // السجل يبقى
    });
  });

  it('gives teachers a group view and parents a weekly report, each within scope', async () => {
    const g = (await t1.get(`/api/learning/group?sectionId=${f.secA.id}&curriculumId=${math.id}`).expect(200)).body;
    expect(g.students.map((s: { id: string }) => s.id).sort()).toEqual([f.s1.id, f.s2.id].sort());
    await t1.get(`/api/learning/group?sectionId=${f.secB.id}&curriculumId=${math.id}`).expect(403);
    await p1.get(`/api/learning/group?sectionId=${f.secA.id}&curriculumId=${math.id}`).expect(403);
    await t1.post(`${S(f.s1.id)}/skills`, { subjectId: f.math.id, skill: 'QURAN_READING', percent: 70 }).expect(400);
    await t1.post(`${S(f.s1.id)}/skills`, { subjectId: f.math.id, skill: 'MATH', percent: 70, strengths: 'الجمع' }).expect(201);
    const w = (await p1.get(`${S(f.s1.id)}/weekly`).expect(200)).body;
    expect(w.mastered.length).toBe(1);
    expect(w.points).toBe(25);
    expect(w.skills.length).toBe(1);
    expect(w.to.slice(0, 10)).toBe(todayIso());
    await p2.get(`${S(f.s1.id)}/weekly`).expect(403);
  });

  it('keeps past results when a quiz is deleted', async () => {
    const quiz = await prisma.quiz.findFirstOrThrow({ where: { kind: 'UNIT', attempts: { some: { studentId: f.s1.id } } } });
    const before = await prisma.learningAttempt.count({ where: { studentId: f.s1.id } });
    await t1.del(`/api/curriculum/quizzes/${quiz.id}`).expect(403);
    await admin.del(`/api/curriculum/quizzes/${quiz.id}`).expect(200);
    expect(await prisma.learningAttempt.count({ where: { studentId: f.s1.id } })).toBe(before);
  });
});
