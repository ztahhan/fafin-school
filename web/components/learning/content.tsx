'use client';
import { tx } from '@/lib/i18n';
import { Fragment, ReactNode, useEffect, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { CONTENT_COLOR, CONTENT_STATUS, ContentStatus, math } from '@/lib/learning';
import { Badge, Button, cn } from '../ui';

export const StatusBadge = ({ status }: { status: ContentStatus }) => <Badge color={CONTENT_COLOR[status]}>{CONTENT_STATUS[status]}</Badge>;

export function Bar({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2 overflow-hidden rounded-full bg-slate-100">
      <div className="h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${v}%` }} />
    </div>
  );
}

const inline = (s: string): ReactNode[] =>
  math(s).split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) =>
    p.startsWith('**') ? <strong key={i} className="font-bold text-brand-800">{p.slice(2, -2)}</strong> : p.startsWith('`') ? <code key={i} dir="auto" className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[0.9em]">{p.slice(1, -1)}</code> : <Fragment key={i}>{p}</Fragment>,
  );

/** نص الدرس: فقرات وقوائم وخط عريض. لا يُقبل HTML، فلا يمكن حقن شيء في الصفحة */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('space-y-3 leading-loose', className)}>
      {text.split('\n').map((line, i) => {
        if (!line.trim()) return null;
        const li = /^(\s*)(-|\d+\.) (.*)$/.exec(line);
        if (li)
          return (
            <div key={i} dir="auto" className={cn('flex gap-2.5', li[1] && 'ms-6')}>
              <span aria-hidden className="shrink-0 font-bold text-brand-600">{li[2] === '-' ? '•' : li[2]}</span>
              <span>{inline(li[3])}</span>
            </div>
          );
        return <p key={i} dir="auto">{inline(line)}</p>;
      })}
    </div>
  );
}

const AR = /[\u0600-\u06ff]/;
/** قراءة النص بصوت المتصفح للصغار. لا يُستخدم مع القرآن أبداً: التلاوة بتسجيلات معتمدة فقط */
export function Listen({ text, label }: { text: string; label?: string }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener('voiceschanged', load);
    return () => {
      speechSynthesis.removeEventListener('voiceschanged', load);
      speechSynthesis.cancel();
    };
  }, []);
  const clean = text.replace(/[*`#>•\u2066\u2069]/g, ' ').replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, ' ');
  const lang = AR.test(clean) ? 'ar' : 'en';
  // بلا صوت عربي على الجهاز لا نعرض زراً لا يعمل
  if (!voices.some((v) => v.lang.toLowerCase().startsWith(lang))) return null;
  const play = () => {
    speechSynthesis.cancel();
    if (on) return setOn(false);
    // نص مختلط: كل جزء بلغته
    const parts = clean.match(/[^\n.؟!]+[.؟!]?/g)?.filter((p) => /[\p{L}\p{N}]/u.test(p)) ?? [];
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      const l = AR.test(p) ? 'ar' : 'en';
      u.lang = voices.find((v) => v.lang.toLowerCase().startsWith(l))?.lang ?? l;
      u.rate = 0.85;
      if (i === parts.length - 1) u.onend = () => setOn(false);
      speechSynthesis.speak(u);
    });
    setOn(true);
  };
  return (
    <Button type="button" variant="secondary" size="sm" onClick={play} aria-pressed={on} aria-label={label ?? tx('استمع')}>
      {on ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />} {on ? tx('إيقاف') : (label ?? tx('استمع'))}
    </Button>
  );
}

export const AudioFile = ({ id }: { id: string }) => <audio controls preload="none" src={`/api/files/${id}`} className="h-10 w-full max-w-sm" />;
