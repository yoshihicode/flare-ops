// Multiplayer server end-to-end test against a running dev server (`npm run dev`, default http://127.0.0.1:3000).
//   npm run dev   (in another terminal)
//   npm run test:server   (or: node tests/server.e2e.mjs [baseUrl])
import assert from 'node:assert/strict';

const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:3000';
const WS = BASE.replace(/^http/, 'ws');

function client(roomId, name, extra = '') {
  const ws = new WebSocket(`${WS}/api/rooms/${roomId}/ws?name=${encodeURIComponent(name)}${extra}`);
  const inbox = [];
  const waiters = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    inbox.push(m);
    for (const w of [...waiters]) if (w.pred(m)) { waiters.splice(waiters.indexOf(w), 1); w.res(m); }
  });
  const opened = new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
  const closed = new Promise((res) => ws.addEventListener('close', (e) => res(e)));
  return {
    ws, inbox, opened, closed,
    send: (m) => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 4000) => {
      const hit = inbox.find(pred);
      if (hit) { inbox.splice(inbox.indexOf(hit), 1); return Promise.resolve(hit); }
      return new Promise((res, rej) => {
        const w = { pred, res: (m) => { inbox.splice(inbox.indexOf(m), 1); clearTimeout(to); res(m); } };
        const to = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); rej(new Error('timeout waiting')); }, ms);
        waiters.push(w);
      });
    },
  };
}

const tests = [];
const test = (n, f) => tests.push([n, f]);

test('config exposes the limits from cloudflare.config.ts', async () => {
  const c = await (await fetch(`${BASE}/api/config`)).json();
  assert.equal(typeof c.maxPlayersPerRoom, 'number');
  assert.ok(c.maxPlayersPerRoom >= 2);
  assert.equal(c.protocol, 1);
});

test('create room clamps settings; room appears in the lobby', async () => {
  const cfg = await (await fetch(`${BASE}/api/config`)).json();
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'Yoshi', settings: { name: 'テスト部屋', map: 'harbor', mode: 'tdm', maxPlayers: 999, bots: 999 } }) })).json();
  assert.match(r.id, /^[A-Z0-9]{6}$/);
  assert.equal(r.settings.maxPlayers, cfg.maxPlayersPerRoom);
  assert.equal(r.settings.bots, cfg.maxBotsPerRoom);
  const list = (await (await fetch(`${BASE}/api/rooms`)).json()).rooms;
  assert.ok(list.some((x) => x.id === r.id && x.name === 'テスト部屋' && x.status === 'waiting'));
});

test('join, teams, host start, relays, host leaving ends the match', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'H', settings: { name: 'R2', maxPlayers: 3, bots: 4, mode: 'annihilation' } }) })).json();
  const h = client(r.id, 'Host'); await h.opened;
  const hw = await h.wait((m) => m.t === 'welcome');
  assert.equal(hw.roster.length, 1);
  assert.equal(hw.roster[0].host, true);
  const p = client(r.id, 'P1'); await p.opened;
  const pw = await p.wait((m) => m.t === 'welcome');
  assert.equal(pw.roster.find((x) => x.cid === pw.you).team, 1, 'second player balanced onto team 1');
  await h.wait((m) => m.t === 'roster' && m.roster.length === 2);
  // only the host may change settings
  p.send({ t: 'settings', settings: { bots: 0 } });
  h.send({ t: 'settings', settings: { bots: 6, map: 'citadel' } });
  const ro = await p.wait((m) => m.t === 'roster' && m.settings.bots === 6);
  assert.equal(ro.settings.map, 'citadel');
  // full room
  const p2 = client(r.id, 'P2'); await p2.opened; await p2.wait((m) => m.t === 'welcome');
  const p3 = client(r.id, 'P3');
  const err = await p3.wait((m) => m.t === 'error');
  assert.equal(err.code, 'full');
  // drop older roster messages first: an earlier 2-player roster must not satisfy the wait below
  await h.wait((m) => m.t === 'roster' && m.roster.length === 3);
  h.inbox.splice(0);
  p2.ws.close(); await h.wait((m) => m.t === 'roster' && m.roster.length === 2);
  // start
  h.send({ t: 'start' });
  const st = await p.wait((m) => m.t === 'start');
  assert.equal(st.roster.length, 2);
  const lobby = (await (await fetch(`${BASE}/api/rooms`)).json()).rooms.find((x) => x.id === r.id);
  assert.equal(lobby.status, 'playing');
  // joining during a match is refused
  const late = client(r.id, 'Late');
  assert.equal((await late.wait((m) => m.t === 'error')).code, 'in-progress');
  // relays: player state → host only; snapshot → players
  p.send({ t: 'st', s: { id: 'p:x', team: 1, x: 1, y: 2, z: 3, yaw: 0, pitch: 0, st: 0, w: 'carbine', alive: true, f: 0 } });
  const got = await h.wait((m) => m.t === 'st');
  assert.equal(got.from, pw.you);
  assert.equal(got.s.z, 3);
  h.send({ t: 'snap', seq: 1, tm: 0.5, a: [], sc: [0, 0] });
  assert.equal((await p.wait((m) => m.t === 'snap')).seq, 1);
  // events: player → host, host → one player
  p.send({ t: 'ev', e: { k: 'hello' } });
  assert.equal((await h.wait((m) => m.t === 'ev')).from, pw.you);
  h.send({ t: 'ev', to: pw.you, e: { k: 'dm' } });
  assert.equal((await p.wait((m) => m.t === 'ev')).e.k, 'dm');
  // host leaves mid-match: match ends, P1 becomes host
  h.ws.close();
  assert.equal((await p.wait((m) => m.t === 'ended')).reason, 'host-left');
  const after = await p.wait((m) => m.t === 'roster' && m.roster.length === 1);
  assert.equal(after.roster[0].host, true);
  assert.equal(after.status, 'waiting');
  p.ws.close();
  await new Promise((res) => setTimeout(res, 400));
  const gone = (await (await fetch(`${BASE}/api/rooms`)).json()).rooms.find((x) => x.id === r.id);
  assert.equal(gone, undefined, 'empty room leaves the lobby');
});

test('password-protected room: locked in the lobby, wrong / missing password refused', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'H', password: 'secret', settings: { name: 'locked' } }) })).json();
  const room = (await (await fetch(`${BASE}/api/rooms`)).json()).rooms.find((x) => x.id === r.id);
  assert.equal(room.locked, true);
  assert.equal(JSON.stringify(room).includes('secret'), false, 'password never listed');
  const h = client(r.id, 'H', '&pw=secret'); await h.opened; await h.wait((m) => m.t === 'welcome');
  const bad = client(r.id, 'X', '&pw=nope');
  assert.equal((await bad.wait((m) => m.t === 'error')).code, 'password');
  const none = client(r.id, 'Y');
  assert.equal((await none.wait((m) => m.t === 'error')).code, 'password');
  const ok = client(r.id, 'Z', '&pw=secret'); await ok.opened;
  assert.ok(await ok.wait((m) => m.t === 'welcome'));
  ok.ws.close(); h.ws.close();
});

test('host kicks a player: they are told, removed, and cannot come back', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'H', settings: { name: 'kick' } }) })).json();
  const h = client(r.id, 'H', '&uid=host-1'); await h.opened; await h.wait((m) => m.t === 'welcome');
  const p = client(r.id, 'P', '&uid=troll-1'); await p.opened;
  const pw = await p.wait((m) => m.t === 'welcome');
  await h.wait((m) => m.t === 'roster' && m.roster.length === 2);
  p.send({ t: 'kick', cid: (await h.wait(() => true, 50).catch(() => null), pw.roster[0].cid) }); // a player cannot kick
  h.send({ t: 'kick', cid: pw.you });
  assert.equal((await p.wait((m) => m.t === 'error')).code, 'kicked');
  await h.wait((m) => m.t === 'roster' && m.roster.length === 1);
  const again = client(r.id, 'P2', '&uid=troll-1');
  assert.equal((await again.wait((m) => m.t === 'error')).code, 'banned');
  h.ws.close();
});

test('team deathmatch: a player can join a running match and gets the start message', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'H', settings: { name: 'tdm-join', mode: 'tdm', maxPlayers: 4 } }) })).json();
  const h = client(r.id, 'H'); await h.opened; await h.wait((m) => m.t === 'welcome');
  h.send({ t: 'start' });
  await h.wait((m) => m.t === 'start');
  const late = client(r.id, 'Late'); await late.opened;
  const w = await late.wait((m) => m.t === 'welcome');
  assert.equal(w.status, 'playing');
  const st = await late.wait((m) => m.t === 'start');
  assert.equal(st.roster.length, 2);
  const ro = await h.wait((m) => m.t === 'roster' && m.roster.length === 2);
  assert.equal(ro.status, 'playing');
  late.ws.close(); h.ws.close();
});

test('host closes the room: everyone is told and it leaves the lobby', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'H', settings: { name: 'to-close' } }) })).json();
  const h = client(r.id, 'H'); await h.opened; await h.wait((m) => m.t === 'welcome');
  const p = client(r.id, 'P'); await p.opened; await p.wait((m) => m.t === 'welcome');
  await h.wait((m) => m.t === 'roster' && m.roster.length === 2);
  p.send({ t: 'close' }); // not the host: ignored
  await new Promise((res) => setTimeout(res, 200));
  h.send({ t: 'close' });
  assert.equal((await p.wait((m) => m.t === 'error')).code, 'closed');
  await new Promise((res) => setTimeout(res, 300));
  const gone = (await (await fetch(`${BASE}/api/rooms`)).json()).rooms.find((x) => x.id === r.id);
  assert.equal(gone, undefined);
  const again = client(r.id, 'X');
  assert.equal(await again.opened.then(() => true, () => false), false, 'closed room refuses new players');
});

test('ping is answered by the room itself', async () => {
  const r = await (await fetch(`${BASE}/api/rooms`, { method: 'POST', body: JSON.stringify({ hostName: 'P', settings: { name: 'ping' } }) })).json();
  const c = client(r.id, 'P'); await c.opened;
  await c.wait((m) => m.t === 'welcome');
  c.send({ t: 'ping', n: 42 });
  assert.equal((await c.wait((m) => m.t === 'pong')).n, 42);
  c.ws.close();
});

test('unknown room id is refused (no upgrade)', async () => {
  const c = client('ZZZZZZ', 'X');
  const ok = await c.opened.then(() => true, () => false);
  assert.equal(ok, false);
});

let failed = 0;
for (const [n, f] of tests) {
  try { await f(); console.log('ok -', n); } catch (e) { failed++; console.log('FAIL -', n, e.message); }
}
if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log('all server e2e tests passed');
process.exit(0);
