/**
 * نظام أيقونات تطبيقات مدرسة فافين — يولّد من مصدر واحد:
 *   - ملفات SVG الأصلية لكل تطبيق (أيقونة كاملة، دائرية، وطبقات Adaptive: خلفية/أمامية/أحادية اللون)
 *   - PNG بكل المقاسات (متجر Google Play 512، معاينة 1024، وكل كثافات Android)
 *   - مجلد res جاهز لكل تطبيق (mipmap-* + mipmap-anydpi-v26)
 *   - صورة معاينة تجمع الأيقونات الثلاث
 * شعار المدرسة (source/fafin-symbol.svg) يُضمَّن كما هو دون أي تعديل.
 * التشغيل: cd brand-assets && npm install && npm run build
 */
import { readFileSync, writeFileSync, mkdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, 'app-icons');
const symbolSrc = readFileSync(join(ROOT, 'source', 'fafin-symbol.svg'), 'utf8');
const symbolInner = symbolSrc.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

/** الشعار كما هو، مع بادئة للمعرّفات كي لا تتعارض عند جمع أكثر من أيقونة في ملف واحد */
function symbol(prefix, x, y, size) {
  const inner = symbolInner.replace(/id="([^"]+)"/g, `id="${prefix}-$1"`).replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`).replace(/href="#([^"]+)"/g, `href="#${prefix}-$1"`);
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 320 320">${inner}</svg>`;
}

// ------------------------------------------------------------------ رموز التطبيقات (شبكة 24×24)
const GLYPHS = {
  // ولي أمر مع طفل: متابعة ورعاية
  parents: (fg, cut) => `
    <circle cx="8.6" cy="6.2" r="3.3" fill="${fg}"/>
    <path d="M2.6 21.2v-5.2a6 6 0 0 1 12 0v5.2z" fill="${fg}"/>
    <circle cx="17.4" cy="10.6" r="2.6" fill="${fg}" stroke="${cut}" stroke-width="1.3" paint-order="stroke"/>
    <path d="M13.1 21.2v-2.7a4.3 4.3 0 0 1 8.6 0v2.7z" fill="${fg}" stroke="${cut}" stroke-width="1.3" stroke-linejoin="round" paint-order="stroke"/>`,
  // كتاب مفتوح وقلم: تعليم وعمل أكاديمي
  teachers: (fg, cut, accent) => `
    <path d="M1.8 6.6C5 5.1 8.6 5.2 12 7.2c3.4-2 7-2.1 10.2-.6v12.6c-3.2-1.4-6.8-1.3-10.2.7-3.4-2-7-2.1-10.2-.7z" fill="${fg}"/>
    <path d="M12 7.4v12.3" stroke="${cut}" stroke-width="1.2"/>
    <path d="M4.4 9.6c1.9-.6 3.8-.4 5.4.4M4.4 12.4c1.9-.6 3.8-.4 5.4.4M4.4 15.2c1.9-.6 3.8-.4 5.4.4" stroke="${cut}" stroke-width=".9" stroke-linecap="round" fill="none" opacity=".55"/>
    <g transform="rotate(38 17.6 10.4)">
      <rect x="16.3" y="1.6" width="2.6" height="12.2" rx=".5" fill="${accent}" stroke="${cut}" stroke-width=".9"/>
      <path d="M16.3 13.8h2.6l-1.3 2.6z" fill="${fg}" stroke="${cut}" stroke-width=".9" stroke-linejoin="round"/>
    </g>`,
  // درع إداري يحمل مبنى المدرسة: إدارة وتنظيم وقيادة
  admin: (fg, cut) => `
    <path d="M12 1.6l8.6 3.2v6.4c0 5.4-3.7 9.6-8.6 11.4-4.9-1.8-8.6-6-8.6-11.4V4.8z" fill="${fg}"/>
    <path d="M6.9 10.2L12 6.9l5.1 3.3z" fill="${cut}"/>
    <rect x="7.4" y="10.9" width="9.2" height=".9" fill="${cut}"/>
    <rect x="8" y="12.2" width="1.4" height="4.6" fill="${cut}"/>
    <rect x="11.3" y="12.2" width="1.4" height="4.6" fill="${cut}"/>
    <rect x="14.6" y="12.2" width="1.4" height="4.6" fill="${cut}"/>
    <rect x="6.9" y="17.2" width="10.2" height="1.3" rx=".3" fill="${cut}"/>`,
};

// ------------------------------------------------------------------ التطبيقات الثلاثة
const APPS = [
  {
    id: 'parents',
    name: 'مدرسة فافين – أولياء الأمور',
    bg: ['#2F8CE8', '#0B3E8C'],
    ring: '#FFFFFF',
    badge: '#1565C0',
    badgeStroke: '#FFFFFF',
    glyphFg: '#FFFFFF',
    accent: '#FFFFFF',
    mono: true,
  },
  {
    id: 'teachers',
    name: 'مدرسة فافين – المعلمون',
    bg: ['#18A462', '#05592C'],
    ring: '#FFFFFF',
    badge: '#048442',
    badgeStroke: '#FFFFFF',
    glyphFg: '#FFFFFF',
    accent: '#FFC940',
  },
  {
    id: 'admin',
    name: 'مدرسة فافين – الإدارة',
    bg: ['#1C3A66', '#081428'],
    ring: '#D4A72C',
    badge: '#0E2240',
    badgeStroke: '#E5BC4A',
    glyphFg: '#E5BC4A',
    accent: '#E5BC4A',
  },
];

// ------------------------------------------------------------------ الطبقات (شبكة Adaptive Icon 108×108dp، المنطقة الآمنة دائرة نصف قطرها 33)
const PLATE = { cx: 52, cy: 49, r: 22 }; // لوحة بيضاء تحمل الشعار
const BADGE = { cx: 69.5, cy: 67.5, r: 11.5 }; // شارة الرمز الخاص بكل تطبيق

function backgroundLayer(app, p) {
  return `
  <defs>
    <linearGradient id="${p}-bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${app.bg[0]}"/>
      <stop offset="1" stop-color="${app.bg[1]}"/>
    </linearGradient>
    <radialGradient id="${p}-glow" cx="0.32" cy="0.26" r="0.6">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity=".22"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="108" height="108" fill="url(#${p}-bg)"/>
  <rect width="108" height="108" fill="url(#${p}-glow)"/>
  ${app.id === 'admin' ? `<circle cx="54" cy="54" r="40" fill="none" stroke="${app.ring}" stroke-opacity=".28" stroke-width=".8"/>` : ''}`;
}

function foregroundLayer(app, p) {
  const g = GLYPHS[app.id](app.glyphFg, app.badge, app.accent);
  const s = (BADGE.r * 2 * 0.62) / 24;
  return `
  <defs>
    <filter id="${p}-sh" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="1.2" stdDeviation="1.4" flood-color="#000" flood-opacity=".28"/>
    </filter>
  </defs>
  <g filter="url(#${p}-sh)">
    <circle cx="${PLATE.cx}" cy="${PLATE.cy}" r="${PLATE.r + 1.8}" fill="${app.ring}"/>
    <circle cx="${PLATE.cx}" cy="${PLATE.cy}" r="${PLATE.r}" fill="#FFFFFF"/>
  </g>
  ${symbol(p, PLATE.cx - PLATE.r * 0.93, PLATE.cy - PLATE.r * 0.93, PLATE.r * 1.86)}
  <g filter="url(#${p}-sh)">
    <circle cx="${BADGE.cx}" cy="${BADGE.cy}" r="${BADGE.r}" fill="${app.badge}" stroke="${app.badgeStroke}" stroke-width="2"/>
  </g>
  <g transform="translate(${BADGE.cx - 12 * s} ${BADGE.cy - 12 * s}) scale(${s})">${g}</g>`;
}

/** طبقة أحادية اللون لأيقونات أندرويد 13 «ذات السمة» (يُستخدم الشكل فقط) */
function monochromeLayer(app) {
  const s = 30 / 24;
  return `
  <circle cx="54" cy="54" r="27" fill="none" stroke="#000" stroke-width="3.2"/>
  <g transform="translate(${54 - 12 * s} ${54 - 12 * s}) scale(${s})">${GLYPHS[app.id]('#000', '#FFFFFF00', '#000')}</g>`;
}

const svgDoc = (vb, body, w = 1024) => `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="${w}" height="${w}">${body}\n</svg>\n`;

/** الأيقونة الكاملة: الطبقتان معاً بالجزء المرئي (72dp من 108) داخل شكل مربع بزوايا دائرية أو دائرة أو مربع كامل */
function fullIcon(app, p, shape) {
  const clip = shape === 'round' ? `<circle cx="54" cy="54" r="36"/>` : shape === 'square' ? `<rect x="18" y="18" width="72" height="72"/>` : `<rect x="18" y="18" width="72" height="72" rx="16"/>`;
  return svgDoc('18 18 72 72', `
  <defs><clipPath id="${p}-shape">${clip}</clipPath></defs>
  <g clip-path="url(#${p}-shape)">${backgroundLayer(app, p + 'b')}${foregroundLayer(app, p + 'f')}</g>`);
}

function png(svg, size, file) {
  const r = new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: true, defaultFontFamily: 'Segoe UI' } });
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, r.render().asPng());
}

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
const ADAPTIVE_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`;

if (existsSync(OUT)) rmSync(OUT, { recursive: true });
for (const app of APPS) {
  const dir = join(OUT, app.id);
  const p = app.id;
  const svgs = {
    'icon.svg': fullIcon(app, p, 'rounded'),
    'icon-round.svg': fullIcon(app, p, 'round'),
    'icon-square-play-store.svg': fullIcon(app, p, 'square'),
    'adaptive-background.svg': svgDoc('0 0 108 108', backgroundLayer(app, p)),
    'adaptive-foreground.svg': svgDoc('0 0 108 108', foregroundLayer(app, p)),
    'adaptive-monochrome.svg': svgDoc('0 0 108 108', monochromeLayer(app)),
  };
  for (const [n, s] of Object.entries(svgs)) {
    mkdirSync(join(dir, 'svg'), { recursive: true });
    writeFileSync(join(dir, 'svg', n), s);
  }
  // PNG للمتجر والمعاينة
  png(svgs['icon-square-play-store.svg'], 512, join(dir, 'png', 'play-store-512.png'));
  png(svgs['icon.svg'], 1024, join(dir, 'png', 'icon-1024.png'));
  png(svgs['icon-round.svg'], 1024, join(dir, 'png', 'icon-round-1024.png'));
  for (const layer of ['background', 'foreground', 'monochrome']) png(svgs[`adaptive-${layer}.svg`], 432, join(dir, 'png', `adaptive-${layer}-432.png`));
  // Android: أيقونات تقليدية (48dp) وطبقات Adaptive (108dp) لكل كثافة
  const res = join(dir, 'android', 'res');
  for (const [d, f] of Object.entries(DENSITIES)) {
    png(svgs['icon.svg'], 48 * f, join(res, `mipmap-${d}`, 'ic_launcher.png'));
    png(svgs['icon-round.svg'], 48 * f, join(res, `mipmap-${d}`, 'ic_launcher_round.png'));
    for (const layer of ['background', 'foreground', 'monochrome']) png(svgs[`adaptive-${layer}.svg`], 108 * f, join(res, `mipmap-${d}`, `ic_launcher_${layer}.png`));
  }
  mkdirSync(join(res, 'mipmap-anydpi-v26'), { recursive: true });
  writeFileSync(join(res, 'mipmap-anydpi-v26', 'ic_launcher.xml'), ADAPTIVE_XML);
  writeFileSync(join(res, 'mipmap-anydpi-v26', 'ic_launcher_round.xml'), ADAPTIVE_XML);
  console.log(`✔ ${app.id}: ${app.name}`);
}

// ------------------------------------------------------------------ صورة معاينة للأيقونات الثلاث
{
  const W = 1500, H = 640, step = 500;
  let body = `<rect width="${W}" height="${H}" fill="#F5F7F6"/>`;
  APPS.forEach((app, i) => {
    const x = 1000 - i * step + 90; // من اليمين لليسار
    const inner = fullIcon(app, `pv${i}`, 'rounded').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
    body += `<svg x="${x}" y="70" width="320" height="320" viewBox="18 18 72 72">${inner}</svg>`;
    body += `<svg x="${x + 110}" y="440" width="100" height="100" viewBox="18 18 72 72">${fullIcon(app, `pc${i}`, 'round').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')}</svg>`;
    body += `<text x="${x + 160}" y="600" font-family="Segoe UI" font-size="30" font-weight="700" fill="#1E293B" text-anchor="middle" direction="rtl">${app.name}</text>`;
  });
  png(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${body}</svg>`, W, join(ROOT, 'preview', 'app-icons-preview.png'));
  console.log('✔ preview/app-icons-preview.png');
}

// ------------------------------------------------------------------ تطبيق الأيقونات على مشاريع Android الموجودة
for (const [id, folder] of [['parents', 'mobile'], ['teachers', 'mobile-teachers']]) {
  const res = join(ROOT, '..', folder, 'android', 'app', 'src', 'main', 'res');
  if (!existsSync(res)) continue;
  cpSync(join(OUT, id, 'android', 'res'), res, { recursive: true });
  console.log(`✔ applied ${id} icon to ${folder}/android`);
}
