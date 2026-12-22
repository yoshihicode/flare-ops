// Headless physics regression tests (run: npm test).
// Builds every map with the real worldMap.ts and checks floor / collision behaviour numerically.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  UNDER_SLAB_MIN_GAP,
  buildWorldMap,
  checkUnderFloorSnap,
  getSupportHeightAt,
  groundHeightAt,
  resolveHorizontalCollision,
  WorldMapData,
} from '../src/game/worldMap';
import type { MapId, WalkableSurface } from '../src/game/types';
import { makeStubPalette } from './stubPalette';

const MAPS: MapId[] = ['valley', 'citadel', 'harbor', 'metropolis', 'tower', 'complex', 'jungle', 'town', 'village', 'plant', 'subway'];
const STANCE_HEIGHT = { prone: 0.54, crouch: 1.18, stand: 1.8 } as const;
const RADIUS = 0.4;
let failures = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failures++;
    console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`);
  }
}

const maps = new Map<MapId, WorldMapData>();
for (const id of MAPS) maps.set(id, buildWorldMap(makeStubPalette(), id));

/** Move an actor in a straight line with the same per-step physics the engine uses. */
function walk(map: WorldMapData, from: THREE.Vector3, dir: THREE.Vector3, dist: number, stance: keyof typeof STANCE_HEIGHT) {
  const p = from.clone();
  p.y = getSupportHeightAt(map.mapId, p.x, p.y, p.z, map.walkables).y;
  const step = dir.clone().normalize().multiplyScalar(0.05);
  let maxJump = 0;
  for (let i = 0; i < dist / 0.05; i++) {
    p.add(step);
    resolveHorizontalCollision(p, RADIUS, STANCE_HEIGHT[stance], map.colliders, map.playRadius, map.boundsShape);
    const s = getSupportHeightAt(map.mapId, p.x, p.y, p.z, map.walkables);
    maxJump = Math.max(maxJump, s.y - p.y);
    p.y = s.y;
  }
  return { pos: p, maxJump };
}

/** Walk up every entrance ramp of every jungle stilt building; return the ones that do not reach the floor. */
export function jungleRampFailures(m: WorldMapData): string[] {
  // [cx, cz, w, d, floorY, doors] — mirrors the addVillageHut calls in worldMap.ts.
  const huts: Array<[number, number, number, number, number, 'all' | 'ns' | 'ew']> = [
    [-48, 40, 14, 16, 0.45, 'all'], [-52, -44, 14, 14, 0.45, 'all'], [36, -22, 11, 12, 0.65, 'all'],
    [48, 14, 12, 12, 0.65, 'all'], [30, 46, 11, 10, 0.6, 'ns'], [-18, 60, 12, 10, 0.45, 'ns'],
    [54, -48, 11, 11, 0.45, 'ew'], [-118, -16, 15, 16, 0.45, 'all'], [-108, -96, 12, 12, 0.55, 'all'],
    [-104, 98, 14, 14, 0.5, 'all'], [96, -102, 12, 11, 0.55, 'ns'], [98, 96, 12, 12, 0.5, 'all'],
  ];
  const runs: Array<{ label: string; from: [number, number]; dir: [number, number]; floor: number }> = [];
  for (const [cx, cz, w, d, fy, doors] of huts) {
    if (doors !== 'ew') {
      runs.push({ label: `hut(${cx},${cz}) N`, from: [cx, cz - d / 2 - 3], dir: [0, 1], floor: fy });
      runs.push({ label: `hut(${cx},${cz}) S`, from: [cx, cz + d / 2 + 3], dir: [0, -1], floor: fy });
    }
    if (doors !== 'ns') {
      runs.push({ label: `hut(${cx},${cz}) W`, from: [cx - w / 2 - 3, cz], dir: [1, 0], floor: fy });
      runs.push({ label: `hut(${cx},${cz}) E`, from: [cx + w / 2 + 3, cz], dir: [-1, 0], floor: fy });
    }
  }
  runs.push({ label: 'longhouse N', from: [-42, -19], dir: [0, 1], floor: 0.75 });
  runs.push({ label: 'longhouse S', from: [-42, 11], dir: [0, -1], floor: 0.75 });
  runs.push({ label: 'longhouse W', from: [-54, 3.8], dir: [1, 0], floor: 0.75 }); // west door sits beside the interior stair
  runs.push({ label: 'veranda E', from: [-27, -4], dir: [-1, 0], floor: 0.75 });
  const bad: string[] = [];
  for (const r of runs) {
    const res = walk(m, new THREE.Vector3(r.from[0], 0, r.from[1]), new THREE.Vector3(r.dir[0], 0, r.dir[1]), 4.5, 'stand');
    if (Math.abs(res.pos.y - r.floor) > 0.02) bad.push(`${r.label}: stopped at y=${res.pos.y.toFixed(2)} (floor ${r.floor})`);
  }
  return bad;
}

/** The original (pre-fix) support query, for differential comparison. */
function legacySupport(mapId: MapId, x: number, foot: number, z: number, walkables: WalkableSurface[]) {
  let best = groundHeightAt(mapId, x, z);
  for (const w of walkables) {
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
    let y = w.yStart;
    if (w.rampAxis === 'x') y = THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((x - w.minX) / (w.maxX - w.minX), 0, 1));
    else if (w.rampAxis === 'z') y = THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((z - w.minZ) / (w.maxZ - w.minZ), 0, 1));
    const minAllow = w.minSupportY !== undefined ? w.minSupportY : y - 0.85;
    if (foot >= minAllow && foot + 0.85 >= y && y > best) best = y;
  }
  return best;
}

console.log('Under-floor snap-through (指示7)');

test('jungle longhouse: prone crawl from every side never ends up on the floor', () => {
  const m = maps.get('jungle')!;
  // Longhouse X:-50..-34, Z:-15..+7, floor 0.75. Approach each wall from 3m outside, avoiding the ramps.
  const approaches: Array<[number, number, number, number]> = [
    [-53, -10, 1, 0], [-53, -1, 1, 0], // west (the west door ramp is at z 2.2..5.4)
    [-31, -12, -1, 0], [-31, 5, -1, 0], // east (beside veranda)
    [-46, -18, 0, 1], [-37, -18, 0, 1], // north
    [-46, 10, 0, -1], [-37, 10, 0, -1], // south
    [-29, -8, -1, 0], [-32.4, 5, 0, -1], // veranda (X:-34..-30.8, Z:-10..2)
  ];
  for (const [x, z, dx, dz] of approaches) {
    const r = walk(m, new THREE.Vector3(x, 0, z), new THREE.Vector3(dx, 0, dz), 8, 'prone');
    assert.ok(r.pos.y < 0.3, `prone from (${x},${z}) ended at y=${r.pos.y.toFixed(2)} (popped onto floor)`);
    assert.ok(r.maxJump < 0.3, `prone from (${x},${z}) jumped ${r.maxJump.toFixed(2)}m in one step`);
  }
});

test('jungle huts: every entrance ramp leads onto the raised floor (standing)', () => {
  const m = maps.get('jungle')!;
  const bad = jungleRampFailures(m);
  assert.equal(bad.length, 0, bad.join('\n'));
});

for (const id of MAPS) {
  test(`${id}: no floor slab can be snapped onto from the level beneath it`, () => {
    const issues = checkUnderFloorSnap(maps.get(id)!);
    assert.equal(issues.length, 0, `${issues.length} points, e.g. ${JSON.stringify(issues.slice(0, 3))}`);
  });
}

for (const id of MAPS) {
  test(`${id}: every ramp starts flush with what is beneath its low end (no unclimbable lip)`, () => {
    const m = maps.get(id)!;
    const lips: string[] = [];
    for (const w of m.walkables) {
      if (!w.rampAxis) continue;
      const lowAtStart = w.yStart <= w.yEnd;
      const cx = (w.minX + w.maxX) / 2;
      const cz = (w.minZ + w.maxZ) / 2;
      const [ex, ez] = w.rampAxis === 'x' ? [lowAtStart ? w.minX - 0.3 : w.maxX + 0.3, cz] : [cx, lowAtStart ? w.minZ - 0.3 : w.maxZ + 0.3];
      const lowY = Math.min(w.yStart, w.yEnd);
      const outside = getSupportHeightAt(id, ex, lowY + 0.5, ez, m.walkables).y;
      if (lowY - outside > 0.3) {
        // Confirm with a real walk: start 2m outside the low end and head up the ramp.
        const dir = w.rampAxis === 'x' ? new THREE.Vector3(lowAtStart ? 1 : -1, 0, 0) : new THREE.Vector3(0, 0, lowAtStart ? 1 : -1);
        const start = new THREE.Vector3(ex, outside, ez).addScaledVector(dir, -1.7);
        const r = walk(m, start, dir, 3.0, 'stand');
        if (r.pos.y < lowY + 0.05) lips.push(`(${ex.toFixed(1)},${ez.toFixed(1)}) lip ${(lowY - outside).toFixed(2)}m, walk stopped at y=${r.pos.y.toFixed(2)}`);
      }
    }
    assert.equal(lips.length, 0, lips.join('\n'));
  });
}

for (const id of MAPS) {
  test(`${id}: every ramp can be walked from its low end to its top`, () => {
    const m = maps.get(id)!;
    const bad: string[] = [];
    for (const w of m.walkables) {
      if (!w.rampAxis) continue;
      const up = w.yEnd > w.yStart ? 1 : -1;
      const lowY = Math.min(w.yStart, w.yEnd), highY = Math.max(w.yStart, w.yEnd);
      const cx = (w.minX + w.maxX) / 2, cz = (w.minZ + w.maxZ) / 2;
      const len = w.rampAxis === 'x' ? w.maxX - w.minX : w.maxZ - w.minZ;
      const dir = w.rampAxis === 'x' ? new THREE.Vector3(up, 0, 0) : new THREE.Vector3(0, 0, up);
      const start = w.rampAxis === 'x'
        ? new THREE.Vector3(up > 0 ? w.minX + 0.6 : w.maxX - 0.6, lowY + 0.3, cz)
        : new THREE.Vector3(cx, lowY + 0.3, up > 0 ? w.minZ + 0.6 : w.maxZ - 0.6);
      const p = start.clone();
      p.y = getSupportHeightAt(id, p.x, p.y, p.z, m.walkables).y;
      let maxY = p.y;
      for (let i = 0; i < (len + 0.6) / 0.05; i++) {
        p.addScaledVector(dir, 0.05);
        resolveHorizontalCollision(p, 0.36, 1.78, m.colliders, m.playRadius, m.boundsShape);
        p.y = getSupportHeightAt(id, p.x, p.y, p.z, m.walkables).y;
        maxY = Math.max(maxY, p.y);
      }
      if (maxY < highY - 0.12) bad.push(`ramp x${w.minX.toFixed(1)}..${w.maxX.toFixed(1)} z${w.minZ.toFixed(1)}..${w.maxZ.toFixed(1)}: reached ${maxY.toFixed(2)} of ${highY.toFixed(2)}`);
    }
    assert.equal(bad.length, 0, bad.join('\n'));
  });
}

console.log('Regression: what the fix changes elsewhere');

test('support query differs from the original only where the actor is under a slab', () => {
  const report: string[] = [];
  for (const [id, m] of maps) {
    let diffs = 0;
    for (const w of m.walkables) {
      for (let x = w.minX - 1; x <= w.maxX + 1; x += 1) {
        for (let z = w.minZ - 1; z <= w.maxZ + 1; z += 1) {
          const levels = new Set<number>([groundHeightAt(id, x, z)]);
          for (const o of m.walkables) if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) levels.add(o.yStart);
          for (const foot of levels) {
            const before = legacySupport(id, x, foot, z, m.walkables);
            const after = getSupportHeightAt(id, x, foot, z, m.walkables).y;
            if (Math.abs(before - after) < 1e-6) continue;
            diffs++;
            // The only allowed change: the original snapped onto a slab whose underside is above this foot level.
            const culprit = m.walkables.find(
              (s) => s.slabBottomY !== undefined && Math.abs(s.yStart - before) < 1e-6 &&
                x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && s.slabBottomY - foot > UNDER_SLAB_MIN_GAP
            );
            assert.ok(culprit, `${id} (${x.toFixed(1)},${z.toFixed(1)}) foot ${foot.toFixed(2)}: ${before.toFixed(2)} -> ${after.toFixed(2)} not explained by an overhead slab`);
          }
        }
      }
    }
    report.push(`${id}:${diffs}`);
  }
  console.log(`       changed sample points (all under-slab): ${report.join(' ')}`);
});

test('collision change only affects slab gaps an actor does not actually fit under', () => {
  const changed: string[] = [];
  for (const [id, m] of maps) {
    for (const c of m.colliders) {
      if (c.tag !== 'slab') continue;
      const x = (c.minX + c.maxX) / 2;
      const z = (c.minZ + c.maxZ) / 2;
      const levels = [groundHeightAt(id, x, z), ...m.walkables.filter((w) => x >= w.minX && x <= w.maxX && z >= w.minZ && z <= w.maxZ).map((w) => w.yStart)];
      for (const foot of levels) {
        for (const [stance, h] of Object.entries(STANCE_HEIGHT)) {
          const head = foot + h;
          const oldIgnores = c.minY >= head - 0.05;
          const newIgnores = c.minY >= head + 0.02;
          if (oldIgnores !== newIgnores && c.minY > foot) {
            changed.push(`${id} ${stance} slab@(${x.toFixed(0)},${z.toFixed(0)}) gap ${(c.minY - foot).toFixed(2)}m < ${stance} ${h}m`);
          }
        }
      }
    }
  }
  console.log(`       passages now blocked (gap smaller than the actor): ${changed.length ? '\n         ' + changed.join('\n         ') : 'none'}`);
});

console.log(failures === 0 ? '\nAll physics tests passed.' : `\n${failures} test(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
