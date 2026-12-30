import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/** صفحات الدخول واللوحات يمنعها ترويس noindex، ولا تُحجب هنا حتى يستطيع محرك البحث أن يقرأ المنع */
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: ['/', '/api/public/'], disallow: ['/api/'] }], sitemap: `${SITE_URL}/sitemap.xml` };
}
