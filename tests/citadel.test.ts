// 要塞 (citadel) review checks — run: npm test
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

console.log('要塞 review');
const map = buildWorldMap(makeStubPalette(), 'citadel');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

test('the original places are still reachable (citadel floors, skybridge, catwalks, bastions, plaza)', () => {
  const spots: Array<[string, number, number, number]> = [
    ['north citadel 1F', 0, 3.8, -62],
    ['north citadel 2F', 0, 7.6, -58],
    ['north citadel 3F', 0, 11.4, -62],
    ['south citadel 1F', 0, 3.8, 62],
    ['south citadel 2F', 0, 7.6, 58],
    ['south citadel 3F', 0, 11.4, 62],
    ['skybridge', 0, 7.6, 0],
    ['west catwalk', -40, 4.2, 0],
    ['east catwalk', 40, 4.2, 30],
    ['west cross bridge', -30, 4.0, -52],
    ['east cross bridge', 30, 4.0, 52],
    ['west bastion 1F', -70, 3.8, 0],
    ['west bastion 2F', -70, 7.6, 8],
    ['east bastion 2F', 70, 7.6, 8],
    ['plaza floor', -18, -3.2, 22],
    ['bunker terrace', 0, 0.8, 0],
  ];
  const bad = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('bots can walk from each citadel 1F up to 2F, 3F and the skybridge (complete nav paths)', () => {
  const bad: string[] = [];
  for (const cz of [-62, 62]) {
    const from = { x: 0, y: 3.8, z: cz };
    for (const [name, to] of [
      ['3F', { x: -6, y: 11.4, z: cz }],
      ['skybridge', { x: 0, y: 7.6, z: Math.sign(cz) * 20 }],
    ] as const) {
      const p = findPath(g, from, to, { maxExpand: GAME_TUNING.nav.maxExpand * 4 });
      if (!p.complete) bad.push(`${cz < 0 ? 'north' : 'south'} → ${name}`);
    }
  }
  for (const bx of [-70, 70]) {
    if (!findPath(g, { x: bx, y: 3.8, z: 0 }, { x: bx, y: 7.6, z: 8 }, { maxExpand: GAME_TUNING.nav.maxExpand * 4 }).complete) bad.push(`bastion ${bx} → 2F`);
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

const PLAZA = { x: 36, z: 38 }; // sunken plaza incl. its sloped rim
const crossesPlaza = (axis: 'x' | 'z', c: number, a: number, b: number) => {
  const [cross, along] = axis === 'x' ? [PLAZA.z, PLAZA.x] : [PLAZA.x, PLAZA.z];
  return Math.abs(c) < cross && Math.min(b, along) - Math.max(a, -along) > 20;
};
test('no clear ground-level line (east–west or north–south) longer than 120 m outside the sunken plaza', () => {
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
          // lines across the sunken plaza (bowl with sloped rim, original layout) are not counted
          if (crossesPlaza(axis, c, a, b)) continue;
          const ay = groundHeightAt('citadel', ax, az) + 1.6;
          const by = groundHeightAt('citadel', bx, bz) + 1.6;
          const o = new THREE.Vector3(ax, ay, az);
          const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
          const len = d.length();
          d.normalize();
          if (raycastWorldSegment('citadel', o, d, len, map.colliders) < len - 0.01) break;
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
console.log('all citadel tests passed');
