// Turnstile + session cookie against the dev server in the "turnstile-test" mode (bot protection on,
// siteverify replaced by the local mock below; see cloudflare.config.ts):
//   npm run dev -- --mode turnstile-test
//   npm run test:turnstile
// (No access to Cloudflare needed: the mock accepts only the dummy token "XXXX.DUMMY.TOKEN.XXXX".)
import http from 'node:http';
import assert from 'node:assert/strict';

const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const GOOD = 'XXXX.DUMMY.TOKEN.XXXX';

const mock = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const ok = body.includes(GOOD);
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ success: ok, 'error-codes': ok ? [] : ['invalid-input-response'] }));
  });
});
await new Promise((r) => mock.listen(8790, '127.0.0.1', r));

let passed = 0;
const test = async (name, fn) => {
  await fn();
  passed++;
  console.log('ok -', name);
};

const openWs = (id, cookie) =>
  new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE.replace('http', 'ws')}/api/rooms/${id}/ws?name=T&uid=u1`, cookie ? { headers: { Cookie: cookie } } : undefined);
    const msgs = [];
    ws.addEventListener('open', () => ws.send(JSON.stringify({ t: 'hello', name: 'T', protocol: 1 })));
    ws.addEventListener('message', (e) => {
      msgs.push(JSON.parse(e.data));
      if (msgs.some((m) => m.t === 'welcome' || m.t === 'error')) {
        ws.close();
        resolve(msgs);
      }
    });
    ws.addEventListener('error', () => reject(new Error('ws error')));
    setTimeout(() => reject(new Error('ws timeout')), 8000);
  });

try {
  let cookie = '';
  let roomId = '';
  await test('config exposes the site key', async () => {
    const c = await (await fetch(`${BASE}/api/config`)).json();
    assert.equal(c.turnstileSiteKey, '1x00000000000000000000AA');
  });
  await test('creating a room without a session is refused (401 session)', async () => {
    const r = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}' });
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error, 'session');
  });
  await test('a bad token gets no session (403)', async () => {
    const r = await fetch(`${BASE}/api/session`, { method: 'POST', body: JSON.stringify({ token: 'nope' }) });
    assert.equal(r.status, 403);
    assert.equal(r.headers.get('set-cookie'), null);
  });
  await test('a good token gets a signed HttpOnly session cookie', async () => {
    const r = await fetch(`${BASE}/api/session`, { method: 'POST', body: JSON.stringify({ token: GOOD }) });
    assert.equal(r.status, 200);
    const sc = r.headers.get('set-cookie') ?? '';
    assert.match(sc, /^fo_session=\d+\.[\w-]+; Max-Age=3600; Path=\/api; HttpOnly; SameSite=Strict/);
    cookie = sc.split(';')[0];
    assert.ok((await r.json()).exp > Date.now());
  });
  await test('a tampered cookie is refused', async () => {
    const bad = cookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
    const r = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: '{}', headers: { Cookie: bad } });
    assert.equal(r.status, 401);
  });
  await test('with the cookie a room can be created', async () => {
    const r = await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'T' }), headers: { Cookie: cookie } });
    assert.equal(r.status, 200);
    roomId = (await r.json()).id;
    assert.match(roomId, /^[A-Z0-9]{6}$/);
  });
  await test('joining without the cookie gets an error message "session" on the socket', async () => {
    const msgs = await openWs(roomId, null);
    assert.equal(msgs.at(-1).t, 'error');
    assert.equal(msgs.at(-1).code, 'session');
  });
  await test('joining with the cookie works', async () => {
    const msgs = await openWs(roomId, cookie);
    assert.ok(msgs.some((m) => m.t === 'welcome'));
  });
  await test('the room list stays public', async () => {
    const r = await fetch(`${BASE}/api/rooms`);
    assert.equal(r.status, 200);
  });
  console.log(`\n${passed} passed`);
} finally {
  mock.close();
}
