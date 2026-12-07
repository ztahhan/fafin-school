/**
 * يشغّل أمراً مع توجيه DATABASE_URL إلى قاعدة البيانات التجريبية (fafin_demo)
 * حتى لا تختلط البيانات التجريبية بالبيانات الحقيقية أبداً.
 */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';

const demoUrl = process.env.DEMO_DATABASE_URL;
if (!demoUrl) {
  console.error('DEMO_DATABASE_URL غير معرّف في ملف .env');
  process.exit(1);
}
if (demoUrl === process.env.DATABASE_URL) {
  console.error('يجب أن تكون قاعدة البيانات التجريبية مختلفة عن الحقيقية');
  process.exit(1);
}
const [cmd, ...args] = process.argv.slice(2);
const res = spawnSync(cmd, args, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, DATABASE_URL: demoUrl, DEMO_MODE: 'true' },
});
process.exit(res.status ?? 1);
