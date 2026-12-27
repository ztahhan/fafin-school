'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { KeyRound, LogOut, Plus, Power, ShieldCheck } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { CredentialsModal } from '@/components/credentials';
import { UserPermissionsModal } from '@/components/permissions';
import { PhoneInput } from '@/components/phone';
import { inputCls, Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Select, Table, Td, Th } from '@/components/ui';

interface UserRow {
  id: string;
  username: string;
  fullName: string;
  role: string;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function UsersPage() {
  const { me, can } = useSession();
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const q = useApi<{ items: UserRow[]; total: number; page: number; pageSize: number }>(`/users${qs({ search: ds, role, active, page, pageSize: 25 })}`);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [permsFor, setPermsFor] = useState<UserRow | null>(null);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      const r = (await fn()) as { message?: string };
      fb.success(r?.message ?? ok);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('المستخدمون')}
        subtitle={tx('جميع الحسابات: تفعيل وإيقاف، إعادة تعيين كلمة المرور، إنهاء الجلسات، وصلاحيات استثنائية لكل مستخدم')}
        actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> {tx('حساب إداري جديد')}</Button>}
      />
      <Card padded={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} className="w-64" />
          <Select className="w-36" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }} placeholder={tx('كل الأدوار')} options={Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }))} />
          <Select className="w-36" value={active} onChange={(e) => { setActive(e.target.value); setPage(1); }} placeholder={tx('كل الحالات')} options={[{ value: 'true', label: tx('فعّال') }, { value: 'false', label: tx('موقوف') }]} />
          <span className="text-xs text-slate-500">{tx('ملاحظة: حسابات الأساتذة وأولياء الأمور تُنشأ من صفحاتهم.')}</span>
        </div>
        <DataState {...q} empty={(d) => d.items.length === 0}>
          {(d) => (
            <>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('الاسم')}</Th>
                    <Th>{tx('اسم المستخدم')}</Th>
                    <Th>{tx('الدور')}</Th>
                    <Th>{tx('آخر دخول')}</Th>
                    <Th>{tx('الحالة')}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <Td className="font-medium">
                        {u.fullName}
                        {u.id === me.id && <span className="ms-1 text-xs text-slate-400">{tx('(أنت)')}</span>}
                      </Td>
                      <Td><span dir="ltr">{u.username}</span></Td>
                      <Td><Badge color={u.role === 'ADMIN' ? 'purple' : u.role === 'TEACHER' ? 'blue' : 'brand'}>{ROLE_LABELS[u.role]}</Badge></Td>
                      <Td className="text-xs text-slate-500">{fmtDateTime(u.lastLoginAt)}</Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {u.isActive ? <Badge color="green">{tx('فعّال')}</Badge> : <Badge color="red">{tx('موقوف')}</Badge>}
                          {u.mustChangePassword && <Badge color="amber">{tx('كلمة مرور مؤقتة')}</Badge>}
                        </div>
                      </Td>
                      <Td>
                        <div className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            title={u.isActive ? tx('إيقاف الحساب') : tx('تفعيل الحساب')}
                            className={u.isActive ? 'text-red-600' : 'text-emerald-600'}
                            disabled={u.id === me.id}
                            onClick={async () => {
                              if (!(await fb.confirm({ title: u.isActive ? tx('إيقاف الحساب') : tx('تفعيل الحساب'), message: u.isActive ? tx('إيقاف حساب {0}؟ سيُمنع من الدخول وتُنهى جلساته فوراً.', u.fullName) : tx('إعادة تفعيل حساب {0}؟', u.fullName), danger: u.isActive }))) return;
                              act(() => api.patch(`/users/${u.id}`, { isActive: !u.isActive }), u.isActive ? tx('تم إيقاف الحساب') : tx('تم تفعيل الحساب'));
                            }}
                          >
                            <Power className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title={tx('إعادة تعيين كلمة المرور')}
                            onClick={async () => {
                              if (!(await fb.confirm({ title: tx('إعادة تعيين كلمة المرور'), message: tx('إنشاء كلمة مرور مؤقتة لـ {0}؟ ستُنهى جلساته الحالية.', u.fullName) }))) return;
                              try {
                                setCreds(await api.post(`/users/${u.id}/reset-password`));
                                q.reload();
                              } catch (e) {
                                fb.error(e);
                              }
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            title={tx('إنهاء جميع الجلسات')}
                            onClick={async () => {
                              if (!(await fb.confirm({ title: tx('إنهاء الجلسات'), message: tx('تسجيل خروج {0} من جميع الأجهزة؟', u.fullName) }))) return;
                              act(() => api.post(`/users/${u.id}/revoke-sessions`), tx('تم'));
                            }}
                          >
                            <LogOut className="h-3.5 w-3.5" />
                          </Button>
                          {can('permissions.manage') && (
                            <Button size="sm" variant="ghost" title={tx('صلاحيات استثنائية')} onClick={() => setPermsFor(u)}>
                              <ShieldCheck className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              <Pagination page={d.page} pageSize={d.pageSize} total={d.total} onChange={setPage} />
            </>
          )}
        </DataState>
      </Card>
      {creating && <CreateAdmin onClose={() => setCreating(false)} onCreated={(c) => { setCreating(false); setCreds(c); q.reload(); }} />}
      {permsFor && <UserPermissionsModal userId={permsFor.id} onClose={() => setPermsFor(null)} />}
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </div>
  );
}

function CreateAdmin({ onClose, onCreated }: { onClose: () => void; onCreated: (c: { username: string; tempPassword?: string }) => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ fullName: '', username: '', phone: '', email: '' });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api.post<{ user: { username: string }; tempPassword?: string }>('/users', Object.fromEntries(Object.entries(f).filter(([, v]) => v)));
      fb.success(tx('تم إنشاء الحساب الإداري'));
      onCreated({ username: r.user.username, tempPassword: r.tempPassword });
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('حساب إداري جديد')} footer={<><Button onClick={save} loading={saving}>{tx('إنشاء')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required>
          <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <Field label={tx('اسم المستخدم')} hint={tx('يُولّد تلقائياً إن تُرك فارغاً')}>
          <Input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} dir="ltr" />
        </Field>
        <Field label={tx('الهاتف')}>
          <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
        </Field>
        <Field label={tx('البريد الإلكتروني')}>
          <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" />
        </Field>
      </div>
      <p className="mt-3 text-xs text-slate-500">{tx('يمكن تقييد صلاحيات هذا الحساب لاحقاً (مثلاً لحساب سكرتاريا) من زر الصلاحيات الاستثنائية.')}</p>
    </Modal>
  );
}
