'use client';
import { tx } from '@/lib/i18n';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, History, Lock, Pencil, RotateCcw, Save, Send, Trash2, Undo2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { ASSESSMENT_STATUS, ASSESSMENT_TYPES, AUDIT_ACTIONS, fmtDate, fmtDateTime, fmtNum, isoDate } from '@/lib/format';
import { useFeedback } from './feedback';
import { useYears, sectionLabel } from './pickers';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Loading, Modal, PageHeader, Select, StatCard, Table, Td, Th, cn } from './ui';

export const statusColor = (s: string) => (s === 'APPROVED' ? 'green' : s === 'SUBMITTED' ? 'amber' : 'gray') as 'green' | 'amber' | 'gray';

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
  teacher: { user: { fullName: string } } | null;
  sectionSubjectId: string;
  sectionSubject: { subject: { name: string }; section: { id: string; name: string; gradeLevel: { name: string } } };
  scores: { studentId: string; value: number | null; absent: boolean; comment: string | null }[];
  students: { id: string; fullName: string; studentNumber: string }[];
}

type Row = { value: string; absent: boolean; comment: string };

export function AssessmentEditor({ id, backHref }: { id: string; backHref: string }) {
  const { me, can } = useSession();
  const fb = useFeedback();
  const router = useRouter();
  const q = useApi<AssessmentFull>(`/assessments/${id}`);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!q.data) return;
    const r: Record<string, Row> = {};
    for (const s of q.data.students) {
      const sc = q.data.scores.find((x) => x.studentId === s.id);
      r[s.id] = { value: sc?.value != null ? String(sc.value) : '', absent: !!sc?.absent, comment: sc?.comment ?? '' };
    }
    setRows(r);
    setDirty(false);
  }, [q.data]);

  const a = q.data;
  const editable = a?.status === 'DRAFT' && can('grades.enter');
  const stats = useMemo(() => {
    const vals = Object.values(rows).filter((r) => !r.absent && r.value !== '').map((r) => Number(r.value));
    return {
      entered: Object.values(rows).filter((r) => r.absent || r.value !== '').length,
      avg: vals.length ? vals.reduce((x, y) => x + y, 0) / vals.length : null,
      max: vals.length ? Math.max(...vals) : null,
      min: vals.length ? Math.min(...vals) : null,
    };
  }, [rows]);

  if (q.loading && !a) return <Loading />;
  if (!a) return <DataState {...q}>{() => null}</DataState>;

  const set = (sid: string, patch: Partial<Row>) => {
    setRows((r) => ({ ...r, [sid]: { ...r[sid], ...patch } }));
    setDirty(true);
  };
  const invalid = Object.entries(rows).filter(([, r]) => !r.absent && r.value !== '' && (isNaN(Number(r.value)) || Number(r.value) < 0 || Number(r.value) > a.maxScore));

  const save = async (silent = false) => {
    if (invalid.length) {
      fb.error(new Error(tx('توجد {0} علامة خارج المجال (0 - {1})', invalid.length, a.maxScore)));
      return false;
    }
    setBusy('save');
    try {
      const r = await api.put<{ message: string }>(`/assessments/${id}/scores`, {
        scores: Object.entries(rows).map(([studentId, r]) => ({ studentId, value: r.absent || r.value === '' ? null : Number(r.value), absent: r.absent, comment: r.comment || undefined })),
      });
      if (!silent) fb.success(r.message);
      setDirty(false);
      await q.reload();
      return true;
    } catch (e) {
      fb.error(e);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const action = async (name: string, path: string, opts?: { confirm?: Parameters<typeof fb.confirm>[0]; bodyKey?: string }) => {
    let body: Record<string, string> = {};
    if (opts?.confirm) {
      const c = await fb.confirm(opts.confirm);
      if (!c) return;
      if (opts.bodyKey) body = { [opts.bodyKey]: c.reason ?? '' };
    }
    setBusy(name);
    try {
      const r = await api.post<{ message: string }>(`/assessments/${id}/${path}`, body);
      fb.success(r.message);
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(null);
    }
  };

  const submit = async () => {
    if (dirty && !(await save(true))) return;
    await action('submit', 'submit', { confirm: { title: tx('إرسال العلامات للاعتماد'), message: tx('بعد الإرسال لن تتمكن من التعديل إلا إذا أعادته الإدارة. هل تريد المتابعة؟'), confirmText: tx('إرسال') } });
  };
  const remove = async () => {
    if (!(await fb.confirm({ title: tx('حذف التقييم'), message: tx('سيتم حذف "{0}" وجميع علاماته. لا يمكن التراجع عن هذا الإجراء.', a.title), danger: true, confirmText: tx('حذف نهائي') }))) return;
    try {
      await api.del(`/assessments/${id}`);
      fb.success(tx('تم حذف التقييم'));
      router.push(backHref);
    } catch (e) {
      fb.error(e);
    }
  };

  const focusNext = (idx: number) => {
    const el = document.querySelector<HTMLInputElement>(`[data-score-idx="${idx + 1}"]`);
    el?.focus();
    el?.select();
  };

  return (
    <div>
      <PageHeader
        back={backHref}
        title={a.title}
        subtitle={`${a.sectionSubject.subject.name} — ${sectionLabel(a.sectionSubject.section)} — ${a.term.name}`}
        actions={
          <>
            <Badge color={statusColor(a.status)}>{ASSESSMENT_STATUS[a.status]}</Badge>
            <Button variant="ghost" size="sm" onClick={() => setShowHistory(true)}>
              <History className="h-4 w-4" /> {tx('السجل')}
            </Button>
          </>
        }
      />

      {a.reviewNote && a.status === 'DRAFT' && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{tx('ملاحظة الإدارة: {0}', a.reviewNote)}</div>}
      {a.status === 'APPROVED' && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <Lock className="h-4 w-4" /> {tx('العلامات معتمدة {0} بتاريخ {1} وظاهرة لأولياء الأمور. لا يمكن تعديلها إلا بإعادة فتح إدارية موثقة.', a.approvedBy ? tx('من {0}', a.approvedBy.fullName) : '', fmtDate(a.approvedAt))}
        </div>
      )}
      {a.status === 'SUBMITTED' && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{tx('العلامات مرسلة للإدارة بانتظار الاعتماد ({0}).', fmtDateTime(a.submittedAt))}</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-6">
        <StatCard label={tx('النوع')} value={<span className="text-base">{a.typeLabel}</span>} />
        <StatCard label={tx('العلامة العظمى')} value={a.maxScore} />
        <StatCard label={tx('الوزن')} value={`${a.weight}%`} />
        <StatCard label={tx('أُدخلت')} value={`${stats.entered}/${a.students.length}`} />
        <StatCard label={tx('المتوسط')} value={fmtNum(stats.avg)} />
        <StatCard label={tx('الأعلى / الأدنى')} value={<span className="text-base">{fmtNum(stats.max)} / {fmtNum(stats.min)}</span>} />
      </div>

      <Card
        padded={false}
        title={tx('العلامات')}
        actions={
          <>
            {editable && (
              <>
                <Button onClick={() => save()} loading={busy === 'save'} disabled={!dirty}>
                  <Save className="h-4 w-4" /> {tx('حفظ المسودة')}
                </Button>
                <Button variant="success" onClick={submit} loading={busy === 'submit'}>
                  <Send className="h-4 w-4" /> {tx('إرسال للاعتماد')}
                </Button>
                {can('assessments.manage') && (
                  <>
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      <Pencil className="h-4 w-4" /> {tx('تعديل البيانات')}
                    </Button>
                    <Button variant="ghost" aria-label={tx('حذف التقييم')} title={tx('حذف التقييم')} className="text-red-600" onClick={remove}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </>
                )}
              </>
            )}
            {a.status === 'SUBMITTED' && can('grades.approve') && (
              <>
                <Button variant="success" loading={busy === 'approve'} onClick={() => action('approve', 'approve', { confirm: { title: tx('اعتماد العلامات'), message: tx('بعد الاعتماد ستظهر العلامات لأولياء الأمور وتُقفل أمام التعديل. هل تريد الاعتماد؟'), confirmText: tx('اعتماد') } })}>
                  <CheckCircle2 className="h-4 w-4" /> {tx('اعتماد')}
                </Button>
                <Button variant="warning" loading={busy === 'return'} onClick={() => action('return', 'return', { bodyKey: 'note', confirm: { title: tx('إعادة للأستاذ'), message: tx('ستعود العلامات مسودة للأستاذ لتصحيحها.'), confirmText: tx('إعادة'), reason: { label: tx('ملاحظة للأستاذ'), minLength: 3 } } })}>
                  <Undo2 className="h-4 w-4" /> {tx('إعادة للأستاذ')}
                </Button>
              </>
            )}
            {a.status === 'APPROVED' && can('grades.reopen') && (
              <Button
                variant="danger"
                loading={busy === 'reopen'}
                onClick={() =>
                  action('reopen', 'reopen', {
                    bodyKey: 'reason',
                    confirm: { title: tx('إعادة فتح علامات معتمدة'), message: tx('هذا إجراء إداري موثق: سيُحفظ السبب ونسخة من العلامات الحالية في سجل العمليات، وستُخفى العلامات عن أولياء الأمور حتى يُعاد اعتمادها.'), danger: true, confirmText: tx('إعادة الفتح'), reason: { label: tx('سبب إعادة الفتح'), minLength: 10 } },
                  })
                }
              >
                <RotateCcw className="h-4 w-4" /> {tx('إعادة فتح (إجراء موثق)')}
              </Button>
            )}
          </>
        }
      >
        <Table>
          <thead>
            <tr>
              <Th className="w-10">#</Th>
              <Th>{tx('الطالب')}</Th>
              <Th className="w-36">{tx('العلامة (من {0})', a.maxScore)}</Th>
              <Th className="w-24">{tx('غائب')}</Th>
              <Th>{tx('ملاحظة')}</Th>
            </tr>
          </thead>
          <tbody>
            {a.students.map((s, i) => {
              const r = rows[s.id] ?? { value: '', absent: false, comment: '' };
              const bad = !r.absent && r.value !== '' && (isNaN(Number(r.value)) || Number(r.value) < 0 || Number(r.value) > a.maxScore);
              return (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="text-slate-400 tabular">{i + 1}</Td>
                  <Td>
                    <div className="font-medium">{s.fullName}</div>
                    <div className="text-xs text-slate-400">{s.studentNumber}</div>
                  </Td>
                  <Td>
                    {editable ? (
                      <Input
                        data-score-idx={i}
                        aria-label={tx('علامة {0}', s.fullName)}
                        inputMode="decimal"
                        value={r.value}
                        disabled={r.absent}
                        onChange={(e) => set(s.id, { value: e.target.value.replace(',', '.') })}
                        onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), focusNext(i))}
                        className={cn('w-28 text-center tabular', bad && 'border-red-400 bg-red-50')}
                      />
                    ) : (
                      <span className="font-semibold tabular">{r.absent ? '—' : r.value || '—'}</span>
                    )}
                  </Td>
                  <Td>{editable ? <Checkbox label="" name={tx('{0} غائب', s.fullName)} checked={r.absent} onChange={(v) => set(s.id, { absent: v, value: v ? '' : r.value })} /> : r.absent ? <Badge color="red">{tx('غائب')}</Badge> : null}</Td>
                  <Td>{editable ? <Input aria-label={tx('ملاحظة عن {0}', s.fullName)} value={r.comment} onChange={(e) => set(s.id, { comment: e.target.value })} placeholder={tx('اختياري')} /> : <span className="text-sm text-slate-500">{r.comment}</span>}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
      {editing && <AssessmentForm initial={a} onClose={() => setEditing(false)} onSaved={() => q.reload()} />}
      {showHistory && <HistoryModal id={id} onClose={() => setShowHistory(false)} />}
    </div>
  );
}

function HistoryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const q = useApi<{ id: string; action: string; createdAt: string; details: { changes?: unknown[]; reason?: string; note?: string } | null; user: { fullName: string } | null }[]>(`/assessments/${id}/history`);
  return (
    <Modal open onClose={onClose} title={tx('سجل عمليات التقييم')} size="lg">
      <DataState {...q} empty={(d) => d.length === 0}>
        {(items) => (
          <ul className="space-y-2">
            {items.map((l) => (
              <li key={l.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="font-semibold">{AUDIT_ACTIONS[l.action] ?? l.action}</span>
                  <span className="text-xs text-slate-500">
                    {l.user?.fullName} · {fmtDateTime(l.createdAt)}
                  </span>
                </div>
                {l.details?.changes && <div className="text-xs text-slate-500">{tx('عدد العلامات المعدلة: {0}', l.details.changes.length)}</div>}
                {l.details?.reason && <div className="text-xs text-red-700">{tx('السبب: {0}', l.details.reason)}</div>}
                {l.details?.note && <div className="text-xs text-amber-700">{tx('ملاحظة: {0}', l.details.note)}</div>}
              </li>
            ))}
          </ul>
        )}
      </DataState>
    </Modal>
  );
}

export interface SSOption {
  id: string;
  label: string;
  sectionId?: string;
  subject?: string;
}

export function AssessmentForm({ initial, options, onClose, onSaved, defaultSS }: { initial?: Partial<AssessmentFull>; options?: SSOption[]; onClose: () => void; onSaved: (id: string) => void; defaultSS?: string }) {
  const fb = useFeedback();
  const years = useYears();
  const year = years.data?.find((y) => y.isCurrent);
  const [f, setF] = useState({
    sectionSubjectId: initial?.sectionSubjectId ?? defaultSS ?? '',
    termId: initial?.term?.id ?? '',
    title: initial?.title ?? '',
    type: initial?.type ?? 'QUIZ',
    maxScore: String(initial?.maxScore ?? 20),
    weight: String(initial?.weight ?? 10),
    date: initial?.date ? initial.date.slice(0, 10) : isoDate(),
  });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!f.termId && year) setF((x) => ({ ...x, termId: (year.terms.find((t) => t.isCurrent) ?? year.terms[0])?.id ?? '' }));
  }, [year, f.termId]);
  const save = async () => {
    setSaving(true);
    try {
      const body = { title: f.title, type: f.type, maxScore: Number(f.maxScore), weight: Number(f.weight), date: f.date };
      if (initial?.id) {
        await api.patch(`/assessments/${initial.id}`, body);
        fb.success(tx('تم تعديل بيانات التقييم'));
        onSaved(initial.id);
      } else {
        const r = await api.post<{ id: string }>('/assessments', { ...body, sectionSubjectId: f.sectionSubjectId, termId: f.termId });
        fb.success(tx('تم إنشاء التقييم، يمكنك الآن إدخال العلامات'));
        onSaved(r.id);
      }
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
      title={initial?.id ? tx('تعديل بيانات التقييم') : tx('تقييم / اختبار جديد')}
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
      <div className="grid gap-3 sm:grid-cols-2">
        {!initial?.id && options && (
          <Field label={tx('المادة والصف')} required className="sm:col-span-2">
            <Select value={f.sectionSubjectId} onChange={(e) => setF({ ...f, sectionSubjectId: e.target.value })} placeholder={tx('اختر')} options={options.map((o) => ({ value: o.id, label: o.label }))} />
          </Field>
        )}
        {!initial?.id && (
          <Field label={tx('الفصل الدراسي')} required>
            <Select value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })} options={(year?.terms ?? []).map((t) => ({ value: t.id, label: t.name }))} />
          </Field>
        )}
        <Field label={tx('نوع التقييم')} required>
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} options={Object.entries(ASSESSMENT_TYPES).map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field label={tx('العنوان')} required className="sm:col-span-2">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={tx('مثال: اختبار الوحدة الثانية')} />
        </Field>
        <Field label={tx('العلامة العظمى')} required>
          <Input type="number" min={1} value={f.maxScore} onChange={(e) => setF({ ...f, maxScore: e.target.value })} />
        </Field>
        <Field label={tx('الوزن في معدل الفصل (%)')} required hint={tx('يُستخدم لحساب معدل المادة تلقائياً')}>
          <Input type="number" min={0} max={100} value={f.weight} onChange={(e) => setF({ ...f, weight: e.target.value })} />
        </Field>
        <Field label={tx('التاريخ')} required>
          <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}

/** سجل العلامات لمادة في صف */
export function Gradebook({ sectionSubjectId, assessmentHref }: { sectionSubjectId: string; assessmentHref: (id: string) => string }) {
  const q = useApi<{
    sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } };
    terms: { id: string; name: string }[];
    assessments: { id: string; title: string; typeLabel: string; maxScore: number; weight: number; status: string; termId: string; scores: { studentId: string; value: number | null; absent: boolean }[] }[];
    students: { id: string; fullName: string; terms: Record<string, number | null>; year: number | null }[];
    passMark: number;
  }>(`/gradebook/${sectionSubjectId}`);
  const router = useRouter();
  return (
    <DataState {...q}>
      {(d) => (
        <Card padded={false} title={tx('سجل العلامات — {0} ({1})', d.sectionSubject.subject.name, sectionLabel(d.sectionSubject.section))}>
          <Table>
            <thead>
              <tr>
                <Th>{tx('الطالب')}</Th>
                {d.assessments.map((a) => (
                  <Th key={a.id} className="cursor-pointer text-center hover:bg-brand-50">
                    <button onClick={() => router.push(assessmentHref(a.id))} className="text-center">
                      <div>{a.title}</div>
                      <div className="font-normal text-slate-400">
                        /{a.maxScore} · {a.weight}% <Badge color={statusColor(a.status)}>{ASSESSMENT_STATUS[a.status]}</Badge>
                      </div>
                    </button>
                  </Th>
                ))}
                {d.terms.map((t) => (
                  <Th key={t.id} className="bg-brand-50 text-center">
                    {t.name}
                  </Th>
                ))}
                <Th className="bg-brand-100 text-center">{tx('السنوي')}</Th>
              </tr>
            </thead>
            <tbody>
              {d.students.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="font-medium">{s.fullName}</Td>
                  {d.assessments.map((a) => {
                    const sc = a.scores.find((x) => x.studentId === s.id);
                    return (
                      <Td key={a.id} className="text-center tabular">
                        {sc?.absent ? <span className="text-red-500">{tx('غ')}</span> : sc?.value ?? '—'}
                      </Td>
                    );
                  })}
                  {d.terms.map((t) => (
                    <Td key={t.id} className={cn('bg-brand-50/40 text-center font-semibold tabular', s.terms[t.id] != null && s.terms[t.id]! < d.passMark && 'text-red-600')}>
                      {fmtNum(s.terms[t.id])}
                    </Td>
                  ))}
                  <Td className={cn('bg-brand-50 text-center font-bold tabular', s.year != null && s.year < d.passMark && 'text-red-600')}>{fmtNum(s.year)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </DataState>
  );
}
