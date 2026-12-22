// 砂漠の村 (village) layout checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { VIL_BRIDGE, VIL_HOUSES, VIL_MOSQUE, VIL_ROOF_ROUTES, VIL_STOREY, villageGroundHeight, vilWadiCentre } from '../src/game/villageLayout';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('砂漠の村 layout');
const map = buildWorldMap(makeStubPalette(), 'village');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m²`);

test('every house can be entered on the ground floor', () => {
  const missing = VIL_HOUSES.filter((h) => !reachable((h.x0 + h.x1) / 2 + 1.5, 0, (h.z0 + h.z1) / 2 + 1.5)).map((h) => h.id);
  assert.deepEqual(missing, []);
});

test('upper floors of the two-storey houses are reachable by their stairs', () => {
  const missing = VIL_HOUSES.filter((h) => h.storeys === 2 && !reachable((h.x0 + h.x1) / 2, VIL_STOREY, (h.z0 + h.z1) / 2 + 2)).map((h) => h.id);
  assert.deepEqual(missing, []);
});

test('roof routes are reachable; every other roof is out of reach', () => {
  const onRoute = new Set(VIL_ROOF_ROUTES.flatMap((r) => r.houses));
  const routeMissing: string[] = [];
  const offRouteReachable: string[] = [];
  for (const h of VIL_HOUSES) {
    if (h.ruined) continue;
    const top = h.storeys * VIL_STOREY;
    const r = reachable((h.x0 + h.x1) / 2, top, (h.z0 + h.z1) / 2);
    if (onRoute.has(h.id) && !r) routeMissing.push(h.id);
    if (!onRoute.has(h.id) && r) offRouteReachable.push(h.id);
  }
  assert.deepEqual(routeMissing, [], 'route roofs not reachable');
  assert.deepEqual(offRouteReachable, [], 'roofs reachable that should not be');
});

test('the minaret balcony (12.5 m) is reachable by its stairs', () => {
  const m = VIL_MOSQUE.minaret;
  const top = m.levels[m.levels.length - 1];
  assert.ok(reachable(m.x0 - 0.6, top, m.z0 + 4.4), 'balcony (west side)');
});

test('the wadi bed, the bridge and the hilltop are reachable', () => {
  assert.ok(reachable(-40, -2.6, vilWadiCentre(-40), 1.2), 'wadi bed');
  assert.ok(reachable(0, VIL_BRIDGE.deck, vilWadiCentre(0)), 'bridge deck');
  assert.ok(reachable(0, villageGroundHeight(0, -84), -84, 1.5), 'hilltop');
});

test('spawns are reachable from each other, 170–260 m apart by path', () => {
  const B = map.anchors.enemyBotSpawns[0];
  const p = findPath(g, spawn, B, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
  assert.ok(p.complete, 'no path');
  let len = 0;
  for (let i = 1; i < p.points.length; i++) len += Math.hypot(p.points[i].x - p.points[i - 1].x, p.points[i].z - p.points[i - 1].z);
  console.log(`       A→B path ${len.toFixed(0)}m`);
  assert.ok(len >= 170 && len <= 260, `path ${len.toFixed(0)}m`);
});

test('supply crates and waypoints are on reachable ground', () => {
  const bad = [
    ...map.supplyPoints.filter((s) => !reachable(s.x, s.y, s.z, 1.2)).map((s) => s.id),
    ...map.waypoints.filter((w) => !reachable(w.x, w.y, w.z, 1.2)).map((w) => `wp(${w.x.toFixed(0)},${w.y.toFixed(1)},${w.z.toFixed(0)})`),
  ];
  assert.deepEqual(bad, []);
});

const ray = (ox: number, oy: number, oz: number, tx: number, ty: number, tz: number) => {
  const o = new THREE.Vector3(ox, oy, oz);
  const d = new THREE.Vector3(tx - ox, ty - oy, tz - oz);
  const len = d.length();
  d.normalize();
  return raycastWorldSegment('village', o, d, len, map.colliders) >= len - 0.01;
};
test('the main street is broken up: no clear ground-level run past 100 m', () => {
  let worst = 0;
  let worstAt = '';
  for (let z = -3.5; z <= 3.5; z += 1) {
    let best = 0;
    const n = 98;
    for (let i = 0; i <= n; i++) {
      const ax = -98 + (196 * i) / n;
      for (let j = i + 1; j <= n; j++) {
        const bx = -98 + (196 * j) / n;
        if (!ray(ax, 1.6, z, bx, 1.6, z)) break;
        best = Math.max(best, bx - ax);
      }
    }
    if (best > worst) {
      worst = best;
      worstAt = `z=${z}`;
    }
  }
  console.log(`       longest clear run on the main street: ${worst.toFixed(0)}m (${worstAt})`);
  assert.ok(worst <= 100, `${worst.toFixed(0)}m`);
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all village tests passed');
