import { tx } from './i18n';

export type ContentStatus = 'DRAFT' | 'REVIEW' | 'APPROVED';
export type QuestionType = 'CHOICE' | 'TRUE_FALSE' | 'INPUT';
export type ActivityType = 'HANDS_ON' | 'MATCH' | 'ORDER';
export type TajweedTier = 'FOUNDATION' | 'INTERMEDIATE' | 'ADVANCED';

export interface Level { id: string; name: string; age: number; order: number; isActive: boolean; isOpen: boolean; stageId: string }
export interface Stage { id: string; code: string; name: string; minAge: number; maxAge: number; description: string | null; goals: string[]; order: number; isActive: boolean; levels: Level[] }
export interface PlayQuestion { id: string; type: QuestionType; prompt: string; options: string[]; answer?: string; explanation?: string | null }
export interface Activity { id?: string; type: ActivityType; title: string; instructions: string | null; items: string[] }
export interface AttemptResult { correct: number; total: number; percent: number; mastered: boolean; masteryPercent: number; points: number; badges: string[]; results: { questionId: string; ok: boolean; answer: string; explanation: string | null }[] }

export const CONTENT_STATUS: Record<ContentStatus, string> = { DRAFT: tx('قيد الإعداد'), REVIEW: tx('بانتظار المراجعة'), APPROVED: tx('معتمد') };
export const CONTENT_COLOR = { DRAFT: 'gray', REVIEW: 'amber', APPROVED: 'green' } as const;
export const CURRICULUM_STATUS: Record<string, string> = { DRAFT: tx('مسودة'), ACTIVE: tx('فعّال'), ARCHIVED: tx('مؤرشف') };
export const DIFFICULTY: Record<string, string> = { EASY: tx('سهل'), MEDIUM: tx('متوسط'), HARD: tx('متقدم') };
export const QURAN_TRACKS: Record<string, string> = { READING: tx('القراءة والتأسيس'), MEMORIZATION: tx('الحفظ والمراجعة'), TAJWEED: tx('التجويد'), RECITATION: tx('التلاوة') };
export const TIERS: Record<TajweedTier, string> = { FOUNDATION: tx('تأسيسي'), INTERMEDIATE: tx('متوسط'), ADVANCED: tx('متقدم') };
export const LEVEL_SOURCE: Record<string, string> = { AGE: tx('حسب العمر'), PLACEMENT: tx('اختبار تحديد المستوى'), TEACHER: tx('حدده المعلم'), ADMIN: tx('حددته الإدارة') };
export const ATTEMPT_KIND: Record<string, string> = { LESSON: tx('درس'), UNIT: tx('اختبار وحدة'), PLACEMENT: tx('تحديد المستوى') };
export const ACTIVITY_TYPES: Record<ActivityType, string> = { HANDS_ON: tx('نشاط عملي'), MATCH: tx('وصل'), ORDER: tx('ترتيب') };
export const QUESTION_TYPES: Record<QuestionType, string> = { CHOICE: tx('اختيار من متعدد'), TRUE_FALSE: tx('صح أو خطأ'), INPUT: tx('إجابة قصيرة') };
export const SKILLS: Record<string, string> = {
  READING: tx('القراءة'),
  MATH: tx('الرياضيات'),
  ENGLISH: tx('الإنجليزية'),
  SCIENCE: tx('العلوم'),
  GENERAL: tx('مهارة عامة'),
  QURAN_READING: tx('القراءة القرآنية'),
  QURAN_MEMORIZATION: tx('الحفظ'),
  QURAN_TAJWEED: tx('التجويد'),
};
/** المهارات المناسبة لكل مادة */
export const skillsFor = (code: string) => (code === 'QURAN' ? ['QURAN_READING', 'QURAN_MEMORIZATION', 'QURAN_TAJWEED'] : code === 'AR' ? ['READING', 'GENERAL'] : code === 'MATH' ? ['MATH'] : code === 'EN' ? ['ENGLISH'] : code === 'SCI' ? ['SCIENCE'] : ['GENERAL']);
export const MASTERY = ['', tx('يحتاج إعادة'), tx('مقبول'), tx('جيد'), tx('جيد جداً'), tx('متقن')];
export const masteryOptions = [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: `${n} — ${MASTERY[n]}` }));

export const BADGES: Record<string, { icon: string; name: string; hint: string }> = {
  FIRST_LESSON: { icon: '🌱', name: tx('البداية'), hint: tx('أتقن أول درس') },
  LESSONS_10: { icon: '⭐', name: tx('عشرة دروس'), hint: tx('أتقن عشرة دروس') },
  LESSONS_50: { icon: '🏅', name: tx('خمسون درساً'), hint: tx('أتقن خمسين درساً') },
  EXPLORER: { icon: '🧭', name: tx('المستكشف'), hint: tx('أتقن دروساً في أربع مواد') },
  PERSEVERANCE: { icon: '💪', name: tx('المثابر'), hint: tx('حاول من جديد حتى أتقن') },
  READER: { icon: '📖', name: tx('القارئ'), hint: tx('خمسة دروس في العربية') },
  MATHEMATICIAN: { icon: '🔢', name: tx('الرياضي'), hint: tx('خمسة دروس في الرياضيات') },
  SCIENTIST: { icon: '🔬', name: tx('العالِم'), hint: tx('خمسة دروس في العلوم') },
  QURAN_FIRST: { icon: '🌙', name: tx('أول حفظ'), hint: tx('أتم أول مقطع من حفظه') },
  QURAN_FIVE: { icon: '✨', name: tx('خمسة مقاطع'), hint: tx('أتم خمسة مقاطع من حفظه') },
  QURAN_REVIEWER: { icon: '🔁', name: tx('المراجع'), hint: tx('خمس مراجعات لمحفوظه') },
};
export const SUBJECT_ICONS: Record<string, string> = { AR: '📖', MATH: '🔢', EN: '🔤', SCI: '🔬', SOC: '🌍', IT: '💻', ETH: '🤝', ART: '🎨', FIN: '🪙', QURAN: '🌙' };

/** تمرير نص المحتوى كما هو في إعادة الترتيب */
export function move<T>(list: T[], i: number, by: number) {
  const j = i + by;
  if (j < 0 || j >= list.length) return list;
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** الكسر الناقص (؟/12) والعدد السالب ينقلبان داخل سطر عربي، فنعزلهما من اليسار إلى اليمين */
export const math = (s: string) => s.replace(/[\d؟]+\/[\d؟]+|(?<=^|[\s(=،:×÷])-\d+(?:[.\/]\d+)*/g, '\u2066$&\u2069');
