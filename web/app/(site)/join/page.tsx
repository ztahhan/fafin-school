import { getT } from '@/lib/i18n-server';
import type { Metadata } from 'next';
import { JoinForm } from '@/components/site/join-form';
import { getSite } from '@/lib/site';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t('طلب تسجيل'), description: t('أرسل طلب تسجيل طفلك في منصة حرف التعليمية') };
}

export default async function JoinPage({ searchParams }: { searchParams: Promise<{ grade?: string; program?: string; ref?: string; c?: string }> }) {
  const [d, sp, t] = await Promise.all([getSite(), searchParams, getT()]);
  return (
    <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[1fr_1.3fr] md:py-20">
      <div>
        <h1 className="site-h2">{t('سجّل طفلك في حرف')}</h1>
        <p className="mt-5 max-w-sm text-lg leading-relaxed text-slate-600">{t('اكتب بياناتك وسنتصل بك. يصل الطلب إلى الإدارة وحدها، ولا يُنشر منه شيء.')}</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/harf/nuqta.svg" alt="" width={120} height={120} className="mt-10 hidden h-44 w-44 md:block" />
      </div>
      <JoinForm grades={d?.grades ?? []} programs={d?.programs ?? []} trial={d?.pricing?.trial} grade={sp.grade} program={sp.program} referral={sp.ref} campaign={sp.c} />
    </div>
  );
}
