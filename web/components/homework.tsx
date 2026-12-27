'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useEffect, useState } from 'react';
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
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Select, Table, Td, Textarea, Th, cn } from './ui';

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
  _count: { statuses: number };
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
          <SectionSelect value={sectionId} onChange={setSectionId} placeholder={tx('كل المستويات')} className="w-56" />
          <Select value={when} onChange={(e) => setWhen(e.target.value)} className="w-44" options={[{ value: '', label: tx('كل الواجبات') }, { value: 'upcoming', label: tx('القادمة') }, { value: 'past', label: tx('المنتهية') }]} />
        </div>
        <DataState {...q} empty={(d) => d.length === 0}>
          {(rows) => (
            <Table>
              <thead>
                <tr>
                  <Th>{tx('الواجب')}</Th>
                  <Th>{tx('المادة')}</Th>
                  <Th>{tx('المستوى')}</Th>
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
  });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (initial) up.setFiles(initial.attachments.map((a) => ({ id: a.id, originalName: a.originalName, size: a.size })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial]);
  const save = async () => {
    if (!f.dueDate) return fb.error(new Error(tx('حدد موعد التسليم')));
    setSaving(true);
    try {
      const body = { title: f.title, description: f.description || undefined, dueDate: new Date(f.dueDate).toISOString(), attachmentIds: up.files.map((x) => x.id) };
      if (initial) await api.patch(`/homework/${initial.id}`, body);
      else await api.post('/homework', { ...body, sectionSubjectId: f.sectionSubjectId });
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
        {!initial && (
          <Field label={tx('المادة والمستوى')} required>
            <Select value={f.sectionSubjectId} onChange={(e) => setF({ ...f, sectionSubjectId: e.target.value })} placeholder={tx('اختر')} options={options.map((o) => ({ value: o.id, label: o.label }))} />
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
  students?: { id: string; fullName: string; studentNumber: string; status: string; note: string | null }[];
}
export function HomeworkDetail({ id, backHref, options }: { id: string; backHref: string; options?: SSOption[] }) {
  const { can } = useSession();
  const fb = useFeedback();
  const router = useRouter();
  const q = useApi<HWDetail>(`/homework/${id}`);
  const [rows, setRows] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (q.data?.students) setRows(Object.fromEntries(q.data.students.map((s) => [s.id, s.status])));
  }, [q.data]);
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/homework/${id}/statuses`, { items: Object.entries(rows).filter(([, s]) => s !== 'PENDING').map(([studentId, status]) => ({ studentId, status })) });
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
                  </tr>
                </thead>
                <tbody>
                  {h.students.map((s) => (
                    <tr key={s.id}>
                      <Td className="font-medium">{s.fullName}</Td>
                      <Td>
                        {editable ? (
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
                          <Badge>{HOMEWORK_STATUS[s.status]}</Badge>
                        )}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
          {editing && options && <HomeworkForm options={options} initial={h} onClose={() => setEditing(false)} onSaved={q.reload} />}
        </div>
      )}
    </DataState>
  );
}
