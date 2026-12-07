// تشغيل الخادم (NestJS) والواجهة (Next.js) معاً في خدمة استضافة واحدة.
// الواجهة تستمع على PORT الذي تحدده الاستضافة، والخادم داخلياً على API_PORT (4000)،
// وتمرّر الواجهة طلبات /api إليه (next.config.ts)، فيبقى الموقع على نطاق واحد.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const port = process.env.PORT || '3000';
const apiPort = process.env.API_PORT || '4000';

const children = [
  spawn(process.execPath, ['dist/main.js'], { cwd: join(root, 'server'), env: { ...process.env, PORT: apiPort }, stdio: 'inherit' }),
  spawn(process.execPath, [join(root, 'web/node_modules/next/dist/bin/next'), 'start', '-p', port, '-H', '0.0.0.0'], { cwd: join(root, 'web'), env: process.env, stdio: 'inherit' }),
];

let exiting = false;
for (const child of children) {
  child.on('exit', (code) => {
    if (exiting) return;
    exiting = true;
    for (const c of children) if (c !== child) c.kill('SIGTERM');
    process.exit(code ?? 1);
  });
}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => children.forEach((c) => c.kill(sig)));
