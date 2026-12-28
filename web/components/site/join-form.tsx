import { getT } from '@/lib/i18n-server';
import type { SiteGrade, SiteProgram } from '@/lib/site';
import { PhoneInput } from '@/components/phone';
import { input, Row } from './field';
import { PublicForm } from './public-form';

export async function JoinForm({ grades, programs, grade, program, referral, campaign }: { grades: SiteGrade[]; programs: SiteProgram[]; grade?: string; program?: string; referral?: string | string[]; campaign?: string | string[] }) {
  const t = await getT();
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
      {!!grades.length && (
        <Row label={t('عمر الطالب ومستواه')} hint={t('اختياري')}>
          <select name="gradeLevelId" className={input} defaultValue={grades.some((g) => g.id === grade) ? grade : ''}>
            <option value="">{t('لم أحدد بعد')}</option>
            {grades.map((g) => <option key={g.id} value={g.id}>{t(g.age > 10 ? '{0} سنة: {1}' : '{0} سنوات: {1}', g.age, g.name)}</option>)}
          </select>
        </Row>
      )}
      {!!programs.length && (
        <Row label={t('الدورة')} hint={t('اختياري')}>
          <select name="programId" className={input} defaultValue={programs.some((p) => p.id === program) ? program : ''}>
            <option value="">{t('بدون دورة')}</option>
            {programs.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
        </Row>
      )}
      <Row label={t('هل تريد أن تخبرنا بشيء؟')} hint={t('اختياري')}><textarea name="message" className={input} rows={3} maxLength={1000} /></Row>
    </PublicForm>
  );
}
