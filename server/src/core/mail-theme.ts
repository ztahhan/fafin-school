// شكل رسائل البريد: نسخة من brand-assets/harf/email/theme.mjs، فأي تعديل في الشكل يكون في الملفين.
// جداول وأنماط داخل العناصر لأن Gmail وOutlook يتجاهلان ملفات CSS.
const IMG = 'https://harfp.online/brand/harf/email/';
const C = { ink: '#1B2350', pen: '#2B4BD8', sun: '#FFC93C', text: '#38406B' };
/** لكل عنوان ثيمته: لون الرأس والخلفية، وصورة رأس فيها حرفه (info ح، support ج، no-reply خ)، وسطر تذييله */
export const SENDERS = {
  info: { label: 'العام', head: '#FFC93C', paper: '#FFF6DC', accent: '#FFC93C', ar: 'لديك سؤال؟ رد على هذه الرسالة أو راسلنا على', en: 'Have a question? Reply to this email or write to', mail: 'info' },
  support: { label: 'الدعم', head: '#46C7A5', paper: '#E4F6F0', accent: '#7ADBC0', ar: 'ما زلت تحتاج مساعدة؟ رد على هذه الرسالة أو راسلنا على', en: 'Still need help? Reply to this email or write to', mail: 'support' },
  'no-reply': { label: 'الرسائل الآلية', head: '#2B4BD8', paper: '#E8ECFB', accent: '#AFBDF8', ar: 'هذه رسالة آلية، فلا ترد عليها. للمساعدة راسلنا على', en: 'This is an automatic message, please do not reply. For help, write to', mail: 'support' },
};
const FONT = "'IBM Plex Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif";
const T = {
  ar: { dir: 'rtl', side: 'right', name: 'منصة حرف التعليمية', motto: 'نقطة واحدة تغيّر الحرف.', site: 'الموقع', wa: 'واتساب', fb: 'فيسبوك', ig: 'إنستغرام', cities: 'حلب · تيميشوارا · يوتبوري' },
  en: { dir: 'ltr', side: 'left', name: 'HARF Educational Platform', motto: 'One dot changes the letter.', site: 'Website', wa: 'WhatsApp', fb: 'Facebook', ig: 'Instagram', cities: 'Aleppo · Timișoara · Gothenburg' },
};
const LINKS = { site: 'https://harfp.online', wa: 'https://wa.me/40771060949', fb: 'https://www.facebook.com/profile.php?id=61597869371901', ig: 'https://www.instagram.com/harf.platform/' };
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (s: unknown) => esc(s).replace(/[\w.-]+@harfp\.online/g, (e) => `<a href="mailto:${e}" style="color:${C.pen}"><span dir="ltr">${e}</span></a>`).replace(/https:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:${C.pen}">${u}</a>`).replace(/\r?\n/g, '<br>');
const okUrl = (u?: string) => /^(https:\/\/|mailto:)/.test(u ?? '');

export type Sender = keyof typeof SENDERS;
export interface Mail { lang: 'ar' | 'en'; from: Sender; title: string; body: string; details?: [string, string][]; button?: { text: string; url: string }; closing: string }

/** m: { lang, from: 'info'|'support'|'no-reply', title, body, details: [[اسم, قيمة]], button: {text, url}, closing } */
export function emailHtml(m: Mail) {
  const lang = m.lang === 'en' ? 'en' : 'ar', t = T[lang], S = SENDERS[m.from] ?? SENDERS.info;
  const font = `font-family:${FONT};`;
  const link = (k: keyof typeof LINKS) => `<a href="${LINKS[k]}" style="color:${S.accent};text-decoration:none;font-weight:bold">${t[k]}</a>`;
  const rows = (m.details ?? []).filter(([k, v]) => k || v);
  const block = (html: string, pad: string) => `<tr><td dir="${t.dir}" align="${t.side}" style="${font}padding:${pad};text-align:${t.side}">${html}</td></tr>`;
  return `<table role="presentation" dir="${t.dir}" lang="${lang}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${S.paper}" style="background-color:${S.paper}"><tr><td align="center" style="padding:24px 10px">
<table role="presentation" dir="${t.dir}" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background-color:#FFFFFF;border-radius:24px;overflow:hidden">
<tr><td bgcolor="${S.head}" style="background-color:${S.head};border-radius:24px 24px 0 0;line-height:0;font-size:0"><a href="${LINKS.site}"><img src="${IMG}${SENDERS[m.from] ? m.from : 'info'}-${lang}.png" width="600" alt="${t.name}" style="display:block;width:100%;height:auto;border:0;border-radius:24px 24px 0 0;${font}font-size:24px;line-height:3;font-weight:bold;color:${m.from === 'no-reply' ? '#FFFFFF' : C.ink};text-align:center"></a></td></tr>
${block(`<h1 style="${font}margin:0;font-size:26px;line-height:1.45;font-weight:bold;color:${C.ink}">${esc(m.title)}</h1>`, '34px 32px 0')}
${(m.body ?? '').split(/\n\s*\n/).filter((p) => p.trim()).map((p) => block(`<p style="${font}margin:0;font-size:17px;line-height:1.85;color:${C.text}">${rich(p.trim())}</p>`, '14px 32px 0')).join('\n')}
${rows.length ? block(`<table role="presentation" dir="${t.dir}" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${S.paper}" style="background-color:${S.paper};border-radius:16px">${rows.map(([k, v], i) => `<tr><td align="${t.side}" valign="top" width="38%" style="${font}padding:${i ? 6 : 16}px 18px ${i === rows.length - 1 ? 16 : 6}px;font-size:15px;line-height:1.7;color:${C.text};text-align:${t.side}">${esc(k)}</td><td align="${t.side}" valign="top" style="${font}padding:${i ? 6 : 16}px 18px ${i === rows.length - 1 ? 16 : 6}px;font-size:16px;line-height:1.7;font-weight:bold;color:${C.ink};text-align:${t.side}">${rich(v)}</td></tr>`).join('')}</table>`, '20px 32px 0') : ''}
${m.button && okUrl(m.button.url) ? block(`<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${C.pen}" style="background-color:${C.pen};border-radius:999px"><a href="${esc(m.button.url)}" style="${font}display:inline-block;padding:14px 30px;font-size:17px;line-height:1.4;font-weight:bold;color:#FFFFFF;text-decoration:none">${esc(m.button.text)}</a></td></tr></table>`, '26px 32px 0') : ''}
${block(`<p style="${font}margin:0;font-size:17px;line-height:1.85;color:${C.ink}">${rich(m.closing)}</p>`, '26px 32px 34px')}
<tr><td dir="${t.dir}" align="${t.side}" bgcolor="${C.ink}" style="${font}background-color:${C.ink};border-radius:0 0 24px 24px;padding:26px 32px;text-align:${t.side};font-size:14px;line-height:2;color:#D5DAF0">
<span style="font-size:17px;font-weight:bold;color:#FFFFFF">${t.motto}</span><br>
${S[lang]} <a href="mailto:${S.mail}@harfp.online" style="color:#FFFFFF"><span dir="ltr">${S.mail}@harfp.online</span></a><br>
${link('site')} &nbsp;·&nbsp; ${link('wa')} &nbsp;·&nbsp; ${link('fb')} &nbsp;·&nbsp; ${link('ig')}<br>
${t.name} &nbsp;|&nbsp; ${t.cities}</td></tr>
</table></td></tr></table>`;
}
