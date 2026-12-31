import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { Contacts, Social } from '@/components/site/contacts';
import { JoinBand, PageHead } from '@/components/site/parts';
import { getLang, getT } from '@/lib/i18n-server';
import { BRAND, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';
import { SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/about', { title: t('من نحن | منصة حرف التعليمية'), description: t('تعرّف إلى منصة حرف التعليمية (HARF Educational Platform): رسالتنا، ولمن نعلّم، وكيف نعلّم الأطفال عن بعد، وكيف يتابع الأهل دراسة أبنائهم.') });
}

export default async function AboutPage() {
  const [t, lang, d] = await Promise.all([getT(), getLang(), getSite()]);
  const blocks: [string, string][] = [
    [t('رسالتنا'), t('أن يجد كل طفل معلماً ينتبه إلى تفاصيله، وأن يعرف أهله ماذا تعلّم وأين يحتاج إلى مساعدة، أينما كان بيتهم.')],
    [t('رؤيتنا'), t('تعليم عبر الإنترنت يحافظ على ما يجعل الصف صفاً: صوت المعلم، وسؤال الطفل، ومتابعة لا تنقطع.')],
    [t('لمن نعلّم'), t('للأطفال من عمر 4 إلى 12 سنة. لأعمار 6 و7 و8 و9 أربعة صفوف تسمى مرحلة بناء، ولبقية الأعمار تحدد الإدارة معك المستوى المناسب. ويناسب ذلك الأسر العربية داخل بلادها وخارجها.')],
    [t('لماذا «حرف»؟'), t('لأن نقطة واحدة تغيّر الحرف، والحرف يغيّر الكلمة. وكذلك الانتباه الصغير في وقته يغيّر يوم الطفل.')],
  ];
  const follow = [t('يسجّل المعلم الحضور في كل حصة، ويصلك إشعار عند الغياب أو التأخر.'), t('ترى الواجب وموعده وملفاته، وهل سُلّم أم لا.'), t('تظهر العلامات بعد أن تراجعها الإدارة وتعتمدها.'), t('تراسل المعلم أو الإدارة من حسابك، وتبقى المحادثة محفوظة.')];
  return (
    <>
      <PageHead crumbs={[[t('من نحن'), '/about']]} title={t('من نحن: منصة حرف التعليمية')} intro={t('منصة تعليم مباشر عبر الإنترنت للأطفال، اسمها بالإنجليزية {0}. شعارنا: حرف... لكل طفل موهبة تستحق أن تنمو.', BRAND.en)} />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <dl className="grid gap-x-14 gap-y-12 md:grid-cols-2">{blocks.map(([a, c]) => <div key={a}><dt className="font-display text-3xl font-extrabold">{a}</dt><dd className="mt-3 max-w-md text-lg leading-relaxed text-slate-600">{c}</dd></div>)}</dl>
      </section>
      <section className="bg-brand-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.4fr] md:py-24">
          <h2 className="site-h2">{t('كيف نعلّم؟')}</h2>
          <div className="space-y-5 text-lg leading-relaxed">
            <p>{t('الحصص مباشرة مع معلم، في شعبة صغيرة صباحية أو مسائية. يسأل الطفل ويجيب، ولا يشاهد درساً مسجلاً وحده.')}</p>
            <p>{t('تبدأ الدروس بما يعرفه الطفل ويلمسه، ثم تنتقل إلى الرمز والقاعدة. وتتبدل الأنشطة داخل الحصة بحسب العمر.')}</p>
            <p>{t('المواد المتاحة الآن:')} {SUBJECT_KEYS.map((k, i) => <span key={k}>{i > 0 && (lang === 'en' ? ', ' : '، ')}<Link href={`/subjects/${k}`} className="font-semibold underline underline-offset-4">{SUBJECTS[k].name[lang]}</Link></span>)}.</p>
          </div>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.4fr] md:py-24">
        <h2 className="site-h2">{t('كيف تتابع طفلك؟')}</h2>
        <ul className="space-y-5">{follow.map((x) => <li key={x} className="flex gap-3 text-lg leading-relaxed"><span aria-hidden className="mt-2.5 h-3 w-3 shrink-0 rounded-full bg-dot" />{x}</li>)}</ul>
      </section>
      <section className="border-t-2 border-brand-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-[1fr_1.4fr]">
          <h2 className="site-h2">{t('تواصل معنا')}</h2>
          <div className="space-y-6 text-lg"><Contacts s={d?.school} /><Social s={d?.school} /></div>
        </div>
      </section>
      <JoinBand title={t('تعرّف إلينا في حصة تجريبية')} text={t('أرسل طلباً، وتتصل بك الإدارة على رقمك لتتفقا على الشعبة والمواد وموعد الحصة التجريبية.')} />
    </>
  );
}
