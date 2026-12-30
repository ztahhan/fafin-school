import { getT } from '@/lib/i18n-server';
import Link from '@/components/site/link';
import { CalendarDays, Users } from 'lucide-react';
import type { SiteProgram } from '@/lib/site';

const TONES = ['bg-sun text-ink', 'bg-brand-700 text-white', 'bg-mint text-ink'];

export async function ProgramCard({ p, i, news }: { p: SiteProgram; i: number; news?: boolean }) {
  const t = await getT();
  return (
    <article className={`flex flex-col rounded-[2rem] p-7 ${TONES[i % TONES.length]}`}>
      <h3 className="font-display text-2xl font-extrabold leading-snug">{p.title}</h3>
      <p className="mt-3 flex-1 whitespace-pre-line leading-relaxed">{p.summary}</p>
      <div className="mt-5 space-y-1.5 text-sm font-medium">
        {p.audience && <p className="flex items-center gap-2"><Users className="h-4 w-4" /> {p.audience}</p>}
        {p.schedule && <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4" /> {p.schedule}</p>}
      </div>
      {!news && <Link href={`/join?program=${p.id}`} className="site-btn mt-6 self-start bg-white text-ink hover:bg-brand-50">{t('سجّل في الدورة')}</Link>}
    </article>
  );
}
