/** محاولات الدخول الفاشلة لكل حساب بمعرّفه، أو لكل اسم لا حساب له، مهما تعددت عناوين المهاجم (حد العنوان الواحد في Throttle) */
export const MAX_FAILURES = 20;
export const FAILURE_WINDOW = 15 * 60_000;
export const loginAttempts = new Map<string, { count: number; until: number }>();
