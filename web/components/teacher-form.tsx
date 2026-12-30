'use client';
import { useEffect, useState } from 'react';
import { tx } from '@/lib/i18n';
import { api } from '@/lib/api';
import { EMPLOYMENT_LABELS } from '@/lib/format';
import { useStageLabels } from './pickers';
import { useApi } from '@/lib/hooks';
import { useAction } from './learning/action';
import { CredentialsModal } from './credentials';
import { PhoneInput } from './phone';
import { FirstLogin, LANGUAGE_OPTIONS, Sent } from './users';
import { Button, Checkbox, Field, Input, inputCls, Modal, Select } from './ui';

export interface TeacherRow {
  id: string;
  employeeNumber: string | null;
  specialization: string | null;
  qualification: string | null;
  hireDate: string | null;
  archivedAt: string | null;
  languages: string[]; experienceYears: number | null; employmentStatus: string | null; agreementRef: string | null; stages: string[];
  user: { id: string; username: string; fullName: string; phone: string | null; email: string | null; isActive: boolean; pendingInvite?: boolean; language?: string | null; lastLoginAt: string | null };
  assignments: { id: string; sectionSubject: { subject: { name: string }; section: { name: string; gradeLevel: { name: string } } } }[];
}
const toggle = (list: string[], v: string, on: boolean) => (on ? [...list, v] : list.filter((x) => x !== v));

/** بيانات طلب انضمام مقبول، تُملأ منها نماذج إنشاء الحساب */
export interface Applicant { id: string; fullName: string; phone: string; email: string | null; specialty: string; experienceYears: number | null; lang?: string }

/** onCreated: حساب المعلم الجديد جاهز، بعد إغلاق بيانات دخوله */
export function TeacherForm({ initial, from, onClose, onSaved, onCreated }: { initial?: TeacherRow | null; from?: Applicant; onClose: () => void; onSaved: () => void; onCreated?: (teacherId: string) => void }) {
  const stageLabels = useStageLabels();
  const a = useAction(), u = initial?.user;
  const subjects = useApi<{ id: string; name: string }[]>(initial ? null : '/subjects');
  const [f, setF] = useState({
    fullName: u?.fullName ?? from?.fullName ?? '', username: '', phone: u?.phone ?? from?.phone ?? '', email: u?.email ?? from?.email ?? '',
    employeeNumber: initial?.employeeNumber ?? '', specialization: initial?.specialization ?? from?.specialty.slice(0, 100) ?? '', qualification: initial?.qualification ?? '', hireDate: initial?.hireDate?.slice(0, 10) ?? '',
    employmentStatus: initial?.employmentStatus ?? '', agreementRef: initial?.agreementRef ?? '',
  });
  const [years, setYears] = useState((initial ?? from)?.experienceYears?.toString() ?? ''), [langs, setLangs] = useState((initial?.languages ?? []).join('، ')), [stages, setStages] = useState(initial?.stages ?? []), [subjectIds, setSubjects] = useState<string[]>([]), [language, setLanguage] = useState(from?.lang ?? 'ar');
  const [invite, setInvite] = useState(false), [saving, setSaving] = useState(false), [creds, setCreds] = useState<{ username: string; tempPassword?: string } | null>(null);
  const [madeId, setMadeId] = useState<string | null>(null), finish = (id: string | null) => (id && onCreated ? onCreated(id) : onClose());
  // «رياضيات» في اختصاص الطلب تختار المادة نفسها
  useEffect(() => { if (from && subjects.data) { const bare = (t: string) => t.replace(/(^|\s)ال/g, '$1'); setSubjects(subjects.data.filter((s) => bare(from.specialty).includes(bare(s.name))).map((s) => s.id)); } }, [from, subjects.data]);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.fullName.trim()) return a.error(new Error(tx('يرجى تعبئة الحقول الإلزامية')));
    setSaving(true);
    try {
      // في التعديل يُرسل الحقل الممسوح فارغاً حتى يُمسح فعلاً
      const body: Record<string, unknown> = Object.fromEntries(Object.entries(f).filter(([, v]) => initial || v !== '').map(([k, v]) => [k, v || null]));
      Object.assign(body, { stages, languages: [...new Set(langs.split(/[،,]/).map((x) => x.trim()).filter(Boolean))], ...(years !== '' || initial ? { experienceYears: years === '' ? null : Number(years) } : {}) });
      if (initial) {
        delete body.username;
        await api.patch(`/teachers/${initial.id}`, body);
        a.success(tx('تم حفظ بيانات الأستاذ')); onSaved(); onClose();
      } else {
        const r = await api.post<{ teacher: { id: string }; credentials: { username: string; tempPassword?: string }; invitation: Sent }>('/teachers', { ...body, subjectIds, language, invite, ...(from ? { applicationId: from.id } : {}) });
        setMadeId(r.teacher.id);
        onSaved();
        if (r.invitation) { if (r.invitation.sent) a.success(r.invitation.message); else a.error(new Error(r.invitation.message)); finish(r.teacher.id); }
        else { a.success(tx('تمت إضافة الأستاذ وإنشاء حسابه')); setCreds(r.credentials); }
      }
    } catch (e) { a.error(e); } finally { setSaving(false); }
  };
  if (creds) return <CredentialsModal creds={creds} onClose={() => finish(madeId)} />;
  return (
    <Modal open onClose={onClose} title={initial ? tx('تعديل بيانات الأستاذ') : from ? tx('حساب معلم من طلب {0}', from.fullName) : tx('إضافة أستاذ')} size="lg" footer={<><Button onClick={save} loading={saving} disabled={!initial && invite && !f.email}>{tx('حفظ')}</Button><Button variant="secondary" onClick={onClose}>{tx('إلغاء')}</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={tx('الاسم الكامل')} required><Input value={f.fullName} onChange={set('fullName')} /></Field>
        {!initial && <Field label={tx('اسم المستخدم')} hint={tx('أحرف لاتينية/أرقام. يُولّد تلقائياً إن تُرك فارغاً')}><Input value={f.username} onChange={set('username')} dir="ltr" /></Field>}
        <Field label={tx('البريد الإلكتروني')} required={!initial && invite}><Input type="email" value={f.email} onChange={set('email')} dir="ltr" /></Field>
        <Field label={tx('الهاتف')}><PhoneInput value={f.phone} onChange={(phone) => setF({ ...f, phone })} className={inputCls} /></Field>
        <Field label={tx('المؤهل العلمي')}><Input value={f.qualification} onChange={set('qualification')} /></Field>
        <Field label={tx('الاختصاص')}><Input value={f.specialization} onChange={set('specialization')} /></Field>
        <Field label={tx('سنوات الخبرة')}><Input type="number" min={0} max={60} value={years} onChange={(e) => setYears(e.target.value)} /></Field>
        <Field label={tx('اللغات التي يدرّس بها')} hint={tx('افصل بينها بفاصلة')}><Input value={langs} onChange={(e) => setLangs(e.target.value)} placeholder={tx('العربية، الإنجليزية')} /></Field>
        <div className="sm:col-span-2"><span className="mb-1 block text-sm font-medium text-slate-700">{tx('الأعمار التي يدرّسها')}</span><div className="flex flex-wrap gap-x-5 gap-y-2">{Object.entries(stageLabels).map(([k, l]) => <Checkbox key={k} label={l} checked={stages.includes(k)} onChange={(on) => setStages(toggle(stages, k, on))} />)}</div></div>
        {!initial && !!subjects.data?.length && <div className="sm:col-span-2"><span className="mb-1 block text-sm font-medium text-slate-700">{tx('المواد التي يدرّسها')}</span><div className="flex flex-wrap gap-x-5 gap-y-2">{subjects.data.map((s) => <Checkbox key={s.id} label={s.name} checked={subjectIds.includes(s.id)} onChange={(on) => setSubjects(toggle(subjectIds, s.id, on))} />)}</div></div>}
        <Field label={tx('نوع العمل')}><Select value={f.employmentStatus} onChange={set('employmentStatus')} placeholder={tx('غير محدد')} options={Object.entries(EMPLOYMENT_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
        <Field label={tx('مرجع اتفاق الأجر')} hint={tx('رقم العقد أو الملف. الأجر نفسه يُضبط في صفحة الرواتب')}><Input maxLength={60} value={f.agreementRef} onChange={set('agreementRef')} /></Field>
        <Field label={tx('الرقم الوظيفي')}><Input value={f.employeeNumber} onChange={set('employeeNumber')} dir="ltr" /></Field>
        <Field label={tx('تاريخ التعيين')}><Input type="date" value={f.hireDate} onChange={set('hireDate')} /></Field>
        {!initial && <Field label={tx('لغة التواصل')}><Select value={language} onChange={(e) => setLanguage(e.target.value)} options={LANGUAGE_OPTIONS} /></Field>}
        {!initial && <FirstLogin invite={invite} onChange={setInvite} />}
      </div>
      {!initial && <p className="mt-3 text-xs text-slate-500">{tx('أوقات الدوام وحدود الحصص تُضبط من ملف المعلم بعد إنشائه.')}</p>}
    </Modal>
  );
}
