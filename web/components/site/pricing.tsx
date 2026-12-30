import { CalendarClock, Check, Gift, Users } from 'lucide-react';
import Link from '@/components/site/link';
import type { T } from '@/lib/i18n';
import { tr } from '@/lib/i18n';
import { getLang, getT } from '@/lib/i18n-server';
import { planSpan } from '@/lib/plans';
import type { SiteOffer, SitePlan, SitePricing } from '@/lib/site';

const price = (minor: number, currency: string) => { const n = (minor / 100).toFixed(2).replace(/\.00$/, ''); return currency === 'USD' ? `$${n}` : `${n} ${currency}`; };
const per = (p: SitePlan, t: T) => (p.period === 'YEAR' ? t('في السنة') : p.weeks && p.period !== 'MONTH' ? (p.weeks === 1 ? t('في الأسبوع') : t('كل {0}', planSpan(p, 1, t))) : (p.weeks ? p.weeks / 4 : p.months) === 1 ? t('في الشهر') : t('كل {0}', planSpan(p, 1, t)));
const day = (v: string, lang: string) => new Date(v).toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-SY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** الأسعار والعروض كما ضبطتها الإدارة. العرض المنتهي أو المتوقف لا يصل من الخادم أصلاً */
export async function Pricing({ d }: { d: SitePricing }) {
  const [t, lang] = await Promise.all([getT(), getLang()]);
  const single = d.plans.filter((p) => p.subjects.length === 1), main = d.plans.filter((p) => p.subjects.length !== 1);
  /** ما توفره الباقة مقارنة بموادها منفردة في المدة نفسها، إن كانت كلها معلنة */
  const saving = (p: SitePlan) => {
    // سعر المادة لمدة الباقة نفسها. سعر السنة لا يُقارن به سعر الأسبوع
    const rate = (x: SitePlan) => (x.weeks && p.weeks ? p.weeks % x.weeks ? 0 : (x.priceMinor / x.weeks) * p.weeks : x.weeks === p.weeks && x.months === p.months ? x.priceMinor : 0);
    const parts = p.subjects.map((s) => Math.round(Math.min(...single.filter((x) => x.subjects[0] === s).map(rate).filter(Boolean))));
    const sum = parts.length && parts.every(Number.isFinite) ? parts.reduce((a, x) => a + x, 0) : 0;
    return sum > p.priceMinor ? { sum, percent: Math.round(((sum - p.priceMinor) / sum) * 100) } : null;
  };
  const note = (p: SitePlan) => (lang === 'en' ? (p.noteEn ?? (p.note && tr(p.note, lang))) : p.note);
  const amount = (o: SiteOffer) => (o.percent ? `${o.percent}%` : o.amountMinor ? price(o.amountMinor, d.currency) : '');
  return (
    <section id="prices" className="scroll-mt-6 bg-brand-50">
      <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <h2 className="site-h2">{t('سعر واضح، تختار منه ما يحتاجه طفلك')}</h2>
        {d.trial && <p className="mt-5 inline-flex items-center gap-2 rounded-full bg-mint px-5 py-2.5 font-bold text-ink"><Gift className="h-5 w-5" /> {t('الحصة الأولى تجريبية ومجانية')}</p>}
        <div className="mt-10 grid gap-5 lg:grid-cols-[1.1fr_1fr]">
          {main.map((p) => {
            const s = saving(p);
            return (
              <article key={p.id} className="flex flex-col rounded-[2rem] bg-brand-700 p-8 text-white">
                {note(p) && <p className="mb-4 self-start rounded-full bg-sun px-4 py-1.5 font-bold text-ink">{note(p)}</p>}
                <h3 className="font-display text-3xl font-extrabold">{tr(p.name, lang)}</h3>
                {p.description && <p className="mt-2 text-brand-50">{tr(p.description, lang)}</p>}
                <p className="mt-6 flex flex-wrap items-baseline gap-x-3"><bdi className="font-display text-6xl font-extrabold tabular">{price(p.priceMinor, d.currency)}</bdi> <span className="text-lg">{per(p, t)}</span></p>
                {s && !p.note && <p className="mt-3 self-start rounded-full bg-sun px-4 py-1.5 font-bold text-ink">{t('توفّر {0}% بدل {1}', s.percent, price(s.sum, d.currency))}</p>}
                {!!p.subjects.length && <ul className="mt-6 grid grid-cols-2 gap-2">{p.subjects.map((x) => <li key={x} className="flex items-center gap-2"><Check className="h-5 w-5 shrink-0 text-sun" /> {tr(x, lang)}</li>)}</ul>}
                <Link href="/join" className="site-btn site-btn-lg mt-8 self-start bg-white text-ink hover:bg-brand-50">{t('سجّل طفلك')}</Link>
              </article>
            );
          })}
          {!!single.length && (
            <article className={`rounded-[2rem] bg-white p-8 ${main.length % 2 ? '' : 'lg:col-span-2'}`}>
              <h3 className="font-display text-3xl font-extrabold">{t('مادة واحدة أو أكثر')}</h3>
              <ul className="mt-6 divide-y-2 divide-brand-50">{single.map((p) => <li key={p.id} className="flex items-baseline justify-between gap-4 py-3.5 text-lg"><span className="font-medium">{tr(p.subjects[0], lang)}{note(p) && <span className="ms-2 inline-block rounded-full bg-sun px-3 py-0.5 text-sm font-bold text-ink">{note(p)}</span>}</span><span className="text-slate-600"><bdi className="font-display text-2xl font-extrabold text-ink tabular">{price(p.priceMinor, d.currency)}</bdi> {per(p, t)}</span></li>)}</ul>
            </article>
          )}
        </div>
        {!!d.offers.length && (
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-4" aria-label={t('العروض')}>
            {d.offers.map((o) => {
              const Icon = o.kind === 'SIBLING' ? Users : CalendarClock, text = lang === 'en' ? (o.descriptionEn ?? '') : (o.description ?? '');
              return (
                <li key={o.id} className="rounded-[2rem] bg-white p-6">
                  <Icon className="h-6 w-6 text-dot" />
                  <p className="mt-3 font-display text-4xl font-extrabold text-ink"><bdi>{amount(o)}</bdi></p>
                  <p className="mt-1 font-bold">{lang === 'en' ? (o.nameEn ?? tr(o.name, lang)) : o.name}</p>
                  {text && <p className="mt-1 text-sm text-slate-600">{text}</p>}
                  {o.startsOn && o.upcoming ? <p className="mt-2 text-sm font-medium text-brand-800">{t('يبدأ في {0}', day(o.startsOn, lang))}</p> : o.endsOn && <p className="mt-2 text-sm font-medium text-brand-800">{t('حتى {0}', day(o.endsOn, lang))}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
