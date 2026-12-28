'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/api';
import { fmtDate, fmtDateTime, fmtNum } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { ChildTabs } from '@/components/pickers';
import { Badge, Button, Card, DataState, Empty, LinkButton, PageHeader } from '@/components/ui';

interface Row { id: string; title: string; instructions: string | null; subject: string; durationMinutes: number; passPercent: number; opensAt: string | null; closesAt: string | null; maxAttempts: number; questions: number; activeId: string | null; canStart: boolean; attempts: { id: string; number: number; status: string; submittedAt: string | null; points: number | null; maxPoints: number; percent: number | null; passed: boolean | null }[] }

export default function ParentExamsPage() {
  const [child, setChild] = useState('');
  const q = useApi<Row[]>(child ? `/exams/student/${child}` : null);
  const router = useRouter();
  const fb = useFeedback();
  const [busy, setBusy] = useState('');
  const start = async (e: Row) => {
    if (!(await fb.confirm({ title: e.title, message: <>{tx('المدة {0} دقيقة، ولا تتوقف بعد البدء. اجلس بجانب طفلك طوال الاختبار: اقرأ له السؤال إن احتاج، ودعه يجيب وحده.', e.durationMinutes)}{e.instructions && <span className="mt-3 block whitespace-pre-line rounded-lg bg-slate-50 p-3">{e.instructions}</span>}</>, confirmText: tx('نحن جاهزان، ابدأ') }))) return;
    setBusy(e.id);
    try { router.push(`/parent/exams/${(await api.post<{ id: string }>(`/exams/${e.id}/start`, { studentId: child })).id}`); } catch (x) { fb.error(x); setBusy(''); }
  };
  return (
    <div>
      <PageHeader title={tx('الاختبارات')} subtitle={tx('يؤديها الطفل بجانبك، وتصلك النتيجة بعد التصحيح')} />
      <ChildTabs value={child} onChange={setChild} />
      <DataState {...q}>
        {(d) => !d.length ? <Card><Empty text={tx('لا اختبارات بعد')} /></Card> : (
          <div className="space-y-4">
            {d.map((e) => (
              <Card key={e.id}>
                <div className="flex flex-wrap items-start gap-4">
                  <div className="min-w-52 flex-1">
                    <h2 className="font-semibold text-slate-800">{e.title}</h2>
                    <p className="mt-0.5 text-sm text-slate-600">{[e.subject, tx('{0} سؤال', e.questions), tx('{0} دقيقة', e.durationMinutes), tx('النجاح من {0}%', e.passPercent)].join(' · ')}</p>
                    {(e.opensAt || e.closesAt) && <p className="text-xs text-slate-500">{[e.opensAt && new Date(e.opensAt) > new Date() && tx('يُفتح {0}', fmtDateTime(e.opensAt)), e.closesAt && tx('يُغلق {0}', fmtDateTime(e.closesAt))].filter(Boolean).join(' · ')}</p>}
                  </div>
                  {e.activeId ? <LinkButton href={`/parent/exams/${e.activeId}`} variant="primary">{tx('متابعة الاختبار')}</LinkButton> : e.canStart ? <Button loading={busy === e.id} onClick={() => start(e)}>{e.attempts.length ? tx('محاولة أخرى ({0} من {1})', e.attempts.length + 1, e.maxAttempts) : tx('بدء الاختبار')}</Button> : null}
                </div>
                {e.attempts.some((a) => a.status !== 'IN_PROGRESS') && (
                  <ul className="mt-3 divide-y divide-slate-100 border-t border-slate-100 text-sm">
                    {e.attempts.filter((a) => a.status !== 'IN_PROGRESS').map((a) => <li key={a.id} className="flex flex-wrap items-center gap-3 py-2"><span className="flex-1 text-slate-600">{tx('المحاولة {0}', a.number)} · {fmtDate(a.submittedAt)}</span>{a.status === 'GRADED' ? <><b className="tabular">{fmtNum(a.points)} / {a.maxPoints}</b><Badge color={a.passed ? 'green' : 'amber'}>{a.passed ? tx('ناجح') : tx('يحتاج إلى مراجعة')}</Badge><LinkButton size="sm" href={`/parent/exams/${a.id}`}>{tx('التفاصيل')}</LinkButton></> : <Badge color="blue">{tx('بانتظار التصحيح')}</Badge>}</li>)}
                  </ul>
                )}
              </Card>
            ))}
          </div>
        )}
      </DataState>
    </div>
  );
}
