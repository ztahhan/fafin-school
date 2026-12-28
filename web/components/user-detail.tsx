'use client';
import Link from 'next/link';
import { useState } from 'react';
import { KeyRound, LockOpen, LogOut, Mail, Pencil, Power, ShieldCheck, UserX } from 'lucide-react';
import { tr, tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { ADMIN_ROLE_LABELS, AUDIT_ACTIONS, fmtDate, fmtDateTime } from '@/lib/format';
import { useSession } from '@/lib/session';
import { Changes } from './audit-changes';
import { useAction } from './learning/action';
import { CredentialsModal } from './credentials';
import { Catalog, UserPermissionsModal } from './permissions';
import { PhoneInput, PhoneText } from './phone';
import { Session, SessionList } from './sessions';
import { LANGUAGE_OPTIONS, roleName, StatusBadge, UserRow } from './users';
import { Badge, Button, Card, DataState, Empty, Field, Input, inputCls, LinkButton, Modal, PageHeader, Select } from './ui';

interface Log { id: string; action: string; entity?: string; createdAt: string; before?: unknown; after?: unknown; details?: { reason?: string } | null; user?: { fullName: string } | null }
interface Detail extends UserRow {
  sessions: Session[]; invitation: { createdAt: string; expiresAt: string; acceptedAt: string | null; revokedAt: string | null; error: string | null } | null;
  activity: Log[] | null; history: Log[] | null; canEdit: boolean; canSuspend: boolean; canPermit: boolean; self: boolean; overrides: number;
}

export function UserDetail({ id }: { id: string }) {
  const { can } = useSession(), a = useAction(), q = useApi<Detail>(`/users/${id}`);
  const [editing, setEditing] = useState(false), [role, setRole] = useState(false), [perms, setPerms] = useState(false), [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  /** رد الخادم يحمل الرسالة المناسبة، ومنها ما يفيد بأن البريد لم يصل */
  const post = async (path: string, body?: unknown) => { try { const r = await api.post<{ message?: string; sent?: boolean }>(`/users/${id}/${path}`, body); if (r?.sent === false) a.error(new Error(tr(r.message ?? ''))); else a.success(r?.message ?? tx('تم')); q.reload(); } catch (e) { a.error(e); } };
  const ask = async (title: string, message: string, path: string, body?: unknown, danger = false) => { if (await a.confirm({ title, message, danger, confirmText: title })) await post(path, body); };
  const stop = async (u: Detail, action: 'SUSPEND' | 'CLOSE') => {
    const title = action === 'SUSPEND' ? tx('إيقاف الحساب') : tx('إغلاق الحساب');
    const r = await a.confirm({ title, danger: true, confirmText: title, message: action === 'SUSPEND' ? tx('يُمنع {0} من الدخول وتنتهي جلساته فوراً. يمكنك تفعيله لاحقاً.', u.fullName) : tx('لمن غادر المنصة: يُغلق حساب {0} وتنتهي جلساته، ويبقى سجله وبياناته كلها.', u.fullName), reason: { label: tx('السبب'), minLength: 3 } });
    if (r) await post('status', { action, reason: r.reason });
  };
  return (
    <DataState {...q}>
      {(u) => {
        const waiting = u.pendingInvite && u.status !== 'CLOSED', profile = u.teacherId ? `/admin/teachers/${u.teacherId}` : null;
        return (
          <div>
            <PageHeader back="/admin/users" title={u.fullName} subtitle={<span className="inline-flex flex-wrap items-center gap-2"><Badge color={u.adminRole === 'SUPER' ? 'purple' : 'brand'}>{roleName(u)}</Badge><StatusBadge u={u} />{u.self && <span>{tx('(أنت)')}</span>}</span>}
              actions={<>{profile && can('teachers.view') && <LinkButton href={profile}>{tx('ملف المعلم')}</LinkButton>}{u.guardianId && can('guardians.view') && <LinkButton href="/admin/parents">{tx('أولياء الأمور والأبناء')}</LinkButton>}{u.canEdit && <Button onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> {tx('تعديل')}</Button>}</>} />
            {u.suspendReason && u.status !== 'ACTIVE' && <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-900">{tx('السبب: {0}', u.suspendReason)} · {fmtDateTime(u.suspendedAt)}</p>}
            <div className="grid gap-5 lg:grid-cols-3">
              <div className="space-y-5 lg:col-span-2">
                <Card title={tx('بيانات الحساب')}>
                  <dl className="grid gap-4 text-sm sm:grid-cols-2">
                    <Info label={tx('اسم المستخدم')}><bdi dir="ltr">{u.username}</bdi></Info>
                    <Info label={tx('البريد الإلكتروني')}><bdi dir="ltr">{u.email ?? '—'}</bdi> {u.email && <Badge color={u.emailVerifiedAt ? 'green' : 'amber'}>{u.emailVerifiedAt ? tx('مؤكد') : tx('غير مؤكد')}</Badge>}</Info>
                    <Info label={tx('الهاتف')}><PhoneText value={u.phone} /></Info>
                    <Info label={tx('لغة التواصل')}>{LANGUAGE_OPTIONS.find((l) => l.value === (u.language ?? 'ar'))?.label}</Info>
                    <Info label={tx('تاريخ التسجيل')}>{fmtDate(u.createdAt)}</Info>
                    <Info label={tx('آخر دخول')}>{u.lastLoginAt ? fmtDateTime(u.lastLoginAt) : tx('لم يدخل بعد')}</Info>
                  </dl>
                </Card>
                {u.history && <Card title={tx('ما جرى على هذا الحساب')}>{u.history.length ? <ul className="divide-y divide-slate-100">{u.history.map((l) => (
                  <li key={l.id} className="py-3"><div className="flex flex-wrap justify-between gap-2 text-sm"><b className="font-medium">{AUDIT_ACTIONS[l.action] ?? l.action}</b><span className="text-xs text-slate-500">{l.user?.fullName ?? tx('النظام')} · {fmtDateTime(l.createdAt)}</span></div><Changes before={l.before} after={l.after} />{l.details?.reason && <p className="text-sm text-slate-600">{tx('السبب: {0}', l.details.reason)}</p>}</li>
                ))}</ul> : <Empty />}</Card>}
                {u.activity && <Card title={tx('آخر ما فعله صاحب الحساب')}>{u.activity.length ? <ul className="divide-y divide-slate-100">{u.activity.map((l) => <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span>{AUDIT_ACTIONS[l.action] ?? l.action}</span><span className="text-xs text-slate-500">{fmtDateTime(l.createdAt)}</span></li>)}</ul> : <Empty />}</Card>}
              </div>
              <div className="space-y-5">
                {(u.canEdit || u.canSuspend || waiting) && (
                  <Card title={tx('إدارة الدخول')}>
                    <div className="flex flex-col gap-2 [&>button]:justify-start">
                      {waiting && <p className="text-sm text-slate-600">{u.invitation && !u.invitation.revokedAt ? (new Date(u.invitation.expiresAt) > new Date() ? tx('أُرسلت الدعوة {0} وتنتهي {1}.', fmtDate(u.invitation.createdAt), fmtDate(u.invitation.expiresAt)) : tx('انتهت مدة الدعوة. أعد إرسالها.')) : tx('لا دعوة مفتوحة لهذا الحساب.')}{u.invitation?.error && !u.invitation.revokedAt && <span className="block text-red-700">{tx('لم يصل البريد')}</span>}</p>}
                      {waiting && can('users.create') && <Button variant="secondary" onClick={() => post('invite')}><Mail className="h-4 w-4" /> {tx('إرسال الدعوة من جديد')}</Button>}
                      {waiting && can('users.create') && u.invitation && !u.invitation.revokedAt && <Button variant="ghost" onClick={() => ask(tx('إلغاء الدعوة'), tx('لن يعمل رابط الدعوة بعد الآن.'), 'invite/revoke', undefined, true)}>{tx('إلغاء الدعوة')}</Button>}
                      {u.canEdit && !waiting && u.email && u.isActive && <Button variant="secondary" onClick={() => ask(tx('إرسال رابط استعادة'), tx('يصل الرابط إلى بريد {0} ليختار كلمة مرور جديدة بنفسه.', u.fullName), 'recovery-email')}><Mail className="h-4 w-4" /> {tx('إرسال رابط استعادة')}</Button>}
                      {u.canEdit && !waiting && !u.self && <Button variant="secondary" onClick={async () => { if (!(await a.confirm({ title: tx('كلمة مرور مؤقتة'), message: tx('تنتهي جلسات {0} ويُطلب منه تغيير الكلمة عند الدخول.', u.fullName) }))) return; try { setCreds(await api.post(`/users/${id}/reset-password`)); q.reload(); } catch (e) { a.error(e); } }}><KeyRound className="h-4 w-4" /> {tx('كلمة مرور مؤقتة')}</Button>}
                      {u.canEdit && u.locked && <Button variant="secondary" onClick={() => post('unlock')}><LockOpen className="h-4 w-4" /> {tx('فتح الحساب المقفل')}</Button>}
                      {u.canEdit && !!u.sessions.length && <Button variant="secondary" onClick={() => ask(tx('إنهاء كل الجلسات'), tx('يخرج {0} من جميع أجهزته.', u.fullName), 'revoke-sessions')}><LogOut className="h-4 w-4" /> {tx('إنهاء كل الجلسات')}</Button>}
                      {u.canSuspend && !u.self && u.status !== 'ACTIVE' && !waiting && <Button variant="success" onClick={() => ask(tx('تفعيل الحساب'), tx('يعود {0} قادراً على الدخول.', u.fullName), 'status', { action: 'ACTIVATE' })}><Power className="h-4 w-4" /> {tx('تفعيل الحساب')}</Button>}
                      {u.canSuspend && !u.self && u.status === 'ACTIVE' && <Button variant="secondary" className="text-red-700" onClick={() => stop(u, 'SUSPEND')}><Power className="h-4 w-4" /> {tx('إيقاف الحساب')}</Button>}
                      {u.canSuspend && !u.self && u.status !== 'CLOSED' && <Button variant="ghost" className="text-red-700" onClick={() => stop(u, 'CLOSE')}><UserX className="h-4 w-4" /> {tx('إغلاق الحساب')}</Button>}
                    </div>
                  </Card>
                )}
                {u.role === 'ADMIN' && !u.self && (u.canPermit || (u.canEdit && can('admins.manage'))) && (
                  <Card title={tx('النوع والصلاحيات')}>
                    <p className="mb-3 text-sm text-slate-600">{ADMIN_ROLE_LABELS[u.adminRole ?? 'ADMIN']}{u.overrides > 0 && <> · {tx('استثناءات: {0}', u.overrides)}</>}</p>
                    <div className="flex flex-col gap-2 [&>button]:justify-start">
                      {u.canEdit && can('admins.manage') && <Button variant="secondary" onClick={() => setRole(true)}>{tx('تغيير نوع الحساب')}</Button>}
                      {u.canPermit && u.adminRole !== 'SUPER' && <Button variant="secondary" onClick={() => setPerms(true)}><ShieldCheck className="h-4 w-4" /> {tx('صلاحيات خاصة بهذا الحساب')}</Button>}
                    </div>
                  </Card>
                )}
                {u.role !== 'ADMIN' && u.canEdit && can('permissions.manage') && <Card title={tx('الصلاحيات')}><Button variant="secondary" onClick={() => setPerms(true)}><ShieldCheck className="h-4 w-4" /> {tx('صلاحيات خاصة بهذا الحساب')}</Button></Card>}
                <Card title={tx('الأجهزة المتصلة')}>{u.sessions.length ? <SessionList items={u.sessions} /> : <p className="text-sm text-slate-500">{tx('لا جلسات مفتوحة')}</p>}</Card>
              </div>
            </div>
            {editing && <Edit u={u} onClose={() => setEditing(false)} onSaved={q.reload} />}
            {role && <RoleModal u={u} onClose={() => setRole(false)} onSaved={q.reload} />}
            {perms && <UserPermissionsModal userId={id} onClose={() => { setPerms(false); q.reload(); }} />}
            <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
          </div>
        );
      }}
    </DataState>
  );
}
const Info = ({ label, children }: { label: string; children: React.ReactNode }) => <div><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-0.5 font-medium text-slate-800">{children}</dd></div>;

function Edit({ u, onClose, onSaved }: { u: Detail; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), [f, setF] = useState({ fullName: u.fullName, username: u.username, email: u.email ?? '', phone: u.phone ?? '', language: u.language ?? 'ar' });
  const save = () => {
    const body = Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== (u[k as keyof typeof f] ?? (k === 'language' ? 'ar' : ''))).map(([k, v]) => [k, v || null]));
    if (!Object.keys(body).length) return onClose();
    a.run(() => api.patch(`/users/${u.id}`, body), tx('تم الحفظ'), () => { onSaved(); onClose(); });
  };
  return (
    <Modal open onClose={onClose} title={tx('تعديل الحساب')} footer={<><Button onClick={save} disabled={!f.fullName.trim()}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required><Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
        <Field label={tx('اسم المستخدم')} required><Input dir="ltr" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} /></Field>
        <Field label={tx('البريد الإلكتروني')} hint={f.email !== (u.email ?? '') ? tx('البريد الجديد يحتاج إلى تأكيد من صاحبه، وتبطل الدعوات المرسلة إلى القديم') : undefined}><Input type="email" dir="ltr" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label={tx('الهاتف')}><PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} /></Field>
        <Field label={tx('لغة التواصل')}><Select value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} options={LANGUAGE_OPTIONS} /></Field>
      </div>
    </Modal>
  );
}
function RoleModal({ u, onClose, onSaved }: { u: Detail; onClose: () => void; onSaved: () => void }) {
  const a = useAction(), cat = useApi<Catalog>('/permissions/catalog'), [v, setV] = useState(u.adminRole ?? 'ADMIN');
  const list = [...new Set([u.adminRole ?? 'ADMIN', ...(cat.data?.grantable ?? [])])];
  return (
    <Modal open onClose={onClose} title={tx('تغيير نوع الحساب')} size="sm" footer={<><Button disabled={v === (u.adminRole ?? 'ADMIN')} onClick={() => a.run(() => api.put(`/users/${u.id}/admin-role`, { adminRole: v }), tx('تغيّر نوع الحساب'), () => { onSaved(); onClose(); })}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <Field label={tx('نوع الحساب')}><Select value={v} onChange={(e) => setV(e.target.value)} options={list.map((value) => ({ value, label: ADMIN_ROLE_LABELS[value] }))} /></Field>
      <p className="mt-3 text-sm text-slate-600">{v === 'SUPER' ? tx('المدير الأعلى يملك كل الصلاحيات، ويعيّن مدراء أعلى غيره. امنحها لمن تثق به تماماً.') : tx('تُطبّق صلاحيات النوع الجديد فوراً، وتُلغى الاستثناءات السابقة لهذا الحساب.')}</p>
      <Link href="/admin/permissions" className="mt-2 inline-block text-sm font-medium text-brand-700 hover:underline">{tx('ما صلاحيات كل نوع؟')}</Link>
    </Modal>
  );
}
