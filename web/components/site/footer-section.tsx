'use client';
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** قسم في تذييل الموقع يُفتح ويُغلق وحده. الروابط تبقى في الصفحة وهي مغلقة، فتصل إليها محركات البحث */
export function FooterSection({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false), id = useId();
  return (
    <section className={`rounded-2xl border transition-colors duration-300 ${open ? 'border-sun/60 bg-white/5' : 'border-white/15 hover:border-white/35'}`}>
      <h2>
        <button
          type="button"
          id={`${id}b`}
          aria-expanded={open}
          aria-controls={`${id}p`}
          onClick={() => setOpen(!open)}
          className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-start outline-offset-2 outline-sun transition-colors focus-visible:outline-2 ${open ? 'font-bold text-sun' : 'font-semibold text-white'}`}
        >
          <span aria-hidden className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition-colors duration-300 [&>svg]:h-[1.125rem] [&>svg]:w-[1.125rem] ${open ? 'bg-sun text-ink' : 'bg-white/10 text-sun'}`}>{icon}</span>
          <span className="flex-1">{title}</span>
          <ChevronDown aria-hidden className={`h-5 w-5 shrink-0 text-sun transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
        </button>
      </h2>
      {/* invisible يخرج الروابط المغلقة من تنقل لوحة المفاتيح وقارئ الشاشة */}
      <div id={`${id}p`} role="region" aria-labelledby={`${id}b`} className={`grid transition-[grid-template-rows,visibility] duration-300 ease-out motion-reduce:transition-none ${open ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="mx-4 border-t border-white/10 pb-4 pt-3">{children}</div>
        </div>
      </div>
    </section>
  );
}
