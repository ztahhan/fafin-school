'use client';
import { tx } from '@/lib/i18n';
import { ReactNode, useState } from 'react';
import { AlertTriangle, Baby, BookOpen, CalendarDays, ClipboardCheck, Clock, CreditCard, FileText, GraduationCap, HandCoins, Layers, LayoutGrid, Receipt, School, TrendingUp, UserPlus, UserX, Users, Wallet } from 'lucide-react';
import { qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { fmtMoney } from '@/lib/money';
import { RangePicker, RANGES } from './books';
import { Card, DataState, StatCard } from './ui';

interface Kpis {
  people: { students: number; active: number; fresh: number; parents: number; teachers: number; stages: number; grades: number; sections: number };
  lessons: { planned: number; cancelled: number };
  attendance: { attended: number; absent: number; late: number; rate: number | null } | null;
  homeworkToReview: number | null;
  finance: { currency: string; activeSubscriptions: number; dueInvoices: number; overdueInvoices: number; dueMinor: number; revenueMinor: number; expensesMinor: number; netMinor: number; pendingPayroll: number } | null;
  teacherDueMinor: number | null;
}

/** مؤشرات المنصة في مدة يختارها المدير. ما لا يملك صلاحيته لا يصل من الخادم أصلاً */
export function Kpis() {
  const [range, setRange] = useState(() => { const m = RANGES().month; return { from: m[0], to: m[1] }; });
  const q = useApi<Kpis>(`/dashboard/kpis${qs(range)}`);
  const row = (title: string, cards: ReactNode) => <section aria-label={title}><h3 className="mb-2 text-sm font-bold text-ink">{title}</h3><div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards}</div></section>;
  return (
    <Card title={tx('مؤشرات المنصة')}>
      <RangePicker value={range} onChange={setRange} />
      <div className="mt-4">
        <DataState {...q}>
          {(d) => (
            <div className="space-y-5">
              {row(tx('الطلاب والصفوف'), <>
                <StatCard icon={<GraduationCap />} label={tx('كل الطلاب')} value={d.people.students} hint={tx('الفعّالون: {0}', d.people.active)} href="/admin/students" />
                <StatCard icon={<UserPlus />} label={tx('طلاب جدد في المدة')} value={d.people.fresh} color="green" href="/admin/students" />
                <StatCard icon={<Baby />} label={tx('أولياء الأمور')} value={d.people.parents} color="purple" href="/admin/parents" />
                <StatCard icon={<Users />} label={tx('المعلمون')} value={d.people.teachers} color="blue" href="/admin/teachers" />
                <StatCard icon={<Layers />} color="amber" label={tx('المراحل المفتوحة')} value={d.people.stages} href="/admin/classes" />
                <StatCard icon={<School />} color="purple" label={tx('الصفوف المفتوحة')} value={d.people.grades} href="/admin/classes" />
                <StatCard icon={<LayoutGrid />} label={tx('الشعب المفتوحة')} value={d.people.sections} href="/admin/classes" />
                {d.homeworkToReview !== null && <StatCard icon={<BookOpen />} label={tx('واجبات تنتظر التصحيح')} value={d.homeworkToReview} color={d.homeworkToReview ? 'amber' : 'green'} href="/admin/homework" />}
              </>)}
              {row(tx('الحصص والحضور في المدة'), <>
                <StatCard icon={<CalendarDays />} label={tx('الحصص')} value={d.lessons.planned} color="blue" hint={tx('الملغاة: {0}', d.lessons.cancelled)} href="/admin/timetable" />
                {d.attendance && <><StatCard icon={<ClipboardCheck />} label={tx('نسبة الحضور')} value={d.attendance.rate === null ? '—' : `${d.attendance.rate}%`} color="green" href="/admin/attendance" /><StatCard icon={<UserX />} label={tx('غياب')} value={d.attendance.absent} color={d.attendance.absent ? 'red' : 'green'} href="/admin/attendance" /><StatCard icon={<Clock />} label={tx('تأخر')} value={d.attendance.late} color="amber" href="/admin/attendance" /></>}
              </>)}
              {d.finance && row(tx('المالية في المدة'), <>
                <StatCard icon={<TrendingUp />} label={tx('الإيرادات')} value={fmtMoney(d.finance.revenueMinor, d.finance.currency)} color="green" href="/admin/finance?tab=net" />
                <StatCard icon={<Receipt />} label={tx('المصروفات')} value={fmtMoney(d.finance.expensesMinor, d.finance.currency)} color="amber" href="/admin/finance?tab=expenses" />
                <StatCard icon={<Wallet />} label={tx('صافي الربح')} value={fmtMoney(d.finance.netMinor, d.finance.currency)} color={d.finance.netMinor < 0 ? 'red' : 'green'} href="/admin/finance?tab=net" />
                {d.teacherDueMinor !== null && <StatCard icon={<HandCoins />} label={tx('مستحقات المعلمين')} value={fmtMoney(d.teacherDueMinor, d.finance.currency)} color="purple" href="/admin/payroll" />}
                <StatCard icon={<FileText />} label={tx('فواتير مستحقة')} value={d.finance.dueInvoices} hint={fmtMoney(d.finance.dueMinor, d.finance.currency)} color="amber" href="/admin/finance?tab=invoices" />
                <StatCard icon={<AlertTriangle />} label={tx('فواتير متأخرة')} value={d.finance.overdueInvoices} color={d.finance.overdueInvoices ? 'red' : 'green'} href="/admin/finance?tab=invoices" />
                <StatCard icon={<CreditCard />} label={tx('اشتراكات فعّالة')} value={d.finance.activeSubscriptions} color="blue" href="/admin/finance?tab=subs" />
              </>)}
            </div>
          )}
        </DataState>
      </div>
    </Card>
  );
}
