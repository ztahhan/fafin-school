/** اختبار وحدة لكل مستوى رياضيات. الإجابات محسوبة لا مكتوبة، فلا تخطئ */
type Q = { prompt: string; answer: string; options?: string[]; explanation: string };
const near = (n: number) => [n - 1, n, n + 1].map(String);

export const MATH_QUIZZES: Q[][] = [
  [2, 5, 1, 4, 3].map((n) => ({ prompt: `كم نجمة؟ ${'⭐'.repeat(n)}`, answer: String(n), options: near(n), explanation: 'نعد النجوم واحدة واحدة.' })),
  [4, 6, 1, 8, 9].map((n) => ({ prompt: `ما العدد بعد ${n}؟`, answer: String(n + 1), options: near(n + 1), explanation: `${n} ثم ${n + 1}.` })),
  [[2, 5], [4, 4], [6, 3], [1, 8], [7, 3]].map(([a, b]) => ({ prompt: `${a} + ${b} = ؟`, answer: String(a + b), explanation: `نبدأ من ${Math.max(a, b)} ونعد ${Math.min(a, b)}.` })),
  [[18, 25], [37, 46], [59, 14], [28, 28], [66, 27]].map(([a, b]) => ({ prompt: `${a} + ${b} = ؟`, answer: String(a + b), explanation: `الآحاد ${a % 10} + ${b % 10} = ${(a % 10) + (b % 10)}، نكتب ${((a % 10) + (b % 10)) % 10} ونحمل 1.` })),
  [[3, 5], [6, 2], [4, 10], [8, 5], [2, 9]].map(([a, b]) => ({ prompt: `${a} × ${b} = ؟`, answer: String(a * b), explanation: `${a} مجموعات في كل منها ${b}.` })),
  [[2, 14], [3, 15], [4, 20], [5, 30], [6, 24]].map(([d, n]) => ({ prompt: `كم 1/${d} من ${n}؟`, answer: String(n / d), explanation: `${n} ÷ ${d} = ${n / d}.` })),
  [[1, 4, 3], [2, 5, 4], [3, 8, 2], [5, 6, 3], [4, 7, 5]].map(([a, b, k]) => ({ prompt: `أكمل: ${a}/${b} = ؟/${b * k}`, answer: String(a * k), explanation: `ضربنا البسط والمقام في ${k}.` })),
  [[10, 90], [20, 50], [25, 200], [50, 38], [75, 40]].map(([p, n]) => ({ prompt: `كم ${p}% من ${n}؟`, answer: String((p * n) / 100), explanation: `${p}/100 × ${n} = ${(p * n) / 100}.` })),
  [[2, 1, 6], [3, 4, 5], [5, -2, 3], [4, 7, 2], [6, -5, 4]].map(([a, b, x]) => ({ prompt: `${a}س ${b < 0 ? '-' : '+'} ${Math.abs(b)} = ${a * x + b}. س = ؟`, answer: String(x), explanation: `${a}س = ${a * x}، ثم نقسم على ${a}.` })),
];
