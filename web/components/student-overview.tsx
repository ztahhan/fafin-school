'use client';
import Link from 'next/link';
import { ReactNode } from 'react';
import { tr, tx } from '@/lib/i18n';
import { ATTENDANCE_COLORS, ATTENDANCE_LABELS, fmtDate, HOMEWORK_STATUS, STAGE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { SKILLS } from '@/lib/learning';
import { useSession } from '@/lib/session';
import { StudentReports } from './lesson-reports';
import { Face, RewardArt, rewardName } from './reward-art';
import { Badge, Card, DataState, StatCard } from './ui';

interface Profile {
  level: string | null; stage: string; subjects: { id: string; name: string; teachers: string[] }[];
  attendance: { rate: number | null; total: number; present: number; late: number; absent: number; excused: number; leftEarly: number; review: number };
  mastered: { count: number; last: { title: string; subject: string; percent: number; at: string }[] }; points: number; rank: string; homework: Record<string, number>;
  skills: { skill: string; percent: number; createdAt: string; subject: string }[]; certificates: { id: string; title: string; course: string; issuedOn: string }[]; awards: { id: string; stage: string; snapshot: Face; grantedAt: string }[]; badges: number;
  exams: { id: string; title: string; subject: string; percent: number | null; passed: boolean | null; at: string }[];
}
/** الملف التعليمي الموحد: كل ما يخص الطالب وحده، بلا مقارنة بغيره */
export function StudentOverview({ studentId }: { studentId: string }) {
  const { can } = useSession(), q = useApi<Profile>(`/center/students/${studentId}`);
  const list = (rows: ReactNode[], empty: string) => (rows.length ? <ul className="space-y-2 text-sm">{rows.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="text-sm text-slate-500">{empty}</p>);
  const muted = (s: ReactNode) => <span className="text-slate-500"> · {s}</span>;
  return (
    <DataState {...q}>
      {(d) => {
        const at: [string, number][] = [['PRESENT', d.attendance.present], ['LATE', d.attendance.late], ['LEFT_EARLY', d.attendance.leftEarly], ['ABSENT', d.attendance.absent], ['EXCUSED', d.attendance.excused], ['REVIEW', d.attendance.review]];
        return (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label={tx('الحضور')} value={d.attendance.rate === null ? '—' : `${d.attendance.rate}%`} hint={tx('من {0} حصة', d.attendance.total)} /><StatCard label={tx('دروس أتقنها')} value={d.mastered.count} />
              <StatCard label={tx('النقاط')} value={d.points} hint={tr(d.rank)} /><StatCard label={tx('الشهادات')} value={d.certificates.length} />
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card title={tx('المستوى والمواد')}><p className="mb-3 text-sm">{d.level ? tr(d.level) : tx('غير مسجل في مستوى')}{muted(STAGE_LABELS[d.stage])}</p>{list(d.subjects.map((s) => <><b className="font-medium">{s.name}</b>{muted(s.teachers.join('، ') || tx('لم يُعيّن معلم'))}</>), tx('لا مواد بعد'))}</Card>
              <Card title={tx('الحضور')}><div className="flex flex-wrap gap-2">{at.filter(([, n]) => n).map(([k, n]) => <Badge key={k} color={ATTENDANCE_COLORS[k]}>{ATTENDANCE_LABELS[k]}: {n}</Badge>)}{!at.some(([, n]) => n) && <p className="text-sm text-slate-500">{tx('لا حضور مسجل')}</p>}</div><h3 className="mb-2 mt-4 text-sm font-semibold">{tx('الواجبات')}</h3><div className="flex flex-wrap gap-2">{Object.entries(d.homework).map(([k, n]) => <Badge key={k}>{HOMEWORK_STATUS[k] ?? k}: {n}</Badge>)}{!Object.keys(d.homework).length && <p className="text-sm text-slate-500">{tx('لا واجبات بعد')}</p>}</div></Card>
              <Card title={tx('آخر ما أتقنه')}>{list(d.mastered.last.map((m) => <>{m.title}{muted(`${tr(m.subject)} · ${m.percent}%`)}</>), tx('لم يُتقن درساً بعد'))}</Card>
              <Card title={tx('المهارات')}>{list(d.skills.map((s) => <>{SKILLS[s.skill]}{muted(`${s.subject} · ${s.percent}% · ${fmtDate(s.createdAt)}`)}</>), tx('لا تقييم مهارات بعد'))}</Card>
              <Card title={tx('الاختبارات')}>{list(d.exams.map((e) => <>{e.title}{muted(`${e.subject} · ${e.percent ?? 0}%`)} {e.passed && <Badge color="green">{tx('ناجح')}</Badge>}</>), tx('لا اختبارات بعد'))}</Card>
              <Card title={tx('الإنجازات')}>{d.awards.length ? <div className="flex flex-wrap gap-3">{d.awards.map((a) => <RewardArt key={a.id} {...a.snapshot} stage={a.stage} size={64} title={rewardName(a.snapshot)} />)}</div> : <p className="text-sm text-slate-500">{tx('لا إنجازات بعد')}</p>}{!!d.certificates.length && <div className="mt-4">{list(d.certificates.map((c) => <>{c.title}{muted(`${c.course} · ${fmtDate(c.issuedOn)}`)}</>), '')}</div>}</Card>
            </div>
            {can('attendance.view') && <StudentReports studentId={studentId} />}
          </div>
        );
      }}
    </DataState>
  );
}
