import { getLang, getT } from '@/lib/i18n-server';
import { LangProvider } from '@/lib/lang';
import type { Metadata, Viewport } from 'next';
import { Amiri, Baloo_Bhaijaan_2, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { SITE_URL } from '@/lib/seo';
import { FeedbackProvider } from '@/components/feedback';
import './globals.css';

// يُحمَّل مسبقاً الخط العربي وحده، واللاتيني حين تحتاجه الصفحة
const font = IBM_Plex_Sans_Arabic({ subsets: ['arabic'], weight: ['400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });
// خط العناوين المرح (الموقع وصفحة الدخول)
const display = Baloo_Bhaijaan_2({ subsets: ['arabic'], weight: ['700', '800'], variable: '--font-baloo', display: 'swap' });

// للشهادات الرسمية وحدها، فلا يُحمّل قبل الحاجة إليه
const serif = Amiri({ subsets: ['arabic', 'latin'], weight: ['400', '700'], variable: '--font-amiri', display: 'swap', preload: false });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const name = t('منصة حرف التعليمية');
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: name, template: `%s | ${name}` },
    description: t('منصة حرف التعليمية: حصص مباشرة للأطفال من 6 إلى 9 سنوات في الرياضيات والعربية والإنجليزية والقرآن الكريم، ومتابعة كاملة للأهل'),
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2B4BD8' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === 'en' ? 'ltr' : 'rtl'} className={`${font.variable} ${display.variable} ${serif.variable}`}>
      <body className="font-sans">
        <LangProvider lang={lang}>
          <FeedbackProvider>{children}</FeedbackProvider>
        </LangProvider>
      </body>
    </html>
  );
}
