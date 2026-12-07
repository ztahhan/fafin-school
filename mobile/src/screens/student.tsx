import { useEffect, useState } from 'react';
import { BookOpen, CalendarClock, CalendarX, ChevronDown, ChevronUp, FileText, GraduationCap, NotebookPen, Paperclip } from 'lucide-react';
import { openAttachment } from '../api';
import { ATTENDANCE_LABELS, fmtDate, fmtDateTime, fmtNum, GENDER_LABELS, HOMEWORK_STATUS, ROLE_LABELS, scoreClass, STUDENT_STATUS } from '../format';
import { Badge, Card, ChildPicker, DataState, Empty, NoChildren, PageTitle, Row, Stat, useApi, useApp } from '../ui';

// ===================================================================== الأبناء
interface MyChild {
  id: string;
  fullName: string;
  studentNumber: string;
  gender: string;
  birthDate: string | null;
  status: string;
  relation: string;
  section: { name: string; gradeLevel: { name: string }; homeroomTeacher: { user: { fullName: string } } | null } | null;
}

export function ChildrenScreen() {
  const { go } = useApp();
  const q = useApi<MyChild[]>('/my/children');
  return (
    <div className="stack">
      <PageTitle title="أبنائي" sub="الأبناء المرتبطون بحسابك وصفوفهم وشعبهم" />
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا يوجد أبناء مرتبطون بحسابك. تواصل مع إدارة المدرسة.">
        {(kids) => (
          <>
            {kids.map((k) => (
              <Card key={k.id} onClick={() => go({ name: 'child', id: k.id })}>
                <div className="child-row">
                  <div className="avatar">{k.fullName.charAt(0)}</div>
                  <div className="grow">
                    <div className="child-name">{k.fullName}</div>
                    <div className="muted small">
                      {k.section ? `${k.section.gradeLevel.name} — الشعبة ${k.section.name}` : 'غير مسجل في شعبة هذا العام'}
                    </div>
                    <div className="muted small">
                      رقم الطالب {k.studentNumber} · صلة القرابة: {k.relation}
                    </div>
                    {k.section?.homeroomTeacher && <div className="muted small">مربي الصف: {k.section.homeroomTeacher.user.fullName}</div>}
                  </div>
                  <Badge color={k.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[k.status] ?? k.status}</Badge>
                </div>
              </Card>
            ))}
          </>
        )}
      </DataState>
    </div>
  );
}

interface StudentFull {
  id: string;
  studentNumber: string;
  fullName: string;
  motherName: string | null;
  gender: string;
  birthDate: string | null;
  birthPlace: string | null;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  healthNotes: string | null;
  enrollmentDate: string;
  status: string;
  enrollments: { id: string; year: { name: string; isCurrent: boolean }; section: { name: string; gradeLevel: { name: string } } }[];
}

export function ChildScreen({ id }: { id: string }) {
  const { go, setChild } = useApp();
  const q = useApi<StudentFull>(`/students/${id}`);
  const open = (name: 'grades' | 'attendance' | 'homework' | 'notes' | 'timetable' | 'reports') => {
    setChild(id);
    go({ name });
  };
  return (
    <DataState q={q}>
      {(s) => {
        const cur = s.enrollments.find((e) => e.year.isCurrent);
        return (
          <div className="stack">
            <div className="profile-head">
              <div className="avatar lg">{s.fullName.charAt(0)}</div>
              <div>
                <h1>{s.fullName}</h1>
                <p>{cur ? `${cur.section.gradeLevel.name} — الشعبة ${cur.section.name}` : 'غير مسجل في شعبة هذا العام'}</p>
              </div>
            </div>
            <div className="shortcuts compact">
              <button className="shortcut" onClick={() => open('grades')}><span className="sc-icon"><GraduationCap /></span><span>العلامات</span></button>
              <button className="shortcut" onClick={() => open('attendance')}><span className="sc-icon"><CalendarX /></span><span>الحضور</span></button>
              <button className="shortcut" onClick={() => open('homework')}><span className="sc-icon"><BookOpen /></span><span>الواجبات</span></button>
              <button className="shortcut" onClick={() => open('notes')}><span className="sc-icon"><NotebookPen /></span><span>الملاحظات</span></button>
              <button className="shortcut" onClick={() => open('timetable')}><span className="sc-icon"><CalendarClock /></span><span>الجدول</span></button>
              <button className="shortcut" onClick={() => open('reports')}><span className="sc-icon"><FileText /></span><span>كشف العلامات</span></button>
            </div>
            <Card title="البيانات الشخصية">
              <Row label="رقم الطالب" value={s.studentNumber} />
              <Row label="اسم الأم" value={s.motherName} />
              <Row label="الجنس" value={GENDER_LABELS[s.gender]} />
              <Row label="تاريخ الميلاد" value={fmtDate(s.birthDate)} />
              <Row label="مكان الميلاد" value={s.birthPlace} />
              <Row label="الجنسية" value={s.nationality} />
              <Row label="العنوان" value={s.address} />
              <Row label="تاريخ التسجيل" value={fmtDate(s.enrollmentDate)} />
              <Row label="الحالة" value={<Badge color={s.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[s.status] ?? s.status}</Badge>} />
              {s.healthNotes && <div className="note-box amber">ملاحظات صحية: {s.healthNotes}</div>}
            </Card>
            <Card title="السجل الدراسي">
              {s.enrollments.length === 0 && <p className="muted small">غير مسجل في أي شعبة</p>}
              {s.enrollments.map((e) => (
                <Row key={e.id} label={e.year.name} value={<>{e.section.gradeLevel.name} — {e.section.name} {e.year.isCurrent && <Badge color="brand">الحالية</Badge>}</>} />
              ))}
            </Card>
          </div>
        );
      }}
    </DataState>
  );
}

// ===================================================================== الجدول
interface TTData {
  entries: { id: string; day: number; periodNo: number; room?: string | null; sectionSubject: { subject: { name: string } }; teacher: { user: { fullName: string } } }[];
  days: { day: number; name: string }[];
  periods: { number: number; startTime: string; endTime: string }[];
}

export function TimetableScreen() {
  const { child, me } = useApp();
  const q = useApi<TTData>(child ? `/timetable/my?studentId=${child}` : null);
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => {
    if (q.data && day === null) {
      const today = new Date().getDay();
      setDay(q.data.days.some((d) => d.day === today) ? today : q.data.days[0]?.day ?? 0);
    }
  }, [q.data, day]);
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="الجدول المدرسي" sub="الحصص الأسبوعية لشعبة ابنك" />
      <ChildPicker />
      <DataState q={q} empty={(d) => d.entries.length === 0} emptyText="لم يُنشر جدول لهذه الشعبة بعد">
        {(d) => (
          <>
            <div className="day-tabs">
              {d.days.map((x) => (
                <button key={x.day} className={`day-tab ${day === x.day ? 'active' : ''}`} onClick={() => setDay(x.day)}>
                  {x.name}
                </button>
              ))}
            </div>
            <div className="periods">
              {d.periods.map((p) => {
                const e = d.entries.find((x) => x.day === day && x.periodNo === p.number);
                return (
                  <div key={p.number} className={`period ${e ? '' : 'free'}`}>
                    <div className="period-no">
                      <b>{p.number}</b>
                      <span dir="ltr">{p.startTime}</span>
                    </div>
                    {e ? (
                      <div className="period-body">
                        <div className="period-subject">{e.sectionSubject.subject.name}</div>
                        <div className="muted small">
                          {e.teacher.user.fullName}
                          {e.room ? ` · قاعة ${e.room}` : ''}
                        </div>
                      </div>
                    ) : (
                      <div className="period-body muted small">لا توجد حصة</div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== العلامات
interface GradesData {
  enrollment: { section: { name: string; gradeLevel: { name: string } } } | null;
  terms: { id: string; name: string }[];
  passMark: number;
  result: { subjects: { sectionSubjectId: string; subjectName: string; coefficient: number; terms: Record<string, number | null>; year: number | null }[]; termOverall: Record<string, number | null>; yearOverall: number | null } | null;
  rank: { rank: number | null; of: number } | null;
  assessments: { id: string; title: string; typeLabel: string; date: string; maxScore: number; weight: number; sectionSubjectId: string; term: { name: string }; score: { value: number | null; absent: boolean; comment: string | null } | null }[];
}

export function GradesScreen() {
  const { child, me } = useApp();
  const q = useApi<GradesData>(child ? `/grades/student/${child}` : null);
  const [open, setOpen] = useState<string | null>(null);
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="العلامات والنتائج" sub="العلامات المعتمدة من إدارة المدرسة فقط" />
      <ChildPicker />
      <DataState q={q}>
        {(d) => {
          if (!d.enrollment) return <Empty text="الطالب غير مسجل في شعبة خلال السنة الحالية" />;
          const r = d.result;
          return (
            <>
              <div className="stats">
                <Stat label="المعدل العام" value={<span className={scoreClass(r?.yearOverall, d.passMark)}>{fmtNum(r?.yearOverall)}</span>} />
                {d.terms.map((t) => (
                  <Stat key={t.id} label={`معدل ${t.name}`} value={<span className={scoreClass(r?.termOverall[t.id], d.passMark)}>{fmtNum(r?.termOverall[t.id])}</span>} />
                ))}
                {d.rank && <Stat label="الترتيب في الشعبة" value={d.rank.rank ? `${d.rank.rank} / ${d.rank.of}` : '—'} />}
              </div>
              {(r?.subjects ?? []).length === 0 && <Empty text="لا توجد علامات معتمدة بعد" />}
              {(r?.subjects ?? []).map((s) => {
                const items = d.assessments.filter((a) => a.sectionSubjectId === s.sectionSubjectId);
                const isOpen = open === s.sectionSubjectId;
                return (
                  <Card key={s.sectionSubjectId} className="subject-card">
                    <button className="subject-head" onClick={() => setOpen(isOpen ? null : s.sectionSubjectId)} disabled={!items.length}>
                      <div className="grow">
                        <div className="subject-name">{s.subjectName}</div>
                        <div className="term-pills">
                          {d.terms.map((t) => (
                            <span key={t.id}>
                              {t.name}: <b className={scoreClass(s.terms[t.id], d.passMark)}>{fmtNum(s.terms[t.id])}</b>
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className={`big-score ${scoreClass(s.year, d.passMark)}`}>{fmtNum(s.year)}</div>
                      {items.length > 0 && (isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />)}
                    </button>
                    {isOpen && (
                      <ul className="assess-list">
                        {items.map((a) => (
                          <li key={a.id}>
                            <div>
                              <div>{a.title}</div>
                              <div className="muted small">
                                {a.typeLabel} · {a.term.name} · {fmtDate(a.date)} · الوزن {a.weight}%
                              </div>
                              {a.score?.comment && <div className="muted small">ملاحظة: {a.score.comment}</div>}
                            </div>
                            <b>{a.score?.absent ? <Badge color="red">غائب</Badge> : a.score?.value != null ? `${a.score.value} / ${a.maxScore}` : '—'}</b>
                          </li>
                        ))}
                      </ul>
                    )}
                  </Card>
                );
              })}
            </>
          );
        }}
      </DataState>
    </div>
  );
}

// ===================================================================== الحضور
interface AttendanceData {
  summary: Record<string, number>;
  attendanceRate: number | null;
  records: { id: string; status: string; note: string | null; date: string; periodNo: number; subject: string | null }[];
}

export function AttendanceScreen() {
  const { child, me } = useApp();
  const q = useApi<AttendanceData>(child ? `/attendance/student/${child}` : null);
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="الحضور والغياب" sub="سجل الغياب والتأخر حسب الحصص" />
      <ChildPicker />
      <DataState q={q}>
        {(d) => (
          <>
            <div className="stats">
              <Stat label="نسبة الحضور" value={d.attendanceRate != null ? `${d.attendanceRate}%` : '—'} tone="good" />
              <Stat label="غياب" value={d.summary.ABSENT ?? 0} tone="bad" />
              <Stat label="تأخر" value={d.summary.LATE ?? 0} tone="warn" />
              <Stat label="غياب مبرر" value={d.summary.EXCUSED ?? 0} tone="info" />
            </div>
            {d.records.length === 0 ? (
              <Empty text="لا يوجد غياب أو تأخر مسجل 🎉" />
            ) : (
              <Card title="سجل الغياب والتأخر">
                {d.records.map((r) => (
                  <div key={r.id} className="att-row">
                    <Badge color={r.status === 'ABSENT' ? 'red' : r.status === 'LATE' ? 'amber' : 'blue'}>{ATTENDANCE_LABELS[r.status] ?? r.status}</Badge>
                    <div className="grow">
                      <div>{fmtDate(r.date)} · الحصة {r.periodNo}</div>
                      <div className="muted small">{r.subject ?? '—'}{r.note ? ` · ${r.note}` : ''}</div>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== الواجبات
interface Homework {
  id: string;
  title: string;
  description: string | null;
  dueDate: string;
  sectionSubject: { subject: { name: string } };
  teacher: { user: { fullName: string } } | null;
  attachments: { id: string; originalName: string }[];
  children: { studentId: string; status: string }[];
}

export function HomeworkScreen() {
  const { child, me, toast } = useApp();
  const q = useApi<Homework[]>(child ? `/homework?studentId=${child}` : null);
  const now = Date.now();
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="الواجبات المدرسية" sub="الواجبات القادمة والسابقة وحالة التسليم" />
      <ChildPicker />
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد واجبات حالياً">
        {(items) => (
          <>
            {items.map((h) => {
              const due = new Date(h.dueDate).getTime();
              const st = h.children.find((c) => c.studentId === child)?.status ?? 'PENDING';
              return (
                <Card key={h.id}>
                  <div className="hw-head">
                    <div className="grow">
                      <div className="brand-text small">{h.sectionSubject.subject.name}</div>
                      <div className="hw-title">{h.title}</div>
                    </div>
                    {due < now ? <Badge color={st === 'SUBMITTED' ? 'green' : st === 'MISSING' ? 'red' : st === 'LATE' ? 'amber' : 'gray'}>{HOMEWORK_STATUS[st]}</Badge> : <Badge color="blue">قادم</Badge>}
                  </div>
                  {h.description && <p className="body-text">{h.description}</p>}
                  <div className="muted small">
                    موعد التسليم: <b>{fmtDateTime(h.dueDate)}</b>
                    {h.teacher ? ` · ${h.teacher.user.fullName}` : ''}
                  </div>
                  {h.attachments.length > 0 && (
                    <div className="files">
                      {h.attachments.map((f) => (
                        <button key={f.id} className="file-chip" onClick={() => openAttachment(f.id, f.originalName).catch((e) => toast(e.message, 'err'))}>
                          <Paperclip size={14} /> {f.originalName}
                        </button>
                      ))}
                    </div>
                  )}
                </Card>
              );
            })}
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== ملاحظات المعلمين
interface Note {
  id: string;
  category: string;
  categoryLabel: string;
  content: string;
  createdAt: string;
  author: { fullName: string; role: string } | null;
}
const NOTE_COLORS: Record<string, 'green' | 'red' | 'blue' | 'purple' | 'gray'> = { POSITIVE: 'green', BEHAVIOR: 'red', ACADEMIC: 'blue', HEALTH: 'purple', GENERAL: 'gray' };

export function NotesScreen() {
  const { child, me } = useApp();
  const q = useApi<Note[]>(child ? `/notes?studentId=${child}` : null);
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="ملاحظات المعلمين" sub="الملاحظات التربوية التي شاركها المعلمون والإدارة معك" />
      <ChildPicker />
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد ملاحظات">
        {(notes) => (
          <>
            {notes.map((n) => (
              <Card key={n.id}>
                <div className="note-meta">
                  <Badge color={NOTE_COLORS[n.category] ?? 'gray'}>{n.categoryLabel}</Badge>
                  <span className="muted small">
                    {n.author?.fullName ?? '—'} ({ROLE_LABELS[n.author?.role ?? ''] ?? ''}) · {fmtDateTime(n.createdAt)}
                  </span>
                </div>
                <p className="body-text">{n.content}</p>
              </Card>
            ))}
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== التقارير (كشف العلامات)
interface Transcript {
  student: { fullName: string; studentNumber: string };
  year: { name: string } | null;
  enrollment: { section: { name: string; gradeLevel: { name: string } } } | null;
  terms: { id: string; name: string }[];
  passMark: number;
  result: { subjects: { sectionSubjectId: string; subjectName: string; coefficient: number; terms: Record<string, number | null>; year: number | null }[]; termOverall: Record<string, number | null>; yearOverall: number | null; rank?: number; passed: boolean | null } | null;
  classSize: number;
  attendance: Record<string, number>;
}

export function ReportsScreen() {
  const { child, me } = useApp();
  const q = useApi<Transcript>(child ? `/reports/student/${child}/transcript` : null);
  if (!me.children.length) return <NoChildren />;
  return (
    <div className="stack">
      <PageTitle title="التقارير المدرسية" sub="كشف العلامات السنوي (العلامات المعتمدة فقط)" />
      <ChildPicker />
      <DataState q={q}>
        {(t) =>
          !t.enrollment ? (
            <Empty text="الطالب غير مسجل في السنة الحالية" />
          ) : (
            <Card title={<>كشف علامات — {t.year?.name}</>}>
              <Row label="الطالب" value={t.student.fullName} />
              <Row label="رقم الطالب" value={t.student.studentNumber} />
              <Row label="الصف والشعبة" value={`${t.enrollment.section.gradeLevel.name} — ${t.enrollment.section.name}`} />
              <div className="table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>المادة</th>
                      {t.terms.map((x) => (
                        <th key={x.id}>{x.name}</th>
                      ))}
                      <th>السنوي</th>
                    </tr>
                  </thead>
                  <tbody>
                    {t.result?.subjects.map((s) => (
                      <tr key={s.sectionSubjectId}>
                        <td>{s.subjectName}</td>
                        {t.terms.map((x) => (
                          <td key={x.id} className={scoreClass(s.terms[x.id], t.passMark)}>{fmtNum(s.terms[x.id])}</td>
                        ))}
                        <td className={`strong ${scoreClass(s.year, t.passMark)}`}>{fmtNum(s.year)}</td>
                      </tr>
                    ))}
                    <tr className="total">
                      <td>المعدل العام</td>
                      {t.terms.map((x) => (
                        <td key={x.id}>{fmtNum(t.result?.termOverall[x.id])}</td>
                      ))}
                      <td>{fmtNum(t.result?.yearOverall)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <Row label="الترتيب في الشعبة" value={t.result?.rank ? `${t.result.rank} من ${t.classSize}` : '—'} />
              <Row label="النتيجة" value={t.result?.passed == null ? '—' : t.result.passed ? <Badge color="green">ناجح</Badge> : <Badge color="red">دون الحد المطلوب</Badge>} />
              <Row label="الغياب / التأخر / المبرر" value={`${t.attendance.ABSENT ?? 0} / ${t.attendance.LATE ?? 0} / ${t.attendance.EXCUSED ?? 0}`} />
              <p className="muted small">علامة النجاح: {t.passMark}.</p>
            </Card>
          )
        }
      </DataState>
    </div>
  );
}
