import type { NextConfig } from 'next';

const API_URL = process.env.API_URL || 'http://localhost:4000';

// نطاقات Google لقياس زيارات الموقع العام بعد موافقة الزائر (components/site/measure)
// Next يضع نصوصاً برمجية داخل الصفحة، فيلزم 'unsafe-inline'. ما عدا ذلك لا يُحمَّل شيء من خارج الموقع إلا فيديو الدروس (https)
const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com${process.env.NODE_ENV === 'production' ? '' : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  // صور أغلفة فيديوهات يوتيوب الرسمية ومشغّله داخل المكتبة
  "img-src 'self' data: blob: https://i.ytimg.com https://www.googletagmanager.com https://*.google-analytics.com",
  'frame-src https://www.youtube-nocookie.com',
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  `connect-src 'self' https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com${process.env.NODE_ENV === 'production' ? '' : ' ws:'}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const nextConfig: NextConfig = {
  // الواجهة والخادم على نفس النطاق عبر وكيل /api، ما يسمح بملفات تعريف ارتباط httpOnly آمنة
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'Content-Security-Policy', value: CSP },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          // الميكروفون لتسجيل التلاوة فقط
          { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), payment=(), microphone=(self)' },
        ],
      },
    ];
  },
};

export default nextConfig;
