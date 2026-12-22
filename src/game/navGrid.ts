/**
 * Walkable navigation grid + A* path finding, generated from the same collision data the physics uses
 * (AABB colliders, walkable surfaces, terrain height). Pure TypeScript with no rendering, so the
 * multiplayer server can build and query the same grid.
 *
 * Layout: the map's XZ area is divided into square cells. Each cell holds one node per standing level
 * (terrain, a floor, a bridge deck, a ramp...). Node edges to the 8 neighbouring cells are worked out
 * lazily the first time A* looks at them (wall checks are expensive), then cached.
 */
import * as THREE from 'three';
import type { AABB, MapId, WalkableSurface } from './types';
import { getSupportHeightAt, groundHeightAt, stepOverHeight } from './worldMap';

export interface NavMapInput {
  mapId: MapId;
  colliders: AABB[];
  walkables: WalkableSurface[];
  playRadius: number;
  boundsShape: 'circle' | 'square';
}

export interface NavGridOptions {
  cellSize: number;
  /** Actor radius used for clearance (m). */
  radius: number;
  standHeight: number;
  crouchHeight: number;
  /** Max height change (m) between neighbouring nodes. */
  maxStep: number;
}

export const NAV_FLAG_CROUCH_ONLY = 1;

export interface NavGrid {
  map: NavMapInput;
  opts: NavGridOptions;
  minX: number;
  minZ: number;
  cellsX: number;
  cellsZ: number;
  /** CSR index: nodes of cell c are cellStart[c] .. cellStart[c+1]-1 */
  cellStart: Int32Array;
  nodeCell: Int32Array;
  nodeY: Float32Array;
  nodeFlags: Uint8Array;
  nodeCount: number;
  /** Per node and direction (0..7): neighbour node index, -1 none, -2 not yet evaluated. */
  edges: Int32Array;
  /** Collider index used by the fast wall test between neighbouring nodes. */
  colIndex: ColliderIndex;
  buildMs: number;
}

export interface NavPoint {
  x: number;
  y: number;
  z: number;
  crouch: boolean;
}

export interface NavPath {
  points: NavPoint[];
  /** false when the search gave up (expansion limit / unreachable) and returns the closest approach. */
  complete: boolean;
  expanded: number;
}

// 8 directions: dx, dz
const DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1],
];

const DEFAULT_CELL: Partial<Record<MapId, number>> = {
  tower: 0.5,
  complex: 0.5,
  metropolis: 0.75,
  jungle: 1.0,
  town: 0.75,
  village: 0.5,
  plant: 0.5,
  subway: 0.5,
};

export function defaultNavOptions(mapId: MapId): NavGridOptions {
  return {
    cellSize: DEFAULT_CELL[mapId] ?? 1.0,
    radius: 0.3,
    standHeight: 1.7,
    crouchHeight: 1.15,
    maxStep: 0.8,
  };
}

/**
 * Collider index bucketed by XZ cell and by height band, so multi-storey maps only look at the
 * geometry of the floors that matter for a query.
 */
export class ColliderIndex {
  private cells = new Map<number, AABB[]>();
  constructor(items: AABB[], private size = 3, private band = 3) {
    for (const it of items) {
      const x0 = Math.floor(it.minX / size), x1 = Math.floor(it.maxX / size);
      const z0 = Math.floor(it.minZ / size), z1 = Math.floor(it.maxZ / size);
      const y0 = Math.floor(it.minY / band), y1 = Math.floor(it.maxY / band);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
        const k = ((x * 4099 + z) * 1031) + y;
        let arr = this.cells.get(k);
        if (!arr) this.cells.set(k, (arr = []));
        arr.push(it);
      }
    }
  }
  query(x: number, z: number, r: number, yMin: number, yMax: number, out: Set<AABB>): Set<AABB> {
    out.clear();
    const s = this.size, b = this.band;
    const x0 = Math.floor((x - r) / s), x1 = Math.floor((x + r) / s);
    const z0 = Math.floor((z - r) / s), z1 = Math.floor((z + r) / s);
    const y0 = Math.floor(yMin / b), y1 = Math.floor(yMax / b);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) for (let cy = y0; cy <= y1; cy++) {
      const arr = this.cells.get(((cx * 4099 + cz) * 1031) + cy);
      if (arr) for (const it of arr) out.add(it);
    }
    return out;
  }
}

/** Simple 2D bucket index over AABB-like XZ rectangles. */
export class Buckets<T extends { minX: number; maxX: number; minZ: number; maxZ: number }> {
  private cells = new Map<number, T[]>();
  constructor(items: T[], private size: number) {
    for (const it of items) {
      const x0 = Math.floor(it.minX / size), x1 = Math.floor(it.maxX / size);
      const z0 = Math.floor(it.minZ / size), z1 = Math.floor(it.maxZ / size);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const k = x * 100003 + z;
          let arr = this.cells.get(k);
          if (!arr) this.cells.set(k, (arr = []));
          arr.push(it);
        }
      }
    }
  }
  query(x: number, z: number, r: number, out: Set<T>): Set<T> {
    out.clear();
    const x0 = Math.floor((x - r) / this.size), x1 = Math.floor((x + r) / this.size);
    const z0 = Math.floor((z - r) / this.size), z1 = Math.floor((z + r) / this.size);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = this.cells.get(cx * 100003 + cz);
        if (arr) for (const it of arr) out.add(it);
      }
    }
    return out;
  }
}

function surfaceY(w: WalkableSurface, x: number, z: number): number {
  if (w.rampAxis === 'x') return THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((x - w.minX) / (w.maxX - w.minX), 0, 1));
  if (w.rampAxis === 'z') return THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((z - w.minZ) / (w.maxZ - w.minZ), 0, 1));
  return w.yStart;
}

/** Height (m above foot) up to which the column at (x,z) is free for an actor of the given radius; Infinity if open. */
function headroom(colliders: Iterable<AABB>, x: number, z: number, foot: number, radius: number, limit: number): number {
  let free = Infinity;
  for (const b of colliders) {
    // Same step-over rule as resolveHorizontalCollision: low geometry under the feet does not block.
    const maxStep = stepOverHeight(b.tag);
    if (b.maxY <= foot + maxStep) continue;
    if (b.minY >= foot + limit) continue;
    const cx = Math.max(b.minX, Math.min(x, b.maxX));
    const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
    if ((x - cx) * (x - cx) + (z - cz) * (z - cz) >= radius * radius) continue;
    free = Math.min(free, Math.max(0, b.minY - foot));
  }
  return free;
}

export function buildNavGrid(map: NavMapInput, opts: NavGridOptions = defaultNavOptions(map.mapId)): NavGrid {
  const t0 = performance.now();
  const cell = opts.cellSize;
  const R = map.playRadius;
  const minX = -R, minZ = -R;
  const cellsX = Math.ceil((2 * R) / cell);
  const cellsZ = cellsX;
  const colBuckets = new ColliderIndex(map.colliders);
  const walkBuckets = new Buckets(map.walkables, 8);
  const tmpCol = new Set<AABB>();
  const tmpWalk = new Set<WalkableSurface>();

  const cellStart = new Int32Array(cellsX * cellsZ + 1);
  const ys: number[] = [];
  const flags: number[] = [];
  const cells: number[] = [];
  const cand: number[] = [];

  for (let cz = 0; cz < cellsZ; cz++) {
    for (let cx = 0; cx < cellsX; cx++) {
      const c = cz * cellsX + cx;
      cellStart[c] = ys.length;
      const x = minX + (cx + 0.5) * cell;
      const z = minZ + (cz + 0.5) * cell;
      if (map.boundsShape === 'circle' ? Math.hypot(x, z) > R - 0.6 : Math.max(Math.abs(x), Math.abs(z)) > R - 0.6) continue;

      // Candidate standing heights: terrain plus every walkable surface over this point.
      cand.length = 0;
      cand.push(groundHeightAt(map.mapId, x, z));
      walkBuckets.query(x, z, 0, tmpWalk);
      for (const w of tmpWalk) {
        if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
        cand.push(surfaceY(w, x, z));
      }
      cand.sort((a, b) => a - b);
      let lastY = -Infinity;
      for (const y0 of cand) {
        // An actor standing here must actually be supported at this height (not under a floor, not inside a ramp).
        const y = getSupportHeightAt(map.mapId, x, y0, z, map.walkables).y;
        if (Math.abs(y - y0) > 0.06) continue;
        if (y - lastY < 0.25) continue;
        colBuckets.query(x, z, opts.radius + 0.05, y, y + opts.standHeight, tmpCol);
        const free = headroom(tmpCol, x, z, y, opts.radius, opts.standHeight);
        if (free < opts.crouchHeight) continue;
        ys.push(y);
        flags.push(free < opts.standHeight ? NAV_FLAG_CROUCH_ONLY : 0);
        cells.push(c);
        lastY = y;
      }
    }
  }
  cellStart[cellsX * cellsZ] = ys.length;
  const nodeCount = ys.length;
  const edges = new Int32Array(nodeCount * 8).fill(-2);
  return {
    map,
    opts,
    minX,
    minZ,
    cellsX,
    cellsZ,
    cellStart,
    nodeCell: Int32Array.from(cells),
    nodeY: Float32Array.from(ys),
    nodeFlags: Uint8Array.from(flags),
    nodeCount,
    edges,
    colIndex: colBuckets,
    buildMs: performance.now() - t0,
  };
}

export function nodeX(g: NavGrid, n: number): number {
  return g.minX + ((g.nodeCell[n] % g.cellsX) + 0.5) * g.opts.cellSize;
}
export function nodeZ(g: NavGrid, n: number): number {
  return g.minZ + (Math.floor(g.nodeCell[n] / g.cellsX) + 0.5) * g.opts.cellSize;
}

/** Node in cell (cx,cz) whose height is closest to y within maxDy, or -1. */
function nodeAt(g: NavGrid, cx: number, cz: number, y: number, maxDy: number): number {
  if (cx < 0 || cz < 0 || cx >= g.cellsX || cz >= g.cellsZ) return -1;
  const c = cz * g.cellsX + cx;
  let best = -1, bestDy = maxDy;
  for (let n = g.cellStart[c]; n < g.cellStart[c + 1]; n++) {
    const dy = Math.abs(g.nodeY[n] - y);
    if (dy <= bestDy) { bestDy = dy; best = n; }
  }
  return best;
}

const _near = new Set<AABB>();

/** 2D segment vs rectangle (slab test on the XZ plane): entry parameter t in [0,1], or -1 if it misses. */
function segEnterRect(ax: number, az: number, bx: number, bz: number, r: AABB): number {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  if (Math.abs(dx) < 1e-9) { if (ax < r.minX || ax > r.maxX) return -1; }
  else {
    let u = (r.minX - ax) / dx, v = (r.maxX - ax) / dx;
    if (u > v) { const t = u; u = v; v = t; }
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return -1;
  }
  if (Math.abs(dz) < 1e-9) { if (az < r.minZ || az > r.maxZ) return -1; }
  else {
    let u = (r.minZ - az) / dz, v = (r.maxZ - az) / dz;
    if (u > v) { const t = u; u = v; v = t; }
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return -1;
  }
  return t0;
}

/**
 * Is the straight move between two standing spots free of walls / rails up to chest height?
 * Both ends are already known to have clearance, so only geometry crossing the segment matters;
 * terrain is continuous between neighbouring nodes and ramp step blocks are walked on, so both are skipped.
 */
function clearBetween(g: NavGrid, ax: number, ay: number, az: number, bx: number, by: number, bz: number, chest: number): boolean {
  const foot = Math.min(ay, by);
  const top = Math.max(ay, by) + chest;
  const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
  const half = Math.hypot(bx - ax, bz - az) * 0.5 + 0.1;
  g.colIndex.query(mx, mz, half, foot, top, _near);
  for (const b of _near) {
    if (b.tag === 'ramp') continue;
    if (b.maxY <= foot + 0.08 || b.minY >= top) continue;
    const t = segEnterRect(ax, az, bx, bz, b);
    if (t < 0) continue;
    // Same step-over rule as the physics, judged with the foot height where the move meets the box.
    const footAt = ay + (by - ay) * t;
    const maxStep = stepOverHeight(b.tag);
    if (b.maxY <= footAt + maxStep) continue;
    if (b.minY >= footAt + (top - Math.max(ay, by))) continue;
    return false;
  }
  return true;
}

/** Neighbour node of n in direction d (lazy, cached). */
export function neighbour(g: NavGrid, n: number, d: number): number {
  const k = n * 8 + d;
  const cached = g.edges[k];
  if (cached !== -2) return cached;
  let result = -1;
  const c = g.nodeCell[n];
  const cx = c % g.cellsX, cz = Math.floor(c / g.cellsX);
  const [dx, dz] = DIRS[d];
  const y = g.nodeY[n];
  const m = nodeAt(g, cx + dx, cz + dz, y, g.opts.maxStep);
  if (m >= 0) {
    let ok = true;
    if (dx !== 0 && dz !== 0) {
      // No corner cutting: both orthogonal neighbours must be walkable at a similar height.
      ok = nodeAt(g, cx + dx, cz, y, g.opts.maxStep) >= 0 && nodeAt(g, cx, cz + dz, y, g.opts.maxStep) >= 0;
    }
    if (ok) {
      const chest = (g.nodeFlags[n] | g.nodeFlags[m]) & NAV_FLAG_CROUCH_ONLY ? 0.95 : 1.3;
      ok = clearBetween(g, nodeX(g, n), y, nodeZ(g, n), nodeX(g, m), g.nodeY[m], nodeZ(g, m), chest);
    }
    if (ok) result = m;
  }
  g.edges[k] = result;
  return result;
}

/** Closest node to a world position: same cell first, then expanding rings. */
export function findNearestNode(g: NavGrid, x: number, y: number, z: number, maxRing = 6, maxDy = 2.0): number {
  const cell = g.opts.cellSize;
  const cx = Math.floor((x - g.minX) / cell), cz = Math.floor((z - g.minZ) / cell);
  let best = -1, bestScore = Infinity;
  for (let ring = 0; ring <= maxRing; ring++) {
    for (let ix = cx - ring; ix <= cx + ring; ix++) {
      for (let iz = cz - ring; iz <= cz + ring; iz++) {
        if (Math.max(Math.abs(ix - cx), Math.abs(iz - cz)) !== ring) continue;
        if (ix < 0 || iz < 0 || ix >= g.cellsX || iz >= g.cellsZ) continue;
        const c = iz * g.cellsX + ix;
        for (let n = g.cellStart[c]; n < g.cellStart[c + 1]; n++) {
          const dy = Math.abs(g.nodeY[n] - y);
          if (dy > maxDy) continue;
          const dh = Math.hypot(nodeX(g, n) - x, nodeZ(g, n) - z);
          const score = dh + dy * 2;
          if (score < bestScore) { bestScore = score; best = n; }
        }
      }
    }
    if (best >= 0 && ring >= 1) break;
  }
  return best;
}

// ---- A* ----------------------------------------------------------------------------------------

class MinHeap {
  private idx: number[] = [];
  private pri: number[] = [];
  get size(): number { return this.idx.length; }
  clear(): void { this.idx.length = 0; this.pri.length = 0; }
  push(i: number, p: number): void {
    const a = this.idx, b = this.pri;
    let k = a.length;
    a.push(i); b.push(p);
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (b[parent] <= p) break;
      a[k] = a[parent]; b[k] = b[parent];
      k = parent;
    }
    a[k] = i; b[k] = p;
  }
  pop(): number {
    const a = this.idx, b = this.pri;
    const top = a[0];
    const li = a.pop()!, lp = b.pop()!;
    const n = a.length;
    if (n > 0) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && b[c + 1] < b[c]) c++;
        if (b[c] >= lp) break;
        a[k] = a[c]; b[k] = b[c];
        k = c;
      }
      a[k] = li; b[k] = lp;
    }
    return top;
  }
}

interface SearchScratch {
  g: Float32Array;
  parent: Int32Array;
  stamp: Uint32Array;
  closed: Uint32Array;
  counter: number;
  heap: MinHeap;
}
const scratch = new WeakMap<NavGrid, SearchScratch>();

export interface FindPathOptions {
  /** Max nodes expanded before giving up (returns the best partial path). */
  maxExpand?: number;
  /** Let the path pass crouch-only gaps. */
  allowCrouch?: boolean;
  /** Straighten the path with line-of-sight shortcuts. */
  smooth?: boolean;
  /** Heuristic weight (>1 explores fewer nodes, paths up to that factor longer). */
  heuristicWeight?: number;
}

/**
 * An A* search that can be advanced a slice at a time (step) so long searches spread over frames.
 * Only one search per grid may be in progress at once (they share scratch buffers).
 */
export class PathSearch {
  done = false;
  result: NavPath | null = null;
  private s: SearchScratch;
  private run: number;
  private start: number;
  private goal: number;
  private w: number;
  private maxExpand: number;
  private expanded = 0;
  private best: number;
  private bestH: number;
  private gx = 0;
  private gz = 0;
  private gy = 0;

  constructor(
    private g: NavGrid,
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
    private o: FindPathOptions = {}
  ) {
    this.maxExpand = o.maxExpand ?? 20000;
    this.w = o.heuristicWeight ?? 1.3;
    this.start = findNearestNode(g, from.x, from.y, from.z);
    this.goal = findNearestNode(g, to.x, to.y, to.z, 10, 3.0);
    let s = scratch.get(g);
    if (!s) {
      s = {
        g: new Float32Array(g.nodeCount),
        parent: new Int32Array(g.nodeCount),
        stamp: new Uint32Array(g.nodeCount),
        closed: new Uint32Array(g.nodeCount),
        counter: 0,
        heap: new MinHeap(),
      };
      scratch.set(g, s);
    }
    this.s = s;
    this.run = ++s.counter;
    this.best = this.start;
    this.bestH = Infinity;
    if (this.start < 0 || this.goal < 0) {
      this.done = true;
      this.result = { points: [], complete: false, expanded: 0 };
      return;
    }
    this.gx = nodeX(g, this.goal);
    this.gz = nodeZ(g, this.goal);
    this.gy = g.nodeY[this.goal];
    s.heap.clear();
    s.g[this.start] = 0;
    s.parent[this.start] = -1;
    s.stamp[this.start] = this.run;
    this.bestH = this.h(this.start);
    s.heap.push(this.start, this.w * this.bestH);
  }

  private h(n: number): number {
    const dx = Math.abs(nodeX(this.g, n) - this.gx), dz = Math.abs(nodeZ(this.g, n) - this.gz);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz) + Math.abs(this.g.nodeY[n] - this.gy);
  }

  /** Expand up to `budget` nodes. Returns true once the search has finished (result is set). */
  step(budget: number): boolean {
    if (this.done) return true;
    const { g, s, run, o } = this;
    if (s.counter !== run) {
      // Another search reused the shared buffers: this one cannot continue.
      this.finish(false, this.best);
      return true;
    }
    const cell = g.opts.cellSize;
    let left = budget;
    while (s.heap.size > 0 && left-- > 0) {
      const n = s.heap.pop();
      if (s.closed[n] === run) continue;
      s.closed[n] = run;
      if (n === this.goal) { this.finish(true, n); return true; }
      const hn = this.h(n);
      if (hn < this.bestH) { this.bestH = hn; this.best = n; }
      if (++this.expanded > this.maxExpand) { this.finish(false, this.best); return true; }
      for (let d = 0; d < 8; d++) {
        const m = neighbour(g, n, d);
        if (m < 0 || s.closed[m] === run) continue;
        if (!o.allowCrouch && g.nodeFlags[m] & NAV_FLAG_CROUCH_ONLY) continue;
        const step = (d < 4 ? 1 : Math.SQRT2) * cell + Math.abs(g.nodeY[m] - g.nodeY[n]);
        const cost = s.g[n] + step * (g.nodeFlags[m] & NAV_FLAG_CROUCH_ONLY ? 2 : 1);
        if (s.stamp[m] !== run || cost < s.g[m]) {
          s.stamp[m] = run;
          s.g[m] = cost;
          s.parent[m] = n;
          s.heap.push(m, cost + this.w * this.h(m));
        }
      }
    }
    if (s.heap.size === 0) { this.finish(false, this.best); return true; }
    return false;
  }

  private finish(found: boolean, end: number): void {
    const { g, s } = this;
    const nodes: number[] = [];
    for (let n = end; n >= 0; n = s.parent[n]) {
      nodes.push(n);
      if (n === this.start) break;
    }
    nodes.reverse();
    let points = nodes.map((n) => ({ x: nodeX(g, n), y: g.nodeY[n], z: nodeZ(g, n), crouch: (g.nodeFlags[n] & NAV_FLAG_CROUCH_ONLY) !== 0 }));
    if (this.o.smooth !== false) points = smoothPath(g, points);
    this.result = { points, complete: found, expanded: this.expanded };
    this.done = true;
  }
}

/** Run a whole search at once (tests, debug tools). */
export function findPath(
  g: NavGrid,
  from: { x: number; y: number; z: number },
  to: { x: number; y: number; z: number },
  o: FindPathOptions = {}
): NavPath {
  const search = new PathSearch(g, from, to, o);
  while (!search.step(1 << 30)) { /* run to completion */ }
  return search.result!;
}

/**
 * Greedy string-pulling: from each kept point jump to the farthest later point reachable in a straight,
 * walkable line on (roughly) one level, so bots walk natural lines instead of grid zig-zags.
 */
export function smoothPath(g: NavGrid, pts: NavPoint[]): NavPoint[] {
  if (pts.length <= 2) return pts;
  const out: NavPoint[] = [pts[0]];
  let i = 0;
  while (i < pts.length - 1) {
    let j = Math.min(pts.length - 1, i + 12);
    for (; j > i + 1; j--) {
      if (straightWalkable(g, pts[i], pts[j])) break;
    }
    out.push(pts[j]);
    i = j;
  }
  return out;
}

function straightWalkable(g: NavGrid, a: NavPoint, b: NavPoint): boolean {
  if (a.crouch || b.crouch) return false;
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(len / (g.opts.cellSize * 0.5)));
  let prevY = a.y;
  for (let k = 1; k < steps; k++) {
    const t = k / steps;
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    const cx = Math.floor((x - g.minX) / g.opts.cellSize), cz = Math.floor((z - g.minZ) / g.opts.cellSize);
    const n = nodeAt(g, cx, cz, prevY, g.opts.maxStep * 0.75);
    if (n < 0 || g.nodeFlags[n] & NAV_FLAG_CROUCH_ONLY) return false;
    prevY = g.nodeY[n];
  }
  if (Math.abs(prevY - b.y) > g.opts.maxStep) return false;
  if (!clearBetween(g, a.x, a.y, a.z, b.x, b.y, b.z, 1.3)) return false;
  // The walker is ~0.7 m wide: the two side lines must be clear too, or the shortcut clips wall corners.
  const ox = len > 1e-6 ? ((b.z - a.z) / len) * SMOOTH_HALF_WIDTH : 0;
  const oz = len > 1e-6 ? (-(b.x - a.x) / len) * SMOOTH_HALF_WIDTH : 0;
  return (
    clearBetween(g, a.x + ox, a.y, a.z + oz, b.x + ox, b.y, b.z + oz, 1.3) &&
    clearBetween(g, a.x - ox, a.y, a.z - oz, b.x - ox, b.y, b.z - oz, 1.3)
  );
}
/** Half the width (m) of the corridor a smoothed path segment must keep clear (bot collision radius). */
const SMOOTH_HALF_WIDTH = 0.36;

/**
 * Total walkable floor area (m^2) across all levels; used e.g. to size teams per map.
 * `inside` limits the count to a play area (nodes whose x/z fail the test are skipped).
 */
export function walkableArea(g: NavGrid, inside?: (x: number, z: number) => boolean): number {
  const cellArea = g.opts.cellSize * g.opts.cellSize;
  if (!inside) return g.nodeCount * cellArea;
  let n = 0;
  for (let i = 0; i < g.nodeCount; i++) if (inside(nodeX(g, i), nodeZ(g, i))) n++;
  return n * cellArea;
}

/** Every node reachable from start (breadth-first over walkable edges). Used by tests and spawn checks. */
export function floodReachable(g: NavGrid, start: number, allowCrouch = false): Uint8Array {
  const seen = new Uint8Array(g.nodeCount);
  if (start < 0) return seen;
  const queue = new Int32Array(g.nodeCount);
  let head = 0, tail = 0;
  queue[tail++] = start;
  seen[start] = 1;
  while (head < tail) {
    const n = queue[head++];
    for (let d = 0; d < 8; d++) {
      const m = neighbour(g, n, d);
      if (m < 0 || seen[m]) continue;
      if (!allowCrouch && g.nodeFlags[m] & NAV_FLAG_CROUCH_ONLY) continue;
      seen[m] = 1;
      queue[tail++] = m;
    }
  }
  return seen;
}
