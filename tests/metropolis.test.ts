// 大都市 (metropolis) layout checks — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildWorldMap, raycastWorldSegment } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable } from '../src/game/navGrid';
import {
  METRO_APARTMENT,
  METRO_ARCADE,
  METRO_CATWALK,
  METRO_EAST_STAIRS,
  METRO_FOOTBRIDGE,
  METRO_HIGHWAY,
  METRO_OFFICE,
  METRO_PARKING,
  METRO_SKYBRIDGE,
  METRO_SUBWAY,
} from '../src/game/metropolisLayout';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('大都市 layout');
const map = buildWorldMap(makeStubPalette(), 'metropolis');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const start = findNearestNode(g, spawn.x, spawn.y, spawn.z);
const reach = floodReachable(g, start);
const reachable = (x: number, y: number, z: number) => {
  const n = findNearestNode(g, x, y, z, 4, 0.8);
  return n >= 0 && reach[n] === 1;
};

const spots: Array<[string, number, number, number]> = [
  ['office 1F lobby', -42, 0, -42],
  ['office 2F gallery', -42, METRO_OFFICE.floors[1], -51],
  ['office 3F', -42, METRO_OFFICE.floors[2], -34],
  ['office 4F', -42, METRO_OFFICE.floors[3], -42],
  ['apartment 1F unit', METRO_APARTMENT.x0 + 3, 0, -31],
  ['apartment 2F corridor', 45, METRO_APARTMENT.floors[1], -25],
  ['apartment 3F unit', METRO_APARTMENT.x0 + 3, METRO_APARTMENT.floors[2], -31],
  ['parking L1', -44, 0, 34],
  ['parking L2', -44, METRO_PARKING.levels[1], 34],
  ['parking L3', -44, METRO_PARKING.levels[2], 34],
  ['parking roof', -44, METRO_PARKING.levels[3], 34],
  ['arcade 1F', 19, 0, 26],
  ['arcade 2F', 19, METRO_ARCADE.floors[1], 30],
  ['arcade roof terrace', 19, METRO_ARCADE.roof, 36],
  ['station concourse', 0, METRO_SUBWAY.floor, -14],
  ['station platform / train', 0, METRO_SUBWAY.floor, 19],
  ['expressway deck', 0, METRO_HIGHWAY.top, -1],
  ['catwalk (office 3F ↔ expressway)', (METRO_CATWALK.x0 + METRO_CATWALK.x1) / 2, METRO_OFFICE.floors[2], -18],
  ['skybridge (parking L3 ↔ expressway)', (METRO_SKYBRIDGE.x0 + METRO_SKYBRIDGE.x1) / 2, METRO_PARKING.levels[2], 13],
  ['east emergency stairs', (METRO_EAST_STAIRS.x0 + METRO_EAST_STAIRS.x1) / 2, METRO_HIGHWAY.top / 2, 8.1],
  ['footbridge deck', 0, METRO_FOOTBRIDGE.deck, 72],
  ['park mound top', 50, 2.5, 46],
];
test('every floor, the station, the expressway and its three links are reachable from spawn A', () => {
  const missing = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(missing, []);
});

test('closed roofs (office 14.4m, apartment 9.6m) cannot be reached', () => {
  assert.ok(!reachable(-42, METRO_OFFICE.roof, -42), 'office roof reachable');
  assert.ok(!reachable(45, METRO_APARTMENT.roof, -31), 'apartment roof reachable');
});

test('both spawns are reachable from each other and 150–260m apart by path', () => {
  const B = map.anchors.enemyBotSpawns[0];
  const p = findPath(g, spawn, B, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
  assert.ok(p.complete, 'no path');
  let len = 0;
  for (let i = 1; i < p.points.length; i++) {
    const a = p.points[i - 1];
    const b = p.points[i];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  console.log(`       A→B path ${len.toFixed(0)}m`);
  assert.ok(len >= 150 && len <= 260, `path ${len.toFixed(0)}m`);
});

test('no bot spawn point sits on top of the player spawn', () => {
  const close = map.anchors.allyBotSpawns.filter((q) => Math.hypot(q.x - spawn.x, q.z - spawn.z) < 4);
  assert.equal(close.length, 0, 'an ally bot would spawn inside the player');
});

test('supply crates and waypoints are on reachable ground', () => {
  const bad = [
    ...map.supplyPoints.filter((s) => !reachable(s.x, s.y, s.z)).map((s) => s.id),
    ...map.waypoints.filter((w) => !reachable(w.x, w.y, w.z)).map((w) => `wp(${w.x},${w.y},${w.z})`),
  ];
  assert.deepEqual(bad, []);
});

const ray = (ox: number, oy: number, oz: number, tx: number, ty: number, tz: number) => {
  const o = new THREE.Vector3(ox, oy, oz);
  const d = new THREE.Vector3(tx - ox, ty - oy, tz - oz);
  const len = d.length();
  d.normalize();
  return raycastWorldSegment('metropolis', o, d, len, map.colliders) >= len - 0.01;
};
test('office windows: shots pass at chest height through a window, the wall below the sill stops them', () => {
  // A south-facade window centre on the 2F (windows every 4m; find one by scanning).
  const y = METRO_OFFICE.floors[1];
  let found = false;
  for (let x = METRO_OFFICE.x0 + 1; x < METRO_OFFICE.x1 - 1; x += 0.25) {
    if (ray(x, y + 1.6, METRO_OFFICE.z1 - 2, x, y + 1.6, METRO_OFFICE.z1 + 2)) {
      assert.ok(!ray(x, y + 0.5, METRO_OFFICE.z1 - 2, x, y + 0.5, METRO_OFFICE.z1 + 2), 'wall under the sill lets shots through');
      found = true;
      break;
    }
  }
  assert.ok(found, 'no window found on the office 2F south facade');
});

test('ground-level sightlines: report the longest clear run along each street (target ≤80m, fail past 90m)', () => {
  const runs: string[] = [];
  const lines: Array<[string, number, number, number, number]> = [];
  for (let o = -11.5; o <= 11.5; o += 1) {
    if (Math.abs(o) < 7.2) continue; // under the expressway (pillars every 16m)
    lines.push([`avenue z=${o}`, -98, o, 98, o]);
  }
  for (const s of [-1, 1]) for (let o = 0.5; o <= 10.5; o += 1) lines.push([`N–S x=${s * o}`, s * o, -98, s * o, 98]);
  let worst = 0;
  let worstName = '';
  for (const [name, x0, z0, x1, z1] of lines) {
    let best = 0;
    const n = 98;
    for (let i = 0; i <= n; i++) {
      const ax = x0 + ((x1 - x0) * i) / n;
      const az = z0 + ((z1 - z0) * i) / n;
      for (let j = i + 1; j <= n; j++) {
        const bx = x0 + ((x1 - x0) * j) / n;
        const bz = z0 + ((z1 - z0) * j) / n;
        if (!ray(ax, 1.6, az, bx, 1.6, bz)) break;
        best = Math.max(best, Math.hypot(bx - ax, bz - az));
      }
    }
    runs.push(`${name} ${best.toFixed(0)}m`);
    if (best > worst) {
      worst = best;
      worstName = name;
    }
  }
  console.log(`       longest: ${worstName} ${worst.toFixed(0)}m`);
  assert.ok(worst <= 90, runs.filter((r) => Number(r.split(' ').pop()!.replace('m', '')) > 90).join(', '));
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all metropolis tests passed');
