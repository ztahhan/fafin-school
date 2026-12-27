'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Circle, Clock3 } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { AttemptResult, DIFFICULTY, PlayQuestion, QURAN_TRACKS, SUBJECT_ICONS } from '@/lib/learning';
import { Badge, Card, DataState, Empty, Field, LinkButton, PageHeader, Select } from '../ui';
import { LessonData, LessonView } from './lesson-view';
import { Assessment } from './play';

interface Path {
  curriculum: { id: string; title: string; code: string; narration: string | null };
  levels: { id: string; name: string; stageName: string }[];
  level: { id: string; name: string };
  studentLevelId: string | null;
  units: { id: string; title: string; description: string | null; termNo: number; track: string | null; lessons: { id: string; title: string; summary: string | null; ready: boolean; difficulty: string; durationMinutes: number; bestPercent: number | null; attempts: number; mastered: boolean }[]; quizzes: { id: string; title: string; questions: number; bestPercent: number | null; passPercent: number }[] }[];
}
const home = (code: string) => (code === 'QURAN' ? '/parent/quran' : '/parent/learning');

export function SubjectPath({ sid, cid }: { sid: string; cid: string }) {
  const [levelId, setLevel] = useState('');
  const q = useApi<Path>(`/learning/students/${sid}/curricula/${cid}${qs({ levelId })}`);
  const base = `/parent/learning/${sid}`;
  return (
    <DataState {...q}>
      {(d) => (
        <div>
          <PageHeader back={home(d.curriculum.code)} title={`${SUBJECT_ICONS[d.curriculum.code] ?? '📘'} ${tr(d.curriculum.title)}`} subtitle={d.level.id === d.studentLevelId ? tx('مستوى طفلك: {0}', d.level.name) : tx('تتصفح مستوى آخر: {0}', d.level.name)} />
          <Field label={tx('المستوى')} className="mb-4 max-w-sm"><Select value={d.level.id} onChange={(e) => setLevel(e.target.value)} options={d.levels.map((l) => ({ value: l.id, label: `${l.name}${l.id === d.studentLevelId ? ` — ${tx('مستوى طفلك')}` : ''}` }))} /></Field>
          <div className="space-y-4">
            {!d.units.length && <Empty text={tx('لا وحدات في هذا المستوى بعد')} />}
            {d.units.map((u) => (
              <Card key={u.id} title={<span className="flex flex-wrap items-center gap-2">{u.title} <Badge>{u.track ? QURAN_TRACKS[u.track] : tx('الفصل {0}', u.termNo)}</Badge></span>}>
                {u.description && <p className="mb-2 text-sm text-slate-600">{u.description}</p>}
                <ul className="divide-y divide-slate-100">
                  {u.lessons.map((l) => (
                    <li key={l.id} className="flex items-center gap-3 py-3">
                      {l.mastered ? <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-label={tx('متقن')} /> : l.ready ? <Circle className="h-6 w-6 shrink-0 text-brand-400" aria-hidden /> : <Clock3 className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />}
                      <div className="min-w-0 flex-1">
                        {l.ready ? <Link href={`${base}/lessons/${l.id}`} className="font-semibold text-brand-700 hover:underline">{l.title}</Link> : <span className="text-slate-600">{l.title}</span>}
                        <p className="text-xs text-slate-600">{l.ready ? `${DIFFICULTY[l.difficulty]} · ${tx('{0} دقيقة', l.durationMinutes)}${l.attempts ? ` · ${tx('أفضل نتيجة {0}%', l.bestPercent)}` : ''}` : tx('قيد الإعداد')}</p>
                      </div>
                      {l.ready && <LinkButton size="sm" variant={l.mastered ? 'secondary' : 'primary'} href={`${base}/lessons/${l.id}`}>{l.mastered ? tx('راجع') : l.attempts ? tx('أكمل') : tx('ابدأ')}</LinkButton>}
                    </li>
                  ))}
                  {u.quizzes.map((z) => (
                    <li key={z.id} className="flex items-center gap-3 py-3">
                      <span className="w-6 text-center text-xl" aria-hidden>📝</span>
                      <div className="flex-1"><p className="font-semibold">{z.title}</p><p className="text-xs text-slate-600">{tx('{0} أسئلة، بلا وقت محدد', z.questions)}{z.bestPercent != null && ` · ${tx('أفضل نتيجة {0}%', z.bestPercent)}`}</p></div>
                      <LinkButton size="sm" href={`${base}/quizzes/${z.id}`}>{z.bestPercent == null ? tx('ابدأ') : tx('أعد')}</LinkButton>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        </div>
      )}
    </DataState>
  );
}

interface OpenLesson extends LessonData { id: string; unit: { title: string }; level: { name: string; age: number }; curriculum: { id: string; title: string; code: string }; progress: { bestPercent: number; attempts: number; mastered: boolean } | null; next: { id: string; title: string } | null }

export function LessonPage({ sid, id }: { sid: string; id: string }) {
  const q = useApi<OpenLesson>(`/learning/students/${sid}/lessons/${id}`);
  const [done, setDone] = useState(false);
  return (
    <DataState {...q}>
      {(l) => (
        <div>
          <PageHeader back={`/parent/learning/${sid}/${l.curriculum.id}`} title={l.title} subtitle={<span className="flex flex-wrap items-center gap-2">{l.level.name} · {l.unit.title} {l.progress?.mastered && <Badge color="green">{tx('متقن')}</Badge>}</span>} />
          <LessonView
            key={l.id}
            l={l}
            quran={l.curriculum.code === 'QURAN'}
            age={l.level.age}
            attemptUrl={`/learning/students/${sid}/lessons/${l.id}/attempt`}
            onDone={(r) => setDone(r.mastered)}
            footer={l.next && (done || l.progress?.mastered) ? <LinkButton variant="primary" className="min-h-12 w-full text-base" href={`/parent/learning/${sid}/lessons/${l.next.id}`}>{tx('الدرس التالي: {0}', l.next.title)}</LinkButton> : undefined}
          />
        </div>
      )}
    </DataState>
  );
}

interface OpenQuiz { id: string; title: string; curriculumId: string; code: string; questions: PlayQuestion[] }

export function QuizPage({ sid, id }: { sid: string; id: string }) {
  const q = useApi<OpenQuiz>(`/learning/students/${sid}/quizzes/${id}`);
  return (
    <DataState {...q}>
      {(z) => (
        <div className="mx-auto max-w-3xl">
          <PageHeader back={`/parent/learning/${sid}/${z.curriculumId}`} title={z.title} subtitle={tx('لا وقت محدد. فكّر بهدوء، ويمكنك الإعادة متى شئت.')} />
          <Assessment<AttemptResult> questions={z.questions} url={`/learning/students/${sid}/quizzes/${z.id}/attempt`} />
        </div>
      )}
    </DataState>
  );
}

interface PlacementResult { correct: number; total: number; percent: number; suggestedLevel: { name: string; stageName: string }; applied: boolean }

export function PlacementPage({ sid, id }: { sid: string; id: string }) {
  const q = useApi<OpenQuiz>(`/learning/students/${sid}/placement/${id}`);
  const [r, setR] = useState<PlacementResult | null>(null);
  return (
    <DataState {...q}>
      {(z) => (
        <div className="mx-auto max-w-3xl">
          <PageHeader back="/parent/learning" title={z.title} subtitle={tx('الأسئلة تتدرج في الصعوبة، ومن الطبيعي ألا يعرف طفلك بعضها. لا تساعده في الإجابة حتى نعرف مستواه الحقيقي.')} />
          {r ? (
            <Card>
              <p className="text-xl font-bold text-slate-800">{tx('المستوى المناسب الآن: {0}', r.suggestedLevel.name)}</p>
              <p className="mt-2 text-slate-700">{tx('{0} من {1} صحيحة ({2}%)', r.correct, r.total, r.percent)}</p>
              <p className="mt-2 text-sm text-slate-600">{r.applied ? tx('فتحنا دروس هذا المستوى في هذه المادة. مستوياته في المواد الأخرى لم تتغير.') : tx('حدد المعلم مستوى طفلك من قبل، فأرسلنا النتيجة إليه كاقتراح ولم نغيّر المستوى.')}</p>
              <LinkButton variant="primary" className="mt-4" href={`/parent/learning/${sid}/${z.curriculumId}`}>{tx('افتح الدروس')}</LinkButton>
            </Card>
          ) : (
            <Assessment<PlacementResult> questions={z.questions} url={`/learning/students/${sid}/placement/${id}/attempt`} submitText={tx('انتهينا، اعرض المستوى')} onDone={(x) => { setR(x); window.scrollTo(0, 0); }} />
          )}
        </div>
      )}
    </DataState>
  );
}
