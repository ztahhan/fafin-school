/**
 * يشغّل المنصة التجريبية موصولة بخادم محلي يقلد Google و Zoom، لتجربة الحصص المباشرة قبل توفر الحسابات.
 * npm run start:meetings-sandbox      : حسابات تُربط من صفحة تكاملات الاجتماعات
 * npm run start:zoom-sandbox          : ومعها زوم المركزي
 */
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { startMeetingFake } from './meeting-fake';

void startMeetingFake(4010).then(({ base, env, ctl }) => {
  const central = process.argv.includes('--accounts') ? {} : { ZOOM_OAUTH_URL: `${base}/oauth`, ZOOM_ACCOUNT_ID: 'sandbox', ZOOM_CLIENT_ID: 'sandbox', ZOOM_CLIENT_SECRET: 'sandbox', ZOOM_WEBHOOK_SECRET: 'sandbox' };
  // عطل مقصود من سطر الأوامر: FAULT=down
  ctl.fault = (process.env.FAULT as typeof ctl.fault) ?? null;
  spawn('npm run start:demo', { cwd: join(__dirname, '..'), env: { ...process.env, ...env, ...central, PUBLIC_URL: process.env.PUBLIC_URL || 'http://localhost:3000' }, stdio: 'inherit', shell: true }).on('exit', (c) => process.exit(c ?? 0));
});
