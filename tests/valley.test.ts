// 渓谷 (valley) review checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, groundHeightAt, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('渓谷 review');
const map = buildWorldMap(makeStubPalette(), 'valley');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

test('the original places are still reachable (bridges, dam, ravine floor, east command, west bunker roof, radar tower, container stack)', () => {
  const gy = (x: number, z: number) => groundHeightAt('valley', x, z);
  const spots: Array<[string, number, number, number]> = [
    ['truss bridge', 0, 4.2, 6 - 6],
    ['north footbridge', 0, 5.4, -56],
    ['south dam', 0, 0.2, 54],
    ['ravine floor north', 0, gy(0, -40), -40],
    ['ravine floor south', 0, gy(0, 36), 36],
    ['east command 1F', 56, 3.6, -2],
    ['east command 2F', 64, 7.4, -2],
    ['east north balcony', 67.4, 7.4, -22],
    ['west bunker 1F', -66, 4.4, -2],
    ['west bunker roof', -66, 8.4, -2],
    ['radar pad', 28, 5.0, -64],
    ['radar tower deck', 28, 9.0, -72],
    ['container stack (inside the upper box)', 16, gy(16, 86) + 2.8, 86],
  ];
  const bad = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('bots can walk up every level (complete nav paths)', () => {
  const gy = (x: number, z: number) => groundHeightAt('valley', x, z);
  const routes: Array<[string, [number, number, number], [number, number, number]]> = [
    ['east 1F → 2F', [56, 3.6, -2], [64, 7.4, -2]],
    ['ground → east balcony', [48, gy(48, -26), -26], [64, 7.4, -10]],
    ['west 1F → roof', [-66, 4.4, -2], [-66, 8.4, -2]],
    ['radar pad → tower', [28, 5.0, -64], [28, 9.0, -72]],
    ['ravine → truss bridge', [0, gy(0, -22), -22], [0, 4.2, 3]],
    ['ravine → footbridge', [0, gy(0, -40), -40], [0, 5.4, -56]],
    ['yard → container stack', [20, gy(20, 70), 70], [16, gy(16, 86) + 2.8, 88]],
  ];
  const bad = routes.filter(([, a, b]) => !findPath(g, { x: a[0], y: a[1], z: a[2] }, { x: b[0], y: b[1], z: b[2] }, { maxExpand: GAME_TUNING.nav.maxExpand * 4 }).complete).map(([n]) => n);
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

// the ravine (x ≈ ±22 around its winding centre line) is the original layout's long N–S lane
const RAVINE_X = 22;
const crossesRavine = (axis: 'x' | 'z', c: number) => axis === 'z' && Math.abs(c) < RAVINE_X;
// the north radar plateau (+5 m) is the original layout's overlook: lines from it are not counted
const onRadar = (x: number, z: number) => x >= 14 && x <= 44 && z >= -86 && z <= -58;
test('no clear ground-level line (east–west or north–south) longer than 150 m outside the ravine and off the radar plateau (wide open valley)', () => {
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
          // lines along the ravine (original layout: a 170 m N–S trench) are not counted
          if (crossesRavine(axis, c)) continue;
          if (onRadar(ax, az) || onRadar(bx, bz)) continue;
          const ay = groundHeightAt('valley', ax, az) + 1.6;
          const by = groundHeightAt('valley', bx, bz) + 1.6;
          const o = new THREE.Vector3(ax, ay, az);
          const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
          const len = d.length();
          d.normalize();
          if (raycastWorldSegment('valley', o, d, len, map.colliders) < len - 0.01) break;
          worst = b - a;
          at = `${axis}-line at ${c.toFixed(0)}: ${a.toFixed(0)}..${b.toFixed(0)}`;
        }
      }
    }
  }
  console.log(`       longest clear line ${worst.toFixed(0)}m (${at})`);
  assert.ok(worst <= 150, `${worst.toFixed(0)}m — ${at}`);
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all valley tests passed');
