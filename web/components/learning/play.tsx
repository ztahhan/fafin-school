'use client';
import { tr, tx } from '@/lib/i18n';
import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, Hand, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useFeedback } from '../feedback';
import { Activity, AttemptResult, BADGES, math, move, PlayQuestion } from '@/lib/learning';
import { Button, cn, inputCls } from '../ui';
import { Listen, RichText } from './content';

function shuffle<T>(list: T[]) {
  if (list.length < 2) return list;
  const out = [...list];
  do {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
  } while (out.every((x, i) => x === list[i]));
  return out;
}

const tile = 'min-h-12 rounded-xl border-2 px-4 py-2.5 text-base font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400';
const Done = ({ text }: { text: string }) => <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-800"><Check className="h-5 w-5" /> {text}</p>;

/** وصل: بالسحب، أو بلمس العنصر ثم ما يناسبه */
function Match({ items }: { items: string[] }) {
  const pairs = useMemo(() => items.map((i) => i.split('::').map((x) => x.trim()) as [string, string]), [items]);
  const [left] = useState(() => shuffle(pairs.map((_, i) => i)));
  const [right] = useState(() => shuffle([...new Set(pairs.map((p) => p[1]))]));
  const [picked, setPicked] = useState<number | null>(null);
  const [done, setDone] = useState<number[]>([]);
  const [wrong, setWrong] = useState('');
  const join = (i: number | null, r: string) => {
    if (i == null || done.includes(i)) return;
    if (pairs[i][1] === r) {
      setDone([...done, i]);
      setPicked(null);
      setWrong('');
    } else setWrong(r);
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-6">
        <div className="space-y-2.5">
          {left.map((i) => (
            <button key={i} type="button" draggable={!done.includes(i)} disabled={done.includes(i)} aria-pressed={picked === i} onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(i)); setPicked(i); }} onClick={() => { setPicked(i); setWrong(''); }} className={cn(tile, 'w-full cursor-grab', done.includes(i) ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : picked === i ? 'border-brand-600 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-800 hover:border-brand-300')}>
              <span dir="auto">{math(pairs[i][0])}</span>{done.includes(i) && <span dir="auto" className="block text-sm">{math(pairs[i][1])}</span>}
            </button>
          ))}
        </div>
        <div className="space-y-2.5">
          {right.map((r) => (
            <button key={r} type="button" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); join(Number(e.dataTransfer.getData('text/plain')), r); }} onClick={() => join(picked, r)} className={cn(tile, 'w-full border-dashed', wrong === r ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-300 bg-slate-50 text-slate-800 hover:border-brand-300')}>
              <span dir="auto">{math(r)}</span>
            </button>
          ))}
        </div>
      </div>
      {wrong && <p role="status" className="mt-3 text-sm font-medium text-amber-800">{tx('ليست هذه. جرّب غيرها، لا داعي للعجلة.')}</p>}
      {done.length === pairs.length && <Done text={tx('أحسنت! وصلت كل العناصر.')} />}
    </>
  );
}

function Order({ items }: { items: string[] }) {
  const [list, setList] = useState(() => shuffle(items));
  const [state, setState] = useState<'' | 'ok' | 'no'>('');
  const [drag, setDrag] = useState<number | null>(null);
  const put = (l: string[]) => { setList(l); setState(''); };
  const drop = (to: number) => {
    if (drag == null || drag === to) return;
    const l = [...list];
    l.splice(to, 0, ...l.splice(drag, 1));
    put(l);
    setDrag(null);
  };
  return (
    <>
      <ol className="space-y-2.5">
        {list.map((x, i) => (
          <li key={x} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(i)} className={cn(tile, 'flex cursor-grab items-center gap-3', state === 'ok' ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white')}>
            <GripVertical className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
            <span className="tabular text-slate-500">{i + 1}</span>
            <span dir="auto" className="flex-1">{math(x)}</span>
            <button type="button" className="rounded-lg p-2.5 hover:bg-slate-100 disabled:opacity-30" disabled={!i} onClick={() => put(move(list, i, -1))} aria-label={tx('إلى الأعلى')}><ArrowUp className="h-4 w-4" /></button>
            <button type="button" className="rounded-lg p-2.5 hover:bg-slate-100 disabled:opacity-30" disabled={i === list.length - 1} onClick={() => put(move(list, i, 1))} aria-label={tx('إلى الأسفل')}><ArrowDown className="h-4 w-4" /></button>
          </li>
        ))}
      </ol>
      {state !== 'ok' && <Button className="mt-4" onClick={() => setState(list.every((x, i) => x === items[i]) ? 'ok' : 'no')}>{tx('تحقق من الترتيب')}</Button>}
      {state === 'no' && <p role="status" className="mt-3 text-sm font-medium text-amber-800">{tx('الترتيب يحتاج إلى تعديل. {0} في مكانها الصحيح.', list.filter((x, i) => x === items[i]).length)}</p>}
      {state === 'ok' && <Done text={tx('أحسنت! الترتيب صحيح.')} />}
    </>
  );
}

export function ActivityPlayer({ a }: { a: Activity }) {
  return (
    <div>
      <h3 className="flex items-center gap-2 text-lg font-bold text-slate-800">{a.type === 'HANDS_ON' && <Hand className="h-5 w-5 text-brand-600" />}{a.title}</h3>
      {a.instructions && <RichText text={a.instructions} className="mb-4 mt-1 text-slate-600" />}
      {a.type === 'MATCH' && <Match items={a.items} />}
      {a.type === 'ORDER' && <Order items={a.items} />}
    </div>
  );
}

function QuestionBox({ q, n, value, onChange, result, listen }: { q: PlayQuestion; n: number; value: string; onChange: (v: string) => void; result?: { ok: boolean; answer: string; explanation: string | null }; listen?: boolean }) {
  return (
    <fieldset disabled={!!result} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <legend className="contents"><span className="flex gap-2 text-lg font-semibold leading-relaxed text-slate-800"><span className="tabular text-brand-600">{n}.</span><span dir="auto">{math(q.prompt)}</span></span></legend>
        {listen && <Listen text={`${q.prompt}\n${q.options.join('\n')}`} />}
      </div>
      {q.type === 'INPUT' ? (
        <input dir="auto" aria-label={tx('إجابتك')} className={cn(inputCls, 'max-w-xs text-lg')} value={value} maxLength={300} onChange={(e) => onChange(e.target.value)} placeholder={tx('إجابتك')} autoComplete="off" />
      ) : (
        <div className="flex flex-wrap gap-2.5">
          {q.options.map((o) => (
            <button key={o} type="button" aria-pressed={value === o} onClick={() => onChange(o)} className={cn(tile, 'min-w-20', result && o === result.answer ? 'border-emerald-400 bg-emerald-50 text-emerald-900' : value === o ? (result ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-brand-600 bg-brand-50 text-brand-800') : 'border-slate-200 bg-white text-slate-800 enabled:hover:border-brand-300')}>
              <span dir="auto">{q.type === 'TRUE_FALSE' ? tr(o) : math(o)}</span>
            </button>
          ))}
        </div>
      )}
      {result && (
        <div className={cn('mt-3 flex items-start gap-2 text-sm font-medium', result.ok ? 'text-emerald-800' : 'text-amber-900')}>
          {result.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0" /> : <X className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{result.ok ? tx('صحيح.') : <>{tx('الإجابة:')} <bdi>{q.type === 'TRUE_FALSE' ? tr(result.answer) : result.answer}</bdi>.</>} {result.explanation && <bdi>{math(result.explanation)}</bdi>}</span>
        </div>
      )}
    </fieldset>
  );
}

const norm = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[٫,]/g, '.').replace(/[\u064B-\u0652\u0640]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/** تمارين مع تصحيح فوري، لا تُحتسب */
export function Exercises({ list, listen }: { list: PlayQuestion[]; listen?: boolean }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<string[]>([]);
  return (
    <div className="space-y-3">
      {list.map((q, i) => {
        const open = shown.includes(q.id);
        const ok = norm(v[q.id] ?? '') === norm(q.answer!);
        return (
          <div key={q.id}>
            <QuestionBox q={q} n={i + 1} listen={listen} value={v[q.id] ?? ''} onChange={(x) => setV({ ...v, [q.id]: x })} result={open ? { ok, answer: q.answer!, explanation: q.explanation ?? null } : undefined} />
            <Button size="sm" variant="secondary" className="mt-2" disabled={!open && !v[q.id]} onClick={() => (open ? (setShown(shown.filter((x) => x !== q.id)), setV({ ...v, [q.id]: '' })) : setShown([...shown, q.id]))}>{open ? tx('أعد المحاولة') : tx('تحقق')}</Button>
          </div>
        );
      })}
    </div>
  );
}

/** تقييم يصححه الخادم. لا مؤقّت ولا سرعة: الوقت مفتوح */
export function Assessment<R = AttemptResult>({ questions, url, onDone, listen, submitText, canSubmit = true }: { questions: PlayQuestion[]; url: string; onDone?: (r: R) => void; listen?: boolean; submitText?: string; canSubmit?: boolean }) {
  const fb = useFeedback();
  const [v, setV] = useState<Record<string, string>>({});
  const [r, setR] = useState<R | null>(null);
  const [busy, setBusy] = useState(false);
  const left = questions.filter((q) => !v[q.id]?.trim()).length;
  const send = async () => {
    if (left && !(await fb.confirm({ title: tx('أسئلة بلا إجابة'), message: tx('بقي {0} دون إجابة. هل تريد الإرسال؟', left), confirmText: tx('إرسال') }))) return;
    setBusy(true);
    try {
      const res = await api.post<R>(url, { answers: questions.map((q) => ({ questionId: q.id, value: v[q.id] ?? '' })) });
      setR(res);
      onDone?.(res);
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  const full = r as unknown as Partial<AttemptResult> | null;
  return (
    <div className="space-y-3">
      {questions.map((q, i) => (
        <QuestionBox key={q.id} q={q} n={i + 1} listen={listen} value={v[q.id] ?? ''} onChange={(x) => setV({ ...v, [q.id]: x })} result={full?.results?.find((x) => x.questionId === q.id)} />
      ))}
      {!r && canSubmit && <Button loading={busy} onClick={send} className="min-h-12 px-8 text-base">{submitText ?? tx('أرسل إجاباتي')}</Button>}
      {!canSubmit && <p className="text-sm text-slate-500">{tx('هذه معاينة. يحل الطفل التقييم من حساب ولي أمره.')}</p>}
      {full?.results && (
        <div role="status" className={cn('rounded-2xl p-5', full.mastered ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900')}>
          <p className="text-xl font-bold">{full.mastered ? tx('أحسنت! أتقنت هذا الجزء.') : tx('خطوة جيدة. راجع الدرس وحاول من جديد متى شئت.')}</p>
          <p className="mt-1">{tx('{0} من {1} صحيحة ({2}%)', full.correct, full.total, full.percent)}{!!full.points && <> · {tx('+{0} نقطة', full.points)}</>}</p>
          {!!full.badges?.length && <p className="mt-2 font-semibold">{tx('شارة جديدة:')} {full.badges.map((b) => `${BADGES[b]?.icon} ${BADGES[b]?.name}`).join('، ')}</p>}
          {!full.mastered && <Button className="mt-4" onClick={() => { setR(null); setV({}); }}>{tx('أعد المحاولة')}</Button>}
        </div>
      )}
    </div>
  );
}
