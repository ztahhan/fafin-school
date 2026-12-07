import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import { FeedbackProvider } from '@/components/feedback';
import './globals.css';

const font = IBM_Plex_Sans_Arabic({ subsets: ['arabic', 'latin'], weight: ['300', '400', '500', '600', '700'], variable: '--font-arabic', display: 'swap' });

export const metadata: Metadata = {
  title: 'مدرسة فافين — منصة الإدارة المدرسية',
  description: 'منصة متكاملة لإدارة مدرسة فافين: الإدارة والأساتذة وأولياء الأمور',
};
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#048442' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={font.variable}>
      <body className="font-sans">
        <FeedbackProvider>{children}</FeedbackProvider>
      </body>
    </html>
  );
}
