'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { HomeworkState, ReviewSubmissions, Submission } from './homework-work';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { fmtDateTime, HOMEWORK_STATUS } from '@/lib/format';
import { useFeedback } from './feedback';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { AttachmentLinks } from './student';
import { sectionLabel, SectionSelect } from './pickers';
import type { SSOption } from './assessments';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th, cn } from './ui';

interface HW {
  id: string;
  title: string;
  description: string | null;
  dueDate: string;
  assignedAt: string;
  sectionSubjectId: string;
  sectionSubject: { subject: { name: string }; section: { id: string; name: string; gradeLevel: { name: string } } };
  teacher: { user: { fullName: string } } | null;
  attachments: { id: string; originalName: string; size: number; mimeType: string }[];
  _count: { statuses: number; submissions?: number };
  targets?: { studentId: string }[];
  maxScore: number | null;
  allowLate: boolean;
  allowResubmit: boolean;
}

export function HomeworkList({ base, options }: { base: string; options?: SSOption[] }) {
  const { can } = useSession();
  const [sectionId, setSectionId] = useState('');
  const [when, setWhen] = useState('');
  const q = useApi<HW[]>(`/homework${qs({ sectionId, when })}`);
  const [form, setForm] = useState<HW | null | undefined>(undefined);
  const now = Date.now();
  return (
    <div>
      <PageHeader
        title={tx('الواجبات')}
        subtitle={tx('الواجبات المنزلية ومواعيد التسليم')}
        actions={
          can('homework.manage') && options && (
            <Button onClick={() => setForm(null)}>
              <Plus className="h-4 w-4" /> {tx('واجب جديد')}
            </Button>
          )
        }
      />
      <Card padded={false}>
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل الصفوف')} className="w-56" />
          <Select aria-label={tx('كل الواجبات')} value={when} onChange={(e) => setWhen(e.target.value)} className="w-44" options={[{ value: '', label: tx('كل الواجبات') }, { value: 'upcoming', label: tx('القادمة') }, { value: 'past', label: tx('المنتهية') }]} />
        </div>
        <DataState {...q} empty={(d) => d.length === 0}>
          {(rows) => (
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الواجب')}</Th>
                  <Th>{tx('المادة')}</Th>
                  <Th>{tx('الصف')}</Th>
                  <Th>{tx('الأستاذ')}</Th>
                  <Th>{tx('موعد التسليم')}</Th>
                  <Th>{tx('مرفقات')}</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50">
                    <Td className="font-medium">
                      <Link href={`${base}/${h.id}`} className="text-brand-700 hover:underline">
                        {h.title}
                      </Link>
                    </Td>
                    <Td>{h.sectionSubject.subject.name}</Td>
                    <Td>{sectionLabel(h.sectionSubject.section)}</Td>
                    <Td className="text-slate-500">{h.teacher?.user.fullName ?? '—'}</Td>
                    <Td>
                      <span className={cn(new Date(h.dueDate).getTime() < now ? 'text-slate-500' : 'font-semibold text-brand-700')}>{fmtDateTime(h.dueDate)}</span>
                    </Td>
                    <Td className="tabular">{h.attachments.length || '—'}</Td>
                    <Td>
                      <Link href={`${base}/${h.id}`} className="text-xs text-brand-700 hover:underline">
                        {tx('التسليم والتفاصيل')}
                      </Link>
                      {!!h._count.submissions && <span className="ms-2"><Badge color="amber">{tx('للتصحيح: {0}', h._count.submissions)}</Badge></span>}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      {form !== undefined && options && <HomeworkForm options={options} initial={form} onClose={() => setForm(undefined)} onSaved={q.reload} />}
    </div>
  );
}

export function HomeworkForm({ options, initial, onClose, onSaved }: { options: SSOption[]; initial: HW | null; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const up = useUploadsHook();
  const [f, setF] = useState({
    sectionSubjectId: initial?.sectionSubjectId ?? '',
    title: initial?.title ?? '',
    description: initial?.description ?? '',
    dueDate: initial ? (() => { const d = new Date(initial.dueDate); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); })() : '',
    maxScore: initial?.maxScore ? String(initial.maxScore) : '',
    allowLate: initial?.allowLate ?? true,
    allowResubmit: initial?.allowResubmit ?? true,
    also: [] as string[],
    some: !!initial?.targets?.length,
    students: initial?.targets?.map((t) => t.studentId) ?? ([] as string[]),
  });
  const chosen = options.find((o) => o.id === f.sectionSubjectId);
  const twins = initial ? [] : options.filter((o) => o.id !== f.sectionSubjectId && o.subject && o.subject === chosen?.subject);
  const people = useApi<{ id: string; fullName: string }[]>(f.some && (initial?.sectionSubject.section.id ?? chosen?.sectionId) ? `/sections/${initial?.sectionSubject.section.id ?? chosen?.sectionId}/students` : null);
  const flip = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (initial) up.setFiles(initial.attachments.map((a) => ({ id: a.id, originalName: a.originalName, size: a.size })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const save = async () => {
    if (!f.dueDate) return fb.error(new Error(tx('حدد موعد التسليم')));
    setSaving(true);
    try {
      const body = { title: f.title, description: f.description || null, dueDate: new Date(f.dueDate).toISOString(), attachmentIds: up.files.map((x) => x.id), maxScore: f.maxScore ? Number(f.maxScore) : null, allowLate: f.allowLate, allowResubmit: f.allowResubmit, studentIds: f.some ? f.students : [] };
      if (initial) await api.patch(`/homework/${initial.id}`, body);
      else await api.post('/homework', { ...body, sectionSubjectId: f.sectionSubjectId, ...(f.also.length && !f.some ? { alsoSectionSubjectIds: f.also } : {}) });
      fb.success(initial ? tx('تم تعديل الواجب') : tx('تم نشر الواجب وإشعار أولياء الأمور'));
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
      open
      onClose={onClose}
      title={initial ? tx('تعديل الواجب') : tx('واجب جديد')}
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={!f.title.trim() || (!initial && !f.sectionSubjectId) || (f.some && !f.students.length)}>
            {tx('حفظ')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('إلغاء')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!initial && (
          <Field label={tx('المادة والصف')} required>
            <Select value={f.sectionSubjectId} onChange={(e) => setF({ ...f, sectionSubjectId: e.target.value, also: [], students: [] })} placeholder={tx('اختر')} options={options.map((o) => ({ value: o.id, label: o.label }))} />
          </Field>
        )}
        <Field label={tx('عنوان الواجب')} required>
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label={tx('التفاصيل والتعليمات')}>
          <Textarea rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label={tx('موعد التسليم')} required>
          <Input type="datetime-local" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
        <div className="grid items-end gap-3 sm:grid-cols-2">
          <Field label={tx('العلامة العظمى')} hint={tx('فارغة: يُصحح بالنجوم والملاحظة')}><Input type="number" min={1} max={1000} value={f.maxScore} onChange={(e) => setF({ ...f, maxScore: e.target.value })} /></Field>
          <div className="flex flex-col gap-2 pb-2"><Checkbox label={tx('يُقبل التسليم المتأخر')} checked={f.allowLate} onChange={(allowLate) => setF({ ...f, allowLate })} /><Checkbox label={tx('يمكن استبدال الحل قبل تصحيحه')} checked={f.allowResubmit} onChange={(allowResubmit) => setF({ ...f, allowResubmit })} /></div>
        </div>
        {!!twins.length && !f.some && <div className="flex flex-col gap-2 rounded-lg bg-slate-50 p-3"><div className="text-sm font-medium">{tx('أرسله أيضاً إلى')}</div>{twins.map((o) => <Checkbox key={o.id} label={o.label} checked={f.also.includes(o.id)} onChange={(on) => setF({ ...f, also: flip(f.also, o.id, on) })} />)}</div>}
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <Checkbox label={tx('لطلاب مختارين فقط')} checked={f.some} onChange={(some) => setF({ ...f, some })} />
          {f.some && <div className="grid max-h-44 gap-2 overflow-y-auto sm:grid-cols-2">{(people.data ?? []).map((s) => <Checkbox key={s.id} label={s.fullName} checked={f.students.includes(s.id)} onChange={(on) => setF({ ...f, students: flip(f.students, s.id, on) })} />)}{people.data?.length === 0 && <p className="text-sm text-slate-600">{tx('لا يوجد طلاب في هذا الصف')}</p>}</div>}
        </div>
        <Field label={tx('المرفقات')} hint={tx('PDF، صور، Word، Excel، PowerPoint (حتى 10 م.ب للملف)')}>
          <div className="space-y-2">
            <FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((x) => x.id !== id))} />
            <UploadButton onFiles={up.add} busy={up.busy} />
          </div>
        </Field>
      </div>
    </Modal>
  );
}

interface HWDetail extends HW {
  students?: { id: string; fullName: string; studentNumber: string; status: string; state: string; note: string | null; submissions: Submission[] }[];
}
export function HomeworkDetail({ id, backHref, options }: { id: string; backHref: string; options?: SSOption[] }) {
  const { can } = useSession();
  const fb = useFeedback();
  const router = useRouter();
  const q = useApi<HWDetail>(`/homework/${id}`);
  const [rows, setRows] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [review, setReview] = useState<string | null>(null);
  const reviewed = q.data?.students?.find((s) => s.id === review);
  useEffect(() => {
    if (q.data?.students) setRows(Object.fromEntries(q.data.students.map((s) => [s.id, s.status])));
  }, [q.data]);
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/homework/${id}/statuses`, { items: Object.entries(rows).filter(([sid, s]) => s !== 'PENDING' && !q.data?.students?.find((x) => x.id === sid)?.submissions.length).map(([studentId, status]) => ({ studentId, status })) });
      fb.success(tx('تم حفظ حالة التسليم'));
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!(await fb.confirm({ title: tx('حذف الواجب'), message: tx('سيتم حذف الواجب وحالات التسليم المرتبطة به.'), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/homework/${id}`);
      fb.success(tx('تم حذف الواجب'));
      router.push(backHref);
    } catch (e) {
      fb.error(e);
    }
  };
  const editable = can('homework.manage') && !!options;
  return (
    <DataState {...q}>
      {(h) => (
        <div>
          <PageHeader
            back={backHref}
            title={h.title}
            subtitle={tx('{0} — {1} — التسليم: {2}', h.sectionSubject.subject.name, sectionLabel(h.sectionSubject.section), fmtDateTime(h.dueDate))}
            actions={
              editable && (
                <>
                  <Button variant="secondary" onClick={() => setEditing(true)}>
                    <Pencil className="h-4 w-4" /> {tx('تعديل')}
                  </Button>
                  <Button variant="ghost" className="text-red-600" onClick={remove}>
                    <Trash2 className="h-4 w-4" /> {tx('حذف')}
                  </Button>
                </>
              )
            }
          />
          <Card className="mb-4">
            {h.description ? <p className="whitespace-pre-line text-sm text-slate-700">{h.description}</p> : <p className="text-sm text-slate-400">{tx('لا توجد تفاصيل')}</p>}
            {h.attachments.length > 0 && <AttachmentLinks files={h.attachments} />}
            <div className="mt-2 text-xs text-slate-400">
              {tx('{0} · نُشر {1}', h.teacher?.user.fullName, fmtDateTime(h.assignedAt))}
            </div>
          </Card>
          {h.students && (
            <Card
              padded={false}
              title={tx('متابعة التسليم')}
              actions={
                editable && (
                  <Button onClick={save} loading={saving}>
                    <Save className="h-4 w-4" /> {tx('حفظ')}
                  </Button>
                )
              }
            >
              <Table>
                <thead>
                  <tr>
                    <Th>{tx('الطالب')}</Th>
                    <Th>{tx('الحالة')}</Th>
                    <Th>{tx('الحل')}</Th>
                    {editable && <Th>{tx('تسجيل يدوي')}</Th>}
                  </tr>
                </thead>
                <tbody>
                  {h.students.map((s) => (
                    <tr key={s.id}>
                      <Td className="font-medium">{s.fullName}</Td>
                      <Td><HomeworkState state={s.state} /></Td>
                      <Td>{s.submissions.length ? <Button size="sm" variant={['SUBMITTED', 'REVIEWING'].includes(s.submissions[0].status) ? 'primary' : 'secondary'} onClick={() => setReview(s.id)}>{editable && ['SUBMITTED', 'REVIEWING'].includes(s.submissions[0].status) ? tx('تصحيح') : tx('عرض')}</Button> : <span className="text-slate-400">—</span>}</Td>
                      {editable && <Td>
                        {!s.submissions.length ? (
                          <div className="flex flex-wrap gap-1">
                            {['SUBMITTED', 'LATE', 'MISSING'].map((st) => (
                              <button
                                key={st}
                                onClick={() => setRows({ ...rows, [s.id]: rows[s.id] === st ? 'PENDING' : st })}
                                className={cn(
                                  'rounded-md border px-2.5 py-1 text-xs',
                                  rows[s.id] === st ? (st === 'SUBMITTED' ? 'border-emerald-600 bg-emerald-700 text-white' : st === 'LATE' ? 'border-amber-500 bg-amber-700 text-white' : 'border-red-600 bg-red-600 text-white') : 'border-slate-200 text-slate-600',
                                )}
                              >
                                {HOMEWORK_STATUS[st]}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">{tx('من التسليم')}</span>
                        )}
                      </Td>}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
          {reviewed && <ReviewSubmissions key={reviewed.id} student={reviewed} maxScore={h.maxScore} editable={editable} onClose={() => setReview(null)} onSaved={q.reload} />}
          {editing && options && <HomeworkForm options={options} initial={h} onClose={() => setEditing(false)} onSaved={q.reload} />}
        </div>
      )}
    </DataState>
  );
}
