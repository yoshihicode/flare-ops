/**
 * FLARE OPS — Cloudflare Worker: serves the built game (dist/) and the multiplayer API.
 *
 *   GET  /api/config            server limits (from cloudflare.config.ts) and the Turnstile site key
 *   POST /api/session           verify a Turnstile token → signed session cookie (when Turnstile is on)
 *   GET  /api/rooms             lobby list
 *   POST /api/rooms             create a room → { id }
 *   GET  /api/rooms/:id/ws      WebSocket into the room (?name=)
 *
 * Durable Objects (SQLite-backed, so they run on the Workers Free plan):
 *   Lobby — one instance ("main") holding the list of open rooms.
 *   Room  — one per room: roster, host, settings, and a relay between the host and the players.
 *           Uses the WebSocket Hibernation API, so an idle waiting room costs no duration.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  NET_JOIN_IN_PROGRESS_MODES,
  DEFAULT_MAX_BOTS_PER_ROOM,
  DEFAULT_MAX_PLAYERS_PER_ROOM,
  NET_PROTOCOL_VERSION,
  sanitizeName,
  sanitizeSettings,
  type ClientMsg,
  type RoomSettings,
  type RoomStatus,
  type RoomSummary,
  type RosterEntry,
  type ServerConfig,
  type ServerMsg,
} from '../src/net/protocol';

export interface Env {
  ASSETS: Fetcher;
  LOBBY: DurableObjectNamespace<Lobby>;
  ROOM: DurableObjectNamespace<Room>;
  /** Upper limit of human players per room (the room creator picks 2..this). */
  MAX_PLAYERS_PER_ROOM?: string;
  /** Upper limit of bots per room. */
  MAX_BOTS_PER_ROOM?: string;
  /** Turnstile site key (public). Empty / unset = bot protection off (local development). */
  TURNSTILE_SITE_KEY?: string;
  /** Turnstile secret key (secret). */
  TURNSTILE_SECRET_KEY?: string;
  /** Key for signing the session cookie issued after a Turnstile check (secret, long random string). */
  SESSION_SECRET?: string;
  /** Tests only: verify tokens against this URL instead of Cloudflare's siteverify (e.g. a local mock). */
  TURNSTILE_SITEVERIFY_URL?: string;
}

export function serverConfig(env: Env): ServerConfig {
  const n = (v: string | undefined, d: number, lo: number, hi: number) => {
    const x = Number.parseInt(v ?? '', 10);
    return Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : d;
  };
  return {
    maxPlayersPerRoom: n(env.MAX_PLAYERS_PER_ROOM, DEFAULT_MAX_PLAYERS_PER_ROOM, 2, 32),
    maxBotsPerRoom: n(env.MAX_BOTS_PER_ROOM, DEFAULT_MAX_BOTS_PER_ROOM, 0, 40),
    protocol: NET_PROTOCOL_VERSION,
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
  };
}

// ---------------------------------------------------------------- Turnstile + session cookie
/*
 * With TURNSTILE_SITE_KEY set, creating and joining a room needs a session cookie. The page gets a
 * Turnstile token (usually without any interaction), POST /api/session verifies it with siteverify and
 * sets a signed cookie for SESSION_MINUTES. A Turnstile token can be verified only once, so one check
 * covers every room action for the session instead of one check per request.
 */
const SESSION_COOKIE = 'fo_session';
const SESSION_MINUTES = 60;

type TurnstileMode = 'off' | 'on' | 'misconfigured';
function turnstileMode(env: Env): TurnstileMode {
  if (!env.TURNSTILE_SITE_KEY) return 'off';
  return env.TURNSTILE_SECRET_KEY && env.SESSION_SECRET ? 'on' : 'misconfigured';
}

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data)));
}

/** Cookie value: "<expiry ms>.<HMAC-SHA256 of 'flare-ops-session:<expiry>'>". */
async function makeSession(env: Env): Promise<{ value: string; exp: number }> {
  const exp = Date.now() + SESSION_MINUTES * 60_000;
  return { value: `${exp}.${await hmac(env.SESSION_SECRET!, `flare-ops-session:${exp}`)}`, exp };
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/** Constant-time string comparison (both are base64url of the same length when valid). */
function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function hasValidSession(request: Request, env: Env): Promise<boolean> {
  const v = readCookie(request, SESSION_COOKIE);
  if (!v) return false;
  const dot = v.indexOf('.');
  const exp = Number(v.slice(0, dot));
  if (dot < 1 || !Number.isFinite(exp) || exp < Date.now()) return false;
  return sameString(v.slice(dot + 1), await hmac(env.SESSION_SECRET!, `flare-ops-session:${exp}`));
}

/** null = allowed; otherwise the error code to refuse with. */
async function sessionError(request: Request, env: Env): Promise<'session' | 'turnstile-misconfigured' | null> {
  const mode = turnstileMode(env);
  if (mode === 'off') return null;
  if (mode === 'misconfigured') return 'turnstile-misconfigured';
  return (await hasValidSession(request, env)) ? null : 'session';
}

async function verifyTurnstile(env: Env, token: string, ip: string | null): Promise<boolean> {
  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY!);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);
  try {
    const r = await fetch(env.TURNSTILE_SITEVERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
    const out = (await r.json()) as { success?: boolean };
    return out.success === true;
  } catch {
    return false;
  }
}

/** Refuse a WebSocket the way the room does: accept, send the error, close (the page can read the code). */
function refuseSocket(code: string, message: string): Response {
  const pair = new WebSocketPair();
  const server = pair[1];
  server.accept();
  server.send(JSON.stringify({ t: 'error', code, message }));
  server.close(4001, code);
  return new Response(null, { status: 101, webSocket: pair[0] });
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const ROOM_ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newRoomId(): string {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(b, (x) => ROOM_ID_CHARS[x % ROOM_ID_CHARS.length]).join('');
}

const lobbyStub = (env: Env) => env.LOBBY.get(env.LOBBY.idFromName('main'));

/** Room passwords are kept only as a salted SHA-256 (the room id is the salt). */
async function hashPassword(roomId: string, pw: string): Promise<string> {
  const data = new TextEncoder().encode(`flare-ops:${roomId}:${pw}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const sanitizePassword = (v: unknown) => (typeof v === 'string' ? v.slice(0, 32) : '');

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    if (!p.startsWith('/api/')) return env.ASSETS.fetch(request);

    if (p === '/api/config' && request.method === 'GET') return json(serverConfig(env));

    if (p === '/api/session' && request.method === 'POST') {
      const mode = turnstileMode(env);
      if (mode === 'off') return json({ exp: null });
      if (mode === 'misconfigured') return json({ error: 'turnstile-misconfigured' }, 500);
      let token = '';
      try {
        token = String(((await request.json()) as { token?: unknown }).token ?? '');
      } catch {
        return json({ error: 'bad-json' }, 400);
      }
      if (!token || token.length > 4096) return json({ error: 'bot-check-failed' }, 403);
      if (!(await verifyTurnstile(env, token, request.headers.get('CF-Connecting-IP')))) return json({ error: 'bot-check-failed' }, 403);
      const s = await makeSession(env);
      const secure = url.protocol === 'https:' ? '; Secure' : '';
      return new Response(JSON.stringify({ exp: s.exp }), {
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          'set-cookie': `${SESSION_COOKIE}=${s.value}; Max-Age=${SESSION_MINUTES * 60}; Path=/api; HttpOnly; SameSite=Strict${secure}`,
        },
      });
    }

    if (p === '/api/rooms' && request.method === 'GET') {
      return json({ rooms: await lobbyStub(env).list() });
    }

    if (p === '/api/rooms' && request.method === 'POST') {
      const denied = await sessionError(request, env);
      if (denied) return json({ error: denied }, denied === 'session' ? 401 : 500);
      let body: { settings?: Partial<RoomSettings>; hostName?: string; password?: string } = {};
      try {
        body = await request.json();
      } catch {
        return json({ error: 'bad-json' }, 400);
      }
      const settings = sanitizeSettings(body.settings ?? {}, serverConfig(env));
      const id = newRoomId();
      const pw = sanitizePassword(body.password);
      await env.ROOM.get(env.ROOM.idFromName(id)).init(id, settings, sanitizeName(body.hostName), pw ? await hashPassword(id, pw) : null);
      return json({ id, settings });
    }

    const m = p.match(/^\/api\/rooms\/([A-Z0-9]{6})\/ws$/);
    if (m) {
      if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected-websocket' }, 426);
      const denied = await sessionError(request, env);
      if (denied) return refuseSocket(denied, denied === 'session' ? 'session required' : 'server misconfigured');
      return env.ROOM.get(env.ROOM.idFromName(m[1])).fetch(request);
    }
    return json({ error: 'not-found' }, 404);
  },
} satisfies ExportedHandler<Env>;

// ============================================================================ Lobby
/** Rooms not heard from for this long drop off the list (rooms refresh themselves every minute). */
const LOBBY_STALE_MS = 75_000;

export class Lobby extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)');
  }

  async upsert(room: RoomSummary): Promise<void> {
    this.ctx.storage.sql.exec(
      'INSERT INTO rooms (id, data, updated) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated = excluded.updated',
      room.id,
      JSON.stringify(room),
      Date.now()
    );
  }

  async remove(id: string): Promise<void> {
    this.ctx.storage.sql.exec('DELETE FROM rooms WHERE id = ?', id);
  }

  async list(): Promise<RoomSummary[]> {
    this.ctx.storage.sql.exec('DELETE FROM rooms WHERE updated < ?', Date.now() - LOBBY_STALE_MS);
    const rows = this.ctx.storage.sql.exec<{ data: string }>('SELECT data FROM rooms ORDER BY updated DESC LIMIT 100').toArray();
    return rows.map((r) => JSON.parse(r.data) as RoomSummary);
  }
}

// ============================================================================ Room
interface Attachment {
  cid: string;
  name: string;
  team: 0 | 1;
  joined: number;
  /** per-browser id the client keeps in localStorage (for kick bans) */
  uid: string;
}

interface RoomMeta {
  id: string;
  settings: RoomSettings;
  status: RoomStatus;
  hostCid: string | null;
  hostName: string;
  /** salted SHA-256 of the password, or null for an open room */
  pwHash?: string | null;
  /** browser ids (uid) removed by the host: refused for the rest of the room's life */
  banned?: string[];
}

const HEARTBEAT_MS = 30_000;

export class Room extends DurableObject<Env> {
  private meta: RoomMeta | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.meta = (await ctx.storage.get<RoomMeta>('meta')) ?? null;
    });
  }

  private async save(): Promise<void> {
    if (this.meta) await this.ctx.storage.put('meta', this.meta);
  }

  async init(id: string, settings: RoomSettings, hostName: string, pwHash: string | null = null): Promise<void> {
    this.meta = { id, settings, status: 'waiting', hostCid: null, hostName, pwHash, banned: [] };
    await this.save();
    await this.reportLobby();
    await this.ctx.storage.setAlarm(Date.now() + HEARTBEAT_MS);
  }

  private sockets(): { ws: WebSocket; a: Attachment }[] {
    const out: { ws: WebSocket; a: Attachment }[] = [];
    for (const ws of this.ctx.getWebSockets()) {
      // a connection the browser already dropped (reload, closed tab) is not a player any more
      if (ws.readyState !== WebSocket.OPEN) continue;
      const a = ws.deserializeAttachment() as Attachment | null;
      if (a) out.push({ ws, a });
    }
    return out.sort((x, y) => x.a.joined - y.a.joined);
  }

  private roster(): RosterEntry[] {
    const host = this.meta?.hostCid;
    return this.sockets().map(({ a }) => ({ cid: a.cid, name: a.name, team: a.team, host: a.cid === host }));
  }

  private send(ws: WebSocket, msg: ServerMsg | string): void {
    try {
      ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } catch {
      /* socket already closing */
    }
  }

  private broadcast(msg: ServerMsg | string, exceptCid?: string): void {
    const raw = typeof msg === 'string' ? msg : JSON.stringify(msg);
    for (const { ws, a } of this.sockets()) if (a.cid !== exceptCid) this.send(ws, raw);
  }

  private socketOf(cid: string | null | undefined): WebSocket | null {
    if (!cid) return null;
    return this.sockets().find((s) => s.a.cid === cid)?.ws ?? null;
  }

  private async reportLobby(): Promise<void> {
    if (!this.meta) return;
    const players = this.sockets().length;
    const lobby = lobbyStub(this.env);
    const host = this.sockets().find((s) => s.a.cid === this.meta!.hostCid);
    await lobby.upsert({
      ...this.meta.settings,
      id: this.meta.id,
      players,
      locked: Boolean(this.meta.pwHash),
      status: this.meta.status,
      hostName: host?.a.name ?? this.meta.hostName,
      updatedAt: Date.now(),
    });
  }

  private broadcastRoster(): void {
    if (!this.meta) return;
    this.broadcast({ t: 'roster', roster: this.roster(), settings: this.meta.settings, status: this.meta.status });
  }

  async alarm(): Promise<void> {
    if (!this.meta) return;
    if (this.sockets().length === 0) {
      // nobody came (or everyone left while we slept)
      await lobbyStub(this.env).remove(this.meta.id);
      await this.ctx.storage.deleteAll();
      this.meta = null;
      return;
    }
    await this.reportLobby();
    await this.ctx.storage.setAlarm(Date.now() + HEARTBEAT_MS);
  }

  async fetch(request: Request): Promise<Response> {
    if (!this.meta) return json({ error: 'no-such-room' }, 404);
    const cfg = serverConfig(this.env);
    const current = this.sockets();
    const url = new URL(request.url);
    const name = sanitizeName(url.searchParams.get('name'));

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const reject = (code: string, message: string) => {
      server.send(JSON.stringify({ t: 'error', code, message } satisfies ServerMsg));
      server.close(4000, code);
      return new Response(null, { status: 101, webSocket: client });
    };
    const uid = (url.searchParams.get('uid') ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
    if (uid && this.meta.banned?.includes(uid)) return reject('banned', 'you were removed from this room');
    if (this.meta.pwHash) {
      const pw = sanitizePassword(url.searchParams.get('pw'));
      if (!pw || (await hashPassword(this.meta.id, pw)) !== this.meta.pwHash) return reject('password', 'wrong password');
    }
    const joinInProgress = this.meta.status === 'playing' && NET_JOIN_IN_PROGRESS_MODES.includes(this.meta.settings.mode);
    if (this.meta.status === 'playing' && !joinInProgress) return reject('in-progress', 'a match is in progress');
    if (current.length >= Math.min(this.meta.settings.maxPlayers, cfg.maxPlayersPerRoom)) return reject('full', 'the room is full');

    // put newcomers on the smaller team
    const t0 = current.filter((s) => s.a.team === 0).length;
    const t1 = current.length - t0;
    const a: Attachment = { cid: crypto.randomUUID().slice(0, 8), name, team: t0 <= t1 ? 0 : 1, joined: Date.now(), uid };
    server.serializeAttachment(a);
    if (!this.meta.hostCid || !current.some((s) => s.a.cid === this.meta!.hostCid)) {
      this.meta.hostCid = a.cid;
      await this.save();
    }
    this.send(server, {
      t: 'welcome',
      you: a.cid,
      settings: this.meta.settings,
      roster: this.roster(),
      status: this.meta.status,
      config: cfg,
    });
    if (joinInProgress) {
      // straight into the running match; the host sees the new roster and gives them a spawn
      this.send(server, { t: 'start', settings: this.meta.settings, roster: this.roster(), seed: 0 });
    }
    this.broadcastRoster();
    await this.reportLobby();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (!this.meta || typeof raw !== 'string') return;
    const a = ws.deserializeAttachment() as Attachment | null;
    if (!a) return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(raw) as ClientMsg;
    } catch {
      return;
    }
    const isHost = a.cid === this.meta.hostCid;
    switch (msg.t) {
      case 'snap':
        // host → everyone else, forwarded untouched (the hot path: no re-serialisation)
        if (isHost) this.broadcast(raw, a.cid);
        return;
      case 'st': {
        // player → host
        if (isHost) return;
        const host = this.socketOf(this.meta.hostCid);
        if (host) this.send(host, { t: 'st', from: a.cid, s: msg.s });
        return;
      }
      case 'ev': {
        if (isHost) {
          const out: ServerMsg = { t: 'ev', from: a.cid, e: msg.e };
          if (msg.to) {
            const target = this.socketOf(msg.to);
            if (target) this.send(target, out);
          } else this.broadcast(out, a.cid);
        } else {
          const host = this.socketOf(this.meta.hostCid);
          if (host) this.send(host, { t: 'ev', from: a.cid, e: msg.e });
        }
        return;
      }
      case 'team':
        if (this.meta.status !== 'waiting' || (msg.team !== 0 && msg.team !== 1)) return;
        a.team = msg.team;
        ws.serializeAttachment(a);
        this.broadcastRoster();
        return;
      case 'settings': {
        if (!isHost || this.meta.status !== 'waiting') return;
        const next = sanitizeSettings(msg.settings, serverConfig(this.env), this.meta.settings);
        next.maxPlayers = Math.max(next.maxPlayers, this.sockets().length);
        this.meta.settings = next;
        await this.save();
        this.broadcastRoster();
        await this.reportLobby();
        return;
      }
      case 'start':
        if (!isHost || this.meta.status !== 'waiting') return;
        this.meta.status = 'playing';
        await this.save();
        this.broadcast({ t: 'start', settings: this.meta.settings, roster: this.roster(), seed: Math.floor(Math.random() * 2 ** 31) });
        await this.reportLobby();
        return;
      case 'end':
        if (!isHost || this.meta.status !== 'playing') return;
        this.meta.status = 'waiting';
        await this.save();
        this.broadcast({ t: 'ended', reason: 'host' });
        this.broadcastRoster();
        await this.reportLobby();
        return;
      case 'close': {
        if (!isHost) return;
        // tell everyone, drop every connection, and forget the room
        const others = this.sockets();
        for (const { ws: w } of others) {
          if (w !== ws) this.send(w, { t: 'error', code: 'closed', message: 'the host closed the room' });
          w.serializeAttachment(null);
          try {
            w.close(1000, 'room closed');
          } catch {
            /* already closing */
          }
        }
        await lobbyStub(this.env).remove(this.meta.id);
        await this.ctx.storage.deleteAll();
        this.meta = null;
        return;
      }
      case 'kick': {
        if (!isHost || msg.cid === a.cid) return;
        const target = this.sockets().find((x) => x.a.cid === msg.cid);
        if (!target) return;
        if (target.a.uid) {
          this.meta.banned = [...(this.meta.banned ?? []), target.a.uid].slice(-50);
          await this.save();
        }
        this.send(target.ws, { t: 'error', code: 'kicked', message: 'the host removed you' });
        await this.handleLeave(target.ws);
        return;
      }
      case 'ping':
        // answered here, so it measures player ↔ Cloudflare only
        this.send(ws, { t: 'pong', n: Number(msg.n) || 0 });
        return;
      case 'chat': {
        const text = String(msg.text ?? '').replace(/[\u0000-\u001f<>]/g, '').slice(0, 120);
        if (text) this.broadcast({ t: 'chat', from: a.cid, name: a.name, text });
        return;
      }
      default:
        return;
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    await this.handleLeave(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.handleLeave(ws);
  }

  private async handleLeave(ws: WebSocket): Promise<void> {
    if (!this.meta) return;
    const a = ws.deserializeAttachment() as Attachment | null;
    ws.serializeAttachment(null);
    try {
      ws.close(1000, 'bye');
    } catch {
      /* already closed */
    }
    const left = this.sockets();
    if (left.length === 0) {
      await lobbyStub(this.env).remove(this.meta.id);
      await this.ctx.storage.deleteAll();
      this.meta = null;
      return;
    }
    if (a && a.cid === this.meta.hostCid) {
      // the simulation lived in the host's browser: the match ends, the oldest player becomes host
      this.meta.hostCid = left[0].a.cid;
      if (this.meta.status === 'playing') {
        this.meta.status = 'waiting';
        this.broadcast({ t: 'ended', reason: 'host-left' });
      }
    }
    await this.save();
    this.broadcastRoster();
    await this.reportLobby();
  }
}
