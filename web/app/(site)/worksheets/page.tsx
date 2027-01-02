import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { JoinBand, PageHead } from '@/components/site/parts';
import { Share } from '@/components/site/share';
import { getLang, getT } from '@/lib/i18n-server';
import { abs, seo } from '@/lib/seo';
import { siteHref } from '@/lib/site-paths';
import { file, ITEMS, SHEET_KEYS, SHEETS } from '@/lib/worksheets';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/worksheets', { title: t('أوراق عمل مجانية للأطفال للطباعة PDF: حروف وأرقام وتلوين | منصة حرف'), description: t('أوراق عمل مجانية جاهزة للطباعة: الحروف العربية والإنجليزية، والأرقام، وجدول الضرب، والتلوين. حمّلها بلا تسجيل واستعملها في البيت أو الصف.'), image: '/brand/harf/og/worksheets.jpg' });
}

/** ورقة تمثل كل مجموعة */
const FACE = { letters: 'baa', 'english-letters': 'a', numbers: '3', 'times-tables': 'chart', coloring: 'nuqta' };
export default async function WorksheetsPage() {
  const [lang, t] = await Promise.all([getLang(), getT()]), total = SHEET_KEYS.reduce((n, k) => n + ITEMS[k].length, 0);
  return (
    <>
      <PageHead crumbs={[[t('أوراق عمل'), '/worksheets']]} title={t('أوراق عمل مجانية، اطبعها وابدأ')} intro={t('{0} ورقة للحروف العربية والإنجليزية والأرقام وجدول الضرب والتلوين. حمّلها بلا تسجيل ولا مقابل.', total)} />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-24">
        <ul className="grid gap-x-10 gap-y-16 md:grid-cols-2">
          {SHEET_KEYS.map((k) => (
            <li key={k} className="grid grid-cols-[8.5rem_1fr] items-start gap-6 sm:grid-cols-[11rem_1fr]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <Link href={`/worksheets/${k}`} tabIndex={-1} aria-hidden><img src={file(k, FACE[k], 'webp')} alt="" width={480} height={678} className="w-full rounded-xl ring-1 ring-ink/15 transition hover:ring-ink/40" /></Link>
              <div>
                <h2 className="font-display text-2xl font-bold leading-snug"><Link href={`/worksheets/${k}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{SHEETS[k].name[lang]}</Link></h2>
                <p className="mt-3 font-medium text-brand-700">{ITEMS[k].length > 10 ? t('{0} ورقة', ITEMS[k].length) : t('{0} أوراق', ITEMS[k].length)} · {SHEETS[k].age[lang]}</p>
                <p className="mt-3 leading-relaxed text-slate-600">{SHEETS[k].intro[lang]}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-16 border-t-2 border-brand-50 pt-8"><Share url={abs(siteHref(lang, '/worksheets'))} title={t('أوراق عمل مجانية للأطفال من منصة حرف')} /></div>
      </section>
      <section className="bg-brand-50">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-2 md:py-20">
          <div><h2 className="font-display text-3xl font-extrabold">{t('هل أستطيع استعمالها في الصف؟')}</h2><p className="mt-4 text-lg leading-relaxed text-slate-600">{t('نعم. اطبعها لطفلك أو لطلابك ووزعها مجاناً كما هي. نطلب فقط ألا تُباع وألا يُحذف منها اسم المنصة.')}</p></div>
          <div><h2 className="font-display text-3xl font-extrabold">{t('كيف أطبعها؟')}</h2><p className="mt-4 text-lg leading-relaxed text-slate-600">{t('افتح الملف واختر ورق A4 بالحجم الفعلي. تكفي طابعة بالأبيض والأسود، فالألوان يضعها الطفل.')}</p></div>
        </div>
      </section>
      <JoinBand title={t('بعد الورقة، حصة مع معلم')} text={t('رياضيات وعربية وإنجليزية وقرآن كريم في حصص مباشرة لأطفال من 4 إلى 12 سنة.')} />
    </>
  );
}
