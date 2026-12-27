import { useEffect, useState } from 'react';
import { Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { api } from '../api';
import { fmtDateTime, NOTE_CATEGORIES, ROLE_LABELS } from '../format';
import { Badge, Card, confirmAction, DataState, Field, Loader, mySections, NoTeaching, PageTitle, SectionChips, Select, useApi, useApp } from '../ui';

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
const COLORS: Record<string, 'green' | 'red' | 'blue' | 'purple' | 'gray'> = { POSITIVE: 'green', BEHAVIOR: 'red', ACADEMIC: 'blue', HEALTH: 'purple', GENERAL: 'gray' };

export function NotesScreen() {
  const { go, teaching, can } = useApp();
  const [sectionId, setSectionId] = useState('');
  const [category, setCategory] = useState('');
  if (teaching && !mySections(teaching).length) return <NoTeaching />;
  const params = new URLSearchParams({ ...(sectionId ? { sectionId } : {}), ...(category ? { category } : {}) });
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="الملاحظات والتقييمات" sub="ملاحظات تربوية على طلاب مستوياتك، وتحديد ظهورها لولي الأمر" />
        {can('notes.manage') && (
          <button className="btn btn-sm" onClick={() => go({ name: 'noteForm' })}>
            <Plus size={15} /> ملاحظة
          </button>
        )}
      </div>
      <SectionChips value={sectionId} onChange={setSectionId} all="كل مستوياتي" />
      <div className="chips">
        {[['', 'كل التصنيفات'], ...Object.entries(NOTE_CATEGORIES)].map(([v, l]) => (
          <button key={v} className={`chip ${category === v ? 'active' : ''}`} onClick={() => setCategory(v)}>
            {l}
          </button>
        ))}
      </div>
      <NotesList query={`?${params}`} showStudent />
    </div>
  );
}

export function NotesList({ query, showStudent }: { query: string; showStudent?: boolean }) {
  const { me, go, toast } = useApp();
  const q = useApi<Note[]>(`/notes${query}`);
  const remove = async (n: Note) => {
    if (!(await confirmAction('حذف هذه الملاحظة؟ سيُحفظ نصها في سجل العمليات.'))) return;
    try {
      await api.del(`/notes/${n.id}`);
      toast('تم حذف الملاحظة');
      q.reload();
    } catch (e) {
      toast((e as Error).message, 'err');
    }
  };
  return (
    <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد ملاحظات">
      {(notes) => (
        <>
          {notes.map((n) => (
            <Card key={n.id}>
              <div className="note-meta">
                <Badge color={COLORS[n.category]}>{n.categoryLabel}</Badge>
                {n.visibleToParent ? <Badge color="brand">ظاهرة لولي الأمر</Badge> : <Badge>داخلية</Badge>}
                {n.author?.id === me.id && (
                  <span className="note-actions">
                    <button onClick={() => go({ name: 'noteForm', id: n.id, studentId: n.student.id })} aria-label="تعديل">
                      <Pencil size={15} />
                    </button>
                    <button className="red" onClick={() => remove(n)} aria-label="حذف">
                      <Trash2 size={15} />
                    </button>
                  </span>
                )}
              </div>
              {showStudent && (
                <button className="link strong" onClick={() => go({ name: 'student', id: n.student.id })}>
                  {n.student.fullName}
                </button>
              )}
              <p className="body-text">{n.content}</p>
              <div className="muted small">
                {n.author?.fullName ?? '—'} ({ROLE_LABELS[n.author?.role ?? ''] ?? ''}) · {fmtDateTime(n.createdAt)}
              </div>
            </Card>
          ))}
        </>
      )}
    </DataState>
  );
}

/** إضافة ملاحظة لطالب أو تعديل ملاحظة المعلم نفسه (POST/PATCH /notes) */
export function NoteFormScreen({ id, studentId }: { id?: string; studentId?: string }) {
  const { back, toast, teaching } = useApp();
  const existing = useApi<Note[]>(id && studentId ? `/notes?studentId=${studentId}` : null);
  const sections = mySections(teaching);
  const [sectionId, setSectionId] = useState(sections[0]?.id ?? '');
  const students = useApi<{ items: { id: string; fullName: string }[] }>(!studentId && sectionId ? `/students?sectionId=${sectionId}&pageSize=200` : null);
  const [sid, setSid] = useState(studentId ?? '');
  const [category, setCategory] = useState('GENERAL');
  const [content, setContent] = useState('');
  const [visible, setVisible] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const n = existing.data?.find((x) => x.id === id);
    if (n) {
      setCategory(n.category);
      setContent(n.content);
      setVisible(n.visibleToParent);
    }
  }, [existing.data, id]);
  if (id && existing.loading && !existing.data) return <Loader />;
  const save = async () => {
    if (!sid) return toast('اختر الطالب', 'err');
    if (!content.trim()) return toast('اكتب نص الملاحظة', 'err');
    setSaving(true);
    try {
      if (id) await api.patch(`/notes/${id}`, { category, content: content.trim(), visibleToParent: visible });
      else await api.post('/notes', { studentId: sid, category, content: content.trim(), visibleToParent: visible });
      toast(id ? 'تم تعديل الملاحظة' : visible ? 'تمت إضافة الملاحظة وإشعار ولي الأمر' : 'تمت إضافة الملاحظة');
      back();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="stack">
      <PageTitle title={id ? 'تعديل الملاحظة' : 'ملاحظة / تقييم جديد'} />
      <Card>
        {!studentId && (
          <>
            <Field label="المستوى">
              <SectionChips value={sectionId} onChange={(v) => { setSectionId(v); setSid(''); }} />
            </Field>
            <Field label="الطالب">
              <Select value={sid} onChange={setSid} placeholder={students.loading ? 'جارٍ التحميل…' : 'اختر الطالب'} options={(students.data?.items ?? []).map((s) => ({ value: s.id, label: s.fullName }))} />
            </Field>
          </>
        )}
        <Field label="التصنيف">
          <div className="chips wrap">
            {Object.entries(NOTE_CATEGORIES).map(([v, l]) => (
              <button key={v} className={`chip ${category === v ? 'active' : ''}`} onClick={() => setCategory(v)}>
                {l}
              </button>
            ))}
          </div>
        </Field>
        <Field label="نص الملاحظة">
          <textarea className="input" rows={5} value={content} onChange={(e) => setContent(e.target.value)} />
        </Field>
        <div className="switch-row">
          <div>
            <div>إظهار الملاحظة لولي الأمر</div>
            <div className="muted small">سيصله إشعار في تطبيق أولياء الأمور</div>
          </div>
          <button className={`switch ${visible ? 'on' : ''}`} onClick={() => setVisible(!visible)} aria-pressed={visible} aria-label="إظهار لولي الأمر">
            <span />
          </button>
        </div>
        <button className="btn block" onClick={save} disabled={saving}>
          <Save size={16} /> {saving ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
      </Card>
    </div>
  );
}
