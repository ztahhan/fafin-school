'use client';
import { tx, tr } from '@/lib/i18n';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, Megaphone, Paperclip, Pin, Plus, Send, Trash2, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { AUDIENCE_LABELS, fileSize, fmtDateTime, ROLE_LABELS } from '@/lib/format';
import { useFeedback } from './feedback';
import { refreshCounts } from './shell';
import { AttachmentLinks } from './student';
import { sectionLabel, useSections } from './pickers';
import { Badge, Button, Card, Checkbox, DataState, Empty, Field, Input, Loading, Modal, PageHeader, SearchInput, Select, Textarea, cn } from './ui';

// ====================================================================== الإعلانات
interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: string;
  audienceLabel: string;
  pinned: boolean;
  createdAt: string;
  authorId: string | null;
  author: { fullName: string; role: string } | null;
  section: { name: string; gradeLevel: { name: string } } | null;
  gradeLevel: { name: string } | null;
}

export function AnnouncementsView() {
  const { me, can } = useSession();
  const fb = useFeedback();
  const q = useApi<Announcement[]>('/announcements');
  const [open, setOpen] = useState(false);

  const remove = async (a: Announcement) => {
    if (!(await fb.confirm({ title: tx('حذف الإعلان'), message: tx('هل تريد حذف الإعلان "{0}"؟', a.title), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/announcements/${a.id}`);
      fb.success(tx('تم حذف الإعلان'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const pin = async (a: Announcement) => {
    try {
      await api.patch(`/announcements/${a.id}/pin`, { pinned: !a.pinned });
      fb.success(a.pinned ? tx('تم إلغاء التثبيت') : tx('تم تثبيت الإعلان'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('الإعلانات')}
        subtitle={tx('إعلانات الإدارة الموجهة إليك')}
        actions={
          can('announcements.manage') && (
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> {tx('إعلان جديد')}
            </Button>
          )
        }
      />
      <DataState {...q} empty={(d) => d.length === 0}>
        {(items) => (
          <div className="space-y-3">
            {items.map((a) => (
              <article key={a.id} className={cn('rounded-xl border bg-white p-5 shadow-sm', a.pinned ? 'border-amber-300' : 'border-slate-200')}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {a.pinned && <Pin className="h-4 w-4 text-amber-500" />}
                  <h3 className="text-lg font-semibold text-slate-800">{a.title}</h3>
                  <Badge color="brand">{a.audience === 'SECTION' && a.section ? sectionLabel(a.section) : a.audience === 'GRADE' && a.gradeLevel ? a.gradeLevel.name : AUDIENCE_LABELS[a.audience]}</Badge>
                  <span className="ms-auto flex items-center gap-1">
                    {me.role === 'ADMIN' && (
                      <Button variant="ghost" size="sm" onClick={() => pin(a)}>
                        <Pin className="h-3.5 w-3.5" /> {a.pinned ? tx('إلغاء التثبيت') : tx('تثبيت')}
                      </Button>
                    )}
                    {(me.role === 'ADMIN' || a.authorId === me.id) && can('announcements.manage') && (
                      <Button variant="ghost" size="sm" onClick={() => remove(a)} className="text-red-600">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </span>
                </div>
                <p className="whitespace-pre-line text-sm leading-7 text-slate-700">{a.body}</p>
                <div className="mt-3 text-xs text-slate-400">
                  {a.author?.fullName} · {fmtDateTime(a.createdAt)}
                </div>
              </article>
            ))}
          </div>
        )}
      </DataState>
      {open && <AnnouncementForm onClose={() => setOpen(false)} onSaved={q.reload} />}
    </div>
  );
}

function AnnouncementForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { me } = useSession();
  const fb = useFeedback();
  const sections = useSections();
  const grades = useApi<{ id: string; name: string }[]>(me.role === 'ADMIN' ? '/grade-levels' : null);
  const [f, setF] = useState({ title: '', body: '', audience: me.role === 'ADMIN' ? 'ALL' : 'SECTION', sectionId: '', gradeLevelId: '', pinned: false });
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.post('/announcements', { ...f, sectionId: f.sectionId || undefined, gradeLevelId: f.gradeLevelId || undefined });
      fb.success(tx('تم نشر الإعلان وإرسال الإشعارات'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  const audiences = me.role === 'ADMIN' ? Object.entries(AUDIENCE_LABELS).filter(([k]) => k !== 'SECTION') : [['SECTION', tx('أحد مستوياتي')]];
  return (
    <Modal
      open
      onClose={onClose}
      title={tx('نشر إعلان جديد')}
      footer={
        <>
          <Button onClick={save} loading={saving}>
            <Megaphone className="h-4 w-4" /> {tx('نشر')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('إلغاء')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={tx('العنوان')} required>
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label={tx('نص الإعلان')} required>
          <Textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        </Field>
        <Field label={tx('الجمهور المستهدف')}>
          <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} options={audiences.map(([value, label]) => ({ value, label }))} />
        </Field>
        {f.audience === 'SECTION' && (
          <Field label={tx('المستوى')} required>
            <Select value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} placeholder={tx('اختر المستوى')} options={(sections.data ?? []).map((s) => ({ value: s.id, label: sectionLabel(s) }))} />
          </Field>
        )}
        {f.audience === 'GRADE' && (
          <Field label={tx('المستوى')} required>
            <Select value={f.gradeLevelId} onChange={(e) => setF({ ...f, gradeLevelId: e.target.value })} placeholder={tx('اختر المستوى')} options={(grades.data ?? []).map((g) => ({ value: g.id, label: g.name }))} />
          </Field>
        )}
        {me.role === 'ADMIN' && <Checkbox label={tx('تثبيت الإعلان في الأعلى')} checked={f.pinned} onChange={(v) => setF({ ...f, pinned: v })} />}
      </div>
    </Modal>
  );
}

// ====================================================================== الإشعارات
interface Notification {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
export function NotificationsView() {
  const fb = useFeedback();
  const { base } = useSession();
  const q = useApi<Notification[]>('/notifications');
  const router = useRouter();
  const readAll = async () => {
    try {
      await api.post('/notifications/read-all');
      fb.success(tx('تم تعليم الكل كمقروء'));
      q.reload();
      refreshCounts();
    } catch (e) {
      fb.error(e);
    }
  };
  const open = async (n: Notification) => {
    if (!n.readAt) await api.post(`/notifications/${n.id}/read`).catch(() => {});
    refreshCounts();
    if (n.link) router.push(n.link.startsWith('/announcements') || n.link.startsWith('/messages') ? `${base}${n.link}` : n.link);
    else q.reload();
  };
  return (
    <div>
      <PageHeader
        title={tx('الإشعارات')}
        actions={
          <Button variant="secondary" onClick={readAll}>
            <CheckCheck className="h-4 w-4" /> {tx('تعليم الكل كمقروء')}
          </Button>
        }
      />
      <DataState {...q} empty={(d) => d.length === 0}>
        {(items) => (
          <Card padded={false}>
            <ul className="divide-y divide-slate-100">
              {items.map((n) => (
                <li key={n.id}>
                  <button onClick={() => open(n)} className={cn('flex w-full items-start gap-3 px-4 py-3 text-start hover:bg-slate-50', !n.readAt && 'bg-brand-50/50')}>
                    <Bell className={cn('mt-0.5 h-5 w-5 shrink-0', n.readAt ? 'text-slate-300' : 'text-brand-600')} />
                    <div className="min-w-0 flex-1">
                      <div className={cn('text-sm', !n.readAt && 'font-semibold')}>{tr(n.title)}</div>
                      {n.body && <div className="truncate text-sm text-slate-500">{tr(n.body)}</div>}
                      <div className="text-xs text-slate-400">{fmtDateTime(n.createdAt)}</div>
                    </div>
                    {!n.readAt && <span className="mt-2 h-2 w-2 rounded-full bg-brand-600" />}
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </DataState>
    </div>
  );
}

// ====================================================================== الرسائل
interface Contact {
  userId: string;
  fullName: string;
  role: string;
  hint?: string;
}
interface ConvSummary {
  id: string;
  subject: string;
  updatedAt: string;
  participants: { id: string; fullName: string; role: string }[];
  lastMessage: { body: string; createdAt: string; sender: { fullName: string } | null } | null;
  unread: number;
}
interface ConvFull {
  id: string;
  subject: string;
  participants: { user: { id: string; fullName: string; role: string } }[];
  messages: { id: string; body: string; createdAt: string; hiddenAt?: string | null; sender: { id: string; fullName: string; role: string } | null; attachments: { id: string; originalName: string; size: number }[] }[];
}

function useUploads() {
  const fb = useFeedback();
  const [files, setFiles] = useState<{ id: string; originalName: string; size: number }[]>([]);
  const [busy, setBusy] = useState(false);
  const add = async (list: FileList | null) => {
    if (!list) return;
    setBusy(true);
    try {
      for (const f of Array.from(list)) {
        const r = await api.upload<{ id: string; originalName: string; size: number }>(f);
        setFiles((x) => [...x, r]);
      }
    } catch (e) {
      fb.error(e);
    } finally {
      setBusy(false);
    }
  };
  return { files, setFiles, busy, add };
}

export function FileChips({ files, onRemove }: { files: { id: string; originalName: string; size: number }[]; onRemove: (id: string) => void }) {
  if (!files.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {files.map((f) => (
        <span key={f.id} className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs">
          📎 {f.originalName} <span className="text-slate-400">({fileSize(f.size)})</span>
          <button type="button" onClick={() => onRemove(f.id)} aria-label={tx('إزالة')}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

export function UploadButton({ onFiles, busy }: { onFiles: (f: FileList | null) => void; busy: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" multiple hidden onChange={(e) => { onFiles(e.target.files); e.target.value = ''; }} accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip" />
      <Button type="button" variant="secondary" size="sm" loading={busy} onClick={() => ref.current?.click()}>
        <Paperclip className="h-4 w-4" /> {tx('إرفاق ملف')}
      </Button>
    </>
  );
}

export function MessagesView() {
  const params = useSearchParams();
  const router = useRouter();
  const { base } = useSession();
  const list = useApi<ConvSummary[]>('/messages/conversations');
  const [active, setActive] = useState<string | null>(params.get('c'));
  const [composing, setComposing] = useState(params.get('to') ? true : false);

  useEffect(() => setActive(params.get('c')), [params]);
  const select = (id: string) => {
    setActive(id);
    router.replace(`${base}/messages?c=${id}`);
  };

  return (
    <div>
      <PageHeader
        title={tx('الرسائل')}
        subtitle={tx('تواصل مع الإدارة والأساتذة وأولياء الأمور حسب صلاحياتك')}
        actions={
          <Button onClick={() => setComposing(true)}>
            <Plus className="h-4 w-4" /> {tx('رسالة جديدة')}
          </Button>
        }
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        <Card padded={false} className={cn(active && 'hidden lg:block')}>
          <DataState {...list} empty={(d) => d.length === 0}>
            {(items) => (
              <ul className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
                {items.map((c) => (
                  <li key={c.id}>
                    <button onClick={() => select(c.id)} className={cn('w-full px-4 py-3 text-start hover:bg-slate-50', active === c.id && 'bg-brand-50')}>
                      <div className="flex items-center justify-between gap-2">
                        <span className={cn('truncate text-sm', c.unread ? 'font-bold' : 'font-medium')}>{c.participants.map((p) => p.fullName).join(tx('، '))}</span>
                        {c.unread > 0 && <span className="rounded-full bg-brand-600 px-1.5 text-xs text-white">{c.unread}</span>}
                      </div>
                      <div className="truncate text-sm text-slate-700">{c.subject}</div>
                      <div className="truncate text-xs text-slate-400">{c.lastMessage?.body}</div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </DataState>
        </Card>
        <div className={cn(!active && 'hidden lg:block')}>
          {active ? (
            <Thread
              id={active}
              onBack={() => {
                setActive(null);
                router.replace(`${base}/messages`);
              }}
              onChanged={list.reload}
            />
          ) : (
            <Card>
              <Empty text={tx('اختر محادثة لعرضها أو ابدأ رسالة جديدة')} />
            </Card>
          )}
        </div>
      </div>
      {composing && (
        <Compose
          initialTo={params.get('to') ?? undefined}
          initialStudent={params.get('student') ?? undefined}
          onClose={() => setComposing(false)}
          onSent={(id) => {
            setComposing(false);
            list.reload();
            select(id);
          }}
        />
      )}
    </div>
  );
}

function Thread({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const { me } = useSession();
  const fb = useFeedback();
  const q = useApi<ConvFull>(`/messages/conversations/${id}`);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const up = useUploads();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
    if (q.data) {
      onChanged();
      refreshCounts();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.data]);
  const send = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      await api.post(`/messages/conversations/${id}`, { body, attachmentIds: up.files.map((f) => f.id) });
      setBody('');
      up.setFiles([]);
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSending(false);
    }
  };
  const report = async (messageId: string) => {
    const r = await fb.confirm({ title: tx('إبلاغ عن رسالة'), message: tx('تراجع الإدارة الرسالة، ولا يعرف كاتبها من أبلغ عنها.'), confirmText: tx('إبلاغ'), reason: { label: tx('السبب'), minLength: 3 } });
    if (!r) return;
    try { await api.post(`/messages/${messageId}/report`, { reason: r.reason }); fb.success(tx('وصل البلاغ إلى الإدارة')); } catch (e) { fb.error(e); }
  };
  if (q.loading && !q.data) return <Card><Loading /></Card>;
  if (!q.data) return <Card><Empty text={q.error ?? ''} /></Card>;
  const c = q.data;
  return (
    <Card
      padded={false}
      title={
        <span>
          <button onClick={onBack} className="me-2 text-sm text-brand-700 lg:hidden">
            {tx('← رجوع')}
          </button>
          {c.subject}
        </span>
      }
    >
      <div className="border-b border-slate-100 px-4 py-2 text-xs text-slate-500">
        {tx('المشاركون: {0}', c.participants.map((p) => `${p.user.fullName} (${ROLE_LABELS[p.user.role]})`).join(tx('، ')))}
      </div>
      <div className="max-h-[55vh] space-y-3 overflow-y-auto bg-slate-50 p-4">
        {c.messages.map((m) => {
          const mine = m.sender?.id === me.id;
          return (
            <div key={m.id} className={cn('flex', mine ? 'justify-start' : 'justify-end')}>
              <div className={cn('max-w-[85%] rounded-2xl px-4 py-2 shadow-sm', mine ? 'bg-brand-700 text-white' : 'bg-white text-slate-800')}>
                {!mine && <div className="mb-0.5 text-xs font-semibold text-brand-700">{m.sender?.fullName}</div>}
                <p className={cn('whitespace-pre-line text-sm leading-6', m.hiddenAt && 'italic opacity-75')}>{m.hiddenAt ? tr(m.body) : m.body}</p>
                {m.attachments.length > 0 && <AttachmentLinks files={m.attachments} />}
                <div className={cn('mt-1 text-[11px]', mine ? 'text-brand-100' : 'text-slate-500')}>{fmtDateTime(m.createdAt)}{!mine && !m.hiddenAt && me.role !== 'ADMIN' && <button type="button" onClick={() => report(m.id)} className="ms-3 underline hover:text-red-700">{tx('إبلاغ')}</button>}</div>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>
      <div className="space-y-2 border-t border-slate-100 p-3">
        <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder={tx('اكتب ردك…')} />
        <FileChips files={up.files} onRemove={(fid) => up.setFiles(up.files.filter((f) => f.id !== fid))} />
        <div className="flex gap-2">
          <Button onClick={send} loading={sending} disabled={!body.trim()}>
            <Send className="h-4 w-4" /> {tx('إرسال')}
          </Button>
          <UploadButton onFiles={up.add} busy={up.busy} />
        </div>
      </div>
    </Card>
  );
}

function Compose({ onClose, onSent, initialTo, initialStudent }: { onClose: () => void; onSent: (id: string) => void; initialTo?: string; initialStudent?: string }) {
  const fb = useFeedback();
  const [search, setSearch] = useState('');
  const contacts = useApi<Contact[]>(`/messages/contacts${search.length >= 2 ? `?search=${encodeURIComponent(search)}` : ''}`);
  const [to, setTo] = useState<Contact[]>([]);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const up = useUploads();
  useEffect(() => {
    if (initialTo && contacts.data && !to.length) {
      const c = contacts.data.find((x) => x.userId === initialTo);
      if (c) setTo([c]);
    }
  }, [initialTo, contacts.data, to.length]);
  const send = async () => {
    setSending(true);
    try {
      const r = await api.post<{ id: string }>('/messages/conversations', { recipientIds: to.map((t) => t.userId), subject, body, studentId: initialStudent, attachmentIds: up.files.map((f) => f.id) });
      fb.success(tx('تم إرسال الرسالة'));
      onSent(r.id);
    } catch (e) {
      fb.error(e);
    } finally {
      setSending(false);
    }
  };
  const shown = (contacts.data ?? []).filter((c) => !to.some((t) => t.userId === c.userId) && (!search || c.fullName.includes(search) || c.hint?.includes(search)));
  return (
    <Modal
      open
      onClose={onClose}
      title={tx('رسالة جديدة')}
      size="lg"
      footer={
        <>
          <Button onClick={send} loading={sending} disabled={!to.length || !subject.trim() || !body.trim()}>
            <Send className="h-4 w-4" /> {tx('إرسال')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {tx('إلغاء')}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Field label={tx('إلى')} required>
          <div className="mb-2 flex flex-wrap gap-2">
            {to.map((t) => (
              <span key={t.userId} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800">
                {t.fullName}
                <button onClick={() => setTo(to.filter((x) => x.userId !== t.userId))} aria-label={tx('إزالة')}>
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <SearchInput value={search} onChange={setSearch} placeholder={tx('ابحث في جهات الاتصال المسموحة…')} />
          <div className="mt-1 max-h-48 overflow-y-auto rounded-lg border border-slate-200">
            {contacts.loading ? (
              <Loading />
            ) : shown.length === 0 ? (
              <p className="p-3 text-sm text-slate-400">{tx('لا توجد نتائج')}</p>
            ) : (
              shown.slice(0, 50).map((c) => (
                <button key={c.userId} type="button" onClick={() => setTo([...to, c])} className="flex w-full items-center justify-between px-3 py-2 text-start text-sm hover:bg-brand-50">
                  <span>
                    {c.fullName} <span className="text-xs text-slate-400">({ROLE_LABELS[c.role]})</span>
                  </span>
                  <span className="truncate text-xs text-slate-500">{c.hint}</span>
                </button>
              ))
            )}
          </div>
        </Field>
        <Field label={tx('الموضوع')} required>
          <Input value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field label={tx('نص الرسالة')} required>
          <Textarea rows={5} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <FileChips files={up.files} onRemove={(fid) => up.setFiles(up.files.filter((f) => f.id !== fid))} />
        <UploadButton onFiles={up.add} busy={up.busy} />
      </div>
    </Modal>
  );
}

export function useUploadsHook() {
  return useUploads();
}

export function MessageLink({ userId, studentId, children }: { userId: string; studentId?: string; children: React.ReactNode }) {
  const { base } = useSession();
  return (
    <Link href={`${base}/messages?to=${userId}${studentId ? `&student=${studentId}` : ''}`} className="text-brand-700 hover:underline">
      {children}
    </Link>
  );
}
