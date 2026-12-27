import { useEffect, useMemo, useState } from 'react';
import { CheckCheck, CheckCircle2, ClipboardCheck, History, Save } from 'lucide-react';
import { api } from '../api';
import { ATTENDANCE_LABELS, fmtDate, fmtDateTime, isoDate } from '../format';
import { Badge, Card, DataState, Empty, Field, ListItem, mySections, NoTeaching, PageTitle, SectionChips, sectionLabel, Select, useApi, useApp } from '../ui';

interface TodayEntry {
  id: string;
  periodNo: number;
  sectionId: string;
  recorded: boolean;
  section: { name: string; gradeLevel: { name: string } };
  sectionSubject: { subject: { name: string } };
}
interface Period {
  number: number;
  startTime: string;
  endTime: string;
}
interface SessionRow {
  id: string;
  date: string;
  periodNo: number;
  section: { id: string; name: string; gradeLevel: { name: string } };
  sectionSubject: { subject: { name: string } } | null;
  takenBy: { fullName: string } | null;
  counts: { total: number; absent: number; late: number; excused: number };
}

/** الحصة الجارية الآن حسب أوقات الحصص */
function currentPeriod(periods: Period[]) {
  const now = new Date();
  const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  return periods.find((p) => p.startTime <= hm && hm <= p.endTime)?.number ?? periods.filter((p) => p.startTime <= hm).pop()?.number ?? periods[0]?.number ?? 1;
}

/** الحضور: حصص اليوم أولاً، ثم اختيار أي مستوى وتاريخ وحصة، ثم السجلات السابقة */
export function AttendanceScreen() {
  const { go, teaching, can } = useApp();
  const today = useApi<TodayEntry[]>('/attendance/my-today');
  const periods = useApi<Period[]>('/periods');
  const [tab, setTab] = useState<'record' | 'history'>('record');
  const sections = mySections(teaching);
  const [sectionId, setSectionId] = useState('');
  const [date, setDate] = useState(isoDate());
  const [periodNo, setPeriodNo] = useState('');
  useEffect(() => {
    if (!sectionId && sections[0]) setSectionId(sections[0].id);
  }, [sections, sectionId]);
  useEffect(() => {
    if (!periodNo && periods.data?.length) setPeriodNo(String(currentPeriod(periods.data)));
  }, [periods.data, periodNo]);
  if (!can('attendance.record')) return <Empty text="لا تملك صلاحية تسجيل الحضور. تواصل مع الإدارة." />;
  if (teaching && !sections.length) return <NoTeaching />;
  return (
    <div className="stack">
      <PageTitle title="الحضور والغياب" sub="سجّل حالة كل طالب في الحصة. لا يتكرر تسجيل الطالب في نفس الحصة" />
      <div className="seg">
        <button className={tab === 'record' ? 'active' : ''} onClick={() => setTab('record')}>
          <ClipboardCheck size={15} /> تسجيل
        </button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          <History size={15} /> السجلات السابقة
        </button>
      </div>
      {tab === 'record' ? (
        <>
          <Card title="حصصك اليوم" className="flush">
            <DataState q={today} empty={(d) => d.length === 0} emptyText="لا توجد حصص لك في جدول اليوم">
              {(items) => (
                <>
                  {items.map((e) => (
                    <ListItem
                      key={e.id}
                      icon={<b className="period-badge">{e.periodNo}</b>}
                      title={e.sectionSubject.subject.name}
                      sub={sectionLabel(e.section)}
                      end={e.recorded ? <Badge color="green"><CheckCircle2 size={12} /> سُجّل</Badge> : <Badge color="amber">لم يُسجّل</Badge>}
                      onClick={() => go({ name: 'sheet', sectionId: e.sectionId, date: isoDate(), periodNo: e.periodNo })}
                    />
                  ))}
                </>
              )}
            </DataState>
          </Card>
          <Card title="تسجيل حصة أخرى">
            <Field label="المستوى">
              <SectionChips value={sectionId} onChange={setSectionId} />
            </Field>
            <Field label="التاريخ">
              <input className="input" type="date" dir="ltr" value={date} max={isoDate()} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="الحصة">
              <Select value={periodNo} onChange={setPeriodNo} options={(periods.data ?? []).map((p) => ({ value: String(p.number), label: `الحصة ${p.number} (${p.startTime} - ${p.endTime})` }))} />
            </Field>
            <button className="btn block" disabled={!sectionId || !date || !periodNo} onClick={() => go({ name: 'sheet', sectionId, date, periodNo: Number(periodNo) })}>
              فتح ورقة الحضور
            </button>
          </Card>
        </>
      ) : (
        <SessionsList />
      )}
    </div>
  );
}

function SessionsList() {
  const { go } = useApp();
  const [sectionId, setSectionId] = useState('');
  const q = useApi<SessionRow[]>(`/attendance/sessions${sectionId ? `?sectionId=${sectionId}` : ''}`);
  return (
    <>
      <SectionChips value={sectionId} onChange={setSectionId} all="كل مستوياتي" />
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد جلسات حضور مسجلة خلال آخر أسبوعين">
        {(rows) => (
          <Card title="آخر أسبوعين" className="flush">
            {rows.map((s) => (
              <ListItem
                key={s.id}
                icon={<b className="period-badge">{s.periodNo}</b>}
                title={`${sectionLabel(s.section)}${s.sectionSubject ? ` · ${s.sectionSubject.subject.name}` : ''}`}
                sub={`${fmtDate(s.date)} · ${s.counts.total} طالب · غياب ${s.counts.absent} · تأخر ${s.counts.late}${s.takenBy ? ` · ${s.takenBy.fullName}` : ''}`}
                onClick={() => go({ name: 'sheet', sectionId: s.section.id, date: s.date.slice(0, 10), periodNo: s.periodNo })}
              />
            ))}
          </Card>
        )}
      </DataState>
    </>
  );
}

interface Sheet {
  section: { id: string; name: string; gradeLevel: { name: string } };
  session: { id: string; updatedAt: string; takenBy: { fullName: string } | null } | null;
  timetableEntry: { sectionSubjectId: string; sectionSubject: { subject: { name: string } }; teacher: { user: { fullName: string } } } | null;
  students: { id: string; fullName: string; studentNumber: string; status: string; note: string | null; recorded: boolean }[];
}
const STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const;

/** ورقة الحضور: نفس PUT /attendance/sheet المستخدم في منصة الويب (يُشعر أولياء أمور الغائبين) */
export function SheetScreen({ sectionId, date, periodNo }: { sectionId: string; date: string; periodNo: number }) {
  const { toast, back, refreshCounts } = useApp();
  const periods = useApi<Period[]>(periodNo ? null : '/periods');
  const [period, setPeriod] = useState(periodNo);
  useEffect(() => {
    if (!period && periods.data?.length) setPeriod(currentPeriod(periods.data));
  }, [periods.data, period]);
  const q = useApi<Sheet>(period ? `/attendance/sheet?sectionId=${sectionId}&date=${date}&periodNo=${period}` : null);
  const [rows, setRows] = useState<Record<string, { status: string; note: string }>>({});
  const [saving, setSaving] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  useEffect(() => {
    if (q.data) setRows(Object.fromEntries(q.data.students.map((s) => [s.id, { status: s.status, note: s.note ?? '' }])));
  }, [q.data]);
  const counts = useMemo(() => {
    const c: Record<string, number> = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 };
    Object.values(rows).forEach((r) => c[r.status]++);
    return c;
  }, [rows]);
  const save = async () => {
    setSaving(true);
    try {
      await api.put('/attendance/sheet', {
        sectionId,
        date,
        periodNo: period,
        sectionSubjectId: q.data?.timetableEntry?.sectionSubjectId,
        records: Object.entries(rows).map(([studentId, r]) => ({ studentId, status: r.status, note: r.note || undefined })),
      });
      toast('تم حفظ الحضور وإشعار أولياء أمور الغائبين والمتأخرين');
      refreshCounts();
      back();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  if (!period) return <DataState q={periods}>{() => null}</DataState>;
  return (
    <DataState q={q}>
      {(d) => (
        <div className="stack sheet">
          <Card>
            <div className="strong">{sectionLabel(d.section)} — الحصة {period}</div>
            <div className="muted small">
              {fmtDate(date)}
              {d.timetableEntry && ` · ${d.timetableEntry.sectionSubject.subject.name} · ${d.timetableEntry.teacher.user.fullName}`}
            </div>
            <div className="badges">
              {d.session ? <Badge color="green">مسجل مسبقاً ({d.session.takenBy?.fullName} · {fmtDateTime(d.session.updatedAt)}) — الحفظ يحدّث السجل نفسه</Badge> : <Badge color="amber">لم يُسجل الحضور لهذه الحصة بعد</Badge>}
            </div>
            <div className="att-counts">
              {STATUSES.map((k) => (
                <span key={k} className={`att-count ${k}`}>
                  {ATTENDANCE_LABELS[k]} <b>{counts[k]}</b>
                </span>
              ))}
            </div>
          </Card>
          {d.students.length === 0 ? (
            <Empty text="لا يوجد طلاب في هذا المستوى" />
          ) : (
            <>
              <button className="btn btn-soft block" onClick={() => setRows(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, { ...v, status: 'PRESENT' }])))}>
                <CheckCheck size={16} /> تحديد الجميع حاضرين
              </button>
              <Card className="flush">
                {d.students.map((s, i) => {
                  const r = rows[s.id] ?? { status: 'PRESENT', note: '' };
                  return (
                    <div key={s.id} className={`att-student ${r.status}`}>
                      <div className="att-name">
                        <span className="muted num">{i + 1}</span>
                        <span className="grow strong">{s.fullName}</span>
                        <button className="link small" onClick={() => setNoteFor(noteFor === s.id ? null : s.id)}>
                          {r.note ? 'ملاحظة ✓' : 'ملاحظة'}
                        </button>
                      </div>
                      <div className="att-buttons">
                        {STATUSES.map((st) => (
                          <button key={st} className={`att-btn ${st} ${r.status === st ? 'on' : ''}`} onClick={() => setRows({ ...rows, [s.id]: { ...r, status: st } })}>
                            {ATTENDANCE_LABELS[st]}
                          </button>
                        ))}
                      </div>
                      {noteFor === s.id && <input className="input" value={r.note} placeholder="ملاحظة اختيارية" onChange={(e) => setRows({ ...rows, [s.id]: { ...r, note: e.target.value } })} />}
                    </div>
                  );
                })}
              </Card>
              <div className="sticky-actions">
                <button className="btn block" onClick={save} disabled={saving}>
                  <Save size={17} /> {saving ? 'جارٍ الحفظ…' : `حفظ الحضور (${d.students.length} طالب)`}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </DataState>
  );
}
