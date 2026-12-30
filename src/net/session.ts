/**
 * Browser side of FLARE OPS multiplayer: lobby REST calls and the room WebSocket.
 * The game engine plugs into a session through `game` handlers (snapshots, player states, events).
 */
import {
  NET_PROTOCOL_VERSION,
  type ActorState,
  type ClientMsg,
  type RoomSettings,
  type RoomStatus,
  type RoomSummary,
  type RosterEntry,
  type ServerConfig,
  type ServerMsg,
  type SnapshotMsg,
  type StartMsg,
} from './protocol';
import { BotCheckTimeoutError, ensureSession, forgetSession, setTurnstileSiteKey } from './turnstile';
import { tx } from '../i18n';

export type SessionPhase = 'idle' | 'connecting' | 'room' | 'playing' | 'closed';

export interface SessionView {
  phase: SessionPhase;
  roomId: string | null;
  you: string | null;
  roster: RosterEntry[];
  settings: RoomSettings | null;
  status: RoomStatus;
  config: ServerConfig | null;
  error: string | null;
  /** machine-readable reason of the last refusal ('password', 'kicked', …) */
  errorCode: string | null;
  notice: string | null;
  chat: { name: string; text: string; at: number; mine: boolean }[];
}

/** Hooks the engine installs while a networked match runs. */
export interface GameHandlers {
  onSnapshot?: (m: SnapshotMsg) => void;
  onPlayerState?: (from: string, s: ActorState) => void;
  onEvent?: (from: string, e: unknown) => void;
  onEnded?: (reason: 'host' | 'host-left') => void;
  onRoster?: (roster: RosterEntry[]) => void;
}

const API = '/api';
/** Creating a room, and getting from opening the socket to the room's welcome, must each finish within this. */
const CONNECT_TIMEOUT_MS = 15_000;

export async function fetchServerConfig(): Promise<ServerConfig> {
  const r = await fetch(`${API}/config`);
  if (!r.ok) throw new Error(`config ${r.status}`);
  const c = (await r.json()) as ServerConfig;
  setTurnstileSiteKey(c.turnstileSiteKey ?? null);
  return c;
}

export async function listRooms(): Promise<RoomSummary[]> {
  const r = await fetch(`${API}/rooms`);
  if (!r.ok) throw new Error(`rooms ${r.status}`);
  return (await r.json()).rooms as RoomSummary[];
}

/** Thrown with a message the lobby can show as is. */
export class RoomActionError extends Error {}

const BOT_CHECK_TEXT = tx('ボット対策の確認に失敗しました。ページを再読み込みしてもう一度お試しください', 'The bot check failed. Reload the page and try again.');
const BOT_CHECK_TIMEOUT_TEXT = tx(
  'ボット対策の確認が時間切れになりました。広告ブロッカーや VPN を切るか、別のブラウザでもう一度お試しください',
  'The bot check timed out. Turn off ad blockers or VPNs, or try another browser.'
);
const CONNECT_TIMEOUT_TEXT = tx(
  '接続が時間切れになりました。もう一度試すか、別のネットワークでお試しください',
  'The connection timed out. Try again, or try another network.'
);
const botCheckText = (err: unknown) => (err instanceof BotCheckTimeoutError ? BOT_CHECK_TIMEOUT_TEXT : BOT_CHECK_TEXT);

export async function createRoom(settings: RoomSettings, hostName: string, password = ''): Promise<{ id: string; settings: RoomSettings }> {
  const post = () =>
    fetch(`${API}/rooms`, {
      method: 'POST',
      body: JSON.stringify({ settings, hostName, password }),
      credentials: 'same-origin',
      signal: AbortSignal.timeout(CONNECT_TIMEOUT_MS),
    }).catch((err: unknown) => {
      throw err instanceof DOMException && err.name === 'TimeoutError' ? new RoomActionError(CONNECT_TIMEOUT_TEXT) : err;
    });
  try {
    await ensureSession();
  } catch (err) {
    throw new RoomActionError(botCheckText(err));
  }
  let r = await post();
  if (r.status === 401) {
    // the session cookie was missing or expired: check again once
    forgetSession();
    try {
      await ensureSession(true);
    } catch (err) {
      throw new RoomActionError(botCheckText(err));
    }
    r = await post();
  }
  if (!r.ok) throw new Error(`create ${r.status}`);
  return r.json();
}

const ERROR_TEXT: Record<string, string> = {
  full: tx('満員です', 'The room is full'),
  'in-progress': tx('試合中のため参加できません', 'A match is in progress; you cannot join now'),
  password: tx('パスワードが違います', 'Wrong password'),
  kicked: tx('ホストにより部屋から退出させられました', 'The host removed you from the room'),
  banned: tx('この部屋には入れません（退出させられています）', 'You cannot join this room (you were removed)'),
  closed: tx('ホストが部屋を閉じました', 'The host closed the room'),
  session: BOT_CHECK_TEXT,
  'turnstile-misconfigured': tx('サーバーの設定に問題があります（ボット対策の鍵が未設定）', 'Server misconfigured (bot protection keys missing)'),
};

/** A random id this browser keeps, so a host's kick also keeps the player out. */
function browserUid(): string {
  try {
    let v = localStorage.getItem('flareops.uid');
    if (!v) {
      v = crypto.randomUUID();
      localStorage.setItem('flareops.uid', v);
    }
    return v;
  } catch {
    return '';
  }
}

/** Traffic counters and the latest round trip to the room (for the network display). */
export interface NetStats {
  /** player ↔ Cloudflare round trip (ms), smoothed; null until measured */
  serverRtt: number | null;
  msgsIn: number;
  bytesIn: number;
  msgsOut: number;
  bytesOut: number;
}

export class NetSession {
  private ws: WebSocket | null = null;
  /** Bumped by every connect / close, so a session check that finishes late doesn't open a stale socket. */
  private connectAttempt = 0;
  /** What to reconnect to when the server asks for a fresh session (once per connect). */
  private sessionRetry: { roomId: string; name: string; password: string; used: boolean } | null = null;
  public stats: NetStats = { serverRtt: null, msgsIn: 0, bytesIn: 0, msgsOut: 0, bytesOut: 0 };
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pingSent = new Map<number, number>();
  private pingSeq = 0;
  private listeners = new Set<(v: SessionView) => void>();
  public game: GameHandlers = {};
  /** Set when the host starts a match; the UI hands it to the engine. */
  public onStart: ((m: StartMsg) => void) | null = null;
  public view: SessionView = {
    phase: 'idle', roomId: null, you: null, roster: [], settings: null, status: 'waiting', config: null, error: null, errorCode: null, notice: null, chat: [],
  };

  subscribe(fn: (v: SessionView) => void): () => void {
    this.listeners.add(fn);
    fn(this.view);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<SessionView>): void {
    this.view = { ...this.view, ...patch };
    for (const fn of this.listeners) fn(this.view);
  }

  get isHost(): boolean {
    return this.view.roster.some((r) => r.cid === this.view.you && r.host);
  }

  get me(): RosterEntry | undefined {
    return this.view.roster.find((r) => r.cid === this.view.you);
  }

  connect(roomId: string, name: string, password = ''): void {
    this.close();
    this.set({ phase: 'connecting', roomId, error: null, errorCode: null, notice: null, chat: [], roster: [] });
    this.sessionRetry = { roomId, name, password, used: false };
    const attempt = ++this.connectAttempt;
    ensureSession()
      .then(() => {
        if (attempt === this.connectAttempt) this.openSocket(roomId, name, password);
      })
      .catch((err: unknown) => {
        if (attempt !== this.connectAttempt) return;
        this.set({ phase: 'closed', error: botCheckText(err), errorCode: 'session' });
      });
  }

  /** The server refused the socket for a missing / expired session: check again and reconnect once. */
  private retryWithNewSession(): void {
    const r = this.sessionRetry;
    if (!r || r.used) return;
    r.used = true;
    forgetSession();
    // the refused socket is closing: let its close event pass without ending the attempt
    this.ws = null;
    this.stopPing();
    const attempt = ++this.connectAttempt;
    ensureSession(true)
      .then(() => {
        if (attempt !== this.connectAttempt) return;
        this.set({ phase: 'connecting', error: null, errorCode: null, notice: null });
        this.openSocket(r.roomId, r.name, r.password);
      })
      .catch((err: unknown) => {
        if (attempt === this.connectAttempt) this.set({ phase: 'closed', error: botCheckText(err), errorCode: 'session' });
      });
  }

  private openSocket(roomId: string, name: string, password: string): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const q = `name=${encodeURIComponent(name)}&uid=${encodeURIComponent(browserUid())}` + (password ? `&pw=${encodeURIComponent(password)}` : '');
    const ws = new WebSocket(`${proto}//${location.host}${API}/rooms/${roomId}/ws?${q}`);
    this.ws = ws;
    const timer = setTimeout(() => {
      // no welcome yet: drop this socket (its close event is ignored once this.ws moves on)
      if (this.ws !== ws || this.view.phase !== 'connecting') return;
      this.ws = null;
      this.stopPing();
      ws.close();
      this.set({ phase: 'closed', error: CONNECT_TIMEOUT_TEXT, errorCode: 'timeout' });
    }, CONNECT_TIMEOUT_MS);
    ws.addEventListener('open', () => {
      this.sendRaw({ t: 'hello', name, protocol: NET_PROTOCOL_VERSION });
      this.stats = { serverRtt: null, msgsIn: 0, bytesIn: 0, msgsOut: 0, bytesOut: 0 };
      this.startPing();
    });
    ws.addEventListener('message', (ev) => {
      if (typeof ev.data !== 'string') return;
      this.stats.msgsIn++;
      this.stats.bytesIn += ev.data.length;
      let m: ServerMsg;
      try {
        m = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.handle(m);
    });
    ws.addEventListener('close', () => {
      clearTimeout(timer);
      if (this.ws !== ws) return;
      this.ws = null;
      this.stopPing();
      const wasPlaying = this.view.phase === 'playing';
      this.set({ phase: 'closed', notice: this.view.error ? null : tx('接続が切れました', 'Disconnected') });
      this.lastClosedError = this.view.error;
      this.lastClosedCode = this.view.errorCode;
      if (wasPlaying) this.game.onEnded?.('host-left');
    });
    ws.addEventListener('error', () => {
      if (this.view.phase === 'connecting') this.set({ error: tx('部屋に接続できませんでした', 'Could not connect to the room') });
    });
  }

  private startPing(): void {
    this.stopPing();
    const probe = () => {
      const n = ++this.pingSeq;
      this.pingSent.set(n, performance.now());
      if (this.pingSent.size > 10) this.pingSent.delete(this.pingSent.keys().next().value as number);
      this.sendRaw({ t: 'ping', n });
    };
    probe();
    this.pingTimer = setInterval(probe, 2000);
  }

  private stopPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.pingSent.clear();
  }

  private handle(m: ServerMsg): void {
    switch (m.t) {
      case 'pong': {
        const t0 = this.pingSent.get(m.n);
        if (t0 === undefined) return;
        this.pingSent.delete(m.n);
        const rtt = performance.now() - t0;
        this.stats.serverRtt = this.stats.serverRtt === null ? rtt : this.stats.serverRtt * 0.7 + rtt * 0.3;
        return;
      }
      case 'snap':
        this.game.onSnapshot?.(m);
        return;
      case 'st':
        this.game.onPlayerState?.(m.from, m.s);
        return;
      case 'ev':
        this.game.onEvent?.(m.from, m.e);
        return;
      case 'welcome':
        this.set({ phase: 'room', you: m.you, roster: m.roster, settings: m.settings, status: m.status, config: m.config });
        return;
      case 'roster':
        this.set({ roster: m.roster, settings: m.settings, status: m.status });
        this.game.onRoster?.(m.roster);
        return;
      case 'start':
        this.set({ phase: 'playing', status: 'playing', roster: m.roster, settings: m.settings });
        this.onStart?.(m);
        return;
      case 'ended':
        this.set({ phase: 'room', status: 'waiting', notice: m.reason === 'host-left' ? tx('ホストが退出したため試合は終了しました', 'The match ended because the host left') : tx('試合が終了しました', 'The match has ended') });
        this.game.onEnded?.(m.reason);
        return;
      case 'chat':
        this.set({ chat: [...this.view.chat.slice(-40), { name: m.name, text: m.text, at: Date.now(), mine: m.from === this.view.you }] });
        return;
      case 'error':
        if (m.code === 'session' && this.sessionRetry && !this.sessionRetry.used) {
          this.retryWithNewSession();
          return;
        }
        this.set({ error: ERROR_TEXT[m.code] ?? m.message, errorCode: m.code });
        return;
    }
  }

  sendRaw(m: ClientMsg): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const raw = JSON.stringify(m);
      this.ws.send(raw);
      this.stats.msgsOut++;
      this.stats.bytesOut += raw.length;
    }
  }

  setTeam(team: 0 | 1): void {
    this.sendRaw({ t: 'team', team });
  }

  updateSettings(settings: Partial<RoomSettings>): void {
    this.sendRaw({ t: 'settings', settings });
  }

  start(): void {
    this.sendRaw({ t: 'start' });
  }

  end(): void {
    this.sendRaw({ t: 'end' });
  }

  chat(text: string): void {
    const t = text.trim();
    if (t) this.sendRaw({ t: 'chat', text: t });
  }

  kick(cid: string): void {
    this.sendRaw({ t: 'kick', cid });
  }

  /** Host: close the room for everyone, then leave. */
  closeRoom(): void {
    this.sendRaw({ t: 'close' });
    this.close();
  }

  /** Why the last connection ended (kept across close() so the lobby can still show it). */
  public lastClosedError: string | null = null;
  public lastClosedCode: string | null = null;

  close(): void {
    this.connectAttempt++;
    this.stopPing();
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      try {
        ws.close(1000, 'leave');
      } catch {
        /* ignore */
      }
    }
    this.set({ phase: 'idle', roomId: null, you: null, roster: [], settings: null, status: 'waiting', error: null, errorCode: null, notice: null, chat: [] });
  }
}
