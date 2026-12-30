import { DOMAIN, EN, SERVER, SPECIALIZATIONS } from './en';

/**
 * لغتا المنصة. النص العربي هو نفسه مفتاح الترجمة، فالعربية تعمل دائماً وما لم يُترجم يظهر بالعربية.
 *  - tx():   نصوص الواجهة في مكوّنات تُعرض في المتصفح فقط (كل اللوحات)
 *  - useT(): (lib/lang) مكوّنات تُعرض على الخادم أولاً: الموقع وصفحة الدخول
 *  - getT(): (lib/i18n-server) صفحات الخادم
 *  - tr():   نصوص قادمة من الخادم (أخطاء، إشعارات، أسماء الصلاحيات)
 */
export type Lang = 'ar' | 'en';
export const LANG_COOKIE = 'harf_lang';
export type T = (key: string, ...args: unknown[]) => string;

const show = (v: unknown) => (v === null || v === undefined || typeof v === 'boolean' ? '' : String(v));
/** {0} قيمة، {0|s} لاحقة الجمع، {0|child|children} مفرد وجمع */
const fill = (s: string, args: unknown[]) =>
  s
    .replace(/\{(\d)\|([^}|]*)(?:\|([^}]*))?\}/g, (_, i, a, b) => (Number(args[i]) === 1 ? (b === undefined ? '' : a) : (b ?? a)))
    .replace(/\{(\d)\}/g, (_, i) => show(args[i]));

export const translate = (lang: Lang, key: string, ...args: unknown[]) => fill(lang === 'en' ? (EN[key] ?? key) : key, args);

export const clientLang = (): Lang => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar');

export const tx: T = (key, ...args) => translate(clientLang(), key, ...args);

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let patterns: [RegExp, string][] | undefined;
const buildPatterns = () =>
  Object.keys(SERVER)
    .filter((k) => k.includes('{0}'))
    // الأطول نصاً ثابتاً أولاً حتى لا يسبق نمط عام نمطاً أدق
    .sort((a, b) => b.replace(/\{\d\}/g, '').length - a.replace(/\{\d\}/g, '').length)
    .map((k): [RegExp, string] => [new RegExp(`^${esc(k).replace(/\\\{\d\\\}/g, '([\\s\\S]*?)')}$`), SERVER[k]]);

/** يترجم نصاً عربياً أنتجه الخادم، بما فيه القيم المتغيّرة داخله. ما كتبه المستخدمون يبقى كما هو */
export function tr(text: string, lang: Lang = clientLang()): string {
  if (lang !== 'en' || !/[\u0600-\u06ff]/.test(text)) return text;
  const exact = SERVER[text] ?? DOMAIN[text] ?? EN[text];
  if (exact) return exact;
  for (const [re, en] of (patterns ??= buildPatterns())) {
    const m = re.exec(text);
    if (m) return fill(en, m.slice(1).map((v) => tr(v, lang)));
  }
  // الخادم يضم عدة رسائل بفاصلة
  if (text.includes('، ')) return text.split('، ').map((p) => tr(p, lang)).join(', ');
  return text;
}

const flip = (d: Record<string, string>) => Object.fromEntries(Object.entries(d).map(([ar, en]) => [en, ar]));
const DOMAIN_AR = flip(DOMAIN);
const SPECIALIZATIONS_AR = flip(SPECIALIZATIONS);
const SEPARATORS = /( - | — |، | ?\(|\) ?|(?<=\S)-(?=\S))/;

/** أسماء قد تعود في الحفظ: ترجمة متبادلة حرفياً */
const NAME_KEYS = new Set(['name', 'subjectName', 'gradeName', 'sectionName', 'stageLabel', 'relation']);
/** حقول للعرض فقط يركّبها الخادم، مثل «الصف الأول — الشعبة الصباحية» */
const VIEW_KEYS = new Set(['subject', 'section', 'classes', 'label', 'typeLabel', 'categoryLabel']);
/** أجزاء يفصلها التقسيم عن اسم الصف الكامل */
const part = (p: string) => {
  const g = /^(الشعبة|شعبة) (.+)$/.exec(p);
  return g ? (g[1] === 'شعبة' ? `Section ${DOMAIN[g[2]] ?? g[2]}` : `${DOMAIN[g[2]] ?? g[2]} section`) : (LEVEL_PARTS[p] ?? DOMAIN[p] ?? p);
};
const LEVEL_PARTS: Record<string, string> = { 'المستوى الأول': 'Level 1', 'المستوى الثاني': 'Level 2', 'المستوى الثالث': 'Level 3' };
const view = (s: string) =>
  DOMAIN[s] ??
  EN[s] ??
  s
    .split(SEPARATORS)
    .map((p) => (p === '، ' ? ', ' : part(p)))
    .join('');

const walk = (v: unknown, one: (key: string, value: string) => string): unknown => {
  if (Array.isArray(v)) return v.map((x) => walk(x, one));
  if (!v || typeof v !== 'object') return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'string' ? one(k, x) : walk(x, one)]));
};
/** أسماء المواد والصفوف والفصول المعتمدة تُعرض بلغة المستخدم وتُحفظ دائماً بالعربية */
export const localizeNames = <V>(v: V, lang: Lang = clientLang()): V =>
  lang === 'en'
    ? (walk(v, (k, s) => (k === 'specialization' ? (SPECIALIZATIONS[s] ?? s) : NAME_KEYS.has(k) ? (DOMAIN[s] ?? (/ — (ال)?شعبة /.test(s) ? view(s) : s)) : VIEW_KEYS.has(k) ? view(s) : s)) as V)
    : v;
export const canonicalNames = <V>(v: V): V =>
  clientLang() === 'en' ? (walk(v, (k, s) => (k === 'specialization' ? (SPECIALIZATIONS_AR[s] ?? s) : NAME_KEYS.has(k) ? (DOMAIN_AR[s] ?? s) : s)) as V) : v;
