import type { Metadata } from 'next';
import { JoinBand, JsonLd, PageHead, Questions } from '@/components/site/parts';
import { getLang, getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';
import { FAQ } from '@/lib/site-content';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/faq', { title: t('أسئلة شائعة عن تعليم الأطفال أونلاين | منصة حرف'), description: t('أجوبة منصة حرف عن الحصص المباشرة للأطفال: كيف تُعطى، وأي صف يناسب طفلك، وما تحتاجه من أجهزة، ومن يرى علاماته، وكيف تسجّل.') });
}

export default async function FaqPage() {
  const [t, lang] = await Promise.all([getT(), getLang()]);
  return (
    <>
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q[lang], acceptedAnswer: { '@type': 'Answer', text: a[lang] } })) }} />
      <PageHead crumbs={[[t('أسئلة شائعة'), '/faq']]} title={t('أسئلة شائعة')} intro={t('ما يسألنا عنه الأهل قبل التسجيل وبعده. إن لم تجد سؤالك فاكتب لنا.')} />
      <section className="mx-auto max-w-4xl px-5 py-16 md:py-20"><Questions items={FAQ} open /></section>
      <JoinBand title={t('بقي سؤال؟')} text={t('اكتبه في طلب التسجيل أو راسلنا، وتجيبك الإدارة.')} />
    </>
  );
}
