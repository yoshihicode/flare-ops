/**
 * FLARE OPS multiplayer wire protocol, shared by the browser and the Cloudflare Worker.
 *
 * Topology: one Durable Object per room relays JSON messages over WebSockets. The room creator (the
 * host) runs the full simulation (bots, damage, rules); the other players send their own state to the
 * host and draw everything else from the host's snapshots. A second Durable Object keeps the lobby list.
 *
 * Teams on the wire are 0 / 1 in the host's frame: 0 = the host's side.
 */

export const NET_PROTOCOL_VERSION = 1;

/** Modes in which players may join a match already running. */
export const NET_JOIN_IN_PROGRESS_MODES: NetMode[] = ['tdm', 'domination', 'ctf'];

/** Modes playable online in this version. */
export type NetMode = 'tdm' | 'annihilation' | 'domination' | 'ctf';
export const NET_MODES: NetMode[] = ['tdm', 'annihilation', 'domination', 'ctf'];

/** Maps allowed online (same ids as the game's MapId). */
export const NET_MAPS = [
  'valley', 'citadel', 'harbor', 'metropolis', 'tower', 'complex', 'jungle', 'town', 'village', 'plant', 'subway',
] as const;
export type NetMapId = (typeof NET_MAPS)[number];

/** Defaults when the Worker has no configured value. */
export const DEFAULT_MAX_PLAYERS_PER_ROOM = 8;
export const DEFAULT_MAX_BOTS_PER_ROOM = 20;

/** Limits the server enforces (from cloudflare.config.ts). */
export interface ServerConfig {
  maxPlayersPerRoom: number;
  maxBotsPerRoom: number;
  protocol: number;
  /** Turnstile site key when bot protection is on (null = off). */
  turnstileSiteKey: string | null;
}

/** What the room creator chooses. */
export interface RoomSettings {
  name: string;
  map: NetMapId;
  mode: NetMode;
  /** Human players allowed in the room (2..maxPlayersPerRoom). */
  maxPlayers: number;
  /** Bots added by the host, split evenly between the teams (0..maxBotsPerRoom). */
  bots: number;
}

export type RoomStatus = 'waiting' | 'playing';

/** A room as shown in the lobby list. */
export interface RoomSummary extends RoomSettings {
  id: string;
  players: number;
  /** a password is needed to join */
  locked: boolean;
  status: RoomStatus;
  hostName: string;
  updatedAt: number;
}

export interface RosterEntry {
  cid: string;
  name: string;
  /** 0 = host's side, 1 = the other side. */
  team: 0 | 1;
  host: boolean;
}

/** Compact per-actor state (numbers rounded to cm / mrad by the sender). */
export interface ActorState {
  /** bot id, or "p:<cid>" for a player */
  id: string;
  team: 0 | 1;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** 0 stand, 1 crouch, 2 prone */
  st: 0 | 1 | 2;
  /** weapon id */
  w: string;
  alive: boolean;
  /** bit flags: 1 moving, 2 sprinting, 4 aiming, 8 reloading */
  f: number;
  name?: string;
}

/** A player's own state, sent to the host ~20 times a second. */
export interface PlayerStateMsg {
  t: 'st';
  s: ActorState;
}

/** The host's world snapshot, broadcast ~20 times a second. */
export interface SnapshotMsg {
  t: 'snap';
  seq: number;
  /** host match clock (s) */
  tm: number;
  a: ActorState[];
  /** team scores in host frame [team0, team1] */
  sc: [number, number];
  /**
   * Effects since the last snapshot, for drawing only:
   *   ['s', ox, oy, oz, dx, dy, dz, team, ownerId, weapon]  a round fired (tracer + sound)
   *   ['g', kind, ox, oy, oz, vx, vy, vz, fuse, ownerId]   a grenade thrown (0 frag, 1 smoke)
   */
  fx?: (string | number)[][];
  /**
   * Elimination round state (host frame):
   * [round, timeLeftSec, radarShowing 0/1, roundOver 0/1, banner 'w'|'l'|'d'|'', history e.g. "wld", teamSize]
   */
  el?: [number, number, number, number, string, string, number];
  /**
   * Objectives (host frame).
   * Domination: z = per zone [owner 0/1/-1, progress -100..100 (+ = team 0), contested 0/1].
   * CTF: f = per flag (same order on every machine) [state 'h'|'c'|'d'|'x', x, y, z, carrierId|''],
   *      t = seconds left (-1 = no limit).
   */
  ob?: { z?: [number, number, number][]; f?: [string, number, number, number, string][]; t?: number };
}

/** Host → everyone: the match starts (or restarts) with these teams and spawn sides. */
export interface StartMsg {
  t: 'start';
  settings: RoomSettings;
  roster: RosterEntry[];
  seed: number;
}

// ---------------------------------------------------------------- client → server
export type ClientMsg =
  | { t: 'hello'; name: string; protocol: number }
  | { t: 'team'; team: 0 | 1 }
  | { t: 'settings'; settings: Partial<RoomSettings> }
  | { t: 'start' }
  | { t: 'end' }
  | { t: 'chat'; text: string }
  /** host only: close the room for everyone */
  | { t: 'close' }
  /** host only: remove a player (they cannot come back to this room) */
  | { t: 'kick'; cid: string }
  /** round-trip probe answered by the room itself (not relayed) */
  | { t: 'ping'; n: number }
  | PlayerStateMsg
  | SnapshotMsg
  | { t: 'ev'; to?: string; e: unknown };

// ---------------------------------------------------------------- server → client
export type ServerMsg =
  | { t: 'welcome'; you: string; settings: RoomSettings; roster: RosterEntry[]; status: RoomStatus; config: ServerConfig }
  | { t: 'roster'; roster: RosterEntry[]; settings: RoomSettings; status: RoomStatus }
  | StartMsg
  | { t: 'ended'; reason: 'host' | 'host-left' }
  | { t: 'chat'; from: string; name: string; text: string }
  | { t: 'error'; code: string; message: string }
  | { t: 'pong'; n: number }
  | (PlayerStateMsg & { from: string })
  | SnapshotMsg
  | { t: 'ev'; from: string; e: unknown };

/** Clamp / sanitise settings coming from a client against the server limits. */
export function sanitizeSettings(input: Partial<RoomSettings>, cfg: ServerConfig, base?: RoomSettings): RoomSettings {
  const b: RoomSettings = base ?? { name: 'ROOM', map: 'harbor', mode: 'tdm', maxPlayers: Math.min(4, cfg.maxPlayersPerRoom), bots: 8 };
  const name = typeof input.name === 'string' ? input.name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) : b.name;
  const map = NET_MAPS.includes(input.map as NetMapId) ? (input.map as NetMapId) : b.map;
  const mode = NET_MODES.includes(input.mode as NetMode) ? (input.mode as NetMode) : b.mode;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : d);
  const maxPlayers = Math.max(2, Math.min(cfg.maxPlayersPerRoom, num(input.maxPlayers, b.maxPlayers)));
  const bots = Math.max(0, Math.min(cfg.maxBotsPerRoom, num(input.bots, b.bots)));
  return { name: name || b.name, map, mode, maxPlayers, bots };
}

export function sanitizeName(v: unknown): string {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) : '';
  return s || 'PLAYER';
}
