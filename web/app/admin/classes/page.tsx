'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { Pencil, Plus, Settings2, Trash2, Users } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { DAY_NAMES } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from '@/components/learning/action';
import { groupLabel, useYears } from '@/components/pickers';
import { SectionEdit, SectionForm, SHIFTS } from '@/components/section-form';
import { Badge, Button, Card, DataState, LinkButton, PageHeader, Select } from '@/components/ui';

interface Level {
  id: string;
  number: number;
  name: string;
  stage: string;
  stageLabel: string;
  age: number | null;
  isOpen: boolean;
  subjects: { subjectId: string; weeklyPeriods: number; subject: { name: string } }[];
  sections: (SectionEdit & { homeroomTeacher: { user: { fullName: string } } | null; _count: { enrollments: number } })[];
}

/** المراحل وصفوفها وشعبها في السنة الدراسية */
export default function LevelsPage() {
  const { can } = useSession(), a = useAction();
  const years = useYears();
  const [yearId, setYearId] = useState('');
  const [form, setForm] = useState<{ initial?: SectionEdit; level?: Level } | null>(null);
  const activeYear = years.data?.find((y) => (yearId ? y.id === yearId : y.isCurrent));
  const q = useApi<Level[]>(`/grade-levels${qs({ yearId: activeYear?.id })}`);
  const archived = activeYear?.status === 'ARCHIVED';
  const manage = can('classes.manage') && !archived;
  const remove = async (l: Level, s: SectionEdit) => {
    if (await a.confirm({ title: tx('حذف الشعبة'), message: tx('حذف {0} من {1}؟ الشعبة التي لها طلاب أو سجلات لا تُحذف، ويمكنك إغلاق التسجيل فيها.', groupLabel(s.name), l.name), danger: true, confirmText: tx('حذف') })) a.run(() => api.del(`/sections/${s.id}`), tx('حُذفت الشعبة'), q.reload);
  };
  const card = (l: Level) => (
    <Card
      key={l.id}
      title={<span className="flex flex-wrap items-center gap-2">{l.name} {l.age != null && <Badge color="brand">{tx('عمر {0}', l.age)}</Badge>}</span>}
      actions={manage && <Button size="sm" variant="secondary" onClick={() => setForm({ level: l })}><Plus className="h-3.5 w-3.5" /> {tx('شعبة')}</Button>}
    >
      {!l.sections.length && <p className="text-sm text-slate-500">{tx('لا شعب في هذا الصف في هذه السنة')}</p>}
      <ul className="divide-y divide-slate-100">
        {l.sections.map((s) => {
          const full = s._count.enrollments >= s.capacity;
          return (
            <li key={s.id} className="flex items-start gap-2 py-3">
              <div className="min-w-0 flex-1 text-sm">
                <Link href={`/admin/classes/${s.id}`} className="font-semibold text-brand-700 hover:underline">{s.name ? groupLabel(s.name) : l.name}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" /> <bdi>{s._count.enrollments} / {s.capacity}</bdi></span>
                  {(s.shift || s.startTime) && <span>{[s.shift && SHIFTS[s.shift], s.startTime].filter(Boolean).join(' · ')}</span>}
                  {!!s.weekdays.length && <span>{s.weekdays.map((d) => DAY_NAMES[d]).join('، ')}</span>}
                  {!s.isActive ? <Badge>{tx('التسجيل مغلق')}</Badge> : full && <Badge color="amber">{tx('مكتملة')}</Badge>}
                </div>
                <div className="mt-1 text-xs text-slate-500">{tx('المشرف: {0}', s.homeroomTeacher?.user.fullName ?? tx('غير محدد'))}</div>
              </div>
              {manage && <Button size="sm" variant="ghost" onClick={() => setForm({ initial: s })} aria-label={tx('تعديل الشعبة')} title={tx('تعديل الشعبة')}><Pencil className="h-3.5 w-3.5" /></Button>}
              {manage && !s._count.enrollments && s.name && <Button size="sm" variant="ghost" className="text-red-600" onClick={() => remove(l, s)} aria-label={tx('حذف الشعبة')} title={tx('حذف الشعبة')}><Trash2 className="h-3.5 w-3.5" /></Button>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">{l.subjects.length ? l.subjects.map((x) => `${x.subject.name} ${x.weeklyPeriods}`).join(' · ') : tx('لا مواد في خطة هذا الصف')} — {tx('المجموع {0} حصة أسبوعياً', l.subjects.reduce((n, x) => n + x.weeklyPeriods, 0))}</p>
    </Card>
  );
  return (
    <div>
      <PageHeader
        title={tx('المراحل والصفوف والشعب')}
        subtitle={tx('لكل صف شعبه بأوقاتها وسعتها. الصف المفتوح يظهر في الموقع ويقبل التسجيل')}
        actions={
          <>
            <Select className="w-44" aria-label={tx('السنة الدراسية')} value={activeYear?.id ?? ''} onChange={(e) => setYearId(e.target.value)} options={(years.data ?? []).map((y) => ({ value: y.id, label: `${y.name}${y.status === 'ARCHIVED' ? tx(' (مؤرشفة)') : ''}` }))} />
            {can('curriculum.manage') && <LinkButton variant="secondary" href="/admin/curriculum?tab=stages"><Settings2 className="h-4 w-4" /> {tx('تعديل المراحل والأعمار')}</LinkButton>}
            {can('subjects.manage') && <LinkButton variant="secondary" href="/admin/subjects">{tx('خطة المواد')}</LinkButton>}
          </>
        }
      />
      {archived && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('هذه السنة مؤرشفة: البيانات متاحة للعرض فقط.')}</div>}
      <DataState {...q}>
        {(levels) => {
          const open = levels.filter((l) => l.isOpen), closed = levels.filter((l) => !l.isOpen);
          return (
            <div className="space-y-6">
              {[...new Set(open.map((l) => l.stage))].map((stage) => {
                const own = open.filter((l) => l.stage === stage);
                return <section key={stage}><h2 className="mb-3 text-lg font-bold text-slate-700">{own[0].stageLabel}</h2><div className="grid gap-4 md:grid-cols-2">{own.map(card)}</div></section>;
              })}
              {!!closed.length && <details className="rounded-xl border border-slate-200 bg-white p-4"><summary className="cursor-pointer font-semibold text-slate-700">{tx('صفوف غير مفتوحة بعد ({0})', closed.length)}</summary><p className="my-3 text-sm text-slate-600">{tx('لا تظهر في الموقع. افتحها من «تعديل المراحل والأعمار» عندما تصبح جاهزة.')}</p><div className="grid gap-4 md:grid-cols-2">{closed.map(card)}</div></details>}
            </div>
          );
        }}
      </DataState>
      {form && <SectionForm initial={form.initial} level={form.level} onClose={() => setForm(null)} onSaved={q.reload} />}
    </div>
  );
}
