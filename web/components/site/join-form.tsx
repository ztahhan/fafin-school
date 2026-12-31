import { getT } from '@/lib/i18n-server';
import type { SiteGrade, SiteProgram } from '@/lib/site';
import { PhoneInput } from '@/components/phone';
import { input, Row } from './field';
import { PublicForm } from './public-form';

export async function JoinForm({ grades, programs, trial, prices, picked, grade, program, referral, campaign }: { grades: SiteGrade[]; programs: SiteProgram[]; trial?: boolean; prices?: boolean; picked?: string[]; grade?: string; program?: string; referral?: string | string[]; campaign?: string | string[] }) {
  const t = await getT();
  const subjects = [...new Map(grades.flatMap((g) => g.subjects).map((s) => [s.id, s])).values()], shifts = [...new Set(grades.flatMap((g) => (g.sections ?? []).map((s) => s.shift)).filter(Boolean))];
  // كل عمر نستقبله: صفه المفتوح إن وُجد، وإلا العمر وحده فتحدد الإدارة المستوى
  const ages = Array.from({ length: 9 }, (_, i) => i + 4).filter((a) => !grades.some((g) => g.age === a)).map((age) => ({ age, value: `age:${age}`, name: t('نحدد المستوى معك') }));
  const levels = [...grades.map((g) => ({ age: g.age, value: g.id, name: g.name })), ...ages].sort((a, b) => a.age - b.age);
  return (
    <PublicForm path="/public/inquiries">
      {typeof referral === 'string' && <input type="hidden" name="ref" value={referral.slice(0, 20)} />}
      {typeof campaign === 'string' && <input type="hidden" name="campaign" value={campaign.slice(0, 40)} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Row label={t('اسم ولي الأمر')}><input name="guardianName" className={input} required maxLength={100} autoComplete="name" /></Row>
        <Row label={t('رقم الهاتف')}><PhoneInput name="phone" required className={input} /></Row>
      </div>
      <Row label={t('البريد الإلكتروني')} hint={t('اختياري، نرسل عليه تحديثات طلبك')}><input name="email" className={`${input} rtl:text-right`} type="email" maxLength={150} autoComplete="email" dir="ltr" /></Row>
      <Row label={t('اسم الطالب')}><input name="studentName" className={input} required maxLength={100} /></Row>
      <Row label={t('عمر الطالب وصفه')} hint={t('اختياري')}>
        <select name="gradeLevelId" className={input} defaultValue={grades.some((g) => g.id === grade) ? grade : ''}>
          <option value="">{t('لم أحدد بعد')}</option>
          {levels.map((l) => <option key={l.value} value={l.value}>{t(l.age > 10 ? '{0} سنة: {1}' : '{0} سنوات: {1}', l.age, l.name)}</option>)}
        </select>
      </Row>
      {!!subjects.length && (
        <fieldset>
          <legend className="mb-2 font-medium">{t('المواد التي تهمك')} <span className="font-normal text-slate-600">({t('اختياري')})</span></legend>
          <div className="flex flex-wrap gap-2">{subjects.map((s) => <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-full bg-white px-4 py-2.5 font-medium has-checked:bg-brand-700 has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-ink"><input type="checkbox" name="subjectIds" value={s.id} defaultChecked={picked?.includes(s.id)} className="sr-only" />{s.name}</label>)}</div>
        </fieldset>
      )}
      {shifts.length > 1 && (
        <Row label={t('الوقت الأنسب')} hint={t('اختياري')}>
          <select name="shift" className={input} defaultValue=""><option value="">{t('أي وقت')}</option><option value="MORNING">{t('صباحاً')}</option><option value="EVENING">{t('مساءً')}</option></select>
        </Row>
      )}
      {trial && <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-mint/40 p-4 font-medium"><input type="checkbox" name="wantsTrial" value="1" defaultChecked className="h-5 w-5 accent-brand-700" /> {t('أريد حصة تجريبية مجانية أولاً')}</label>}
      {!!programs.length && (
        <Row label={t('الدورة')} hint={t('اختياري')}>
          <select name="programId" className={input} defaultValue={programs.some((p) => p.id === program) ? program : ''}>
            <option value="">{t('بدون دورة')}</option>
            {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Row>
      )}
      <Row label={t('هل تريد أن تخبرنا بشيء؟')} hint={t('اختياري')}><textarea name="message" className={input} rows={3} maxLength={1000} defaultValue={prices ? t('أريد معرفة الأسعار') : undefined} /></Row>
    </PublicForm>
  );
}
