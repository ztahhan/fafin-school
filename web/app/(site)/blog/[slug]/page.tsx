import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArticleBody } from '@/components/site/article-body';
import { Social } from '@/components/site/contacts';
import Link from '@/components/site/link';
import { Crumbs, JoinBand, JsonLd } from '@/components/site/parts';
import { Share } from '@/components/site/share';
import { getArticle, getArticles } from '@/lib/articles';
import { getT } from '@/lib/i18n-server';
import { abs, ORG_ID, seo } from '@/lib/seo';
import { getSite } from '@/lib/site';

type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> {
  const { slug } = await params, a = await getArticle(slug);
  if (!a) notFound();
  return seo(`/blog/${slug}`, { title: a.seoTitle || `${a.title} | منصة حرف`, description: a.seoDescription || a.excerpt, image: a.coverUrl, article: { publishedTime: a.publishAt, modifiedTime: a.updatedAt, authors: [a.author], tags: a.tags } });
}

export default async function ArticlePage({ params }: P) {
  const { slug } = await params, [a, all, d, t] = await Promise.all([getArticle(slug), getArticles(), getSite(), getT()]);
  if (!a) notFound();
  const more = all.filter((x) => x.slug !== slug).sort((x, y) => Number(y.category === a.category) - Number(x.category === a.category)).slice(0, 3);
  return (
    <>
      {/* الكاتب جهة أو شخص بحسب ما كُتب في المقال */}
      <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Article', headline: a.title.slice(0, 110), description: a.seoDescription || a.excerpt, image: abs(a.coverUrl ?? '/brand/harf/og.png'), datePublished: a.publishAt, dateModified: a.updatedAt > a.publishAt ? a.updatedAt : a.publishAt, inLanguage: 'ar', author: /حرف/.test(a.author) ? { '@id': ORG_ID, '@type': 'Organization', name: a.author, url: abs('/about') } : { '@type': 'Person', name: a.author }, publisher: { '@id': ORG_ID }, mainEntityOfPage: abs(`/blog/${slug}`) }} />
      <article className="mx-auto max-w-3xl px-5 pb-16 pt-6 md:pb-24 md:pt-8">
        <Crumbs items={[[t('المدونة'), '/blog'], [a.title, `/blog/${slug}`]]} />
        <h1 className="mt-8 font-display text-[clamp(2rem,4.5vw,3.25rem)] font-extrabold leading-tight">{a.title}</h1>
        <p className="mt-5 text-xl leading-relaxed text-slate-600">{a.excerpt}</p>
        <p className="mt-5 text-slate-600">{a.author} · <time dateTime={a.publishAt}>{new Intl.DateTimeFormat('ar-SY-u-nu-latn', { dateStyle: 'long', timeZone: 'Asia/Damascus' }).format(new Date(a.publishAt))}</time></p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {a.coverUrl && <img src={a.coverUrl} alt={a.coverAlt ?? ''} fetchPriority="high" className="mt-8 aspect-[16/9] w-full rounded-3xl object-cover" />}
        <div className="mt-10"><ArticleBody text={a.body} /></div>
        {!!a.tags.length && <ul className="mt-12 flex flex-wrap gap-2" aria-label={t('الوسوم')}>{a.tags.map((x) => <li key={x}><Link href={`/blog?tag=${encodeURIComponent(x)}`} rel="nofollow" className="inline-block rounded-full bg-brand-50 px-4 py-2 text-sm font-medium hover:bg-brand-100">{x}</Link></li>)}</ul>}
        <div className="mt-10 border-t-2 border-brand-50 pt-8"><Share url={abs(`/blog/${slug}`)} title={a.title} label={t('أفادك المقال؟ شاركه')} /></div>
        <div className="mt-8 flex flex-wrap items-center gap-4"><p className="font-medium">{t('تابعنا')}</p><Social s={d?.school} /></div>
      </article>
      {!!more.length && (
        <section className="bg-brand-50">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="font-display text-3xl font-extrabold">{t('اقرأ أيضاً')}</h2>
            <ul className="mt-8 grid gap-8 md:grid-cols-3">{more.map((x) => <li key={x.slug}><Link href={`/blog/${x.slug}`} className="font-display text-xl font-bold leading-snug underline decoration-brand-300 underline-offset-8 hover:decoration-ink">{x.title}</Link><p className="mt-3 text-slate-600">{x.excerpt}</p></li>)}</ul>
          </div>
        </section>
      )}
      <JoinBand title={t('دروس مباشرة لطفلك من 6 إلى 9 سنوات')} text={t('رياضيات وعربية وإنجليزية وقرآن كريم مع معلم، ومتابعة لك بعد كل حصة.')} />
    </>
  );
}
