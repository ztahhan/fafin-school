import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { PageHead } from '@/components/site/parts';
import { getArticles } from '@/lib/articles';
import { getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';

type P = { searchParams: Promise<{ category?: string; tag?: string }> };
export async function generateMetadata({ searchParams }: P): Promise<Metadata> {
  const [t, a, sp] = await Promise.all([getT(), getArticles(), searchParams]);
  // صفحات التصفية والمدونة الفارغة لا تُفهرس
  return seo('/blog', { title: t('مدونة منصة حرف: أفكار للأهل في تعليم الأطفال'), description: t('مقالات عربية قصيرة للأهل عن القراءة والرياضيات والإنجليزية والقرآن، وعن مساعدة الطفل في البيت وفي الحصة الإلكترونية.'), index: !!a.length && !sp.category && !sp.tag });
}

export default async function BlogPage({ searchParams }: P) {
  const [t, all, sp] = await Promise.all([getT(), getArticles(), searchParams]);
  const list = all.filter((a) => (!sp.category || a.category === sp.category) && (!sp.tag || a.tags.includes(sp.tag))), cats = [...new Set(all.map((a) => a.category).filter((x): x is string => !!x))], picked = sp.category ?? sp.tag;
  return (
    <>
      <PageHead crumbs={[[t('المدونة'), '/blog']]} title={t('مدونة حرف')} intro={t('أفكار قصيرة يستطيع الأهل تجربتها في البيت اليوم.')} />
      <section className="mx-auto max-w-6xl px-5 py-16 md:py-20">
        {(cats.length > 1 || picked) && (
          <nav className="mb-12 flex flex-wrap gap-3" aria-label={t('أقسام المدونة')}>
            <Link href="/blog" aria-current={!picked ? 'page' : undefined} className={`site-btn ${!picked ? 'bg-brand-700 text-white' : 'bg-brand-50 text-ink hover:bg-brand-100'}`}>{t('كل المقالات')}</Link>
            {cats.map((c) => <Link key={c} href={`/blog?category=${encodeURIComponent(c)}`} aria-current={sp.category === c ? 'page' : undefined} className={`site-btn ${sp.category === c ? 'bg-brand-700 text-white' : 'bg-brand-50 text-ink hover:bg-brand-100'}`}>{c}</Link>)}
          </nav>
        )}
        {list.length ? (
          <ul className="grid gap-x-10 gap-y-14 md:grid-cols-2">
            {list.map((a) => (
              <li key={a.slug}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {a.coverUrl && <img src={a.coverUrl} alt={a.coverAlt ?? ''} loading="lazy" className="mb-5 aspect-[16/9] w-full rounded-3xl object-cover" />}
                {a.category && <p className="font-medium text-brand-700">{a.category}</p>}
                <h2 className="mt-1 font-display text-2xl font-bold leading-snug"><Link href={`/blog/${a.slug}`} className="underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{a.title}</Link></h2>
                <p className="mt-3 leading-relaxed text-slate-600">{a.excerpt}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="max-w-lg text-lg text-slate-600">{t('لا مقالات منشورة هنا بعد.')}</p>
        )}
      </section>
    </>
  );
}
