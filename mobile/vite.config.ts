import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// أثناء التطوير في المتصفح: /api يُمرَّر إلى خادم API المحلي (لا حاجة لـ CORS)
export default defineConfig({
  plugins: [react()],
  base: './',
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.DEV_API_TARGET || 'http://localhost:4000', changeOrigin: true } },
  },
  build: { outDir: 'dist', target: 'es2020', chunkSizeWarningLimit: 800 },
});
