import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { PageHead } from '@/components/site/parts';
import { getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/teachers', { title: t('معلمون أونلاين للأطفال | منصة حرف التعليمية'), description: t('كيف ينضم المعلمون إلى منصة حرف، وماذا يفعل معلم طفلك قبل الحصة وفيها وبعدها، وكيف تتواصل معه. وللمعلمين: طلب الانضمام.') });
}

export default async function TeachersPage() {
  const t = await getT();
  const steps: [string, string][] = [
    [t('طلب مكتوب'), t('يرسل المعلم اختصاصه وسنوات خبرته وما يعلّمه.')],
    [t('مراجعة الإدارة'), t('تراجع الإدارة الطلب وتتواصل مع المعلم قبل قبوله.')],
    [t('عقد وصف'), t('يوقّع المعلم المقبول عقده، ثم تسند إليه الإدارة مواده وشعبه.')],
  ];
  const work: [string, string][] = [
    [t('قبل الحصة'), t('يحضّر درسه من خطة المنصة، ويصل رابط الحصة إلى حسابك.')],
    [t('في الحصة'), t('يسجّل الحضور، ويعلّم مباشرة، ويسمع إجابات الأطفال.')],
    [t('بعد الحصة'), t('يضع الواجب وموعده، ويصحّح ما يصله، ويرد على رسائلك.')],
  ];
  return (
    <>
      <PageHead crumbs={[[t('المعلمون'), '/teachers']]} title={t('معلمون أونلاين يعرفون طفلك باسمه')} intro={t('في شعبة صغيرة يستطيع المعلم أن يسمع كل طفل، وأن يخبرك بما يحتاجه.')} tone="bg-mint" />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <h2 className="site-h2">{t('كيف يصبح المعلم معلماً في حرف؟')}</h2>
        <ol className="mt-12 grid gap-10 md:grid-cols-3">{steps.map(([a, c], i) => <li key={a} className="flex gap-4"><span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink font-display text-2xl font-extrabold text-white">{i + 1}</span><div><h3 className="font-display text-2xl font-bold">{a}</h3><p className="mt-1 leading-relaxed text-slate-600">{c}</p></div></li>)}</ol>
      </section>
      <section className="bg-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-24">
          <h2 className="site-h2">{t('ماذا يفعل معلم طفلك؟')}</h2>
          <dl className="mt-12 grid gap-10 md:grid-cols-3">{work.map(([a, c]) => <div key={a}><dt className="font-display text-2xl font-bold text-sun">{a}</dt><dd className="mt-2 text-lg leading-relaxed text-brand-50">{c}</dd></div>)}</dl>
        </div>
      </section>
      <section className="bg-sun">
        <div className="mx-auto max-w-6xl px-5 py-16 md:py-20">
          <h2 className="site-h2 max-w-2xl">{t('هل أنت معلم؟')}</h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed">{t('نبحث عن معلمي رياضيات وعربية وإنجليزية وقرآن كريم يحبون العمل مع الأطفال من 6 إلى 9 سنوات.')}</p>
          <Link href="/teach" className="site-btn site-btn-lg mt-8 bg-ink text-white hover:bg-brand-800">{t('قدّم طلب انضمام')}</Link>
        </div>
      </section>
    </>
  );
}
