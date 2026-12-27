'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { KeyRound, Pencil, Plus, Unlink, X } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDateTime, STUDENT_STATUS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { CredentialsModal } from '@/components/credentials';
import { StudentPicker } from '@/components/pickers';
import { PhoneInput, PhoneText } from '@/components/phone';
import { inputCls, Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Pagination, SearchInput, Table, Td, Th } from '@/components/ui';

interface Guardian {
  id: string;
  nationalId: string | null;
  occupation: string | null;
  address: string | null;
  user: { id: string; username: string; fullName: string; phone: string | null; email: string | null; isActive: boolean; lastLoginAt: string | null };
  students: { relation: string; isPrimary: boolean; student: { id: string; fullName: string; studentNumber: string; status: string } }[];
}

function GuardianForm({ initial, onClose, onSaved }: { initial?: Guardian | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ fullName: initial?.user.fullName ?? '', username: '', phone: initial?.user.phone ?? '', email: initial?.user.email ?? '', nationalId: initial?.nationalId ?? '', occupation: initial?.occupation ?? '', address: initial?.address ?? '' });
  const [children, setChildren] = useState<{ studentId: string; fullName: string; relation: string }[]>([]);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.fullName.trim()) return fb.error(new Error(tx('يرجى تعبئة الحقول الإلزامية')));
    setSaving(true);
    try {
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => initial || v !== '').map(([k, v]) => [k, v || null]));
      if (initial) {
        delete body.username;
        await api.patch(`/guardians/${initial.id}`, body);
        fb.success(tx('تم حفظ بيانات ولي الأمر'));
        onSaved();
        onClose();
      } else {
        body.children = children.map((c) => ({ studentId: c.studentId, relation: c.relation }));
        const r = await api.post<{ credentials: { username: string; tempPassword?: string } }>('/guardians', body);
        fb.success(tx('تمت إضافة ولي الأمر وإنشاء حسابه'));
        onSaved();
        setCreds(r.credentials);
      }
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  if (creds) return <CredentialsModal creds={creds} onClose={onClose} />;
  return (
    <Modal open onClose={onClose} title={initial ? tx('تعديل ولي الأمر') : tx('إضافة ولي أمر')} size="lg" footer={<><Button onClick={save} loading={saving}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required>
          <Input value={f.fullName} onChange={set('fullName')} />
        </Field>
        {!initial && (
          <Field label={tx('اسم المستخدم')} hint={tx('يُولّد تلقائياً إن تُرك فارغاً')}>
            <Input value={f.username} onChange={set('username')} dir="ltr" />
          </Field>
        )}
        <Field label={tx('الهاتف')}>
          <PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
        </Field>
        <Field label={tx('البريد الإلكتروني')}>
          <Input value={f.email} onChange={set('email')} dir="ltr" />
        </Field>
        <Field label={tx('الرقم الوطني')}>
          <Input value={f.nationalId} onChange={set('nationalId')} dir="ltr" />
        </Field>
        <Field label={tx('المهنة')}>
          <Input value={f.occupation} onChange={set('occupation')} />
        </Field>
        <Field label={tx('العنوان')} className="sm:col-span-2">
          <Input value={f.address} onChange={set('address')} />
        </Field>
        {!initial && (
          <Field label={tx('الأبناء')} className="sm:col-span-2" hint={tx('يمكن ربط عدة أبناء بنفس الحساب')}>
            <div className="space-y-2">
              {children.map((c, i) => (
                <div key={c.studentId} className="flex items-center gap-2">
                  <span className="flex-1 text-sm">{c.fullName}</span>
                  <Input className="w-32" value={c.relation} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, relation: e.target.value } : x)))} />
                  <button onClick={() => setChildren(children.filter((_, j) => j !== i))} className="text-red-500" aria-label={tx('إزالة')}>
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
              <StudentPicker exclude={children.map((c) => c.studentId)} onPick={(s) => setChildren([...children, { studentId: s.id, fullName: s.fullName, relation: 'الأب' }])} />
            </div>
          </Field>
        )}
      </div>
    </Modal>
  );
}

export default function ParentsPage() {
  const { can } = useSession();
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const [page, setPage] = useState(1);
  const q = useApi<{ items: Guardian[]; total: number; page: number; pageSize: number }>(`/guardians${qs({ search: ds, page, pageSize: 25 })}`);
  const [form, setForm] = useState<Guardian | null | undefined>(undefined);
  const [linkFor, setLinkFor] = useState<Guardian | null>(null);
  const [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);

  const unlink = async (g: Guardian, studentId: string, name: string) => {
    if (!(await fb.confirm({ title: tx('فك الارتباط'), message: tx('فك ارتباط {0} بحساب {1}؟', name, g.user.fullName), danger: true, confirmText: tx('فك الارتباط') }))) return;
    try {
      await api.del(`/guardians/${g.id}/students/${studentId}`);
      fb.success(tx('تم فك الارتباط'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('أولياء الأمور')}
        subtitle={tx('حسابات أولياء الأمور وربطها بالأبناء')}
        actions={can('guardians.manage') && <Button onClick={() => setForm(null)}><Plus className="h-4 w-4" /> {tx('ولي أمر جديد')}</Button>}
      />
      <Card padded={false}>
        <div className="border-b border-slate-100 p-3">
          <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={tx('بحث باسم ولي الأمر أو الهاتف أو اسم الطالب…')} className="max-w-md" />
        </div>
        <DataState {...q} empty={(d) => d.items.length === 0}>
          {(d) => (
            <>
            <Table>
              <thead>
                <tr>
                  <Th>{tx('ولي الأمر')}</Th>
                  <Th>{tx('اسم المستخدم')}</Th>
                  <Th>{tx('الهاتف')}</Th>
                  <Th>{tx('الأبناء')}</Th>
                  <Th>{tx('آخر دخول')}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {d.items.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <Td className="font-medium">
                      {g.user.fullName} {!g.user.isActive && <Badge color="red">{tx('موقوف')}</Badge>}
                    </Td>
                    <Td className="text-slate-500"><span dir="ltr">{g.user.username}</span></Td>
                    <Td><PhoneText value={g.user.phone} /></Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {g.students.map((s) => (
                          <span key={s.student.id} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs">
                            <Link href={`/admin/students/${s.student.id}`} className="text-brand-700 hover:underline">{s.student.fullName}</Link>
                            <span className="text-slate-400">({s.relation})</span>
                            {s.student.status !== 'ACTIVE' && <span className="text-slate-400">· {STUDENT_STATUS[s.student.status]}</span>}
                            {can('guardians.manage') && (
                              <button onClick={() => unlink(g, s.student.id, s.student.fullName)} className="text-red-400 hover:text-red-600" aria-label={tx('فك الارتباط')}>
                                <Unlink className="h-3 w-3" />
                              </button>
                            )}
                          </span>
                        ))}
                      </div>
                    </Td>
                    <Td className="text-xs text-slate-500">{fmtDateTime(g.user.lastLoginAt)}</Td>
                    <Td>
                      {can('guardians.manage') && (
                        <div className="flex gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setForm(g)} aria-label={tx('تعديل')}><Pencil className="h-3.5 w-3.5" /></Button>
                          <Button size="sm" variant="secondary" onClick={() => setLinkFor(g)}>{tx('ربط ابن')}</Button>
                          {can('users.manage') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={tx('إعادة تعيين كلمة المرور')}
                              onClick={async () => {
                                if (!(await fb.confirm({ title: tx('إعادة تعيين كلمة المرور'), message: tx('إنشاء كلمة مرور مؤقتة لـ {0}؟', g.user.fullName) }))) return;
                                try {
                                  setCreds(await api.post(`/users/${g.user.id}/reset-password`));
                                } catch (e) {
                                  fb.error(e);
                                }
                              }}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      )}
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
      {form !== undefined && <GuardianForm initial={form} onClose={() => setForm(undefined)} onSaved={q.reload} />}
      {linkFor && <LinkChild g={linkFor} onClose={() => setLinkFor(null)} onDone={q.reload} />}
      <CredentialsModal creds={creds} onClose={() => setCreds(null)} />
    </div>
  );
}

function LinkChild({ g, onClose, onDone }: { g: Guardian; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const [student, setStudent] = useState<{ id: string; fullName: string } | null>(null);
  const [relation, setRelation] = useState('الأب');
  const save = async () => {
    try {
      await api.post(`/guardians/${g.id}/students`, { studentId: student!.id, relation });
      fb.success(tx('تم ربط الطالب بولي الأمر'));
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('ربط ابن بحساب {0}', g.user.fullName)} footer={<><Button onClick={save} disabled={!student}>{tx('ربط')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        <StudentPicker exclude={g.students.map((s) => s.student.id)} onPick={setStudent} />
        {student && <p className="text-sm">{tx('الطالب:')} <b>{student.fullName}</b></p>}
        <Field label={tx('صلة القرابة')}>
          <Input value={relation} onChange={(e) => setRelation(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
