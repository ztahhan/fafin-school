import { Facebook, Instagram, LifeBuoy, Mail, MapPin, MessageCircle, Phone, Youtube } from 'lucide-react';
import { tr } from '@/lib/i18n';
import { getLang, getT } from '@/lib/i18n-server';
import { formatPhone } from '@/lib/phone';
import type { SiteData } from '@/lib/site';

type S = SiteData['school'] | undefined;
const TikTok = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}><path d="M16.6 5.8A4.3 4.3 0 0 1 15.5 3h-3.1v12.4a2.6 2.6 0 1 1-2.6-2.6c.27 0 .53.04.77.12V9.77a5.7 5.7 0 1 0 4.93 5.64V9.1a7.3 7.3 0 0 0 4.3 1.38V7.4a4.3 4.3 0 0 1-3.2-1.6z" /></svg>;

export async function whatsappHref(s: S) {
  const t = await getT(), wa = s?.whatsapp?.replace(/\D/g, '').replace(/^00/, '');
  return wa ? `https://wa.me/${wa}?text=${encodeURIComponent(t('مرحباً، أريد الاستفسار عن منصة حرف التعليمية'))}` : null;
}

/** وسائل التواصل كما هي في إعدادات المنصة */
export async function Contacts({ s, dark }: { s: S; dark?: boolean }) {
  const [t, lang, wa] = await Promise.all([getT(), getLang(), whatsappHref(s)]), tone = dark ? 'text-sun' : 'text-brand-700';
  const rows = [
    s?.phone && { icon: Phone, text: formatPhone(s.phone), href: `tel:${s.phone.replace(/[^\d+]/g, '')}`, ltr: true },
    wa && { icon: MessageCircle, text: t('واتساب'), href: wa, ltr: false },
    s?.email && { icon: Mail, text: s.email, href: `mailto:${s.email}`, ltr: true },
    s?.supportEmail && { icon: LifeBuoy, text: s.supportEmail, href: `mailto:${s.supportEmail}`, ltr: true },
  ].filter((x) => !!x);
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((c) => <a key={c.href} href={c.href} className="flex items-center gap-2 hover:underline"><c.icon className={`h-4 w-4 shrink-0 ${tone}`} /> <span dir={c.ltr ? 'ltr' : undefined}>{c.text}</span></a>)}
      {s?.address?.split('\n').map((a) => tr(a, lang)).filter((a) => a.trim()).map((a) => <p key={a} className="flex items-start gap-2"><MapPin className={`mt-1 h-4 w-4 shrink-0 ${tone}`} /> {a}</p>)}
    </div>
  );
}

export async function Social({ s, dark, labels }: { s: S; dark?: boolean; labels?: boolean }) {
  const t = await getT();
  const rows = [
    s?.facebookUrl && { icon: Facebook, label: t('صفحتنا على فيسبوك'), href: s.facebookUrl },
    s?.instagramUrl && { icon: Instagram, label: t('حسابنا على إنستغرام'), href: s.instagramUrl },
    s?.youtubeUrl && { icon: Youtube, label: t('قناتنا على يوتيوب'), href: s.youtubeUrl },
    s?.tiktokUrl && { icon: TikTok, label: t('حسابنا على تيك توك'), href: s.tiktokUrl },
  ].filter((x) => !!x);
  if (!rows.length) return null;
  return (
    <ul className={labels ? 'space-y-3' : 'flex gap-3'}>
      {rows.map((x) => (
        <li key={x.label}>
          <a href={x.href} target="_blank" rel="noopener noreferrer" aria-label={x.label} title={x.label} className={labels ? 'inline-flex items-center gap-3 text-lg font-medium hover:underline' : ''}>
            <span className={`grid h-11 w-11 place-items-center rounded-full ${dark ? 'bg-white/10 text-sun hover:bg-sun hover:text-ink' : 'bg-brand-50 text-brand-700 hover:bg-sun hover:text-ink'}`}><x.icon className="h-5 w-5" /></span>
            {labels && x.label}
          </a>
        </li>
      ))}
    </ul>
  );
}
