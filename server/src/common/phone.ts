import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { Matches } from 'class-validator';

/** يوحّد الرقم: أرقام لاتينية بلا فواصل، و00 في البداية تصبح + */
export const normalizePhone = (v: string) =>
  v
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[\s().\-\u200e\u200f\u202a-\u202e]/g, '')
    .replace(/^00/, '+');

/** كل أرقام المنصة تُحفظ مع رمز البلد (E.164). الفارغ يصبح null فيقبله IsOptional */
export const IsPhone = () =>
  applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? normalizePhone(value) || null : value)),
    Matches(/^\+[1-9]\d{7,14}$/, { message: 'اختر رمز البلد واكتب رقم الهاتف كاملاً' }),
  );

/** جزء من رقم للبحث: 0912 يجب أن يطابق ‎+963912. يعيد undefined إن لم يكن النص رقماً */
export const phoneSearch = (q: string) => {
  const s = normalizePhone(q);
  return /^\+?\d+$/.test(s) ? s.replace(/^0+/, '') || undefined : undefined;
};
