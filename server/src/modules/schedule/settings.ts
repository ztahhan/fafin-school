import type { PrismaService } from '../../prisma/prisma.service';

/** أحداث يمكن للإدارة تشغيل إشعاراتها أو إيقافها */
export const LESSON_EVENTS = ['CREATED', 'CONFIRMED', 'MOVED', 'CANCELLED', 'TEACHER', 'ZOOM_READY', 'ZOOM_CHANGED', 'COMPLETED'] as const;
export type LessonEvent = (typeof LESSON_EVENTS)[number];
const DEFAULTS = { joinBefore: 15, joinAfter: 15, reminders: [1440, 60, 15], breakMinutes: 0, zoomAheadHours: 48, events: ['CREATED', 'CONFIRMED', 'MOVED', 'CANCELLED', 'TEACHER', 'ZOOM_CHANGED'] as string[] };

export async function scheduleSettings(prisma: PrismaService) {
  const { joinBefore, joinAfter, reminders, breakMinutes, zoomAheadHours, events } = (await prisma.scheduleSettings.findUnique({ where: { id: 1 } })) ?? DEFAULTS;
  return { joinBefore, joinAfter, reminders, breakMinutes, zoomAheadHours, events };
}
