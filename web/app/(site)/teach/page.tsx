import { getT } from '@/lib/i18n-server';
import type { Metadata } from 'next';
import { PhoneInput } from '@/components/phone';
import { input, Row } from '@/components/site/field';
import { PublicForm } from '@/components/site/public-form';
import { seo } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/teach', { title: t('انضم كمعلم أونلاين للأطفال | منصة حرف التعليمية'), description: t('علّم الرياضيات أو العربية أو الإنجليزية أو القرآن الكريم للأطفال من 6 إلى 9 سنوات في حصص مباشرة. قدّم طلبك وتتواصل معك إدارة منصة حرف.') });
}

export default async function TeachPage() {
  const t = await getT();
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1fr_1.3fr] md:py-20">
      <div>
        <h1 className="site-h2">{t('علّم في حرف')}</h1>
        <p className="mt-5 max-w-sm text-lg leading-relaxed text-slate-600">{t('عرّفنا بنفسك واختصاصك. يصل طلبك إلى الإدارة وحدها، وستتصل بك على رقمك.')}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="mt-10 hidden h-44 w-44 md:block" />
      </div>
      <PublicForm path="/public/applications">
        <div className="grid gap-5 sm:grid-cols-2">
          <Row label={t('الاسم الكامل')}><input name="fullName" className={input} required maxLength={100} autoComplete="name" /></Row>
          <Row label={t('رقم الهاتف')}><PhoneInput name="phone" required className={input} /></Row>
          <Row label={t('الاختصاص')}><input name="specialty" className={input} required maxLength={120} placeholder={t('مثال: رياضيات')} /></Row>
          <Row label={t('سنوات الخبرة')} hint={t('اختياري')}><input name="experienceYears" className={input} type="number" min={0} max={60} inputMode="numeric" /></Row>
        </div>
        <Row label={t('البريد الإلكتروني')} hint={t('اختياري، نرسل عليه تحديثات طلبك')}><input name="email" className={`${input} rtl:text-right`} type="email" maxLength={150} autoComplete="email" dir="ltr" /></Row>
        <Row label={t('حدّثنا عن خبرتك')} hint={t('اختياري')}><textarea name="message" className={input} rows={4} maxLength={1500} /></Row>
      </PublicForm>
    </div>
  );
}
