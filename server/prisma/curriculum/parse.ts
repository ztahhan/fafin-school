import type { ActivityType, Difficulty, QuestionPurpose, QuestionType } from '@prisma/client';

/**
 * صيغة نصية مختصرة لملفات المحتوى:
 *   #المستوى|الفصل|الوحدة|الوصف|أهداف
 *   -درس بعنوان ووصف وأهداف (قيد الإعداد)
 *   *درس كامل: عنوان|وصف|أهداف|مهارات|متطلبات|دقائق|صعوبة
 *   >سطر محتوى   H نشاط عملي   M وصل   O ترتيب   e تمرين   q سؤال تقييم: نص|خيارات|إجابة|شرح
 * الأسئلة تُفحص عند القراءة: إجابة خارج الخيارات توقف الإضافة كلها.
 */
export interface ParsedQuestion {
  purpose: QuestionPurpose;
  type: QuestionType;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string | null;
}
export interface ParsedLesson {
  title: string;
  summary: string;
  objectives: string[];
  skills: string[];
  prerequisites: string[];
  content: string | null;
  difficulty: Difficulty;
  durationMinutes: number;
  masteryCriteria: string | null;
  masteryPercent: number;
  status: 'DRAFT' | 'REVIEW';
  activities: { type: ActivityType; title: string; instructions: string; items: string[] }[];
  questions: ParsedQuestion[];
}
export interface ParsedUnit {
  level: number;
  termNo: number;
  title: string;
  description: string;
  objectives: string[];
  lessons: ParsedLesson[];
}

const list = (s?: string) => (s ?? '').split(';').map((x) => x.trim()).filter(Boolean);
const DIFF: Record<string, Difficulty> = { E: 'EASY', M: 'MEDIUM', H: 'HARD' };

function question(text: string, purpose: QuestionPurpose, where: string): ParsedQuestion {
  const [prompt, opts, answer, explanation] = text.split('|').map((x) => x.trim());
  const type: QuestionType = opts === 'TF' ? 'TRUE_FALSE' : opts ? 'CHOICE' : 'INPUT';
  const options = type === 'TRUE_FALSE' ? ['صح', 'خطأ'] : list(opts);
  if (!prompt || !answer || (type !== 'INPUT' && !options.includes(answer))) throw new Error(`${where}: سؤال غير صالح: ${text}`);
  if (new Set(options).size !== options.length) throw new Error(`${where}: خيارات مكررة: ${text}`);
  return { purpose, type, prompt, options, answer, explanation: explanation || null };
}

export function parseCurriculum(text: string, where: string): ParsedUnit[] {
  const units: ParsedUnit[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const kind = line[0];
    const rest = line.slice(1).trim();
    const lessons = units[units.length - 1]?.lessons;
    const lesson = lessons?.[lessons.length - 1];
    const f = rest.split('|').map((x) => x.trim());
    if (kind === '#') units.push({ level: Number(f[0]), termNo: Number(f[1]), title: f[2], description: f[3], objectives: list(f[4]), lessons: [] });
    else if (kind === '-' || kind === '*') {
      const full = kind === '*';
      lessons.push({
        title: f[0],
        summary: f[1],
        objectives: list(f[2]),
        skills: list(f[3]),
        prerequisites: f[4] === 'لا يوجد' ? [] : list(f[4]),
        durationMinutes: Number(f[5]) || 20,
        difficulty: DIFF[f[6]] ?? 'EASY',
        content: null,
        masteryCriteria: full ? 'ينفّذ النشاط، ويجيب إجابة صحيحة عن ثلاثة من أسئلة التقييم الأربعة على الأقل' : null,
        masteryPercent: full ? 75 : 80,
        status: full ? 'REVIEW' : 'DRAFT',
        activities: [],
        questions: [],
      });
    } else if (kind === '>') lesson.content = lesson.content ? `${lesson.content}\n${line.slice(1)}` : line.slice(1);
    else if (kind === 'H') lesson.activities.push({ type: 'HANDS_ON', title: f[0], instructions: f.slice(1).join('|'), items: [] });
    else if (kind === 'M' || kind === 'O') lesson.activities.push({ type: kind === 'M' ? 'MATCH' : 'ORDER', title: f[0], instructions: f[1], items: list(f[2]) });
    else if (kind === 'e' || kind === 'q') lesson.questions.push(question(rest, kind === 'e' ? 'EXERCISE' : 'ASSESSMENT', `${where} / ${lesson.title}`));
    else throw new Error(`${where}: سطر غير مفهوم: ${line}`);
  }
  return units;
}

export function parsePlacement(text: string) {
  const out = new Map<string, (ParsedQuestion & { level: number })[]>();
  let code = '';
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    if (line[0] === '@') out.set((code = line.slice(1).trim()), []);
    else out.get(code)!.push({ level: Number(line[0]), ...question(line.slice(1), 'ASSESSMENT', `تحديد المستوى ${code}`) });
  }
  return out;
}
