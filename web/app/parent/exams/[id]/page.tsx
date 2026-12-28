'use client';
import { tx } from '@/lib/i18n';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import { api } from '@/lib/api';
import { fmtNum } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { AnswerInput, Attempt, QImage, ReplyView } from '@/components/exams';
import { useFeedback } from '@/components/feedback';
import { Badge, Button, Card, DataState, LinkButton, PageHeader } from '@/components/ui';

export default function AttemptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const q = useApi<Attempt>(`/exams/attempts/${id}`);
  return <DataState {...q}>{(a) => (a.status === 'IN_PROGRESS' ? <Take a={a} onDone={q.setData} /> : <Result a={a} />)}</DataState>;
}

function Take({ a, onDone }: { a: Attempt; onDone: (a: Attempt) => void }) {
  const fb = useFeedback();
  const [r, setR] = useState<Record<string, string[]>>(() => Object.fromEntries(a.questions.filter((q) => q.reply.length).map((q) => [q.id, q.reply])));
  // من الثواني المتبقية في الخادم، لا من ساعة الجهاز التي قد تكون خاطئة
  const [end] = useState(() => Date.now() + a.secondsLeft * 1000);
  const [left, setLeft] = useState(a.secondsLeft);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'offline'>('saved');
  const latest = useRef(r), dirty = useRef(new Set<string>()), closing = useRef(false);
  latest.current = r;
  const flush = useCallback(async () => {
    if (closing.current || !dirty.current.size) return;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSaved('saving');
    try {
      await api.put(`/exams/attempts/${a.id}`, { replies: ids.map((questionId) => ({ questionId, reply: latest.current[questionId] ?? [] })) });
      setSaved('saved');
    } catch {
      ids.forEach((x) => dirty.current.add(x)); // يعاد مع الحفظ التالي
      setSaved('offline');
    }
  }, [a.id]);
  const submit = useCallback(async () => {
    if (closing.current) return;
    closing.current = true;
    try {
      onDone(await api.post<Attempt>(`/exams/attempts/${a.id}/submit`, { replies: Object.entries(latest.current).map(([questionId, reply]) => ({ questionId, reply })) }));
    } catch (e) {
      closing.current = false;
      // سُلّمت تلقائياً في الخادم: حمّل حالتها
      const now = await api.get<Attempt>(`/exams/attempts/${a.id}`).catch(() => null);
      if (now && now.status !== 'IN_PROGRESS') onDone(now); else fb.error(e);
    }
  }, [a.id, onDone, fb]);
  const submitRef = useRef(submit);
  submitRef.current = submit;
  useEffect(() => {
    const clock = setInterval(() => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); setLeft(s); if (!s && !closing.current) submitRef.current(); }, 1000);
    const save = setInterval(flush, 8000);
    const hide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', hide);
    return () => { clearInterval(clock); clearInterval(save); document.removeEventListener('visibilitychange', hide); };
  }, [end, flush]);
  const done = a.questions.filter((q) => (r[q.id] ?? []).some((x) => x.trim())).length;
  const finish = async () => { if (await fb.confirm({ title: tx('تسليم الاختبار'), message: done < a.questions.length ? tx('بقي {0} سؤال بلا إجابة. هل تريد التسليم؟', a.questions.length - done) : tx('لا يمكن تعديل الإجابات بعد التسليم.'), confirmText: tx('تسليم') })) submit(); };
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={a.exam.title} subtitle={`${a.student.fullName} · ${a.exam.subject}`} />
      <div className="sticky top-16 z-10 mb-5 flex items-center gap-4 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <span className={`tabular flex items-center gap-2 text-lg font-bold ${left < 60 ? 'text-red-700' : 'text-slate-800'}`}><Clock className="h-5 w-5" /> <span dir="ltr">{String(Math.floor(left / 60)).padStart(2, '0')}:{String(left % 60).padStart(2, '0')}</span></span>
        <span className="text-sm text-slate-600">{tx('أُجيب {0} من {1}', done, a.questions.length)}</span>
        <span className={`ms-auto text-xs ${saved === 'offline' ? 'text-red-700' : 'text-slate-500'}`} role="status">{saved === 'saved' ? tx('محفوظ') : saved === 'saving' ? tx('جارٍ الحفظ…') : tx('لا اتصال، سنعيد المحاولة')}</span>
      </div>
      <ol className="space-y-5">
        {a.questions.map((q, i) => (
          <li key={q.id}>
            {q.part && q.part !== a.questions[i - 1]?.part && <h2 className="mb-2 text-lg font-bold text-brand-800">{q.part}</h2>}
            <Card>
              <p className="whitespace-pre-line text-lg font-medium leading-relaxed text-slate-800">{i + 1}. {q.prompt}</p>
              <QImage id={q.imageId} />
              <AnswerInput q={q} value={r[q.id] ?? []} onChange={(v) => { dirty.current.add(q.id); setR((x) => ({ ...x, [q.id]: v })); }} />
            </Card>
          </li>
        ))}
      </ol>
      <div className="mt-6"><Button onClick={finish}>{tx('تسليم الاختبار')}</Button></div>
    </div>
  );
}

function Result({ a }: { a: Attempt }) {
  const graded = a.status === 'GRADED';
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back="/parent/exams" title={a.exam.title} subtitle={`${a.student.fullName} · ${a.exam.subject}`} />
      {graded ? (
        <Card><div className="flex flex-wrap items-center gap-4"><span className="tabular text-3xl font-bold text-slate-800">{a.percent}%</span><span className="tabular text-slate-600">{fmtNum(a.points)} / {a.maxPoints}</span><Badge color={a.passed ? 'green' : 'amber'}>{a.passed ? tx('ناجح') : tx('يحتاج إلى مراجعة')}</Badge></div>{a.feedback && <p className="mt-3 whitespace-pre-line text-slate-700">{a.feedback}</p>}</Card>
      ) : <Card><p className="text-slate-700">{tx('سُلّم الاختبار. في هذا الاختبار إجابات يصححها المعلم، ويصلك إشعار عند صدور النتيجة.')}</p><div className="mt-4"><LinkButton href="/parent/exams">{tx('كل الاختبارات')}</LinkButton></div></Card>}
      {graded && <ol className="mt-5 space-y-4">{a.questions.map((q, i) => <li key={q.id}><Card><div className="flex justify-between gap-3"><p className="whitespace-pre-line font-medium text-slate-800">{i + 1}. {q.prompt}</p><b className="tabular whitespace-nowrap text-sm" dir="ltr">{fmtNum(q.earned)} / {q.points}</b></div><QImage id={q.imageId} /><ReplyView q={q} />{q.explanation && <p className="mt-1 text-sm text-slate-600">{q.explanation}</p>}{q.comment && <p className="mt-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-900">{q.comment}</p>}</Card></li>)}</ol>}
    </div>
  );
}
