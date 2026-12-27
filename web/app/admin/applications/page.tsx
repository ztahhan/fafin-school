'use client';
import { useState } from 'react';
import { PhoneText } from '@/components/phone';
import { Phone, StickyNote, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { Button, Card, DataState, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

type Status = 'NEW' | 'CONTACTED' | 'ENROLLED' | 'CLOSED';
const STATUS: Record<Status, string> = { NEW: 'جديد', CONTACTED: 'تم التواصل', ENROLLED: 'قُبل', CLOSED: 'مغلق' };
interface Application {
  id: string; fullName: string; phone: string; email: string | null; specialty: string; experienceYears: number | null; message: string | null; status: Status; adminNote: string | null; createdAt: string;
}

export default function ApplicationsPage() {
  const fb = useFeedback();
  const [tab, setTab] = useState('NEW');
  const [note, setNote] = useState<Application | null>(null);
  const q = useApi<{ items: Application[]; counts: Partial<Record<Status, number>> }>(`/applications${qs({ status: tab === 'ALL' ? undefined : tab })}`);

  const patch = async (id: string, body: object, msg: string) => {
    try {
      await api.patch(`/applications/${id}`, body);
      fb.success(msg);
      setNote(null);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const remove = async (r: Application) => {
    if (!(await fb.confirm({ title: 'حذف الطلب', message: `حذف طلب ${r.fullName} نهائياً؟`, danger: true, confirmText: 'حذف' }))) return;
    try {
      await api.del(`/applications/${r.id}`);
      fb.success('تم حذف الطلب');
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader title="طلبات المعلمين" subtitle="طلبات الانضمام الواردة من موقع المدرسة. الطلب لا ينشئ حساباً؛ بعد القبول أضف المعلم من صفحة الأساتذة" />
      <Tabs value={tab} onChange={setTab} tabs={[...(Object.keys(STATUS) as Status[]).map((s) => ({ value: s as string, label: `${STATUS[s]} (${q.data?.counts[s] ?? 0})` })), { value: 'ALL', label: 'الكل' }]} />
      <Card padded={false} className="mt-4">
        <DataState {...q} empty={(d) => !d.items.length}>
          {(d) => (
            <Table>
              <thead><tr><Th>الاسم</Th><Th>التواصل</Th><Th>الاختصاص</Th><Th>الخبرة</Th><Th>الرسالة</Th><Th>التاريخ</Th><Th>الحالة</Th><Th /></tr></thead>
              <tbody>
                {d.items.map((r) => (
                  <tr key={r.id}>
                    <Td className="font-medium">{r.fullName}</Td>
                    <Td>
                                            {r.email && <a href={`mailto:${r.email}`} className="block text-xs text-brand-700 hover:underline" dir="ltr">{r.email}</a>}
                      <a href={`tel:${r.phone}`} className="mt-0.5 flex items-center gap-1 text-xs text-brand-700 hover:underline"><Phone className="h-3 w-3" /> <PhoneText value={r.phone} /></a>
                    </Td>
                    <Td>{r.specialty}</Td>
                    <Td>{r.experienceYears === null ? '—' : `${r.experienceYears} سنة`}</Td>
                    <Td className="max-w-xs whitespace-pre-line">{r.message ?? '—'}{r.adminNote && <div className="mt-1 text-xs text-slate-500">ملاحظة الإدارة: {r.adminNote}</div>}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{fmtDateTime(r.createdAt)}</Td>
                    <Td><Select className="min-w-32" aria-label={`حالة طلب ${r.fullName}`} value={r.status} onChange={(e) => patch(r.id, { status: e.target.value }, 'تم تحديث الحالة')} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} /></Td>
                    <Td>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" aria-label="ملاحظة الإدارة" title="ملاحظة الإدارة" onClick={() => setNote(r)}><StickyNote className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-600" aria-label="حذف" title="حذف" onClick={() => remove(r)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      <Modal open={!!note} onClose={() => setNote(null)} title={`ملاحظة على طلب ${note?.fullName ?? ''}`} footer={<Button onClick={() => note && patch(note.id, { adminNote: note.adminNote ?? '' }, 'تم حفظ الملاحظة')}>حفظ الملاحظة</Button>}>
        <Textarea rows={4} maxLength={2000} value={note?.adminNote ?? ''} onChange={(e) => note && setNote({ ...note, adminNote: e.target.value })} aria-label="ملاحظة الإدارة" />
      </Modal>
    </div>
  );
}
