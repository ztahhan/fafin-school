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
import { ExportButton, PickBox, PrintableRequest, RequestSheets, useSelection } from '@/components/request-print';
import { HireButtons, Hiring } from '@/components/onboarding';
import { Button, Card, DataState, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

const STATUS: Record<Status, string> = { NEW: tx('جديد'), CONTACTED: tx('تم التواصل'), ENROLLED: tx('قُبل'), CLOSED: tx('مغلق') };
interface Application {
  id: string; fullName: string; phone: string; email: string | null; specialty: string; experienceYears: number | null; message: string | null; status: Status; adminNote: string | null; createdAt: string; emails: RequestEmail[]; lang: string; account: Hiring['account']; match: Hiring['match'];
}

const toPrint = (r: Application): PrintableRequest => ({
  ...r,
  name: r.fullName,
  status: STATUS[r.status],
  fields: [[tx('الاسم'), r.fullName], [tx('الاختصاص'), r.specialty], [tx('الخبرة'), r.experienceYears === null ? null : tx('{0} سنة', r.experienceYears)]],
});

export default function ApplicationsPage() {
  const fb = useFeedback();
  const [tab, setTab] = useState('NEW');
  const [note, setNote] = useState<Application | null>(null);
  const [update, setUpdate] = useState<RequestUpdateTarget | null>(null);
  const q = useApi<{ items: Application[]; counts: Partial<Record<Status, number>> }>(`/applications${qs({ status: tab === 'ALL' ? undefined : tab })}`);

  const sel = useSelection(q.data?.items.map((r) => r.id) ?? []);
  const [printing, setPrinting] = useState<PrintableRequest[] | null>(null);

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
    if (!(await fb.confirm({ title: tx('حذف الطلب'), message: tx('حذف طلب {0} نهائياً؟', r.fullName), danger: true, confirmText: tx('حذف') }))) return;
    try {
      await api.del(`/applications/${r.id}`);
      fb.success(tx('تم حذف الطلب'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader title={tx('طلبات المعلمين')} subtitle={tx('طلبات الانضمام الواردة من موقع المنصة. بعد القبول أنشئ حساب صاحب الطلب وحدد وظيفته، ثم أنشئ عقده. تُملأ البيانات من الطلب')} />
      <Tabs value={tab} onChange={setTab} tabs={[...(Object.keys(STATUS) as Status[]).map((s) => ({ value: s as string, label: `${STATUS[s]} (${q.data?.counts[s] ?? 0})` })), { value: 'ALL', label: tx('الكل') }]} />
      <div className="mt-4 flex justify-end"><ExportButton count={sel.selected.length} onClick={() => setPrinting((q.data?.items ?? []).filter((r) => sel.has(r.id)).map(toPrint))} /></div>
      <Card padded={false} className="mt-3">
        <DataState {...q} empty={(d) => !d.items.length}>
          {(d) => (
            <Table>
              <thead><tr><Th className="w-10"><PickBox label={tx('تحديد الكل')} checked={sel.all} onChange={sel.toggleAll} /></Th><Th>{tx('الاسم')}</Th><Th>{tx('التواصل')}</Th><Th>{tx('الاختصاص')}</Th><Th>{tx('الخبرة')}</Th><Th>{tx('الرسالة')}</Th><Th>{tx('التاريخ')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
              <tbody>
                {d.items.map((r) => (
                  <tr key={r.id}>
                    <Td><PickBox label={tx('تحديد طلب {0}', r.fullName)} checked={sel.has(r.id)} onChange={() => sel.toggle(r.id)} /></Td>
                    <Td className="font-medium">{r.fullName}{r.status === 'ENROLLED' && <div className="mt-1.5 font-normal"><HireButtons r={r} onChange={q.reload} /></div>}</Td>
                    <Td>
                                            {r.email && <a href={`mailto:${r.email}`} className="block text-xs text-brand-700 hover:underline" dir="ltr">{r.email}</a>}
                      <a href={`tel:${r.phone}`} className="mt-0.5 flex items-center gap-1 text-xs text-brand-700 hover:underline"><Phone className="h-3 w-3" /> <PhoneText value={r.phone} /></a>
                    </Td>
                    <Td>{r.specialty}</Td>
                    <Td>{r.experienceYears === null ? '—' : tx('{0} سنة', r.experienceYears)}</Td>
                    <Td className="max-w-xs whitespace-pre-line">{r.message ?? '—'}{r.adminNote && <div className="mt-1 text-xs text-slate-500">{tx('ملاحظة الإدارة: {0}', r.adminNote)}</div>}</Td>
                    <Td className="whitespace-nowrap text-slate-500">{fmtDateTime(r.createdAt)}</Td>
                    <Td><Select className="min-w-32" aria-label={tx('حالة طلب {0}', r.fullName)} value={r.status} onChange={(e) => { const s = e.target.value as Status; if (s === 'NEW') patch(r.id, { status: s }, tx('تم تحديث الحالة')); else setUpdate({ id: r.id, name: r.fullName, stage: s, stageLabel: STATUS[s] }); }} options={Object.entries(STATUS).map(([value, label]) => ({ value, label }))} /><LastEmail emails={r.emails} /></Td>
                    <Td>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" aria-label={tx('مراسلة صاحب الطلب')} title={tx('مراسلة صاحب الطلب')} onClick={() => setUpdate({ id: r.id, name: r.fullName })}><MessageCircle className="h-3.5 w-3.5" /></Button>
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
      {printing && <RequestSheets title={tx('طلب انضمام معلم')} rows={printing} onDone={() => setPrinting(null)} />}
      {update && <RequestUpdate key={update.id + update.stage} base="/applications" target={update} onClose={() => setUpdate(null)} onDone={() => { setUpdate(null); q.reload(); }} />}
      <Modal open={!!note} onClose={() => setNote(null)} title={tx('ملاحظة على طلب {0}', note?.fullName ?? '')} footer={<Button onClick={() => note && patch(note.id, { adminNote: note.adminNote ?? '' }, tx('تم حفظ الملاحظة'))}>{tx('حفظ الملاحظة')}</Button>}>
        <Textarea rows={4} maxLength={2000} value={note?.adminNote ?? ''} onChange={(e) => note && setNote({ ...note, adminNote: e.target.value })} aria-label={tx('ملاحظة الإدارة')} />
      </Modal>
    </div>
  );
}
