'use client';
import { tx } from '@/lib/i18n';
import Link from 'next/link';
import { useState } from 'react';
import { LayoutGrid, Minus, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from '@/components/feedback';
import { useYears } from '@/components/pickers';
import { SectionEdit, SectionForm } from '@/components/section-form';
import { Badge, Button, Card, DataState, Field, Input, Modal, PageHeader, Select } from '@/components/ui';

interface GradeLevel {
  id: string;
  number: number;
  name: string;
  stage: 'CYCLE1' | 'CYCLE2';
  stageLabel: string;
  defaultSections: number;
  subjects: { subjectId: string; subject: { name: string } }[];
  sections: { id: string; name: string; capacity: number; room: string | null; homeroomTeacherId: string | null; _count: { enrollments: number } }[];
}
export default function ClassesPage() {
  const { can } = useSession();
  const fb = useFeedback();
  const years = useYears();
  const [yearId, setYearId] = useState('');
  const activeYear = years.data?.find((y) => (yearId ? y.id === yearId : y.isCurrent));
  const q = useApi<GradeLevel[]>(`/grade-levels${qs({ yearId: activeYear?.id })}`);
  const [form, setForm] = useState<SectionEdit | null>(null);
  const [stageEdit, setStageEdit] = useState<GradeLevel | null>(null);
  const archived = activeYear?.status === 'ARCHIVED';
  const manage = can('classes.manage') && !archived;

  const [counting, setCounting] = useState<GradeLevel | null>(null);
  const [applying, setApplying] = useState(false);

  const applyDistribution = async (levels: GradeLevel[]) => {
    const missing = levels.filter((l) => l.sections.length < l.defaultSections);
    if (!missing.length) return fb.success(tx('جميع الصفوف مكتملة حسب التوزيع المعتمد'));
    const lines = missing.map((l) => `${l.name}: ${l.defaultSections - l.sections.length}`).join(tx('، '));
    if (!(await fb.confirm({ title: tx('تطبيق توزيع الشعب'), message: tx('ستُضاف الشعب الناقصة (بمنهاج كل صف) في السنة {0}: {1}. لن تُحذف أي شعبة.', activeYear?.name, lines), confirmText: tx('تطبيق') }))) return;
    setApplying(true);
    try {
      const r = await api.post<{ message: string }>('/sections/apply-distribution', { yearId: activeYear?.id });
      fb.success(r.message);
      q.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setApplying(false);
    }
  };

  const del = async (id: string, label: string) => {
    if (!(await fb.confirm({ title: tx('حذف الشعبة'), message: tx('حذف الشعبة {0}؟ لا يمكن حذف شعبة تضم طلاباً أو تقييمات.', label), danger: true, confirmText: tx('حذف') }))) return;
    try {
      const r = await api.del<{ message: string }>(`/sections/${id}`);
      fb.success(r.message);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <div>
      <PageHeader
        title={tx('الصفوف والشعب')}
        subtitle={tx('الصفوف من الأول حتى الثاني عشر موزعة على الحلقتين، وشعب كل صف في السنة الدراسية')}
        actions={
          <>
            <Select className="w-44" value={activeYear?.id ?? ''} onChange={(e) => setYearId(e.target.value)} options={(years.data ?? []).map((y) => ({ value: y.id, label: `${y.name}${y.status === 'ARCHIVED' ? tx(' (مؤرشفة)') : ''}` }))} />
            {manage && (
              <Button onClick={() => setForm({ gradeLevelId: '', name: '', capacity: 35, room: null, homeroomTeacherId: null })}>
                <Plus className="h-4 w-4" /> {tx('شعبة جديدة')}
              </Button>
            )}
          </>
        }
      />
      {archived && <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{tx('هذه السنة مؤرشفة: البيانات متاحة للعرض فقط.')}</div>}
      <DataState {...q}>
        {(levels) => (
          <div className="space-y-6">
            <DistributionSummary levels={levels} manage={manage} applying={applying} onApply={() => applyDistribution(levels)} />
            {(['CYCLE1', 'CYCLE2'] as const).map((stage) => (
              <div key={stage}>
                <h2 className="mb-3 text-lg font-bold text-slate-700">{stage === 'CYCLE1' ? tx('الحلقة الأولى') : tx('الحلقة الثانية')}</h2>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {levels
                    .filter((l) => l.stage === stage)
                    .map((l) => (
                      <Card
                        key={l.id}
                        title={
                          <span className="flex items-center gap-2">
                            {l.name} <Badge color="gray">{tx('{0} مادة', l.subjects.length)}</Badge>
                            <Badge color={l.sections.length === l.defaultSections ? 'green' : 'amber'}>
                              {tx('{0}/{1} شعب', l.sections.length, l.defaultSections)}
                            </Badge>
                          </span>
                        }
                        actions={
                          <div className="flex gap-1">
                            {manage && (
                              <Button size="sm" variant="secondary" onClick={() => setCounting(l)} aria-label={tx('عدد الشعب')} title={tx('تعديل عدد الشعب')}>
                                <LayoutGrid className="h-3.5 w-3.5" /> {tx('عدد الشعب')}
                              </Button>
                            )}
                            {can('classes.manage') && (
                              <Button size="sm" variant="ghost" onClick={() => setStageEdit(l)} aria-label={tx('تعديل الصف')}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </div>
                        }
                      >
                        {l.sections.length === 0 ? (
                          <p className="text-sm text-slate-400">{tx('لا توجد شعب في هذه السنة')}</p>
                        ) : (
                          <ul className="divide-y divide-slate-100">
                            {l.sections.map((s) => (
                              <li key={s.id} className="flex items-center gap-2 py-2">
                                <Link href={`/admin/classes/${s.id}`} className="flex-1 font-medium text-brand-700 hover:underline">
                                  {tx('الشعبة {0}', s.name)}
                                </Link>
                                <span className="flex items-center gap-1 text-xs text-slate-500">
                                  <Users className="h-3.5 w-3.5" /> {s._count.enrollments}/{s.capacity}
                                </span>
                                {manage && (
                                  <>
                                    <Button size="sm" variant="ghost" onClick={() => setForm({ ...s, gradeLevelId: l.id })} aria-label={tx('تعديل')}>
                                      <Pencil className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button size="sm" variant="ghost" className="text-red-600" onClick={() => del(s.id, `${l.name} ${s.name}`)} aria-label={tx('حذف')}>
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </Button>
                                  </>
                                )}
                              </li>
                            ))}
                          </ul>
                        )}
                        {manage && (
                          <button className="mt-2 text-xs font-medium text-brand-700 hover:underline" onClick={() => setForm({ gradeLevelId: l.id, name: '', capacity: 35, room: null, homeroomTeacherId: null })}>
                            {tx('+ إضافة شعبة لهذا الصف')}
                          </button>
                        )}
                      </Card>
                    ))}
                </div>
              </div>
            ))}
            {form && <SectionForm initial={form} grades={levels} yearId={activeYear?.id} onClose={() => setForm(null)} onSaved={q.reload} />}
          </div>
        )}
      </DataState>
      {stageEdit && <GradeLevelForm g={stageEdit} onClose={() => setStageEdit(null)} onSaved={q.reload} />}
      {counting && activeYear && <SectionCountModal g={counting} yearId={activeYear.id} yearName={activeYear.name} onClose={() => setCounting(null)} onSaved={q.reload} />}
    </div>
  );
}

/** ملخص توزيع الشعب: الفعلي مقابل المعتمد لكل صف */
function DistributionSummary({ levels, manage, applying, onApply }: { levels: GradeLevel[]; manage: boolean; applying: boolean; onApply: () => void }) {
  const total = levels.reduce((a, l) => a + l.sections.length, 0);
  const planned = levels.reduce((a, l) => a + l.defaultSections, 0);
  const missing = levels.filter((l) => l.sections.length < l.defaultSections).length;
  return (
    <Card
      title={tx('توزيع الشعب حسب الصفوف')}
      actions={
        manage && (
          <Button size="sm" onClick={onApply} loading={applying} disabled={!missing}>
            <LayoutGrid className="h-3.5 w-3.5" /> {tx('تطبيق التوزيع المعتمد')}
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {(['CYCLE1', 'CYCLE2'] as const).map((stage) => {
          const ls = levels.filter((l) => l.stage === stage);
          if (!ls.length) return null;
          const actual = ls.reduce((a, l) => a + l.sections.length, 0);
          const plan = ls.reduce((a, l) => a + l.defaultSections, 0);
          return (
            <div key={stage} className="flex flex-wrap items-center gap-2">
              <div className="w-36 text-sm">
                <div className="font-semibold text-slate-700">{stage === 'CYCLE1' ? tx('الحلقة الأولى') : tx('الحلقة الثانية')}</div>
                <div className="text-xs text-slate-500">
                  <b className="tabular">{actual}</b> {tx('شعبة من')} <span className="tabular">{plan}</span>
                </div>
              </div>
              {ls.map((l) => (
                <div key={l.id} className={`rounded-lg border px-3 py-2 text-center text-sm ${l.sections.length === l.defaultSections ? 'border-slate-200' : 'border-amber-300 bg-amber-50'}`}>
                  <div className="text-xs text-slate-500">{l.name}</div>
                  <div className="font-bold tabular">
                    {l.sections.length}
                    <span className="text-xs font-normal text-slate-400"> / {l.defaultSections}</span>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {tx('إجمالي الشعب في السنة:')} <b className="tabular">{total}</b> {tx('من أصل')} <b className="tabular">{planned}</b> {tx('حسب التوزيع المعتمد.')}
        {missing > 0 && <> {tx('{0} صف ينقصه شعب.', missing)}</>} {tx('يُعدَّل العدد المعتمد لكل صف من زر التعديل على بطاقة الصف.')}
      </p>
    </Card>
  );
}

/** تعديل عدد شعب صف في السنة: إضافة شعب بمنهاج الصف أو حذف الشعب الفارغة من آخر الترتيب */
function SectionCountModal({ g, yearId, yearName, onClose, onSaved }: { g: GradeLevel; yearId: string; yearName: string; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [count, setCount] = useState(g.sections.length);
  const [saving, setSaving] = useState(false);
  const diff = count - g.sections.length;
  const save = async () => {
    if (diff < 0 && !(await fb.confirm({ title: tx('تخفيض عدد الشعب'), message: tx('ستُحذف آخر {0} شعبة من {1} إن كانت فارغة (بلا طلاب أو تقييمات أو واجبات أو حضور)، مع إسناداتها وحصصها في الجدول.', -diff, g.name), danger: true, confirmText: tx('حذف الشعب الفارغة') }))) return;
    setSaving(true);
    try {
      const r = await api.put<{ message: string }>(`/grade-levels/${g.id}/sections-count`, { yearId, count });
      fb.success(r.message);
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={tx('عدد شعب {0} — {1}', g.name, yearName)}
      size="sm"
      footer={
        <>
          <Button onClick={save} loading={saving} disabled={diff === 0}>{tx('حفظ')}</Button>
          <Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button>
        </>
      }
    >
      <div className="flex items-center justify-center gap-3 py-2">
        <Button variant="secondary" onClick={() => setCount(Math.max(0, count - 1))} aria-label={tx('إنقاص')} disabled={count <= 0}>
          <Minus className="h-4 w-4" />
        </Button>
        <Input type="number" min={0} max={12} className="w-20 text-center text-lg font-bold" value={count} onChange={(e) => setCount(Math.max(0, Math.min(12, Number(e.target.value) || 0)))} />
        <Button variant="secondary" onClick={() => setCount(Math.min(12, count + 1))} aria-label={tx('زيادة')} disabled={count >= 12}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-center text-sm text-slate-500">
        {tx('الحالي: {0} ({1}) · المعتمد: {2}', g.sections.length, g.sections.map((s) => s.name).join(tx('، ')) || '—', g.defaultSections)}
      </p>
      {diff > 0 && <p className="mt-2 rounded-lg bg-brand-50 p-2 text-sm text-brand-800">{tx('ستُضاف {0} شعبة جديدة بمواد منهاج الصف ({1} مادة).', diff, g.subjects.length)}</p>}
      {diff < 0 && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-700">{tx('ستُحذف آخر {0} شعبة إن كانت فارغة؛ وإلا يُرفض التعديل مع بيان السبب.', -diff)}</p>}
    </Modal>
  );
}

function GradeLevelForm({ g, onClose, onSaved }: { g: GradeLevel; onClose: () => void; onSaved: () => void }) {
  const fb = useFeedback();
  const [name, setName] = useState(g.name);
  const [stage, setStage] = useState(g.stage);
  const [defaultSections, setDefaultSections] = useState(g.defaultSections);
  const save = async () => {
    try {
      await api.patch(`/grade-levels/${g.id}`, { name, stage, defaultSections });
      fb.success(tx('تم حفظ الصف'));
      onSaved();
      onClose();
    } catch (e) {
      fb.error(e);
    }
  };
  return (
    <Modal open onClose={onClose} title={tx('تعديل {0}', g.name)} size="sm" footer={<><Button onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="space-y-3">
        <Field label={tx('اسم الصف')}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={tx('الحلقة')} hint={tx('يمكن تعديل توزيع الصفوف على الحلقتين حسب النظام الدراسي المعتمد')}>
          <Select value={stage} onChange={(e) => setStage(e.target.value as GradeLevel['stage'])} options={[{ value: 'CYCLE1', label: tx('الحلقة الأولى') }, { value: 'CYCLE2', label: tx('الحلقة الثانية') }]} />
        </Field>
        <Field label={tx('عدد الشعب المعتمد')} hint={tx('يُستخدم عند «تطبيق التوزيع المعتمد» على السنة الدراسية')}>
          <Input type="number" min={0} max={12} value={defaultSections} onChange={(e) => setDefaultSections(Math.max(0, Math.min(12, Number(e.target.value) || 0)))} />
        </Field>
      </div>
    </Modal>
  );
}
