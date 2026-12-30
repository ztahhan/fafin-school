import { Fragment, type ReactNode } from 'react';
import { mathText } from './math-text';

/**
 * نص المقال بصيغة بسيطة: ## عنوان، ### عنوان فرعي، - نقطة، 1. رقم، > اقتباس، ![وصف](رابط صورة)، **بارز**، [نص](رابط).
 * يُبنى عناصرَ React لا HTML، فلا ينفذ أي نص يكتبه المحرر برنامجاً في الصفحة.
 */
const safe = (u: string) => (/^(https:\/\/|mailto:|\/(?!\/)|#)/.test(u) ? u : null);

function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((p, i) => {
    if (p.startsWith('**') && p.endsWith('**') && p.length > 4) return <strong key={i}>{mathText(p.slice(2, -2))}</strong>;
    const m = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(p), href = m && safe(m[2]);
    if (!m) return <Fragment key={i}>{mathText(p)}</Fragment>;
    return href ? <a key={i} href={href} className="font-semibold text-brand-700 underline underline-offset-4" {...(href.startsWith('https') && !href.startsWith('https://harfp.online') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>{m[1]}</a> : m[1];
  });
}

export function ArticleBody({ text }: { text: string }) {
  const out: ReactNode[] = [], lines = text.replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; ) {
    const l = lines[i].trim(), key = out.length;
    const run = (re: RegExp) => { const items: string[] = []; for (; i < lines.length && re.test(lines[i].trim()); i++) items.push(lines[i].trim().replace(re, '')); return items; };
    if (!l) { i++; continue; }
    const img = /^!\[([^\]]*)\]\((\/api\/public\/articles\/images\/[\w-]+)\)$/.exec(l);
    // eslint-disable-next-line @next/next/no-img-element
    if (img) { out.push(<img key={key} src={img[2]} alt={img[1]} loading="lazy" className="h-auto w-full rounded-3xl" />); i++; }
    else if (/^### /.test(l)) { out.push(<h3 key={key} className="pt-2 font-display text-2xl font-bold">{inline(l.slice(4))}</h3>); i++; }
    else if (/^## /.test(l)) { out.push(<h2 key={key} className="pt-6 font-display text-3xl font-extrabold leading-snug">{inline(l.slice(3))}</h2>); i++; }
    else if (/^[-•] /.test(l)) out.push(<ul key={key} className="list-disc space-y-2 ps-6 marker:text-dot">{run(/^[-•] /).map((x, n) => <li key={n}>{inline(x)}</li>)}</ul>);
    else if (/^\d+[.)] /.test(l)) out.push(<ol key={key} className="list-decimal space-y-2 ps-6 marker:font-bold marker:text-brand-700">{run(/^\d+[.)] /).map((x, n) => <li key={n}>{inline(x)}</li>)}</ol>);
    else if (/^> /.test(l)) out.push(<blockquote key={key} className="rounded-3xl bg-brand-50 p-6 text-ink">{run(/^> /).map((x, n) => <p key={n}>{inline(x)}</p>)}</blockquote>);
    else { out.push(<p key={key}>{inline(l)}</p>); i++; }
  }
  return <div className="space-y-5 text-lg leading-loose text-ink">{out}</div>;
}
