/** المبالغ في الخادم أعداد صحيحة بأصغر وحدة (سنت)، فلا تضيع كسور في الجمع */
export const fmtMoney = (minor: number, currency: string) => `${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
export const toMinor = (v: string): number | null => (/^\d{1,8}(\.\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v) * 100) : null);
export const fromMinor = (n: number) => (n / 100).toFixed(2).replace(/\.00$/, '');
