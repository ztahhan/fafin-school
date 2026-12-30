'use client';
import { tx } from '@/lib/i18n';
import { Fragment, useState } from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { ASSESSMENT_STATUS, ATTENDANCE_COLORS, ATTENDANCE_LABELS, fmtDate, fmtDateTime, fmtNum, GENDER_LABELS, HOMEWORK_STATUS, NOTE_CATEGORIES, ROLE_LABELS, scoreColor, STUDENT_STATUS } from '@/lib/format';
import { useFeedback } from './feedback';
import { HomeworkState, HomeworkSubmit, Stars } from './homework-work';
import { PhoneText } from './phone';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Modal, Select, StatCard, Table, Td, Textarea, Th } from './ui';
import { periodLabel } from './lessons';
import { sectionLabel } from './pickers';

// ===================================================================== العلامات
export interface StudentGradesData {
  enrollment: { section: { id: string; name: string; gradeLevel: { name: string } } } | null;
  terms: { id: string; name: string; weight: number }[];
  passMark: number;
  result: {
    subjects: { sectionSubjectId: string; subjectName: string; coefficient: number; terms: Record<string, number | null>; year: number | null }[];
    termOverall: Record<string, number | null>;
    yearOverall: number | null;
    passed: boolean | null;
  } | null;
  rank: { rank: number | null; of: number } | null;
  assessments: { id: string; title: string; typeLabel: string; date: string; maxScore: number; weight: number; status: string; subject: string; sectionSubjectId: string; term: { id: string; name: string }; score: { value: number | null; absent: boolean; comment: string | null } | null }[];
}

export function StudentGrades({ studentId }: { studentId: string }) {
  const { me } = useSession();
  const q = useApi<StudentGradesData>(`/grades/student/${studentId}`);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <DataState {...q}>
      {(d) => {
        if (!d.enrollment) return <Empty text={tx('الطالب غير مسجل في صف خلال السنة الحالية')} />;
        const r = d.result;
        return (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label={tx('المعدل العام')} value={<span className={scoreColor(r?.yearOverall, d.passMark)}>{fmtNum(r?.yearOverall)}</span>} />
              {d.terms.map((t) => (
                <StatCard key={t.id} label={tx('معدل {0}', t.name)} value={<span className={scoreColor(r?.termOverall[t.id], d.passMark)}>{fmtNum(r?.termOverall[t.id])}</span>} />
              ))}
              {d.rank && <StatCard label={tx('الترتيب في الصف')} value={d.rank.rank ? `${d.rank.rank} / ${d.rank.of}` : '—'} />}
            </div>
            {me.role === 'PARENT' && <p className="text-xs text-slate-500">{tx('تظهر هنا العلامات المعتمدة من الإدارة فقط.')}</p>}
            {me.role !== 'PARENT' && <p className="text-xs text-slate-500">{tx('المعدلات تشمل العلامات غير المعتمدة بعد (مسودة/بانتظار الاعتماد).')}</p>}
            <Card padded={false} title={tx('المعدلات حسب المادة')}>
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('المادة')}</Th>
                    <Th>{tx('المعامل')}</Th>
                    {d.terms.map((t) => (
                      <Th key={t.id}>{t.name}</Th>
                    ))}
                    <Th>{tx('المعدل السنوي')}</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody>
                  {(r?.subjects ?? []).map((s) => {
                    const items = d.assessments.filter((a) => a.sectionSubjectId === s.sectionSubjectId);
                    const isOpen = open === s.sectionSubjectId;
                    return (
                      <Fragment key={s.sectionSubjectId}>
                        <tr className="hover:bg-slate-50">
                          <Td className="font-medium">{s.subjectName}</Td>
                          <Td className="tabular">{s.coefficient}</Td>
                          {d.terms.map((t) => (
                            <Td key={t.id} className={`tabular font-semibold ${scoreColor(s.terms[t.id], d.passMark)}`}>
                              {fmtNum(s.terms[t.id])}
                            </Td>
                          ))}
                          <Td className={`tabular font-bold ${scoreColor(s.year, d.passMark)}`}>{fmtNum(s.year)}</Td>
                          <Td>
                            {items.length > 0 && (
                              <button onClick={() => setOpen(isOpen ? null : s.sectionSubjectId)} className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline">
                                {tx('التفاصيل ({0})', items.length)} {isOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                              </button>
                            )}
                          </Td>
                        </tr>
                        {isOpen && (
                          <tr>
                            <td colSpan={d.terms.length + 4} className="bg-slate-50 px-3 py-2">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-slate-500">
                                    <th className="p-1 text-start">{tx('التقييم')}</th>
                                    <th className="p-1 text-start">{tx('النوع')}</th>
                                    <th className="p-1 text-start">{tx('الفصل')}</th>
                                    <th className="p-1 text-start">{tx('التاريخ')}</th>
                                    <th className="p-1 text-start">{tx('العلامة')}</th>
                                    <th className="p-1 text-start">{tx('الوزن')}</th>
                                    {me.role !== 'PARENT' && <th className="p-1 text-start">{tx('الحالة')}</th>}
                                  </tr>
                                </thead>
                                <tbody>
                                  {items.map((a) => (
                                    <tr key={a.id} className="border-t border-slate-200">
                                      <td className="p-1">{a.title}</td>
                                      <td className="p-1">{a.typeLabel}</td>
                                      <td className="p-1">{a.term.name}</td>
                                      <td className="p-1">{fmtDate(a.date)}</td>
                                      <td className="p-1 tabular font-semibold">{a.score?.absent ? <Badge color="red">{tx('غائب')}</Badge> : a.score?.value != null ? `${a.score.value} / ${a.maxScore}` : '—'}</td>
                                      <td className="p-1 tabular">{a.weight}%</td>
                                      {me.role !== 'PARENT' && (
                                        <td className="p-1">
                                          <Badge color={a.status === 'APPROVED' ? 'green' : a.status === 'SUBMITTED' ? 'amber' : 'gray'}>{ASSESSMENT_STATUS[a.status]}</Badge>
                                        </td>
                                      )}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                  <tr className="bg-brand-50/60 font-bold">
                    <Td>{tx('المعدل العام')}</Td>
                    <Td />
                    {d.terms.map((t) => (
                      <Td key={t.id} className={`tabular ${scoreColor(r?.termOverall[t.id], d.passMark)}`}>
                        {fmtNum(r?.termOverall[t.id])}
                      </Td>
                    ))}
                    <Td className={`tabular ${scoreColor(r?.yearOverall, d.passMark)}`}>{fmtNum(r?.yearOverall)}</Td>
                    <Td />
                  </tr>
                </tbody>
              </Table>
            </Card>
          </div>
        );
      }}
    </DataState>
  );
}

// ===================================================================== الحضور
interface AttendanceData {
  summary: Record<string, number>;
  total: number;
  attendanceRate: number | null;
  records: { id: string; status: string; label: string; note: string | null; date: string; periodNo: number; startsAt?: string | null; subject: string | null }[];
}
export function StudentAttendance({ studentId }: { studentId: string }) {
  const q = useApi<AttendanceData>(`/attendance/student/${studentId}`);
  return (
    <DataState {...q}>
      {(d) => (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatCard label={tx('نسبة الحضور')} value={d.attendanceRate != null ? `${d.attendanceRate}%` : '—'} color="green" />
            <StatCard label={tx('حضور')} value={d.summary.PRESENT ?? 0} />
            <StatCard label={tx('غياب')} value={d.summary.ABSENT ?? 0} color="red" />
            <StatCard label={tx('تأخر')} value={d.summary.LATE ?? 0} color="amber" />
            <StatCard label={tx('غياب مبرر')} value={d.summary.EXCUSED ?? 0} color="blue" />
          </div>
          <Card padded={false} title={tx('سجل الغياب والتأخر')}>
            {d.records.length === 0 ? (
              <Empty text={tx('لا يوجد غياب أو تأخر مسجل 🎉')} />
            ) : (
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('التاريخ')}</Th>
                    <Th>{tx('الحصة')}</Th>
                    <Th>{tx('المادة')}</Th>
                    <Th>{tx('الحالة')}</Th>
                    <Th>{tx('ملاحظة')}</Th>
                  </tr>
                </thead>
                <tbody>
                  {d.records.map((r) => (
                    <tr key={r.id}>
                      <Td>{fmtDate(r.date)}</Td>
                      <Td className="tabular">{periodLabel(r.periodNo, r.startsAt)}</Td>
                      <Td>{r.subject ?? '—'}</Td>
                      <Td>
                        <Badge color={ATTENDANCE_COLORS[r.status]}>{ATTENDANCE_LABELS[r.status]}</Badge>
                      </Td>
                      <Td className="text-slate-500">{r.note ?? ''}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </DataState>
  );
}

// ===================================================================== الملاحظات
interface Note {
  id: string;
  category: string;
  categoryLabel: string;
  content: string;
  visibleToParent: boolean;
  createdAt: string;
  student: { id: string; fullName: string };
  author: { id: string; fullName: string; role: string } | null;
}

export function NoteForm({ open, onClose, studentId, note, onSaved }: { open: boolean; onClose: () => void; studentId?: string; note?: Note | null; onSaved: () => void }) {
  const fb = useFeedback();
  const [category, setCategory] = useState(note?.category ?? 'GENERAL');
  const [content, setContent] = useState(note?.content ?? '');
  const [visible, setVisible] = useState(note?.visibleToParent ?? true);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!content.trim()) return fb.error(new Error(tx('اكتب نص الملاحظة')));
    setSaving(true);
    try {
      if (note) await api.patch(`/notes/${note.id}`, { category, content, visibleToParent: visible });
      else await api.post('/notes', { studentId, category, content, visibleToParent: visible });
      fb.success(note ? tx('تم تعديل الملاحظة') : tx('تمت إضافة الملاحظة'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={note ? tx('تعديل الملاحظة') : tx('ملاحظة تربوية جديدة')}
      footer={
        <>
          <Button onClick={save} loading={saving}>
            {tx('حفظ')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('إلغاء')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={tx('التصنيف')}>
          <Select value={category} onChange={(e) => setCategory(e.target.value)} options={Object.entries(NOTE_CATEGORIES).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label={tx('نص الملاحظة')} required>
          <Textarea rows={4} value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
        <Checkbox label={tx('إظهار الملاحظة لولي الأمر (سيصله إشعار)')} checked={visible} onChange={setVisible} />
      </div>
    </Modal>
  );
}

export function NotesList({ query, showStudent, canAdd, studentId }: { query: string; showStudent?: boolean; canAdd?: boolean; studentId?: string }) {
  const { me, can } = useSession();
  const fb = useFeedback();
  const q = useApi<Note[]>(`/notes${query}`);
  const [form, setForm] = useState<{ open: boolean; note?: Note | null }>({ open: false });
  const remove = async (n: Note) => {
    if (!(await fb.confirm({ title: tx('حذف الملاحظة'), message: tx('هل أنت متأكد من حذف هذه الملاحظة؟ سيُحفظ نصها في سجل العمليات.'), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/notes/${n.id}`);
      fb.success(tx('تم حذف الملاحظة'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const colors: Record<string, 'green' | 'red' | 'amber' | 'blue' | 'gray' | 'purple'> = { POSITIVE: 'green', BEHAVIOR: 'red', ACADEMIC: 'blue', HEALTH: 'purple', GENERAL: 'gray' };
  return (
    <div>
      {canAdd && can('notes.manage') && me.role !== 'PARENT' && studentId && (
        <div className="mb-3">
          <Button onClick={() => setForm({ open: true, note: null })}>
            <Plus className="h-4 w-4" /> {tx('إضافة ملاحظة')}
          </Button>
        </div>
      )}
      <DataState {...q} empty={(d) => d.length === 0}>
        {(notes) => (
          <div className="space-y-3">
            {notes.map((n) => (
              <div key={n.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <Badge color={colors[n.category]}>{n.categoryLabel}</Badge>
                  {showStudent && <span className="font-semibold text-slate-700">{n.student.fullName}</span>}
                  <span>
                    {n.author?.fullName ?? '—'} ({ROLE_LABELS[n.author?.role ?? ''] ?? ''})
                  </span>
                  <span>· {fmtDateTime(n.createdAt)}</span>
                  {me.role !== 'PARENT' && (n.visibleToParent ? <Badge color="brand">{tx('ظاهرة لولي الأمر')}</Badge> : <Badge>{tx('داخلية')}</Badge>)}
                  {(me.role === 'ADMIN' || n.author?.id === me.id) && me.role !== 'PARENT' && (
                    <span className="ms-auto flex gap-1">
                      <button className="rounded p-1 hover:bg-slate-100" onClick={() => setForm({ open: true, note: n })} aria-label={tx('تعديل')}>
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button className="rounded p-1 text-red-500 hover:bg-red-50" onClick={() => remove(n)} aria-label={tx('حذف')}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-sm text-slate-700">{n.content}</p>
              </div>
            ))}
          </div>
        )}
      </DataState>
      {form.open && <NoteForm open onClose={() => setForm({ open: false })} studentId={studentId} note={form.note} onSaved={q.reload} />}
    </div>
  );
}

// ===================================================================== الواجبات (ولي الأمر)
interface ParentHomework {
  id: string;
  title: string;
  description: string | null;
  dueDate: string;
  sectionSubject: { subject: { name: string } };
  teacher: { user: { fullName: string } } | null;
  attachments: { id: string; originalName: string }[];
  children: { studentId: string; status: string; state: string; last: { score: number | null; stars: number | null; feedback: string | null } | null }[];
}
export function ParentHomeworkList({ studentId }: { studentId?: string }) {
  const { me } = useSession();
  const [open, setOpen] = useState<{ id: string; studentId: string } | null>(null);
  const q = useApi<ParentHomework[]>(`/homework${studentId ? `?studentId=${studentId}` : ''}`);
  return (
    <DataState {...q} empty={(d) => d.length === 0}>
      {(items) => (
        <div className="grid gap-3 md:grid-cols-2">
          {items.map((h) => {
            const mine = (h.children ?? []).find((c) => !studentId || c.studentId === studentId);
            return (
              <div key={h.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="mb-1 flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-medium text-brand-700">{h.sectionSubject.subject.name}</div>
                    <div className="font-semibold text-slate-800">{h.title}</div>
                  </div>
                  {mine && <HomeworkState state={mine.state} />}
                </div>
                {h.description && <p className="mb-2 whitespace-pre-line text-sm text-slate-600">{h.description}</p>}
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <span>{tx('موعد التسليم:')} <b className="text-slate-700">{fmtDateTime(h.dueDate)}</b></span>
                  {h.teacher && <span>{h.teacher.user.fullName}</span>}
                </div>
                {h.attachments.length > 0 && <AttachmentLinks files={h.attachments} />}
                {!!mine?.last?.stars && <div className="mt-2"><Stars n={mine.last.stars} /></div>}
                {mine?.last?.feedback && <p className="mt-2 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-950">{mine.last.feedback}</p>}
                {mine && me.role === 'PARENT' && <Button size="sm" className="mt-3" variant={['PENDING', 'RESUBMIT'].includes(mine.state) ? 'primary' : 'secondary'} onClick={() => setOpen({ id: h.id, studentId: mine.studentId })}>{mine.state === 'RESUBMIT' ? tx('إعادة الحل') : mine.state === 'PENDING' ? tx('تسليم الحل') : tx('التفاصيل')}</Button>}
              </div>
            );
          })}
          {open && <HomeworkSubmit {...open} onClose={() => setOpen(null)} onSaved={q.reload} />}
        </div>
      )}
    </DataState>
  );
}

export function AttachmentLinks({ files }: { files: { id: string; originalName: string }[] }) {
  const fb = useFeedback();
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((f) => (
        <button
          key={f.id}
          type="button"
          onClick={() => import('@/lib/api').then(({ downloadFile }) => downloadFile(`/files/${f.id}`, f.originalName).catch(fb.error))}
          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-brand-700 hover:bg-brand-50"
        >
          📎 {f.originalName}
        </button>
      ))}
    </div>
  );
}

// ===================================================================== بطاقة معلومات الطالب
export interface StudentFull {
  id: string;
  studentNumber: string;
  fullName: string;
  firstName: string;
  fatherName: string;
  lastName: string;
  motherName: string | null;
  gender: string;
  birthDate: string | null;
  birthPlace: string | null;
  nationality: string | null;
  nationalId?: string | null;
  address: string | null;
  phone: string | null;
  healthNotes: string | null;
  enrollmentDate: string;
  status: string;
  archiveReason: string | null;
  enrollments: { id: string; year: { id: string; name: string; isCurrent: boolean; status: string }; section: { id: string; name: string; gradeLevel: { name: string } } }[];
  guardians: { relation: string; isPrimary: boolean; guardian: { id: string; user: { id: string; fullName: string; phone: string | null; email: string | null } } }[];
}

export function StudentInfo({ s }: { s: StudentFull }) {
  const rows: [string, React.ReactNode][] = [
    [tx('رقم الطالب'), s.studentNumber],
    [tx('الاسم الكامل'), s.fullName],
    [tx('اسم الأم'), s.motherName],
    [tx('الجنس'), GENDER_LABELS[s.gender]],
    [tx('تاريخ الميلاد'), fmtDate(s.birthDate)],
    [tx('مكان الميلاد'), s.birthPlace],
    [tx('الجنسية'), s.nationality],
    ...(s.nationalId !== undefined ? ([[tx('الرقم الوطني'), s.nationalId]] as [string, React.ReactNode][]) : []),
    [tx('العنوان'), s.address],
    [tx('الهاتف'), s.phone && <PhoneText key="p" value={s.phone} />],
    [tx('تاريخ التسجيل'), fmtDate(s.enrollmentDate)],
    [tx('الحالة'), <Badge key="s" color={s.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[s.status]}</Badge>],
  ];
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card title={tx('البيانات الشخصية')} className="lg:col-span-2">
        <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-3 border-b border-slate-100 pb-2 text-sm">
              <dt className="text-slate-500">{k}</dt>
              <dd className="font-medium text-slate-800">{v || '—'}</dd>
            </div>
          ))}
        </dl>
        {s.healthNotes && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('ملاحظات صحية: {0}', s.healthNotes)}</div>}
        {s.archiveReason && <div className="mt-3 rounded-lg bg-slate-100 p-3 text-sm text-slate-600">{tx('سبب الأرشفة: {0}', s.archiveReason)}</div>}
      </Card>
      <div className="space-y-4">
        <Card title={tx('السجل الدراسي')}>
          {s.enrollments.length === 0 && <p className="text-sm text-slate-400">{tx('غير مسجل في أي صف')}</p>}
          <ul className="space-y-2 text-sm">
            {s.enrollments.map((e) => (
              <li key={e.id} className="flex items-center justify-between">
                <span>
                  {sectionLabel(e.section)}
                </span>
                <span className="flex items-center gap-1 text-xs text-slate-500">
                  {e.year.name} {e.year.isCurrent && <Badge color="brand">{tx('الحالية')}</Badge>} {e.year.status === 'ARCHIVED' && <Badge>{tx('مؤرشفة')}</Badge>}
                </span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={tx('أولياء الأمور')}>
          {s.guardians.length === 0 && <p className="text-sm text-slate-400">{tx('لا يوجد ولي أمر مرتبط')}</p>}
          <ul className="space-y-2 text-sm">
            {s.guardians.map((g) => (
              <li key={g.guardian.id}>
                <div className="font-medium">
                  {g.guardian.user.fullName} <span className="text-xs text-slate-500">({g.relation})</span> {g.isPrimary && <Badge color="brand">{tx('أساسي')}</Badge>}
                </div>
                {g.guardian.user.phone && (
                  <div className="text-xs text-slate-500">
                    <PhoneText value={g.guardian.user.phone} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
