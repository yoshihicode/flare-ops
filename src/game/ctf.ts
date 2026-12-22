/**
 * Capture the Flag rules (pure, no three.js scene state) — shared by the single-player engine and,
 * later, the multiplayer server.
 *
 * Each team owns `flagsPerTeam` flags spread over its half of the map; only the other team can take
 * them. A flag is taken by kneeling next to it for `pickupSec`, carried by one soldier (one flag per
 * soldier), dropped where its carrier falls, and scores one point when brought to the carrier's own
 * goal — whatever the state of the carrier's own flags. Scored flags are gone (no respawn). Taking all
 * the other team's flags wins at once; at time-up more points win and equal points are a draw.
 */
import { GAME_TUNING } from './tuning';
import type { MapId } from './types';
import { type NavGrid, findNearestNode, floodReachable, nodeX, nodeZ } from './navGrid';
import { insidePlayArea, pickOpposingAnchor } from './elimination';

export type Side = 'ally' | 'enemy';
export interface Pt {
  x: number;
  y: number;
  z: number;
}

export type CtfFlagState = 'home' | 'carried' | 'dropped' | 'captured';
export interface CtfFlag {
  id: string;
  /** Team the flag belongs to (it is taken by the other team). */
  owner: Side;
  home: Pt;
  pos: Pt;
  state: CtfFlagState;
  /** Soldier carrying it ('player' or a bot id). */
  carrier: string | null;
}

export const other = (s: Side): Side => (s === 'ally' ? 'enemy' : 'ally');

export const ctfBaseRadius = (mapId: MapId): number => GAME_TUNING.ctf.baseNoEntryRadiusByMap[mapId] ?? GAME_TUNING.ctf.baseNoEntryRadius;

export function ctfFlagsPerTeam(mapId: MapId): number {
  const t = GAME_TUNING.ctf;
  return t.flagsPerTeamByMap[mapId] ?? t.flagsPerTeam;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * Flag sites for one team: candidates in its own territory (well nearer its own base than the other), at
 * least minBaseDist from its base (outside the spawn area) and reachable, spread as far apart as
 * possible (greedy farthest-point choice, the first being the one closest to the middle of the map).
 */
export function pickFlagSites(
  candidates: Pt[],
  ownBase: Pt,
  enemyBase: Pt,
  count: number,
  opts: { minBaseDist: number; reachable: (p: Pt) => boolean }
): Pt[] {
  const pool = candidates.filter((c) => {
    const dOwn = dist(c, ownBase);
    // Own territory: clearly nearer the own base than the other (not on the middle line).
    return dOwn >= opts.minBaseDist && dOwn < dist(c, enemyBase) * 0.75 && opts.reachable(c);
  });
  // Drop near-duplicates (several anchors often share a spot).
  const uniq: Pt[] = [];
  for (const c of pool) if (!uniq.some((u) => dist(u, c) < 4)) uniq.push(c);
  if (uniq.length === 0) return [];
  const chosen: Pt[] = [];
  // First: the one farthest from the own base (toward the front), so the team has a forward flag to hold.
  let first = uniq[0];
  for (const c of uniq) if (dist(c, ownBase) > dist(first, ownBase)) first = c;
  chosen.push(first);
  while (chosen.length < count && chosen.length < uniq.length) {
    let best: Pt | null = null;
    let bestScore = -Infinity;
    for (const c of uniq) {
      if (chosen.includes(c)) continue;
      const minD = Math.min(...chosen.map((k) => dist(k, c)), dist(c, ownBase) * 1.2);
      if (minD > bestScore) {
        bestScore = minD;
        best = c;
      }
    }
    if (!best) break;
    chosen.push(best);
  }
  return chosen;
}

export function makeFlags(sites: { ally: Pt[]; enemy: Pt[] }): CtfFlag[] {
  const out: CtfFlag[] = [];
  for (const owner of ['ally', 'enemy'] as const) {
    sites[owner].forEach((p, i) => {
      out.push({ id: `${owner}-flag-${i}`, owner, home: { ...p }, pos: { ...p }, state: 'home', carrier: null });
    });
  }
  return out;
}

/** Can a soldier of `side` start taking this flag (it lies on the ground and is the other team's)? */
export const canTake = (f: CtfFlag, side: Side): boolean => f.owner !== side && (f.state === 'home' || f.state === 'dropped');

export const flagCarriedBy = (flags: CtfFlag[], soldierId: string): CtfFlag | undefined =>
  flags.find((f) => f.state === 'carried' && f.carrier === soldierId);

/** Points of `side` = flags of the other team it has brought home. */
export const ctfScore = (flags: CtfFlag[], side: Side): number => flags.filter((f) => f.owner !== side && f.state === 'captured').length;

/** Flags still in play that belong to `side`. */
export const flagsLeft = (flags: CtfFlag[], side: Side): number => flags.filter((f) => f.owner === side && f.state !== 'captured').length;

/** At time-up: more points win, equal points are a draw (from the ally side's point of view). */
export function decideCtfTimeUp(allyScore: number, enemyScore: number): 'victory' | 'defeat' | 'draw' {
  if (allyScore > enemyScore) return 'victory';
  if (enemyScore > allyScore) return 'defeat';
  return 'draw';
}

/** Is p inside the no-entry area of a base (horizontal distance, on the base's own floor)? */
export const insideBaseZone = (p: Pt, base: Pt, radius: number): boolean =>
  Math.hypot(p.x - base.x, p.z - base.z) < radius && Math.abs(p.y - base.y) < GAME_TUNING.ctf.baseNoEntryHeight;

/** Move (x, z) out to the edge of a base's no-entry area if it is inside; returns the point. */
export function pushOutOfBaseZone(p: { x: number; z: number }, base: Pt, radius: number): { x: number; z: number } {
  const dx = p.x - base.x;
  const dz = p.z - base.z;
  const d = Math.hypot(dx, dz);
  if (d >= radius) return p;
  if (d < 1e-4) return { x: base.x + radius, z: base.z };
  const k = radius / d;
  return { x: base.x + dx * k, z: base.z + dz * k };
}

/**
 * Where a dropped flag ends up: where it fell, or — if that spot cannot be walked to by both teams
 * (water, a gap between buildings, the edge of the map) — the nearest spot that can.
 * `reachable[n]` is 1 for nav nodes reachable from both bases.
 */
export function placeDroppedFlag(g: NavGrid, reachable: Uint8Array, p: Pt, keepWithin = 1.6): Pt {
  const n = findNearestNode(g, p.x, p.y, p.z, 3, 1.8);
  if (n >= 0 && reachable[n] === 1 && Math.hypot(nodeX(g, n) - p.x, nodeZ(g, n) - p.z) <= keepWithin) {
    return { x: p.x, y: g.nodeY[n], z: p.z };
  }
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < g.nodeCount; i++) {
    if (reachable[i] !== 1) continue;
    const dx = nodeX(g, i) - p.x;
    const dz = nodeZ(g, i) - p.z;
    const dy = g.nodeY[i] - p.y;
    const score = dx * dx + dz * dz + dy * dy * 4;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best < 0) return { ...p };
  return { x: nodeX(g, best), y: g.nodeY[best], z: nodeZ(g, best) };
}

/** What the CTF layout needs from a built map. */
export interface CtfMapInput {
  mapId: MapId;
  playRadius: number;
  boundsShape: 'circle' | 'square';
  waypoints: Pt[];
  supplyPoints: Pt[];
  anchors: {
    playerSpawnDefault: Pt;
    allyFlagPos: Pt;
    enemyFlagPos: Pt;
    allyBotSpawns: Pt[];
    enemyBotSpawns: Pt[];
    domZones: Array<{ pos: Pt }>;
    extractIntelPositions: Pt[];
    defenseCorePos: Pt;
    /** If given, flags are chosen only from these spots. */
    ctfFlagSites?: Pt[];
  };
}

export interface CtfLayout {
  bases: { ally: Pt; enemy: Pt };
  sites: { ally: Pt[]; enemy: Pt[] };
  /** Nav nodes reachable from both bases. */
  reach: Uint8Array | null;
}

/**
 * Bases (A = the map's player spawn, B = the opposing anchor used by elimination) and the flag sites
 * of both teams, picked from the map's designed spots (waypoints, supply points, objective anchors);
 * nav-grid samples are added only when a side has too few designed spots.
 */
export function planCtfLayout(map: CtfMapInput, nav: NavGrid | null): CtfLayout {
  const t = GAME_TUNING.ctf;
  const a = map.anchors;
  const inside = (x: number, z: number) => insidePlayArea(x, z, map.playRadius, map.boundsShape, 3);
  const baseA = { ...a.playerSpawnDefault };
  const bp = pickOpposingAnchor(baseA, a.enemyBotSpawns, inside);
  const baseB = { x: bp.x, y: bp.y, z: bp.z };
  let reach: Uint8Array | null = null;
  if (nav) {
    const ra = floodReachable(nav, findNearestNode(nav, baseA.x, baseA.y, baseA.z));
    const rb = floodReachable(nav, findNearestNode(nav, baseB.x, baseB.y, baseB.z));
    reach = new Uint8Array(ra.length);
    for (let i = 0; i < ra.length; i++) reach[i] = ra[i] && rb[i] ? 1 : 0;
  }
  const reachable = (p: Pt) => {
    if (!nav || !reach) return true;
    const n = findNearestNode(nav, p.x, p.y, p.z, 3, 1.6);
    return n >= 0 && reach[n] === 1;
  };
  const count = ctfFlagsPerTeam(map.mapId);
  const designed: Pt[] = (a.ctfFlagSites && a.ctfFlagSites.length > 0
    ? a.ctfFlagSites
    : [
    ...map.waypoints,
    ...map.supplyPoints,
    a.allyFlagPos,
    a.enemyFlagPos,
    ...a.domZones.map((z) => z.pos),
    ...a.extractIntelPositions,
    a.defenseCorePos,
    ...a.allyBotSpawns,
    ...a.enemyBotSpawns,
  ]).filter((p) => inside(p.x, p.z));
  const opts = { minBaseDist: t.flagMinBaseDistByMap[map.mapId] ?? t.flagMinBaseDist, reachable };
  let ally = pickFlagSites(designed, baseA, baseB, count, opts);
  let enemy = pickFlagSites(designed, baseB, baseA, count, opts);
  if ((ally.length < count || enemy.length < count) && nav && reach) {
    const extra: Pt[] = [];
    const stride = Math.max(1, Math.floor(nav.nodeCount / 1500));
    for (let n = 0; n < nav.nodeCount; n += stride) {
      if (reach[n] === 1 && inside(nodeX(nav, n), nodeZ(nav, n))) extra.push({ x: nodeX(nav, n), y: nav.nodeY[n], z: nodeZ(nav, n) });
    }
    if (ally.length < count) ally = pickFlagSites([...designed, ...extra], baseA, baseB, count, opts);
    if (enemy.length < count) enemy = pickFlagSites([...designed, ...extra], baseB, baseA, count, opts);
  }
  return { bases: { ally: baseA, enemy: baseB }, sites: { ally, enemy }, reach };
}
