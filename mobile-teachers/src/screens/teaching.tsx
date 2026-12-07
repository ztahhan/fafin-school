import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ClipboardCheck, GraduationCap, Layers, NotebookPen, Plus, Search, Star } from 'lucide-react';
import { ATTENDANCE_LABELS, ASSESSMENT_STATUS, fmtDate, fmtNum, GENDER_LABELS, isoDate, scoreClass, STUDENT_STATUS } from '../format';
import { Badge, Card, DataState, Empty, ListItem, mySections, NoTeaching, PageTitle, Row, SectionChips, sectionLabel, Stat, useApi, useApp } from '../ui';
import { NotesList } from './notes';

// ===================================================================== الصفوف والمواد والشعب
export function ClassesScreen() {
  const { teaching, go } = useApp();
  const [view, setView] = useState<'subject' | 'grade'>('grade');
  if (!teaching) return null;
  const list = teaching.sectionSubjects;
  if (!list.length && !teaching.homeroom.length) return <NoTeaching />;
  const grades = [...new Set(list.map((s) => s.section.gradeLevel.name))];
  const subjects = [...new Set(list.map((s) => s.subject.name))];
  const sections = mySections(teaching);
  return (
    <div className="stack">
      <PageTitle title="صفوفي وموادي" sub="كل التكليفات المسندة إليك في السنة الحالية" />
      <div className="stats">
        <Stat label="الصفوف" value={grades.length} />
        <Stat label="الشعب" value={sections.length} />
        <Stat label="المواد" value={subjects.length} />
        <Stat label="حصص/أسبوع" value={list.reduce((a, s) => a + s.weeklyPeriods, 0)} />
      </div>
      {teaching.homeroom.length > 0 && (
        <Card title={<span className="row-gap"><Star size={16} className="gold" /> أنت مربي صف</span>}>
          <div className="chips wrap">
            {teaching.homeroom.map((h) => (
              <button key={h.id} className="chip" onClick={() => go({ name: 'students' })}>
                {sectionLabel(h)}
              </button>
            ))}
          </div>
        </Card>
      )}
      <div className="seg">
        <button className={view === 'grade' ? 'active' : ''} onClick={() => setView('grade')}>حسب الصف والشعبة</button>
        <button className={view === 'subject' ? 'active' : ''} onClick={() => setView('subject')}>حسب المادة</button>
      </div>
      {view === 'grade'
        ? sections.map((sec) => {
            const items = list.filter((s) => s.section.id === sec.id);
            if (!items.length) return null;
            return (
              <Card key={sec.id} title={sectionLabel(sec)} action={<span className="muted small">{items[0].section._count.enrollments} طالب</span>} className="flush">
                {items.map((s) => (
                  <ListItem key={s.id} icon={<BookOpen size={18} />} title={s.subject.name} sub={`${s.weeklyPeriods} حصص أسبوعياً · المعامل ${s.coefficient}`} onClick={() => go({ name: 'class', id: s.id })} />
                ))}
              </Card>
            );
          })
        : subjects.map((name) => (
            <Card key={name} title={name} className="flush">
              {list
                .filter((s) => s.subject.name === name)
                .map((s) => (
                  <ListItem key={s.id} icon={<Layers size={18} />} title={sectionLabel(s.section)} sub={`${s.section._count.enrollments} طالب · ${s.weeklyPeriods} حصص أسبوعياً`} onClick={() => go({ name: 'class', id: s.id })} />
                ))}
            </Card>
          ))}
    </div>
  );
}

interface Gradebook {
  sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } };
  terms: { id: string; name: string }[];
  assessments: { id: string; title: string; typeLabel: string; maxScore: number; weight: number; status: string; termId: string; scores: { studentId: string; value: number | null; absent: boolean }[] }[];
  students: { id: string; fullName: string; terms: Record<string, number | null>; year: number | null }[];
  passMark: number;
}

/** مادة في شعبة: الإجراءات السريعة + الطلاب ومعدلاتهم + تقييمات المادة */
export function ClassScreen({ id }: { id: string }) {
  const { teaching, go, can } = useApp();
  const ss = teaching?.sectionSubjects.find((s) => s.id === id);
  const q = useApi<Gradebook>(ss ? `/gradebook/${id}` : null);
  if (!teaching) return null;
  if (!ss) return <Empty text="هذه المادة غير مسندة إليك" />;
  return (
    <div className="stack">
      <div className="profile-head">
        <div className="avatar lg"><BookOpen size={26} /></div>
        <div>
          <h1>{ss.subject.name}</h1>
          <p>{sectionLabel(ss.section)} · {ss.section._count.enrollments} طالب · {ss.weeklyPeriods} حصص أسبوعياً</p>
        </div>
      </div>
      <div className="shortcuts compact">
        {can('attendance.record') && (
          <button className="shortcut" onClick={() => go({ name: 'sheet', sectionId: ss.section.id, date: isoDate(), periodNo: 0 })}>
            <span className="sc-icon"><ClipboardCheck /></span><span>الحضور</span>
          </button>
        )}
        {can('assessments.manage') && (
          <button className="shortcut" onClick={() => go({ name: 'assessmentForm', ss: id })}>
            <span className="sc-icon"><Plus /></span><span>تقييم جديد</span>
          </button>
        )}
        {can('homework.manage') && (
          <button className="shortcut" onClick={() => go({ name: 'homeworkForm', ss: id })}>
            <span className="sc-icon"><BookOpen /></span><span>واجب جديد</span>
          </button>
        )}
      </div>
      <DataState q={q}>
        {(d) => (
          <>
            <Card title="التقييمات" className="flush">
              {d.assessments.length === 0 ? (
                <Empty text="لا توجد تقييمات لهذه المادة بعد" />
              ) : (
                d.assessments.map((a) => (
                  <ListItem
                    key={a.id}
                    icon={<GraduationCap size={18} />}
                    title={a.title}
                    sub={`${a.typeLabel} · من ${a.maxScore} · الوزن ${a.weight}% · ${d.terms.find((t) => t.id === a.termId)?.name ?? ''}`}
                    end={<Badge color={a.status === 'APPROVED' ? 'green' : a.status === 'SUBMITTED' ? 'amber' : 'gray'}>{ASSESSMENT_STATUS[a.status]}</Badge>}
                    onClick={() => go({ name: 'assessment', id: a.id })}
                  />
                ))
              )}
            </Card>
            <Card title="الطلاب ومعدلاتهم" className="flush">
              {d.students.length === 0 ? (
                <Empty text="لا يوجد طلاب في هذه الشعبة" />
              ) : (
                d.students.map((s) => (
                  <ListItem
                    key={s.id}
                    icon={<span className="avatar sm">{s.fullName.charAt(0)}</span>}
                    title={s.fullName}
                    sub={d.terms.map((t) => `${t.name}: ${fmtNum(s.terms[t.id])}`).join(' · ')}
                    end={<b className={`num ${scoreClass(s.year, d.passMark)}`}>{fmtNum(s.year)}</b>}
                    onClick={() => go({ name: 'student', id: s.id })}
                  />
                ))
              )}
            </Card>
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== الطلاب
interface StudentRow {
  id: string;
  fullName: string;
  studentNumber: string;
  gender: string;
  section: { name: string; gradeLevel: { name: string } } | null;
}

export function StudentsScreen() {
  const { go, teaching } = useApp();
  const [sectionId, setSectionId] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  const qs = new URLSearchParams({ pageSize: '200', ...(sectionId ? { sectionId } : {}), ...(debounced ? { search: debounced } : {}) });
  const q = useApi<{ items: StudentRow[]; total: number }>(`/students?${qs}`);
  if (teaching && !mySections(teaching).length) return <NoTeaching />;
  return (
    <div className="stack">
      <PageTitle title="طلابي" sub="طلاب الشعب التي تدرّسها فقط" />
      <SectionChips value={sectionId} onChange={setSectionId} all="كل شعبي" />
      <div className="search">
        <Search size={17} />
        <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم الطالب أو رقمه…" />
      </div>
      <DataState q={q} empty={(d) => d.items.length === 0} emptyText="لا يوجد طلاب مطابقون">
        {(d) => (
          <Card title={`${d.total} طالب`} className="flush">
            {d.items.map((s) => (
              <ListItem
                key={s.id}
                icon={<span className="avatar sm">{s.fullName.charAt(0)}</span>}
                title={s.fullName}
                sub={`${s.section ? sectionLabel(s.section) : '—'} · رقم ${s.studentNumber} · ${GENDER_LABELS[s.gender] ?? ''}`}
                onClick={() => go({ name: 'student', id: s.id })}
              />
            ))}
          </Card>
        )}
      </DataState>
    </div>
  );
}

interface StudentFull {
  id: string;
  studentNumber: string;
  fullName: string;
  gender: string;
  birthDate: string | null;
  healthNotes: string | null;
  status: string;
  enrollments: { id: string; year: { name: string; isCurrent: boolean }; section: { name: string; gradeLevel: { name: string } } }[];
  guardians?: { relation: string; guardian: { user: { fullName: string } } }[];
}
interface GradesData {
  terms: { id: string; name: string }[];
  passMark: number;
  result: { subjects: { sectionSubjectId: string; subjectName: string; terms: Record<string, number | null>; year: number | null }[] } | null;
}
interface AttendanceData {
  summary: Record<string, number>;
  attendanceRate: number | null;
  records: { id: string; status: string; note: string | null; date: string; periodNo: number; subject: string | null }[];
}

/** ملف الطالب للمعلم: البيانات، العلامات في مواده، الحضور، الملاحظات */
export function StudentScreen({ id }: { id: string }) {
  const { teaching, go, can } = useApp();
  const [tab, setTab] = useState<'grades' | 'attendance' | 'notes'>('grades');
  const q = useApi<StudentFull>(`/students/${id}`);
  const grades = useApi<GradesData>(tab === 'grades' ? `/grades/student/${id}` : null);
  const att = useApi<AttendanceData>(tab === 'attendance' ? `/attendance/student/${id}` : null);
  const mine = useMemo(() => new Set((teaching?.sectionSubjects ?? []).map((s) => s.id)), [teaching]);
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
                <p>{cur ? sectionLabel(cur.section) : 'غير مسجل في شعبة هذا العام'} · رقم {s.studentNumber}</p>
              </div>
            </div>
            <Card>
              <Row label="الجنس" value={GENDER_LABELS[s.gender]} />
              <Row label="تاريخ الميلاد" value={fmtDate(s.birthDate)} />
              <Row label="الحالة" value={<Badge color={s.status === 'ACTIVE' ? 'green' : 'gray'}>{STUDENT_STATUS[s.status] ?? s.status}</Badge>} />
              {s.healthNotes && <div className="note-box amber">ملاحظات صحية: {s.healthNotes}</div>}
            </Card>
            <div className="seg">
              <button className={tab === 'grades' ? 'active' : ''} onClick={() => setTab('grades')}>العلامات</button>
              <button className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}>الحضور</button>
              <button className={tab === 'notes' ? 'active' : ''} onClick={() => setTab('notes')}>الملاحظات</button>
            </div>
            {tab === 'grades' && (
              <DataState q={grades}>
                {(g) => {
                  const subjects = (g.result?.subjects ?? []).filter((x) => mine.has(x.sectionSubjectId));
                  return subjects.length === 0 ? (
                    <Empty text="لا توجد علامات في موادك بعد" />
                  ) : (
                    <Card className="flush">
                      {subjects.map((x) => (
                        <ListItem
                          key={x.sectionSubjectId}
                          icon={<GraduationCap size={18} />}
                          title={x.subjectName}
                          sub={g.terms.map((t) => `${t.name}: ${fmtNum(x.terms[t.id])}`).join(' · ')}
                          end={<b className={`num ${scoreClass(x.year, g.passMark)}`}>{fmtNum(x.year)}</b>}
                          onClick={() => go({ name: 'class', id: x.sectionSubjectId })}
                        />
                      ))}
                    </Card>
                  );
                }}
              </DataState>
            )}
            {tab === 'attendance' && (
              <DataState q={att}>
                {(d) => (
                  <>
                    <div className="stats">
                      <Stat label="نسبة الحضور" value={d.attendanceRate != null ? `${d.attendanceRate}%` : '—'} tone="good" />
                      <Stat label="غياب" value={d.summary.ABSENT ?? 0} tone="bad" />
                      <Stat label="تأخر" value={d.summary.LATE ?? 0} tone="warn" />
                    </div>
                    {d.records.length === 0 ? (
                      <Empty text="لا يوجد غياب أو تأخر مسجل" />
                    ) : (
                      <Card>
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
            )}
            {tab === 'notes' && (
              <>
                {can('notes.manage') && (
                  <button className="btn block" onClick={() => go({ name: 'noteForm', studentId: id })}>
                    <NotebookPen size={16} /> إضافة ملاحظة أو تقييم سلوكي
                  </button>
                )}
                <NotesList query={`?studentId=${id}`} />
              </>
            )}
          </div>
        );
      }}
    </DataState>
  );
}

// ===================================================================== الجدول
interface TTData {
  entries: { id: string; day: number; periodNo: number; room?: string | null; section: { name: string; gradeLevel: { name: string } }; sectionSubject: { id: string; subject: { name: string } } }[];
  days: { day: number; name: string }[];
  periods: { number: number; startTime: string; endTime: string }[];
}

export function TimetableScreen() {
  const { go } = useApp();
  const q = useApi<TTData>('/timetable/my');
  const [day, setDay] = useState<number | null>(null);
  useEffect(() => {
    if (q.data && day === null) {
      const today = new Date().getDay();
      setDay(q.data.days.some((d) => d.day === today) ? today : q.data.days[0]?.day ?? 0);
    }
  }, [q.data, day]);
  return (
    <div className="stack">
      <PageTitle title="جدولي الأسبوعي" sub={q.data ? `${q.data.entries.length} حصة أسبوعياً` : undefined} />
      <DataState q={q} empty={(d) => d.entries.length === 0} emptyText="لا توجد حصص لك في الجدول بعد">
        {(d) => (
          <>
            <div className="day-tabs">
              {d.days.map((x) => (
                <button key={x.day} className={`day-tab ${day === x.day ? 'active' : ''}`} onClick={() => setDay(x.day)}>
                  {x.name}
                  <small>{d.entries.filter((e) => e.day === x.day).length}</small>
                </button>
              ))}
            </div>
            <div className="periods">
              {d.periods.map((p) => {
                const e = d.entries.find((x) => x.day === day && x.periodNo === p.number);
                return (
                  <div key={p.number} className={`period ${e ? 'tappable' : 'free'}`} onClick={e ? () => go({ name: 'class', id: e.sectionSubject.id }) : undefined}>
                    <div className="period-no">
                      <b>{p.number}</b>
                      <span dir="ltr">{p.startTime}</span>
                    </div>
                    {e ? (
                      <div className="period-body">
                        <div className="period-subject">{e.sectionSubject.subject.name}</div>
                        <div className="muted small">
                          {sectionLabel(e.section)}
                          {e.room ? ` · قاعة ${e.room}` : ''}
                        </div>
                      </div>
                    ) : (
                      <div className="period-body muted small">فراغ</div>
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

