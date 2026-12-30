import { Facebook, Instagram, LifeBuoy, Mail, MapPin, MessageCircle, Phone, Youtube, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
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

/** وسائل التواصل كما هي في إعدادات المنصة. cards لتذييل الموقع: أيقونة وعنوان لكل معلومة */
export async function Contacts({ s, cards }: { s: S; cards?: boolean }) {
  const [t, lang, wa] = await Promise.all([getT(), getLang(), whatsappHref(s)]);
  const rows = [
    s?.phone && { icon: Phone, label: t('الهاتف'), text: formatPhone(s.phone), href: `tel:${s.phone.replace(/[^\d+]/g, '')}`, ltr: true },
    wa && { icon: MessageCircle, label: t('واتساب'), text: cards ? formatPhone(s!.whatsapp!) : t('واتساب'), href: wa, ltr: !!cards },
    s?.email && { icon: Mail, label: t('البريد الإلكتروني'), text: s.email, href: `mailto:${s.email}`, ltr: true },
    s?.supportEmail && { icon: LifeBuoy, label: t('الدعم الفني'), text: s.supportEmail, href: `mailto:${s.supportEmail}`, ltr: true },
  ].filter((x) => !!x);
  const places = s?.address?.split('\n').map((a) => tr(a, lang)).filter((a) => a.trim()) ?? [];
  if (cards) return (
    <ul className="space-y-3">
      {rows.map((c) => (
        <Row key={c.href} icon={c.icon} label={c.label}><a href={c.href} className="inline-block break-words py-0.5 hover:text-sun hover:underline"><bdi dir="ltr">{c.text}</bdi></a></Row>
      ))}
      {!!places.length && <Row icon={MapPin} label={t('العنوان')}>{places.map((a) => <span key={a} className="block">{a}</span>)}</Row>}
    </ul>
  );
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((c) => <a key={c.href} href={c.href} className="flex items-center gap-2 hover:underline"><c.icon className="h-4 w-4 shrink-0 text-brand-700" /> <span dir={c.ltr ? 'ltr' : undefined}>{c.text}</span></a>)}
      {places.map((a) => <p key={a} className="flex items-start gap-2"><MapPin className="mt-1 h-4 w-4 shrink-0 text-brand-700" /> {a}</p>)}
    </div>
  );
}

const Row = ({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) => (
  <li className="flex items-start gap-3">
    <span aria-hidden className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10 text-sun"><Icon className="h-4 w-4" /></span>
    <div className="min-w-0"><span className="block text-xs text-slate-300">{label}</span>{children}</div>
  </li>
);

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
