'use client';
import { tx } from '@/lib/i18n';
import { useState } from 'react';
import { PhoneText } from '@/components/phone';
import { FileDown, MessageCircle, Phone, StickyNote, Trash2 } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { LastEmail, RequestEmail, RequestStatus as Status, RequestUpdate, RequestUpdateTarget } from '@/components/request-update';
import { SHIFTS } from '@/components/section-form';
import { ExportButton, PickBox, PrintableRequest, RequestSheets, useSelection } from '@/components/request-print';
import { Button, Card, DataState, LinkButton, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

const STATUS: Record<Status, string> = { NEW: tx('جديد'), CONTACTED: tx('تم التواصل'), ENROLLED: tx('سُجّل'), CLOSED: tx('مغلق') };
interface Inquiry {
  id: string; guardianName: string; phone: string; studentName: string; message: string | null; status: Status; adminNote: string | null; createdAt: string; emails: RequestEmail[]; email: string | null;
  gradeLevel: { name: string } | null; program: { title: string } | null; campaign: { name: string } | null; referralCode: string | null; childAge: number | null; shift: string | null; wantsTrial: boolean; subjectIds: string[]; studentId: string | null;
}

const toPrint = (r: Inquiry): PrintableRequest => ({
  ...r,
  name: r.studentName,
  status: STATUS[r.status],
  fields: [[tx('اسم الطالب'), r.studentName], [tx('ولي الأمر'), r.guardianName], [tx('الصف'), r.gradeLevel?.name], [tx('الدورة'), r.program?.title]],
});

export default function InquiriesPage() {
  const fb = useFeedback();
  const [tab, setTab] = useState('NEW');
  const [note, setNote] = useState<Inquiry | null>(null);
  const [update, setUpdate] = useState<RequestUpdateTarget | null>(null);
  const q = useApi<{ items: Inquiry[]; counts: Partial<Record<Status, number>> }>(`/inquiries${qs({ status: tab === 'ALL' ? undefined : tab })}`);

  const sel = useSelection(q.data?.items.map((r) => r.id) ?? []);
  const [printing, setPrinting] = useState<PrintableRequest[] | null>(null);

  const patch = async (id: string, body: object, msg: string) => {
    try {
      await api.patch(`/inquiries/${id}`, body);
      fb.success(msg);
      setNote(null);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const remove = async (r: Inquiry) => {
    if (!(await fb.confirm({ title: tx('حذف الطلب'), message: tx('حذف طلب {0} نهائياً؟', r.studentName), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/inquiries/${r.id}`);
      fb.success(tx('تم حذف الطلب'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader title={tx('طلبات التسجيل')} subtitle={tx('الطلبات الواردة من موقع المنصة. بعد القبول اضغط «تسجيل» فتُملأ البيانات من الطلب')} />
      <Tabs value={tab} onChange={setTab} tabs={[...(Object.keys(STATUS) as Status[]).map((s) => ({ value: s as string, label: `${STATUS[s]} (${q.data?.counts[s] ?? 0})` })), { value: 'ALL', label: tx('الكل') }]} />
      <div className="mt-4 flex justify-end"><ExportButton count={sel.selected.length} onClick={() => setPrinting((q.data?.items ?? []).filter((r) => sel.has(r.id)).map(toPrint))} /></div>
      <Card padded={false} className="mt-3">
        <DataState {...q} empty={(d) => !d.items.length}>
          {(d) => (
            <Table>
              <thead><tr><Th className="w-10"><PickBox label={tx('تحديد الكل')} checked={sel.all} onChange={sel.toggleAll} /></Th><Th>{tx('الطالب')}</Th><Th>{tx('ولي الأمر')}</Th><Th>{tx('الصف / الدورة')}</Th><Th>{tx('الرسالة')}</Th><Th>{tx('التاريخ')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
              <tbody>
                {d.items.map((r) => (
                  <tr key={r.id}>
                    <Td><PickBox label={tx('تحديد طلب {0}', r.studentName)} checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></Td>
                    <Td className="font-medium">{r.studentName}<div className="text-xs font-normal text-slate-500">{[r.childAge && tx('عمر {0}', r.childAge), r.shift && SHIFTS[r.shift], r.wantsTrial && tx('يريد حصة تجريبية')].filter(Boolean).join(' · ')}</div></Td>
                    <Td>
                      {r.guardianName}
                      {r.email && <a href={`mailto:${r.email}`} className="block text-xs text-brand-700 hover:underline" dir="ltr">{r.email}</a>}
                      <a href={`tel:${r.phone}`} className="mt-0.5 flex items-center gap-1 text-xs text-brand-700 hover:underline"><Phone className="h-3 w-3" /> <PhoneText value={r.phone} /></a>
                    </Td>
                    <Td>{[r.gradeLevel?.name, r.program?.title].filter(Boolean).join(' — ') || '—'}{r.campaign && <div className="text-xs text-slate-500">{tx('حملة: {0}', r.campaign.name)}</div>}{r.referralCode && <div className="text-xs text-slate-500">{tx('رمز الإحالة: {0}', r.referralCode)}</div>}</Td>
                    <Td className="max-w-xs whitespace-pre-line">{r.message ?? '—'}{r.adminNote && <div className="mt-1 text-xs text-slate-500">{tx('ملاحظة الإدارة: {0}', r.adminNote)}</div>}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{fmtDateTime(r.createdAt)}</Td>
                    <Td><Select className="min-w-32" aria-label={tx('حالة طلب {0}', r.studentName)} value={r.status} onChange={(e) => { const s = e.target.value as Status; if (s === 'NEW') patch(r.id, { status: s }, tx('تم تحديث الحالة')); else setUpdate({ id: r.id, name: r.studentName, stage: s, stageLabel: STATUS[s] }); }} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} /><LastEmail emails={r.emails} /></Td>
                    <Td>
                      <div className="flex gap-1">
                        {r.studentId ? <LinkButton size="sm" href={`/admin/students/${r.studentId}`}>{tx('ملف الطالب')}</LinkButton> : <LinkButton size="sm" variant="primary" href={`/admin/register?inquiry=${r.id}`}>{tx('تسجيل')}</LinkButton>}
                        <Button size="sm" variant="ghost" aria-label={tx('مراسلة صاحب الطلب')} title={tx('مراسلة صاحب الطلب')} onClick={() => setUpdate({ id: r.id, name: r.studentName })}><MessageCircle className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={tx('تصدير PDF')} title={tx('تصدير PDF')} onClick={() => setPrinting([toPrint(r)])}><FileDown className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" aria-label={tx('ملاحظة الإدارة')} title={tx('ملاحظة الإدارة')} onClick={() => setNote(r)}><StickyNote className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-600" aria-label={tx('حذف')} title={tx('حذف')} onClick={() => remove(r)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      {printing && <RequestSheets title={tx('طلب تسجيل طالب')} rows={printing} onDone={() => setPrinting(null)} />}
      {update && <RequestUpdate key={update.id + update.stage} base="/inquiries" target={update} onClose={() => setUpdate(null)} onDone={() => { setUpdate(null); q.reload(); }} />}
      <Modal open={!!note} onClose={() => setNote(null)} title={tx('ملاحظة على طلب {0}', note?.studentName ?? '')} footer={<Button onClick={() => note && patch(note.id, { adminNote: note.adminNote ?? '' }, tx('تم حفظ الملاحظة'))}>{tx('حفظ الملاحظة')}</Button>}>
        <Textarea rows={4} maxLength={2000} value={note?.adminNote ?? ''} onChange={(e) => note && setNote({ ...note, adminNote: e.target.value })} aria-label={tx('ملاحظة الإدارة')} />
      </Modal>
    </div>
  );
}
