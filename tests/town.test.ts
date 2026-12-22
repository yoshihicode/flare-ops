// 田園 (town) review checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, groundHeightAt, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';
import { TOWN_BUILDINGS, TOWN_FLOOR_Y } from '../src/game/townLayout';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('田園 review');
const map = buildWorldMap(makeStubPalette(), 'town');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

const BUILDINGS = TOWN_BUILDINGS.map(([n, cx, cz, , , f]) => [n, cx, cz, f] as [string, number, number, number]);
const FLOOR_Y = TOWN_FLOOR_Y;

test('every floor of every building, the canal bridges and the gazebo are reachable', () => {
  const bad: string[] = [];
  for (const [name, cx, cz, floors] of BUILDINGS) {
    for (let f = 0; f < floors; f++) {
      const x = f === 1 ? cx + 2 : f === 2 ? cx - 2 : cx;
      if (!reachable(x, FLOOR_Y[f], cz)) bad.push(`${name} ${f + 1}F`);
    }
  }
  for (const z of [0, -37.5, 37.5]) if (!reachable(48, 0.26, z)) bad.push(`canal bridge z=${z}`);
  if (!reachable(0, 0.18, 50)) bad.push('gazebo');
  assert.deepEqual(bad, []);
});

test('bots can walk up every floor from outside (complete nav paths)', () => {
  const bad: string[] = [];
  for (const [name, cx, cz, floors] of BUILDINGS) {
    const from = { x: cx, y: 0, z: cz + 14 };
    for (let f = 1; f < floors; f++) {
      const to = { x: f === 1 ? cx + 2 : cx - 2, y: FLOOR_Y[f], z: cz };
      if (!findPath(g, from, to, { maxExpand: GAME_TUNING.nav.maxExpand * 4 }).complete) bad.push(`${name} ${f + 1}F`);
    }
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
const inBasin = (x: number, z: number) => Math.abs(x) < 74 && Math.abs(z) < 68;
// the basin's sloped rim runs out to |x| 92, |z| 86 (groundHeightAt): crossing the rim counts as crossing
const crossesBasin = (axis: 'x' | 'z', c: number, a: number, b: number) =>
  axis === 'x' ? Math.abs(c) < 86 && b > -92 && a < 92 : Math.abs(c) < 92 && b > -86 && a < 86;
const alongCanal = (axis: 'x' | 'z', c: number) => (axis === 'z' && ((c > 42 && c < 54) || Math.abs(c) < 10)) || (axis === 'x' && Math.abs(c) < 10);
test('no clear ground-level line (east–west or north–south) longer than 150 m (inside the town basin and out in the fields; not along the canal or the main streets)', () => {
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
          if (alongCanal(axis, c)) continue;
          // lines from the slopes round the flat town basin (|x| < 74, |z| < 68) look down across it, over
          // everything but the buildings: a line that crosses the basin counts only if both ends are in it
          if (crossesBasin(axis, c, a, b) && !(inBasin(ax, az) && inBasin(bx, bz))) continue;
          const ay = groundHeightAt('town', ax, az) + 1.6;
          const by = groundHeightAt('town', bx, bz) + 1.6;
          const o = new THREE.Vector3(ax, ay, az);
          const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
          const len = d.length();
          d.normalize();
          if (raycastWorldSegment('town', o, d, len, map.colliders) < len - 0.01) break;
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
console.log('all town tests passed');
