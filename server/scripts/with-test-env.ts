/** يشغّل أمراً مع قاعدة بيانات الاختبارات الآلية (fafin_test) */
import 'dotenv/config';
import { spawnSync } from 'node:child_process';

const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || testUrl === process.env.DATABASE_URL) {
  console.error('TEST_DATABASE_URL غير معرّف أو يطابق قاعدة البيانات الحقيقية');
  process.exit(1);
}
const [cmd, ...args] = process.argv.slice(2);
const res = spawnSync(cmd, args, {
  stdio: 'inherit',
  shell: true,
  env: { ...process.env, DATABASE_URL: testUrl, UPLOAD_DIR: './storage/test-uploads' },
});
process.exit(res.status ?? 1);
