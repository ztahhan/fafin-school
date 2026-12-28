import { BadRequestException } from '@nestjs/common';

/** يحوّل "YYYY-MM-DD" أو تاريخاً إلى تاريخ بلا وقت (UTC منتصف الليل) */
export function toDateOnly(input: string | Date): Date {
  const s = typeof input === 'string' ? input.slice(0, 10) : input.toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new BadRequestException('صيغة التاريخ غير صحيحة');
  const d = new Date(`${s}T00:00:00.000Z`);
  if (isNaN(d.getTime())) throw new BadRequestException('تاريخ غير صالح');
  return d;
}

/** تاريخ اليوم بتوقيت المدرسة: الخادم يعمل بتوقيت UTC فيتأخر يوماً بعد منتصف الليل المحلي */
export function today(now = new Date()): Date {
  return toDateOnly(new Intl.DateTimeFormat('en-CA', { timeZone: process.env.SCHOOL_TZ || 'Asia/Damascus', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now));
}

export function round(n: number, decimals = 2) {
  const f = Math.pow(10, decimals);
  return Math.round(n * f) / f;
}

export function paginate(page?: number | string, pageSize?: number | string) {
  const p = Math.max(1, Number(page) || 1);
  const s = Math.min(200, Math.max(1, Number(pageSize) || 25));
  return { skip: (p - 1) * s, take: s, page: p, pageSize: s };
}

export const DAY_NAMES = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/** حالات تعني أن الطالب حضر الحصة فعلاً. REVIEW ليست حضوراً ولا غياباً حتى تُراجع */
export const ATTENDED = ['PRESENT', 'LATE', 'LEFT_EARLY'] as const;
export const attended = (s: string) => (ATTENDED as readonly string[]).includes(s);
