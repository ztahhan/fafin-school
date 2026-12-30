import { getT } from '@/lib/i18n-server';
import Link from 'next/link';
import { BookOpenCheck, ClipboardCheck, GraduationCap, MessagesSquare } from 'lucide-react';
import { GradeExplorer } from '@/components/site/grade-explorer';
import { LetterPlay } from '@/components/site/letter-play';
import { ProgramCard } from '@/components/site/program-card';
import { SiteLibrary } from '@/components/site/library';
import { Pricing } from '@/components/site/pricing';
import { getSite, getSiteLibrary } from '@/lib/site';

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

const FAQ = [
  { q: 'كيف تُعطى الحصص؟', a: 'حصص مباشرة عبر الإنترنت مع معلم، في شعبة صغيرة صباحية أو مسائية. تدخل إلى الحصة من حسابك في المنصة.' },
  { q: 'هل أستطيع اختيار مادة واحدة؟', a: 'نعم. اختر مادة أو أكثر، أو الباقة الكاملة. الأسعار الحالية في قسم الأسعار.' },
  { q: 'هل إرسال الطلب يعني أن طفلي قُبل؟', a: 'لا. الطلب يفتح التواصل مع الإدارة، والقبول يتم معها مباشرة.' },
  { q: 'لديّ أكثر من طفل في المنصة، هل أحتاج إلى أكثر من حساب؟', a: 'لا. تربط الإدارة أبناءك كلهم بحساب واحد، وتنتقل بينهم من داخله.' },
  { q: 'من يستطيع رؤية علامات طفلي؟', a: 'أنت ومعلمو طفلك والإدارة. حساب أي ولي أمر آخر لا يعرض إلا أبناءه.' },
  { q: 'نسيت كلمة المرور، ماذا أفعل؟', a: 'تواصل مع الإدارة لتعطيك كلمة مرور جديدة، وستختار غيرها عند أول دخول.' },
  { q: 'أنا معلم في المنصة، لماذا أربط حساب Google؟', a: 'لتُنشأ روابط Google Meet لحصصك وتتغير مع مواعيدها تلقائياً. تضيف المنصة أحداث حصصك إلى تقويمك وتعدّلها وتحذفها، ولا تقرأ أحداثك الأخرى. الربط اختياري، وتستطيع فصله متى شئت.' },
];

export default async function HomePage() {
  const [d, library, t] = await Promise.all([getSite(), getSiteLibrary(), getT()]);
  const ages = d?.grades.map((g) => g.age) ?? [];
  return (
    <>
      <section className="overflow-hidden bg-sun">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 pb-16 pt-6 md:grid-cols-[1.05fr_1fr] md:pb-24 md:pt-10">
          <div>
            <h1 className="font-display text-[clamp(3rem,7.5vw,5.75rem)] font-extrabold leading-[1.08] text-ink">{t('نقطة واحدة تغيّر الحرف')}</h1>
            <p className="mt-6 max-w-md text-xl leading-relaxed text-ink">{ages.length ? t('وانتباه صغير في وقته يغيّر يوم طفلك. في منصة حرف التعليمية نعلّم الأطفال من عمر {0} إلى {1} سنوات، ونتابع التفاصيل معك.', Math.min(...ages), Math.max(...ages)) : t('وانتباه صغير في وقته يغيّر يوم طفلك. في منصة حرف التعليمية نتابع التفاصيل معك.')}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/join" className="site-btn site-btn-lg bg-ink text-white hover:bg-brand-800">{t('سجّل طفلك')}</Link>
              <Link href="#grades" className="site-btn site-btn-lg bg-white text-ink hover:bg-brand-50">{t('شاهد مواد عمره')}</Link>
            </div>
          </div>
          <LetterPlay />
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

      {!!d?.pricing?.plans.length && <Pricing d={d.pricing} />}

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
          <h2 className="site-h2">{t('يسألنا الأهل')}</h2>
          <div className="divide-y-2 divide-brand-100">
            {FAQ.map((f) => (
              <details key={f.q} className="group py-5 first:pt-0">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-xl font-bold text-ink [&::-webkit-details-marker]:hidden">
                  {t(f.q)}
                  <span className="h-4 w-4 shrink-0 rounded-full bg-brand-200 transition group-open:scale-150 group-open:bg-dot" aria-hidden />
                </summary>
                <p className="mt-3 max-w-xl leading-relaxed text-slate-600">{t(f.a)}</p>
              </details>
            ))}
          </div>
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
          <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="hidden h-56 w-56 md:block" />
        </div>
      </section>
    </>
  );
}
