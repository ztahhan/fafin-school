import { getT } from '@/lib/i18n-server';
import type { SiteData } from '@/lib/site';
import { whatsappHref } from './contacts';
import { PriceAsk } from './price-ask';

/** الأسعار لا تُعرض في الموقع ولا تصل إليه من الخادم: يختار الزائر المواد ويسأل عنها */
export async function Pricing({ d }: { d: SiteData }) {
  const t = await getT();
  return (
    <section id="prices" className="scroll-mt-6 bg-brand-50">
      <div className="mx-auto max-w-6xl px-5 py-20 md:py-28">
        <PriceAsk subjects={d.pricing.subjects} whatsapp={(await whatsappHref(d.school))?.split('?')[0]} email={d.school.email}>
          {(d.pricing.trial || d.pricing.siblings || d.pricing.offer) && (
            <ul className="mt-8 space-y-1.5 text-brand-50">
              {d.pricing.trial && <li>{t('الحصة الأولى تجريبية ومجانية')}</li>}
              {d.pricing.siblings && <li>{t('لديك أكثر من طفل؟ اسألنا عن خصم الإخوة')}</li>}
              {d.pricing.offer && <li>{t('لدينا عرض سارٍ الآن، اسألنا عنه')}</li>}
            </ul>
          )}
        </PriceAsk>
      </div>
    </section>
  );
}
