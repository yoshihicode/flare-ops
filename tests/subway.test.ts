// 地下鉄駅 (subway) layout checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { SUB_B2, SUB_CAR, SUB_EMERGENCY, SUB_EXITS, SUB_PLAT_STAIRS, SUB_TRAINS, SUB_Y, subEmergencyRect } from '../src/game/subwayLayout';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('地下鉄駅 layout');
const map = buildWorldMap(makeStubPalette(), 'subway');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m²`);

test('surface, concourse (both unpaid halls and the paid hall) and both platforms are reachable', () => {
  const spots: Array<[string, number, number, number]> = [
    ['plaza centre', 0, 0, -8],
    ['north road', 0, 0, -28],
    ['B1 west hall', -38, SUB_Y.b1, 0],
    ['B1 paid hall', 0, SUB_Y.b1, -4],
    ['B1 east hall', 38, SUB_Y.b1, 0],
    ['north platform', 0, SUB_Y.b2, -8],
    ['south platform', 0, SUB_Y.b2, 8],
    ['service corridor', 0, SUB_Y.b2, 16.2],
    ['west maintenance (S)', -61, SUB_Y.b2, 10],
    ['east maintenance (S)', 61, SUB_Y.b2, 10],
    ['track bed between the tracks', 20, SUB_Y.bed, 0],
  ];
  const bad = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('every exit stair and platform stair connects its two levels', () => {
  const bad: string[] = [];
  for (const s of SUB_EXITS) {
    const topX = s.top === 'x0' ? s.x0 - 1 : s.x1 + 1;
    const lowX = s.top === 'x0' ? s.x1 + 1 : s.x0 - 1;
    const zc = (s.z0 + s.z1) / 2;
    if (!reachable(topX, 0, zc) || !reachable(lowX, SUB_Y.b1, zc)) bad.push(`exit ${s.x0},${s.z0}`);
  }
  for (const s of SUB_PLAT_STAIRS) {
    const lowX = s.top === 'x1' ? s.x0 - 1 : s.x1 + 1;
    if (!reachable(lowX, SUB_Y.b2, (s.z0 + s.z1) / 2)) bad.push(`platform stair ${s.x0},${s.z0}`);
  }
  assert.deepEqual(bad, []);
});

test('both emergency stairs connect the north platform with the plaza', () => {
  const bad: string[] = [];
  for (const e of SUB_EMERGENCY) {
    const r = subEmergencyRect(e);
    const x = e.inner === 'east' ? r.x1 + 0.8 : r.x0 - 0.8;
    if (!reachable(x, SUB_Y.b2, r.z0 + 1.2)) bad.push(`platform door ${e.x0}`);
    if (!reachable(x, 0, r.z0 + 1.2)) bad.push(`plaza door ${e.x0}`);
    if (!reachable((r.x0 + r.x1) / 2, -6, (r.z0 + r.z1) / 2, 1.2)) bad.push(`mid flight ${e.x0}`);
  }
  assert.deepEqual(bad, []);
});

test('the trains can be walked through, car to car', () => {
  const bad: string[] = [];
  for (const t of SUB_TRAINS) {
    const zc = t.track === 'N' ? SUB_B2.platN.z1 + 0.1 + SUB_CAR.width / 2 : SUB_B2.platS.z0 - 0.1 - SUB_CAR.width / 2;
    for (let i = 0; i < t.cars; i++) {
      const x = t.x0 + i * (SUB_CAR.len + SUB_CAR.gap) + SUB_CAR.len / 2;
      if (!reachable(x, SUB_Y.b2, zc)) bad.push(`${t.track} car ${i}`);
    }
    // gangway between car 0 and car 1
    const gx = t.x0 + SUB_CAR.len + SUB_CAR.gap / 2;
    if (!reachable(gx, SUB_Y.b2, zc, 0.5)) bad.push(`${t.track} gangway`);
  }
  assert.deepEqual(bad, []);
});

test('spawns are reachable from each other, 110–220 m apart by path', () => {
  const B = map.anchors.enemyBotSpawns[0];
  const p = findPath(g, spawn, B, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
  assert.ok(p.complete, 'no path');
  let len = 0;
  for (let i = 1; i < p.points.length; i++) len += Math.hypot(p.points[i].x - p.points[i - 1].x, p.points[i].z - p.points[i - 1].z);
  console.log(`       A→B path ${len.toFixed(0)}m`);
  assert.ok(len >= 110 && len <= 220, `path ${len.toFixed(0)}m`);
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

const ray = (y: number, ax: number, az: number, bx: number, bz: number) => {
  const o = new THREE.Vector3(ax, y, az);
  const d = new THREE.Vector3(bx - ax, 0, bz - az);
  const len = d.length();
  d.normalize();
  return raycastWorldSegment('subway', o, d, len, map.colliders) >= len - 0.01;
};
const longestRun = (y: number, x0: number, x1: number, z0: number, z1: number) => {
  let worst = 0;
  let at = '';
  for (let z = z0; z <= z1; z += 0.5) {
    const n = Math.round((x1 - x0) / 2);
    let best = 0;
    for (let i = 0; i <= n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n;
      for (let j = i + 1; j <= n; j++) {
        const bx = x0 + ((x1 - x0) * j) / n;
        if (!ray(y, ax, z, bx, z)) break;
        best = Math.max(best, bx - ax);
      }
    }
    if (best > worst) {
      worst = best;
      at = `z=${z}`;
    }
  }
  return { worst, at };
};
test('sightlines along the long axis: surface ≤ 90 m, concourse ≤ 60 m, platforms ≤ 70 m', () => {
  const s = longestRun(1.6, -64, 64, -36, 36);
  const c = longestRun(SUB_Y.b1 + 1.6, -45.5, 45.5, -13.5, 13.5);
  const pN = longestRun(SUB_Y.b2 + 1.6, -62.5, 62.5, SUB_B2.platN.z0 + 0.3, SUB_B2.platN.z1 - 0.3);
  const pS = longestRun(SUB_Y.b2 + 1.6, -62.5, 62.5, SUB_B2.platS.z0 + 0.3, SUB_B2.platS.z1 - 0.3);
  console.log(`       surface ${s.worst.toFixed(0)}m (${s.at}), concourse ${c.worst.toFixed(0)}m (${c.at}), platforms ${pN.worst.toFixed(0)}m (${pN.at}) / ${pS.worst.toFixed(0)}m (${pS.at})`);
  assert.ok(s.worst <= 90, `surface ${s.worst.toFixed(0)}m at ${s.at}`);
  assert.ok(c.worst <= 60, `concourse ${c.worst.toFixed(0)}m at ${c.at}`);
  assert.ok(pN.worst <= 70 && pS.worst <= 70, `platforms ${pN.worst.toFixed(0)} / ${pS.worst.toFixed(0)}m`);
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all subway tests passed');
