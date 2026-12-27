'use client';
import { useEffect, useState } from 'react';
import { Archive, CheckCircle2, Pencil, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { DAY_NAMES, fmtDate } from '@/lib/format';
import { useFeedback } from '@/components/feedback';
import { Year, useYears } from '@/components/pickers';
import { PhoneInput } from '@/components/phone';
import { inputCls, Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

interface Settings {
  schoolName: string;
  address: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  principalName: string | null;
  passMark: number;
  roundingDecimals: number;
  absentScorePolicy: 'ZERO' | 'EXCLUDE';
  workDays: number[];
}

export default function SettingsPage() {
  const [tab, setTab] = useState('school');
  return (
    <div>
      <PageHeader title="الإعدادات والسنوات الدراسية" subtitle="بيانات المدرسة، سياسة احتساب العلامات، السنوات والفصول، وأوقات الحصص" />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'school', label: 'المدرسة والعلامات' },
          { value: 'years', label: 'السنوات والفصول' },
          { value: 'periods', label: 'أوقات الحصص' },
        ]}
      />
      <div className="mt-4">
        {tab === 'school' && <SchoolTab />}
        {tab === 'years' && <YearsTab />}
        {tab === 'periods' && <PeriodsTab />}
      </div>
    </div>
  );
}

function SchoolTab() {
  const fb = useFeedback();
  const q = useApi<Settings>('/settings');
  const [f, setF] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setF(q.data), [q.data]);
  const save = async () => {
    if (!f) return;
    setSaving(true);
    try {
      await api.put('/settings', {
        schoolName: f.schoolName,
        address: f.address ?? undefined,
        phone: f.phone ?? undefined,
        whatsapp: f.whatsapp ?? undefined,
        email: f.email || undefined,
        principalName: f.principalName ?? undefined,
        passMark: Number(f.passMark),
        roundingDecimals: Number(f.roundingDecimals),
        absentScorePolicy: f.absentScorePolicy,
        workDays: [...f.workDays].sort(),
      });
      fb.success('تم حفظ الإعدادات');
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <DataState {...q}>
      {() =>
        f && (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="بيانات المدرسة">
              <div className="grid gap-3">
                <Field label="اسم المدرسة" required>
                  <Input value={f.schoolName} onChange={(e) => setF({ ...f, schoolName: e.target.value })} />
                </Field>
                <Field label="المدير">
                  <Input value={f.principalName ?? ''} onChange={(e) => setF({ ...f, principalName: e.target.value })} />
                </Field>
                <Field label="العناوين" hint="كل عنوان في سطر">
                  <Textarea value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} />
                </Field>
                <Field label="واتساب" hint="يظهر مع الهاتف والبريد والعنوان في موقع المدرسة">
                  <PhoneInput value={f.whatsapp ?? ''} onChange={(whatsapp) => setF({ ...f, whatsapp })} className={inputCls} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="الهاتف">
                    <PhoneInput value={f.phone ?? ''} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
                  </Field>
                  <Field label="البريد">
                    <Input value={f.email ?? ''} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" />
                  </Field>
                </div>
              </div>
            </Card>
            <Card title="سياسة العلامات والدوام">
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="علامة النجاح (من 100)">
                    <Input type="number" min={0} max={100} value={f.passMark} onChange={(e) => setF({ ...f, passMark: Number(e.target.value) })} />
                  </Field>
                  <Field label="عدد الخانات العشرية">
                    <Input type="number" min={0} max={4} value={f.roundingDecimals} onChange={(e) => setF({ ...f, roundingDecimals: Number(e.target.value) })} />
                  </Field>
                </div>
                <Field label="الطالب الغائب عن تقييم" hint="يؤثر على حساب المعدلات">
                  <Select value={f.absentScorePolicy} onChange={(e) => setF({ ...f, absentScorePolicy: e.target.value as Settings['absentScorePolicy'] })} options={[{ value: 'ZERO', label: 'تُحتسب علامته صفراً' }, { value: 'EXCLUDE', label: 'يُستثنى التقييم من معدله' }]} />
                </Field>
                <Field label="أيام الدوام">
                  <div className="flex flex-wrap gap-3">
                    {DAY_NAMES.map((d, i) => (
                      <Checkbox key={i} label={d} checked={f.workDays.includes(i)} onChange={(v) => setF({ ...f, workDays: v ? [...f.workDays, i] : f.workDays.filter((x) => x !== i) })} />
                    ))}
                  </div>
                </Field>
              </div>
            </Card>
            <div className="lg:col-span-2">
              <Button onClick={save} loading={saving}>
                <Save className="h-4 w-4" /> حفظ الإعدادات
              </Button>
            </div>
          </div>
        )
      }
    </DataState>
  );
}

type YearForm = { id?: string; name: string; startDate: string; endDate: string };
type TermForm = { id?: string; yearId: string; name: string; order: number; startDate: string; endDate: string; weight: number };

function YearsTab() {
  const fb = useFeedback();
  const q = useYears();
  const [yf, setYf] = useState<YearForm | null>(null);
  const [tf, setTf] = useState<TermForm | null>(null);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try {
      const r = (await fn()) as { message?: string };
      fb.success(r?.message ?? ok);
      q.reload();
      return true;
    } catch (e) {
      fb.error(e);
      return false;
    }
  };

  const saveYear = async () => {
    if (!yf) return;
    const body = { name: yf.name, startDate: yf.startDate, endDate: yf.endDate };
    if (await run(() => (yf.id ? api.patch(`/years/${yf.id}`, body) : api.post('/years', body)), 'تم حفظ السنة')) setYf(null);
  };
  const saveTerm = async () => {
    if (!tf) return;
    const body = { name: tf.name, startDate: tf.startDate, endDate: tf.endDate, weight: Number(tf.weight) };
    if (await run(() => (tf.id ? api.patch(`/terms/${tf.id}`, body) : api.post(`/years/${tf.yearId}/terms`, { ...body, order: Number(tf.order) })), 'تم حفظ الفصل')) setTf(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setYf({ name: '', startDate: '', endDate: '' })}>
          <Plus className="h-4 w-4" /> سنة دراسية جديدة
        </Button>
      </div>
      <DataState {...q} empty={(d) => d.length === 0}>
        {(years) => (
          <div className="space-y-4">
            {years.map((y: Year) => (
              <Card
                key={y.id}
                title={
                  <span className="flex items-center gap-2">
                    {y.name}
                    {y.isCurrent && <Badge color="brand">الحالية</Badge>}
                    {y.status === 'ARCHIVED' && <Badge>مؤرشفة — للقراءة فقط</Badge>}
                  </span>
                }
                actions={
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setYf({ id: y.id, name: y.name, startDate: y.startDate.slice(0, 10), endDate: y.endDate.slice(0, 10) })}>
                      <Pencil className="h-3.5 w-3.5" /> تعديل
                    </Button>
                    {!y.isCurrent && y.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          if (await fb.confirm({ title: 'تعيين السنة الحالية', message: `جعل ${y.name} السنة الدراسية الحالية؟ ستعمل جميع الشاشات على هذه السنة افتراضياً.` })) run(() => api.post(`/years/${y.id}/set-current`), 'تم');
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> تعيين كحالية
                      </Button>
                    )}
                    {!y.isCurrent &&
                      (y.status === 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-amber-700"
                          onClick={async () => {
                            if (await fb.confirm({ title: 'أرشفة السنة', message: `أرشفة ${y.name}؟ تبقى جميع البيانات (علامات، حضور، واجبات) محفوظة ومتاحة للعرض والتقارير، لكن يُمنع تعديلها.` })) run(() => api.post(`/years/${y.id}/archive`), 'تم');
                          }}
                        >
                          <Archive className="h-3.5 w-3.5" /> أرشفة
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/years/${y.id}/unarchive`), 'تم')}>
                          <RotateCcw className="h-3.5 w-3.5" /> إلغاء الأرشفة
                        </Button>
                      ))}
                  </div>
                }
                padded={false}
              >
                <div className="px-4 py-2 text-sm text-slate-500">
                  من {fmtDate(y.startDate)} إلى {fmtDate(y.endDate)} · {y._count?.sections ?? 0} شعبة · {y._count?.enrollments ?? 0} طالب مسجل
                </div>
                <Table>
                  <thead>
                    <tr>
                      <Th>الفصل</Th>
                      <Th>من</Th>
                      <Th>إلى</Th>
                      <Th>الوزن في المعدل السنوي</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody>
                    {y.terms.map((t) => (
                      <tr key={t.id}>
                        <Td className="font-medium">
                          {t.name} {t.isCurrent && <Badge color="green">الحالي</Badge>}
                        </Td>
                        <Td>{fmtDate(t.startDate)}</Td>
                        <Td>{fmtDate(t.endDate)}</Td>
                        <Td>{t.weight}</Td>
                        <Td>
                          <div className="flex gap-1">
                            {!t.isCurrent && (
                              <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/terms/${t.id}/set-current`), 'تم')}>
                                تعيين كحالي
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => setTf({ id: t.id, yearId: y.id, name: t.name, order: t.order, startDate: t.startDate.slice(0, 10), endDate: t.endDate.slice(0, 10), weight: t.weight })} aria-label="تعديل">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600"
                              aria-label="حذف"
                              onClick={async () => {
                                if (await fb.confirm({ title: 'حذف الفصل', message: `حذف ${t.name}؟ لا يمكن حذف فصل يحتوي على تقييمات.`, danger: true, confirmText: 'حذف' })) run(() => api.del(`/terms/${t.id}`), 'تم');
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
                <div className="border-t border-slate-100 p-3">
                  <Button size="sm" variant="secondary" onClick={() => setTf({ yearId: y.id, name: `الفصل ${y.terms.length === 0 ? 'الأول' : y.terms.length === 1 ? 'الثاني' : 'الثالث'}`, order: y.terms.length + 1, startDate: '', endDate: '', weight: 50 })} disabled={y.terms.length >= 4}>
                    <Plus className="h-3.5 w-3.5" /> إضافة فصل
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </DataState>
      {yf && (
        <Modal open onClose={() => setYf(null)} title={yf.id ? 'تعديل السنة' : 'سنة دراسية جديدة'} footer={<><Button onClick={saveYear}>حفظ</Button><Button variant="secondary" onClick={() => setYf(null)}>إلغاء</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="الاسم" required className="sm:col-span-2">
              <Input value={yf.name} onChange={(e) => setYf({ ...yf, name: e.target.value })} placeholder="2027-2028" dir="ltr" />
            </Field>
            <Field label="البداية" required>
              <Input type="date" value={yf.startDate} onChange={(e) => setYf({ ...yf, startDate: e.target.value })} />
            </Field>
            <Field label="النهاية" required>
              <Input type="date" value={yf.endDate} onChange={(e) => setYf({ ...yf, endDate: e.target.value })} />
            </Field>
          </div>
        </Modal>
      )}
      {tf && (
        <Modal open onClose={() => setTf(null)} title={tf.id ? 'تعديل الفصل' : 'فصل جديد'} footer={<><Button onClick={saveTerm}>حفظ</Button><Button variant="secondary" onClick={() => setTf(null)}>إلغاء</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="الاسم" required>
              <Input value={tf.name} onChange={(e) => setTf({ ...tf, name: e.target.value })} />
            </Field>
            {!tf.id && (
              <Field label="الترتيب">
                <Input type="number" min={1} max={4} value={tf.order} onChange={(e) => setTf({ ...tf, order: Number(e.target.value) })} />
              </Field>
            )}
            <Field label="البداية" required>
              <Input type="date" value={tf.startDate} onChange={(e) => setTf({ ...tf, startDate: e.target.value })} />
            </Field>
            <Field label="النهاية" required>
              <Input type="date" value={tf.endDate} onChange={(e) => setTf({ ...tf, endDate: e.target.value })} />
            </Field>
            <Field label="الوزن في المعدل السنوي" hint="مثلاً 50 و50 لفصلين متساويين">
              <Input type="number" min={0} max={100} value={tf.weight} onChange={(e) => setTf({ ...tf, weight: Number(e.target.value) })} />
            </Field>
          </div>
        </Modal>
      )}
    </div>
  );
}

function PeriodsTab() {
  const fb = useFeedback();
  const q = useApi<{ number: number; startTime: string; endTime: string }[]>('/periods');
  const [rows, setRows] = useState<{ number: number; startTime: string; endTime: string }[]>([]);
  useEffect(() => {
    if (q.data) setRows(q.data);
  }, [q.data]);
  const save = async () => {
    if (!(await fb.confirm({ title: 'حفظ أوقات الحصص', message: 'حذف حصة مستخدمة في الجدول قد يفشل لحماية البيانات. هل تريد المتابعة؟' }))) return;
    try {
      await api.put('/periods', { periods: rows.map((r, i) => ({ ...r, number: i + 1 })) });
      fb.success('تم حفظ أوقات الحصص');
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Card title="أوقات الحصص اليومية" actions={<Button size="sm" onClick={save}><Save className="h-3.5 w-3.5" /> حفظ</Button>} padded={false}>
      <DataState {...q}>
        {() => (
          <Table>
            <thead>
              <tr>
                <Th>الحصة</Th>
                <Th>البداية</Th>
                <Th>النهاية</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <Td className="font-bold">{i + 1}</Td>
                  <Td><Input type="time" className="w-32" value={r.startTime} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, startTime: e.target.value } : x)))} /></Td>
                  <Td><Input type="time" className="w-32" value={r.endTime} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, endTime: e.target.value } : x)))} /></Td>
                  <Td>
                    {i === rows.length - 1 && (
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRows(rows.slice(0, -1))} aria-label="حذف آخر حصة">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
      <div className="border-t border-slate-100 p-3">
        <Button size="sm" variant="secondary" disabled={rows.length >= 12} onClick={() => setRows([...rows, { number: rows.length + 1, startTime: rows.at(-1)?.endTime ?? '08:00', endTime: rows.at(-1)?.endTime ?? '08:45' }])}>
          <Plus className="h-3.5 w-3.5" /> إضافة حصة
        </Button>
      </div>
    </Card>
  );
}
