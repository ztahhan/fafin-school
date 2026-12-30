import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { Contacts, Social } from '@/components/site/contacts';
import { PageHead } from '@/components/site/parts';
import { getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';
import { getSite } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/contact', { title: t('اتصل بنا | منصة حرف التعليمية'), description: t('تواصل مع منصة حرف التعليمية: واتساب والهاتف والبريد الإلكتروني وحساباتنا الرسمية، وطلب تسجيل طفلك من 6 إلى 9 سنوات.') });
}

export default async function ContactPage() {
  const [t, d] = await Promise.all([getT(), getSite()]);
  const routes: [string, string, string, string][] = [
    [t('تريد تسجيل طفلك'), t('أرسل طلب التسجيل، وتتصل بك الإدارة على رقمك.'), '/join', t('طلب تسجيل')],
    [t('ولي أمر لديه حساب'), t('راسل المعلم أو الإدارة من داخل المنصة، لتبقى المحادثة مع ملف طفلك.'), '/login', t('دخول المنصة')],
    [t('معلم يريد الانضمام'), t('عرّفنا بنفسك واختصاصك في نموذج المعلمين.'), '/teach', t('انضم كمعلم')],
    [t('سؤال سريع'), t('قد تجد الجواب في الأسئلة الشائعة.'), '/faq', t('أسئلة شائعة')],
  ];
  return (
    <>
      <PageHead crumbs={[[t('اتصل بنا'), '/contact']]} title={t('اتصل بنا')} intro={t('اكتب لنا بالطريقة الأسهل لك. لا ترسل كلمة مرورك ولا بيانات بطاقتك إلى أحد، ونحن لن نطلبها.')} />
      <section className="mx-auto grid max-w-6xl gap-14 px-5 py-16 md:grid-cols-2 md:py-24">
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('مباشرة')}</h2>
          <div className="mt-7 text-xl"><Contacts s={d?.school} /></div>
          <h2 className="mt-12 font-display text-3xl font-extrabold">{t('حساباتنا الرسمية')}</h2>
          <div className="mt-6"><Social s={d?.school} labels /></div>
        </div>
        <div>
          <h2 className="font-display text-3xl font-extrabold">{t('ما الذي تحتاجه؟')}</h2>
          <ul className="mt-7 divide-y-2 divide-brand-100">{routes.map(([a, c, href, label]) => <li key={href} className="py-5 first:pt-0"><h3 className="font-display text-xl font-bold">{a}</h3><p className="mt-1 leading-relaxed text-slate-600">{c}</p><Link href={href} className="mt-2 inline-block py-1 font-semibold text-brand-700 underline underline-offset-4">{label}</Link></li>)}</ul>
        </div>
      </section>
    </>
  );
}
