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
export const element = (type: El['type'], x: number, y: number, w: number, h: number, o: Partial<El> = {}): El => ({ id: `${type}-${Math.random().toString(36).slice(2, 8)}`, type, x, y, w, h, text: '', dir: 'auto', font: 'sans', size: 14, color: '#17323a', align: 'center', bold: false, art: 'star', shape: 'rect', opacity: 1, assetId: null, ...o });

const LOOK: Record<Stage, { page: [string, string, string, string]; border: [string, string, number]; title: string; font: string; arts: string[]; accent: string }> = {
  FOUNDATION: { page: ['#fff8dc', '#ffe6ee', 'dots', '#ffd27a'], border: ['playful', '#ff8a3d', 5], title: '#b8430a', font: 'display', arts: ['sun', 'balloon', 'rabbit', 'lion'], accent: '#ffb02e' },
  DEVELOPMENT: { page: ['#e6f4ff', '#e9e4ff', 'stars', '#b9c7f5'], border: ['dashed', '#4456c7', 1.6], title: '#27357f', font: 'display', arts: ['planet', 'telescope', 'rocket', 'globe'], accent: '#5b6ee1' },
  MASTERY: { page: ['#fffefa', '#f5efdf', 'geo', '#ece2c4'], border: ['ornate', '#a57a1c', 1.2], title: '#17494f', font: 'serif', arts: ['', '', '', ''], accent: '#b8862b' },
};
/** التصميم الأساسي لعمر الطالب ولغة الشهادة، ونقطة البداية في الاستوديو */
export function defaultCertificate(stage: Stage, lang: 'AR' | 'EN' | 'BI' = 'AR', size: 'A4L' | 'A4P' = 'A4L'): CertDesign {
  const [w, h] = PAGE_SIZES[size], l = LOOK[stage], tall = size === 'A4P', m = tall ? 25 : 45, W = w - m * 2, k = tall ? 1.32 : 1, bi = lang === 'BI', en = lang === 'EN';
  const t = (text: string, y: number, hh: number, o: Partial<El> = {}) => element('text', m, y * k, W, hh * k, { text, dir: text.endsWith('_en}') || en ? 'ltr' : 'rtl', font: l.font === 'serif' ? 'serif' : 'sans', ...o });
  const foot = h - 46, side = tall ? 60 : 70, left = tall ? 18 : 26, start = en ? left : w - left - side, end = en ? w - left - side : left, al = en ? 'ltr' : 'rtl';
  const pic = (i: number, x: number, y: number, s: number) => (l.arts[i] ? [element('art', x, y, s, s, { art: l.arts[i], color: l.accent })] : []);
  return {
    v: 1, page: { size, w, h, color: l.page[0], color2: l.page[1], pattern: l.page[2], patternColor: l.page[3], assetId: null }, border: { style: l.border[0], color: l.border[1], width: l.border[2] },
    elements: [
      ...pic(0, 16, 16, 32), ...pic(1, w - 48, 16, 32), ...pic(2, 14, tall ? h - 108 : h - 96, 36), ...pic(3, w - 50, tall ? h - 108 : h - 96, 36),
      element('logo', w / 2 - 25, 15, 50, 24),
      ...(en ? [t('{title_en}', 44, 18, { size: 34, bold: true, color: l.title, font: l.font })] : [t('{title}', bi ? 42 : 44, 18, { size: bi ? 28 : 34, bold: true, color: l.title, font: l.font })]),
      ...(bi ? [t('{title_en}', 58, 9, { size: 16, bold: true, color: l.title, font: l.font })] : []),
      t('{student}', bi ? 69 : 67, 18, { size: bi ? 27 : 32, bold: true, font: l.font, dir: 'auto' }), element('line', w / 2 - 32, (bi ? 86 : 88) * k, 64, 0.7, { color: l.accent }),
      ...(bi ? [t('{body}', 90, 26, { size: 13 }), t('{body_en}', 117, 26, { size: 12 })] : [t(en ? '{body_en}' : '{body}', 94, 40, { size: 18 }), t(en ? '{course_en}' : '{course}', 134, 10, { size: 17, bold: true })]),
      element('text', start, foot + 14, side, 8, { text: en ? '{date_en}' : '{date}', dir: al, align: 'start', size: 11 }), element('text', start, foot + 22, side, 7, { text: '{serial}', dir: 'ltr', align: en ? 'start' : 'end', size: 10 }),
      element('qr', w / 2 - 12, foot, 24, 24), element('text', w / 2 - 35, foot + 24.5, 70, 6, { text: en ? 'Scan to verify' : bi ? 'امسح الرمز للتحقق · Scan to verify' : 'امسح الرمز للتحقق', dir: al, size: 8.5 }),
      element('text', end, foot + 13, side, 9, { text: en ? '{signatory_en}' : '{signatory}', dir: al, align: 'end', size: 13, bold: true }), ...(en ? [] : [element('text', end, foot + 22, side, 7, { text: '{signatory_title}', dir: al, align: 'end', size: 10.5 })]),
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
  return <svg x={x} y={y} width={s} height={s} viewBox={`-3 -3 ${n + 6} ${n + 6}`} role="img" aria-label={tx('رمز التحقق من الشهادة')}><rect x="-3" y="-3" width={n + 6} height={n + 6} fill="#fff" /><path d={d} fill="#0b2b33" /></svg>;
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
  if (b.style === 'playful') {
    const s = 10, nx = Math.round((w - 14) / s), ny = Math.round((h - 14) / s);
    return <g fill={b.color}>{Array.from({ length: nx + 1 }, (_, i) => <g key={`x${i}`} opacity={i % 2 ? 1 : 0.55}><circle cx={7 + (i * (w - 14)) / nx} cy="7" r={b.width * 0.7} /><circle cx={7 + (i * (w - 14)) / nx} cy={h - 7} r={b.width * 0.7} /></g>)}{Array.from({ length: ny - 1 }, (_, i) => <g key={`y${i}`} opacity={i % 2 ? 0.55 : 1}><circle cx="7" cy={7 + ((i + 1) * (h - 14)) / ny} r={b.width * 0.7} /><circle cx={w - 7} cy={7 + ((i + 1) * (h - 14)) / ny} r={b.width * 0.7} /></g>)}</g>;
  }
  return null;
}

/** ترسم الشهادة بالمليمتر. الرسم نفسه في الاستوديو والمعاينة والطباعة */
export function CertificateView({ c, design, style, children, className }: { c: CertData; design?: CertDesign; style?: CSSProperties; children?: React.ReactNode; className?: string }) {
  const id = useId().replace(/:/g, ''), stage = (c.stage ?? 'DEVELOPMENT') as Stage, d = design ?? c.design ?? defaultCertificate(stage, c.extra?.language ?? 'AR'), { w, h } = d.page;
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
          {e.type === 'text' && <foreignObject transform={`translate(${e.x} ${e.y}) scale(.1)`} width={e.w * 10} height={e.h * 10} style={{ overflow: 'visible' }}><div dir={e.dir} style={{ fontFamily: FONT[e.font], fontSize: `${e.size * 3.528}px`, lineHeight: 1.6, fontWeight: e.bold ? 800 : 400, color: e.color, textAlign: e.align as 'center', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{text(e)}</div></foreignObject>}
          {e.type === 'logo' && <image href="/brand/harf/logo.svg" x={e.x} y={e.y} width={e.w} height={e.h} preserveAspectRatio="xMidYMid meet" />}
          {e.type === 'image' && e.assetId && <image href={`/api/files/${e.assetId}`} x={e.x} y={e.y} width={e.w} height={e.h} preserveAspectRatio="xMidYMid meet" />}
          {e.type === 'qr' && <QrPath text={`${typeof window === 'undefined' ? '' : window.location.origin}/verify/${c.serial}`} x={e.x} y={e.y} s={Math.min(e.w, e.h)} />}
          {e.type === 'art' && <Art name={e.art} stage={stage} x={e.x} y={e.y} size={Math.min(e.w, e.h)} colors={{ primary: e.color, secondary: '#fff4d2', accent: '#17494f' }} />}
          {e.type === 'line' && <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.h / 2} fill={e.color} />}
          {e.type === 'shape' && (e.shape === 'circle' ? <ellipse cx={e.x + e.w / 2} cy={e.y + e.h / 2} rx={e.w / 2} ry={e.h / 2} fill={e.color} /> : <rect x={e.x} y={e.y} width={e.w} height={e.h} rx={e.shape === 'round' ? Math.min(e.w, e.h) / 5 : 0} fill={e.color} />)}
        </g>
      ))}
      {children}
    </svg>
  );
}
