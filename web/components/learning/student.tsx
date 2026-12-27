'use client';
import { tr, tx } from '@/lib/i18n';
import { ReactNode, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, ClipboardCheck, Printer, SlidersHorizontal, Target, TrendingUp } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDate, HOMEWORK_STATUS, isoDate } from '@/lib/format';
import { ATTEMPT_KIND, BADGES, LEVEL_SOURCE, MASTERY, SKILLS, skillsFor, Stage, SUBJECT_ICONS } from '@/lib/learning';
import { useFeedback } from '../feedback';
import { Badge, Button, Card, DataState, Empty, Field, Input, LinkButton, Modal, Select, StatCard, Table, Tabs, Td, Textarea, Th } from '../ui';
import { Bar } from './content';

interface SubjectRow { curriculumId: string; subjectId: string; code: string; title: string; narration: string | null; level: { id: string; name: string; order: number; stageName: string } | null; levelSource: string | null; levelNote: string | null; lessons: number; mastered: number; average: number | null; hasPlacement: boolean; lastPlacementAt: string | null }
interface Overview {
  student: { id: string; fullName: string };
  age: number | null;
  stage: { name: string; level: string } | null;
  subjects: SubjectRow[];
  points: number;
  rank: string;
  nextRank: string | null;
  nextAt: number | null;
  badges: { code: string; awardedAt: string }[];
  challenge: { id: string; title: string; description: string | null; target: number; done: number; points: number; endsOn: string } | null;
  strengths: string[];
  weaknesses: string[];
  review: { lessonId: string; title: string; bestPercent: number; masteryPercent: number }[];
  attempts: { id: string; kind: string; title: string; subject: string; correct: number; total: number; percent: number; suggestedLevel: string | null; createdAt: string }[];
  skills: { id: string; skill: string; subject: string; percent: number; strengths: string | null; weaknesses: string | null; reviewPlan: string | null; createdAt: string }[];
}

/** تعلّم الطالب: ولي الأمر يفتح الدروس مع طفله، والمعلم والإدارة يحددان المستوى ويقيّمان */
export function StudentLearning({ studentId }: { studentId: string }) {
  const { me, can } = useSession();
  const parent = me.role === 'PARENT';
  const q = useApi<Overview>(`/learning/students/${studentId}`);
  const [tab, setTab] = useState('subjects');
  const [modal, setModal] = useState<{ kind: 'level' | 'skill'; s: SubjectRow } | null>(null);
  const base = `/parent/learning/${studentId}`;
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&>:first-child]:col-span-2 sm:[&>:first-child]:col-span-1">
            <StatCard label={d.stage ? tx('المرحلة العمرية') : tx('خارج الفئة العمرية 4–12، ويمكن تحديد المستوى يدوياً')} value={d.stage ? <span className="text-lg">{tr(d.stage.name)}</span> : '—'} hint={d.age != null ? tx('العمر {0}', d.age) : tx('تاريخ الميلاد غير مسجل')} icon={<TrendingUp className="h-5 w-5" />} />
            <StatCard label={tx('نقطة')} value={d.points} hint={`${tr(d.rank)}${d.nextRank ? ` · ${tx('{0} نقطة حتى «{1}»', d.nextAt! - d.points, tr(d.nextRank))}` : ''}`} icon={<span className="text-xl">⭐</span>} color="amber" />
            <StatCard label={tx('درس متقن في مستوياته')} value={d.subjects.reduce((a, s) => a + s.mastered, 0)} icon={<Target className="h-5 w-5" />} color="green" />
          </div>
          <Tabs value={tab} onChange={setTab} tabs={[{ value: 'subjects', label: tx('المواد والمستويات') }, { value: 'results', label: tx('النتائج والتقييم') }, { value: 'badges', label: tx('الشارات') }, { value: 'weekly', label: tx('التقرير الأسبوعي') }]} />

          {tab === 'subjects' && (
            <>
              {d.challenge && (
                <Card>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="font-semibold text-slate-800">{tx('تحدي الأسبوع')}: {d.challenge.title}</p>{d.challenge.description && <p className="text-sm text-slate-600">{d.challenge.description}</p>}</div>
                    <p className="text-sm text-slate-600">{tx('{0} من {1} دروس · حتى {2}', d.challenge.done, d.challenge.target, fmtDate(d.challenge.endsOn))}</p>
                  </div>
                  <div className="mt-3"><Bar value={(d.challenge.done / d.challenge.target) * 100} label={d.challenge.title} /></div>
                </Card>
              )}
              {!!d.review.length && (
                <Card title={tx('دروس نقترح مراجعتها')}>
                  <ul className="divide-y divide-slate-100">
                    {d.review.map((r) => (
                      <li key={r.lessonId} className="flex items-center justify-between gap-3 py-2">
                        <span>{r.title} <span className="text-sm text-slate-500">{tx('أفضل نتيجة {0}% من {1}%', r.bestPercent, r.masteryPercent)}</span></span>
                        {parent && <LinkButton size="sm" href={`${base}/lessons/${r.lessonId}`}>{tx('راجع')}</LinkButton>}
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {d.subjects.map((s) => (
                  <section key={s.curriculumId} className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div className="flex items-start gap-3">
                      <span className="text-2xl" aria-hidden>{SUBJECT_ICONS[s.code] ?? '📘'}</span>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-slate-800">{tr(s.title)}</h3>
                        <p className="text-sm text-slate-600">{s.level ? s.level.name : tx('لم يُحدَّد المستوى')}</p>
                        {s.levelSource && <p className="text-xs text-slate-500">{LEVEL_SOURCE[s.levelSource]}{s.levelNote && ` · ${s.levelNote}`}</p>}
                      </div>
                    </div>
                    <div className="mb-3 mt-4">
                      <Bar value={s.lessons ? (s.mastered / s.lessons) * 100 : 0} label={tr(s.title)} />
                      <p className="mt-1.5 flex justify-between gap-2 text-xs text-slate-600"><span>{s.lessons ? tx('{0} من {1} دروس متاحة', s.mastered, s.lessons) : tx('لا دروس معتمدة في هذا المستوى بعد')}</span>{s.average != null && <span>{tx('المتوسط {0}%', s.average)}</span>}</p>
                    </div>
                    <div className="mt-auto flex flex-wrap gap-2">
                      {parent && <LinkButton size="sm" variant="primary" href={s.code === 'QURAN' ? '/parent/quran' : `${base}/${s.curriculumId}`}>{s.code === 'QURAN' ? tx('أكاديمية القرآن') : tx('افتح الدروس')}</LinkButton>}
                      {parent && s.hasPlacement && <LinkButton size="sm" href={`${base}/placement/${s.curriculumId}`}>{s.lastPlacementAt ? tx('أعد تحديد المستوى') : tx('حدّد المستوى')}</LinkButton>}
                      {can('learning.assess') && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => setModal({ kind: 'level', s })}><SlidersHorizontal className="h-3.5 w-3.5" /> {tx('المستوى')}</Button>
                          <Button size="sm" variant="secondary" onClick={() => setModal({ kind: 'skill', s })}><ClipboardCheck className="h-3.5 w-3.5" /> {tx('تقييم')}</Button>
                        </>
                      )}
                    </div>
                  </section>
                ))}
              </div>
            </>
          )}
          {tab === 'results' && <Results d={d} studentId={studentId} />}
          {tab === 'badges' && (
            <Card>
              <p className="mb-4 text-sm text-slate-600">{tx('الشارات خاصة بطفلك وحده. لا ترتيب بين الأطفال، ولا نقاط على حفظ القرآن.')}</p>
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(BADGES).map(([code, b]) => {
                  const got = d.badges.find((x) => x.code === code);
                  return (
                    <li key={code} className={`flex items-center gap-3 rounded-xl border p-3 ${got ? 'border-amber-200 bg-amber-50' : 'border-slate-200 bg-slate-50'}`}>
                      <span className={`text-3xl ${got ? '' : 'opacity-30 grayscale'}`} aria-hidden>{b.icon}</span>
                      <div><p className="font-semibold text-slate-800">{b.name}</p><p className="text-xs text-slate-600">{b.hint}{got && ` · ${fmtDate(got.awardedAt)}`}</p></div>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {tab === 'weekly' && <WeeklyReport studentId={studentId} name={d.student.fullName} />}
          {modal?.kind === 'level' && <LevelModal studentId={studentId} s={modal.s} onClose={() => setModal(null)} onSaved={q.reload} />}
          {modal?.kind === 'skill' && <SkillModal studentId={studentId} s={modal.s} onClose={() => setModal(null)} onSaved={q.reload} />}
        </div>
      )}
    </DataState>
  );
}

function Results({ d, studentId }: { d: Overview; studentId: string }) {
  const h = useApi<{ id: string; subject: string; level: string; source: string; note: string | null; isCurrent: boolean; createdAt: string }[]>(`/learning/students/${studentId}/levels`);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <Card title={tx('نقاط القوة')}>{d.strengths.length ? <p>{d.strengths.map((s) => tr(s)).join('، ')}</p> : <p className="text-sm text-slate-500">{tx('تظهر بعد أن يصل متوسط المادة إلى 85%.')}</p>}</Card>
        <Card title={tx('يحتاج إلى دعم')}>{d.weaknesses.length ? <p>{d.weaknesses.map((s) => tr(s)).join('، ')}</p> : <p className="text-sm text-slate-500">{tx('لا مادة متوسطها أقل من 60%.')}</p>}</Card>
      </div>
      <Card title={tx('تقييمات المعلمين')}>
        {!d.skills.length ? <p className="text-sm text-slate-500">{tx('لا توجد تقييمات بعد')}</p> : (
          <ul className="divide-y divide-slate-100">
            {d.skills.map((s) => (
              <li key={s.id} className="py-3 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-center gap-2 font-medium">{SKILLS[s.skill]} <Badge color={s.percent >= 85 ? 'green' : s.percent < 60 ? 'amber' : 'brand'}>{s.percent}%</Badge> <span className="text-xs font-normal text-slate-500">{s.subject} · {fmtDate(s.createdAt)}</span></p>
                {s.strengths && <p className="mt-1 text-sm"><b>{tx('القوة:')}</b> {s.strengths}</p>}
                {s.weaknesses && <p className="text-sm"><b>{tx('يحتاج إلى دعم:')}</b> {s.weaknesses}</p>}
                {s.reviewPlan && <p className="text-sm"><b>{tx('خطة المراجعة:')}</b> {s.reviewPlan}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title={tx('الدروس والاختبارات')} padded={false}>
        {!d.attempts.length ? <Empty text={tx('لم يبدأ الطفل أي تقييم بعد')} /> : (
          <Table>
            <thead><tr><Th>{tx('التقييم')}</Th><Th>{tx('النوع')}</Th><Th>{tx('المادة')}</Th><Th>{tx('النتيجة')}</Th><Th>{tx('التاريخ')}</Th></tr></thead>
            <tbody>
              {d.attempts.map((a) => (
                <tr key={a.id}><Td>{a.title}{a.suggestedLevel && <div className="text-xs text-slate-500">{tx('المستوى المقترح: {0}', tr(a.suggestedLevel))}</div>}</Td><Td>{ATTEMPT_KIND[a.kind]}</Td><Td>{a.subject}</Td><Td className="tabular">{a.percent}% <span className="text-xs text-slate-500">({a.correct}/{a.total})</span></Td><Td>{fmtDate(a.createdAt)}</Td></tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      {!!h.data?.length && (
        <Card title={tx('سجل المستويات')} padded={false}>
          <Table>
            <thead><tr><Th>{tx('المادة')}</Th><Th>{tx('المستوى')}</Th><Th>{tx('المصدر')}</Th><Th>{tx('التاريخ')}</Th></tr></thead>
            <tbody>{h.data.map((r) => <tr key={r.id}><Td>{r.subject}</Td><Td>{tr(r.level)} {r.isCurrent && <Badge color="green">{tx('الحالي')}</Badge>}{r.note && <div className="text-xs text-slate-500">{r.note}</div>}</Td><Td>{LEVEL_SOURCE[r.source]}</Td><Td>{fmtDate(r.createdAt)}</Td></tr>)}</tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}

export function useStages() {
  return useApi<Stage[]>('/curriculum/stages');
}
export const levelOptions = (stages: Stage[] | null) => (stages ?? []).flatMap((s) => s.levels.map((l) => ({ value: l.id, label: `${l.name} (${tx('عمر {0}', l.age)})` })));

function LevelModal({ studentId, s, onClose, onSaved }: { studentId: string; s: SubjectRow; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const stages = useStages();
  const [levelId, setLevelId] = useState(s.level?.id ?? '');
  const [note, setNote] = useState('');
  const save = async () => {
    try {
      await api.post(`/learning/students/${studentId}/levels`, { subjectId: s.subjectId, levelId, note });
      fb.success(tx('تم حفظ المستوى'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('المستوى في {0}', tr(s.title))} footer={<Button disabled={!levelId} onClick={save}>{tx('حفظ')}</Button>}>
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{tx('المستوى لهذه المادة وحدها ولا يغيّر مستوى الطالب في غيرها. يُحفظ المستوى السابق في السجل.')}</p>
        <Field label={tx('المستوى')} required><Select value={levelId} onChange={(e) => setLevelId(e.target.value)} placeholder={tx('اختر المستوى')} options={levelOptions(stages.data)} /></Field>
        <Field label={tx('ملاحظة')}><Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function SkillModal({ studentId, s, onClose, onSaved }: { studentId: string; s: SubjectRow; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const skills = skillsFor(s.code);
  const [f, setF] = useState({ skill: skills[0], percent: '', strengths: '', weaknesses: '', reviewPlan: '' });
  const save = async () => {
    try {
      await api.post(`/learning/students/${studentId}/skills`, { ...f, percent: Number(f.percent), subjectId: s.subjectId });
      fb.success(tx('تم حفظ التقييم وإبلاغ ولي الأمر'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  const area = (k: 'strengths' | 'weaknesses' | 'reviewPlan', label: string) => <Field label={label}><Textarea rows={2} maxLength={1000} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  return (
    <Modal open onClose={onClose} title={tx('تقييم في {0}', tr(s.title))} footer={<Button disabled={f.percent === ''} onClick={save}>{tx('حفظ التقييم')}</Button>}>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tx('المهارة')} required><Select value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value })} options={skills.map((k) => ({ value: k, label: SKILLS[k] }))} /></Field>
          <Field label={tx('النتيجة من 100')} required><Input type="number" min={0} max={100} value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field>
        </div>
        {area('strengths', tx('نقاط القوة'))}
        {area('weaknesses', tx('ما يحتاج إلى دعم'))}
        {area('reviewPlan', tx('خطة المراجعة'))}
      </div>
    </Modal>
  );
}

interface Weekly {
  from: string; to: string; points: number; badges: string[];
  mastered: { title: string; subject: string; bestPercent: number }[];
  attempts: { id: string; kind: string; title: string; subject: string; percent: number }[];
  homework: { id: string; title: string; subject: string; dueDate: string; status: string }[];
  attendance: { present: number; absent: number; late: number; excused: number };
  skills: { id: string; skill: string; percent: number }[];
  quran: { memorized: { surah: string; fromAyah: number; toAyah: number }[]; reviews: { surah: string; mastery: number; reviewedOn: string }[]; upcoming: { surah: string; fromAyah: number; toAyah: number; nextReviewOn: string }[] };
}

function WeeklyReport({ studentId, name }: { studentId: string; name: string }) {
  const [back, setBack] = useState(0);
  const start = new Date();
  start.setDate(start.getDate() - 6 - back * 7);
  const q = useApi<Weekly>(`/learning/students/${studentId}/weekly${qs({ from: isoDate(start) })}`);
  const list = (rows: ReactNode[], empty: string) => (rows.length ? <ul className="space-y-1.5 text-sm">{rows.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="text-sm text-slate-500">{empty}</p>);
  return (
    <DataState {...q}>
      {(d) => (
        <div className="print-area space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{name} <span className="text-sm font-normal text-slate-600">{tx('من {0} إلى {1}', fmtDate(d.from), fmtDate(d.to))}</span></h2>
            <div className="no-print flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setBack(back + 1)}><ChevronRight className="h-4 w-4 ltr:-scale-x-100" /> {tx('أسبوع سابق')}</Button>
              <Button size="sm" variant="secondary" disabled={!back} onClick={() => setBack(back - 1)}>{tx('أسبوع تالٍ')} <ChevronLeft className="h-4 w-4 ltr:-scale-x-100" /></Button>
              <Button size="sm" variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" /> {tx('طباعة / PDF')}</Button>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Card title={tx('دروس أتقنها ({0})', d.mastered.length)}>{list(d.mastered.map((m) => <>{m.title} <span className="text-slate-500">— {tr(m.subject)} · {m.bestPercent}%</span></>), tx('لم يُتقن درساً جديداً هذا الأسبوع'))}{!!d.points && <p className="mt-3 text-sm font-medium">{tx('نقاط الأسبوع: {0}', d.points)}{d.badges.map((b) => ` · ${BADGES[b]?.icon} ${BADGES[b]?.name}`)}</p>}</Card>
            <Card title={tx('الاختبارات والتقييم')}>{list([...d.attempts.map((a) => <>{a.title} <span className="text-slate-500">— {ATTEMPT_KIND[a.kind]} · {a.percent}%</span></>), ...d.skills.map((s) => <>{SKILLS[s.skill]} <span className="text-slate-500">— {tx('تقييم المعلم')} · {s.percent}%</span></>)], tx('لا اختبارات هذا الأسبوع'))}</Card>
            <Card title={tx('القرآن الكريم')}>
              {list([...d.quran.memorized.map((m) => <>{tx('أتم حفظ {0} ({1}–{2})', m.surah, m.fromAyah, m.toAyah)}</>), ...d.quran.reviews.map((r) => <>{tx('راجع {0}', r.surah)} — {MASTERY[r.mastery]}</>)], tx('لا حفظ أو مراجعة مسجلة هذا الأسبوع'))}
              {!!d.quran.upcoming.length && <><p className="mt-3 text-sm font-semibold">{tx('مراجعات قادمة')}</p>{list(d.quran.upcoming.map((u) => <>{u.surah} ({u.fromAyah}–{u.toAyah}) — {fmtDate(u.nextReviewOn)}</>), '')}</>}
            </Card>
            <Card title={tx('الواجبات')}>{list(d.homework.map((h) => <>{h.title} <span className="text-slate-500">— {h.subject} · {fmtDate(h.dueDate)} · {HOMEWORK_STATUS[h.status]}</span></>), tx('لا واجبات مستحقة هذا الأسبوع'))}<p className="mt-3 text-sm text-slate-600">{tx('الحضور: {0} حاضر، {1} غائب، {2} متأخر', d.attendance.present, d.attendance.absent + d.attendance.excused, d.attendance.late)}</p></Card>
          </div>
        </div>
      )}
    </DataState>
  );
}

interface Group { active: number; average: number | null; byLevel: { id: string; name: string; count: number }[]; students: { id: string; fullName: string; level: { id: string; name: string } | null; levelSource: string | null; lessons: number; mastered: number; average: number | null; lastActivity: string | null }[] }

/** أداء شعبة في مادة، مع تصفية بحسب المستوى */
export function GroupLearning({ sectionId, curriculumId }: { sectionId: string; curriculumId: string }) {
  const { base } = useSession();
  const [level, setLevel] = useState('');
  const q = useApi<Group>(sectionId && curriculumId ? `/learning/group${qs({ sectionId, curriculumId })}` : null);
  if (!sectionId || !curriculumId) return <Empty text={tx('اختر الشعبة والمادة لعرض الطلاب حسب المستوى')} />;
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <StatCard label={tx('طالب في الشعبة')} value={d.students.length} />
            <StatCard label={tx('بدأوا التعلم')} value={d.active} />
            <StatCard label={tx('متوسط المجموعة')} value={d.average == null ? '—' : `${d.average}%`} />
          </div>
          <div className="flex flex-wrap gap-2">
            {[{ id: '', name: tx('كل المستويات'), count: d.students.length }, ...d.byLevel].map((l) => <Button key={l.id} size="sm" variant={level === l.id ? 'primary' : 'secondary'} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>{l.name} ({l.count})</Button>)}
          </div>
          <Card padded={false}>
            <Table>
              <thead><tr><Th>{tx('الطالب')}</Th><Th>{tx('المستوى')}</Th><Th>{tx('الدروس المتقنة')}</Th><Th>{tx('المتوسط')}</Th><Th>{tx('آخر نشاط')}</Th></tr></thead>
              <tbody>
                {d.students.filter((s) => !level || s.level?.id === level).map((s) => (
                  <tr key={s.id}>
                    <Td><Link href={`${base}/students/${s.id}?tab=learning`} className="font-medium text-brand-700 hover:underline">{s.fullName}</Link></Td>
                    <Td>{s.level?.name ?? '—'}{s.levelSource && <div className="text-xs text-slate-500">{LEVEL_SOURCE[s.levelSource]}</div>}</Td>
                    <Td className="tabular">{s.lessons ? `${s.mastered} / ${s.lessons}` : '—'}</Td>
                    <Td className="tabular">{s.average == null ? '—' : `${s.average}%`}</Td>
                    <Td>{s.lastActivity ? fmtDate(s.lastActivity) : '—'}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </div>
      )}
    </DataState>
  );
}
