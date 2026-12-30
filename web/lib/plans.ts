import { tx, type T } from './i18n';

/** ما تحتاجه مدة الباقة. weeks فارغة في باقات قديمة بالأشهر التقويمية */
export interface Span { period?: string; months: number; weeks: number | null }
/** كم أسبوعاً في وحدة السعر: الشهر أربعة أسابيع */
export const PERIOD_WEEKS: Record<string, number> = { WEEK: 1, MONTH: 4, YEAR: 52 };
const count = (n: number, unit: 'WEEK' | 'MONTH' | 'YEAR', t: T) =>
  unit === 'YEAR' ? t('سنة') : unit === 'MONTH' ? (n === 1 ? t('شهر') : n === 2 ? t('شهران') : t('{0} أشهر', n)) : n === 1 ? t('أسبوع') : n === 2 ? t('أسبوعان') : t('{0} أسابيع', n);
/** مدة الباقة كما تُقرأ: أسبوع، شهر، سنة */
export const planSpan = (p: Span, times = 1, t: T = tx) => (p.weeks === null ? count(p.months * times, 'MONTH', t) : p.period === 'YEAR' ? count(1, 'YEAR', t) : p.period === 'MONTH' ? count((p.weeks / 4) * times, 'MONTH', t) : count(p.weeks * times, 'WEEK', t));
