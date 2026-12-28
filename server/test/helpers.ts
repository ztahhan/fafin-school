import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { today } from '../src/common/utils';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/setup';

export const PASSWORD = 'Test@12345';

export async function createApp() {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication<NestExpressApplication>({ logger: ['error'], rawBody: true });
  configureApp(app);
  await app.init();
  return app;
}

export type Fixtures = Awaited<ReturnType<typeof createFixtures>>;

/** بيانات اختبار ثابتة: سنة حالية بفصلين، مستويان فيهما طلاب، أستاذان، ثلاثة طلاب، وليّا أمر */
export async function createFixtures(prisma: PrismaClient) {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const year = await prisma.academicYear.create({ data: { name: 'TEST-2026', startDate: new Date('2026-09-01'), endDate: new Date('2027-07-15'), isCurrent: true } });
  const t1 = await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الأول', order: 1, weight: 50, startDate: new Date('2026-09-01'), endDate: new Date('2027-01-31'), isCurrent: true } });
  const t2 = await prisma.term.create({ data: { yearId: year.id, name: 'الفصل الثاني', order: 2, weight: 50, startDate: new Date('2027-02-01'), endDate: new Date('2027-07-15') } });
  const grade1 = await prisma.gradeLevel.findUniqueOrThrow({ where: { number: 1 } });
  const grade2 = await prisma.gradeLevel.findUniqueOrThrow({ where: { number: 2 } });
  const math = await prisma.subject.findUniqueOrThrow({ where: { code: 'MATH' } });
  const arabic = await prisma.subject.findUniqueOrThrow({ where: { code: 'AR' } });
  const secA = await prisma.section.create({ data: { yearId: year.id, gradeLevelId: grade1.id } });
  const secB = await prisma.section.create({ data: { yearId: year.id, gradeLevelId: grade2.id } });
  const ssAMath = await prisma.sectionSubject.create({ data: { sectionId: secA.id, subjectId: math.id, weeklyPeriods: 5, coefficient: 2 } });
  const ssAAr = await prisma.sectionSubject.create({ data: { sectionId: secA.id, subjectId: arabic.id, weeklyPeriods: 5, coefficient: 2 } });
  const ssBMath = await prisma.sectionSubject.create({ data: { sectionId: secB.id, subjectId: math.id, weeklyPeriods: 5, coefficient: 2 } });

  const mkUser = (username: string, role: 'ADMIN' | 'TEACHER' | 'PARENT', fullName: string) => prisma.user.create({ data: { username, role, fullName, passwordHash: hash } });
  const admin2 = await mkUser('admin2', 'ADMIN', 'مدير الاختبار');
  const teacher1 = await prisma.teacher.create({ data: { user: { create: { username: 'teacher1', role: 'TEACHER', fullName: 'أستاذ الرياضيات', passwordHash: hash } } }, include: { user: true } });
  const teacher2 = await prisma.teacher.create({ data: { user: { create: { username: 'teacher2', role: 'TEACHER', fullName: 'أستاذ ثان', passwordHash: hash } } }, include: { user: true } });
  await prisma.teachingAssignment.createMany({
    data: [
      { teacherId: teacher1.id, sectionSubjectId: ssAMath.id },
      { teacherId: teacher2.id, sectionSubjectId: ssAAr.id },
      { teacherId: teacher2.id, sectionSubjectId: ssBMath.id },
    ],
  });
  // المعلمون المعتمدون للمواد (شرط للإسناد)
  await prisma.teacherSubject.createMany({
    data: [
      { teacherId: teacher1.id, subjectId: math.id },
      { teacherId: teacher2.id, subjectId: arabic.id },
      { teacherId: teacher2.id, subjectId: math.id },
    ],
  });

  const mkStudent = (n: number, sectionId: string) =>
    prisma.student.create({
      data: {
        studentNumber: `T${n}`,
        firstName: `طالب${n}`,
        fatherName: 'أب',
        lastName: 'اختبار',
        fullName: `طالب${n} أب اختبار`,
        gender: 'MALE',
        enrollments: { create: { yearId: year.id, sectionId } },
      },
    });
  const s1 = await mkStudent(1, secA.id);
  const s2 = await mkStudent(2, secA.id);
  const s3 = await mkStudent(3, secB.id);

  const parent1 = await prisma.guardian.create({ data: { user: { create: { username: 'parent1', role: 'PARENT', fullName: 'ولي أمر 1', passwordHash: hash } }, students: { create: { studentId: s1.id, relation: 'الأب' } } }, include: { user: true } });
  const parent2 = await prisma.guardian.create({ data: { user: { create: { username: 'parent2', role: 'PARENT', fullName: 'ولي أمر 3', passwordHash: hash } }, students: { create: { studentId: s3.id, relation: 'الأب' } } }, include: { user: true } });

  return { year, t1, t2, secA, secB, ssAMath, ssAAr, ssBMath, admin2, teacher1, teacher2, s1, s2, s3, parent1, parent2, grade1, grade2, math, arabic };
}

export async function login(app: NestExpressApplication, username: string, password = PASSWORD) {
  const res = await request(app.getHttpServer()).post('/api/auth/login').send({ username, password });
  if (res.status !== 200 && res.status !== 201) throw new Error(`login ${username} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.accessToken as string;
}

/** عميل HTTP بهوية مستخدم محدد */
export function client(app: NestExpressApplication, token?: string) {
  const srv = app.getHttpServer();
  const auth = <T extends request.Test>(r: T) => (token ? r.set('Authorization', `Bearer ${token}`) : r);
  return {
    get: (url: string) => auth(request(srv).get(url)),
    post: (url: string, body?: object) => auth(request(srv).post(url)).send(body ?? {}),
    put: (url: string, body?: object) => auth(request(srv).put(url)).send(body ?? {}),
    patch: (url: string, body?: object) => auth(request(srv).patch(url)).send(body ?? {}),
    del: (url: string) => auth(request(srv).delete(url)),
  };
}

/** اليوم بتوقيت المدرسة كما يحسبه الخادم، لا بالتوقيت العالمي (يختلفان بعد منتصف الليل) */
export const todayIso = () => today().toISOString().slice(0, 10);
