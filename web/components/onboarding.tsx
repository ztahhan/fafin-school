'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { FileSignature, GraduationCap, UserCog, UserPlus } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { ADMIN_ROLE_LABELS, fmtDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useAction } from './learning/action';
import type { Catalog } from './permissions';
import { PhoneText } from './phone';
import { Applicant, TeacherForm } from './teacher-form';
import { AdminForm } from './users';
import { Badge, Button, Card, cn, DataState, Empty, LinkButton, Modal } from './ui';

/** ما بعد قبول الطلب: الحساب الذي أُنشئ منه وعقده */
export interface Hiring {
  status: string;
  account: { id: string; fullName: string; role: string; adminRole: string | null; teacherId: string | null; archived: boolean; contract: { id: string; number: string; status: string } | null } | null;
  match: { teacherId: string; fullName: string } | null;
}
export type Hired = Applicant & Hiring;
const contractUrl = (teacherId: string) => `/admin/contracts?new=${teacherId}`;

/** أزرار الطلب المقبول: حساب ثم عقد، كل خطوة تُملأ مما قبلها */
export function HireButtons({ r, onChange }: { r: Hired; onChange: () => void }) {
  const { can } = useSession(), router = useRouter(), [open, setOpen] = useState<'account' | 'contract' | null>(null);
  const contracts = can('contracts.manage');
  if (r.status !== 'ENROLLED') return null;
  const a = r.account;
  if (a) return (
    <div className="flex flex-wrap items-center gap-1.5">
      {can('users.view') ? <LinkButton size="sm" href={`/admin/users/${a.id}`}>{tx('الحساب')}</LinkButton> : a.teacherId && <LinkButton size="sm" href={`/admin/teachers/${a.teacherId}`}>{tx('ملف المعلم')}</LinkButton>}
      {a.role === 'ADMIN' && <Badge color="brand">{ADMIN_ROLE_LABELS[a.adminRole ?? 'ADMIN']}</Badge>}
      {contracts && a.teacherId && !a.archived && (a.contract
        ? <LinkButton size="sm" href={`/admin/contracts?open=${a.contract.id}`}><FileSignature className="h-3.5 w-3.5" /> {tx('العقد')} <bdi dir="ltr">{a.contract.number}</bdi></LinkButton>
        : <LinkButton size="sm" variant="primary" href={contractUrl(a.teacherId)}><FileSignature className="h-3.5 w-3.5" /> {tx('إنشاء عقد')}</LinkButton>)}
    </div>
  );
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button size="sm" onClick={() => setOpen('account')}><UserPlus className="h-3.5 w-3.5" /> {tx('إنشاء حساب')}</Button>
      {contracts && <Button size="sm" variant="secondary" onClick={() => setOpen('contract')}><FileSignature className="h-3.5 w-3.5" /> {tx('إنشاء عقد')}</Button>}
      {open && <Onboard r={r} contract={open === 'contract'} onClose={() => { setOpen(null); onChange(); }} onTeacher={(id) => { setOpen(null); if (open === 'contract') router.push(contractUrl(id)); else onChange(); }} />}
    </div>
  );
}

/** اختيار الوظيفة، ثم نموذج الحساب المناسب لها مملوءاً من الطلب */
function Onboard({ r, contract, onClose, onTeacher }: { r: Hired; contract: boolean; onClose: () => void; onTeacher: (teacherId: string) => void }) {
  const a = useAction(), { can } = useSession(), office = !contract && can('users.create') && can('admins.manage');
  const cat = useApi<Catalog>(office ? '/permissions/catalog' : null), roles = cat.data?.grantable ?? [];
  const [job, setJob] = useState<string | null>(!office && !r.match ? 'TEACHER' : null);
  if (job === 'TEACHER') return <TeacherForm from={r} onClose={onClose} onSaved={() => undefined} onCreated={onTeacher} />;
  if (job) return <AdminForm from={r} role={job} onClose={onClose} onSaved={() => undefined} />;
  const card = (value: string, title: string, text: string, Icon: typeof UserCog, tint: string) => (
    <button key={value} type="button" onClick={() => setJob(value)} className="flex items-start gap-3 rounded-2xl border-2 border-slate-200 bg-white p-4 text-start transition hover:border-brand-700 focus-visible:outline-2 focus-visible:outline-brand-600">
      <span className={cn('grid h-11 w-11 shrink-0 place-items-center rounded-xl text-ink', tint)}><Icon className="h-6 w-6" aria-hidden /></span>
      <span><b className="block text-ink">{title}</b><span className="mt-0.5 block text-xs text-slate-600">{text}</span></span>
    </button>
  );
  return (
    <Modal open size="lg" onClose={onClose} title={contract ? tx('عقد {0}', r.fullName) : tx('وظيفة {0} في المنصة', r.fullName)}>
      <div className="space-y-4">
        {r.match && (
          <div className="rounded-2xl border border-sun bg-[#fff6da] p-4 text-sm">
            <p>{tx('يوجد معلم مسجل بالهاتف أو البريد نفسه: {0}. إن كان هو صاحب الطلب فاربطه بحسابه بدل إنشاء حساب ثانٍ.', r.match.fullName)}</p>
            <Button size="sm" className="mt-3" onClick={() => a.run(() => api.post(`/applications/${r.id}/link`, { teacherId: r.match!.teacherId }), tx('رُبط الطلب بحساب المعلم'), () => onTeacher(r.match!.teacherId))}>{tx('ربط الطلب بحسابه')}</Button>
          </div>
        )}
        {contract && <p className="text-sm text-slate-700">{tx('يُوقّع العقد من حساب المعلم، فننشئ حسابه أولاً من بيانات طلبه ثم يُفتح عقده.')}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {card('TEACHER', tx('معلم'), tx('يدرّس شعبه ويسجل الحضور والواجبات. تحدد مواده وأعمار طلابه ونوع عمله.'), GraduationCap, 'bg-sun')}
          {roles.filter((x) => x !== 'SUPER').map((x) => card(x, ADMIN_ROLE_LABELS[x], ROLE_TEXT[x] ?? '', UserCog, 'bg-mint'))}
        </div>
      </div>
    </Modal>
  );
}
const ROLE_TEXT: Record<string, string> = {
  ADMIN: tx('يدير المنصة بصلاحيات واسعة.'), ACADEMIC: tx('يدير المناهج والصفوف والمعلمين والتقييم.'), FINANCIAL: tx('يدير الفواتير والمدفوعات والرواتب.'),
  SUPPORT: tx('يتابع الطلبات والرسائل ويساعد الأهل.'), HR: tx('يدير المعلمين وعقودهم وإجازاتهم.'),
};

interface Request { id: string; guardianName: string; studentName: string; phone: string; email: string | null; childAge: number | null; gradeLevel: { name: string } | null; studentId: string | null; createdAt: string }
/** المقبولون الذين لم تُنشأ حساباتهم بعد: المعلمون من طلبات الانضمام، والأهل والطلاب من طلبات التسجيل */
export function Waiting({ onChange }: { onChange: () => void }) {
  const { can } = useSession(), staff = can('teachers.manage'), kids = can('students.manage');
  const t = useApi<{ items: (Hired & { createdAt: string })[] }>(staff ? '/applications?status=ENROLLED' : null), s = useApi<{ items: Request[] }>(kids ? '/inquiries?status=ENROLLED' : null);
  const contact = (x: { phone: string; email: string | null }) => <div className="text-xs text-slate-600">{x.email && <div dir="ltr" className="text-start">{x.email}</div>}<PhoneText value={x.phone} /></div>;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {staff && <Card padded={false} title={tx('معلمون قُبلت طلباتهم')} actions={<LinkButton size="sm" href="/admin/applications">{tx('كل الطلبات')}</LinkButton>}>
        <DataState {...t}>{(d) => {
          const rows = d.items.filter((x) => !x.account);
          return !rows.length ? <Empty text={tx('لكل معلم مقبول حسابه')} /> : <ul className="divide-y divide-slate-100">{rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-44 flex-1"><b className="text-ink">{x.fullName}</b><div className="text-sm text-slate-700">{x.specialty}</div>{contact(x)}</div><HireButtons r={x} onChange={() => { t.reload(); onChange(); }} /></li>)}</ul>;
        }}</DataState>
      </Card>}
      {kids && <Card padded={false} title={tx('طلاب قُبل تسجيلهم')} actions={<LinkButton size="sm" href="/admin/inquiries">{tx('كل الطلبات')}</LinkButton>}>
        <DataState {...s}>{(d) => {
          const rows = d.items.filter((x) => !x.studentId);
          return !rows.length ? <Empty text={tx('لكل طالب مقبول ملفه وحساب ولي أمره')} /> : <ul className="divide-y divide-slate-100">{rows.map((x) => <li key={x.id} className="flex flex-wrap items-center gap-3 p-4"><div className="min-w-44 flex-1"><b className="text-ink">{x.studentName}</b><div className="text-sm text-slate-700">{tx('ولي الأمر')}: {x.guardianName}</div><div className="text-xs text-slate-600">{[x.gradeLevel?.name, x.childAge && tx('عمر {0}', x.childAge), fmtDate(x.createdAt)].filter(Boolean).join(' · ')}</div>{contact(x)}</div><LinkButton size="sm" variant="primary" href={`/admin/register?inquiry=${x.id}`}><UserPlus className="h-3.5 w-3.5" /> {tx('ملف الطالب وحساب ولي أمره')}</LinkButton></li>)}</ul>;
        }}</DataState>
      </Card>}
    </div>
  );
}
