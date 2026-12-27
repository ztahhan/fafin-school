import type { Metadata, Viewport } from 'next';
import { Baloo_Bhaijaan_2, IBM_Plex_Sans_Arabic } from 'next/font/google';
import { FeedbackProvider } from '@/components/feedback';
import './globals.css';

const font = IBM_Plex_Sans_Arabic({ subsets: ['arabic', 'latin'], weight: ['300', '400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });
// خط العناوين المرح (الموقع وصفحة الدخول)
const display = Baloo_Bhaijaan_2({ subsets: ['arabic', 'latin'], weight: ['700', '800'], variable: '--font-baloo', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'مدرسة حرف', template: '%s | مدرسة حرف' },
  description: 'مدرسة حرف من الصف الأول حتى الثاني عشر: المواد، طلب التسجيل، ومتابعة الأبناء عبر المنصة',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#2B4BD8' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${font.variable} ${display.variable}`}>
      <body className="font-sans">
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
