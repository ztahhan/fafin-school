import type { Metadata } from 'next';
import { Legal } from '@/components/site/legal';
import { getLang } from '@/lib/i18n-server';
import { LEGAL } from '@/lib/legal';

export const generateMetadata = async (): Promise<Metadata> => ({ title: LEGAL.deletion[await getLang()].title });
export default function DeleteAccountPage() { return <Legal doc="deletion" />; }
