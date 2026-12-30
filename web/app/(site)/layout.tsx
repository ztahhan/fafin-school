import { tr } from '@/lib/i18n';
import { getLang, getT } from '@/lib/i18n-server';
import Link from 'next/link';
import { formatPhone } from '@/lib/phone';
import { Facebook, Instagram, LifeBuoy, Mail, MapPin, MessageCircle, Phone, Youtube } from 'lucide-react';
import { SiteHeader } from '@/components/site/header';
import { SiteFooter } from '@/components/site-footer';
import { getSite } from '@/lib/site';

export const dynamic = 'force-dynamic';

const TikTok = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}><path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.27 0 .53.04.77.12V9.77a5.7 5.7 0 1 0 4.93 5.64V9.1a7.3 7.3 0 0 0 4.3 1.38V7.4a4.3 4.3 0 0 1-3.2-1.6z" /></svg>;

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [d, t, lang] = await Promise.all([getSite(), getT(), getLang()]);
  const s = d?.school;
  const wa = s?.whatsapp?.replace(/\D/g, '').replace(/^00/, '');
  const waHref = wa && `https://wa.me/${wa}?text=${encodeURIComponent(t('مرحباً، أريد الاستفسار عن منصة حرف التعليمية'))}`;
  const contacts = [
    s?.phone && { icon: Phone, text: formatPhone(s.phone), href: `tel:${s.phone.replace(/[^\d+]/g, '')}`, ltr: true },
    waHref && { icon: MessageCircle, text: t('واتساب'), href: waHref, ltr: false },
    s?.email && { icon: Mail, text: s.email, href: `mailto:${s.email}`, ltr: true },
    s?.supportEmail && { icon: LifeBuoy, text: s.supportEmail, href: `mailto:${s.supportEmail}`, ltr: true },
  ].filter((x) => !!x);
  const social = [
    s?.facebookUrl && { icon: Facebook, label: t('صفحتنا على فيسبوك'), href: s.facebookUrl },
    s?.instagramUrl && { icon: Instagram, label: t('حسابنا على إنستغرام'), href: s.instagramUrl },
    s?.youtubeUrl && { icon: Youtube, label: t('قناتنا على يوتيوب'), href: s.youtubeUrl },
    s?.tiktokUrl && { icon: TikTok, label: t('حسابنا على تيك توك'), href: s.tiktokUrl },
  ].filter((x) => !!x);
  return (
    <div className="flex min-h-screen flex-col bg-white text-ink">
      <SiteHeader hasPrograms={!!d?.programs.length} hasPrices={!!d?.pricing?.plans.length} />
      <main className="flex-1">{children}</main>
      <SiteFooter dark className={`bg-ink text-white ${waHref ? 'pb-20 sm:pb-0' : ''}`}>
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 sm:grid-cols-[1.3fr_1fr_1fr]">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/harf/logo-white.svg" alt={t('منصة حرف التعليمية')} width={640} height={366} className="h-20 w-auto" />
            <p className="mt-4 text-slate-300">{lang === 'ar' && s?.slogan ? s.slogan : t('حرف... لكل طفل موهبة تستحق أن تنمو')}</p>
            {lang === 'ar' && <p lang="en" className="mt-2 text-sm text-slate-300">Harf Learning Platform</p>}
            {social.length > 0 && (
              <div className="mt-5 flex gap-3">
                {social.map((x) => (
                  <a key={x.label} href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label} title={x.label} className="grid h-11 w-11 place-items-center rounded-full bg-white/10 text-sun hover:bg-sun hover:text-ink">
                    <x.icon className="h-5 w-5" />
                  </a>
                ))}
              </div>
            )}
          </div>
          <nav className="flex flex-col gap-2.5" aria-label={t('روابط الموقع')}>
            <Link href="/#grades" className="hover:underline">{t('الصفوف والمواد')}</Link>
            <Link href="/join" className="hover:underline">{t('طلب تسجيل')}</Link>
            <Link href="/teach" className="hover:underline">{t('انضم كمعلم')}</Link>
            <Link href="/login" className="hover:underline">{t('دخول المنصة')}</Link>
            <Link href="/verify" className="hover:underline">{t('التحقق من شهادة')}</Link>
            <Link href="/privacy" className="hover:underline">{t('سياسة الخصوصية')}</Link>
            <Link href="/terms" className="hover:underline">{t('شروط الاستخدام')}</Link>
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
      </SiteFooter>
      {waHref && (
        <a href={waHref} target="_blank" rel="noopener noreferrer" className="site-btn fixed bottom-5 end-5 z-30 gap-2 bg-[#25D366] text-ink shadow-lg hover:bg-[#1fc05b]">
          <MessageCircle className="h-5 w-5" /> {t('واتساب')}
        </a>
      )}
    </div>
  );
}
