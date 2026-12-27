import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Paperclip, Pin, Plus, Send, X } from 'lucide-react';
import { api, openAttachment } from '../api';
import { fmtDateTime, relTime, ROLE_LABELS } from '../format';
import { Badge, Card, DataState, Empty, Field, Loader, ErrorBox, PageTitle, Route, SectionChips, useApi, useApp, sectionLabel } from '../ui';

// ===================================================================== الإعلانات
interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: string;
  audienceLabel: string;
  pinned: boolean;
  createdAt: string;
  author: { fullName: string } | null;
  section: { name: string; gradeLevel: { name: string } } | null;
  gradeLevel: { name: string } | null;
}

export function AnnouncementsScreen() {
  const { go, can } = useApp();
  const q = useApi<Announcement[]>('/announcements');
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="الإعلانات والتعاميم" sub="تعاميم الإدارة للمعلمين والإعلانات الخاصة بمستوياتك" />
        {can('announcements.manage') && (
          <button className="btn btn-sm" onClick={() => go({ name: 'newAnnouncement' })}>
            <Plus size={15} /> إعلان لمستوى
          </button>
        )}
      </div>
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد إعلانات حالياً">
        {(items) => (
          <>
            {items.map((a) => (
              <Card key={a.id} className={a.pinned ? 'pinned' : ''}>
                <div className="ann-head">
                  {a.pinned && <Pin size={16} className="gold" />}
                  <h3>{a.title}</h3>
                </div>
                <Badge color="brand">{a.audience === 'SECTION' && a.section ? sectionLabel(a.section) : a.audience === 'GRADE' && a.gradeLevel ? a.gradeLevel.name : a.audienceLabel}</Badge>
                <p className="body-text">{a.body}</p>
                <div className="muted small">
                  {a.author?.fullName} · {fmtDateTime(a.createdAt)}
                </div>
              </Card>
            ))}
          </>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== التنبيهات
interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

/** تحويل رابط إشعار المنصة إلى شاشة في التطبيق */
export function routeForLink(link: string | null): Route {
  if (!link) return { name: 'notifications' };
  const uuid = '([0-9a-f-]{36})';
  const m = link.match(/\/messages\?c=([0-9a-f-]{36})/);
  if (m) return { name: 'thread', id: m[1] };
  const as = link.match(new RegExp('/assessments/' + uuid));
  if (as) return { name: 'assessment', id: as[1] };
  const cl = link.match(new RegExp('/classes/' + uuid));
  if (cl) return { name: 'class', id: cl[1] };
  const hw = link.match(new RegExp('/homework/' + uuid));
  if (hw) return { name: 'homeworkDetail', id: hw[1] };
  if (link.includes('/messages')) return { name: 'messages' };
  if (link.includes('/announcements')) return { name: 'announcements' };
  if (link.includes('/classes')) return { name: 'classes' };
  if (link.includes('/assessments') || link.includes('/grades')) return { name: 'grades' };
  if (link.includes('/attendance')) return { name: 'attendance' };
  if (link.includes('/homework')) return { name: 'homework' };
  if (link.includes('/notes')) return { name: 'notes' };
  return { name: 'notifications' };
}

export function NotificationsScreen() {
  const { go, refreshCounts, toast } = useApp();
  const q = useApi<Notification[]>('/notifications');
  const readAll = async () => {
    try {
      await api.post('/notifications/read-all');
      toast('تم تعليم الكل كمقروء');
      q.reload();
      refreshCounts();
    } catch (e) {
      toast((e as Error).message, 'err');
    }
  };
  const open = async (n: Notification) => {
    if (!n.readAt) await api.post(`/notifications/${n.id}/read`).catch(() => undefined);
    refreshCounts();
    go(routeForLink(n.link));
  };
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="التنبيهات" sub="التكليفات والتعاميم والعلامات والرسائل وتذكير الحضور" />
        <button className="btn btn-sm btn-soft" onClick={readAll}>
          <CheckCheck size={15} /> قراءة الكل
        </button>
      </div>
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد تنبيهات">
        {(items) => (
          <Card className="flush">
            {items.map((n) => (
              <button key={n.id} className={`notif ${n.readAt ? '' : 'unread'}`} onClick={() => open(n)}>
                <Bell size={20} className="notif-icon" />
                <span className="grow">
                  <span className="notif-title">{n.title}</span>
                  {n.body && <span className="notif-body">{n.body}</span>}
                  <span className="muted small">{relTime(n.createdAt)}</span>
                </span>
                {!n.readAt && <span className="unread-dot" />}
              </button>
            ))}
          </Card>
        )}
      </DataState>
    </div>
  );
}

// ===================================================================== الرسائل
interface ConvSummary {
  id: string;
  subject: string;
  updatedAt: string;
  participants: { id: string; fullName: string; role: string }[];
  lastMessage: { body: string; createdAt: string } | null;
  unread: number;
}
interface ConvFull {
  id: string;
  subject: string;
  participants: { user: { id: string; fullName: string; role: string } }[];
  messages: { id: string; body: string; createdAt: string; sender: { id: string; fullName: string } | null; attachments: { id: string; originalName: string }[] }[];
}
interface Contact {
  userId: string;
  fullName: string;
  role: string;
  hint?: string;
}

export function MessagesScreen() {
  const { go } = useApp();
  const q = useApi<ConvSummary[]>('/messages/conversations');
  return (
    <div className="stack">
      <div className="title-row">
        <PageTitle title="الرسائل" sub="تواصل مع إدارة المدرسة وأولياء أمور طلابك" />
        <button className="btn btn-sm" onClick={() => go({ name: 'compose' })}>
          <Plus size={15} /> رسالة جديدة
        </button>
      </div>
      <DataState q={q} empty={(d) => d.length === 0} emptyText="لا توجد محادثات بعد. ابدأ رسالة جديدة للإدارة أو لولي أمر.">
        {(items) => (
          <Card className="flush">
            {items.map((c) => (
              <button key={c.id} className="conv" onClick={() => go({ name: 'thread', id: c.id })}>
                <div className="avatar sm">{c.participants[0]?.fullName.charAt(0) ?? '؟'}</div>
                <span className="grow">
                  <span className="conv-top">
                    <span className={c.unread ? 'strong' : ''}>{c.participants.map((p) => p.fullName).join('، ')}</span>
                    <span className="muted small">{relTime(c.updatedAt)}</span>
                  </span>
                  <span className="conv-subject">{c.subject}</span>
                  <span className="muted small ellipsis">{c.lastMessage?.body}</span>
                </span>
                {c.unread > 0 && <span className="count-pill">{c.unread}</span>}
              </button>
            ))}
          </Card>
        )}
      </DataState>
    </div>
  );
}

export function ThreadScreen({ id }: { id: string }) {
  const { me, refreshCounts, toast } = useApp();
  const q = useApi<ConvFull>(`/messages/conversations/${id}`);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
    if (q.data) refreshCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);
  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      await api.post(`/messages/conversations/${id}`, { body: body.trim() });
      setBody('');
      q.reload();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSending(false);
    }
  };
  if (q.loading && !q.data) return <Loader />;
  if (!q.data) return <ErrorBox text={q.error ?? 'تعذر فتح المحادثة'} onRetry={q.reload} />;
  const c = q.data;
  return (
    <div className="thread">
      <div className="thread-head">
        <div className="strong">{c.subject}</div>
        <div className="muted small">{c.participants.filter((p) => p.user.id !== me.id).map((p) => `${p.user.fullName} (${ROLE_LABELS[p.user.role] ?? ''})`).join('، ')}</div>
      </div>
      <div className="bubbles">
        {c.messages.map((m) => {
          const mine = m.sender?.id === me.id;
          return (
            <div key={m.id} className={`bubble-row ${mine ? 'mine' : ''}`}>
              <div className="bubble">
                {!mine && <div className="bubble-sender">{m.sender?.fullName}</div>}
                <p>{m.body}</p>
                {m.attachments.map((f) => (
                  <button key={f.id} className="file-chip" onClick={() => openAttachment(f.id, f.originalName).catch((e) => toast(e.message, 'err'))}>
                    <Paperclip size={13} /> {f.originalName}
                  </button>
                ))}
                <div className="bubble-time">{fmtDateTime(m.createdAt)}</div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <div className="composer">
        <textarea rows={1} value={body} onChange={(e) => setBody(e.target.value)} placeholder="اكتب ردك…" />
        <button className="btn send" onClick={send} disabled={sending || !body.trim()} aria-label="إرسال">
          <Send size={18} />
        </button>
      </div>
    </div>
  );
}

export function ComposeScreen() {
  const { go, back, toast } = useApp();
  const contacts = useApi<Contact[]>('/messages/contacts');
  const [to, setTo] = useState<Contact[]>([]);
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    setSending(true);
    try {
      const r = await api.post<{ id: string }>('/messages/conversations', { recipientIds: to.map((t) => t.userId), subject: subject.trim(), body: body.trim() });
      toast('تم إرسال الرسالة');
      back();
      go({ name: 'thread', id: r.id });
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSending(false);
    }
  };
  const shown = (contacts.data ?? []).filter((c) => !to.some((t) => t.userId === c.userId) && (!search || c.fullName.includes(search) || c.hint?.includes(search)));
  return (
    <div className="stack">
      <PageTitle title="رسالة جديدة" sub="يمكنك مراسلة إدارة المدرسة وأولياء أمور طلاب مستوياتك فقط" />
      <Card>
        <label className="field-label">إلى</label>
        <div className="chips wrap">
          {to.map((t) => (
            <span key={t.userId} className="chip active">
              {t.fullName}
              <button onClick={() => setTo(to.filter((x) => x.userId !== t.userId))} aria-label="إزالة">
                <X size={13} />
              </button>
            </span>
          ))}
        </div>
        <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="ابحث باسم الإداري أو ولي الأمر أو الطالب…" />
        <div className="contact-list">
          {contacts.loading ? (
            <Loader />
          ) : shown.length === 0 ? (
            <Empty text="لا توجد نتائج" />
          ) : (
            shown.slice(0, 60).map((c) => (
              <button key={c.userId} className="contact" onClick={() => setTo([...to, c])}>
                <span>
                  {c.fullName} <small className="muted">({ROLE_LABELS[c.role] ?? ''})</small>
                </span>
                <small className="muted ellipsis">{c.hint}</small>
              </button>
            ))
          )}
        </div>
        <label className="field-label">الموضوع</label>
        <input className="input" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
        <label className="field-label">نص الرسالة</label>
        <textarea className="input" rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        <button className="btn block" onClick={send} disabled={sending || !to.length || !subject.trim() || !body.trim()}>
          <Send size={16} /> {sending ? 'جارٍ الإرسال…' : 'إرسال'}
        </button>
      </Card>
    </div>
  );
}

/** إعلان من المعلم لأحد مستوياته (الخادم يمنع نشره لغير مستوياته ويُشعر أولياء الأمور والمعلمين فيه) */
export function NewAnnouncementScreen() {
  const { back, toast } = useApp();
  const [sectionId, setSectionId] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const save = async () => {
    if (!sectionId) return toast('اختر المستوى', 'err');
    if (!title.trim() || !body.trim()) return toast('اكتب العنوان والنص', 'err');
    setSaving(true);
    try {
      await api.post('/announcements', { audience: 'SECTION', sectionId, title: title.trim(), body: body.trim() });
      toast('تم نشر الإعلان وإشعار أولياء أمور المستوى');
      back();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="stack">
      <PageTitle title="إعلان لمستوى" sub="يصل الإعلان لأولياء أمور طلاب المستوى ومعلميه" />
      <Card>
        <Field label="المستوى">
          <SectionChips value={sectionId} onChange={setSectionId} />
        </Field>
        <Field label="العنوان">
          <input className="input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label="النص">
          <textarea className="input" rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <button className="btn block" onClick={save} disabled={saving}>
          <Send size={16} /> {saving ? 'جارٍ النشر…' : 'نشر الإعلان'}
        </button>
      </Card>
    </div>
  );
}
