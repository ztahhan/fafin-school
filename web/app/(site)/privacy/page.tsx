import type { Metadata } from 'next';
import { Legal } from '@/components/site/legal';
import { getLang } from '@/lib/i18n-server';
import { LEGAL } from '@/lib/legal';
import { BRAND, seo } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang(), d = LEGAL.privacy[lang];
  return seo('/privacy', { title: `${d.title} | ${BRAND[lang]}`, description: d.intro });
}
export default function PrivacyPage() { return <Legal doc="privacy" />; }
