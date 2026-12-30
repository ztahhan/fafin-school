'use client';
import { tr, tx } from '@/lib/i18n';
import { useState } from 'react';
import { FileDown, Pencil, Plus } from 'lucide-react';
import { api, qs } from '@/lib/api';
import { fmtDate, isoDate } from '@/lib/format';
import { useApi, useDebounced } from '@/lib/hooks';
import { Certificate, designOf, PrintCertificates } from '@/components/certificate';
import { CertDesign, CertificateView } from '@/components/certificate-design';
import { DesignThumb, stageOptions, Template as Design } from '@/components/design-studio';
import { useAction } from '@/components/learning/action';
import { Badge, Button, Card, Checkbox, DataState, Field, Input, Modal, PageHeader, SearchInput, Select, Table, Tabs, Td, Textarea, Th } from '@/components/ui';

interface Template { id: string; name: string; title: string; body: string; course: string; layout: string; signatory: string | null; signatoryTitle: string | null; rule: string; curriculumId: string | null; levelId: string | null; examId: string | null; minPercent: number | null; minAttendance: number | null; autoIssue: boolean; isActive: boolean; category: string; language: string; titleEn: string | null; bodyEn: string | null; courseEn: string | null; signatoryEn: string | null; usesDesign: boolean; designIds: string[]; _count: { certificates: number } }
const RULES: Record<string, string> = { MANUAL: tx('قرار الإدارة'), CURRICULUM: tx('إتقان كل دروس منهاج'), EXAM: tx('النجاح في اختبار'), ATTENDANCE: tx('نسبة الحضور') };

const CATEGORIES: Record<string, string> = { COURSE: tx('إتمام دورة'), LEVEL: tx('إتمام مستوى'), SKILL: tx('مهارة'), QURAN: tx('القرآن الكريم'), SPECIAL: tx('تقدير خاص'), ADMIN: tx('إدارية') };
const LANGS: Record<string, string> = { AR: tx('العربية'), EN: tx('الإنجليزية'), BI: tx('اللغتان') };

export default function CertificatesPage() {
  const [tab, setTab] = useState('issued');
  return (
    <div>
      <PageHeader title={tx('الشهادات')} subtitle={tx('لكل شهادة رقم ورمز يتحقق منه أي شخص من الموقع')} />
      <Tabs value={tab} onChange={setTab} tabs={[{ value: 'issued', label: tx('الشهادات الصادرة') }, { value: 'templates', label: tx('القوالب والإصدار') }]} />
      {tab === 'issued' ? <Issued /> : <Templates />}
    </div>
  );
}

function Issued() {
  const a = useAction();
  const [search, setSearch] = useState('');
  const q = useApi<Certificate[]>(`/certificates${qs({ search: useDebounced(search) })}`);
  const [print, setPrint] = useState<Certificate[] | null>(null);
  const [again, setAgain] = useState<Certificate | null>(null), [f, setF] = useState({ kind: 'REISSUE', reason: '' });
  const act = async (c: Certificate) => {
    const r = await a.confirm({ title: tx('إلغاء الشهادة'), message: tx('تظهر في صفحة التحقق شهادة ملغاة.'), danger: true, reason: { label: tx('السبب'), minLength: 3 } });
    if (r) a.run(() => api.post(`/certificates/${c.id}/revoke`, { reason: r.reason }), tx('أُلغيت الشهادة'), q.reload);
  };
  return (
    <Card padded={false}>
      <div className="p-4"><SearchInput className="max-w-sm" value={search} onChange={setSearch} placeholder={tx('ابحث باسم الطالب أو رقم الشهادة')} /></div>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <Table>
            <thead><tr><Th>{tx('الطالب')}</Th><Th>{tx('الشهادة')}</Th><Th>{tx('الرقم')}</Th><Th>{tx('التاريخ')}</Th><Th>{tx('الحالة')}</Th><Th /></tr></thead>
            <tbody>
              {d.map((c) => (
                <tr key={c.id}>
                  <Td className="font-medium">{c.studentName}</Td><Td>{c.title}<div className="text-xs text-slate-500">{c.course}</div></Td><Td><span dir="ltr" className="font-mono text-xs">{c.serial}</span></Td><Td>{fmtDate(c.issuedOn)}</Td>
                  <Td>{c.replaceKind && <Badge color="blue">{c.replaceKind === 'CORRECTION' ? tx('نسخة مصححة') : tx('نسخة بديلة')}</Badge>} {c.status === 'ISSUED' ? <Badge color="green">{tx('سارية')}</Badge> : <><Badge color="red">{tx('ملغاة')}</Badge><div className="text-xs text-slate-500">{c.revokeReason}</div></>}</Td>
                  <Td><div className="flex gap-1">{c.status === 'ISSUED' && <><Button size="sm" variant="secondary" onClick={() => setPrint([c])}><FileDown className="h-3.5 w-3.5" /> PDF</Button><Button size="sm" variant="ghost" onClick={() => { setAgain(c); setF({ kind: 'REISSUE', reason: '' }); }}>{tx('إعادة إصدار')}</Button><Button size="sm" variant="ghost" className="text-red-600" onClick={() => act(c)}>{tx('إلغاء')}</Button></>}</div></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </DataState>
      {print && <PrintCertificates list={print} onDone={() => setPrint(null)} />}
      {again && (
        <Modal open size="sm" onClose={() => setAgain(null)} title={tx('إعادة إصدار الشهادة')} footer={<><Button disabled={f.reason.trim().length < 3} onClick={() => a.run(() => api.post(`/certificates/${again.id}/reissue`, f), tx('صدرت الشهادة البديلة'), () => { setAgain(null); q.reload(); })}>{tx('إعادة إصدار')}</Button><Button variant="secondary" onClick={() => setAgain(null)}>{tx('إلغاء')}</Button></>}>
          <div className="space-y-4"><p className="text-sm text-slate-600">{tx('تُلغى هذه الشهادة وتصدر بديلة برقم جديد وبالاسم الحالي للطالب.')}</p><Field label={tx('سبب البديل')}><Select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} options={[{ value: 'REISSUE', label: tx('نسخة بديلة، والسابقة صحيحة البيانات') }, { value: 'CORRECTION', label: tx('تصحيح خطأ في السابقة') }]} /></Field><Field label={tx('التوضيح')} required><Input maxLength={300} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field></div>
        </Modal>
      )}
    </Card>
  );
}

/** القالب كما يخرج مطبوعاً، ببيانات توضيحية */
const preview = (t: Template): Certificate => {
  const name = tx('اسم الطالب'), put = (s: string, c: string) => s.replaceAll('{student}', name).replaceAll('{course}', c).replaceAll('{date}', isoDate());
  return { ...t, serial: 'HARF-0000-PREVIEW', studentId: '', studentName: name, body: put(t.body, t.course), issuedOn: isoDate(), status: 'ISSUED', revokedAt: null, revokeReason: null, design: null, stage: t.usesDesign ? 'DEVELOPMENT' : null, extra: t.usesDesign ? ({ language: t.language, category: t.category, titleEn: t.titleEn, bodyEn: t.bodyEn && put(t.bodyEn, t.courseEn ?? t.course), courseEn: t.courseEn, signatoryEn: t.signatoryEn } as Certificate['extra']) : null };
};
function Templates() {
  const a = useAction();
  const q = useApi<Template[]>('/certificates/templates'), designs = useApi<Design[]>('/designs?kind=CERTIFICATE&status=PUBLISHED');
  const [edit, setEdit] = useState<Template | 'new' | null>(null), [issue, setIssue] = useState<Template | null>(null);
  return (
    <Card padded={false} title={tx('قوالب الشهادات')} actions={<Button size="sm" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {tx('قالب جديد')}</Button>}>
      <DataState {...q} empty={(d) => !d.length}>
        {(d) => (
          <ul className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {d.map((t) => (
              <li key={t.id} className={`flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white ${t.isActive ? '' : 'opacity-75'}`}>
                <div className="grid place-items-center bg-brand-50 p-4"><CertificateView c={preview(t)} design={designOf({ ...preview(t), design: (designs.data?.find((x) => t.usesDesign && t.designIds.includes(x.id))?.design as CertDesign) ?? null })} className="max-h-60 rounded-lg shadow-md" /></div>
                <div className="flex-1 px-4 pt-3"><b className="font-display text-lg text-ink">{t.name}</b> {!t.isActive && <Badge>{tx('متوقف')}</Badge>} {t.autoIssue && <Badge color="blue">{tx('إصدار تلقائي')}</Badge>}<div className="text-sm text-slate-700">{t.course}</div><div className="mt-0.5 text-xs text-slate-600">{CATEGORIES[t.category]} · {LANGS[t.language]} · {RULES[t.rule]} · {tx('صدر منه: {0}', t._count.certificates)}</div></div>
                <div className="flex flex-wrap gap-1 p-3">
                  <Button size="sm" disabled={!t.isActive} onClick={() => setIssue(t)}>{tx('إصدار شهادات')}</Button>
                  <Button size="sm" variant="ghost" onClick={() => setEdit(t)}><Pencil className="h-4 w-4" /> {tx('تعديل')}</Button>
                  {!t._count.certificates && <Button size="sm" variant="ghost" className="text-red-600" onClick={async () => (await a.confirm({ title: tx('حذف القالب'), message: t.name, danger: true, confirmText: tx('حذف') })) && a.run(() => api.del(`/certificates/templates/${t.id}`), tx('تم الحذف'), q.reload)}>{tx('حذف')}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </DataState>
      {edit && <TemplateForm t={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); q.reload(); }} />}
      {issue && <Issue t={issue} onClose={() => setIssue(null)} onDone={q.reload} />}
    </Card>
  );
}

function TemplateForm({ t, onClose, onSaved }: { t: Template | null; onClose: () => void; onSaved: () => void }) {
  const a = useAction();
  const curricula = useApi<{ id: string; name: string }[]>('/curriculum/curricula'), exams = useApi<{ id: string; title: string }[]>('/exams');
  const options = useApi<{ levels: { id: string; label: string }[] }>('/exams/options');
  const [f, setF] = useState({ name: t?.name ?? '', title: t?.title ?? tx('شهادة إتمام'), body: t?.body ?? tx('تشهد منصة حرف التعليمية بأن {student} أتمّ بنجاح {course}.', '{student}', '{course}'), course: t?.course ?? '', layout: t?.layout ?? 'PLAYFUL', signatory: t?.signatory ?? '', signatoryTitle: t?.signatoryTitle ?? '', rule: t?.rule ?? 'MANUAL', curriculumId: t?.curriculumId ?? '', levelId: t?.levelId ?? '', examId: t?.examId ?? '', minPercent: String(t?.minPercent ?? ''), minAttendance: String(t?.minAttendance ?? ''), autoIssue: t?.autoIssue ?? false, isActive: t?.isActive ?? true });
  const [x, setX] = useState({ category: t?.category ?? 'COURSE', language: t?.language ?? 'AR', titleEn: t?.titleEn ?? '', bodyEn: t?.bodyEn ?? '', courseEn: t?.courseEn ?? '', signatoryEn: t?.signatoryEn ?? '', usesDesign: t?.usesDesign ?? false, designIds: t?.designIds ?? [] as string[] });
  const designs = useApi<Design[]>('/designs?kind=CERTIFICATE&status=PUBLISHED'), [stage, setStage] = useState('FOUNDATION');
  const [show, setShow] = useState(false);
  const save = () => { const body = { ...f, ...x, curriculumId: f.curriculumId || null, levelId: f.levelId || null, examId: f.examId || null, minPercent: f.minPercent ? Number(f.minPercent) : null, minAttendance: f.minAttendance ? Number(f.minAttendance) : null, autoIssue: f.rule !== 'MANUAL' && f.autoIssue }; return a.run(() => (t ? api.put(`/certificates/templates/${t.id}`, body) : api.post('/certificates/templates', body)), tx('تم الحفظ'), onSaved); };
  const sample = tx('اسم الطالب'), put = (s: string, c: string) => s.replaceAll('{student}', sample).replaceAll('{course}', c).replaceAll('{date}', isoDate());
  const picked = (designs.data ?? []).filter((d) => x.designIds.includes(d.id));
  const sample2: Certificate = { ...f, id: 'preview', serial: 'HARF-0000-PREVIEW', studentId: '', studentName: sample, body: put(f.body, f.course), issuedOn: isoDate(), status: 'ISSUED', revokedAt: null, revokeReason: null, ...(x.usesDesign ? { stage, extra: { ...x, bodyEn: put(x.bodyEn, x.courseEn) } as Certificate['extra'], design: ((picked.find((d) => d.stage === stage) ?? picked.find((d) => !d.stage))?.design as CertDesign) ?? null } : {}) };
  return (
    <Modal open size="lg" onClose={onClose} title={t ? tx('تعديل القالب') : tx('قالب جديد')} footer={<><Button onClick={save}>{tx('حفظ')}</Button><Button variant="secondary" onClick={() => setShow(true)}>{tx('معاينة PDF')}</Button><Button variant="ghost" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={tx('اسم القالب')} required hint={tx('للإدارة فقط')}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label={tx('نوع الشهادة')}><Select value={x.category} onChange={(e) => setX({ ...x, category: e.target.value })} options={Object.entries(CATEGORIES).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('التصميم')}><Select value={x.usesDesign ? 'STUDIO' : 'BASIC'} onChange={(e) => setX({ ...x, usesDesign: e.target.value === 'STUDIO', ...(e.target.value === 'STUDIO' ? {} : { language: 'AR' }) })} options={[{ value: 'STUDIO', label: tx('حسب عمر الطالب، من الاستوديو') }, { value: 'BASIC', label: tx('شكل واحد لكل الأعمار') }]} /></Field>
        {x.usesDesign ? <Field label={tx('اللغة')}><Select value={x.language} onChange={(e) => setX({ ...x, language: e.target.value })} options={Object.entries(LANGS).map(([value, label]) => ({ value, label }))} /></Field> : <Field label={tx('الشكل')}><Select value={f.layout} onChange={(e) => setF({ ...f, layout: e.target.value })} options={[{ value: 'PLAYFUL', label: tx('طفولي ملوّن') }, { value: 'CLASSIC', label: tx('كلاسيكي') }]} /></Field>}
        <Field label={tx('عنوان الشهادة')} required><Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label={tx('الدورة أو الصف')} required><Input value={f.course} onChange={(e) => setF({ ...f, course: e.target.value })} /></Field>
        <Field className="sm:col-span-2" label={tx('النص')} required hint={tx('يُستبدل {student} باسم الطالب و{course} بالدورة و{date} بالتاريخ', '{student}', '{course}', '{date}')}><Textarea value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
        {x.usesDesign && x.language !== 'AR' && <>
          <Field label={tx('العنوان بالإنجليزية')} required><Input dir="ltr" maxLength={100} value={x.titleEn} onChange={(e) => setX({ ...x, titleEn: e.target.value })} /></Field><Field label={tx('الدورة بالإنجليزية')} required><Input dir="ltr" maxLength={120} value={x.courseEn} onChange={(e) => setX({ ...x, courseEn: e.target.value })} /></Field>
          <Field className="sm:col-span-2" label={tx('النص بالإنجليزية')} required><Textarea dir="ltr" maxLength={600} value={x.bodyEn} onChange={(e) => setX({ ...x, bodyEn: e.target.value })} /></Field><Field label={tx('الموقّع بالإنجليزية')}><Input dir="ltr" maxLength={100} value={x.signatoryEn} onChange={(e) => setX({ ...x, signatoryEn: e.target.value })} /></Field><div />
        </>}
        {x.usesDesign && <div className="space-y-3 sm:col-span-2">
          <p className="text-sm text-slate-600">{tx('اختر من تصاميمك المنشورة، تصميماً لكل عمر إن شئت. والعمر الذي لا تختار له تصميماً يأخذ التصميم الأساسي.')}</p>
          {!!designs.data?.length && <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{designs.data.map((d) => <button key={d.id} type="button" title={d.name} aria-pressed={x.designIds.includes(d.id)} onClick={() => setX({ ...x, designIds: x.designIds.includes(d.id) ? x.designIds.filter((i) => i !== d.id) : [...x.designIds, d.id].slice(0, 12) })} className={`rounded-lg border p-1 ${x.designIds.includes(d.id) ? 'border-brand-700 bg-brand-50' : 'border-slate-200'}`}><DesignThumb t={d} /><span className="block truncate text-xs">{d.name}</span></button>)}</div>}
          <div className="rounded-2xl bg-brand-50 p-3"><Select aria-label={tx('معاينة لعمر')} className="mb-3 !w-48" value={stage} onChange={(e) => setStage(e.target.value)} options={stageOptions} /><CertificateView c={sample2} className="mx-auto max-w-xl shadow" /></div>
        </div>}
        {!x.usesDesign && <div className="rounded-2xl bg-brand-50 p-4 sm:col-span-2"><CertificateView c={sample2} design={designOf(sample2)} className="mx-auto max-w-xl rounded-lg shadow-md" /></div>}
        <Field label={tx('الموقّع')}><Input value={f.signatory} onChange={(e) => setF({ ...f, signatory: e.target.value })} /></Field>
        <Field label={tx('صفته')}><Input value={f.signatoryTitle} onChange={(e) => setF({ ...f, signatoryTitle: e.target.value })} /></Field>
        <Field label={tx('شرط الاستحقاق')}><Select value={f.rule} onChange={(e) => setF({ ...f, rule: e.target.value })} options={Object.entries(RULES).map(([value, label]) => ({ value, label }))} /></Field>
        {f.rule === 'CURRICULUM' && <Field label={tx('المنهاج')} required><Select value={f.curriculumId} onChange={(e) => setF({ ...f, curriculumId: e.target.value })} placeholder={tx('اختر')} options={(curricula.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></Field>}
        {f.rule === 'EXAM' ? <Field label={tx('الاختبار')} required><Select value={f.examId} onChange={(e) => setF({ ...f, examId: e.target.value })} placeholder={tx('اختر')} options={(exams.data ?? []).map((c) => ({ value: c.id, label: c.title }))} /></Field> : <Field label={tx('الصف')}><Select value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })} placeholder={tx('كل الصفوف')} options={(options.data?.levels ?? []).map((l) => ({ value: l.id, label: l.label }))} /></Field>}
        {(f.rule === 'CURRICULUM' || f.rule === 'EXAM') && <Field label={tx('أقل نتيجة (٪)')}><Input type="number" min={1} max={100} value={f.minPercent} onChange={(e) => setF({ ...f, minPercent: e.target.value })} /></Field>}
        <Field label={tx('أقل نسبة حضور (٪)')} required={f.rule === 'ATTENDANCE'}><Input type="number" min={1} max={100} value={f.minAttendance} onChange={(e) => setF({ ...f, minAttendance: e.target.value })} /></Field>
        <div className="space-y-2 self-end pb-2">{f.rule !== 'MANUAL' && <><Checkbox label={tx('إصدار تلقائي عند تحقق الشرط')} checked={f.autoIssue} onChange={(autoIssue) => setF({ ...f, autoIssue })} /><br /></>}<Checkbox label={tx('فعّال')} checked={f.isActive} onChange={(isActive) => setF({ ...f, isActive })} /></div>
      </div>
      {show && <PrintCertificates onDone={() => setShow(false)} list={[sample2]} />}
    </Modal>
  );
}

function Issue({ t, onClose, onDone }: { t: Template; onClose: () => void; onDone: () => void }) {
  const a = useAction();
  const q = useApi<{ students: { id: string; fullName: string; issued: boolean; eligible: boolean; missing: string | null }[] }>(`/certificates/templates/${t.id}/students`);
  const [sel, setSel] = useState<Set<string>>(new Set()), [date, setDate] = useState(isoDate()), [out, setOut] = useState<Certificate[] | null>(null);
  const ready = (q.data?.students ?? []).filter((s) => s.eligible && !s.issued);
  const issue = () => a.run(async () => setOut(await api.post<Certificate[]>('/certificates', { templateId: t.id, studentIds: [...sel], issuedOn: date })), tx('صدرت الشهادات'), () => { setSel(new Set()); q.reload(); onDone(); });
  return (
    <Modal open size="lg" onClose={onClose} title={tx('إصدار: {0}', t.name)} footer={<><Button disabled={!sel.size} onClick={issue}>{tx('إصدار لـ {0} طالب', sel.size)}</Button><Button variant="secondary" onClick={onClose}>{tx('إغلاق')}</Button></>}>
      <div className="mb-3 flex flex-wrap items-end gap-3"><Field label={tx('تاريخ الإصدار')}><Input type="date" max={isoDate()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>{ready.length > 0 && <Button size="sm" variant="secondary" onClick={() => setSel(new Set(ready.map((s) => s.id)))}>{tx('تحديد كل المستحقين ({0})', ready.length)}</Button>}</div>
      <DataState {...q} empty={(d) => !d.students.length}>
        {(d) => <ul className="divide-y divide-slate-100">{d.students.map((s) => <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm"><Checkbox label={s.fullName} disabled={!s.eligible || s.issued} checked={sel.has(s.id)} onChange={(v) => setSel((x) => { const n = new Set(x); if (v) n.add(s.id); else n.delete(s.id); return n; })} />{s.issued ? <Badge color="green">{tx('لديه الشهادة')}</Badge> : s.eligible ? <Badge color="blue">{tx('مستحق')}</Badge> : <span className="text-slate-600">{tr(s.missing!)}</span>}</li>)}</ul>}
      </DataState>
      {out && <PrintCertificates list={out} onDone={() => setOut(null)} />}
    </Modal>
  );
}
