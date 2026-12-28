import type { PrismaService } from '../../prisma/prisma.service';

/** أحداث يمكن للإدارة تشغيل إشعاراتها أو إيقافها */
export const LESSON_EVENTS = ['CREATED', 'CONFIRMED', 'MOVED', 'CANCELLED', 'TEACHER', 'ZOOM_READY', 'ZOOM_CHANGED', 'COMPLETED'] as const;
export type LessonEvent = (typeof LESSON_EVENTS)[number];
/** فحوص الموعد. ما كان منها إلزامياً يمنع المعلم، والإدارة تتجاوزه بتأكيد مسجل */
export const CHECKS = ['TEACHER_TIME', 'STUDENT_TIME', 'BREAK', 'LOAD', 'ZOOM', 'CREDIT'] as const;
export interface Warning { code: (typeof CHECKS)[number] | 'CLASS_TIME'; message: string }
const DEFAULTS = { joinBefore: 15, joinAfter: 15, reminders: [1440, 60, 15], breakMinutes: 0, zoomAheadHours: 48, events: ['CREATED', 'CONFIRMED', 'MOVED', 'CANCELLED', 'TEACHER', 'ZOOM_CHANGED'] as string[],
  replacementMode: 'PROPOSE', replacementOrder: ['SAME_LEVEL', 'PREFERRED', 'KNOWS_LEVEL', 'LOW_LOAD'] as string[], mandatoryChecks: [...CHECKS] as string[], requireSubscription: false,
};

export async function scheduleSettings(prisma: PrismaService) {
  const { joinBefore, joinAfter, reminders, breakMinutes, zoomAheadHours, events, replacementMode, replacementOrder, mandatoryChecks, requireSubscription } = (await prisma.scheduleSettings.findUnique({ where: { id: 1 } })) ?? DEFAULTS;
  return { joinBefore, joinAfter, reminders, breakMinutes, zoomAheadHours, events, replacementMode, replacementOrder, mandatoryChecks, requireSubscription };
}
