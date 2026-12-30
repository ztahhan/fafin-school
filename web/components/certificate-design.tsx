'use client';
import { CSSProperties, useId, useMemo } from 'react';
import qrcode from 'qrcode-generator';
import { tx } from '@/lib/i18n';
import { Art, PatternDef, Stage } from './reward-art';

export interface El { id: string; type: 'text' | 'logo' | 'qr' | 'art' | 'image' | 'line' | 'shape'; x: number; y: number; w: number; h: number; text: string; dir: string; font: string; size: number; color: string; align: string; bold: boolean; art: string; shape: string; opacity: number; assetId: string | null }
export interface CertDesign { v: 1; page: { size: 'A4L' | 'A4P' | 'CUSTOM'; w: number; h: number; color: string; color2: string; pattern: string; patternColor: string; assetId: string | null }; border: { style: string; color: string; width: number }; elements: El[] }
export interface CertExtra { language: 'AR' | 'EN' | 'BI'; category: string; titleEn: string | null; bodyEn: string | null; courseEn: string | null; signatoryEn: string | null }
export interface CertData { serial: string; studentName: string; title: string; body: string; course: string; signatory: string | null; signatoryTitle: string | null; issuedOn: string; stage?: string | null; design?: CertDesign | null; extra?: CertExtra | null }

export const FIELDS: Record<string, string> = {
  '{title}': tx('العنوان بالعربية'), '{title_en}': tx('العنوان بالإنجليزية'), '{student}': tx('اسم الطالب'), '{body}': tx('النص بالعربية'), '{body_en}': tx('النص بالإنجليزية'), '{course}': tx('الدورة بالعربية'), '{course_en}': tx('الدورة بالإنجليزية'),
  '{date}': tx('التاريخ بالعربية'), '{date_en}': tx('التاريخ بالإنجليزية'), '{serial}': tx('رقم الشهادة'), '{signatory}': tx('الموقّع'), '{signatory_en}': tx('الموقّع بالإنجليزية'), '{signatory_title}': tx('صفة الموقّع'),
};
const day = (v: string, l: string) => new Date(v).toLocaleDateString(l, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export function fill(text: string, c: CertData) {
  const v: Record<string, string> = {
    '{title}': c.title, '{title_en}': c.extra?.titleEn ?? '', '{student}': c.studentName, '{body}': c.body, '{body_en}': c.extra?.bodyEn ?? '', '{course}': c.course, '{course_en}': c.extra?.courseEn ?? '',
    '{date}': day(c.issuedOn, 'ar-SY-u-nu-latn'), '{date_en}': day(c.issuedOn, 'en-GB'), '{serial}': c.serial, '{signatory}': c.signatory ?? '', '{signatory_en}': c.extra?.signatoryEn ?? '', '{signatory_title}': c.signatoryTitle ?? '',
  };
  // مرور واحد: اسم فيه أقواس لا يُستبدل ثانية
  return text.replace(/\{[a-z_]+\}/g, (k) => v[k] ?? k);
}
export const PAGE_SIZES = { A4L: [297, 210], A4P: [210, 297] } as const;
export const element = (type: El['type'], x: number, y: number, w: number, h: number, o: Partial<El> = {}): El => ({ id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, x, y, w, h, text: '', dir: 'auto', font: 'sans', size: 14, color: '#1b2350', align: 'center', bold: false, art: 'star', shape: 'rect', opacity: 1, assetId: null, ...o });

const LOOK: Record<Stage, { page: [string, string, string, string]; border: [string, string, number]; title: string; mark: string; arts: string[]; accent: string }> = {
  FOUNDATION: { page: ['#ffd24d', '#ffc02e', 'none', '#ffffff'], border: ['party', '#f2503b', 0.9], title: '#d93a26', mark: '#fff0bd', arts: ['nuqta', 'balloon', 'rabbit', 'lion'], accent: '#f2503b' },
  DEVELOPMENT: { page: ['#3557e6', '#1b2fa0', 'none', '#ffffff'], border: ['space', '#2b4bd8', 0.7], title: '#2b4bd8', mark: '#e6ecff', arts: ['rocket', 'planet', 'telescope', 'globe'], accent: '#ffc93c' },
  MASTERY: { page: ['#1b2350', '#2b4bd8', 'none', '#ffffff'], border: ['elite', '#d99a12', 0.7], title: '#1b2350', mark: '#e2f8f1', arts: ['', 'seal', '', ''], accent: '#ffb81f' },
};
/** لمرحلة البناء لون ورسوم لكل نوع شهادة. الأزرق لإتمام دورة */
const KIND_LOOK: Record<string, { page: [string, string]; color: string; mark: string; arts: string[] }> = {
  LEVEL: { page: ['#35b893', '#0b6b52'], color: '#0b6b52', mark: '#e2f8f1', arts: ['letter', 'book', 'pencil', 'crown'] },
  SKILL: { page: ['#f2503b', '#b5321f'], color: '#c23a26', mark: '#ffece8', arts: ['lamp', 'abacus', 'flask', 'compass'] },
  QURAN: { page: ['#14805f', '#0d4a3c'], color: '#0f5c46', mark: '#fff6da', arts: ['quran', 'moon', 'laurel', 'quran'] },
  SPECIAL: { page: ['#ffc93c', '#f59a1b'], color: '#b5450b', mark: '#fff0bd', arts: ['star', 'crown', 'laurel', 'seal'] },
};
/** التصميم الأساسي لعمر الطالب ولغة الشهادة ونوعها، ونقطة البداية في الاستوديو */
export function defaultCertificate(stage: Stage, lang: 'AR' | 'EN' | 'BI' = 'AR', size: 'A4L' | 'A4P' = 'A4L', category?: string): CertDesign {
  const kind = stage === 'DEVELOPMENT' ? KIND_LOOK[category ?? ''] : undefined, base = LOOK[stage];
  const l = kind ? { ...base, page: [...kind.page, 'none', '#ffffff'] as typeof base.page, border: ['space', kind.color, 0.7] as typeof base.border, title: kind.color, mark: kind.mark, arts: kind.arts } : base;
  const [w, h] = PAGE_SIZES[size], tall = size === 'A4P', m = tall ? 28 : 50, W = w - m * 2, k = tall ? 1.32 : 1, bi = lang === 'BI', en = lang === 'EN';
  const t = (text: string, y: number, hh: number, o: Partial<El> = {}) => element('text', m, y * k, W, hh * k, { text, dir: text.endsWith('_en}') || en ? 'ltr' : 'rtl', ...o });
  const foot = h - (tall ? 76 : 48), left = tall ? 26 : 56, side = tall ? 60 : 66, start = en ? left : w - left - side, end = en ? w - left - side : left, al = en ? 'ltr' : 'rtl', big = { bold: true, color: l.title, font: 'display' };
  const pic = (i: number, x: number, y: number, s: number) => (l.arts[i] ? [element('art', x, y, s, s, { art: l.arts[i], color: l.accent })] : []);
  const dots = (bi ? 88.5 : 89.5) * k;
  return {
    v: 1, page: { size, w, h, color: l.page[0], color2: l.page[1], pattern: l.page[2], patternColor: l.page[3], assetId: null }, border: { style: l.border[0], color: l.border[1], width: l.border[2] },
    elements: [
      ...pic(0, 9, 9, 32), ...(l.arts[1] === 'seal' ? pic(1, w - 54, 18, 36) : pic(1, w - 41, 9, 32)), ...pic(2, 9, h - 41, 32), ...pic(3, w - 41, h - 41, 32),
      element('logo', w / 2 - 27, 18, 54, 25),
      ...(en ? [t('{title_en}', 45, 18, { size: 36, ...big })] : [t('{title}', bi ? 44 : 45, bi ? 14 : 18, { size: bi ? 29 : 38, ...big })]),
      ...(bi ? [t('{title_en}', 58.5, 9, { size: 16, ...big })] : []),
      element('shape', w / 2 - (tall ? 66 : 78), (bi ? 70 : 69) * k, tall ? 132 : 156, 16.5 * k, { shape: 'round', color: l.mark }),
      t('{student}', bi ? 70.5 : 69.5, 16 * (tall ? 0.8 : 1), { size: bi ? 27 : 30, bold: true, font: 'display', dir: 'auto', ...(tall ? { y: (bi ? 71 : 70) * k + 2 } : {}) }),
      ...['#2b4bd8', '#f2503b', '#ffc93c', '#46c7a5'].map((color, i) => element('shape', w / 2 - 9.6 + i * 5.6, dots, 2.6, 2.6, { shape: 'circle', color })),
      ...(bi ? [t('{body}', 94, 24, { size: 13 }), t('{body_en}', 119, 24, { size: 12 })] : [t(en ? '{body_en}' : '{body}', 97, 31, { size: 18.5 }), t(en ? '{course_en}' : '{course}', 129, 11, { size: 18, bold: true, color: l.title })]),
      element('text', start, foot + 13, side, 8, { text: en ? '{date_en}' : '{date}', dir: al, align: 'start', size: 11.5, bold: true }), element('text', start, foot + 21, side, 7, { text: '{serial}', dir: 'ltr', align: en ? 'start' : 'end', size: 9.5 }),
      element('qr', w / 2 - 12, foot, 24, 24), element('text', w / 2 - 35, foot + 24.5, 70, 6, { text: en ? 'Scan to verify' : bi ? 'امسح الرمز للتحقق · Scan to verify' : 'امسح الرمز للتحقق', dir: al, size: 8.5 }),
      element('text', end, foot + 12, side, 9, { text: en ? '{signatory_en}' : '{signatory}', dir: al, align: 'end', size: 13, bold: true }), ...(en ? [] : [element('text', end, foot + 21, side, 7, { text: '{signatory_title}', dir: al, align: 'end', size: 10.5 })]),
    ],
  };
}

const FONT: Record<string, string> = { sans: 'var(--font-arabic), Tahoma, sans-serif', display: 'var(--font-baloo), var(--font-arabic), sans-serif', serif: "var(--font-amiri), 'Times New Roman', serif" };
function QrPath({ text, x, y, s }: { text: string; x: number; y: number; s: number }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text);
    q.make();
    const size = q.getModuleCount();
    let path = '';
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (q.isDark(r, c)) path += `M${c} ${r}h1v1h-1z`;
    return { n: size, d: path };
  }, [text]);
  return <svg x={x} y={y} width={s} height={s} viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={tx('رمز التحقق من الشهادة')}><rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" /><path d={d} fill="#1b2350" /></svg>;
}
/** يصغّر النص الطويل حتى يتسع له مكانه، فلا يغطي ما تحته */
function fitted(e: El, text: string) {
  let size = e.size;
  const fits = () => { const mm = size * 0.3528; return Math.ceil((text.length * mm * (e.bold ? 0.52 : 0.46)) / e.w) * mm * 1.6 <= Math.max(e.h, mm * 1.6) + 0.5; };
  if (/^\{(title|title_en|student|body|body_en|course|course_en)\}$/.test(e.text)) while (size > 8 && !fits()) size -= 0.5;
  return size;
}
/** قصاصات احتفال ثابتة المواضع: في الهامش الملوّن وحده */
function Confetti({ w, h, band, colors, stars }: { w: number; h: number; band: number; colors: string[]; stars?: boolean }) {
  const out: React.ReactNode[] = [], total = 2 * (w + h), n = Math.round(total / 9);
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < n; i++) {
    let p = ((i + rnd() * 0.6) / n) * total;
    const q = band * (0.2 + rnd() * 0.6), a = rnd() * 180, s = 0.8 + rnd() * 0.9, fill = colors[i % colors.length];
    const [x, y] = p < w ? [p, q] : (p -= w) < h ? [w - q, p] : (p -= h) < w ? [w - p, h - q] : [q, h - (p - w)];
    out.push(<g key={i} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a.toFixed(0)}) scale(${s.toFixed(2)})`} fill={fill}>{stars ? (i % 3 ? <circle r=".8" /> : <path d="M0-2.4L.6-.6 2.4 0 .6.6 0 2.4-.6.6-2.4 0-.6-.6z" />) : i % 4 === 0 ? <circle r="1.5" /> : i % 4 === 1 ? <rect x="-2" y="-.7" width="4" height="1.4" rx=".7" /> : i % 4 === 2 ? <path d="M-3 0q1.5-2 3 0t3 0" fill="none" stroke={fill} strokeWidth="1" strokeLinecap="round" /> : <path d="M0-2.4L.6-.6 2.4 0 .6.6 0 2.4-.6.6-2.4 0-.6-.6z" />}</g>);
  }
  return <>{out}</>;
}
const KHATAM = 'M0-6L1.8-1.8 6 0 1.8 1.8 0 6-1.8 1.8-6 0-1.8-1.800z';
function Border({ b, w, h }: { b: CertDesign['border']; w: number; h: number }) {
  const r = (i: number, sw: number, o = {}) => <rect x={i} y={i} width={w - i * 2} height={h - i * 2} fill="none" stroke={b.color} strokeWidth={sw} {...o} />;
  const corners = (f: (i: number) => React.ReactNode) => [[1, 1, 0, 0], [-1, 1, w, 0], [1, -1, 0, h], [-1, -1, w, h]].map(([sx, sy, x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(${sx} ${sy})`}>{f(i)}</g>);
  if (b.style === 'line') return r(7, b.width);
  if (b.style === 'double') return <>{r(6, b.width)}{r(8 + b.width, b.width / 3)}</>;
  if (b.style === 'dashed') return r(7, b.width, { rx: 6, strokeDasharray: `${b.width * 4} ${b.width * 2.5}`, strokeLinecap: 'round' });
  if (b.style === 'corners') return <>{corners(() => <path d="M7 34V7h27" fill="none" stroke={b.color} strokeWidth={b.width * 1.6} strokeLinecap="round" />)}</>;
  if (b.style === 'ornate') return <>{r(6, b.width)}{r(9.5, b.width / 3)}{corners(() => <><path d="M9.5 30Q12 12 30 9.5" fill="none" stroke={b.color} strokeWidth={b.width / 2} /><path d={KHATAM} transform="translate(17 17)" fill={b.color} /><path d="M9.5 40Q20 20 40 9.5" fill="none" stroke={b.color} strokeWidth={b.width / 3} /></>)}</>;
  const blobs = (r0: number, c: string[]) => [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={r0} fill={c[i]} />);
  if (b.style === 'party')
    return <><Confetti w={w} h={h} band={11} colors={['#f2503b', '#ffffff', '#2b4bd8', '#46c7a5']} /><rect x="11" y="11" width={w - 22} height={h - 22} rx="10" fill="#fff" />{r(15, b.width, { rx: 7, strokeDasharray: '0.1 3.2', strokeLinecap: 'round', strokeWidth: b.width * 1.4 })}{blobs(47, ['#ffffff', '#ffffff', '#ffffff', '#ffffff'])}{blobs(45, ['#ffd9d2', '#ffc93c', '#46c7a5', '#2b4bd8'])}</>;
  if (b.style === 'space')
    return <><Confetti w={w} h={h} band={11} colors={['#ffc93c', '#ffffff', '#46c7a5', '#ffffff', '#f2503b']} stars /><rect x="11" y="11" width={w - 22} height={h - 22} rx="8" fill="#fff" />{r(14.5, b.width, { rx: 6 })}{blobs(47, ['#ffffff', '#ffffff', '#ffffff', '#ffffff'])}{blobs(45, ['#1b2350', b.color, b.color, '#1b2350'])}{[[0, 0], [w, 0], [0, h], [w, h]].map(([x, y], i) => <g key={i} fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth=".5"><circle cx={x} cy={y} r="39" strokeDasharray="2 2" /><circle cx={x + (x ? -1 : 1) * 27.6} cy={y + (y ? -1 : 1) * 27.6} r="1.8" fill="#ffc93c" stroke="none" strokeOpacity="1" /></g>)}</>;
  if (b.style === 'elite') {
    // أشرطة بألوان الهوية في زاويتين متقابلتين
    const stripes = ([['#ffc93c', 62], ['#2b4bd8', 55], ['#ffffff', 41], ['#1b2350', 38]] as const).map(([c, n]) => { return <path key={c} d={`M0 0H${n}L0 ${n}z`} fill={c} />; });
    return <><rect x="7" y="7" width={w - 14} height={h - 14} rx="2" fill="#fff" />{r(11, b.width)}{r(13, b.width / 3)}{stripes}<circle cx="13" cy="13" r="3" fill="#f2503b" /><circle cx="21" cy="8" r="1.6" fill="#ffc93c" /><circle cx="8" cy="21" r="1.6" fill="#46c7a5" /><g transform={`translate(${w} ${h}) rotate(180)`}>{stripes}<circle cx="13" cy="13" r="3" fill="#46c7a5" /><circle cx="21" cy="8" r="1.6" fill="#f2503b" /><circle cx="8" cy="21" r="1.6" fill="#ffc93c" /></g>{[[w - 11, 11], [11, h - 11]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y})`}><circle r="3.4" fill="#fff" /><path d={KHATAM} transform="scale(.62)" fill={b.color} /></g>)}</>;
  }
  if (b.style === 'playful') {
    const s = 10, nx = Math.round((w - 14) / s), ny = Math.round((h - 14) / s);
    return <g fill={b.color}>{Array.from({ length: nx + 1 }, (_, i) => <g key={`x${i}`} opacity={i % 2 ? 1 : 0.55}><circle cx={7 + (i * (w - 14)) / nx} cy="7" r={b.width * 0.7} /><circle cx={7 + (i * (w - 14)) / nx} cy={h - 7} r={b.width * 0.7} /></g>)}{Array.from({ length: ny - 1 }, (_, i) => <g key={`y${i}`} opacity={i % 2 ? 0.55 : 1}><circle cx="7" cy={7 + ((i + 1) * (h - 14)) / ny} r={b.width * 0.7} /><circle cx={w - 7} cy={7 + ((i + 1) * (h - 14)) / ny} r={b.width * 0.7} /></g>)}</g>;
  }
  return null;
}

/** ترسم الشهادة بالمليمتر. الرسم نفسه في الاستوديو والمعاينة والطباعة */
export function CertificateView({ c, design, style, children, className }: { c: CertData; design?: CertDesign; style?: CSSProperties; children?: React.ReactNode; className?: string }) {
  const id = useId().replace(/:/g, ''), stage = (c.stage ?? 'DEVELOPMENT') as Stage, d = design ?? c.design ?? defaultCertificate(stage, c.extra?.language ?? 'AR', 'A4L', c.extra?.category), { w, h } = d.page;
  const text = (e: El) => {
    // اسم الدورة لا يُكتب مرتين إن كان في النص
    if ((e.text === '{course}' && c.body.includes(c.course)) || (e.text === '{course_en}' && c.extra?.bodyEn?.includes(c.extra.courseEn ?? ' '))) return '';
    return fill(e.text, c);
  };
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={className} style={{ display: 'block', width: '100%', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', ...style }} role="img" aria-label={`${c.title} · ${c.studentName}`}>
      <defs><linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={d.page.color} /><stop offset="1" stopColor={d.page.color2} /></linearGradient>{d.page.pattern !== 'none' && <PatternDef id={`${id}p`} name={d.page.pattern} color={d.page.patternColor} unit={14} />}</defs>
      <rect width={w} height={h} fill={`url(#${id}g)`} />
      {d.page.assetId && <image href={`/api/files/${d.page.assetId}`} width={w} height={h} preserveAspectRatio="xMidYMid slice" />}
      {d.page.pattern !== 'none' && <rect width={w} height={h} fill={`url(#${id}p)`} opacity=".7" />}
      <Border b={d.border} w={w} h={h} />
      {d.elements.map((e) => (
        <g key={e.id} opacity={e.opacity}>
          {/* الخط بعشرة أضعافه ثم يُصغّر: بعض المتصفحات ترفع الخط الصغير جداً */}
          {e.type === 'text' && <foreignObject transform={`translate(${e.x} ${e.y}) scale(.1)`} width={e.w * 10} height={e.h * 10} style={{ overflow: 'visible' }}><div dir={e.dir} style={{ fontFamily: FONT[e.font], fontSize: `${fitted(e, text(e)) * 3.528}px`, lineHeight: 1.6, fontWeight: e.bold ? 800 : 400, color: e.color, textAlign: e.align as 'center', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text(e)}</div></foreignObject>}
          {e.type === 'logo' && <image href="/brand/harf/logo.svg" x={e.x} y={e.y} width={e.w} height={e.h} preserveAspectRatio="xMidYMid meet" />}
          {e.type === 'image' && e.assetId && <image href={`/api/files/${e.assetId}`} x={e.x} y={e.y} width={e.w} height={e.h} preserveAspectRatio="xMidYMid meet" />}
          {e.type === 'qr' && <QrPath text={`${typeof window === 'undefined' ? '' : window.location.origin}/verify/${c.serial}`} x={e.x} y={e.y} s={Math.min(e.w, e.h)} />}
          {e.type === 'art' && <Art name={e.art} stage={stage} x={e.x} y={e.y} size={Math.min(e.w, e.h)} colors={{ primary: e.color, secondary: '#fff4d2', accent: '#1b2350' }} />}
          {e.type === 'line' && <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.h / 2} fill={e.color} />}
          {e.type === 'shape' && (e.shape === 'circle' ? <ellipse cx={e.x + e.w / 2} cy={e.y + e.h / 2} rx={e.w / 2} ry={e.h / 2} fill={e.color} /> : <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.shape === 'round' ? Math.min(e.w, e.h) / 5 : 0} fill={e.color} />)}
        </g>
      ))}
      {children}
    </svg>
  );
}
