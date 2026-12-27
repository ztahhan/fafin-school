import type { Metadata } from 'next';
import { input, Row } from '@/components/site/field';
import { PublicForm } from '@/components/site/public-form';

export const metadata: Metadata = { title: 'انضم كمعلم', description: 'قدّم طلب انضمام إلى معلمي مدرسة حرف' };

export default function TeachPage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1fr_1.3fr] md:py-20">
      <div>
        <h1 className="site-h2">علّم في حرف</h1>
        <p className="mt-5 max-w-sm text-lg leading-relaxed text-slate-600">عرّفنا بنفسك واختصاصك. يصل طلبك إلى إدارة المدرسة وحدها، وستتصل بك على رقمك.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="mt-10 hidden h-44 w-44 md:block" />
      </div>
      <PublicForm path="/public/applications">
        <div className="grid gap-5 sm:grid-cols-2">
          <Row label="الاسم الكامل"><input name="fullName" className={input} required maxLength={100} autoComplete="name" /></Row>
          <Row label="رقم الهاتف"><input name="phone" className={`${input} text-right`} required maxLength={25} type="tel" autoComplete="tel" dir="ltr" /></Row>
          <Row label="الاختصاص"><input name="specialty" className={input} required maxLength={120} placeholder="مثال: رياضيات" /></Row>
          <Row label="سنوات الخبرة" hint="اختياري"><input name="experienceYears" className={input} type="number" min={0} max={60} inputMode="numeric" /></Row>
        </div>
        <Row label="البريد الإلكتروني" hint="اختياري"><input name="email" className={`${input} text-right`} type="email" maxLength={150} autoComplete="email" dir="ltr" /></Row>
        <Row label="حدّثنا عن خبرتك" hint="اختياري"><textarea name="message" className={input} rows={4} maxLength={1500} /></Row>
      </PublicForm>
    </div>
  );
}
