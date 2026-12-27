'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useFeedback } from '@/components/feedback';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, LinkButton, Modal, PageHeader, Table, Td, Textarea, Th } from '@/components/ui';

interface Program { id: string; title: string; summary: string; audience: string | null; schedule: string | null; isPublished: boolean; sortOrder: number; _count: { inquiries: number } }

export default function ProgramsAdminPage() {
  const fb = useFeedback();
  const q = useApi<Program[]>('/programs');
  const [f, setF] = useState<Partial<Program> | null>(null);

  const save = async () => {
    if (!f) return;
    const body = { title: f.title, summary: f.summary, audience: f.audience ?? '', schedule: f.schedule ?? '', isPublished: !!f.isPublished, sortOrder: f.sortOrder || 0 };
    try {
      if (f.id) await api.patch(`/programs/${f.id}`, body);
      else await api.post('/programs', body);
      fb.success('تم حفظ الدورة');
      setF(null);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  const remove = async (p: Program) => {
    if (!(await fb.confirm({ title: 'حذف الدورة', message: `حذف دورة «${p.title}»؟ تبقى طلبات التسجيل المرتبطة بها محفوظة.`, danger: true, confirmText: 'حذف' }))) return;
    try {
      await api.del(`/programs/${p.id}`);
      fb.success('تم حذف الدورة');
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader title="دورات الموقع" subtitle="الدورات المنشورة تظهر لزوار الموقع خلال دقيقة، ويمكنهم طلب التسجيل فيها" actions={<><LinkButton href="/">عرض الموقع</LinkButton><Button onClick={() => setF({ isPublished: true, sortOrder: q.data?.length ?? 0 })}><Plus className="h-4 w-4" /> دورة جديدة</Button></>} />
      <Card padded={false}>
        <DataState {...q} empty={(d) => !d.length}>
          {(rows) => (
            <Table>
              <thead><tr><Th>الدورة</Th><Th>الفئة</Th><Th>الموعد</Th><Th>الطلبات</Th><Th>الحالة</Th><Th /></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <Td className="max-w-md"><span className="font-medium">{p.title}</span><div className="line-clamp-2 text-xs text-slate-500">{p.summary}</div></Td>
                    <Td>{p.audience || '—'}</Td>
                    <Td>{p.schedule || '—'}</Td>
                    <Td className="tabular">{p._count.inquiries}</Td>
                    <Td>{p.isPublished ? <Badge color="green">منشورة</Badge> : <Badge>مسودة</Badge>}</Td>
                    <Td>
                      <div className="flex gap-1">
                        <Button size="sm" variant="ghost" aria-label="تعديل" onClick={() => setF(p)}><Pencil className="h-3.5 w-3.5" /></Button>
                        <Button size="sm" variant="ghost" className="text-red-600" aria-label="حذف" onClick={() => remove(p)}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </DataState>
      </Card>
      <Modal open={!!f} onClose={() => setF(null)} title={f?.id ? 'تعديل الدورة' : 'دورة جديدة'} footer={<Button onClick={save} disabled={!f?.title?.trim() || !f?.summary?.trim()}>حفظ الدورة</Button>}>
        {f && (
          <div className="space-y-4">
            <Field label="اسم الدورة" required><Input maxLength={120} value={f.title ?? ''} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="الوصف" required><Textarea rows={4} maxLength={600} value={f.summary ?? ''} onChange={(e) => setF({ ...f, summary: e.target.value })} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="الفئة" hint="مثال: الصفوف 1–4"><Input maxLength={80} value={f.audience ?? ''} onChange={(e) => setF({ ...f, audience: e.target.value })} /></Field>
              <Field label="الموعد" hint="مثال: السبت 10:00"><Input maxLength={120} value={f.schedule ?? ''} onChange={(e) => setF({ ...f, schedule: e.target.value })} /></Field>
            </div>
            <Field label="الترتيب في الموقع"><Input type="number" min={0} value={f.sortOrder ?? 0} onChange={(e) => setF({ ...f, sortOrder: Number(e.target.value) })} /></Field>
            <Checkbox label="منشورة في الموقع" checked={!!f.isPublished} onChange={(v) => setF({ ...f, isPublished: v })} />
          </div>
        )}
      </Modal>
    </div>
  );
}
