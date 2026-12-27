// هوية «حرف»: يولّد ملفات الشعار (SVG + PNG) ويضعها في المنصة. التشغيل: node harf/build.mjs
import { Resvg } from '@resvg/resvg-js';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, '..', '..', 'web');
export const C = { ink: '#1B2350', pen: '#2B4BD8', dot: '#F2503B', sun: '#FFC93C', mint: '#1FAE8B', paper: '#FFFFFF' };

/** «نقطة»: شخصية المنصة. عينان بيضاوان وابتسامة، تنظر دائماً نحو الكلمة */
export const nuqta = (cx, cy, r, { smile = true, fill = C.dot } = {}) => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>
  <g transform="translate(${cx} ${cy}) scale(${r / 50})">
    <ellipse cx="-17" cy="-8" rx="11" ry="14" fill="#fff"/><ellipse cx="17" cy="-8" rx="11" ry="14" fill="#fff"/>
    <circle cx="-14" cy="-4" r="6.5" fill="${C.ink}"/><circle cx="20" cy="-4" r="6.5" fill="${C.ink}"/>
    ${smile ? `<path d="M-13 17 Q0 31 13 17" fill="none" stroke="${C.ink}" stroke-width="6" stroke-linecap="round"/>` : ''}
  </g>`;

/** كلمة «حرف» مرسومة بخط واحد مستدير؛ 0 -30 640 366 */
const word = (color) => `
  <g fill="none" stroke="${color}" stroke-width="50" stroke-linecap="round" stroke-linejoin="round">
    <path d="M462 132 C506 104 542 128 592 212 L408 212"/>
    <path d="M396 170 C416 236 386 300 306 306"/>
    <path d="M274 148 A48 48 0 1 0 178 148 A48 48 0 1 0 274 148 L274 164 C274 196 256 212 226 212 L110 212 C68 212 48 192 50 146"/>
  </g>`;

const svg = (w, h, body, label, bg = '', y0 = 0) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ${y0} ${w} ${h}" role="img" aria-label="${label}">${bg}${body}</svg>`;
const files = {
  'logo': svg(640, 366, word(C.pen) + nuqta(226, 18, 44), 'حرف', '', -30),
  'logo-white': svg(640, 366, word('#fff') + nuqta(226, 18, 44), 'حرف', '', -30),
  'symbol': svg(320, 320, nuqta(160, 166, 104), 'نقطة، رمز منصة حرف التعليمية', `<rect width="320" height="320" rx="84" fill="${C.sun}"/>`),
  'nuqta': svg(120, 120, nuqta(60, 60, 56), 'نقطة'),
};
const png = { 'logo': 1280, 'logo-white': 1280, 'symbol': 1024, 'nuqta': 512 };
mkdirSync(join(HERE, 'svg'), { recursive: true });
mkdirSync(join(HERE, 'png'), { recursive: true });
mkdirSync(join(WEB, 'public/brand/harf'), { recursive: true });
for (const [name, s] of Object.entries(files)) {
  writeFileSync(join(HERE, 'svg', `${name}.svg`), s);
  writeFileSync(join(HERE, 'png', `${name}.png`), new Resvg(s, { fitTo: { mode: 'width', value: png[name] } }).render().asPng());
  cpSync(join(HERE, 'svg', `${name}.svg`), join(WEB, 'public/brand/harf', `${name}.svg`));
}
// أيقونات المتصفح
writeFileSync(join(WEB, 'app/icon.svg'), files.symbol);
writeFileSync(join(WEB, 'app/apple-icon.png'), new Resvg(files.symbol.replace('rx="84"', ''), { fitTo: { mode: 'width', value: 180 } }).render().asPng());
// معاينة واحدة للمراجعة
const at = (name, x, y, w, h) => files[name].replace('<svg ', `<svg x="${x}" y="${y}" width="${w}" height="${h}" `);
const sheet = svg(1400, 900, at('logo', 60, 60, 640, 350) + `<rect x="740" y="40" width="620" height="390" rx="32" fill="${C.pen}"/>` + at('logo-white', 800, 70, 500, 300) + at('symbol', 60, 480, 340, 340) + at('symbol', 440, 600, 96, 96) + at('symbol', 560, 632, 32, 32) + at('nuqta', 660, 520, 260, 260) + Object.values(C).slice(0, 5).map((c, i) => `<rect x="${980 + i * 76}" y="520" width="64" height="240" rx="20" fill="${c}"/>`).join(''), 'معاينة', '<rect width="1400" height="900" fill="#fff"/>');
writeFileSync(join(HERE, 'preview.png'), new Resvg(sheet).render().asPng());
console.log('✔ harf');
