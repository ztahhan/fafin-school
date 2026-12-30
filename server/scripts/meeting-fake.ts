/**
 * خادم محلي يقلد ما نستعمله من Google Calendar و Google OAuth و Zoom، للاختبارات وللتجربة على الجهاز.
 * لا يتصل بالإنترنت. نجاح شيء عليه لا يثبت أن الحسابات الحقيقية تعمل.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

if (process.env.NODE_ENV === 'production') throw new Error('Local use only');

type Json = Record<string, unknown>;
interface Event extends Json { id: string; owner: string; status: string; start: { dateTime: string }; end: { dateTime: string }; reads: number; hangoutLink?: string; conferenceData?: Json }
interface Meeting extends Json { id: number; owner: string; start_time: string; duration: number; join_url: string; start_url: string }

export async function startMeetingFake(port = 0) {
  const events = new Map<string, Event>(), meetings = new Map<string, Meeting>(), live = new Set<string>();
  const calls: { method: string; url: string; auth: string; body: Json }[] = [];
  const ctl = {
    scope: 'openid https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.events.owned',
    /** ok: رابط فوري. pending: بعد قراءتين. never: لا يأتي. retry: تفشل الأولى وتنجح الثانية. failure: تفشل دائماً */
    conference: 'ok' as 'ok' | 'pending' | 'never' | 'retry' | 'failure',
    /** الطلبات التالية التي تكتب. lost: يُنفَّذ الطلب وينقطع الاتصال قبل الجواب */
    fault: null as null | 'lost' | 'down' | 'limited' | 'refused',
    revoked: false, refreshes: 0, expireAll: () => live.clear(),
  };
  let n = 81_000_000_000, base = '';
  const code = (x: number) => { const s = (x * 7919).toString(26).split('').map((c) => String.fromCharCode(97 + parseInt(c, 26))).join('').padStart(10, 'a').slice(-10); return `${s.slice(0, 3)}-${s.slice(3, 7)}-${s.slice(7)}`; };
  const attach = (e: Event) => { const id = code(n++); e.hangoutLink = `https://meet.google.com/${id}`; e.conferenceData = { conferenceId: id, conferenceSolution: { key: { type: 'hangoutsMeet' } }, entryPoints: [{ entryPointType: 'video', uri: e.hangoutLink }], createRequest: { status: { statusCode: 'success' } } }; };
  const conference = (e: Event, again: boolean) => {
    if (ctl.conference === 'ok' || (ctl.conference === 'retry' && again)) attach(e);
    else e.conferenceData = { createRequest: { status: { statusCode: ctl.conference === 'pending' || ctl.conference === 'never' ? 'pending' : 'failure' } } };
  };
  const show = ({ owner: _, reads: __, ...e }: Event) => e;

  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c)).on('end', () => {
      const url = new URL(req.url!, base || 'http://x'), path = url.pathname, id = decodeURIComponent(path.split('/').pop()!), writes = req.method !== 'GET';
      const send = (status: number, body?: object, headers = {}) => { res.writeHead(status, { 'Content-Type': 'application/json', ...headers }); res.end(status === 204 ? undefined : JSON.stringify(body ?? {})); };
      const google = (status: number, reason: string, headers = {}) => send(status, { error: { code: status, message: reason, errors: [{ reason }] } }, headers);

      // صفحات الموافقة: تعيد إلى المنصة رمزاً كما يفعل المزوّد
      if (path === '/google/authorize' || path === '/zoom/authorize') {
        const back = new URL(url.searchParams.get('redirect_uri')!);
        back.searchParams.set('state', url.searchParams.get('state')!);
        back.searchParams.set('code', path.startsWith('/google') ? 'sandbox' : 'pro-sandbox');
        res.writeHead(302, { Location: back.toString() });
        return res.end();
      }
      if (/^\/[js]\//.test(path)) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(`<h1>Zoom sandbox</h1><p>${path.startsWith('/s/') ? 'host' : 'participant'} ${id.replace(/\D/g, '')}</p>`); }
      if (path === '/gtoken' || path === '/ztoken') {
        const q = new URLSearchParams(raw), refresh = q.get('grant_type') === 'refresh_token', who = refresh ? q.get('refresh_token')!.split(':')[1] : q.get('code')!;
        if (refresh) { ctl.refreshes++; if (ctl.revoked) return send(400, { error: 'invalid_grant' }); }
        if (who === 'bad') return send(400, { error: 'invalid_grant' });
        const token = `at${ctl.refreshes}:${who}`;
        live.add(token);
        return send(200, { access_token: token, refresh_token: `rt${ctl.refreshes}:${who}`, expires_in: 3600, scope: path === '/gtoken' ? ctl.scope : 'meeting:write:meeting' });
      }
      if (path === '/oauth') { live.add('central:central'); return send(200, { access_token: 'central:central', expires_in: 3600 }); }
      if (path === '/revoke') return send(200);

      const token = String(req.headers.authorization ?? '').replace('Bearer ', ''), owner = token.split(':')[1] ?? '', body = (raw ? JSON.parse(raw) : {}) as Json;
      calls.push({ method: req.method!, url: req.url!, auth: owner, body });
      if (!live.has(token)) return send(401, { message: 'Invalid access token' });
      const calendar = path.startsWith('/calendars/');
      if (ctl.fault === 'down') return send(500);
      if (ctl.fault === 'limited') return calendar ? google(403, 'rateLimitExceeded') : send(429, { message: 'limit' }, { 'Retry-After': '120' });
      if (writes && ctl.fault === 'refused') return send(400, { message: 'Validation Failed' });
      const answer = (status: number, x?: object) => {
        if (writes && ctl.fault === 'lost') { ctl.fault = null; return req.socket.destroy(); }
        // مهلة قصيرة: يظهر بها ما لا يحتمل طلبين معاً
        setTimeout(() => send(status, x), 15);
      };

      if (path === '/userinfo') return send(200, { sub: owner, email: `${owner}@gmail.test`, name: owner });
      if (calendar) {
        const insert = req.method === 'POST', e = events.get(insert ? String(body.id) : id), asks = !!(body.conferenceData as Json)?.createRequest;
        if (insert) {
          if (!/^[a-v0-9]{5,1024}$/.test(String(body.id))) return google(400, 'invalid');
          if (e) return google(409, 'duplicate');
          const x = { ...body, owner, status: 'confirmed', reads: 0 } as unknown as Event;
          delete x.conferenceData;
          if (asks && url.searchParams.get('conferenceDataVersion') === '1') conference(x, false);
          events.set(x.id, x);
          return answer(200, show(x));
        }
        if (!e || e.owner !== owner) return google(404, 'notFound');
        if (req.method === 'GET') {
          if (!e.hangoutLink && ctl.conference === 'pending' && ++e.reads >= 2) attach(e);
          return send(200, show(e));
        }
        if (req.method === 'DELETE') { if (e.status === 'cancelled') return google(410, 'deleted'); e.status = 'cancelled'; return answer(204); }
        if (asks) conference(e, true); else Object.assign(e, body);
        return answer(200, show(e));
      }

      const user = path.match(/^\/users\/([^/]+)$/);
      if (user) { const who = user[1] === 'me' ? owner : decodeURIComponent(user[1]); return send(200, { id: who, email: user[1] === 'me' ? `${who}@zoom.test` : who, type: who.startsWith('basic') ? 1 : 2 }); }
      const host = path.match(/^\/users\/([^/]+)\/meetings$/);
      if (host) {
        const by = host[1] === 'me' ? owner : decodeURIComponent(host[1]);
        if (!writes) return send(200, { meetings: [...meetings.values()].filter((m) => m.owner === by).map(({ id: i, agenda, start_time }) => ({ id: i, agenda, start_time })) });
        const i = n++, m = { ...body, id: i, uuid: `uuid-${i}==`, owner: by, status: 'waiting', join_url: `${base}/j/${i}`, start_url: `${base}/s/${i}` } as unknown as Meeting;
        meetings.set(String(i), m);
        return answer(201, m);
      }
      if (path.startsWith('/meetings/')) {
        const m = meetings.get(id);
        if (!m) return send(404, { message: 'Meeting does not exist' });
        if (req.method === 'PATCH') Object.assign(m, body);
        if (req.method === 'DELETE') meetings.delete(id);
        return writes ? answer(204) : send(200, m);
      }
      send(404);
    });
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const env = {
    GOOGLE_OAUTH_CLIENT_ID: 'gid', GOOGLE_OAUTH_CLIENT_SECRET: 'gsecret', ZOOM_OAUTH_CLIENT_ID: 'zid', ZOOM_OAUTH_CLIENT_SECRET: 'zsecret', ZOOM_OAUTH_WEBHOOK_SECRET: 'oauth-hook',
    GOOGLE_AUTHORIZE_URL: `${base}/google/authorize`, GOOGLE_TOKEN_URL: `${base}/gtoken`, GOOGLE_REVOKE_URL: `${base}/revoke`, GOOGLE_USERINFO_URL: `${base}/userinfo`, GOOGLE_CALENDAR_URL: base, GOOGLE_CONFERENCE_WAIT_MS: '10',
    ZOOM_AUTHORIZE_URL: `${base}/zoom/authorize`, ZOOM_USER_TOKEN_URL: `${base}/ztoken`, ZOOM_USER_REVOKE_URL: `${base}/revoke`, ZOOM_API_URL: base,
  };
  return { base, env, events, meetings, calls, ctl, close: () => server.close() };
}
