'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { Pencil, Plus, ShieldOff, Unlink, UserCog } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi, useDebounced } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDateTime, STUDENT_STATUS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { Guardian, GuardianForm, GuardianLink, LinkFields } from '@/components/guardian-form';
import { StudentPicker } from '@/components/pickers';
import { PhoneText } from '@/components/phone';
import { Badge, Button, Card, DataState, LinkButton, Modal, PageHeader, Pagination, SearchInput, Table, Td, Th } from '@/components/ui';

export default function ParentsPage() {
  const { can } = useSession();
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const ds = useDebounced(search);
  const [page, setPage] = useState(1);
  const q = useApi<{ items: Guardian[]; total: number; page: number; pageSize: number }>(`/guardians${qs({ search: ds, page, pageSize: 25 })}`);
  const [form, setForm] = useState<Guardian | null | undefined>(undefined);
  const [linkFor, setLinkFor] = useState<{ g: Guardian; link?: GuardianLink } | null>(null);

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
                      {g.user.fullName} {g.user.pendingInvite ? <Badge color="amber">{tx('بانتظار قبول الدعوة')}</Badge> : !g.user.isActive && <Badge color="red">{tx('موقوف')}</Badge>}
                      {g.country && <div className="text-xs font-normal text-slate-500">{g.country}</div>}
                    </Td>
                    <Td className="text-slate-500"><span dir="ltr">{g.user.username}</span></Td>
                    <Td><PhoneText value={g.user.phone} /></Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        {g.students.map((s) => (
                          <span key={s.student.id} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-xs">
                            <Link href={`/admin/students/${s.student.id}`} className="text-brand-700 hover:underline">{s.student.fullName}</Link>
                            <span className="text-slate-500">({s.relation})</span>
                            {!s.authorized && <Badge color="red"><ShieldOff className="me-1 h-3 w-3" />{tx('غير مخوّل')}</Badge>}
                            {s.student.status !== 'ACTIVE' && <span className="text-slate-400">· {STUDENT_STATUS[s.student.status]}</span>}
                            {can('guardians.manage') && <button onClick={() => setLinkFor({ g, link: s })} className="text-slate-500 hover:text-brand-700" aria-label={tx('تعديل الصلة والتخويل')}><Pencil className="h-3 w-3" /></button>}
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
                          <Button size="sm" variant="secondary" onClick={() => setLinkFor({ g })}>{tx('ربط ابن')}</Button>
                          {can('users.view') && <LinkButton size="sm" variant="ghost" href={`/admin/users/${g.user.id}`}><UserCog className="h-3.5 w-3.5" /> {tx('الحساب')}</LinkButton>}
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
      {linkFor && <LinkChild {...linkFor} onClose={() => setLinkFor(null)} onDone={q.reload} />}
    </div>
  );
}

function LinkChild({ g, link, onClose, onDone }: { g: Guardian; link?: GuardianLink; onClose: () => void; onDone: () => void }) {
  const fb = useFeedback();
  const [student, setStudent] = useState<{ id: string; fullName: string } | null>(link?.student ?? null);
  const [v, setV] = useState({ relation: link?.relation ?? 'الأب', isPrimary: link?.isPrimary ?? false, authorized: link?.authorized ?? true, authNote: link?.authNote ?? '' });
  const save = async () => {
    try {
      await api.post(`/guardians/${g.id}/students`, { studentId: student!.id, ...v });
      fb.success(link ? tx('تم الحفظ') : tx('تم ربط الطالب بولي الأمر'));
      onDone();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={link ? tx('صلة {0} بالطالب {1}', g.user.fullName, link.student.fullName) : tx('ربط ابن بحساب {0}', g.user.fullName)} footer={<><Button onClick={save} disabled={!student}>{link ? tx('حفظ') : tx('ربط')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        {!link && <StudentPicker exclude={g.students.map((s) => s.student.id)} onPick={setStudent} />}
        {student && !link && <p className="text-sm">{tx('الطالب:')} <b>{student.fullName}</b></p>}
        <LinkFields v={v} onChange={setV} />
      </div>
    </Modal>
  );
}
