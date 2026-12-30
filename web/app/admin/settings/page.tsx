'use client';
import { tx } from '@/lib/i18n';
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
  supportEmail: string | null;
  facebookUrl: string | null;
  instagramUrl: string | null;
  youtubeUrl: string | null;
  tiktokUrl: string | null;
  slogan: string | null;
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
      <PageHeader title={tx('الإعدادات والسنوات الدراسية')} subtitle={tx('بيانات المنصة، سياسة احتساب العلامات، السنوات والفصول، وأوقات الحصص')} />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'school', label: tx('المنصة والعلامات') },
          { value: 'years', label: tx('السنوات والفصول') },
          { value: 'periods', label: tx('أوقات الحصص') },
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
        email: f.email || null,
        supportEmail: f.supportEmail || null,
        facebookUrl: f.facebookUrl || null,
        instagramUrl: f.instagramUrl || null,
        youtubeUrl: f.youtubeUrl || null,
        tiktokUrl: f.tiktokUrl || null,
        slogan: f.slogan ?? '',
        principalName: f.principalName ?? undefined,
        passMark: Number(f.passMark),
        roundingDecimals: Number(f.roundingDecimals),
        absentScorePolicy: f.absentScorePolicy,
        workDays: [...f.workDays].sort(),
      });
      fb.success(tx('تم حفظ الإعدادات'));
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
            <Card title={tx('بيانات المنصة')}>
              <div className="grid gap-3">
                <Field label={tx('اسم المنصة')} required>
                  <Input value={f.schoolName} onChange={(e) => setF({ ...f, schoolName: e.target.value })} />
                </Field>
                <Field label={tx('العبارة تحت الاسم')}>
                  <Input maxLength={200} value={f.slogan ?? ''} onChange={(e) => setF({ ...f, slogan: e.target.value })} />
                </Field>
                <Field label={tx('المدير')}>
                  <Input value={f.principalName ?? ''} onChange={(e) => setF({ ...f, principalName: e.target.value })} />
                </Field>
                <Field label={tx('العناوين')} hint={tx('كل عنوان في سطر')}>
                  <Textarea value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} />
                </Field>
                <Field label={tx('واتساب')} hint={tx('يظهر مع الهاتف والبريد والعنوان في الموقع')}>
                  <PhoneInput value={f.whatsapp ?? ''} onChange={(whatsapp) => setF({ ...f, whatsapp })} className={inputCls} />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label={tx('الهاتف')}>
                      <PhoneInput value={f.phone ?? ''} onChange={(phone) => setF({ ...f, phone })} className={inputCls} />
                    </Field>
                  </div>
                  <Field label={tx('البريد')}>
                    <Input value={f.email ?? ''} onChange={(e) => setF({ ...f, email: e.target.value })} dir="ltr" />
                  </Field>
                  <Field label={tx('بريد الدعم')}>
                    <Input type="email" value={f.supportEmail ?? ''} onChange={(e) => setF({ ...f, supportEmail: e.target.value })} dir="ltr" />
                  </Field>
                  <Field label={tx('رابط فيسبوك')}>
                    <Input type="url" value={f.facebookUrl ?? ''} onChange={(e) => setF({ ...f, facebookUrl: e.target.value })} dir="ltr" />
                  </Field>
                  <Field label={tx('رابط إنستغرام')}>
                    <Input type="url" value={f.instagramUrl ?? ''} onChange={(e) => setF({ ...f, instagramUrl: e.target.value })} dir="ltr" />
                  </Field>
                  <Field label={tx('رابط يوتيوب')}>
                    <Input type="url" value={f.youtubeUrl ?? ''} onChange={(e) => setF({ ...f, youtubeUrl: e.target.value })} dir="ltr" />
                  </Field>
                  <Field label={tx('رابط تيك توك')}>
                    <Input type="url" value={f.tiktokUrl ?? ''} onChange={(e) => setF({ ...f, tiktokUrl: e.target.value })} dir="ltr" />
                  </Field>
                </div>
              </div>
            </Card>
            <Card title={tx('سياسة العلامات والدوام')}>
              <div className="grid gap-3">
                <div className="grid grid-cols-2 gap-3">
                  <Field label={tx('علامة النجاح (من 100)')}>
                    <Input type="number" min={0} max={100} value={f.passMark} onChange={(e) => setF({ ...f, passMark: Number(e.target.value) })} />
                  </Field>
                  <Field label={tx('عدد الخانات العشرية')}>
                    <Input type="number" min={0} max={4} value={f.roundingDecimals} onChange={(e) => setF({ ...f, roundingDecimals: Number(e.target.value) })} />
                  </Field>
                </div>
                <Field label={tx('الطالب الغائب عن تقييم')} hint={tx('يؤثر على حساب المعدلات')}>
                  <Select value={f.absentScorePolicy} onChange={(e) => setF({ ...f, absentScorePolicy: e.target.value as Settings['absentScorePolicy'] })} options={[{ value: 'ZERO', label: tx('تُحتسب علامته صفراً') }, { value: 'EXCLUDE', label: tx('يُستثنى التقييم من معدله') }]} />
                </Field>
                <Field label={tx('أيام الدوام')}>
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
                <Save className="h-4 w-4" /> {tx('حفظ الإعدادات')}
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
    if (await run(() => (yf.id ? api.patch(`/years/${yf.id}`, body) : api.post('/years', body)), tx('تم حفظ السنة'))) setYf(null);
  };
  const saveTerm = async () => {
    if (!tf) return;
    const body = { name: tf.name, startDate: tf.startDate, endDate: tf.endDate, weight: Number(tf.weight) };
    if (await run(() => (tf.id ? api.patch(`/terms/${tf.id}`, body) : api.post(`/years/${tf.yearId}/terms`, { ...body, order: Number(tf.order) })), tx('تم حفظ الفصل'))) setTf(null);
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setYf({ name: '', startDate: '', endDate: '' })}>
          <Plus className="h-4 w-4" /> {tx('سنة دراسية جديدة')}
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
                    {y.isCurrent && <Badge color="brand">{tx('الحالية')}</Badge>}
                    {y.status === 'ARCHIVED' && <Badge>{tx('مؤرشفة — للقراءة فقط')}</Badge>}
                  </span>
                }
                actions={
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" onClick={() => setYf({ id: y.id, name: y.name, startDate: y.startDate.slice(0, 10), endDate: y.endDate.slice(0, 10) })}>
                      <Pencil className="h-3.5 w-3.5" /> {tx('تعديل')}
                    </Button>
                    {!y.isCurrent && y.status === 'ACTIVE' && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          if (await fb.confirm({ title: tx('تعيين السنة الحالية'), message: tx('جعل {0} السنة الدراسية الحالية؟ ستعمل جميع الشاشات على هذه السنة افتراضياً.', y.name) })) run(() => api.post(`/years/${y.id}/set-current`), tx('تم'));
                        }}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> {tx('تعيين كحالية')}
                      </Button>
                    )}
                    {!y.isCurrent &&
                      (y.status === 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-amber-700"
                          onClick={async () => {
                            if (await fb.confirm({ title: tx('أرشفة السنة'), message: tx('أرشفة {0}؟ تبقى جميع البيانات (علامات، حضور، واجبات) محفوظة ومتاحة للعرض والتقارير، لكن يُمنع تعديلها.', y.name) })) run(() => api.post(`/years/${y.id}/archive`), tx('تم'));
                          }}
                        >
                          <Archive className="h-3.5 w-3.5" /> {tx('أرشفة')}
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/years/${y.id}/unarchive`), tx('تم'))}>
                          <RotateCcw className="h-3.5 w-3.5" /> {tx('إلغاء الأرشفة')}
                        </Button>
                      ))}
                  </div>
                }
                padded={false}
              >
                <div className="px-4 py-2 text-sm text-slate-500">
                  {tx('من {0} إلى {1} · {2} صف · {3} طالب مسجل', fmtDate(y.startDate), fmtDate(y.endDate), y._count?.sections ?? 0, y._count?.enrollments ?? 0)}
                </div>
                <Table>
                  <thead>
                    <tr>
                      <Th>{tx('الفصل')}</Th>
                      <Th>{tx('من')}</Th>
                      <Th>{tx('إلى')}</Th>
                      <Th>{tx('الوزن في المعدل السنوي')}</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody>
                    {y.terms.map((t) => (
                      <tr key={t.id}>
                        <Td className="font-medium">
                          {t.name} {t.isCurrent && <Badge color="green">{tx('الحالي')}</Badge>}
                        </Td>
                        <Td>{fmtDate(t.startDate)}</Td>
                        <Td>{fmtDate(t.endDate)}</Td>
                        <Td>{t.weight}</Td>
                        <Td>
                          <div className="flex gap-1">
                            {!t.isCurrent && (
                              <Button size="sm" variant="ghost" onClick={() => run(() => api.post(`/terms/${t.id}/set-current`), tx('تم'))}>
                                {tx('تعيين كحالي')}
                              </Button>
                            )}
                            <Button size="sm" variant="ghost" onClick={() => setTf({ id: t.id, yearId: y.id, name: t.name, order: t.order, startDate: t.startDate.slice(0, 10), endDate: t.endDate.slice(0, 10), weight: t.weight })} aria-label={tx('تعديل')}>
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600"
                              aria-label={tx('حذف')}
                              onClick={async () => {
                                if (await fb.confirm({ title: tx('حذف الفصل'), message: tx('حذف {0}؟ لا يمكن حذف فصل يحتوي على تقييمات.', t.name), danger: true, confirmText: tx('حذف') })) run(() => api.del(`/terms/${t.id}`), tx('تم'));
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
                  <Button size="sm" variant="secondary" onClick={() => setTf({ yearId: y.id, name: tx('الفصل {0}', y.terms.length === 0 ? tx('الأول') : y.terms.length === 1 ? tx('الثاني') : tx('الثالث')), order: y.terms.length + 1, startDate: '', endDate: '', weight: 50 })} disabled={y.terms.length >= 4}>
                    <Plus className="h-3.5 w-3.5" /> {tx('إضافة فصل')}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </DataState>
      {yf && (
        <Modal open onClose={() => setYf(null)} title={yf.id ? tx('تعديل السنة') : tx('سنة دراسية جديدة')} footer={<><Button onClick={saveYear}>{tx('حفظ')}</Button><Button variant="secondary" onClick={() => setYf(null)}>{tx('إلغاء')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('الاسم')} required className="sm:col-span-2">
              <Input value={yf.name} onChange={(e) => setYf({ ...yf, name: e.target.value })} placeholder="2027-2028" dir="ltr" />
            </Field>
            <Field label={tx('البداية')} required>
              <Input type="date" value={yf.startDate} onChange={(e) => setYf({ ...yf, startDate: e.target.value })} />
            </Field>
            <Field label={tx('النهاية')} required>
              <Input type="date" value={yf.endDate} onChange={(e) => setYf({ ...yf, endDate: e.target.value })} />
            </Field>
          </div>
        </Modal>
      )}
      {tf && (
        <Modal open onClose={() => setTf(null)} title={tf.id ? tx('تعديل الفصل') : tx('فصل جديد')} footer={<><Button onClick={saveTerm}>{tx('حفظ')}</Button><Button variant="secondary" onClick={() => setTf(null)}>{tx('إلغاء')}</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={tx('الاسم')} required>
              <Input value={tf.name} onChange={(e) => setTf({ ...tf, name: e.target.value })} />
            </Field>
            {!tf.id && (
              <Field label={tx('ترتيب الفصل')}>
                <Input type="number" min={1} max={4} value={tf.order} onChange={(e) => setTf({ ...tf, order: Number(e.target.value) })} />
              </Field>
            )}
            <Field label={tx('البداية')} required>
              <Input type="date" value={tf.startDate} onChange={(e) => setTf({ ...tf, startDate: e.target.value })} />
            </Field>
            <Field label={tx('النهاية')} required>
              <Input type="date" value={tf.endDate} onChange={(e) => setTf({ ...tf, endDate: e.target.value })} />
            </Field>
            <Field label={tx('الوزن في المعدل السنوي')} hint={tx('مثلاً 50 و50 لفصلين متساويين')}>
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
    if (!(await fb.confirm({ title: tx('حفظ أوقات الحصص'), message: tx('حذف حصة مستخدمة في الجدول قد يفشل لحماية البيانات. هل تريد المتابعة؟') }))) return;
    try {
      await api.put('/periods', { periods: rows.map((r, i) => ({ ...r, number: i + 1 })) });
      fb.success(tx('تم حفظ أوقات الحصص'));
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Card title={tx('أوقات الحصص اليومية')} actions={<Button size="sm" onClick={save}><Save className="h-3.5 w-3.5" /> {tx('حفظ')}</Button>} padded={false}>
      <DataState {...q}>
        {() => (
          <Table>
            <thead>
              <tr>
                <Th>{tx('الحصة')}</Th>
                <Th>{tx('البداية')}</Th>
                <Th>{tx('النهاية')}</Th>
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
                      <Button size="sm" variant="ghost" className="text-red-600" onClick={() => setRows(rows.slice(0, -1))} aria-label={tx('حذف آخر حصة')}>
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
          <Plus className="h-3.5 w-3.5" /> {tx('إضافة حصة')}
        </Button>
      </div>
    </Card>
  );
}
