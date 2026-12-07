import { Bell, BookOpen, CalendarClock, CalendarX, ClipboardList, FileText, GraduationCap, Megaphone, MessageCircle, NotebookPen, Users } from 'lucide-react';
import { fmtNum } from '../format';
import { Card, DataState, Empty, useApi, useApp } from '../ui';

interface ParentDash {
  year: { name: string } | null;
  recentAnnouncements: number;
  children: {
    id: string;
    fullName: string;
    studentNumber: string;
    section: { name: string; gradeLevel: { name: string } } | null;
    absences: number;
    upcomingHomework: number;
    notes: number;
    recentScores: { subject: string; title: string; value: number | null; absent: boolean; maxScore: number }[];
  }[];
}

export function HomeScreen() {
  const { me, go, setChild, counts } = useApp();
  const q = useApi<ParentDash>('/dashboard/parent');
  const open = (id: string, r: Parameters<typeof go>[0]) => {
    setChild(id);
    go(r);
  };
  const shortcuts = [
    { icon: <CalendarClock />, label: 'الجدول', r: { name: 'timetable' } as const },
    { icon: <GraduationCap />, label: 'العلامات', r: { name: 'grades' } as const },
    { icon: <CalendarX />, label: 'الحضور', r: { name: 'attendance' } as const },
    { icon: <BookOpen />, label: 'الواجبات', r: { name: 'homework' } as const },
    { icon: <NotebookPen />, label: 'الملاحظات', r: { name: 'notes' } as const },
    { icon: <Megaphone />, label: 'الإعلانات', r: { name: 'announcements' } as const },
    { icon: <MessageCircle />, label: 'الرسائل', r: { name: 'messages' } as const, n: counts.messages },
    { icon: <Bell />, label: 'التنبيهات', r: { name: 'notifications' } as const, n: counts.notifications },
    { icon: <FileText />, label: 'التقارير', r: { name: 'reports' } as const },
  ];
  return (
    <div className="stack">
      <div className="hero">
        <div className="hero-hello">أهلاً بك</div>
        <div className="hero-name">{me.fullName}</div>
        <div className="hero-sub">{q.data?.year ? `السنة الدراسية ${q.data.year.name}` : 'متابعة أبنائك في المدرسة'}</div>
      </div>

      <div className="shortcuts">
        {shortcuts.map((s) => (
          <button key={s.label} className="shortcut" onClick={() => go(s.r)}>
            <span className="sc-icon">{s.icon}</span>
            <span>{s.label}</span>
            {!!s.n && <span className="dot-count">{s.n > 99 ? '99+' : s.n}</span>}
          </button>
        ))}
      </div>

      <DataState q={q}>
        {(d) => (
          <>
            {d.recentAnnouncements > 0 && (
              <button className="banner" onClick={() => go({ name: 'announcements' })}>
                <Megaphone size={20} /> لديك {d.recentAnnouncements} إعلان من المدرسة خلال الأسبوعين الماضيين
              </button>
            )}
            {d.children.length === 0 ? (
              <Empty text="لا يوجد أبناء مرتبطون بحسابك. تواصل مع إدارة المدرسة." />
            ) : (
              d.children.map((c) => (
                <Card
                  key={c.id}
                  title={
                    <div>
                      <div className="child-name">{c.fullName}</div>
                      <div className="muted small">{c.section ? `${c.section.gradeLevel.name} — الشعبة ${c.section.name}` : 'غير مسجل في شعبة'} · {c.studentNumber}</div>
                    </div>
                  }
                  action={
                    <button className="btn btn-sm btn-soft" onClick={() => go({ name: 'child', id: c.id })}>
                      <Users size={14} /> الملف
                    </button>
                  }
                >
                  <div className="mini-stats">
                    <button className="mini red" onClick={() => open(c.id, { name: 'attendance' })}>
                      <b>{c.absences}</b>
                      <span>غياب</span>
                    </button>
                    <button className="mini amber" onClick={() => open(c.id, { name: 'homework' })}>
                      <b>{c.upcomingHomework}</b>
                      <span>واجبات قادمة</span>
                    </button>
                    <button className="mini blue" onClick={() => open(c.id, { name: 'notes' })}>
                      <b>{c.notes}</b>
                      <span>ملاحظات</span>
                    </button>
                  </div>
                  <div className="section-label">
                    <ClipboardList size={15} /> آخر العلامات المعتمدة
                  </div>
                  {c.recentScores.length === 0 ? (
                    <p className="muted small">لا توجد علامات معتمدة بعد</p>
                  ) : (
                    <ul className="score-list">
                      {c.recentScores.map((s, i) => (
                        <li key={i}>
                          <span>
                            {s.subject} <small className="muted">— {s.title}</small>
                          </span>
                          <b>{s.absent ? 'غائب' : `${fmtNum(s.value)} / ${s.maxScore}`}</b>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button className="link" onClick={() => open(c.id, { name: 'grades' })}>
                    كل العلامات والمعدلات ←
                  </button>
                </Card>
              ))
            )}
          </>
        )}
      </DataState>
    </div>
  );
}
