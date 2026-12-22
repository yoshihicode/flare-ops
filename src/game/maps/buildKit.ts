/**
 * Shared building kit for hand-built maps: static boxes batched into one InstancedMesh per material
 * (with colliders and walkable tops), floor slabs with holes, walls with door/window openings,
 * railings and enclosed switchback stair cores. Call flush() once at the end.
 */
import * as THREE from 'three';
import type { AABB, WalkableSurface } from '../types';
import type { WireframePalette } from '../materials';
import type { Rect } from '../metropolisLayout';

export interface BuildKitContext {
  palette: WireframePalette;
  group: THREE.Group;
  colliders: AABB[];
  walkables: WalkableSurface[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  addRamp: (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    yStart: number,
    yEnd: number,
    axis: 'x' | 'z',
    occluder: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    minSupportY?: number
  ) => void;
}

/** Materials used by stair cores (defaults: office interior). */
export interface StairMats {
  wall: THREE.Material;
  floor: THREE.Material;
  step: THREE.Material;
  cap: THREE.Material;
}

/** One wall opening along a wall: [a, b] along the wall, [lo, hi] above the storey's floor. */
export interface Opening {
  a: number;
  b: number;
  lo: number;
  hi: number;
}

export const WALL_T = 0.3;
export const SLAB_T = 0.3;
export const DOOR_H = 2.4;
export const WIN_LO = 1.0;
export const WIN_HI = 2.2;

/** Rectangle minus a list of holes, as non-overlapping rectangles. */
export function subtractRects(base: Rect, holes: Rect[]): Rect[] {
  let parts: Rect[] = [base];
  for (const h of holes) {
    const next: Rect[] = [];
    for (const r of parts) {
      if (h.x1 <= r.x0 || h.x0 >= r.x1 || h.z1 <= r.z0 || h.z0 >= r.z1) {
        next.push(r);
        continue;
      }
      const ix0 = Math.max(r.x0, h.x0);
      const ix1 = Math.min(r.x1, h.x1);
      if (h.z0 > r.z0) next.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: h.z0 });
      if (h.z1 < r.z1) next.push({ x0: r.x0, x1: r.x1, z0: h.z1, z1: r.z1 });
      const mz0 = Math.max(r.z0, h.z0);
      const mz1 = Math.min(r.z1, h.z1);
      if (ix0 > r.x0) next.push({ x0: r.x0, x1: ix0, z0: mz0, z1: mz1 });
      if (ix1 < r.x1) next.push({ x0: ix1, x1: r.x1, z0: mz0, z1: mz1 });
    }
    parts = next;
  }
  return parts.filter((r) => r.x1 - r.x0 > 0.05 && r.z1 - r.z0 > 0.05);
}

/** Windows every `spacing` metres between a and b, skipping anything that would overlap `keepClear`. */
export function windowRow(a: number, b: number, spacing: number, width: number, keepClear: Array<[number, number]> = []): Opening[] {
  const out: Opening[] = [];
  const n = Math.floor((b - a) / spacing);
  const start = a + ((b - a) - n * spacing) / 2 + spacing / 2;
  for (let i = 0; i < n; i++) {
    const c = start + i * spacing;
    const o = { a: c - width / 2, b: c + width / 2, lo: WIN_LO, hi: WIN_HI };
    if (o.a < a + 0.6 || o.b > b - 0.6) continue;
    if (keepClear.some(([k0, k1]) => o.b > k0 - 0.5 && o.a < k1 + 0.5)) continue;
    out.push(o);
  }
  return out;
}


export function createBuildKit(ctx: BuildKitContext) {
  const { palette, group, colliders, walkables, trackGeo, addRamp } = ctx;
  const P = palette;
  const defaultStairs: StairMats = { wall: P.officeWall, floor: P.officeFloor, step: P.occluderConcrete, cap: P.occluderConcrete };

  // ───────────────────────── Batched static boxes (one InstancedMesh per material) ─────────────────────────
  interface BatchedBox {
    cx: number;
    cy: number;
    cz: number;
    w: number;
    h: number;
    d: number;
  }
  const batches = new Map<THREE.Material, { boxes: BatchedBox[]; shadow: boolean }>();
  const box = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    mat: THREE.Material,
    opt: { collide?: boolean; walk?: boolean; minSupportY?: number; tag?: string; shadow?: boolean } = {}
  ) => {
    if (x1 - x0 <= 0.001 || y1 - y0 <= 0.001 || z1 - z0 <= 0.001) return;
    let b = batches.get(mat);
    if (!b) {
      b = { boxes: [], shadow: opt.shadow ?? true };
      batches.set(mat, b);
    }
    b.boxes.push({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, h: y1 - y0, d: z1 - z0 });
    if (opt.collide !== false) {
      colliders.push({
        minX: x0,
        maxX: x1,
        minY: y0,
        maxY: y1,
        minZ: z0,
        maxZ: z1,
        tag: opt.tag ?? (opt.walk ? 'slab' : undefined),
      });
    }
    if (opt.walk) {
      walkables.push({
        minX: x0,
        maxX: x1,
        minZ: z0,
        maxZ: z1,
        yStart: y1,
        yEnd: y1,
        minSupportY: opt.minSupportY ?? y1 - 0.8,
        slabBottomY: opt.collide !== false ? y0 : undefined,
      });
    }
  };

  /** Walkable floor slab (top at `top`) covering `r` minus holes. */
  const slab = (r: Rect, top: number, mat: THREE.Material, holes: Rect[] = [], walk = true, thick = SLAB_T) => {
    for (const p of subtractRects(r, holes)) {
      box(p.x0, p.x1, top - thick, top, p.z0, p.z1, mat, { walk, minSupportY: top - 0.8 });
    }
  };

  /** A wall at constant z from x0 to x1, one storey from y0, height h, with openings along x. */
  const wallZ = (z: number, x0: number, x1: number, y0: number, h: number, mat: THREE.Material, openings: Opening[] = [], t = WALL_T) => {
    const ops = [...openings].sort((p, q) => p.a - q.a);
    let cur = x0;
    for (const o of ops) {
      const a = Math.max(o.a, x0);
      const b = Math.min(o.b, x1);
      if (b <= a) continue;
      if (a > cur) box(cur, a, y0, y0 + h, z - t / 2, z + t / 2, mat);
      if (o.lo > 0) box(a, b, y0, y0 + o.lo, z - t / 2, z + t / 2, mat);
      if (o.hi < h) box(a, b, y0 + o.hi, y0 + h, z - t / 2, z + t / 2, mat);
      cur = Math.max(cur, b);
    }
    if (cur < x1) box(cur, x1, y0, y0 + h, z - t / 2, z + t / 2, mat);
  };
  /** A wall at constant x from z0 to z1 (openings along z). */
  const wallX = (x: number, z0: number, z1: number, y0: number, h: number, mat: THREE.Material, openings: Opening[] = [], t = WALL_T) => {
    const ops = [...openings].sort((p, q) => p.a - q.a);
    let cur = z0;
    for (const o of ops) {
      const a = Math.max(o.a, z0);
      const b = Math.min(o.b, z1);
      if (b <= a) continue;
      if (a > cur) box(x - t / 2, x + t / 2, y0, y0 + h, cur, a, mat);
      if (o.lo > 0) box(x - t / 2, x + t / 2, y0, y0 + o.lo, a, b, mat);
      if (o.hi < h) box(x - t / 2, x + t / 2, y0 + o.hi, y0 + h, a, b, mat);
      cur = Math.max(cur, b);
    }
    if (cur < z1) box(x - t / 2, x + t / 2, y0, y0 + h, cur, z1, mat);
  };
  const door = (a: number, b: number, hi = DOOR_H): Opening => ({ a, b, lo: 0, hi });

  /** Low wall / railing 1.1m high along a rectangle edge segment. */
  const railZ = (z: number, x0: number, x1: number, y: number, mat = P.occluderMetal, h = 1.1) =>
    box(x0, x1, y, y + h, z - 0.08, z + 0.08, mat);
  const railX = (x: number, z0: number, z1: number, y: number, mat = P.occluderMetal, h = 1.1) =>
    box(x - 0.08, x + 0.08, y, y + h, z0, z1, mat);

  /**
   * Enclosed switchback stair core along z: lanes A (outer) and B (inner) side by side across x,
   * flights alternate A(+z), B(−z), A(+z)… Landings span both lanes at the end each flight arrives.
   * Doors on the inner side open at each level's landing end. Returns the core's footprint.
   */
  const stairCoreZ = (
    x0: number,
    z0: number,
    innerSide: 'east' | 'west',
    levels: number[],
    run: number,
    capAbove = 2.6,
    sm: StairMats = defaultStairs,
    /** Levels (indices) that get a door on the inner side; default: every level. */
    doorLevels?: number[],
    /** Landing depth (m); the doors are as wide as the landing minus 0.2. */
    landing = 1.6
  ): Rect => {
    const laneW = 1.8;
    const W = 2 * WALL_T + 2 * laneW + 0.2;
    const L = 2 * WALL_T + 2 * landing + run;
    const r: Rect = { x0, x1: x0 + W, z0, z1: z0 + L };
    const zi0 = z0 + WALL_T;
    const zi1 = z0 + L - WALL_T;
    const rampZ0 = zi0 + landing;
    const rampZ1 = rampZ0 + run;
    // Inner lane is next to the building's interior.
    const outerFirst = innerSide === 'east';
    const laneA = outerFirst ? [x0 + WALL_T, x0 + WALL_T + laneW] : [x0 + W - WALL_T - laneW, x0 + W - WALL_T];
    const laneB = outerFirst ? [x0 + W - WALL_T - laneW, x0 + W - WALL_T] : [x0 + WALL_T, x0 + WALL_T + laneW];
    const top = levels[levels.length - 1];
    const wallTop = top + capAbove;
    const base = levels[0];
    for (let i = 0; i < levels.length - 1; i++) {
      const lane = i % 2 === 0 ? laneA : laneB;
      const up = i % 2 === 0;
      addRamp(lane[0], lane[1], rampZ0, rampZ1, up ? levels[i] : levels[i + 1], up ? levels[i + 1] : levels[i], 'z', sm.step, P.lineSlate, levels[i] - 0.6);
      // Solid stepped fill under the first two flights (down to the base), so nobody walks underneath the
      // stairs and the nav grid has no ground nodes there. Higher up, the space under a flight is the
      // headroom of the flight two below it, so it stays open.
      if (i > 1) continue;
      const floorBelow = base;
      const segs = 6;
      for (let k = 0; k < segs; k++) {
        const za = rampZ0 + ((rampZ1 - rampZ0) * k) / segs;
        const zb = rampZ0 + ((rampZ1 - rampZ0) * (k + 1)) / segs;
        // ramp height at the segment's low end
        const tLow = up ? k / segs : 1 - (k + 1) / segs;
        const hLow = levels[i] + (levels[i + 1] - levels[i]) * tLow - 0.5; // well clear of the walking surface (collision radius × slope)
        if (hLow - floorBelow > 0.3) box(lane[0], lane[1], floorBelow, hLow, za, zb, sm.wall, { shadow: false });
      }
    }
    for (let k = 1; k < levels.length; k++) {
      const atPlusZ = (k - 1) % 2 === 0;
      const lz0 = atPlusZ ? rampZ1 : zi0;
      const lz1 = atPlusZ ? zi1 : rampZ0;
      box(x0 + WALL_T, x0 + W - WALL_T, levels[k] - SLAB_T, levels[k], lz0, lz1, sm.floor, { walk: true, minSupportY: levels[k] - 0.8 });
    }
    // Divider between lanes (not across the landings).
    const midX = (laneA[0] + laneA[1] + laneB[0] + laneB[1]) / 4;
    box(midX - 0.1, midX + 0.1, base, wallTop, rampZ0, rampZ1, sm.wall);
    // Walls: outer side solid, ends solid, inner side with a door at each level's landing end.
    const outerX = innerSide === 'east' ? x0 + WALL_T / 2 : x0 + W - WALL_T / 2;
    const innerX = innerSide === 'east' ? x0 + W - WALL_T / 2 : x0 + WALL_T / 2;
    wallX(outerX, z0, z0 + L, base, wallTop - base, sm.wall);
    wallZ(z0 + WALL_T / 2, x0, x0 + W, base, wallTop - base, sm.wall);
    wallZ(z0 + L - WALL_T / 2, x0, x0 + W, base, wallTop - base, sm.wall);
    for (let k = 0; k < levels.length; k++) {
      const yb = levels[k];
      const yt = k + 1 < levels.length ? levels[k + 1] : wallTop;
      const atPlusZ = k > 0 && (k - 1) % 2 === 0;
      const dz0 = atPlusZ ? rampZ1 + 0.1 : zi0 + 0.1;
      const dz1 = atPlusZ ? zi1 - 0.1 : rampZ0 - 0.1;
      const hasDoor = !doorLevels || doorLevels.includes(k);
      wallX(innerX, z0, z0 + L, yb, yt - yb, sm.wall, hasDoor ? [door(dz0, dz1)] : []);
      // Floor under the doorway (the wall's thickness), so a floor slab whose hole is the core's whole
      // footprint still meets the landing without a gap.
      if (hasDoor && k > 0) box(innerX - WALL_T / 2 - 0.05, innerX + WALL_T / 2 + 0.05, yb - SLAB_T, yb, dz0, dz1, sm.floor, { walk: true, shadow: false });
    }
    box(x0, x0 + W, wallTop, wallTop + 0.3, z0, z0 + L, sm.cap);
    return r;
  };

  /** Build the instanced meshes; call once after every box has been added. */
  const flush = () => {
    const unit = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const dummy = new THREE.Object3D();
    batches.forEach((b, mat) => {
      const inst = new THREE.InstancedMesh(unit, mat, b.boxes.length);
      inst.castShadow = b.shadow;
      inst.receiveShadow = true;
      b.boxes.forEach((bx, i) => {
        dummy.position.set(bx.cx, bx.cy, bx.cz);
        dummy.scale.set(bx.w, bx.h, bx.d);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      group.add(inst);
    });
  };

  return { box, slab, wallX, wallZ, door, railX, railZ, stairCoreZ, flush };
}
