'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { use, useState } from 'react';
import { CalendarDays, Pencil, Plus, RefreshCw, Save, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { GENDER_LABELS, STUDENT_STATUS } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { StudentPicker } from '@/components/pickers';
import { SectionForm } from '@/components/section-form';
import { Badge, Button, Card, DataState, Field, Input, LinkButton, Modal, PageHeader, Select, StatCard, Table, Tabs, Td, Th } from '@/components/ui';

interface SectionFull {
  id: string;
  name: string;
  capacity: number;
  room: string | null;
  gradeLevelId: string;
  homeroomTeacherId: string | null;
  gradeLevel: { id: string; name: string };
  year: { id: string; name: string; status: string; isCurrent: boolean };
  homeroomTeacher: { user: { fullName: string } } | null;
  _count: { enrollments: number };
  subjects: {
    id: string;
    weeklyPeriods: number;
    coefficient: number;
    subject: { id: string; name: string; code: string };
    assignments: { id: string; teacher: { id: string; user: { fullName: string } } }[];
  }[];
}
interface StudentRow {
  id: string;
  studentNumber: string;
  fullName: string;
  gender: string;
  status: string;
}

export default function SectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const fb = useFeedback();
  const q = useApi<SectionFull>(`/sections/${id}`);
  const students = useApi<StudentRow[]>(`/sections/${id}/students`);
  const subjects = useApi<{ id: string; name: string }[]>('/subjects');
  const [tab, setTab] = useState('subjects');
  const [editing, setEditing] = useState(false);
  const [addSubject, setAddSubject] = useState(false);
  const [rowEdit, setRowEdit] = useState<{ id: string; weeklyPeriods: number; coefficient: number } | null>(null);
  const [enrollOpen, setEnrollOpen] = useState(false);

  const run = async (fn: () => Promise<{ message?: string } | unknown>, ok: string, reload = q.reload) => {
    try {
      const r = (await fn()) as { message?: string };
      fb.success(r?.message ?? ok);
      reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <DataState {...q}>
      {(s) => {
        const writable = s.year.status !== 'ARCHIVED';
        const manage = can('classes.manage') && writable;
        return (
          <div className="space-y-4">
            <PageHeader
              back="/admin/classes"
              title={tx('{0} — الشعبة {1}', s.gradeLevel.name, s.name)}
              subtitle={tx('السنة {0} · مربي الصف: {1}{2}', s.year.name, s.homeroomTeacher?.user.fullName ?? tx('غير محدد'), s.room ? tx(' · القاعة {0}', s.room) : '')}
              actions={
                <>
                  <LinkButton href={`/admin/timetable?section=${s.id}`}>
                    <CalendarDays className="h-4 w-4" /> {tx('جدول الشعبة')}
                  </LinkButton>
                  {manage && (
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      <Pencil className="h-4 w-4" /> {tx('تعديل')}
                    </Button>
                  )}
                </>
              }
            />
            {!writable && <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('السنة مؤرشفة: للعرض فقط.')}</div>}
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label={tx('الطلاب')} value={`${s._count.enrollments} / ${s.capacity}`} />
              <StatCard label={tx('المواد')} value={s.subjects.length} color="blue" />
              <StatCard label={tx('الحصص الأسبوعية')} value={s.subjects.reduce((a, x) => a + x.weeklyPeriods, 0)} color="purple" />
              <StatCard label={tx('مواد بلا أستاذ')} value={s.subjects.filter((x) => x.assignments.length === 0).length} color="amber" />
            </div>
            <Tabs
              value={tab}
              onChange={setTab}
              tabs={[
                { value: 'subjects', label: tx('المواد والأساتذة') },
                { value: 'students', label: tx('الطلاب ({0})', s._count.enrollments) },
              ]}
            />
            {tab === 'subjects' && (
              <Card
                padded={false}
                actions={
                  manage && (
                    <div className="flex gap-2">
                      <Button size="sm" variant="secondary" onClick={() => run(() => api.post(`/sections/${s.id}/sync-subjects`), tx('تمت المزامنة'))}>
                        <RefreshCw className="h-3.5 w-3.5" /> {tx('مزامنة مع منهاج الصف')}
                      </Button>
                      <Button size="sm" onClick={() => setAddSubject(true)}>
                        <Plus className="h-3.5 w-3.5" /> {tx('إضافة مادة')}
                      </Button>
                    </div>
                  )
                }
                title={tx('مواد الشعبة')}
              >
                <Table>
                  <thead>
                    <tr>
                      <Th>{tx('المادة')}</Th>
                      <Th>{tx('الحصص الأسبوعية')}</Th>
                      <Th>{tx('المعامل')}</Th>
                      <Th>{tx('الأستاذ')}</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody>
                    {s.subjects.map((ss) => (
                      <tr key={ss.id}>
                        <Td className="font-medium">
                          {ss.subject.name} <span className="text-xs text-slate-400">{ss.subject.code}</span>
                        </Td>
                        {rowEdit?.id === ss.id ? (
                          <>
                            <Td>
                              <Input type="number" className="w-20" min={0} max={20} value={rowEdit.weeklyPeriods} onChange={(e) => setRowEdit({ ...rowEdit, weeklyPeriods: Number(e.target.value) })} />
                            </Td>
                            <Td>
                              <Input type="number" className="w-20" step="0.5" min={0} max={10} value={rowEdit.coefficient} onChange={(e) => setRowEdit({ ...rowEdit, coefficient: Number(e.target.value) })} />
                            </Td>
                          </>
                        ) : (
                          <>
                            <Td>{ss.weeklyPeriods}</Td>
                            <Td>{ss.coefficient}</Td>
                          </>
                        )}
                        <Td>
                          {ss.assignments.length ? (
                            ss.assignments.map((a) => (
                              <Link key={a.id} href={`/admin/teachers/${a.teacher.id}`} className="me-2 text-brand-700 hover:underline">
                                {a.teacher.user.fullName}
                              </Link>
                            ))
                          ) : (
                            <Badge color="amber">{tx('غير مسندة')}</Badge>
                          )}
                        </Td>
                        <Td>
                          {manage && (
                            <div className="flex gap-1">
                              {rowEdit?.id === ss.id ? (
                                <>
                                  <Button size="sm" onClick={() => run(() => api.patch(`/section-subjects/${ss.id}`, { weeklyPeriods: rowEdit.weeklyPeriods, coefficient: rowEdit.coefficient }), tx('تم الحفظ')).then(() => setRowEdit(null))} aria-label={tx('حفظ')}>
                                    <Save className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => setRowEdit(null)} aria-label={tx('إلغاء')}>
                                    <X className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              ) : (
                                <>
                                  <Button size="sm" variant="ghost" onClick={() => setRowEdit({ id: ss.id, weeklyPeriods: ss.weeklyPeriods, coefficient: ss.coefficient })} aria-label={tx('تعديل')}>
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="text-red-600"
                                    aria-label={tx('إزالة')}
                                    onClick={async () => {
                                      if (!(await fb.confirm({ title: tx('إزالة المادة'), message: tx('إزالة {0} من الشعبة؟ لا يمكن إزالة مادة لها تقييمات أو واجبات.', ss.subject.name), danger: true, confirmText: tx('إزالة') }))) return;
                                      run(() => api.del(`/section-subjects/${ss.id}`), tx('تمت الإزالة'));
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </>
                              )}
                            </div>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                {can('assignments.manage') && (
                  <div className="border-t border-slate-100 p-3 text-sm">
                    {tx('لإسناد الأساتذة إلى المواد استخدم صفحة')} <Link href={`/admin/assignments?section=${s.id}`} className="font-medium text-brand-700 hover:underline">{tx('توزيع المعلمين والمهام')}</Link>.
                  </div>
                )}
              </Card>
            )}
            {tab === 'students' && (
              <Card padded={false} title={tx('طلاب الشعبة')} actions={can('students.manage') && writable && <Button size="sm" onClick={() => setEnrollOpen(true)}><Plus className="h-3.5 w-3.5" /> {tx('تسجيل طلاب')}</Button>}>
                <DataState {...students} empty={(d) => d.length === 0}>
                  {(rows) => (
                    <Table>
                      <thead>
                        <tr>
                          <Th>#</Th>
                          <Th>{tx('الطالب')}</Th>
                          <Th>{tx('الرقم')}</Th>
                          <Th>{tx('الجنس')}</Th>
                          <Th>{tx('الحالة')}</Th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((st, i) => (
                          <tr key={st.id} className="hover:bg-slate-50">
                            <Td className="text-slate-400">{i + 1}</Td>
                            <Td>
                              <Link href={`/admin/students/${st.id}`} className="font-medium text-brand-700 hover:underline">{st.fullName}</Link>
                            </Td>
                            <Td>{st.studentNumber}</Td>
                            <Td>{GENDER_LABELS[st.gender]}</Td>
                            <Td>{st.status === 'ACTIVE' ? <Badge color="green">{STUDENT_STATUS[st.status]}</Badge> : <Badge>{STUDENT_STATUS[st.status]}</Badge>}</Td>
                          </tr>
                        ))}
                      </tbody>
                    </Table>
                  )}
                </DataState>
              </Card>
            )}
            {editing && <SectionForm initial={s} onClose={() => setEditing(false)} onSaved={q.reload} />}
            {addSubject && (
              <AddSubject
                sectionId={s.id}
                options={(subjects.data ?? []).filter((x) => !s.subjects.some((y) => y.subject.id === x.id))}
                onClose={() => setAddSubject(false)}
                onSaved={q.reload}
              />
            )}
            {enrollOpen && (
              <EnrollModal
                sectionId={s.id}
                yearName={s.year.name}
                onClose={() => setEnrollOpen(false)}
                onSaved={() => {
                  q.reload();
                  students.reload();
                }}
              />
            )}
          </div>
        );
      }}
    </DataState>
  );
}

function AddSubject({ sectionId, options, onClose, onSaved }: { sectionId: string; options: { id: string; name: string }[]; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [f, setF] = useState({ subjectId: '', weeklyPeriods: 2, coefficient: 1 });
  const save = async () => {
    try {
      await api.post(`/sections/${sectionId}/subjects`, f);
      fb.success(tx('تمت إضافة المادة للشعبة'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('إضافة مادة للشعبة')} footer={<><Button onClick={save} disabled={!f.subjectId}>{tx('إضافة')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={tx('المادة')} required className="sm:col-span-3">
          <Select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })} placeholder={tx('اختر المادة')} options={options.map((o) => ({ value: o.id, label: o.name }))} />
        </Field>
        <Field label={tx('الحصص الأسبوعية')}>
          <Input type="number" min={0} max={20} value={f.weeklyPeriods} onChange={(e) => setF({ ...f, weeklyPeriods: Number(e.target.value) })} />
        </Field>
        <Field label={tx('المعامل')}>
          <Input type="number" step="0.5" min={0} max={10} value={f.coefficient} onChange={(e) => setF({ ...f, coefficient: Number(e.target.value) })} />
        </Field>
      </div>
    </Modal>
  );
}

function EnrollModal({ sectionId, yearName, onClose, onSaved }: { sectionId: string; yearName: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [picked, setPicked] = useState<{ id: string; fullName: string; section: { name: string; gradeLevel: { name: string } } | null }[]>([]);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      const r = await api.post<{ message: string }>('/enrollments', { sectionId, studentIds: picked.map((p) => p.id) });
      fb.success(r.message);
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('تسجيل طلاب في الشعبة')} size="lg" footer={<><Button onClick={save} loading={saving} disabled={!picked.length}>{tx('تسجيل ({0})', picked.length)}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-500">{tx('ابحث عن الطلاب وأضفهم. الطالب المسجل في شعبة أخرى في سنة {0} سيُنقل إلى هذه الشعبة.', yearName)}</p>
        <StudentPicker exclude={picked.map((p) => p.id)} onPick={(s) => setPicked([...picked, s])} />
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {picked.map((p) => (
            <li key={p.id} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>
                {p.fullName} {p.section && <span className="text-xs text-amber-700">{tx('(حالياً: {0} {1})', p.section.gradeLevel.name, p.section.name)}</span>}
              </span>
              <button onClick={() => setPicked(picked.filter((x) => x.id !== p.id))} className="text-red-500" aria-label={tx('إزالة')}>
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
          {!picked.length && <li className="px-3 py-4 text-center text-sm text-slate-400">{tx('لم يُختر أي طالب')}</li>}
        </ul>
      </div>
    </Modal>
  );
}
