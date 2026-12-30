import type { Metadata } from 'next';
import { Legal } from '@/components/site/legal';
import { getLang } from '@/lib/i18n-server';
import { LEGAL } from '@/lib/legal';
import { BRAND, seo } from '@/lib/seo';

export async function generateMetadata(): Promise<Metadata> {
  const lang = await getLang(), d = LEGAL.deletion[lang];
  return seo('/delete-account', { title: `${d.title} | ${BRAND[lang]}`, description: d.intro });
}
export default function DeleteAccountPage() { return <Legal doc="deletion" />; }
