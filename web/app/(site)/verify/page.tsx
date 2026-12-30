import type { Metadata } from 'next';
import { getT } from '@/lib/i18n-server';
import { seo } from '@/lib/seo';
import { VerifyForm } from './form';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return seo('/verify', { title: `${t('التحقق من شهادة')} | ${t('منصة حرف التعليمية')}`, description: t('اكتب رقم الشهادة الصادرة عن منصة حرف التعليمية لتتأكد من صحتها.') });
}
export default async function VerifyPage() {
  const t = await getT();
  return <div className="mx-auto max-w-6xl px-5 py-14 md:py-20"><h1 className="site-h2">{t('التحقق من شهادة')}</h1><p className="mt-5 max-w-xl text-lg text-slate-600">{t('اكتب الرقم المطبوع أسفل الشهادة، أو امسح الرمز الذي عليها.')}</p><VerifyForm /></div>;
}
