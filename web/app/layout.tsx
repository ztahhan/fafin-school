import { getLang, getT } from '@/lib/i18n-server';
import { LangProvider } from '@/lib/lang';
import type { Metadata, Viewport } from 'next';
import { Baloo_Bhaijaan_2, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { FeedbackProvider } from '@/components/feedback';
import './globals.css';

const font = IBM_Plex_Sans_Arabic({ subsets: ['arabic', 'latin'], weight: ['300', '400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });
// خط العناوين المرح (الموقع وصفحة الدخول)
const display = Baloo_Bhaijaan_2({ subsets: ['arabic', 'latin'], weight: ['700', '800'], variable: '--font-baloo', display: 'swap' });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  const name = t('منصة حرف التعليمية');
  return {
    title: { default: name, template: `%s | ${name}` },
    description: t('منصة حرف التعليمية من الصف الأول حتى الثاني عشر: المواد، طلب التسجيل، ومتابعة الأبناء'),
  };
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2B4BD8' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === 'en' ? 'ltr' : 'rtl'} className={`${font.variable} ${display.variable}`}>
      <body className="font-sans">
        <LangProvider lang={lang}>
          <FeedbackProvider>{children}</FeedbackProvider>
        </LangProvider>
      </body>
    </html>
  );
}
