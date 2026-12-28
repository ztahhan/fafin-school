import type { Metadata } from 'next';
import { Legal } from '@/components/site/legal';
import { getLang } from '@/lib/i18n-server';
import { LEGAL } from '@/lib/legal';

export const generateMetadata = async (): Promise<Metadata> => ({ title: LEGAL.terms[await getLang()].title });
export default function TermsPage() { return <Legal doc="terms" />; }
