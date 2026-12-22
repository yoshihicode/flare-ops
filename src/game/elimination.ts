/**
 * Elimination (殲滅戦) rules as pure functions: team size from map area, round and match results,
 * spawn-point selection on the navigation grid. No three.js scene or HUD access, so a multiplayer
 * server can run the same rules.
 */
import { GAME_TUNING } from './tuning';
import type { MapId } from './types';
import { NAV_FLAG_CROUCH_ONLY, NavGrid, nodeX, nodeZ } from './navGrid';

type ElimTuning = typeof GAME_TUNING.elimination;
export type Side = 'ally' | 'enemy';
export type RoundResult = Side | 'draw';
export type MatchResult = 'victory' | 'defeat' | 'draw';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Walkable area (m^2, all floors) of each map's elimination play area, as measured from the navigation
 * grid. Used by the briefing screen before a map is loaded; the engine uses its live measurement and a
 * test keeps this table in step with it.
 */
export const ELIMINATION_WALKABLE_AREA: Record<MapId, number> = {
  valley: 62756,
  citadel: 64426,
  harbor: 61640,
  metropolis: 44350,
  tower: 22345,
  complex: 26021,
  jungle: 70149,
  town: 64002,
  village: 38044,
  plant: 29294,
  subway: 14787,
};

/** Play area: the map's own bounds, or a circle around the centre for maps listed in playAreaRadiusByMap. */
export function eliminationPlayArea(
  mapId: MapId,
  mapRadius: number,
  mapShape: 'circle' | 'square',
  tuning: ElimTuning = GAME_TUNING.elimination
): { radius: number; shape: 'circle' | 'square'; restricted: boolean } {
  const r = tuning.playAreaRadiusByMap[mapId];
  if (r !== undefined && r < mapRadius) return { radius: r, shape: 'circle', restricted: true };
  return { radius: mapRadius, shape: mapShape, restricted: false };
}

export function insidePlayArea(x: number, z: number, radius: number, shape: 'circle' | 'square', margin = 0): boolean {
  return shape === 'square'
    ? Math.abs(x) <= radius - margin && Math.abs(z) <= radius - margin
    : Math.hypot(x, z) <= radius - margin;
}

/** Players per team for a map with the given walkable area (the human player counts as one of them). */
export function computeTeamSize(walkableArea: number, mapId: MapId, tuning: ElimTuning = GAME_TUNING.elimination): number {
  const override = tuning.teamSizeOverrideByMap[mapId];
  if (override !== undefined) return Math.max(1, Math.round(override));
  const indoor = tuning.indoorFactorByMap[mapId] ?? 1.0;
  const raw = Math.round((walkableArea * indoor) / tuning.areaPerSoldier / 2);
  return Math.min(tuning.maxTeamSize, Math.max(tuning.minTeamSize, raw));
}

/**
 * Result of the round so far, checked once per frame after all damage has been applied.
 * Both teams wiped in the same frame (e.g. one grenade) is a draw. On time-out the side with more
 * survivors wins, equal numbers draw. null = the round goes on.
 */
export function decideRoundResult(allyAlive: number, enemyAlive: number, timeUp: boolean): RoundResult | null {
  if (allyAlive <= 0 && enemyAlive <= 0) return 'draw';
  if (enemyAlive <= 0) return 'ally';
  if (allyAlive <= 0) return 'enemy';
  if (timeUp) return allyAlive > enemyAlive ? 'ally' : enemyAlive > allyAlive ? 'enemy' : 'draw';
  return null;
}

/** Match result after `roundsPlayed` rounds, or null to play another round. Drawn rounds score nothing. */
export function decideMatchResult(
  allyScore: number,
  enemyScore: number,
  roundsPlayed: number,
  tuning: ElimTuning = GAME_TUNING.elimination
): MatchResult | null {
  if (allyScore >= tuning.roundsToWin) return 'victory';
  if (enemyScore >= tuning.roundsToWin) return 'defeat';
  if (roundsPlayed >= tuning.maxRounds) {
    return allyScore > enemyScore ? 'victory' : enemyScore > allyScore ? 'defeat' : 'draw';
  }
  return null;
}

/** The two sides alternate spawn areas every round: odd rounds ally = A, even rounds ally = B. */
export function sidesForRound(round: number): { ally: 'A' | 'B'; enemy: 'A' | 'B' } {
  return round % 2 === 1 ? { ally: 'A', enemy: 'B' } : { ally: 'B', enemy: 'A' };
}

/**
 * Opposing spawn anchor for side A: the candidate farthest away horizontally, preferring the same height
 * and penalising large height differences so a 10-storey tower does not put one team on the roof.
 */
export function pickOpposingAnchor(a: Vec3Like, candidates: Vec3Like[], inside: (x: number, z: number) => boolean): Vec3Like {
  let best: Vec3Like | null = null;
  let bestScore = -Infinity;
  for (const c of candidates) {
    if (!inside(c.x, c.z)) continue;
    const horiz = Math.hypot(c.x - a.x, c.z - a.z);
    const dy = Math.abs(c.y - a.y);
    const score = horiz - dy * 0.5 - Math.max(0, dy - 8) * 3;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best ?? candidates[0] ?? a;
}

export interface SpawnSelectOptions {
  /** Distinct spawn points at least this far apart (m). */
  spacing: number;
  /** Search radius limit (m) around the anchor. */
  maxRadius: number;
  /** Only nodes within this height (m) of the anchor (same floor). */
  floorTolerance?: number;
  inside: (x: number, z: number) => boolean;
  /** Nodes that belong to the map's main connected area (1 = usable). */
  reachable?: Uint8Array;
  random?: () => number;
}

/**
 * Picks `count` standing nodes around an anchor, spaced at least `spacing` apart, on the anchor's floor
 * and inside the play area. The search ring grows until enough points are found; if the area is too
 * cramped the spacing is relaxed rather than returning fewer points.
 */
export function selectSpawnPoints(g: NavGrid, anchor: Vec3Like, count: number, opt: SpawnSelectOptions): Vec3Like[] {
  const rnd = opt.random ?? Math.random;
  const tol = opt.floorTolerance ?? 1.2;
  const cs = g.opts.cellSize;
  const pick = (radius: number, spacing: number): Vec3Like[] => {
    const cx0 = Math.max(0, Math.floor((anchor.x - radius - g.minX) / cs));
    const cx1 = Math.min(g.cellsX - 1, Math.floor((anchor.x + radius - g.minX) / cs));
    const cz0 = Math.max(0, Math.floor((anchor.z - radius - g.minZ) / cs));
    const cz1 = Math.min(g.cellsZ - 1, Math.floor((anchor.z + radius - g.minZ) / cs));
    const cand: Array<{ p: Vec3Like; key: number }> = [];
    for (let cz = cz0; cz <= cz1; cz++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * g.cellsX + cx;
        for (let n = g.cellStart[c]; n < g.cellStart[c + 1]; n++) {
          if (g.nodeFlags[n] & NAV_FLAG_CROUCH_ONLY) continue;
          if (opt.reachable && !opt.reachable[n]) continue;
          const y = g.nodeY[n];
          if (Math.abs(y - anchor.y) > tol) continue;
          const x = nodeX(g, n);
          const z = nodeZ(g, n);
          const d = Math.hypot(x - anchor.x, z - anchor.z);
          if (d > radius || !opt.inside(x, z)) continue;
          // Nearest first, with jitter so spawns differ from round to round.
          cand.push({ p: { x, y, z }, key: d + rnd() * spacing * 2 });
        }
      }
    }
    cand.sort((a, b) => a.key - b.key);
    const out: Vec3Like[] = [];
    const sp2 = spacing * spacing;
    for (const { p } of cand) {
      if (out.every((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 >= sp2)) {
        out.push(p);
        if (out.length >= count) break;
      }
    }
    return out;
  };

  let best: Vec3Like[] = [];
  for (let r = Math.min(8, opt.maxRadius); ; r = Math.min(opt.maxRadius, r * 1.5)) {
    best = pick(r, opt.spacing);
    if (best.length >= count || r >= opt.maxRadius) break;
  }
  for (let spacing = opt.spacing * 0.7; best.length < count && spacing > 0.6; spacing *= 0.7) {
    best = pick(opt.maxRadius, spacing);
  }
  while (best.length < count) best.push({ ...(best[best.length % Math.max(1, best.length)] ?? anchor) });
  return best;
}
