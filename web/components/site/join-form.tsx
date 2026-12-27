'use client';
import Link from 'next/link';
import { FormEvent, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { SiteGrade, SiteProgram } from '@/lib/site';

const input = 'w-full rounded-2xl border-2 border-transparent bg-white px-4 py-3 text-base text-ink outline-none focus:border-brand-700';

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-semibold text-ink">{label} {hint && <span className="font-normal text-slate-600">({hint})</span>}</span>
      {children}
    </label>
  );
}

export function JoinForm({ grades, programs, grade, program }: { grades: SiteGrade[]; programs: SiteProgram[]; grade?: string; program?: string }) {
  const [state, setState] = useState<'idle' | 'sending' | 'done'>('idle');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setState('sending');
    // الحقول الاختيارية الفارغة لا تُرسل
    const body = Object.fromEntries([...new FormData(e.currentTarget)].filter(([, v]) => String(v).trim() !== ''));
    try {
      await api.post('/public/inquiries', body);
      setState('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'تعذر إرسال الطلب، حاول مجدداً');
      setState('idle');
    }
  };

  if (state === 'done')
    return (
      <div className="rounded-[2rem] bg-sun p-8 md:p-12" role="status">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="h-20 w-20" />
        <h2 className="mt-6 font-display text-4xl font-extrabold text-ink">وصلنا طلبك</h2>
        <p className="mt-3 text-lg text-ink">ستتصل بك الإدارة على الرقم الذي كتبته.</p>
        <Link href="/" className="site-btn mt-8 bg-ink text-white hover:bg-brand-800">العودة إلى الرئيسية</Link>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-5 rounded-[2rem] bg-brand-50 p-6 md:p-9">
      <div className="grid gap-5 sm:grid-cols-2">
        <Row label="اسم ولي الأمر"><input name="guardianName" className={input} required maxLength={100} autoComplete="name" /></Row>
        <Row label="رقم الهاتف"><input name="phone" className={`${input} text-right`} required maxLength={25} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" /></Row>
      </div>
      <Row label="اسم الطالب"><input name="studentName" className={input} required maxLength={100} /></Row>
      {!!grades.length && (
        <Row label="الصف" hint="اختياري">
          <select name="gradeLevelId" className={input} defaultValue={grades.some((g) => g.id === grade) ? grade : ''}>
            <option value="">لم أحدد بعد</option>
            {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </Row>
      )}
      {!!programs.length && (
        <Row label="الدورة" hint="اختياري">
          <select name="programId" className={input} defaultValue={programs.some((p) => p.id === program) ? program : ''}>
            <option value="">بدون دورة</option>
            {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Row>
      )}
      <Row label="هل تريد أن تخبرنا بشيء؟" hint="اختياري"><textarea name="message" className={input} rows={3} maxLength={1000} /></Row>
      <div className="hidden" aria-hidden><input name="website" tabIndex={-1} autoComplete="off" /></div>
      {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-800">{error}</p>}
      <button type="submit" disabled={state === 'sending'} className="site-btn site-btn-lg w-full bg-brand-700 text-white hover:bg-brand-800 disabled:opacity-60">{state === 'sending' ? 'جارٍ الإرسال…' : 'أرسل الطلب'}</button>
    </form>
  );
}
