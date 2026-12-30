import type { ReactNode } from 'react';

/** العمليات الحسابية تُقرأ من اليسار ولا تنكسر بين سطرين، ولو كانت داخل نص عربي */
export const mathText = (s: string): ReactNode => {
  const parts = s.split(/(\d+(?: [-+×=] \d+)+)/);
  return parts.length === 1 ? s : parts.map((p, i) => (i % 2 ? <bdi key={i} dir="ltr" className="whitespace-nowrap">{p}</bdi> : p));
};
