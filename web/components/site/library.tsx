import { ExternalLink, Play } from 'lucide-react';
import { getT } from '@/lib/i18n-server';
import type { SiteLibraryItem } from '@/lib/site';

/** مواد اختارت الإدارة عرضها للزوار، تُفتح من مصدرها الرسمي */
export async function SiteLibrary({ items }: { items: SiteLibraryItem[] }) {
  const t = await getT();
  return (
    <section id="library" className="scroll-mt-6">
      <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <h2 className="site-h2">{t('من مكتبة حرف')}</h2>
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {items.slice(0, 6).map((i) => (
            <a key={i.id} href={i.url} target="_blank" rel="noopener noreferrer" className="group overflow-hidden rounded-[2rem] bg-brand-50">
              {i.thumbnailUrl ? (
                <span className="relative block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.thumbnailUrl} alt="" loading="lazy" className="aspect-video w-full object-cover" />
                  {i.type === 'VIDEO' && <span className="absolute inset-0 m-auto grid h-14 w-14 place-items-center rounded-full bg-white text-dot transition group-hover:scale-110"><Play className="h-7 w-7 fill-current" /></span>}
                </span>
              ) : <span className="grid aspect-video place-items-center bg-brand-100 text-brand-700"><ExternalLink className="h-10 w-10" /></span>}
              <span className="block p-5 font-display text-lg font-bold leading-snug text-ink" dir="auto">{i.title}</span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
