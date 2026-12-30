'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { Megaphone } from 'lucide-react';
import { api } from '@/lib/api';
import { AUDIENCE_LABELS } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { FileChips, UploadButton, useUploadsHook } from './communication';
import { useAction } from './learning/action';
import { sectionLabel, useSections } from './pickers';
import { Button, Checkbox, Field, Input, Modal, Select, Textarea } from './ui';

export interface Announcement {
  id: string; title: string; body: string; audience: string; pinned: boolean; createdAt: string; authorId: string | null;
  priority: string; isActive: boolean; startsAt: string | null; endsAt: string | null; state: 'LIVE' | 'SCHEDULED' | 'ENDED' | 'HIDDEN';
  sectionId: string | null; gradeLevelId: string | null;
  author: { fullName: string; role: string } | null;
  section: { name: string; gradeLevel: { name: string } } | null;
  gradeLevel: { name: string } | null;
  attachments: { id: string; originalName: string; size: number; mimeType: string }[];
}
export const PRIORITIES: Record<string, string> = { NORMAL: tx('عادي'), IMPORTANT: tx('مهم'), URGENT: tx('عاجل') };
export const ANNOUNCEMENT_STATES: Record<string, string> = { LIVE: tx('منشور'), SCHEDULED: tx('مجدول'), ENDED: tx('انتهى'), HIDDEN: tx('مخفي') };
const local = (v: string | null) => { if (!v) return ''; const d = new Date(v); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
const iso = (v: string) => (v ? new Date(v).toISOString() : null);

/** نشر إعلان أو تعديله: الجمهور والمدة والأولوية والمرفقات */
export function AnnouncementForm({ initial, onClose, onSaved }: { initial?: Announcement; onClose: () => void; onSaved: () => void }) {
  const { me } = useSession(), admin = me.role === 'ADMIN', a = useAction(), up = useUploadsHook(initial?.attachments);
  const sections = useSections(), grades = useApi<{ id: string; name: string; isOpen: boolean }[]>(admin ? '/grade-levels' : null);
  const [f, setF] = useState({
    title: initial?.title ?? '', body: initial?.body ?? '', audience: initial?.audience ?? (admin ? 'ALL' : 'SECTION'), sectionId: initial?.sectionId ?? '', gradeLevelId: initial?.gradeLevelId ?? '',
    pinned: initial?.pinned ?? false, priority: initial?.priority ?? 'NORMAL', startsAt: local(initial?.startsAt ?? null), endsAt: local(initial?.endsAt ?? null), isActive: initial?.isActive ?? true, notify: !initial,
  });
  const [saving, setSaving] = useState(false);
  const later = !!f.startsAt && new Date(f.startsAt) > new Date();
  const save = async () => {
    setSaving(true);
    const body = { ...f, startsAt: iso(f.startsAt), endsAt: iso(f.endsAt), sectionId: f.audience === 'SECTION' ? f.sectionId : undefined, gradeLevelId: f.audience === 'GRADE' ? f.gradeLevelId : undefined, attachmentIds: up.files.map((x) => x.id) };
    await a.run(() => (initial ? api.put(`/announcements/${initial.id}`, body) : api.post('/announcements', body)), initial ? tx('حُفظ الإعلان') : later ? tx('سيُنشر الإعلان في موعده') : tx('تم نشر الإعلان وإرسال الإشعارات'), () => { onSaved(); onClose(); });
    setSaving(false);
  };
  const audiences = admin ? Object.entries(AUDIENCE_LABELS) : [['SECTION', tx('أحد صفوفي')]];
  const ready = f.title.trim() && f.body.trim() && (f.audience !== 'SECTION' || f.sectionId) && (f.audience !== 'GRADE' || f.gradeLevelId) && (!f.endsAt || !f.startsAt || f.endsAt > f.startsAt);
  return (
    <Modal open size="lg" onClose={onClose} title={initial ? tx('تعديل الإعلان') : tx('نشر إعلان جديد')} footer={<><Button onClick={save} loading={saving} disabled={!ready || up.busy}><Megaphone className="h-4 w-4" /> {initial ? tx('حفظ') : later ? tx('جدولة') : tx('نشر')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field className="sm:col-span-2" label={tx('العنوان')} required><Input maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('نص الإعلان')} required><Textarea rows={5} maxLength={5000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        <Field label={tx('الجمهور المستهدف')}><Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })} options={audiences.map(([value, label]) => ({ value, label }))} /></Field>
        {f.audience === 'SECTION' && <Field label={tx('الصف والشعبة')} required><Select value={f.sectionId} onChange={(e) => setF({ ...f, sectionId: e.target.value })} placeholder={tx('اختر')} options={(sections.data ?? []).map((s) => ({ value: s.id, label: sectionLabel(s) }))} /></Field>}
        {f.audience === 'GRADE' && <Field label={tx('الصف')} required><Select value={f.gradeLevelId} onChange={(e) => setF({ ...f, gradeLevelId: e.target.value })} placeholder={tx('اختر الصف')} options={(grades.data ?? []).filter((g) => g.isOpen || g.id === f.gradeLevelId).map((g) => ({ value: g.id, label: g.name }))} /></Field>}
        <Field label={tx('الأولوية')}><Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} options={Object.entries(PRIORITIES).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('يبدأ النشر')} hint={tx('فارغ: الآن')}><Input type="datetime-local" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label={tx('ينتهي النشر')} hint={tx('فارغ: بلا نهاية')}><Input type="datetime-local" min={f.startsAt} value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('صور أو ملفات')}><div className="space-y-2"><FileChips files={up.files} onRemove={(id) => up.setFiles(up.files.filter((x) => x.id !== id))} /><UploadButton onFiles={up.add} busy={up.busy} /></div></Field>
        <div className="flex flex-wrap gap-x-5 gap-y-2 sm:col-span-2">
          {admin && <Checkbox label={tx('تثبيت الإعلان في الأعلى')} checked={f.pinned} onChange={(pinned) => setF({ ...f, pinned })} />}
          <Checkbox label={initial ? tx('إرسال إشعار بالتعديل') : tx('إرسال إشعار عند النشر')} checked={f.notify} onChange={(notify) => setF({ ...f, notify })} />
          <Checkbox label={tx('ظاهر لجمهوره')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} />
        </div>
      </div>
    </Modal>
  );
}
