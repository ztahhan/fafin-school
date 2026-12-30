import { ApiError } from './api';
import { tx } from './i18n';

type Confirm = (o: { title: string; message: string; confirmText?: string }) => Promise<false | object>;
const CODES: Record<string, [flag: string, title: string, go: string]> = {
  AGE_MISMATCH: ['allowAgeMismatch', tx('العمر لا يناسب الصف'), tx('سجّله رغم ذلك')],
  DUPLICATE_STUDENT: ['allowDuplicate', tx('الطالب مسجل من قبل؟'), tx('طالب آخر، أكمل')],
};
/** يعيد الطلب بتأكيد صريح عندما ينبّه الخادم إلى عمر لا يناسب أو طالب مكرر. يعيد null إن تراجع المستخدم */
export async function withConfirm<T>(confirm: Confirm, send: (flags: Record<string, true>) => Promise<T>): Promise<T | null> {
  const flags: Record<string, true> = {};
  for (;;) {
    try { return await send(flags); } catch (e) {
      const c = e instanceof ApiError && e.code ? CODES[e.code] : undefined;
      if (!c || flags[c[0]]) throw e;
      if (!(await confirm({ title: c[1], message: (e as Error).message, confirmText: c[2] }))) return null;
      flags[c[0]] = true;
    }
  }
}
