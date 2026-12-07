import { AlertTriangle, BookOpen, CalendarClock, CheckCircle2, ClipboardCheck, ClipboardList, GraduationCap, Layers, Megaphone, MessageCircle, NotebookPen, Users } from 'lucide-react';
import { fmtDateTime, isoDate } from '../format';
import { Badge, Card, DataState, Empty, ListItem, useApi, useApp } from '../ui';

interface TeacherDash {
  year: { name: string };
  counts: { classes: number; students: number; drafts: number; notes: number; todayPeriods: number };
  classes: { id: string; subject: { name: string }; section: { name: string; gradeLevel: { name: string }; _count: { enrollments: number } } }[];
  today: { id: string; periodNo: number; sectionId: string; recorded: boolean; section: { name: string; gradeLevel: { name: string } }; sectionSubject: { subject: { name: string } } }[];
  returned: { id: string; title: string; reviewNote: string | null; sectionSubject: { subject: { name: string } } }[];
  homework: { id: string; title: string; dueDate: string; sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } } }[];
}

/** لوحة المعلم: نفس بيانات /dashboard/teacher في منصة الويب */
export function HomeScreen() {
  const { me, go, counts, can } = useApp();
  const q = useApi<TeacherDash>('/dashboard/teacher');
  return (
    <DataState q={q}>
      {(d) => {
        const pending = d.today.filter((e) => !e.recorded).length;
        return (
          <div className="stack">
            <div className="hero">
              <div>
                <div className="hero-sub">أهلاً بك 👋</div>
                <div className="hero-name">{me.fullName}</div>
                <div className="hero-sub">السنة الدراسية {d.year.name}</div>
              </div>
              <div className="hero-today">
                <b>{d.counts.todayPeriods}</b>
                <span>حصص اليوم</span>
              </div>
            </div>

            {(pending > 0 || d.returned.length > 0 || counts.messages > 0) && (
              <div className="alerts">
                {pending > 0 && can('attendance.record') && (
                  <button className="alert amber" onClick={() => go({ name: 'attendance' })}>
                    <ClipboardCheck size={18} /> لم يُسجَّل الحضور في {pending} من حصص اليوم
                  </button>
                )}
                {d.returned.length > 0 && (
                  <button className="alert red" onClick={() => go({ name: 'assessment', id: d.returned[0].id })}>
                    <AlertTriangle size={18} /> أعادت الإدارة {d.returned.length} تقييم للتعديل
                  </button>
                )}
                {counts.messages > 0 && (
                  <button className="alert blue" onClick={() => go({ name: 'messages' })}>
                    <MessageCircle size={18} /> لديك {counts.messages} رسالة غير مقروءة
                  </button>
                )}
              </div>
            )}

            <div className="shortcuts">
              <Shortcut icon={<ClipboardCheck />} label="تسجيل الحضور" onClick={() => go({ name: 'attendance' })} badge={pending || undefined} />
              <Shortcut icon={<GraduationCap />} label="العلامات" onClick={() => go({ name: 'grades' })} badge={d.counts.drafts || undefined} />
              <Shortcut icon={<BookOpen />} label="الواجبات" onClick={() => go({ name: 'homework' })} />
              <Shortcut icon={<Layers />} label="صفوفي وموادي" onClick={() => go({ name: 'classes' })} />
              <Shortcut icon={<Users />} label="طلابي" onClick={() => go({ name: 'students' })} />
              <Shortcut icon={<CalendarClock />} label="جدولي" onClick={() => go({ name: 'timetable' })} />
              <Shortcut icon={<NotebookPen />} label="الملاحظات" onClick={() => go({ name: 'notes' })} />
              <Shortcut icon={<Megaphone />} label="الإعلانات" onClick={() => go({ name: 'announcements' })} />
              <Shortcut icon={<MessageCircle />} label="الرسائل" onClick={() => go({ name: 'messages' })} badge={counts.messages || undefined} />
            </div>

            <div className="stats">
              <Stat2 label="المواد والشعب" value={d.counts.classes} onClick={() => go({ name: 'classes' })} />
              <Stat2 label="طلابي" value={d.counts.students} onClick={() => go({ name: 'students' })} />
              <Stat2 label="تقييمات مسودة" value={d.counts.drafts} onClick={() => go({ name: 'grades' })} />
              <Stat2 label="ملاحظاتي" value={d.counts.notes} onClick={() => go({ name: 'notes' })} />
            </div>

            <Card title="حصص اليوم وتسجيل الحضور" className="flush">
              {d.today.length === 0 ? (
                <Empty text="لا توجد حصص لك اليوم" />
              ) : (
                d.today.map((e) => (
                  <ListItem
                    key={e.id}
                    icon={<b className="period-badge">{e.periodNo}</b>}
                    title={e.sectionSubject.subject.name}
                    sub={`${e.section.gradeLevel.name} — ${e.section.name}`}
                    end={e.recorded ? <Badge color="green"><CheckCircle2 size={12} /> سُجّل</Badge> : <Badge color="amber">سجّل الآن</Badge>}
                    onClick={() => go({ name: 'sheet', sectionId: e.sectionId, date: isoDate(), periodNo: e.periodNo })}
                  />
                ))
              )}
            </Card>

            {d.returned.length > 0 && (
              <Card title="تقييمات أعادتها الإدارة للتعديل" className="flush">
                {d.returned.map((a) => (
                  <ListItem key={a.id} icon={<ClipboardList size={18} />} title={`${a.sectionSubject.subject.name}: ${a.title}`} sub={a.reviewNote ?? undefined} onClick={() => go({ name: 'assessment', id: a.id })} />
                ))}
              </Card>
            )}

            <Card title="واجبات قادمة" className="flush">
              {d.homework.length === 0 ? (
                <Empty text="لا توجد واجبات قادمة" />
              ) : (
                d.homework.map((h) => (
                  <ListItem
                    key={h.id}
                    icon={<BookOpen size={18} />}
                    title={h.title}
                    sub={`${h.sectionSubject.subject.name} — ${h.sectionSubject.section.gradeLevel.name} ${h.sectionSubject.section.name} · التسليم ${fmtDateTime(h.dueDate)}`}
                    onClick={() => go({ name: 'homeworkDetail', id: h.id })}
                  />
                ))
              )}
            </Card>

            <Card title="موادي وشعبي" className="flush">
              {d.classes.length === 0 ? (
                <Empty text="لم تُسند إليك أي مادة بعد" />
              ) : (
                d.classes.map((c) => (
                  <ListItem key={c.id} icon={<Layers size={18} />} title={c.subject.name} sub={`${c.section.gradeLevel.name} — ${c.section.name} · ${c.section._count.enrollments} طالب`} onClick={() => go({ name: 'class', id: c.id })} />
                ))
              )}
            </Card>
          </div>
        );
      }}
    </DataState>
  );
}

function Shortcut({ icon, label, onClick, badge }: { icon: React.ReactNode; label: string; onClick: () => void; badge?: number }) {
  return (
    <button className="shortcut" onClick={onClick}>
      <span className="sc-icon">
        {icon}
        {badge ? <span className="sc-badge">{badge}</span> : null}
      </span>
      <span>{label}</span>
    </button>
  );
}

function Stat2({ label, value, onClick }: { label: string; value: number; onClick: () => void }) {
  return (
    <button className="stat" onClick={onClick}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </button>
  );
}
