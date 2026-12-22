// 化学プラント (plant) layout checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import {
  PLANT_CHANNEL,
  PLANT_CHANNEL_BRIDGES,
  PLANT_CONTROL,
  PLANT_GANTRY,
  PLANT_RACK,
  PLANT_TANKS,
  PLANT_TOWER,
  PLANT_WAREHOUSE,
  PLANT_WORKSHOP,
} from '../src/game/plantLayout';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('化学プラント layout');
const map = buildWorldMap(makeStubPalette(), 'plant');
const t0 = Date.now();
const g = buildNavGrid(map);
console.log(`       nav grid ${Date.now() - t0}ms`);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m²`);

test('buildings: control building (both floors and roof), workshop, warehouse floor and mezzanine', () => {
  const C = PLANT_CONTROL;
  const W = PLANT_WAREHOUSE;
  const S = PLANT_WORKSHOP;
  const spots: Array<[string, number, number, number]> = [
    ['control 1F west room', -48, C.floors[0], 32],
    ['control 1F east room', -38, C.floors[0], 37],
    ['control 2F', -46, C.floors[1], 30],
    ['control roof', -46, C.roof, 34],
    ['workshop', 70, 0, -30],
    ['warehouse floor', 60, 0, 70],
    ['warehouse mezzanine', 78, W.mezz, 66],
    ['gatehouse', -78, 0, 19],
    ['workshop east', S.x1 - 3, 0, -24],
  ];
  const bad = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('distillation scaffold: every platform level up to 15 m', () => {
  const Pl = PLANT_TOWER.platform;
  const bad = PLANT_TOWER.levels.slice(1).filter((y) => !reachable(Pl.x1 - 2, y, Pl.z0 + 2) || !reachable(Pl.x1 - 2, y, Pl.z1 - 2));
  assert.deepEqual(bad, []);
});

test('pipe-rack catwalk, gantry walkway, channel bed and bridges', () => {
  const C = PLANT_RACK.catwalk;
  const top = PLANT_RACK.tier2 + 0.05;
  assert.ok(reachable(C.x0 + 6, top, (C.z0 + C.z1) / 2), 'catwalk west');
  assert.ok(reachable(0, top, (C.z0 + C.z1) / 2), 'catwalk middle');
  assert.ok(reachable(C.x1 - 6, top, (C.z0 + C.z1) / 2), 'catwalk east');
  const G = PLANT_GANTRY;
  assert.ok(reachable((G.x0 + G.x1) / 2, G.walkway, (G.z0 + G.z1) / 2), 'gantry walkway');
  const Ch = PLANT_CHANNEL;
  assert.ok(reachable(-50, Ch.depth, Ch.zc, 1), 'channel bed');
  for (const x of PLANT_CHANNEL_BRIDGES) assert.ok(reachable(x, 0.04, Ch.zc), `bridge x=${x}`);
});

test('tank tops, warehouse and workshop roofs are out of reach', () => {
  for (const t of PLANT_TANKS) assert.ok(!reachable(t.x, t.h + 1.1, t.z, 1), `tank ${t.id}`);
  assert.ok(!reachable(66, PLANT_WAREHOUSE.h + 0.3, 68, 1), 'warehouse roof');
  assert.ok(!reachable(70, PLANT_WORKSHOP.h + 0.25, -30, 1), 'workshop roof');
});

test('tank farm: between the rows and the north lane are reachable', () => {
  assert.ok(reachable(-15, 0, -62), 'between rows (west gap)');
  assert.ok(reachable(15, 0, -62), 'between rows (east gap)');
  assert.ok(reachable(0, 0, -87), 'north lane');
});

test('spawns are reachable from each other, 160–260 m apart by path', () => {
  const B = map.anchors.enemyBotSpawns[0];
  const p = findPath(g, spawn, B, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
  assert.ok(p.complete, 'no path');
  let len = 0;
  for (let i = 1; i < p.points.length; i++) len += Math.hypot(p.points[i].x - p.points[i - 1].x, p.points[i].z - p.points[i - 1].z);
  console.log(`       A→B path ${len.toFixed(0)}m`);
  assert.ok(len >= 160 && len <= 260, `path ${len.toFixed(0)}m`);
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

const ray = (ox: number, oy: number, oz: number, tx: number, ty: number, tz: number) => {
  const o = new THREE.Vector3(ox, oy, oz);
  const d = new THREE.Vector3(tx - ox, ty - oy, tz - oz);
  const len = d.length();
  d.normalize();
  return raycastWorldSegment('plant', o, d, len, map.colliders) >= len - 0.01;
};
test('no clear east–west ground-level run past 120 m', () => {
  let worst = 0;
  let worstAt = '';
  for (let z = -88; z <= 88; z += 1) {
    const n = 88;
    let best = 0;
    for (let i = 0; i <= n; i++) {
      const ax = -88 + (176 * i) / n;
      for (let j = i + 1; j <= n; j++) {
        const bx = -88 + (176 * j) / n;
        if (!ray(ax, 1.6, z, bx, 1.6, z)) break;
        best = Math.max(best, bx - ax);
      }
    }
    if (best > worst) {
      worst = best;
      worstAt = `z=${z}`;
    }
  }
  console.log(`       longest clear east–west run: ${worst.toFixed(0)}m (${worstAt})`);
  assert.ok(worst <= 120, `${worst.toFixed(0)}m at ${worstAt}`);
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all plant tests passed');
