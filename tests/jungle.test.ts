// 密林 (jungle) review checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, groundHeightAt, raycastVisionSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';
import { JUNGLE_HUTS, JUNGLE_HUT_STOREY, JUNGLE_LONGHOUSE, JUNGLE_TOWERS, JUNGLE_TOWER_FLOORS } from '../src/game/jungleLayout';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('密林 review');
const map = buildWorldMap(makeStubPalette(), 'jungle');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

// [name, x, y, z] for every floor
const FLOORS: Array<[string, number, number, number]> = [];
for (const [n, cx, cz, , , fy, two] of JUNGLE_HUTS) {
  FLOORS.push([`${n} 1F`, cx - 2, fy, cz + 2]);
  if (two) FLOORS.push([`${n} 2F`, cx + 2, fy + JUNGLE_HUT_STOREY, cz]);
}
for (const [n, cx, cz] of JUNGLE_TOWERS) {
  FLOORS.push([`${n} 2F`, cx - 1.0, JUNGLE_TOWER_FLOORS[1], cz]);
  FLOORS.push([`${n} 3F`, cx - 1.5, JUNGLE_TOWER_FLOORS[2], cz]);
}
FLOORS.push(['longhouse 1F', -42, JUNGLE_LONGHOUSE.fy1, -9], ['longhouse 2F', -40, JUNGLE_LONGHOUSE.fy2, -4]);

test('every floor, the four bridges and the market pavilions are reachable', () => {
  const bad = FLOORS.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  for (const [x, z] of [[-9, -76], [-1, -18], [14, 24], [13, 82]]) if (!reachable(x, 0.55, z)) bad.push(`bridge z=${z}`);
  assert.deepEqual(bad, []);
});

test('bots can walk up every upper floor from outside (complete nav paths)', () => {
  const bad: string[] = [];
  for (const [n, x, y, z] of FLOORS) {
    if (y < 3) continue;
    const from = { x: x, y: groundHeightAt('jungle', x, z + 16), z: z + 16 };
    if (!findPath(g, from, { x, y, z }, { maxExpand: GAME_TUNING.nav.maxExpand * 4 }).complete) bad.push(n);
  }
  assert.deepEqual(bad, []);
});

test('spawns are reachable from each other', () => {
  const B = map.anchors.enemyBotSpawns[0];
  const p = findPath(g, spawn, B, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
  assert.ok(p.complete, 'no path');
});

test('supply crates, waypoints and bot spawns are on reachable ground', () => {
  const a = map.anchors;
  const bad = [
    ...map.supplyPoints.filter((s) => !reachable(s.x, s.y, s.z, 1.2)).map((s) => s.id),
    ...map.waypoints.filter((w) => !reachable(w.x, w.y, w.z, 1.2)).map((w) => `wp(${w.x.toFixed(0)},${w.y.toFixed(1)},${w.z.toFixed(0)})`),
    ...[...a.allyBotSpawns, ...a.enemyBotSpawns].filter((w) => !reachable(w.x, w.y, w.z, 1.2)).map((w) => `spawn(${w.x},${w.z})`),
  ];
  assert.deepEqual(bad, []);
});

// the canal (x 43..53, −2.2 m) is the original layout's long N–S trench: lines along it are not counted
// the main streets with their verges (|x| < 10 north–south, |z| < 10 east–west) are the original layout's straight roads
// the stream (winding N–S, ±8 m round its centre line) is the original layout's long lane
const streamC = (z: number) => Math.sin(z * 0.028) * 14.0 + Math.cos(z * 0.014) * 6.0;
test('no clear ground-level line of sight (through trees and bamboo too) (east–west or north–south) longer than 120 m (not along the stream)', () => {
  const R = map.playRadius - 4;
  let worst = 0;
  let at = '';
  for (const axis of ['x', 'z'] as const) {
    for (let c = -R; c <= R; c += 2) {
      const half = Math.sqrt(Math.max(0, R * R - c * c));
      const n = Math.max(2, Math.round(half));
      for (let i = 0; i <= n; i++) {
        const a = -half + (2 * half * i) / n;
        for (let j = i + 1; j <= n; j++) {
          const b = -half + (2 * half * j) / n;
          if (b - a <= worst) continue;
          const [ax, az, bx, bz] = axis === 'x' ? [a, c, b, c] : [c, a, c, b];
          if (axis === 'z' && Math.abs(c - streamC(0)) < 22) continue;
          const ay = groundHeightAt('jungle', ax, az) + 1.6;
          const by = groundHeightAt('jungle', bx, bz) + 1.6;
          const o = new THREE.Vector3(ax, ay, az);
          const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
          const len = d.length();
          d.normalize();
          // bots' line of sight: colliders and the foliage canopy (sightOccluders) — in the jungle the foliage is
          // what blocks the view
          if (raycastVisionSegment('jungle', o, d, len, map.colliders, map.sightOccluders) < len - 0.01) break;
          worst = b - a;
          at = `${axis}-line at ${c.toFixed(0)}: ${a.toFixed(0)}..${b.toFixed(0)}`;
        }
      }
    }
  }
  console.log(`       longest clear line ${worst.toFixed(0)}m (${at})`);
  assert.ok(worst <= 120, `${worst.toFixed(0)}m — ${at}`);
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all jungle tests passed');
