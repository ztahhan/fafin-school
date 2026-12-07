import { useEffect, useMemo, useState } from 'react';
import { GraduationCap, History, Lock, Pencil, Plus, Save, Send, Trash2 } from 'lucide-react';
import { api } from '../api';
import { ACTIVITY_LABELS, ASSESSMENT_STATUS, ASSESSMENT_TYPES, fmtDate, fmtDateTime, fmtNum, isoDate } from '../format';
import { Badge, Card, confirmAction, DataState, Empty, Field, ListItem, Loader, ErrorBox, NoTeaching, PageTitle, Select, SSChips, ssLabel, Stat, useApi, useApp } from '../ui';

const statusColor = (s: string) => (s === 'APPROVED' ? 'green' : s === 'SUBMITTED' ? 'amber' : 'gray') as 'green' | 'amber' | 'gray';

interface Row {
  id: string;
  title: string;
  type: string;
  status: string;
  maxScore: number;
  weight: number;
  date: string;
  term: { name: string };
  sectionSubject: { id: string; subject: { name: string }; section: { name: string; gradeLevel: { name: string } } };
  _count: { scores: number };
}

/** التقييمات والعلامات ضمن تكليفات المعلم فقط (الخادم يقصر القائمة على نطاقه) */
export function AssessmentsScreen() {
  const { go, teaching, can } = useApp();
  const [ss, setSs] = useState('');
  const [status, setStatus] = useState('');
  const params = new URLSearchParams({ ...(ss ? { sectionSubjectId: ss } : {}), ...(status ? { status } : {}) });
  const q = useApi<Row[]>(`/assessments?${params}`);
  if (teaching && !teaching.sectionSubjects.length) return <NoTeaching />;
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="العلامات والتقييمات" sub="أدخل العلامات ثم أرسلها للإدارة لاعتمادها. لا تظهر لأولياء الأمور قبل الاعتماد" />
        {can('assessments.manage') && (
          <button className="btn btn-sm" onClick={() => go({ name: 'assessmentForm', ss: ss || undefined })}>
            <Plus size={15} /> تقييم جديد
          </button>
        )}
      </div>
      <SSChips value={ss} onChange={setSs} all="كل موادي" />
      <div className="chips">
        {[['', 'كل الحالات'], ...Object.entries(ASSESSMENT_STATUS)].map(([v, l]) => (
          <button key={v} className={`chip ${status === v ? 'active' : ''}`} onClick={() => setStatus(v)}>
            {l}
          </button>
        ))}
      </div>
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد تقييمات. أنشئ تقييماً جديداً لإدخال العلامات.">
        {(rows) => (
          <Card className="flush">
            {rows.map((a) => (
              <ListItem
                key={a.id}
                icon={<GraduationCap size={18} />}
                title={a.title}
                sub={`${a.sectionSubject.subject.name} — ${a.sectionSubject.section.gradeLevel.name} ${a.sectionSubject.section.name} · ${a.term.name} · ${fmtDate(a.date)} · أُدخلت ${a._count.scores}`}
                end={<Badge color={statusColor(a.status)}>{ASSESSMENT_STATUS[a.status]}</Badge>}
                onClick={() => go({ name: 'assessment', id: a.id })}
              />
            ))}
          </Card>
        )}
      </DataState>
    </div>
  );
}

interface Year {
  id: string;
  name: string;
  isCurrent: boolean;
  terms: { id: string; name: string; isCurrent: boolean }[];
}
interface AssessmentFull {
  id: string;
  title: string;
  type: string;
  typeLabel: string;
  maxScore: number;
  weight: number;
  date: string;
  status: string;
  reviewNote: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  approvedBy: { fullName: string } | null;
  term: { id: string; name: string };
  sectionSubjectId: string;
  sectionSubject: { subject: { name: string }; section: { id: string; name: string; gradeLevel: { name: string } } };
  scores: { studentId: string; value: number | null; absent: boolean; comment: string | null }[];
  students: { id: string; fullName: string; studentNumber: string }[];
}

/** إنشاء تقييم أو تعديل بياناته (POST/PATCH /assessments) */
export function AssessmentFormScreen({ id, ss }: { id?: string; ss?: string }) {
  const { teaching, go, back, toast } = useApp();
  const years = useApi<Year[]>('/years');
  const existing = useApi<AssessmentFull>(id ? `/assessments/${id}` : null);
  const year = years.data?.find((y) => y.isCurrent);
  const [f, setF] = useState({ sectionSubjectId: ss ?? '', termId: '', title: '', type: 'QUIZ', maxScore: '20', weight: '10', date: isoDate() });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const a = existing.data;
    if (a) setF({ sectionSubjectId: a.sectionSubjectId, termId: a.term.id, title: a.title, type: a.type, maxScore: String(a.maxScore), weight: String(a.weight), date: a.date.slice(0, 10) });
  }, [existing.data]);
  useEffect(() => {
    if (!id && !f.termId && year) setF((x) => ({ ...x, termId: (year.terms.find((t) => t.isCurrent) ?? year.terms[0])?.id ?? '' }));
  }, [year, f.termId, id]);
  if (id && existing.loading && !existing.data) return <Loader />;
  const save = async () => {
    if (!f.title.trim()) return toast('اكتب عنوان التقييم', 'err');
    if (!id && !f.sectionSubjectId) return toast('اختر المادة والشعبة', 'err');
    setSaving(true);
    try {
      const body = { title: f.title.trim(), type: f.type, maxScore: Number(f.maxScore), weight: Number(f.weight), date: f.date };
      if (id) {
        await api.patch(`/assessments/${id}`, body);
        toast('تم تعديل بيانات التقييم');
        back();
      } else {
        const r = await api.post<{ id: string }>('/assessments', { ...body, sectionSubjectId: f.sectionSubjectId, termId: f.termId });
        toast('تم إنشاء التقييم، أدخل العلامات الآن');
        back();
        go({ name: 'assessment', id: r.id });
      }
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="stack">
      <PageTitle title={id ? 'تعديل بيانات التقييم' : 'تقييم / اختبار جديد'} />
      <Card>
        {!id && (
          <Field label="المادة والشعبة">
            <Select value={f.sectionSubjectId} onChange={(v) => setF({ ...f, sectionSubjectId: v })} placeholder="اختر" options={(teaching?.sectionSubjects ?? []).map((s) => ({ value: s.id, label: ssLabel(s) }))} />
          </Field>
        )}
        {!id && (
          <Field label="الفصل الدراسي">
            <Select value={f.termId} onChange={(v) => setF({ ...f, termId: v })} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))} />
          </Field>
        )}
        <Field label="نوع التقييم">
          <Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={Object.entries(ASSESSMENT_TYPES).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label="العنوان">
          <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="مثال: اختبار الوحدة الثانية" />
        </Field>
        <div className="grid2">
          <Field label="العلامة العظمى">
            <input className="input" type="number" inputMode="numeric" min={1} value={f.maxScore} onChange={(e) => setF({ ...f, maxScore: e.target.value })} />
          </Field>
          <Field label="الوزن (%)">
            <input className="input" type="number" inputMode="numeric" min={0} max={100} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} />
          </Field>
        </div>
        <Field label="التاريخ">
          <input className="input" type="date" dir="ltr" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
        <button className="btn block" onClick={save} disabled={saving}>
          <Save size={16} /> {saving ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
      </Card>
    </div>
  );
}

type ScoreRow = { value: string; absent: boolean; comment: string };

/** إدخال العلامات: PUT /assessments/:id/scores ثم الإرسال للاعتماد */
export function AssessmentScreen({ id }: { id: string }) {
  const { go, back, toast, can } = useApp();
  const q = useApi<AssessmentFull>(`/assessments/${id}`);
  const [rows, setRows] = useState<Record<string, ScoreRow>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const r: Record<string, ScoreRow> = {};
    for (const s of q.data.students) {
      const sc = q.data.scores.find((x) => x.studentId === s.id);
      r[s.id] = { value: sc?.value != null ? String(sc.value) : '', absent: !!sc?.absent, comment: sc?.comment ?? '' };
    }
    setRows(r);
    setDirty(false);
  }, [q.data]);
  const stats = useMemo(() => {
    const vals = Object.values(rows).filter((r) => !r.absent && r.value !== '').map((r) => Number(r.value));
    return { entered: Object.values(rows).filter((r) => r.absent || r.value !== '').length, avg: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null };
  }, [rows]);
  if (q.loading && !q.data) return <Loader />;
  if (!q.data) return <ErrorBox text={q.error ?? 'تعذر فتح التقييم'} onRetry={q.reload} />;
  const a = q.data;
  const editable = a.status === 'DRAFT' && can('grades.enter');
  const bad = (r: ScoreRow) => !r.absent && r.value !== '' && (isNaN(Number(r.value)) || Number(r.value) < 0 || Number(r.value) > a.maxScore);
  const set = (sid: string, patch: Partial<ScoreRow>) => {
    setRows((r) => ({ ...r, [sid]: { ...r[sid], ...patch } }));
    setDirty(true);
  };
  const save = async (silent = false) => {
    const invalid = Object.values(rows).filter(bad).length;
    if (invalid) {
      toast(`توجد ${invalid} علامة خارج المجال (0 - ${a.maxScore})`, 'err');
      return false;
    }
    setBusy('save');
    try {
      const r = await api.put<{ message: string }>(`/assessments/${id}/scores`, {
        scores: Object.entries(rows).map(([studentId, r]) => ({ studentId, value: r.absent || r.value === '' ? null : Number(r.value), absent: r.absent, comment: r.comment || undefined })),
      });
      if (!silent) toast(r.message);
      setDirty(false);
      await q.reload();
      return true;
    } catch (e) {
      toast((e as Error).message, 'err');
      return false;
    } finally {
      setBusy(null);
    }
  };
  const submit = async () => {
    if (!(await confirmAction('إرسال العلامات للإدارة لاعتمادها؟ بعد الإرسال لن تتمكن من التعديل إلا إذا أعادتها الإدارة.'))) return;
    if (dirty && !(await save(true))) return;
    setBusy('submit');
    try {
      const r = await api.post<{ message: string }>(`/assessments/${id}/submit`);
      toast(r.message);
      q.reload();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(null);
    }
  };
  const remove = async () => {
    if (!(await confirmAction(`حذف "${a.title}" وجميع علاماته؟ لا يمكن التراجع.`))) return;
    try {
      await api.del(`/assessments/${id}`);
      toast('تم حذف التقييم');
      back();
    } catch (e) {
      toast((e as Error).message, 'err');
    }
  };
  const focusNext = (i: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-score-idx="${i + 1}"]`);
    el?.focus();
    el?.select();
  };
  return (
    <div className="stack sheet">
      <Card>
        <div className="title-row">
          <div>
            <div className="strong">{a.title}</div>
            <div className="muted small">
              {a.sectionSubject.subject.name} — {a.sectionSubject.section.gradeLevel.name} {a.sectionSubject.section.name} · {a.term.name} · {fmtDate(a.date)}
            </div>
          </div>
          <Badge color={statusColor(a.status)}>{ASSESSMENT_STATUS[a.status]}</Badge>
        </div>
        <div className="stats tight">
          <Stat label="من" value={a.maxScore} />
          <Stat label="الوزن" value={`${a.weight}%`} />
          <Stat label="أُدخلت" value={`${stats.entered}/${a.students.length}`} />
          <Stat label="المتوسط" value={fmtNum(stats.avg)} />
        </div>
        {a.reviewNote && a.status === 'DRAFT' && <div className="note-box amber">ملاحظة الإدارة: {a.reviewNote}</div>}
        {a.status === 'SUBMITTED' && <div className="note-box amber">العلامات مرسلة للإدارة بانتظار الاعتماد ({fmtDateTime(a.submittedAt)})</div>}
        {a.status === 'APPROVED' && (
          <div className="note-box green">
            <Lock size={14} /> معتمدة {a.approvedBy ? `من ${a.approvedBy.fullName}` : ''} بتاريخ {fmtDate(a.approvedAt)} وظاهرة لأولياء الأمور. التعديل يتطلب إعادة فتح من الإدارة.
          </div>
        )}
        <div className="row-actions">
          <button className="btn btn-sm btn-soft" onClick={() => setHistory(!history)}>
            <History size={14} /> السجل
          </button>
          {editable && can('assessments.manage') && (
            <>
              <button className="btn btn-sm btn-soft" onClick={() => go({ name: 'assessmentForm', id })}>
                <Pencil size={14} /> تعديل البيانات
              </button>
              <button className="btn btn-sm btn-soft danger" onClick={remove}>
                <Trash2 size={14} /> حذف
              </button>
            </>
          )}
        </div>
      </Card>
      {history && <HistoryList id={id} />}
      {a.students.length === 0 ? (
        <Empty text="لا يوجد طلاب في هذه الشعبة" />
      ) : (
        <Card className="flush">
          {a.students.map((s, i) => {
            const r = rows[s.id] ?? { value: '', absent: false, comment: '' };
            return (
              <div key={s.id} className="score-row">
                <div className="score-main">
                  <span className="muted num">{i + 1}</span>
                  <span className="grow">
                    <span className="strong">{s.fullName}</span>
                    {editable ? (
                      <input className="input slim" value={r.comment} placeholder="ملاحظة (اختياري)" onChange={(e) => set(s.id, { comment: e.target.value })} />
                    ) : (
                      r.comment && <span className="muted small block">{r.comment}</span>
                    )}
                  </span>
                  {editable ? (
                    <>
                      <input
                        className={`input score ${bad(r) ? 'invalid' : ''}`}
                        data-score-idx={i}
                        inputMode="decimal"
                        dir="ltr"
                        value={r.value}
                        disabled={r.absent}
                        placeholder={`/${a.maxScore}`}
                        onChange={(e) => set(s.id, { value: e.target.value.replace(',', '.').replace('٫', '.') })}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), focusNext(i))}
                      />
                      <button className={`abs-btn ${r.absent ? 'on' : ''}`} onClick={() => set(s.id, { absent: !r.absent, value: r.absent ? r.value : '' })}>
                        غائب
                      </button>
                    </>
                  ) : (
                    <b className="num">{r.absent ? <Badge color="red">غائب</Badge> : r.value || '—'}</b>
                  )}
                </div>
              </div>
            );
          })}
        </Card>
      )}
      {editable && (
        <div className="sticky-actions two">
          <button className="btn btn-outline" onClick={() => save()} disabled={!dirty || !!busy}>
            <Save size={16} /> {busy === 'save' ? 'جارٍ الحفظ…' : 'حفظ المسودة'}
          </button>
          <button className="btn" onClick={submit} disabled={!!busy}>
            <Send size={16} /> {busy === 'submit' ? 'جارٍ الإرسال…' : 'إرسال للاعتماد'}
          </button>
        </div>
      )}
    </div>
  );
}

function HistoryList({ id }: { id: string }) {
  const q = useApi<{ id: string; action: string; createdAt: string; details: { changes?: unknown[]; reason?: string; note?: string } | null; user: { fullName: string } | null }[]>(`/assessments/${id}/history`);
  return (
    <Card title="سجل التقييم">
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد عمليات مسجلة">
        {(items) => (
          <ul className="timeline">
            {items.map((l) => (
              <li key={l.id}>
                <div className="strong">{ACTIVITY_LABELS[l.action] ?? l.action}</div>
                <div className="muted small">
                  {l.user?.fullName} · {fmtDateTime(l.createdAt)}
                  {l.details?.changes ? ` · عُدّلت ${l.details.changes.length} علامة` : ''}
                </div>
                {l.details?.reason && <div className="small red">السبب: {l.details.reason}</div>}
                {l.details?.note && <div className="small amber">ملاحظة: {l.details.note}</div>}
              </li>
            ))}
          </ul>
        )}
      </DataState>
    </Card>
  );
}
