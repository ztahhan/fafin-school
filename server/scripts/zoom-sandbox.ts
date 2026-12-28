/**
 * خادم محلي يقلد ما نستعمله من واجهة Zoom، لتجربة الحصص المباشرة قبل توفر الحساب المدفوع.
 * التشغيل: npm run start:zoom-sandbox (يشغّل المنصة التجريبية موصولة به). لا يتصل بالإنترنت ولا يثبت عمل الحساب الحقيقي.
 */
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { join } from 'node:path';

if (process.env.NODE_ENV === 'production') throw new Error('Local use only');
const PORT = 4010, base = `http://127.0.0.1:${PORT}`;
const meetings = new Map<string, Record<string, unknown>>();

createServer((req, res) => {
  let raw = '';
  req.on('data', (c) => (raw += c)).on('end', () => {
    const url = new URL(req.url!, base), id = decodeURIComponent(url.pathname.split('/').pop()!);
    const send = (status: number, body?: object) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(body && JSON.stringify(body)); };
    if (url.pathname === '/oauth') return send(200, { access_token: 'sandbox', expires_in: 3600 });
    if (/^\/[js]\//.test(url.pathname)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(`<h1>Zoom sandbox</h1><p>${url.pathname.startsWith('/s/') ? 'host' : 'participant'} ${id.replace(/\D/g, '')}</p>`); }
    // بريد يبدأ بـ basic يمثل حساباً بلا رخصة
    if (req.method === 'GET' && url.pathname.startsWith('/users/')) return send(200, { id: `sandbox-${id}`, type: id.startsWith('basic') ? 1 : 2 });
    if (req.method === 'POST') {
      const n = String(randomInt(80_000_000_000, 89_999_999_999)), m = { ...JSON.parse(raw), id: Number(n), uuid: `sandbox-${n}`, status: 'waiting', join_url: `${base}/j/${n}`, start_url: `${base}/s/${n}` };
      meetings.set(n, m);
      return send(201, m);
    }
    const m = meetings.get(id);
    if (!m) return send(404, { message: 'Meeting does not exist' });
    if (req.method === 'PATCH') { Object.assign(m, JSON.parse(raw)); return send(204); }
    if (req.method === 'DELETE') { meetings.delete(id); return send(204); }
    send(200, m);
  });
}).listen(PORT, '127.0.0.1', () => {
  const env = { ...process.env, ZOOM_API_URL: base, ZOOM_OAUTH_URL: `${base}/oauth`, ZOOM_ACCOUNT_ID: 'sandbox', ZOOM_CLIENT_ID: 'sandbox', ZOOM_CLIENT_SECRET: 'sandbox', ZOOM_WEBHOOK_SECRET: 'sandbox' };
  spawn('npm run start:demo', { cwd: join(__dirname, '..'), env, stdio: 'inherit', shell: true }).on('exit', (c) => process.exit(c ?? 0));
});
