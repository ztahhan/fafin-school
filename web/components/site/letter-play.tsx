'use client';
import { useT } from '@/lib/lang';
import { useEffect, useState } from 'react';

type P = [number, number];
/** أجسام الحروف بلا نقاط؛ النقاط وحدها تحدد الحرف */
const BODIES = {
  hah: 'M112 128 C164 98 224 116 312 128 C190 138 112 194 112 270 C112 350 196 384 304 356',
  beh: 'M62 162 C52 238 96 268 210 268 C324 268 368 238 358 162',
  reh: 'M262 128 C300 232 250 330 118 344',
} as const;
type Body = keyof typeof BODIES;

const LETTERS: { ch: string; body: Body; dots: P[]; word: string }[] = [
  { ch: 'ح', body: 'hah', dots: [], word: 'حلم' },
  { ch: 'ج', body: 'hah', dots: [[222, 258]], word: 'جرأة' },
  { ch: 'خ', body: 'hah', dots: [[212, 44]], word: 'خيال' },
  { ch: 'ب', body: 'beh', dots: [[210, 354]], word: 'بداية' },
  { ch: 'ت', body: 'beh', dots: [[164, 150], [256, 150]], word: 'تجربة' },
  { ch: 'ث', body: 'beh', dots: [[164, 158], [256, 158], [210, 76]], word: 'ثقة' },
  { ch: 'ر', body: 'reh', dots: [], word: 'رحلة' },
  { ch: 'ز', body: 'reh', dots: [[250, 52]], word: 'زهرة' },
];
/** مكان استراحة «نقطة» حين لا يحتاجها الحرف */
const REST: P = [378, 372];

export function NuqtaFace() {
  return (
    <>
      <circle r="38" fill="var(--color-dot)" />
      <g className="nuqta-eyes">
        <ellipse cx="-13" cy="-6" rx="8.5" ry="11" fill="#fff" />
        <ellipse cx="13" cy="-6" rx="8.5" ry="11" fill="#fff" />
        <circle cx="-11" cy="-3" r="5" fill="var(--color-ink)" />
        <circle cx="15" cy="-3" r="5" fill="var(--color-ink)" />
      </g>
      <path d="M-10 13 Q0 24 10 13" fill="none" stroke="var(--color-ink)" strokeWidth="4.5" strokeLinecap="round" />
    </>
  );
}

/** لعبة الواجهة: انقل النقطة فيتغيّر الحرف */
export function LetterPlay() {
  const t = useT();
  const [i, setI] = useState(0);
  const [touched, setTouched] = useState(false);
  const cur = LETTERS[i];

  useEffect(() => {
    if (touched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setI((x) => (x + 1) % LETTERS.length), 2600);
    return () => clearInterval(t);
  }, [touched]);

  const pick = (n: number) => {
    setTouched(true);
    setI(n);
  };

  return (
    <div className="mx-auto w-full max-w-[460px]">
      <button type="button" onClick={() => pick((i + 1) % LETTERS.length)} className="block w-full cursor-pointer rounded-[2.5rem] focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-ink" aria-label={t('انقل النقطة إلى الحرف التالي')}>
        <svg viewBox="0 0 430 420" className="h-auto w-full overflow-visible" aria-hidden>
          {(Object.keys(BODIES) as Body[]).map((b) => (
            <path key={b} d={BODIES[b]} fill="none" stroke="var(--color-brand-700)" strokeWidth="50" strokeLinecap="round" strokeLinejoin="round" className="letter-body" style={{ opacity: cur.body === b ? 1 : 0 }} />
          ))}
          {[2, 1, 0].map((d) => {
            const [x, y] = cur.dots[d] ?? cur.dots[0] ?? REST;
            const shown = d === 0 || !!cur.dots[d];
            return (
              <g key={d} className="nuqta" style={{ transform: `translate(${x}px, ${y}px) scale(${shown ? 1 : 0})` }}>
                <NuqtaFace />
              </g>
            );
          })}
        </svg>
      </button>
      <p className="mt-2 text-center font-display text-4xl font-extrabold text-ink" aria-live={touched ? 'polite' : 'off'}>
        <span className="text-brand-700">{cur.ch}</span> <span className="text-2xl font-bold">{t('مثل')}</span> {cur.word}{t(cur.word) !== cur.word && <span className="text-2xl font-bold"> ({t(cur.word)})</span>}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label={t('اختر حرفاً')}>
        {LETTERS.map((l, n) => (
          <button key={l.ch} type="button" onClick={() => pick(n)} aria-pressed={n === i} className={`h-11 w-11 rounded-full pb-1 font-display text-2xl font-bold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink ${n === i ? 'bg-ink text-white' : 'bg-white/60 text-ink hover:bg-white'}`}>
            {l.ch}
          </button>
        ))}
      </div>
    </div>
  );
}
