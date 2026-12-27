import { Injectable, NotFoundException } from '@nestjs/common';
import { AbsentScorePolicy, AssessmentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { round } from '../../common/utils';

export interface SubjectResult {
  sectionSubjectId: string;
  subjectId: string;
  subjectName: string;
  coefficient: number;
  /** معدل المادة في كل فصل (نسبة مئوية) */
  terms: Record<string, number | null>;
  /** المعدل السنوي للمادة */
  year: number | null;
}

export interface StudentResult {
  studentId: string;
  fullName: string;
  studentNumber: string;
  subjects: SubjectResult[];
  /** المعدل العام لكل فصل */
  termOverall: Record<string, number | null>;
  yearOverall: number | null;
  rank?: number;
  passed: boolean | null;
}

/**
 * سياسة احتساب المعدلات في منصة حرف التعليمية:
 * 1) معدل المادة في الفصل = Σ(العلامة ÷ العلامة العظمى × وزن التقييم) ÷ Σ الأوزان × 100
 *    - الغياب عن التقييم: صفر أو استبعاد حسب إعداد المدرسة
 *    - التقييم غير المصحح للطالب لا يدخل في حسابه
 * 2) المعدل السنوي للمادة = Σ(معدل الفصل × وزن الفصل) ÷ Σ أوزان الفصول التي لها علامات
 * 3) المعدل العام = Σ(معدل المادة × معامل المادة) ÷ Σ المعاملات
 * 4) الترتيب داخل المستوى حسب المعدل العام
 */
@Injectable()
export class GradingService {
  constructor(private prisma: PrismaService) {}

  async settings() {
    const s = await this.prisma.schoolSettings.findUnique({ where: { id: 1 } });
    return { passMark: s?.passMark ?? 50, decimals: s?.roundingDecimals ?? 2, absentPolicy: s?.absentScorePolicy ?? AbsentScorePolicy.ZERO };
  }

  /** نتائج جميع طلاب مستوى (أو طلاب محددين) */
  async sectionResults(sectionId: string, opts: { approvedOnly: boolean; studentIds?: string[]; sectionSubjectIds?: string[] }) {
    const section = await this.prisma.section.findUnique({ where: { id: sectionId }, include: { gradeLevel: true, year: { include: { terms: { orderBy: { order: 'asc' } } } } } });
    if (!section) throw new NotFoundException('المستوى غير موجود');
    const cfg = await this.settings();
    const terms = section.year.terms;
    const [sectionSubjects, enrollments] = await Promise.all([
      this.prisma.sectionSubject.findMany({
        where: { sectionId, ...(opts.sectionSubjectIds ? { id: { in: opts.sectionSubjectIds } } : {}) },
        include: { subject: true },
        orderBy: { subject: { name: 'asc' } },
      }),
      this.prisma.enrollment.findMany({
        where: { sectionId, ...(opts.studentIds ? { studentId: { in: opts.studentIds } } : {}) },
        include: { student: { select: { id: true, fullName: true, studentNumber: true, status: true } } },
        orderBy: { student: { fullName: 'asc' } },
      }),
    ]);
    const statuses: AssessmentStatus[] = opts.approvedOnly ? ['APPROVED'] : ['DRAFT', 'SUBMITTED', 'APPROVED'];
    const assessments = await this.prisma.assessment.findMany({
      where: { sectionSubjectId: { in: sectionSubjects.map((s) => s.id) }, status: { in: statuses } },
      include: { scores: { where: { studentId: { in: enrollments.map((e) => e.studentId) } } } },
    });

    const results: StudentResult[] = enrollments.map(({ student }) => {
      const subjects: SubjectResult[] = sectionSubjects.map((ss) => {
        const termAvgs: Record<string, number | null> = {};
        for (const t of terms) {
          let num = 0;
          let den = 0;
          for (const a of assessments) {
            if (a.sectionSubjectId !== ss.id || a.termId !== t.id || a.maxScore <= 0) continue;
            const sc = a.scores.find((s) => s.studentId === student.id);
            if (!sc) continue;
            if (sc.absent) {
              if (cfg.absentPolicy === 'ZERO') den += a.weight;
              continue;
            }
            if (sc.value === null || sc.value === undefined) continue;
            num += (sc.value / a.maxScore) * a.weight;
            den += a.weight;
          }
          termAvgs[t.id] = den > 0 ? round((num / den) * 100, cfg.decimals) : null;
        }
        let yNum = 0;
        let yDen = 0;
        for (const t of terms) {
          const v = termAvgs[t.id];
          if (v === null || v === undefined || t.weight <= 0) continue;
          yNum += v * t.weight;
          yDen += t.weight;
        }
        return {
          sectionSubjectId: ss.id,
          subjectId: ss.subjectId,
          subjectName: ss.subject.name,
          coefficient: ss.coefficient,
          terms: termAvgs,
          year: yDen > 0 ? round(yNum / yDen, cfg.decimals) : null,
        };
      });
      const overall = (pick: (s: SubjectResult) => number | null) => {
        let n = 0;
        let d = 0;
        for (const s of subjects) {
          const v = pick(s);
          if (v === null || s.coefficient <= 0) continue;
          n += v * s.coefficient;
          d += s.coefficient;
        }
        return d > 0 ? round(n / d, cfg.decimals) : null;
      };
      const termOverall: Record<string, number | null> = {};
      for (const t of terms) termOverall[t.id] = overall((s) => s.terms[t.id]);
      const yearOverall = overall((s) => s.year);
      return {
        studentId: student.id,
        fullName: student.fullName,
        studentNumber: student.studentNumber,
        subjects,
        termOverall,
        yearOverall,
        passed: yearOverall === null ? null : yearOverall >= cfg.passMark && subjects.every((s) => s.year === null || s.year >= cfg.passMark),
      };
    });

    // الترتيب (يتشارك المتساوون نفس الترتيب)
    if (!opts.studentIds) {
      const sorted = results.filter((r) => r.yearOverall !== null).sort((a, b) => b.yearOverall! - a.yearOverall!);
      sorted.forEach((r, i) => {
        r.rank = i > 0 && sorted[i - 1].yearOverall === r.yearOverall ? sorted[i - 1].rank : i + 1;
      });
    }
    return { section, terms, sectionSubjects, results, passMark: cfg.passMark };
  }

  /** ترتيب طالب داخل مستواه */
  async studentRank(sectionId: string, studentId: string, approvedOnly: boolean) {
    const r = await this.sectionResults(sectionId, { approvedOnly });
    return { rank: r.results.find((x) => x.studentId === studentId)?.rank ?? null, of: r.results.filter((x) => x.yearOverall !== null).length };
  }
}
