'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Baby, Download, GraduationCap, Mail, Plus, ShieldAlert, ShieldCheck, UserX, Users } from 'lucide-react';
import { tx } from '@/lib/i18n';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { ACCOUNT_STATUS, ADMIN_ROLE_LABELS, AUDIT_ACTIONS, fmtDate, fmtDateTime, ROLE_LABELS, STUDENT_STATUS } from '@/lib/format';
import { useAction } from './learning/action';
import { downloadCsv } from './charts';
import { CredentialsModal } from './credentials';
import { Catalog } from './permissions';
import { PhoneInput, PhoneText } from './phone';
import { StudentForm } from './student-form';
import { Applicant, TeacherForm } from './teacher-form';
import { Waiting } from './onboarding';
import { GuardianForm } from './guardian-form';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, inputCls, LinkButton, Modal, PageHeader, Pagination, SearchInput, Select, StatCard, Table, Tabs, Td, Th } from './ui';

export interface UserRow {
  id: string; username: string; fullName: string; role: string; adminRole: string | null; phone: string | null; email: string | null; isActive: boolean; mustChangePassword: boolean; pendingInvite: boolean;
  status: string; locked: boolean; emailVerifiedAt: string | null; language: string | null; suspendReason: string | null; suspendedAt: string | null; closedAt: string | null;
  teacherId: string | null; guardianId: string | null; lastLoginAt: string | null; createdAt: string;
}
interface Summary {
  admins: number | null; teachers: number | null; parents: number | null; students: number | null; invitedTeachers: number | null; invited: number; suspended: number; locked: number;
  recent: UserRow[]; activity: { id: string; action: string; createdAt: string; user: { fullName: string } | null }[] | null; hasSuper: boolean;
}
export type Sent = { sent: boolean; message: string } | null;
type Paged<T> = { items: T[]; total: number; page: number; pageSize: number };

export const LANGUAGE_OPTIONS = [{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }];
export function StatusBadge({ u }: { u: Pick<UserRow, 'status' | 'locked' | 'mustChangePassword' | 'pendingInvite'> }) {
  const s = ACCOUNT_STATUS[u.status];
  return <span className="inline-flex flex-wrap gap-1"><Badge color={s?.color}>{s?.label ?? u.status}</Badge>{u.locked && <Badge color="red">{tx('مقفل مؤقتاً')}</Badge>}{u.mustChangePassword && !u.pendingInvite && <Badge color="amber">{tx('كلمة مرور مؤقتة')}</Badge>}</span>;
}
export const roleName = (u: { role: string; adminRole?: string | null }) => (u.role === 'ADMIN' ? ADMIN_ROLE_LABELS[u.adminRole ?? 'ADMIN'] : u.role === 'TEACHER' ? tx('معلم') : ROLE_LABELS[u.role]);

type Tab = 'ADMIN' | 'TEACHER' | 'PARENT' | 'STUDENT' | 'INVITES' | 'WAITING';
export function UsersPage() {
  const { can } = useSession();
  const s = useApi<Summary>('/users/summary');
  const tabs = ([['ADMIN', tx('المدراء'), can('admins.manage')], ['TEACHER', tx('المعلمون'), can('teachers.view')], ['PARENT', tx('أولياء الأمور'), can('guardians.view')], ['STUDENT', tx('الطلاب'), can('students.view')], ['WAITING', tx('مقبولون بلا حساب'), can('teachers.manage') || can('students.manage')], ['INVITES', tx('الدعوات'), true]] as [Tab, string, boolean][]).filter((t) => t[2]);
  const [tab, setTab] = useState<Tab>(() => { const t = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab'); return tabs.find((x) => x[0] === t)?.[0] ?? tabs[0][0]; });
  const d = s.data, n = (v: number | null | undefined) => v ?? '—';
  return (
    <div>
      <PageHeader title={tx('المستخدمون')} subtitle={tx('كل حسابات المنصة في مكان واحد: إنشاء، دعوة، إيقاف، واستعادة دخول')} />
      {d && !d.hasSuper && <p className="mb-4 flex gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900"><ShieldAlert className="h-5 w-5 shrink-0" />{tx('لم يُعيَّن مدير أعلى بعد. يعيّنه مالك المنصة من إعدادات الخادم، وحتى ذلك الحين لا يستطيع أحد تغيير الصلاحيات الحرجة.')}</p>}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {d?.admins != null && <StatCard label={tx('مدراء فعّالون')} value={n(d.admins)} icon={<ShieldCheck className="h-5 w-5" />} color="purple" />}
        {d?.teachers != null && <StatCard label={tx('معلمون فعّالون')} value={n(d.teachers)} icon={<Users className="h-5 w-5" />} color="blue" />}
        {d?.parents != null && <StatCard label={tx('أولياء أمور فعّالون')} value={n(d.parents)} icon={<Baby className="h-5 w-5" />} />}
        {d?.students != null && <StatCard label={tx('طلاب مسجلون')} value={n(d.students)} icon={<GraduationCap className="h-5 w-5" />} color="green" />}
        {d?.invitedTeachers != null && <StatCard label={tx('معلمون لم يقبلوا الدعوة')} value={n(d.invitedTeachers)} icon={<Mail className="h-5 w-5" />} color="amber" />}
        {d && <StatCard label={tx('حسابات موقوفة')} value={d.suspended} icon={<UserX className="h-5 w-5" />} color="red" />}
      </div>
      <Tabs tabs={tabs.map(([value, label]) => ({ value, label }))} value={tab} onChange={(v) => setTab(v as Tab)} />
      {tab === 'WAITING' ? <Waiting onChange={s.reload} /> : tab === 'INVITES' ? <Invitations onChange={s.reload} /> : tab === 'STUDENT' ? <Students onChange={s.reload} /> : <Accounts key={tab} role={tab} onChange={s.reload} />}
      {d && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <Card title={tx('أحدث الحسابات')}>
            <ul className="divide-y divide-slate-100">{d.recent.map((u) => <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span><Link href={`/admin/users/${u.id}`} className="font-medium text-brand-700 hover:underline">{u.fullName}</Link> <span className="text-slate-500">· {roleName(u)}</span></span><span className="text-xs text-slate-500">{fmtDate(u.createdAt)}</span></li>)}</ul>
          </Card>
          {d.activity && (
            <Card title={tx('آخر أعمال الإدارة')} actions={<LinkButton size="sm" href="/admin/audit">{tx('السجل الكامل')}</LinkButton>}>
              <ul className="divide-y divide-slate-100">{d.activity.map((l) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{AUDIT_ACTIONS[l.action] ?? l.action} <span className="text-slate-500">· {l.user?.fullName}</span></span><span className="text-xs text-slate-500">{fmtDateTime(l.createdAt)}</span></li>)}</ul>
            </Card>
          )}
        </div>
      )}
    </div>
  );
}

function Accounts({ role, onChange }: { role: 'ADMIN' | 'TEACHER' | 'PARENT'; onChange: () => void }) {
  const { me, can } = useSession(), a = useAction();
  const [f, setF] = useState({ search: '', status: '', adminRole: '', from: '', to: '', sort: 'created' }), [page, setPage] = useState(1), [creating, setCreating] = useState(false);
  const search = useDebounced(f.search), filter = { role, ...f, search };
  const q = useApi<Paged<UserRow>>(`/users${qs({ ...filter, page, pageSize: 25 })}`);
  const set = (v: Partial<typeof f>) => { setF({ ...f, ...v }); setPage(1); };
  const saved = () => { q.reload(); onChange(); };
  const mayCreate = role === 'ADMIN' ? can('users.create') && can('admins.manage') : role === 'TEACHER' ? can('teachers.manage') : can('guardians.manage');
  const exportCsv = () => a.run(async () => {
    const rows = await api.get<(UserRow & { status: string })[]>(`/users/export${qs(filter)}`);
    downloadCsv(`harf-users-${role.toLowerCase()}`, [[tx('الاسم'), tx('اسم المستخدم'), tx('نوع الحساب'), tx('البريد الإلكتروني'), tx('الهاتف'), tx('الحالة'), tx('تاريخ التسجيل'), tx('آخر دخول')], ...rows.map((r) => [r.fullName, r.username, roleName(r), r.email, r.phone, ACCOUNT_STATUS[r.status]?.label, r.createdAt.slice(0, 10), r.lastLoginAt?.slice(0, 16).replace('T', ' ')])]);
  }, tx('نُزّل الملف'));
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-end gap-2 border-b border-slate-100 p-3">
        <SearchInput value={f.search} onChange={(v) => set({ search: v })} placeholder={tx('الاسم أو اسم المستخدم أو البريد أو الهاتف…')} className="w-full sm:w-72" />
        <Select aria-label={tx('الحالة')} className="!w-44" value={f.status} onChange={(e) => set({ status: e.target.value })} placeholder={tx('كل الحالات')} options={Object.entries(ACCOUNT_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
        {role === 'ADMIN' && <Select aria-label={tx('نوع الحساب')} className="!w-44" value={f.adminRole} onChange={(e) => set({ adminRole: e.target.value })} placeholder={tx('كل الأنواع')} options={Object.entries(ADMIN_ROLE_LABELS).map(([value, label]) => ({ value, label }))} />}
        <Field label={tx('سُجّل من')}><Input type="date" className="!w-40" value={f.from} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label={tx('إلى')}><Input type="date" className="!w-40" value={f.to} onChange={(e) => set({ to: e.target.value })} /></Field>
        <Select aria-label={tx('الترتيب')} className="!w-40" value={f.sort} onChange={(e) => set({ sort: e.target.value })} options={[{ value: 'created', label: tx('الأحدث تسجيلاً') }, { value: 'login', label: tx('آخر دخول') }, { value: 'name', label: tx('الاسم') }]} />
        <div className="ms-auto flex gap-2">
          {can('reports.export') && <Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> {tx('تصدير')}</Button>}
          {mayCreate && <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> {role === 'ADMIN' ? tx('حساب إداري جديد') : role === 'TEACHER' ? tx('معلم جديد') : tx('ولي أمر جديد')}</Button>}
        </div>
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('الاسم')}</Th>{role === 'ADMIN' && <Th>{tx('نوع الحساب')}</Th>}<Th>{tx('التواصل')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('تاريخ التسجيل')}</Th><Th>{tx('آخر دخول')}</Th></tr></thead>
              <tbody>
                {d.items.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <Td><Link href={`/admin/users/${u.id}`} className="font-medium text-brand-700 hover:underline">{u.fullName}</Link>{u.id === me.id && <span className="ms-1 text-xs text-slate-500">{tx('(أنت)')}</span>}<div className="text-xs text-slate-500"><bdi dir="ltr">{u.username}</bdi></div></Td>
                    {role === 'ADMIN' && <Td><Badge color={u.adminRole === 'SUPER' ? 'purple' : 'brand'}>{roleName(u)}</Badge></Td>}
                    <Td className="text-xs text-slate-600"><div dir="ltr" className="text-start">{u.email ?? '—'}</div>{u.phone && <PhoneText value={u.phone} />}</Td>
                    <Td><StatusBadge u={u} /></Td>
                    <Td className="text-xs text-slate-600">{fmtDate(u.createdAt)}</Td>
                    <Td className="text-xs text-slate-600">{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : tx('لم يدخل بعد')}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
          </>
        )}
      </DataState>
      {creating && (role === 'ADMIN' ? <AdminForm onClose={() => setCreating(false)} onSaved={saved} /> : role === 'TEACHER' ? <TeacherForm onClose={() => setCreating(false)} onSaved={saved} /> : <GuardianForm onClose={() => setCreating(false)} onSaved={saved} />)}
    </Card>
  );
}

interface StudentRow { id: string; studentNumber: string; fullName: string; status: string; createdAt: string; section: { gradeLevel: { name: string } } | null; guardians: { guardian: { user: { fullName: string } } }[] }
function Students({ onChange }: { onChange: () => void }) {
  const { can } = useSession();
  const [search, setSearch] = useState(''), ds = useDebounced(search), [status, setStatus] = useState(''), [page, setPage] = useState(1), [creating, setCreating] = useState(false);
  const q = useApi<Paged<StudentRow>>(`/students${qs({ search: ds, status, page, pageSize: 25 })}`);
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('بحث بالاسم أو الرقم…')} className="w-full sm:w-72" />
        <Select aria-label={tx('الحالة')} className="!w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={Object.entries(STUDENT_STATUS).map(([value, label]) => ({ value, label }))} />
        <span className="text-xs text-slate-500">{tx('لا يدخل الطالب بحساب خاص؛ يتابع من حساب ولي أمره.')}</span>
        {can('students.manage') && <Button className="ms-auto" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> {tx('طالب جديد')}</Button>}
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('الاسم')}</Th><Th>{tx('الصف')}</Th><Th>{tx('أولياء الأمور')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('تاريخ التسجيل')}</Th></tr></thead>
              <tbody>{d.items.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td><Link href={`/admin/students/${s.id}`} className="font-medium text-brand-700 hover:underline">{s.fullName}</Link><div className="text-xs text-slate-500">{s.studentNumber}</div></Td>
                  <Td>{s.section?.gradeLevel.name ?? <Badge color="amber">{tx('غير مسجل')}</Badge>}</Td>
                  <Td>{s.guardians.map((g) => g.guardian.user.fullName).join(tx('، ')) || '—'}</Td>
                  <Td><Badge color={s.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[s.status]}</Badge></Td>
                  <Td className="text-xs text-slate-600">{fmtDate(s.createdAt)}</Td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
          </>
        )}
      </DataState>
      {creating && <StudentForm onClose={() => setCreating(false)} onSaved={() => { q.reload(); onChange(); }} />}
    </Card>
  );
}

const INVITE_STATUS: Record<string, { label: string; color: 'amber' | 'green' | 'gray' | 'red' }> = { PENDING: { label: tx('بانتظار القبول'), color: 'amber' }, ACCEPTED: { label: tx('قُبلت'), color: 'green' }, EXPIRED: { label: tx('انتهت مدتها'), color: 'red' }, REVOKED: { label: tx('أُلغيت'), color: 'gray' } };
interface Invite { id: string; userId: string; email: string; expiresAt: string; createdAt: string; error: string | null; createdBy: string | null; status: string; user: { fullName: string; role: string; adminRole: string | null; pendingInvite: boolean } }
function Invitations({ onChange }: { onChange: () => void }) {
  const { can } = useSession(), a = useAction();
  const [status, setStatus] = useState('PENDING'), [page, setPage] = useState(1);
  const q = useApi<Paged<Invite>>(`/users/invitations${qs({ status, page })}`);
  const after = () => { q.reload(); onChange(); };
  return (
    <Card padded={false}>
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
        <Select aria-label={tx('الحالة')} className="!w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} placeholder={tx('كل الدعوات')} options={Object.entries(INVITE_STATUS).map(([value, s]) => ({ value, label: s.label }))} />
        <span className="text-xs text-slate-500">{tx('تعمل الدعوة مرة واحدة خلال سبعة أيام، وإعادة الإرسال تبطل الرابط السابق.')}</span>
      </div>
      <DataState {...q} empty={(d) => !d.items.length}>
        {(d) => (
          <>
            <Table>
              <thead><tr><Th>{tx('صاحب الحساب')}</Th><Th>{tx('البريد الإلكتروني')}</Th><Th>{tx('الحالة')}</Th><Th>{tx('أُرسلت')}</Th><Th>{tx('تنتهي')}</Th><Th>{tx('أرسلها')}</Th><Th /></tr></thead>
              <tbody>{d.items.map((i) => (
                <tr key={i.id}>
                  <Td><Link href={`/admin/users/${i.userId}`} className="font-medium text-brand-700 hover:underline">{i.user.fullName}</Link><div className="text-xs text-slate-500">{roleName(i.user)}</div></Td>
                  <Td><bdi dir="ltr">{i.email}</bdi></Td>
                  <Td><Badge color={INVITE_STATUS[i.status].color}>{INVITE_STATUS[i.status].label}</Badge>{i.error && <div className="mt-1 text-xs text-red-700">{tx('لم يصل البريد')}</div>}</Td>
                  <Td className="text-xs">{fmtDateTime(i.createdAt)}</Td><Td className="text-xs">{fmtDateTime(i.expiresAt)}</Td><Td className="text-xs">{i.createdBy ?? '—'}</Td>
                  <Td>{can('users.create') && i.user.pendingInvite && (i.status === 'PENDING' || i.status === 'EXPIRED') && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="secondary" onClick={() => a.run(async () => { const r = await api.post<{ sent: boolean; message: string }>(`/users/${i.userId}/invite`); if (!r.sent) throw new Error(r.message); }, tx('أُرسلت الدعوة'), after)}>{tx('إعادة الإرسال')}</Button>
                      {i.status === 'PENDING' && <Button size="sm" variant="ghost" className="text-red-700" onClick={async () => { if (await a.confirm({ title: tx('إلغاء الدعوة'), message: tx('يتوقف رابط الدعوة المرسل إلى {0}.', i.user.fullName), danger: true, confirmText: tx('إلغاء الدعوة') })) a.run(() => api.post(`/users/${i.userId}/invite/revoke`), tx('أُلغيت الدعوة'), after); }}>{tx('إلغاء الدعوة')}</Button>}
                    </div>
                  )}</Td>
                </tr>
              ))}</tbody>
            </Table>
            <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
          </>
        )}
      </DataState>
    </Card>
  );
}

/** اختيار طريقة أول دخول: دعوة بالبريد أو كلمة مؤقتة يسلّمها المدير */
export function FirstLogin({ invite, onChange }: { invite: boolean; onChange: (v: boolean) => void }) {
  return <div className="rounded-lg bg-slate-50 p-3 sm:col-span-2"><Checkbox label={tx('إرسال دعوة إلى بريده ليختار كلمة مروره بنفسه')} checked={invite} onChange={onChange} /><p className="mt-1 text-xs text-slate-500">{invite ? tx('يبقى الحساب مغلقاً حتى يقبل الدعوة، ويؤكد القبول ملكيته للبريد.') : tx('ستظهر لك كلمة مرور مؤقتة مرة واحدة، ويغيّرها صاحب الحساب عند أول دخول.')}</p></div>;
}

export function AdminForm({ from, role, onClose, onSaved }: { from?: Applicant; role?: string; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), cat = useApi<Catalog>('/permissions/catalog');
  const [f, setF] = useState({ fullName: from?.fullName ?? '', username: '', phone: from?.phone ?? '', email: from?.email ?? '', language: from?.lang ?? 'ar', adminRole: role ?? '' }), [invite, setInvite] = useState(!from || !!from.email), [busy, setBusy] = useState(false);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const roles = cat.data?.grantable ?? [];
  const save = async () => {
    setBusy(true);
    try {
      const r = await api.post<{ user: UserRow; tempPassword?: string; invitation: Sent }>('/users', { ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), invite, ...(from ? { applicationId: from.id } : {}) });
      onSaved();
      if (r.invitation) { if (r.invitation.sent) a.success(r.invitation.message); else a.error(new Error(r.invitation.message)); onClose(); }
      else setCreds({ username: r.user.username, tempPassword: r.tempPassword });
    } catch (e) { a.error(e); } finally { setBusy(false); }
  };
  if (creds) return <CredentialsModal creds={creds} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title={tx('حساب إداري جديد')} size="lg" footer={<><Button onClick={save} loading={busy} disabled={!f.fullName.trim() || !f.adminRole || (invite && !f.email)}>{invite ? tx('إنشاء وإرسال الدعوة') : tx('إنشاء')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label={tx('نوع الحساب')} required hint={tx('تظهر الأنواع التي لا تتجاوز صلاحياتها صلاحياتك')}><Select value={f.adminRole} onChange={(e) => setF({ ...f, adminRole: e.target.value })} placeholder={tx('اختر…')} options={roles.map((value) => ({ value, label: ADMIN_ROLE_LABELS[value] }))} /></Field>
        <Field label={tx('البريد الإلكتروني')} required={invite}><Input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={tx('الهاتف')}><PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} /></Field>
        <Field label={tx('اسم المستخدم')} hint={tx('يُولّد تلقائياً إن تُرك فارغاً')}><Input dir="ltr" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label={tx('لغة التواصل')}><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} options={LANGUAGE_OPTIONS} /></Field>
        <FirstLogin invite={invite} onChange={setInvite} />
      </div>
    </Modal>
  );
}
