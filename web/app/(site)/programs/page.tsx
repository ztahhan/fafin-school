import { getT } from '@/lib/i18n-server';
import type { Metadata } from 'next';
import Link from '@/components/site/link';
import { ProgramCard } from '@/components/site/program-card';
import { seo } from '@/lib/seo';
import { getSite } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  // صفحة بلا دورات لا تفيد من يبحث
  return seo('/programs', { title: `${t('الدورات')} | ${t('منصة حرف التعليمية')}`, description: t('الدورات المتاحة حالياً للأطفال في منصة حرف التعليمية إلى جانب الدروس الأسبوعية: الموعد والفئة العمرية وطلب التسجيل.'), index: !!(await getSite())?.programs.length });
}

export default async function ProgramsPage() {
  const t = await getT();
  const programs = (await getSite())?.programs ?? [];
  return (
    <div className="mx-auto max-w-6xl px-5 py-14 md:py-20">
      <h1 className="site-h2">{t('الدورات')}</h1>
      {programs.length ? (
        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">{programs.map((p, i) => <ProgramCard key={p.id} p={p} i={i} />)}</div>
      ) : (
        <div className="mt-6 max-w-lg text-lg text-slate-600">
          <p>{t('لا توجد دورات معلنة الآن. اترك رقمك ونخبرك حين نفتح التسجيل.')}</p>
          <Link href="/join" className="site-btn mt-6 bg-brand-700 text-white hover:bg-brand-800">{t('اترك رقمك')}</Link>
        </div>
      )}
    </div>
  );
}
