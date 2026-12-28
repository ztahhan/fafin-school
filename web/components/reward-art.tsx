'use client';
import { ReactNode, useId } from 'react';
import { clientLang, tx } from '@/lib/i18n';

export type Stage = 'FOUNDATION' | 'DEVELOPMENT' | 'MASTERY';
export interface Colors { primary: string; secondary: string; accent: string }
export interface RewardDesign { v: 1; art: string; shape: string; pattern: string; ribbon: boolean; sparkle: boolean; colors: Colors; assetId: string | null }
export interface Face { kind: string; tier: string | null; icon: string; nameAr: string; nameEn: string; descriptionAr: string; descriptionEn: string; category: string; design?: RewardDesign | null }

const INK = '#17323a';
type Draw = (c: Colors, kid: boolean) => ReactNode;
/** عينان وابتسامة: تظهر على الرسوم في تصميم 4–6 سنوات فقط */
const face = (kid: boolean, x = 50, y = 50, s = 1) => kid && <g transform={`translate(${x} ${y}) scale(${s})`} fill={INK}><circle cx="-8" cy="-3" r="2.8" /><circle cx="8" cy="-3" r="2.8" /><path d="M-7 5q7 7 14 0" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" /><circle cx="-14" cy="4" r="3" fill="#ff9aa8" opacity=".7" /><circle cx="14" cy="4" r="3" fill="#ff9aa8" opacity=".7" /></g>;
const STAR = 'M50 10l11.8 25.2 27.6 3.5-20.3 19 5.3 27.3L50 71.5 25.6 85l5.3-27.3-20.3-19 27.6-3.5z';

/** رسوم أصلية لمنصة حرف، كل منها في مربع 100×100 */
export const ART: Record<string, { label: string; draw: Draw }> = {
  star: { label: tx('نجمة'), draw: (c, k) => <><path d={STAR} fill={c.primary} stroke={c.accent} strokeWidth="3" strokeLinejoin="round" />{face(k, 50, 50)}</> },
  heart: { label: tx('قلب'), draw: (c, k) => <><path d="M50 86C18 63 11 47 11 34c0-13 10-20 20-20 8 0 15 5 19 12 4-7 11-12 19-12 10 0 20 7 20 20 0 13-7 29-39 52z" fill={c.primary} stroke={c.accent} strokeWidth="3" /><path d="M24 34q1-8 8-10" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />{face(k, 50, 46)}</> },
  balloon: { label: tx('بالون'), draw: (c, k) => <><path d="M50 72q-8 10 0 14t0 10" fill="none" stroke={c.accent} strokeWidth="2.5" /><ellipse cx="50" cy="38" rx="27" ry="31" fill={c.primary} /><path d="M45 72l5-5 5 5z" fill={c.accent} /><ellipse cx="39" cy="26" rx="5" ry="9" fill="#fff" opacity=".6" transform="rotate(25 39 26)" />{face(k, 50, 42)}</> },
  sun: { label: tx('شمس'), draw: (c, k) => <><g stroke={c.primary} strokeWidth="7" strokeLinecap="round">{Array.from({ length: 10 }, (_, i) => <path key={i} d="M50 8v9" transform={`rotate(${i * 36} 50 50)`} />)}</g><circle cx="50" cy="50" r="25" fill={c.primary} stroke={c.accent} strokeWidth="2" />{face(k, 50, 50)}</> },
  flower: { label: tx('زهرة'), draw: (c, k) => <>{Array.from({ length: 8 }, (_, i) => <ellipse key={i} cx="50" cy="24" rx="11" ry="18" fill={c.primary} transform={`rotate(${i * 45} 50 50)`} />)}<circle cx="50" cy="50" r="19" fill={c.secondary} stroke={c.accent} strokeWidth="3" />{face(k, 50, 50, 0.85)}</> },
  butterfly: { label: tx('فراشة'), draw: (c) => <><path d="M48 46C38 16 10 14 12 36c1 12 14 18 34 16C28 56 20 66 26 76c7 11 20 2 23-20z" fill={c.primary} /><path d="M52 46c10-30 38-32 36-10-1 12-14 18-34 16 18 4 26 14 20 24-7 11-20 2-23-20z" fill={c.primary} /><circle cx="26" cy="34" r="6" fill={c.secondary} /><circle cx="74" cy="34" r="6" fill={c.secondary} /><rect x="47" y="34" width="6" height="42" rx="3" fill={INK} /><path d="M49 35q-4-12-11-13M51 35q4-12 11-13" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" /></> },
  cloud: { label: tx('غيمة'), draw: (c, k) => <><path d="M28 74a17 17 0 0 1-2-34 24 24 0 0 1 46-4 19 19 0 0 1 2 38z" fill="#fff" stroke={c.accent} strokeWidth="3" />{face(k, 50, 54)}</> },
  rabbit: { label: tx('أرنب'), draw: () => <><path d="M34 44C22 20 26 6 34 6s14 16 12 36zM66 44c12-24 8-38 0-38S52 22 54 42z" fill="#f7efe8" stroke={INK} strokeWidth="2.5" /><path d="M35 34c-5-13-3-20 0-20s6 9 5 19zM65 34c5-13 3-20 0-20s-6 9-5 19z" fill="#ffb7c0" /><circle cx="50" cy="62" r="28" fill="#f7efe8" stroke={INK} strokeWidth="2.5" /><circle cx="39" cy="58" r="3.6" fill={INK} /><circle cx="61" cy="58" r="3.6" fill={INK} /><path d="M46 66h8l-4 5z" fill="#ff8a9a" /><path d="M50 71v3m0 0q-5 5-9 1m9-1q5 5 9 1" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" /><circle cx="31" cy="68" r="4.5" fill="#ffb7c0" /><circle cx="69" cy="68" r="4.5" fill="#ffb7c0" /></> },
  lion: { label: tx('أسد'), draw: () => <>{Array.from({ length: 12 }, (_, i) => <circle key={i} cx="50" cy="18" r="13" fill="#d9772b" transform={`rotate(${i * 30} 50 52)`} />)}<circle cx="30" cy="30" r="7" fill="#ffd27a" /><circle cx="70" cy="30" r="7" fill="#ffd27a" /><circle cx="50" cy="52" r="27" fill="#ffd27a" /><circle cx="40" cy="48" r="3.6" fill={INK} /><circle cx="60" cy="48" r="3.6" fill={INK} /><ellipse cx="50" cy="62" rx="12" ry="9" fill="#fff3d6" /><path d="M45 56h10l-5 5z" fill={INK} /><path d="M50 61q-4 6-9 3m9-3q4 6 9 3" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" /></> },
  cat: { label: tx('قطة'), draw: (c) => <><path d="M24 46L22 14l22 16zM76 46l2-32-22 16z" fill="#f2a65a" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" /><ellipse cx="50" cy="56" rx="32" ry="28" fill="#f2a65a" stroke={INK} strokeWidth="2.5" /><path d="M50 30v12M42 31v8M58 31v8" stroke="#c9742c" strokeWidth="3.5" strokeLinecap="round" /><circle cx="38" cy="54" r="4" fill={INK} /><circle cx="62" cy="54" r="4" fill={INK} /><path d="M46 62h8l-4 4z" fill="#ff8a9a" /><path d="M50 66q-4 6-9 3m9-3q4 6 9 3M14 58h14M14 66l14-2M86 58H72M86 66l-14-2" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" /><path d="M34 80q16 9 32 0" fill="none" stroke={c.accent} strokeWidth="5" strokeLinecap="round" /></> },
  rocket: { label: tx('صاروخ'), draw: (c) => <g transform="rotate(38 50 50)"><path d="M42 78q8 24 16 0z" fill="#ff9f43" /><path d="M46 78q4 13 8 0z" fill="#ffe08a" /><path d="M34 52L20 72l16-2zM66 52l14 20-16-2z" fill={c.accent} /><path d="M50 4c17 14 21 42 14 74H36C29 46 33 18 50 4z" fill="#f8fafc" stroke={INK} strokeWidth="2.5" /><path d="M50 4c8 6 13 14 15.5 24h-31C37 18 42 10 50 4z" fill={c.primary} /><circle cx="50" cy="44" r="9" fill="#8fd3f4" stroke={c.accent} strokeWidth="4" /></g> },
  planet: { label: tx('كوكب'), draw: (c) => <><circle cx="50" cy="50" r="27" fill={c.primary} /><path d="M27 36q22 10 47 2M24 54q24 10 52 0M31 69q20 6 38 0" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="5" strokeLinecap="round" /><path d="M25 59C7 69 1 77 6 81c8 6 42-8 62-24s28-32 22-36c-4-3-13 0-23 7" fill="none" stroke={c.accent} strokeWidth="5" strokeLinecap="round" /><circle cx="86" cy="76" r="4" fill={c.accent} /><circle cx="15" cy="20" r="3" fill={c.accent} /></> },
  telescope: { label: tx('منظار'), draw: (c) => <><path d="M50 58L34 92M50 58l16 34M50 58v32" stroke={INK} strokeWidth="5" strokeLinecap="round" /><g transform="rotate(-28 50 44)"><rect x="14" y="34" width="48" height="20" rx="4" fill={c.primary} /><rect x="60" y="30" width="24" height="28" rx="4" fill={c.accent} /><rect x="6" y="38" width="10" height="12" rx="3" fill={c.accent} /></g><circle cx="50" cy="58" r="6" fill={INK} /><path d="M18 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill={c.primary} /></> },
  flask: { label: tx('دورق'), draw: (c, k) => <><path d="M41 12h18v26l23 38c4 7-1 14-8 14H26c-7 0-12-7-8-14l23-38z" fill="#eefaff" stroke={INK} strokeWidth="3" strokeLinejoin="round" /><path d="M31 56h38l12 20c3 6-1 12-7 12H26c-6 0-10-6-7-12z" fill={c.primary} /><rect x="37" y="8" width="26" height="8" rx="4" fill={c.accent} />{k ? face(true, 50, 72, 0.9) : <><circle cx="40" cy="74" r="5" fill="#fff" opacity=".65" /><circle cx="58" cy="66" r="3.5" fill="#fff" opacity=".65" /><circle cx="62" cy="79" r="4" fill="#fff" opacity=".65" /></>}</> },
  globe: { label: tx('كرة أرضية'), draw: (c) => <><circle cx="50" cy="44" r="31" fill="#8fd3f4" /><path d="M30 24c8-4 18-2 20 4s-8 8-6 14-10 10-14 4-6-18 0-22zM58 40c8-6 20-2 22 6s-10 24-18 22-4-10-8-14 0-11 4-14z" fill={c.primary} /><path d="M22 18a38 38 0 1 0 56 52" fill="none" stroke={c.accent} strokeWidth="4" strokeLinecap="round" /><path d="M50 82v8M34 92h32" stroke={c.accent} strokeWidth="6" strokeLinecap="round" /></> },
  compass: { label: tx('بوصلة'), draw: (c) => <><circle cx="50" cy="52" r="36" fill={c.secondary} stroke={c.primary} strokeWidth="7" /><circle cx="50" cy="10" r="5" fill="none" stroke={c.primary} strokeWidth="4" /><path d="M50 24v6M50 74v6M22 52h6M72 52h6" stroke={INK} strokeWidth="3" strokeLinecap="round" /><path d="M64 34L56 58 36 70l8-24z" fill={c.accent} /><path d="M64 34L56 58 44 46z" fill={c.primary} /><circle cx="50" cy="52" r="3" fill="#fff" /></> },
  crown: { label: tx('تاج'), draw: (c) => <><path d="M14 30l18 18 18-30 18 30 18-18-7 46H21z" fill={c.primary} stroke={c.accent} strokeWidth="3" strokeLinejoin="round" /><rect x="20" y="76" width="60" height="9" rx="4" fill={c.accent} /><circle cx="50" cy="60" r="6" fill={c.accent} /><circle cx="32" cy="63" r="4" fill={c.secondary} /><circle cx="68" cy="63" r="4" fill={c.secondary} /><circle cx="14" cy="28" r="4" fill={c.accent} /><circle cx="50" cy="16" r="5" fill={c.accent} /><circle cx="86" cy="28" r="4" fill={c.accent} /></> },
  gem: { label: tx('جوهرة'), draw: (c) => <><path d="M28 20h44l18 22-40 44L10 42z" fill={c.primary} stroke={c.accent} strokeWidth="3" strokeLinejoin="round" /><path d="M10 42h80M28 20l8 22 14 44 14-44 8-22M36 42l14-22 14 22" fill="none" stroke="#fff" strokeOpacity=".75" strokeWidth="2.5" strokeLinejoin="round" /></> },
  laurel: { label: tx('إكليل'), draw: (c) => <><g fill={c.primary}>{[0, 1, 2, 3, 4, 5].map((i) => <g key={i}><ellipse cx="50" cy="12" rx="5" ry="11" transform={`rotate(${-35 - i * 25} 50 52) rotate(-28 50 12)`} /><ellipse cx="50" cy="12" rx="5" ry="11" transform={`rotate(${35 + i * 25} 50 52) rotate(28 50 12)`} /></g>)}</g><path d={STAR} transform="translate(26 27) scale(.48)" fill={c.accent} /></> },
  shield: { label: tx('درع'), draw: (c) => <><path d="M50 8c12 9 24 12 36 12 0 34-8 58-36 72C22 78 14 54 14 20c12 0 24-3 36-12z" fill={c.primary} stroke={c.accent} strokeWidth="4" strokeLinejoin="round" /><path d={STAR} transform="translate(23 21) scale(.54)" fill={c.secondary} /></> },
  lamp: { label: tx('مصباح الأفكار'), draw: (c, k) => <><path d="M50 8a30 30 0 0 0-17 55c4 3 5 7 5 11h24c0-4 1-8 5-11A30 30 0 0 0 50 8z" fill={c.primary} stroke={c.accent} strokeWidth="3" />{k ? face(true, 50, 40) : <path d="M40 44l6 6v20M60 44l-6 6v20M46 50h8" fill="none" stroke={c.accent} strokeWidth="3" strokeLinecap="round" />}<path d="M39 79h22M42 87h16" stroke={INK} strokeWidth="5" strokeLinecap="round" /></> },
  moon: { label: tx('هلال'), draw: (c) => <><path d="M64 12a40 40 0 1 0 22 58A34 34 0 0 1 64 12z" fill={c.primary} stroke={c.accent} strokeWidth="2.5" /><path d="M76 24l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill={c.accent} /></> },
  calendar: { label: tx('تقويم'), draw: (c, k) => <><rect x="14" y="20" width="72" height="66" rx="9" fill="#fff" stroke={c.accent} strokeWidth="3" /><path d="M14 29a9 9 0 0 1 9-9h54a9 9 0 0 1 9 9v11H14z" fill={c.primary} /><path d="M32 12v14M68 12v14" stroke={c.accent} strokeWidth="6" strokeLinecap="round" />{k ? face(true, 50, 62) : <path d="M35 63l11 11 20-22" fill="none" stroke={c.accent} strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />}</> },
  book: { label: tx('كتاب'), draw: (c, k) => <><path d="M50 28C38 19 22 17 8 20v54c14-3 30-1 42 8 12-9 28-11 42-8V20c-14-3-30-1-42 8z" fill={c.primary} /><path d="M50 32C40 25 27 23 15 25v42c12-2 25 0 35 7 10-7 23-9 35-7V25c-12-2-25 0-35 7z" fill="#fff" />{k ? <>{face(true, 32, 48, 0.75)}{face(true, 68, 48, 0.75)}</> : <path d="M22 36q10 0 20 5M22 46q10 0 20 5M22 56q10 0 20 5M78 36q-10 0-20 5M78 46q-10 0-20 5M78 56q-10 0-20 5" fill="none" stroke={c.accent} strokeWidth="2.5" strokeLinecap="round" />}<path d="M50 32v42" stroke={c.accent} strokeWidth="2.5" /></> },
  letter: { label: tx('حرف'), draw: (c) => <><rect x="14" y="14" width="72" height="72" rx="18" fill={c.primary} stroke={c.accent} strokeWidth="4" /><text x="50" y="62" textAnchor="middle" fontSize="54" fontWeight="800" fill="#fff" stroke={INK} strokeWidth="5" paintOrder="stroke" style={{ fontFamily: 'var(--font-baloo), Tahoma, sans-serif' }}>ح</text></> },
  abacus: { label: tx('معداد'), draw: (c) => <><rect x="12" y="14" width="76" height="72" rx="8" fill="none" stroke={INK} strokeWidth="6" />{[32, 50, 68].map((y, i) => <g key={y}><path d={`M14 ${y}h72`} stroke={INK} strokeWidth="2.5" />{Array.from({ length: 5 }, (_, n) => <circle key={n} cx={n < 2 + i ? 25 + n * 11 : 75 - (4 - n) * 11} cy={y} r="5.5" fill={i === 1 ? c.accent : c.primary} />)}</g>)}</> },
  quran: { label: tx('مصحف'), draw: () => <><path d="M24 10h50a6 6 0 0 1 6 6v68a6 6 0 0 1-6 6H24a8 8 0 0 1-8-8V18a8 8 0 0 1 8-8z" fill="#0f5c46" /><path d="M24 78h56v6a6 6 0 0 1-6 6H24a6 6 0 0 1 0-12z" fill="#fff8e1" stroke="#0f5c46" strokeWidth="2" /><rect x="25" y="17" width="47" height="54" rx="3" fill="none" stroke="#e3b341" strokeWidth="2.5" /><g transform="translate(48.5 44)" fill="none" stroke="#e3b341" strokeWidth="2.5"><rect x="-12" y="-12" width="24" height="24" /><rect x="-12" y="-12" width="24" height="24" transform="rotate(45)" /><circle r="6" fill="#e3b341" stroke="none" /></g></> },
  check: { label: tx('نجاح'), draw: (c) => <><circle cx="50" cy="50" r="38" fill={c.primary} stroke={c.accent} strokeWidth="4" /><path d="M31 52l13 14 26-31" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" /></> },
  pencil: { label: tx('قلم'), draw: (c, k) => <g transform="rotate(40 50 50)"><path d="M36 68h28L50 96z" fill="#f6d7b0" /><path d="M46 88h8l-4 8z" fill={INK} /><rect x="36" y="18" width="28" height="51" fill={c.primary} /><path d="M45.3 18v51M54.7 18v51" stroke={c.accent} strokeOpacity=".5" strokeWidth="2" /><rect x="36" y="12" width="28" height="8" fill="#cbd5e1" /><path d="M36 12V9a7 7 0 0 1 7-7h14a7 7 0 0 1 7 7v3z" fill="#ff9aa8" />{face(k, 50, 42, 0.8)}</g> },
  scroll: { label: tx('وثيقة'), draw: (c) => <><rect x="20" y="16" width="60" height="62" fill="#fffaf0" stroke={INK} strokeWidth="2.5" /><rect x="13" y="10" width="74" height="12" rx="6" fill={c.primary} /><rect x="13" y="72" width="74" height="12" rx="6" fill={c.primary} /><path d="M31 34h38M31 44h38M31 54h20" stroke={INK} strokeWidth="3" strokeLinecap="round" /><circle cx="66" cy="60" r="9" fill={c.accent} /><path d="M61 67l-3 14 8-5 8 5-3-14z" fill={c.accent} /></> },
};
export const artLabel = (k: string) => ART[k]?.label ?? k;
export const Art = ({ name, colors, stage, x, y, size }: { name: string; colors: Colors; stage?: string; x: number; y: number; size: number }) => <g transform={`translate(${x} ${y}) scale(${size / 100})`}>{(ART[name] ?? ART.star).draw(colors, stage === 'FOUNDATION')}</g>;

// ------------------------------------------------------------ الأنماط والأشكال
export const PATTERNS: Record<string, string> = { none: tx('بلا نقش'), dots: tx('نقاط'), stars: tx('نجوم'), hearts: tx('قلوب'), waves: tx('أمواج'), grid: tx('شبكة'), geo: tx('هندسي') };
/** نقش متكرر. unit: حجم الخلية بوحدة الرسم */
export function PatternDef({ id, name, color, unit }: { id: string; name: string; color: string; unit: number }) {
  const g: Record<string, ReactNode> = {
    dots: <><circle cx="5" cy="5" r="1.6" /><circle cx="15" cy="15" r="1.6" /></>,
    stars: <><path d="M5 1l1 3 3 1-3 1-1 3-1-3-3-1 3-1z" /><circle cx="15" cy="14" r="1" /></>,
    hearts: <path d="M6 9.500C2 6.5 2 4 4 3.500c1 0 1.7.6 2 1.3.3-.7 1-1.3 2-1.3 2 .5 2 3-2 6zM16 19.500c-4-3-4-5.5-2-6 1 0 1.7.6 2 1.3.3-.7 1-1.3 2-1.3 2 .5 2 3-2 6z" />,
    waves: <path d="M0 10q5-6 10 0t10 0" fill="none" stroke={color} strokeWidth="1.5" />,
    grid: <path d="M0 0h20M0 0v20" fill="none" stroke={color} strokeWidth=".8" />,
    geo: <path d="M10 2l2.3 5.700L18 10l-5.7 2.300L10 18l-2.3-5.700L2 10l5.7-2.300zM0 0l4 4M20 0l-4 4M0 20l4-4M20 20l-4-4" fill="none" stroke={color} strokeWidth=".7" />,
  };
  return <pattern id={id} width="20" height="20" patternUnits="userSpaceOnUse" patternTransform={`scale(${unit / 20})`} fill={color}>{g[name]}</pattern>;
}

export const SHAPES: Record<string, string> = { circle: tx('دائرة'), flower: tx('زهرة'), burst: tx('مشرشرة'), hexagon: tx('سداسي'), octagram: tx('نجمة ثمانية'), shield: tx('درع') };
function shapePath(name: string, r: number) {
  if (name === 'shield') return `M0 ${-r}C${r * 0.35} ${-r * 0.75} ${r * 0.7} ${-r * 0.7} ${r * 0.92} ${-r * 0.7}C${r * 0.95} ${r * 0.25} ${r * 0.6} ${r * 0.72} 0 ${r}C${-r * 0.6} ${r * 0.72} ${-r * 0.95} ${r * 0.25} ${-r * 0.92} ${-r * 0.7}C${-r * 0.7} ${-r * 0.7} ${-r * 0.35} ${-r * 0.75} 0 ${-r}Z`;
  const [n, at]: [number, (i: number) => number] = name === 'hexagon' ? [6, () => 1] : name === 'octagram' ? [16, (i) => (i % 2 ? 0.82 : 1)] : name === 'burst' ? [40, (i) => (i % 2 ? 0.91 : 1)] : name === 'flower' ? [96, (i) => 0.92 + 0.08 * Math.cos((i / 96) * Math.PI * 2 * 9)] : [72, () => 1];
  return Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2, d = r * at(i); return `${i ? 'L' : 'M'}${(Math.cos(a) * d).toFixed(2)} ${(Math.sin(a) * d).toFixed(2)}`; }).join('') + 'Z';
}

/** تصميم كل عمر حين لا تختار الإدارة تصميماً من الاستوديو */
export const STAGE_DESIGN: Record<Stage, Omit<RewardDesign, 'art'>> = {
  FOUNDATION: { v: 1, shape: 'flower', pattern: 'dots', ribbon: false, sparkle: true, colors: { primary: '#ffb02e', secondary: '#fff4d2', accent: '#e8590c' }, assetId: null },
  DEVELOPMENT: { v: 1, shape: 'hexagon', pattern: 'stars', ribbon: false, sparkle: true, colors: { primary: '#5b6ee1', secondary: '#e9f4ff', accent: '#1b2a6b' }, assetId: null },
  MASTERY: { v: 1, shape: 'octagram', pattern: 'geo', ribbon: true, sparkle: false, colors: { primary: '#1f6f78', secondary: '#fbf7ea', accent: '#b8862b' }, assetId: null },
};
const TIERS: Record<string, [string, string, string]> = { GOLD: ['#fff0b8', '#f0b429', '#9a6206'], SILVER: ['#ffffff', '#b9c5cf', '#5b6b7a'], BRONZE: ['#f9d9bb', '#cd7f43', '#7a4218'] };
const SPARK = 'M0-9L2.2-2.2 9 0 2.2 2.2 0 9-2.2 2.2-9 0-2.2-2.200z';

/** وسام أو ميدالية أو كأس أو مقتنى. يتغير رسمه حسب عمر الطالب لا حسب طفل آخر */
export function RewardArt({ kind, tier, icon, stage, design, size = 120, locked, title }: { kind: string; tier: string | null; icon: string; stage: string; design?: RewardDesign | null; size?: number | string; locked?: boolean; title: string }) {
  const id = useId().replace(/:/g, ''), base = STAGE_DESIGN[stage as Stage] ?? STAGE_DESIGN.DEVELOPMENT, d = design ?? { ...base, art: icon }, c = d.colors, t = TIERS[tier ?? ''] ?? TIERS.GOLD;
  const art = (x: number, y: number, s: number) => (d.assetId ? <image href={`/api/files/${d.assetId}`} x={x} y={y} width={s} height={s} preserveAspectRatio="xMidYMid meet" /> : <Art name={d.art} colors={c} stage={stage} x={x} y={y} size={s} />);
  const metal = kind === 'MEDAL' || kind === 'TROPHY';
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label={title} style={{ width: size, height: size, ...(locked ? { filter: 'grayscale(1)', opacity: 0.45 } : {}) }}>
      <defs>
        <linearGradient id={`${id}m`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t[0]} /><stop offset=".45" stopColor={t[1]} /><stop offset="1" stopColor={t[2]} /></linearGradient>
        <radialGradient id={`${id}s`} cx=".35" cy=".3" r=".9"><stop offset="0" stopColor="#fff" stopOpacity=".55" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
        {d.pattern !== 'none' && <PatternDef id={`${id}p`} name={d.pattern} color={metal ? t[2] : '#ffffff'} unit={22} />}
      </defs>
      {kind === 'BADGE' && (
        <>
          {d.ribbon && <path d="M62 146l-22 44 25-6 14 13 14-40zM138 146l22 44-25-6-14 13-14-40z" fill={c.accent} />}
          <g transform="translate(100 96)"><path d={shapePath(d.shape, 90)} fill={c.primary} stroke={c.accent} strokeWidth="5" strokeLinejoin="round" />{d.pattern !== 'none' && <path d={shapePath(d.shape, 86)} fill={`url(#${id}p)`} opacity=".45" />}<circle r="58" fill={c.secondary} stroke={c.accent} strokeWidth="3" /><path d={shapePath(d.shape, 90)} fill={`url(#${id}s)`} /></g>
          {art(58, 54, 84)}
        </>
      )}
      {kind === 'MEDAL' && (
        <>
          <path d="M58 4h34l22 62-26 12zM142 4h-34L86 66l26 12z" fill={c.accent} /><path d="M70 4h10l22 62-8 6zM130 4h-10L98 66l8 6z" fill={c.secondary} opacity=".85" />
          <g transform="translate(100 124)"><path d={shapePath(d.shape === 'circle' ? 'burst' : d.shape, 74)} fill={`url(#${id}m)`} stroke={t[2]} strokeWidth="3" strokeLinejoin="round" />{d.pattern !== 'none' && <path d={shapePath(d.shape, 70)} fill={`url(#${id}p)`} opacity=".25" />}<circle r="49" fill={c.secondary} stroke={t[2]} strokeWidth="3" /><circle r="74" fill={`url(#${id}s)`} opacity=".5" /></g>
          {art(65, 89, 70)}
        </>
      )}
      {kind === 'TROPHY' && (
        <>
          <path d="M50 40H22c0 40 16 54 40 58M150 40h28c0 40-16 54-40 58" fill="none" stroke={`url(#${id}m)`} strokeWidth="12" strokeLinecap="round" />
          <path d="M46 22h108c2 62-14 100-54 106C60 122 44 84 46 22z" fill={`url(#${id}m)`} stroke={t[2]} strokeWidth="3" />{d.pattern !== 'none' && <path d="M50 26h100c1 56-14 92-50 98-36-6-51-42-50-98z" fill={`url(#${id}p)`} opacity=".22" />}
          <rect x="40" y="14" width="120" height="13" rx="6.5" fill={`url(#${id}m)`} stroke={t[2]} strokeWidth="2.5" /><path d="M90 126h20l5 30H85z" fill={`url(#${id}m)`} stroke={t[2]} strokeWidth="2.5" /><rect x="58" y="155" width="84" height="32" rx="6" fill={c.accent} /><rect x="74" y="164" width="52" height="14" rx="3" fill={c.secondary} />
          <circle cx="100" cy="70" r="33" fill={c.secondary} stroke={t[2]} strokeWidth="2.5" />{art(76, 46, 48)}
        </>
      )}
      {kind === 'ITEM' && <><circle cx="100" cy="100" r="88" fill={c.secondary} />{d.pattern !== 'none' && <circle cx="100" cy="100" r="88" fill={c.primary} opacity=".16" />}{d.pattern !== 'none' && <circle cx="100" cy="100" r="88" fill={`url(#${id}p)`} />}{art(36, 36, 128)}</>}
      {d.sparkle && !locked && [[24, 34, 1.1], [178, 52, 0.8], [172, 160, 1.1], [22, 150, 0.8]].map(([x, y, s]) => <path key={`${x}`} d={SPARK} transform={`translate(${x} ${y}) scale(${s})`} fill={metal ? t[1] : c.primary} stroke="#fff" strokeWidth="1" />)}
    </svg>
  );
}
export const rewardName = (f: { nameAr: string; nameEn: string }) => (clientLang() === 'en' ? f.nameEn : f.nameAr);
export const rewardText = (f: { descriptionAr: string; descriptionEn: string }) => (clientLang() === 'en' ? f.descriptionEn : f.descriptionAr);
