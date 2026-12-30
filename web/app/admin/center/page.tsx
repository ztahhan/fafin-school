'use client';
import { AlertTriangle, FileDown } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { downloadCsv } from '@/components/charts';
import { rewardName } from '@/components/reward-art';
import { Button, Card, DataState, Empty, PageHeader, StatCard } from '@/components/ui';

type Nums = Record<string, number>;
interface Summary { lessons: Nums | null; education: Nums | null; finance: Nums | null; rewards: (Nums & { top: { id: string; nameAr: string; nameEn: string; count: number }[] }) | null }
type Item = [key: string, label: string, href: string, warn?: boolean];
const LAST = tx('آخر 30 يوماً');
const SECTIONS: { key: 'lessons' | 'education' | 'finance' | 'rewards'; title: string; items: Item[] }[] = [
  { key: 'lessons', title: tx('الحصص'), items: [
    ['today', tx('حصص اليوم'), '/admin/timetable'], ['live', tx('جارية الآن'), '/admin/timetable'], ['week', tx('خلال أسبوع'), '/admin/timetable'], ['cancelled', `${tx('ملغاة')} · ${LAST}`, '/admin/timetable'],
    ['replacements', tx('تنتظر بديلاً'), '/admin/timetable?view=replacements', true], ['leaves', tx('طلبات غياب المعلمين'), '/admin/timetable?view=leaves', true], ['zoomErrors', tx('حصص تعذر إنشاء اجتماعها'), '/admin/zoom?tab=meetings&state=FAILED', true], ['noAttendance', tx('بلا حضور مسجل هذا الأسبوع'), '/admin/attendance', true], ['noReport', tx('بلا تقرير هذا الأسبوع'), '/admin/timetable', true], ['unavailable', tx('معلمون لم يحددوا أوقاتهم'), '/admin/timetable?view=times', true],
  ] },
  { key: 'education', title: tx('التعليم'), items: [['reports', `${tx('تقارير حصص منشورة')} · ${LAST}`, '/admin/timetable'], ['mastered', `${tx('دروس أتقنها الطلاب')} · ${LAST}`, '/admin/learning'], ['exams', `${tx('اختبارات صُححت')} · ${LAST}`, '/admin/exams'], ['certificates', `${tx('شهادات صدرت')} · ${LAST}`, '/admin/certificates'], ['corrections', `${tx('تصحيحات الحضور')} · ${LAST}`, '/admin/attendance'], ['review', tx('حضور يحتاج إلى مراجعة'), '/admin/attendance', true]] },
  { key: 'finance', title: tx('رصيد الحصص'), items: [['subscriptions', tx('اشتراكات فعّالة'), '/admin/finance'], ['balance', tx('حصص متاحة لدى الطلاب'), '/admin/finance'], ['reserved', tx('حصص محجوزة'), '/admin/finance'], ['consumed', `${tx('حصص حُسمت')} · ${LAST}`, '/admin/finance'], ['decisions', tx('قرارات رصيد تنتظرك'), '/admin/finance?tab=credits', true]] },
  { key: 'rewards', title: tx('المكافآت'), items: [['granted', `${tx('إنجازات مُنحت')} · ${LAST}`, '/admin/rewards?tab=awards'], ['pending', tx('تنتظر الاعتماد'), '/admin/rewards?tab=awards', true], ['active', tx('إنجازات فعّالة'), '/admin/rewards']] },
];

export default function ControlCenter() {
  const q = useApi<Summary>('/center/summary'), { can } = useSession();
  const shown = (d: Summary) => SECTIONS.filter((s) => d[s.key]);
  return (
    <div className="space-y-5">
      <PageHeader title={tx('مركز التحكم')} subtitle={tx('أرقام اليوم، وما ينتظر قراراً. اضغط على الرقم لفتح صفحته.')}
        actions={q.data && can('reports.export') && <Button variant="secondary" onClick={() => downloadCsv(`harf-center-${isoDate()}`, [[tx('القسم'), tx('المؤشر'), tx('العدد')], ...shown(q.data!).flatMap((s) => s.items.map(([k, l]) => [s.title, l, (q.data![s.key] as Nums)[k]]))])}><FileDown className="h-4 w-4" /> {tx('تصدير')}</Button>} />
      <DataState {...q}>
        {(d) => !shown(d).length ? <Empty text={tx('لا أقسام متاحة لصلاحياتك')} /> : <>{shown(d).map((s) => (
          <section key={s.key} aria-label={s.title}>
            <h2 className="mb-2 font-semibold text-slate-800">{s.title}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-5">{s.items.map(([k, label, href, warn]) => { const n = (d[s.key] as Nums)[k]; return <StatCard key={k} href={href} label={label} value={n} {...(warn && n ? { color: 'amber' as const, icon: <AlertTriangle className="h-5 w-5" /> } : {})} />; })}</div>
          </section>
        ))}{!!d.rewards?.top.length && <Card title={tx('أكثر الإنجازات منحاً')}><ul className="space-y-1.5 text-sm">{d.rewards.top.map((t) => <li key={t.id} className="flex justify-between"><span>{rewardName(t)}</span><b className="tabular">{t.count}</b></li>)}</ul></Card>}</>}
      </DataState>
    </div>
  );
}
