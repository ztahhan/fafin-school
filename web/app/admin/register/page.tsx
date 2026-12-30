'use client';
import { tr, tx } from '@/lib/i18n';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { CalendarDays, Check, Users } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { withConfirm } from '@/lib/confirm-codes';
import { DAY_NAMES, GENDER_LABELS, isoDate } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useSession } from '@/lib/session';
import { CredentialsModal } from '@/components/credentials';
import { GuardianPicker, Money } from '@/components/finance';
import { useAction } from '@/components/learning/action';
import { PhoneInput } from '@/components/phone';
import { groupLabel, useCurrentYear } from '@/components/pickers';
import { SHIFTS } from '@/components/section-form';
import { emptySubscription, subscriptionBody, SubscriptionPicker, usePlans } from '@/components/subscription-picker';
import { FirstLogin, LANGUAGE_OPTIONS, Sent } from '@/components/users';
import { Badge, Button, Card, Checkbox, cn, DataState, Field, Input, inputCls, LinkButton, Loading, PageHeader, Select, Textarea } from '@/components/ui';

interface Level { id: string; name: string; age: number | null; isOpen: boolean; subjects: { subject: { name: string }; weeklyPeriods: number }[]; sections: { id: string; name: string; shift: string | null; startTime: string | null; weekdays: number[]; capacity: number; isActive: boolean; _count: { enrollments: number } }[] }
interface Inquiry { id: string; guardianName: string; phone: string; email: string | null; studentName: string; message: string | null; gradeLevelId: string | null; childAge: number | null; subjectIds: string[]; shift: string | null; wantsTrial: boolean; studentId: string | null }
interface Done { student: { id: string; fullName: string; studentNumber: string }; guardianId: string; credentials: { username: string; tempPassword?: string } | null; invitation: Sent; invoice: { id: string; number: string; totalMinor: number; currency: string } | null; section: { id: string; name: string }; left: string[] }
const RELATIONS = ['الأب', 'الأم', 'الجد', 'الجدة', 'الأخ', 'الأخت', 'العم', 'الخال', 'وصي قانوني'];
const STEPS = [tx('الطالب'), tx('ولي الأمر'), tx('الصف والشعبة'), tx('المواد والاشتراك')];

export default function RegisterPage() {
  return <Suspense fallback={<Loading />}><Register /></Suspense>;
}

function Register() {
  const a = useAction(), { can } = useSession(), inquiryId = useSearchParams().get('inquiry');
  const inquiries = useApi<{ items: Inquiry[] }>(inquiryId ? '/inquiries' : null), inquiry = inquiries.data?.items.find((x) => x.id === inquiryId);
  const levels = useApi<Level[]>('/grade-levels'), plans = usePlans(), year = useCurrentYear();
  const [step, setStep] = useState(0), [saving, setSaving] = useState(false), [done, setDone] = useState<Done | null>(null), [creds, setCreds] = useState(false);
  const [s, setS] = useState({ firstName: '', fatherName: '', lastName: '', motherName: '', gender: '', birthDate: '', nationality: '', address: '', healthNotes: '' });
  const [mode, setMode] = useState<'new' | 'old'>('new'), [picked, setPicked] = useState<{ id: string; fullName: string } | null>(null), [relation, setRelation] = useState('الأب'), [invite, setInvite] = useState(false);
  const [g, setG] = useState({ fullName: '', phone: '', email: '', country: '', language: 'ar' });
  const [levelId, setLevelId] = useState(''), [sectionId, setSectionId] = useState(''), [withSub, setWithSub] = useState(can('subscriptions.manage')), [sub, setSub] = useState(emptySubscription), [ready, setReady] = useState(false);

  useEffect(() => {
    if (!inquiry) return;
    const names = inquiry.studentName.trim().split(/\s+/);
    setS((x) => ({ ...x, firstName: names[0] ?? '', fatherName: names.length > 2 ? names.slice(1, -1).join(' ') : '', lastName: names.length > 1 ? names[names.length - 1] : '' }));
    setG((x) => ({ ...x, fullName: inquiry.guardianName, phone: inquiry.phone, email: inquiry.email ?? '' }));
    if (inquiry.gradeLevelId) setLevelId(inquiry.gradeLevelId);
    if (inquiry.subjectIds?.length) setSub((x) => ({ ...x, subjectIds: inquiry.subjectIds }));
  }, [inquiry]);

  const open = (levels.data ?? []).filter((l) => l.isOpen);
  const age = s.birthDate && year ? Number(year.startDate.slice(0, 4)) - Number(s.birthDate.slice(0, 4)) : null;
  const suggested = open.find((l) => l.age === age), level = open.find((l) => l.id === levelId) ?? suggested, section = level?.sections.find((x) => x.id === sectionId);
  const okay = [
    !!(s.firstName.trim() && s.fatherName.trim() && s.lastName.trim() && s.gender && s.birthDate),
    mode === 'old' ? !!picked : !!g.fullName.trim() && (!!g.phone || !!g.email) && (!invite || !!g.email),
    !!section,
    !withSub || ready,
  ];
  const set = (k: keyof typeof s) => (e: { target: { value: string } }) => setS({ ...s, [k]: e.target.value });
  const setGuardian = (k: keyof typeof g) => (e: { target: { value: string } }) => setG({ ...g, [k]: e.target.value });
  const filled = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ''));

  const save = async (allowDuplicateGuardian = false, linkTo?: string) => {
    setSaving(true);
    try {
      const r = await withConfirm(a.confirm, (flags) => api.post<Done>('/registrations', {
        ...(inquiryId ? { inquiryId } : {}), student: { ...filled(s), sectionId: section!.id, ...flags }, relation,
        ...(linkTo || mode === 'old' ? { guardianId: linkTo ?? picked!.id } : { guardian: { ...filled(g), invite }, ...(allowDuplicateGuardian ? { allowDuplicateGuardian: true } : {}) }),
        ...(withSub ? { subscription: { ...subscriptionBody(sub, plans.data?.find((p) => p.id === sub.planId)), startsOn: sub.startsOn } } : {}),
      }));
      if (r) { setDone(r); setCreds(!!r.credentials && !r.invitation); }
    } catch (e) {
      const same = e instanceof ApiError && e.code === 'DUPLICATE_GUARDIAN' ? (e.details?.guardianId as string | undefined) : undefined;
      if (same) {
        if (await a.confirm({ title: tx('ولي الأمر مسجل من قبل'), message: (e as Error).message, confirmText: tx('اربط الطالب بحسابه') })) await save(false, same);
      } else a.error(e);
    } finally { setSaving(false); }
  };

  if (done) return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={tx('اكتمل التسجيل')} />
      <Card>
        <p className="text-lg font-bold text-slate-900">{done.student.fullName}</p>
        <p className="text-sm text-slate-600">{tx('رقم الطالب')}: <bdi>{done.student.studentNumber}</bdi> · {done.section.name}</p>
        <ul className="mt-5 space-y-3 text-sm">
          <Line ok text={tx('ملف الطالب وحساب ولي الأمر')} href={`/admin/students/${done.student.id}`} link={tx('ملف الطالب')} />
          <Line ok={!!done.invoice} text={done.invoice ? <>{tx('الاشتراك وفاتورته')} <bdi>{done.invoice.number}</bdi> · <Money v={done.invoice.totalMinor} c={done.invoice.currency} /></> : tx('لم يُضف اشتراك')} href="/admin/finance?tab=subs" link={tx('الاشتراكات')} />
          <Line ok={!done.left.includes('TEACHERS')} text={done.left.includes('TEACHERS') ? tx('في الشعبة مواد بلا معلم') : tx('لكل مادة معلمها')} href={`/admin/classes/${done.section.id}`} link={tx('معلمو الشعبة')} />
          <Line ok={!done.left.includes('TIMETABLE')} text={done.left.includes('TIMETABLE') ? tx('جدول الشعبة غير مكتمل') : tx('الجدول الأسبوعي جاهز')} href={`/admin/timetable?section=${done.section.id}`} link={tx('جدول الشعبة')} />
          <Line ok text={done.invitation ? tr(done.invitation.message) : tx('وصل إشعار اكتمال التسجيل إلى حساب ولي الأمر')} />
        </ul>
        <div className="mt-6 flex flex-wrap gap-2">{done.credentials && !done.invitation && <Button onClick={() => setCreds(true)}>{tx('عرض بيانات الدخول')}</Button>}<Button variant="secondary" onClick={() => { window.location.href = '/admin/register'; }}>{tx('تسجيل طالب آخر')}</Button></div>
      </Card>
      {creds && <CredentialsModal creds={done.credentials} onClose={() => setCreds(false)} />}
    </div>
  );

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={tx('تسجيل طالب')} subtitle={inquiry ? tx('من طلب {0}', inquiry.guardianName) : tx('ملف الطالب وولي أمره وشعبته واشتراكه في خطوة واحدة')} />
      {inquiry && (inquiry.message || inquiry.wantsTrial || inquiry.shift) && <p className="mb-4 whitespace-pre-line rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">{[inquiry.wantsTrial && tx('يريد حصة تجريبية أولاً'), inquiry.shift && tx('يفضّل الفترة: {0}', SHIFTS[inquiry.shift]), inquiry.message].filter(Boolean).join('\n')}</p>}
      <ol className="mb-5 grid grid-cols-4 gap-2">
        {STEPS.map((label, i) => <li key={label}><button type="button" disabled={i > step && !okay.slice(0, i).every(Boolean)} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)} className={cn('w-full rounded-xl border px-2 py-2.5 text-center text-xs font-semibold sm:text-sm', i === step ? 'border-brand-700 bg-brand-700 text-white' : i < step && okay[i] ? 'border-emerald-300 bg-emerald-50 text-emerald-900' : 'border-slate-200 bg-white text-slate-600 disabled:opacity-60')}>{i < step && okay[i] ? '✓' : i + 1} {label}</button></li>)}
      </ol>
      <Card>
        {step === 0 && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={tx('الاسم الأول')} required><Input value={s.firstName} onChange={set('firstName')} /></Field>
            <Field label={tx('اسم الأب')} required><Input value={s.fatherName} onChange={set('fatherName')} /></Field>
            <Field label={tx('الكنية')} required><Input value={s.lastName} onChange={set('lastName')} /></Field>
            <Field label={tx('الجنس')} required><Select value={s.gender} onChange={set('gender')} placeholder={tx('اختر')} options={Object.entries(GENDER_LABELS).map(([value, label]) => ({ value, label }))} /></Field>
            <Field label={tx('تاريخ الميلاد')} required hint={age !== null ? tx('العمر في السنة الدراسية: {0}', age) : undefined}><Input type="date" max={isoDate()} value={s.birthDate} onChange={set('birthDate')} /></Field>
            <Field label={tx('اسم الأم')}><Input value={s.motherName} onChange={set('motherName')} /></Field>
            <Field label={tx('الجنسية')}><Input value={s.nationality} onChange={set('nationality')} /></Field>
            <Field className="sm:col-span-2" label={tx('العنوان')}><Input value={s.address} onChange={set('address')} /></Field>
            <Field className="sm:col-span-3" label={tx('ملاحظات صحية')} hint={tx('ما يلزم المعلم معرفته فقط')}><Textarea rows={2} value={s.healthNotes} onChange={set('healthNotes')} /></Field>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-4">
            <div className="flex gap-1 rounded-xl bg-slate-100 p-1">{([['new', tx('ولي أمر جديد')], ['old', tx('ولي أمر مسجل')]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)} className={cn('flex-1 rounded-lg px-3 py-2 text-sm font-medium', mode === k ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600')}>{label}</button>)}</div>
            {mode === 'old' ? (
              <Field label={tx('ولي الأمر')} required hint={tx('الأخ الثاني يُضاف إلى الحساب نفسه، ويُحسب خصم الإخوة وحده')}><GuardianPicker value={picked} onPick={setPicked} /></Field>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label={tx('الاسم الكامل')} required><Input value={g.fullName} onChange={setGuardian('fullName')} /></Field>
                <Field label={tx('الهاتف')}><PhoneInput value={g.phone} onChange={(phone) => setG({ ...g, phone })} className={inputCls} /></Field>
                <Field label={tx('البريد الإلكتروني')} required={invite}><Input type="email" dir="ltr" value={g.email} onChange={setGuardian('email')} /></Field>
                <Field label={tx('بلد الإقامة')}><Input value={g.country} onChange={setGuardian('country')} /></Field>
                <Field label={tx('لغة التواصل')}><Select value={g.language} onChange={setGuardian('language')} options={LANGUAGE_OPTIONS} /></Field>
                <FirstLogin invite={invite} onChange={setInvite} />
              </div>
            )}
            <Field label={tx('صلة القرابة')} required className="max-w-xs"><Select value={relation} onChange={(e) => setRelation(e.target.value)} options={RELATIONS.map((value) => ({ value, label: tx(value) }))} /></Field>
          </div>
        )}
        {step === 2 && (
          <DataState {...levels}>
            {() => (
              <div className="space-y-5">
                <Field label={tx('الصف')} required hint={suggested ? tx('المناسب لعمر {0} سنوات: {1}', age, suggested.name) : age !== null ? tx('لا صف مفتوحاً لعمر {0} سنوات', age) : undefined}><Select value={level?.id ?? ''} onChange={(e) => { setLevelId(e.target.value); setSectionId(''); }} placeholder={tx('اختر الصف')} options={open.map((l) => ({ value: l.id, label: `${l.name}${l.age ? ` (${tx('عمر {0}', l.age)})` : ''}` }))} /></Field>
                {level && (
                  <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={tx('الشعبة')}>
                    {level.sections.map((x) => {
                      const full = x._count.enrollments >= x.capacity, off = full || !x.isActive;
                      return (
                        <button key={x.id} type="button" role="radio" aria-checked={x.id === sectionId} disabled={off} onClick={() => setSectionId(x.id)} className={cn('rounded-xl border-2 p-4 text-start disabled:opacity-60', x.id === sectionId ? 'border-brand-700 bg-brand-50' : 'border-slate-200 hover:border-brand-300')}>
                          <span className="flex items-center justify-between gap-2 font-bold">{x.name ? groupLabel(x.name) : level.name}{x.id === sectionId && <Check className="h-5 w-5 text-brand-700" />}</span>
                          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">{x.startTime && <span className="inline-flex items-center gap-1"><CalendarDays className="h-4 w-4" /> <bdi>{x.startTime}</bdi></span>}<span className="inline-flex items-center gap-1"><Users className="h-4 w-4" /> {full ? tx('مكتملة') : tx('المقاعد الباقية: {0}', x.capacity - x._count.enrollments)}</span>{!!x.weekdays.length && <span>{x.weekdays.map((d) => DAY_NAMES[d]).join('، ')}</span>}</span>
                        </button>
                      );
                    })}
                    {!level.sections.length && <p className="text-sm text-amber-800">{tx('لا شعب في هذا الصف.')} <Link className="font-medium underline" href="/admin/classes">{tx('أضف شعبة')}</Link></p>}
                  </div>
                )}
              </div>
            )}
          </DataState>
        )}
        {step === 3 && (
          <div className="space-y-4">
            {can('subscriptions.manage') ? <Checkbox label={tx('أضف الاشتراك وأصدر فاتورته الآن')} checked={withSub} onChange={setWithSub} /> : <p className="text-sm text-slate-600">{tx('الاشتراك تضيفه الإدارة المالية بعد التسجيل.')}</p>}
            {withSub && level && <SubscriptionPicker value={sub} onChange={setSub} onReady={setReady} who={{ gradeLevelId: level.id, ...(mode === 'old' && picked ? { guardianId: picked.id } : { siblingNo: 1 }) }} />}
            <dl className="grid gap-x-8 gap-y-2 rounded-xl border border-slate-200 p-4 text-sm sm:grid-cols-2">
              {([[tx('الطالب'), [s.firstName, s.fatherName, s.lastName].join(' ')], [tx('ولي الأمر'), `${mode === 'old' ? picked?.fullName : g.fullName} (${tx(relation)})`], [tx('الصف'), level?.name], [tx('الشعبة'), section && groupLabel(section.name)]] as [string, string | undefined][]).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="font-medium">{v}</dd></div>)}
            </dl>
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
          {step < 3 ? <Button disabled={!okay[step]} onClick={() => setStep(step + 1)}>{tx('التالي')}</Button> : <Button loading={saving} disabled={!okay.every(Boolean)} onClick={() => save()}>{tx('تسجيل الطالب وتفعيل حسابه')}</Button>}
          {step > 0 && <Button variant="secondary" onClick={() => setStep(step - 1)}>{tx('السابق')}</Button>}
          {inquiry?.studentId && <Badge color="amber">{tx('سُجّل طالب من هذا الطلب من قبل')}</Badge>}
        </div>
      </Card>
    </div>
  );
}

function Line({ ok, text, href, link }: { ok: boolean; text: React.ReactNode; href?: string; link?: string }) {
  return <li className="flex items-center gap-3"><span aria-hidden className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', ok ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-900')}>{ok ? '✓' : '!'}</span><span className="flex-1">{text}</span>{href && link && <LinkButton size="sm" href={href}>{link}</LinkButton>}</li>;
}
