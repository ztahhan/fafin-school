import type { Metadata } from 'next';
import { AbroadTimes } from '@/components/site/abroad-times';
import Link from '@/components/site/link';
import { JoinBand, PageHead } from '@/components/site/parts';
import { Share } from '@/components/site/share';
import { COUNTRIES } from '@/lib/abroad';
import { getLang, getT } from '@/lib/i18n-server';
import { abs, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { siteHref } from '@/lib/site-paths';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/abroad', { title: t('تعليم العربية لأطفال المغتربين أونلاين من 6 إلى 9 سنوات | منصة حرف'), description: t('كيف يتعلم طفلك القراءة والكتابة بالعربية وهو يعيش في الخارج؟ حصص مباشرة بتوقيت بلدك، وأوراق عمل مجانية، ومعلومات عن دروس اللغة الأم في المدارس.'), image: '/brand/harf/og/abroad.jpg' });
}

export default async function AbroadPage() {
  const [lang, t, d] = await Promise.all([getLang(), getT(), getSite()]);
  const steps = [
    [t('يسمعها كل يوم'), t('اختر وقتاً ثابتاً للعربية في البيت، ولو كان وقت العشاء فقط. الطفل يقرأ أسرع حين يعرف معنى الكلمة من الكلام.')],
    [t('يقرأ القليل كثيراً'), t('خمس دقائق كل يوم أنفع من ساعة يوم السبت. ابدأ بنصوص مشكولة وكلمات يعرفها.')],
    [t('يجد من يكلمه بها'), t('معلم وزملاء وجدة على الهاتف. حين يحتاج الطفل إلى العربية ليتواصل، يصبح لتعلمها معنى.')],
  ];
  return (
    <>
      <PageHead crumbs={[[t('العربية في الخارج'), '/abroad']]} title={t('العربية لأطفالنا في الخارج')} intro={t('طفلك يفهم العربية ولا يقرؤها؟ هذا حال كثير من الأطفال الذين يكبرون بلغتين. القراءة مهارة تُبنى بخطوات صغيرة منتظمة.')} tone="bg-mint" />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('ما الذي يساعده فعلاً؟')}</h2>
        <ul className="mt-10 grid gap-8 md:grid-cols-3">{steps.map(([a, c]) => <li key={a} className="border-t-4 border-dot pt-5"><h3 className="font-display text-2xl font-bold">{a}</h3><p className="mt-3 text-lg leading-relaxed text-slate-600">{c}</p></li>)}</ul>
        <p className="mt-10 text-lg"><Link href="/worksheets/letters" className="font-medium underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{t('ابدأ بأوراق الحروف المجانية')}</Link></p>
      </section>
      <section className="bg-brand-50">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="site-h2">{t('أين تعيشون؟')}</h2>
          <ul className="mt-8 divide-y-2 divide-brand-100">
            {COUNTRIES.map((c) => <li key={c.slug} className="grid gap-2 py-6 md:grid-cols-[13rem_1fr] md:gap-8"><h3 className="font-display text-2xl font-bold"><Link href={`/abroad/${c.slug}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{lang === 'en' ? c.name.en.replace(/^the /, 'The ') : c.name.ar}</Link></h3><p className="max-w-2xl text-lg leading-relaxed text-slate-600">{c.intro[lang]}</p></li>)}
          </ul>
          <p className="mt-6 max-w-2xl text-slate-600">{t('في بلد آخر؟ الحصص نفسها متاحة لك. اكتب اسم بلدك في الطلب حتى نحسب المواعيد معاً.')}</p>
        </div>
      </section>
      <section className="bg-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="site-h2">{t('متى تبدأ الشعب بتوقيتكم؟')}</h2>
          <p className="mb-8 mt-4 max-w-xl text-lg text-brand-50">{t('إن تعارض الموعد مع مدرسة طفلك، فاكتب الأوقات التي تناسبكم في الطلب، وتخبرك الإدارة بما هو ممكن.')}</p>
          <AbroadTimes d={d} places={COUNTRIES.map((c) => ({ name: lang === 'en' ? c.name.en.replace(/^the /, 'The ') : c.name.ar, tz: c.tz }))} />
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-5 py-12"><Share url={abs(siteHref(lang, '/abroad'))} title={t('العربية لأطفالنا في الخارج')} /></div>
      <JoinBand title={t('لا تعرف مستواه بالعربية؟')} text={t('اكتب عمره وما يستطيع أن يقرأه الآن. يبدأ المعلم من مستواه، لا من عمره فقط.')} />
    </>
  );
}
