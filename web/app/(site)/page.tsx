import type { Metadata } from 'next';
import { getLang, getT } from '@/lib/i18n-server';
import Link from '@/components/site/link';
import { BookOpenCheck, ClipboardCheck, GraduationCap, MessagesSquare } from 'lucide-react';
import { GradeExplorer } from '@/components/site/grade-explorer';
import { LetterPlay } from '@/components/site/letter-play';
import { ProgramCard } from '@/components/site/program-card';
import { SiteLibrary } from '@/components/site/library';
import { Pricing } from '@/components/site/pricing';
import { Questions } from '@/components/site/parts';
import { seo } from '@/lib/seo';
import { getSite, getSiteLibrary } from '@/lib/site';
import { FAQ, GRADES, SUBJECT_KEYS, SUBJECTS } from '@/lib/site-content';

const MOMENTS = [
  { icon: ClipboardCheck, when: 'مع كل حصة', title: 'تعرف إن حضر', text: 'يسجّل المعلم الحضور حصةً بحصة. إن غاب طفلك أو تأخر يصلك إشعار.', tone: 'bg-dot text-white' },
  { icon: BookOpenCheck, when: 'مع كل واجب', title: 'ترى المطلوب وموعده', text: 'الواجب وملفاته وموعد تسليمه في مكان واحد، ومعه إن سُلّم أم لا.', tone: 'bg-sun text-ink' },
  { icon: GraduationCap, when: 'بعد كل اختبار', title: 'تصلك العلامة بعد اعتمادها', text: 'تراجع الإدارة العلامات أولاً، ثم تظهر لك مع معدل طفلك في كل مادة.', tone: 'bg-mint text-ink' },
  { icon: MessagesSquare, when: 'حين يشغلك أمر', title: 'تراسلنا مباشرة', text: 'رسالة إلى المعلم أو الإدارة من حسابك، والمحادثة محفوظة لتعود إليها.', tone: 'bg-white text-brand-800' },
];

const STEPS = [
  { title: 'أرسل الطلب', text: 'اسمك ورقمك واسم الطالب وعمره. لا تحتاج إلى حساب.' },
  { title: 'نتصل بك', text: 'تتواصل معك الإدارة على رقمك، وتتفقان على الشعبة والمواد وموعد الحصة التجريبية.' },
  { title: 'تستلم حسابك', text: 'بعد القبول تعطيك الإدارة اسم مستخدم وكلمة مرور لمتابعة طفلك.' },
];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/', { title: t('منصة حرف التعليمية | تعليم الأطفال أونلاين من 4 إلى 12 سنة'), description: t('منصة حرف التعليمية تقدم تعليماً مباشراً للأطفال من عمر 4 إلى 12 سنة في الرياضيات واللغة العربية والإنجليزية والقرآن الكريم، مع متابعة الحضور والواجبات والتقدم الدراسي.') });
}

export default async function HomePage() {
  const [d, library, t, lang] = await Promise.all([getSite(), getSiteLibrary(), getT(), getLang()]);
  return (
    <>
      <section className="overflow-hidden bg-sun">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-[1.05fr_1fr] md:pb-24 md:pt-10">
          <div>
            <p className="font-display text-2xl font-bold text-ink">{t('نقطة واحدة تغيّر الحرف')}</p>
            <h1 className="mt-3 font-display text-[clamp(2.5rem,5.6vw,4.25rem)] font-extrabold leading-[1.15] text-ink text-balance">{t('تعليم مباشر أونلاين للأطفال من 4 إلى 12 سنة')}</h1>
            <p className="mt-6 max-w-lg text-xl leading-relaxed text-ink">{t('في منصة حرف التعليمية يتعلم طفلك الرياضيات والعربية والإنجليزية والقرآن الكريم مع معلم، وتتابع أنت حضوره وواجباته وعلاماته.')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/join" className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>
              <Link href="#grades" className="site-btn site-btn-lg bg-white text-ink hover:bg-brand-50">{t('شاهد مواد عمره')}</Link>
            </div>
          </div>
          <LetterPlay />
        </div>
      </section>

      <section id="about" className="scroll-mt-6">
        <div className="mx-auto grid max-w-6xl gap-12 px-5 py-20 md:grid-cols-[1fr_1.3fr] md:gap-16 md:py-28">
          <div>
            <h2 className="site-h2">{t('ما هي منصة حرف؟')}</h2>
            <p className="mt-6 text-lg leading-relaxed">{t('منصة تعليم عن بعد للأطفال، حصصها مباشرة وليست مسجلة. يلتقي الطفل معلمه في شعبة صغيرة صباحية أو مسائية، ويسأل ويجيب كما في الصف.')}</p>
            <p className="mt-4 text-lg leading-relaxed">{t('نستقبل الأطفال من 4 إلى 12 سنة. لأعمار 6 و7 و8 و9 أربعة صفوف في مرحلة بناء، ولبقية الأعمار تحدد الإدارة معك المستوى المناسب. تختار مادة واحدة أو أكثر.')}</p>
            <Link href="/about" className="mt-6 inline-block py-1 font-semibold text-brand-700 underline underline-offset-8">{t('اقرأ عنا أكثر')}</Link>
          </div>
          <div>
            <h3 className="font-display text-2xl font-bold">{t('المواد')}</h3>
            <ul className="mt-4 divide-y-2 divide-brand-100">
              {SUBJECT_KEYS.map((k) => <li key={k} className="py-4"><Link href={`/subjects/${k}`} className="font-display text-xl font-bold underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{SUBJECTS[k].name[lang]}</Link><p className="mt-2 leading-relaxed text-slate-600">{SUBJECTS[k].why[0][lang]}</p></li>)}
            </ul>
            <h3 className="mt-8 font-display text-2xl font-bold">{t('الصفوف بحسب العمر')}</h3>
            <ul className="mt-4 flex flex-wrap gap-3">{GRADES.map((g) => <li key={g.slug}><Link href={`/grades/${g.slug}`} className="site-btn bg-sun text-ink hover:bg-brand-100">{g.name[lang]} · {t('عمر {0}', g.age)}</Link></li>)}</ul>
          </div>
        </div>
      </section>

      <section id="follow" className="scroll-mt-6 bg-brand-700 text-white">
        <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
          <h2 className="site-h2 max-w-2xl">{t('يومه الدراسي، واضح لك في البيت')}</h2>
          <ol className="mt-14 grid gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
            {MOMENTS.map((m) => (
              <li key={m.title}>
                <span className={`grid h-16 w-16 place-items-center rounded-full ${m.tone}`}><m.icon className="h-7 w-7" /></span>
                <p className="mt-5 text-brand-100">{t(m.when)}</p>
                <h3 className="mt-1 font-display text-2xl font-bold leading-snug">{t(m.title)}</h3>
                <p className="mt-2 leading-relaxed text-brand-50">{t(m.text)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {!!d?.grades.length && (
        <section id="grades" className="scroll-mt-6">
          <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
            <h2 className="site-h2">{t('ماذا يدرس طفلك هذا العام؟')}</h2>
            <p className="mb-12 mt-4 max-w-xl text-lg text-slate-600">{t('اختر عمر طفلك لترى صفه وشعبه ومواده وعدد حصصها في الأسبوع، كما هي في الخطة الدراسية الآن.')}</p>
            <GradeExplorer grades={d.grades} />
          </div>
        </section>
      )}

      {d && <Pricing d={d} />}

      {!!library.length && <SiteLibrary items={library} />}

      {!!d?.news?.length && (
        <section id="news" className="scroll-mt-6">
          <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
            <h2 className="site-h2 mb-10">{t('إعلانات المنصة')}</h2>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.news.map((p, i) => <ProgramCard key={p.id} p={p} i={i} news />)}</div>
          </div>
        </section>
      )}

      {!!d?.programs.length && (
        <section className="bg-brand-50">
          <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
              <h2 className="site-h2">{t('دورات إلى جانب الدوام')}</h2>
              {d.programs.length > 3 && <Link href="/programs" className="font-semibold text-brand-700 underline underline-offset-8">{t('كل الدورات')}</Link>}
            </div>
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{d.programs.slice(0, 3).map((p, i) => <ProgramCard key={p.id} p={p} i={i} />)}</div>
          </div>
        </section>
      )}

      <section className="bg-mint text-ink">
        <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
          <h2 className="site-h2">{t('التسجيل في ثلاث خطوات')}</h2>
          <ol className="mt-12 grid gap-10 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-4">
                <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink font-display text-2xl font-extrabold text-white">{i + 1}</span>
                <div>
                  <h3 className="font-display text-2xl font-bold">{t(s.title)}</h3>
                  <p className="mt-1 leading-relaxed">{t(s.text)}</p>
                </div>
              </li>
            ))}
          </ol>
          <Link href="/join" className="site-btn site-btn-lg mt-12 bg-ink text-white hover:bg-brand-800">{t('ابدأ الطلب')}</Link>
        </div>
      </section>

      <section id="faq" className="scroll-mt-6">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-[1fr_1.6fr] md:py-28">
          <div>
            <h2 className="site-h2">{t('يسألنا الأهل')}</h2>
            <Link href="/faq" className="mt-6 inline-block py-1 font-semibold text-brand-700 underline underline-offset-8">{t('كل الأسئلة')}</Link>
          </div>
          <Questions items={FAQ.slice(1, 6)} />
        </div>
      </section>

      <section className="bg-sun text-ink">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-20 md:grid-cols-[1fr_auto] md:py-24">
          <div>
            <h2 className="site-h2 max-w-2xl">{t('هل أنت معلّم شغوف أو مدرّب خبير؟')} <span aria-hidden>🎓</span></h2>
            <p className="mt-5 max-w-xl text-lg leading-relaxed">{t('انضم إلى نخبة معلمي منصة حرف وشارك خبرتك مع الطلاب وأولياء الأمور في بيئة تعليمية رقمية احترافية ومرنة.')}</p>
            <Link href="/teach" className="site-btn site-btn-lg mt-8 bg-ink text-white hover:bg-brand-800">{t('قدّم طلب انضمام')}</Link>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/harf/nuqta.svg" alt="" loading="lazy" width={120} height={120} className="hidden h-56 w-56 md:block" />
        </div>
      </section>
    </>
  );
}
