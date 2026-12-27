import { useEffect, useRef, useState } from 'react';
import { BookOpen, Paperclip, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import { api, openAttachment, uploadFile, Uploaded } from '../api';
import { fmtDateTime, HOMEWORK_STATUS } from '../format';
import { Badge, Card, confirmAction, DataState, Empty, Field, ListItem, Loader, NoTeaching, PageTitle, SectionChips, sectionLabel, Select, ssLabel, useApi, useApp } from '../ui';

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
  _count?: { statuses: number };
  students?: { id: string; fullName: string; studentNumber: string; status: string; note: string | null }[];
}

export function HomeworkScreen() {
  const { go, teaching, can } = useApp();
  const [sectionId, setSectionId] = useState('');
  const [when, setWhen] = useState('upcoming');
  const params = new URLSearchParams({ ...(sectionId ? { sectionId } : {}), ...(when ? { when } : {}) });
  const q = useApi<HW[]>(`/homework?${params}`);
  const now = Date.now();
  if (teaching && !teaching.sectionSubjects.length) return <NoTeaching />;
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="الواجبات والأنشطة" sub="نشر الواجبات ومتابعة تسليم الطلاب" />
        {can('homework.manage') && (
          <button className="btn btn-sm" onClick={() => go({ name: 'homeworkForm' })}>
            <Plus size={15} /> واجب جديد
          </button>
        )}
      </div>
      <div className="seg">
        {[['upcoming', 'القادمة'], ['past', 'المنتهية'], ['', 'الكل']].map(([v, l]) => (
          <button key={v} className={when === v ? 'active' : ''} onClick={() => setWhen(v)}>
            {l}
          </button>
        ))}
      </div>
      <SectionChips value={sectionId} onChange={setSectionId} all="كل مستوياتي" />
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد واجبات">
        {(rows) => (
          <Card className="flush">
            {rows.map((h) => (
              <ListItem
                key={h.id}
                icon={<BookOpen size={18} />}
                title={h.title}
                sub={`${h.sectionSubject.subject.name} — ${sectionLabel(h.sectionSubject.section)} · ${fmtDateTime(h.dueDate)}${h.attachments.length ? ` · ${h.attachments.length} مرفق` : ''}`}
                end={new Date(h.dueDate).getTime() < now ? <Badge>منتهٍ</Badge> : <Badge color="brand">قادم</Badge>}
                onClick={() => go({ name: 'homeworkDetail', id: h.id })}
              />
            ))}
          </Card>
        )}
      </DataState>
    </div>
  );
}

const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

/** نشر واجب (يُشعر أولياء أمور المستوى) أو تعديله */
export function HomeworkFormScreen({ id, ss }: { id?: string; ss?: string }) {
  const { teaching, back, go, toast } = useApp();
  const existing = useApi<HW>(id ? `/homework/${id}` : null);
  const [f, setF] = useState({ sectionSubjectId: ss ?? '', title: '', description: '', dueDate: '' });
  const [files, setFiles] = useState<Uploaded[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const h = existing.data;
    if (!h) return;
    setF({ sectionSubjectId: h.sectionSubjectId, title: h.title, description: h.description ?? '', dueDate: toLocalInput(h.dueDate) });
    setFiles(h.attachments.map((a) => ({ id: a.id, originalName: a.originalName, size: a.size })));
  }, [existing.data]);
  if (id && existing.loading && !existing.data) return <Loader />;
  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        const up = await uploadFile(file);
        setFiles((x) => [...x, up]);
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  const save = async () => {
    if (!id && !f.sectionSubjectId) return toast('اختر المادة والمستوى', 'err');
    if (!f.title.trim()) return toast('اكتب عنوان الواجب', 'err');
    if (!f.dueDate) return toast('حدد موعد التسليم', 'err');
    setSaving(true);
    try {
      const body = { title: f.title.trim(), description: f.description.trim() || undefined, dueDate: new Date(f.dueDate).toISOString(), attachmentIds: files.map((x) => x.id) };
      if (id) {
        await api.patch(`/homework/${id}`, body);
        toast('تم تعديل الواجب');
        back();
      } else {
        const r = await api.post<{ id: string }>('/homework', { ...body, sectionSubjectId: f.sectionSubjectId });
        toast('تم نشر الواجب وإشعار أولياء الأمور');
        back();
        if (r?.id) go({ name: 'homeworkDetail', id: r.id });
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="stack">
      <PageTitle title={id ? 'تعديل الواجب' : 'واجب جديد'} sub={id ? undefined : 'سيصل إشعار لأولياء أمور طلاب المستوى'} />
      <Card>
        {!id && (
          <Field label="المادة والمستوى">
            <Select value={f.sectionSubjectId} onChange={(v) => setF({ ...f, sectionSubjectId: v })} placeholder="اختر" options={(teaching?.sectionSubjects ?? []).map((s) => ({ value: s.id, label: ssLabel(s) }))} />
          </Field>
        )}
        <Field label="عنوان الواجب">
          <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="التفاصيل والتعليمات">
          <textarea className="input" rows={4} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <Field label="موعد التسليم">
          <input className="input" type="datetime-local" dir="ltr" value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        </Field>
        <Field label="المرفقات" hint="PDF، صور، Word، Excel، PowerPoint (حتى 10 م.ب للملف)">
          <div className="chips wrap">
            {files.map((x) => (
              <span key={x.id} className="chip">
                <Paperclip size={13} /> {x.originalName}
                <button onClick={() => setFiles(files.filter((y) => y.id !== x.id))} aria-label="إزالة">
                  <X size={13} />
                </button>
              </span>
            ))}
          </div>
          <input ref={fileRef} type="file" hidden accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,image/*" onChange={(e) => pick(e.target.files)} />
          <button className="btn btn-soft btn-sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
            <Paperclip size={14} /> {uploading ? 'جارٍ الرفع…' : 'إرفاق ملف'}
          </button>
        </Field>
        <button className="btn block" onClick={save} disabled={saving || uploading}>
          <Save size={16} /> {saving ? 'جارٍ الحفظ…' : id ? 'حفظ التعديلات' : 'نشر الواجب'}
        </button>
      </Card>
    </div>
  );
}

const HW_STATES = ['SUBMITTED', 'LATE', 'MISSING'] as const;

/** تفاصيل الواجب ومتابعة تسليم كل طالب (PUT /homework/:id/statuses) */
export function HomeworkDetailScreen({ id }: { id: string }) {
  const { go, back, toast, can } = useApp();
  const q = useApi<HW>(`/homework/${id}`);
  const [rows, setRows] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (q.data?.students) setRows(Object.fromEntries(q.data.students.map((s) => [s.id, s.status])));
  }, [q.data]);
  const editable = can('homework.manage');
  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/homework/${id}/statuses`, { items: Object.entries(rows).filter(([, s]) => s !== 'PENDING').map(([studentId, status]) => ({ studentId, status })) });
      toast('تم حفظ حالة التسليم');
      q.reload();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!(await confirmAction('حذف الواجب وحالات التسليم المرتبطة به؟'))) return;
    try {
      await api.del(`/homework/${id}`);
      toast('تم حذف الواجب');
      back();
    } catch (e) {
      toast((e as Error).message, 'err');
    }
  };
  return (
    <DataState q={q}>
      {(h) => {
        const counts = Object.values(rows).reduce<Record<string, number>>((c, s) => ((c[s] = (c[s] ?? 0) + 1), c), {});
        return (
          <div className="stack sheet">
            <Card>
              <div className="strong">{h.title}</div>
              <div className="muted small">
                {h.sectionSubject.subject.name} — {sectionLabel(h.sectionSubject.section)} · التسليم {fmtDateTime(h.dueDate)}
              </div>
              {h.description ? <p className="body-text">{h.description}</p> : <p className="muted small">لا توجد تفاصيل</p>}
              {h.attachments.map((f) => (
                <button key={f.id} className="file-chip" onClick={() => openAttachment(f.id, f.originalName).catch((e) => toast(e.message, 'err'))}>
                  <Paperclip size={13} /> {f.originalName}
                </button>
              ))}
              <div className="muted small">نُشر {fmtDateTime(h.assignedAt)} · {h.teacher?.user.fullName}</div>
              {editable && (
                <div className="row-actions">
                  <button className="btn btn-sm btn-soft" onClick={() => go({ name: 'homeworkForm', id })}>
                    <Pencil size={14} /> تعديل
                  </button>
                  <button className="btn btn-sm btn-soft danger" onClick={remove}>
                    <Trash2 size={14} /> حذف
                  </button>
                </div>
              )}
            </Card>
            {h.students &&
              (h.students.length === 0 ? (
                <Empty text="لا يوجد طلاب في هذا المستوى" />
              ) : (
                <>
                  <div className="att-counts">
                    {HW_STATES.map((k) => (
                      <span key={k} className={`att-count hw-${k}`}>
                        {HOMEWORK_STATUS[k]} <b>{counts[k] ?? 0}</b>
                      </span>
                    ))}
                    <span className="att-count">لم يُحدد <b>{counts.PENDING ?? 0}</b></span>
                  </div>
                  <Card title="متابعة التسليم" className="flush">
                    {h.students.map((s) => (
                      <div key={s.id} className="att-student">
                        <div className="att-name">
                          <span className="grow strong">{s.fullName}</span>
                        </div>
                        <div className="att-buttons three">
                          {HW_STATES.map((st) => (
                            <button key={st} disabled={!editable} className={`att-btn hw-${st} ${rows[s.id] === st ? 'on' : ''}`} onClick={() => setRows({ ...rows, [s.id]: rows[s.id] === st ? 'PENDING' : st })}>
                              {HOMEWORK_STATUS[st]}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </Card>
                  {editable && (
                    <div className="sticky-actions">
                      <button className="btn block" onClick={save} disabled={saving}>
                        <Save size={16} /> {saving ? 'جارٍ الحفظ…' : 'حفظ حالة التسليم'}
                      </button>
                    </div>
                  )}
                </>
              ))}
          </div>
        );
      }}
    </DataState>
  );
}
