import type { SiteGrade, SiteProgram } from '@/lib/site';
import { input, Row } from './field';
import { PublicForm } from './public-form';

export function JoinForm({ grades, programs, grade, program }: { grades: SiteGrade[]; programs: SiteProgram[]; grade?: string; program?: string }) {
  return (
    <PublicForm path="/public/inquiries">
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
    </PublicForm>
  );
}
