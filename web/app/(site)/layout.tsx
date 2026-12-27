import { tr } from '@/lib/i18n';
import { getLang, getT } from '@/lib/i18n-server';
import Link from 'next/link';
import { formatPhone } from '@/lib/phone';
import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { SiteHeader } from '@/components/site/header';
import { FooterVerse } from '@/components/site-footer';
import { getSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [d, t, lang] = await Promise.all([getSite(), getT(), getLang()]);
  const s = d?.school;
  const wa = s?.whatsapp?.replace(/\D/g, '').replace(/^00/, '');
  const waHref = wa && `https://wa.me/${wa}?text=${encodeURIComponent(t('مرحباً، أريد الاستفسار عن منصة حرف التعليمية'))}`;
  const contacts = [
    s?.phone && { icon: Phone, text: formatPhone(s.phone), href: `tel:${s.phone.replace(/[^\d+]/g, '')}`, ltr: true },
    waHref && { icon: MessageCircle, text: t('واتساب'), href: waHref, ltr: false },
    s?.email && { icon: Mail, text: s.email, href: `mailto:${s.email}`, ltr: true },
  ].filter((x) => !!x);
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <SiteHeader hasPrograms={!!d?.programs.length} />
      <main className="flex-1">{children}</main>
      <footer className="bg-ink text-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/harf/logo-white.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} className="h-20 w-auto" />
            <p className="mt-4 text-slate-300">{t('نقطة واحدة تغيّر الحرف.')}</p>
          </div>
          <nav className="flex flex-col gap-2.5" aria-label={t('روابط الموقع')}>
            <Link href="/#grades" className="hover:underline">{t('الصفوف والمواد')}</Link>
            <Link href="/join" className="hover:underline">{t('طلب تسجيل')}</Link>
            <Link href="/teach" className="hover:underline">{t('انضم كمعلم')}</Link>
            <Link href="/login" className="hover:underline">{t('دخول المنصة')}</Link>
          </nav>
          <div className="flex flex-col gap-2.5">
            {contacts.map((c) => (
              <a key={c.href} href={c.href} className="flex items-center gap-2 hover:underline"><c.icon className="h-4 w-4 text-sun" /> <span dir={c.ltr ? 'ltr' : undefined}>{c.text}</span></a>
            ))}
            {s?.address?.split('\n').map((a) => tr(a, lang)).filter((a) => a.trim()).map((a) => (
              <p key={a} className="flex items-start gap-2"><MapPin className="mt-1 h-4 w-4 shrink-0 text-sun" /> {a}</p>
            ))}
          </div>
        </div>
        <FooterVerse className="border-t border-white/10 px-5 py-5 text-center text-white" />
      </footer>
      {waHref && (
        <a href={waHref} target="_blank" rel="noopener noreferrer" className="site-btn fixed bottom-5 end-5 z-30 gap-2 bg-[#25D366] text-ink shadow-lg hover:bg-[#1fc05b]">
          <MessageCircle className="h-5 w-5" /> {t('واتساب')}
        </a>
      )}
    </div>
  );
}
