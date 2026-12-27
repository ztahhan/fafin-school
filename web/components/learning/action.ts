'use client';
import { useFeedback } from '../feedback';

/** ينفّذ عملية ويعرض نجاحها أو خطأها. يعيد true عند النجاح */
export function useAction() {
  const fb = useFeedback();
  return {
    ...fb,
    run: async (fn: () => Promise<unknown>, ok: string, then?: () => void) => {
      try {
        await fn();
        fb.success(ok);
        then?.();
        return true;
      } catch (e) {
        fb.error(e);
        return false;
      }
    },
  };
}
