'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Layers, Pencil, Plus, Save, Trash2, UserPlus } from 'lucide-react';
import { SubjectPlacementModal } from '@/components/subject-placement';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { useFeedback } from '@/components/feedback';
import { StaffingBadge, SubjectTeachersModal, SubjectWithTeachers } from '@/components/staffing';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

type Subject = SubjectWithTeachers;
interface GradeLevel {
  id: string;
  name: string;
  subjects: { subjectId: string; weeklyPeriods: number; coefficient: number; subject: { name: string } }[];
}

export default function SubjectsPage() {
  const [tab, setTab] = useState('subjects');
  return (
    <div>
      <PageHeader title="المواد الدراسية" subtitle="تعريف المواد ومعلميها والعدد المطلوب من المعلمين، ومنهاج كل صف (المواد، عدد الحصص، المعامل)" />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'subjects', label: 'المواد' }, { value: 'curriculum', label: 'منهاج الصفوف' }]} />
      <div className="mt-4">{tab === 'subjects' ? <SubjectsTab /> : <CurriculumTab />}</div>
    </div>
  );
}

function SubjectsTab() {
  const fb = useFeedback();
  const { can } = useSession();
  const q = useApi<Subject[]>('/subjects?all=true');
  const [form, setForm] = useState<Partial<Subject> | null>(null);
  const [linking, setLinking] = useState<Subject | null>(null);
  const canLink = can('assignments.manage');
  const [placing, setPlacing] = useState<Subject | null>(null);

  const save = async () => {
    if (!form) return;
    try {
      const req = form.requiredTeachers;
      const body = { name: form.name, code: form.code, description: form.description || undefined, requiredTeachers: req === undefined || req === null || Number.isNaN(req) ? null : req };
      if (form.id) await api.patch(`/subjects/${form.id}`, { ...body, isActive: form.isActive });
      else await api.post('/subjects', body);
      fb.success('تم حفظ المادة');
      setForm(null);
      q.reload();
    } catch (e) {
      fb.error(e);
    }
  };

  return (
    <Card padded={false} title="قائمة المواد" actions={<Button size="sm" onClick={() => setForm({ name: '', code: '', isActive: true, requiredTeachers: null })}><Plus className="h-3.5 w-3.5" /> مادة جديدة</Button>}>
      <DataState {...q} empty={(d) => d.length === 0}>
        {(rows) => (
          <Table>
            <thead>
              <tr>
                <Th>المادة</Th>
                <Th>الرمز</Th>
                <Th>المعلمون</Th>
                <Th>المطلوب</Th>
                <Th>الشعب في السنة الحالية</Th>
                <Th>في المنهاج</Th>
                <Th>الحالة</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const active = s.teachers.filter((t) => !t.teacher.archivedAt);
                return (
                <tr key={s.id}>
                  <Td className="font-medium">
                    {s.name}
                    {s.description && <div className="text-xs font-normal text-slate-400">{s.description}</div>}
                  </Td>
                  <Td><span dir="ltr">{s.code}</span></Td>
                  <Td>
                    <div className="flex max-w-xs flex-wrap gap-1">
                      {active.map((t) => (
                        <Link key={t.teacherId} href={`/admin/teachers/${t.teacherId}`} className="rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-800 hover:underline">
                          {t.teacher.user.fullName}
                        </Link>
                      ))}
                      {!active.length && <Badge color="amber">بلا معلم</Badge>}
                    </div>
                  </Td>
                  <Td>
                    <div className="flex items-center gap-1.5">
                      <span className="tabular">{active.length}{s.requiredTeachers != null && ` / ${s.requiredTeachers}`}</span>
                      <StaffingBadge required={s.requiredTeachers} linked={active.length} />
                    </div>
                  </Td>
                  <Td>
                    {s.stats.sections ? (
                      <span className={s.stats.covered < s.stats.sections ? 'text-amber-700' : ''}>
                        {s.stats.covered}/{s.stats.sections} مسندة
                        <span className="block text-xs text-slate-400">{s.stats.weeklyPeriods} حصة أسبوعياً</span>
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </Td>
                  <Td>
                    <button className="text-brand-700 hover:underline" onClick={() => setPlacing(s)} title="الصفوف والشعب التي تُدرَّس فيها المادة">
                      {s._count.gradeSubjects} صف
                    </button>
                  </Td>
                  <Td>{s.isActive ? <Badge color="green">فعّالة</Badge> : <Badge>موقوفة</Badge>}</Td>
                  <Td>
                    <div className="flex gap-1">
                      {canLink && (
                        <Button size="sm" variant="ghost" onClick={() => setLinking(s)} aria-label="معلمو المادة" title="معلمو المادة"><UserPlus className="h-3.5 w-3.5" /></Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setPlacing(s)} aria-label="الصفوف والشعب" title="الصفوف والشعب التي تُدرَّس فيها"><Layers className="h-3.5 w-3.5" /></Button>
                      <Button size="sm" variant="ghost" onClick={() => setForm(s)} aria-label="تعديل"><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        aria-label="حذف"
                        onClick={async () => {
                          if (!(await fb.confirm({ title: 'حذف المادة', message: `حذف مادة ${s.name}؟ إن كانت مستخدمة في شعب فسيتم إيقافها بدلاً من حذفها.`, danger: true, confirmText: 'حذف' }))) return;
                          try {
                            const r = await api.del<{ message: string }>(`/subjects/${s.id}`);
                            fb.success(r.message);
                            q.reload();
                          } catch (e) {
                            fb.error(e);
                          }
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Td>
                </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </DataState>
      {linking && <SubjectTeachersModal subject={linking} onClose={() => setLinking(null)} onSaved={q.reload} />}
      {placing && <SubjectPlacementModal subject={placing} onClose={() => setPlacing(null)} onSaved={q.reload} />}
      {form && (
        <Modal open onClose={() => setForm(null)} title={form.id ? 'تعديل المادة' : 'مادة جديدة'} footer={<><Button onClick={save}>حفظ</Button><Button variant="secondary" onClick={() => setForm(null)}>إلغاء</Button></>}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="اسم المادة" required>
              <Input value={form.name ?? ''} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="الرمز" required hint="رمز قصير فريد، مثل MATH">
              <Input value={form.code ?? ''} onChange={(e) => setForm({ ...form, code: e.target.value })} dir="ltr" />
            </Field>
            <Field label="عدد المعلمين المطلوب" hint="اتركه فارغاً إن لم يُحدد. يُستخدم لإظهار النقص في المعلمين">
              <Input
                type="number"
                min={0}
                max={100}
                value={form.requiredTeachers ?? ''}
                onChange={(e) => setForm({ ...form, requiredTeachers: e.target.value === '' ? null : Number(e.target.value) })}
              />
            </Field>
            <Field label="الوصف" className="sm:col-span-2">
              <Textarea value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} />
            </Field>
            {form.id && <Checkbox label="المادة فعّالة" checked={!!form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />}
          </div>
        </Modal>
      )}
    </Card>
  );
}

function CurriculumTab() {
  const fb = useFeedback();
  const levels = useApi<GradeLevel[]>('/grade-levels');
  const subjects = useApi<Subject[]>('/subjects');
  const [gid, setGid] = useState('');
  const [items, setItems] = useState<Record<string, { on: boolean; weeklyPeriods: number; coefficient: number }>>({});
  const [saving, setSaving] = useState(false);
  const level = levels.data?.find((l) => l.id === gid);

  useEffect(() => {
    if (!gid && levels.data?.[0]) setGid(levels.data[0].id);
  }, [gid, levels.data]);
  useEffect(() => {
    if (!level || !subjects.data) return;
    const m: typeof items = {};
    for (const s of subjects.data) {
      const cur = level.subjects.find((x) => x.subjectId === s.id);
      m[s.id] = { on: !!cur, weeklyPeriods: cur?.weeklyPeriods ?? 2, coefficient: cur?.coefficient ?? 1 };
    }
    setItems(m);
  }, [level, subjects.data]);

  const save = async () => {
    setSaving(true);
    try {
      await api.put(`/grade-levels/${gid}/subjects`, {
        items: Object.entries(items)
          .filter(([, v]) => v.on)
          .map(([subjectId, v]) => ({ subjectId, weeklyPeriods: Number(v.weeklyPeriods), coefficient: Number(v.coefficient) })),
      });
      fb.success('تم حفظ منهاج الصف. يُطبّق على الشعب الجديدة، ويمكن مزامنته مع الشعب الحالية من صفحة الشعبة.');
      levels.reload();
    } catch (e) {
      fb.error(e);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card
      title={
        <div className="flex items-center gap-3">
          <span>منهاج الصف</span>
          <Select className="w-48" value={gid} onChange={(e) => setGid(e.target.value)} options={(levels.data ?? []).map((l) => ({ value: l.id, label: l.name }))} />
        </div>
      }
      actions={<Button size="sm" onClick={save} loading={saving} disabled={!gid}><Save className="h-3.5 w-3.5" /> حفظ المنهاج</Button>}
      padded={false}
    >
      <DataState {...subjects}>
        {(subs) => (
          <Table>
            <thead>
              <tr>
                <Th>ضمن المنهاج</Th>
                <Th>المادة</Th>
                <Th>الحصص الأسبوعية</Th>
                <Th>المعامل</Th>
              </tr>
            </thead>
            <tbody>
              {subs.map((s) => {
                const it = items[s.id];
                if (!it) return null;
                const upd = (p: Partial<typeof it>) => setItems({ ...items, [s.id]: { ...it, ...p } });
                return (
                  <tr key={s.id} className={it.on ? '' : 'opacity-60'}>
                    <Td><Checkbox label="" checked={it.on} onChange={(v) => upd({ on: v })} /></Td>
                    <Td className="font-medium">{s.name}</Td>
                    <Td><Input type="number" className="w-20" min={0} max={20} disabled={!it.on} value={it.weeklyPeriods} onChange={(e) => upd({ weeklyPeriods: Number(e.target.value) })} /></Td>
                    <Td><Input type="number" className="w-20" step="0.5" min={0} max={10} disabled={!it.on} value={it.coefficient} onChange={(e) => upd({ coefficient: Number(e.target.value) })} /></Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </DataState>
      <div className="border-t border-slate-100 p-3 text-xs text-slate-500">
        مجموع الحصص الأسبوعية: {Object.values(items).filter((v) => v.on).reduce((a, v) => a + Number(v.weeklyPeriods), 0)}
      </div>
    </Card>
  );
}
