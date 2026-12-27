/** رمز كل بلد. رموز البلدان لا يبدأ أحدها بآخر، فالمطابقة بالبداية كافية */
export const COUNTRIES: [string, string][] = [
  ['963', 'سوريا'], ['40', 'رومانيا'], ['46', 'السويد'], ['90', 'تركيا'], ['961', 'لبنان'], ['962', 'الأردن'], ['964', 'العراق'],
  ['970', 'فلسطين'], ['20', 'مصر'], ['966', 'السعودية'], ['971', 'الإمارات'], ['974', 'قطر'], ['965', 'الكويت'], ['973', 'البحرين'],
  ['968', 'عُمان'], ['967', 'اليمن'], ['249', 'السودان'], ['218', 'ليبيا'], ['216', 'تونس'], ['213', 'الجزائر'], ['212', 'المغرب'],
  ['49', 'ألمانيا'], ['43', 'النمسا'], ['41', 'سويسرا'], ['31', 'هولندا'], ['32', 'بلجيكا'], ['33', 'فرنسا'], ['44', 'بريطانيا'],
  ['34', 'إسبانيا'], ['45', 'الدنمارك'], ['47', 'النرويج'], ['358', 'فنلندا'], ['30', 'اليونان'], ['357', 'قبرص'], ['359', 'بلغاريا'],
  ['1', 'أمريكا وكندا'],
];

const clean = (v: string) =>
  v
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[^\d+]/g, '')
    .replace(/^00/, '+');

/** يفصل رمز البلد عن الرقم. بلد خارج القائمة يبقى كاملاً في local مبتدئاً بـ + */
export function splitPhone(v: string): { code: string; local: string } {
  const s = clean(v);
  const code = s.startsWith('+') ? COUNTRIES.find(([c]) => s.startsWith(c, 1))?.[0] : undefined;
  return code ? { code, local: s.slice(code.length + 1) } : { code: '', local: s };
}

/** الصفر المحلي في أول الرقم يسقط بعد رمز البلد */
export const joinPhone = (code: string, local: string) => (!local ? '' : code ? `+${code}${local.replace(/^0+/, '')}` : local);

/** ‎+963912345678 ← ‎+963 912 345 678 */
export function formatPhone(v: string) {
  const { code, local } = splitPhone(v);
  return code ? `+${code} ${local.replace(/(\d{3})(?=\d{3})/g, '$1 ')}` : v;
}

export const hasCountryCode = (v: string) => clean(v).startsWith('+');
