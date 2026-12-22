// 港湾 (harbor) review checks — run: npm test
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

console.log('港湾 review');
const map = buildWorldMap(makeStubPalette(), 'harbor');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

test('the original places are still reachable (dock floor, viaducts, terminal floors, warehouse catwalk, fuel tanks yard)', () => {
  const spots: Array<[string, number, number, number]> = [
    ['dock floor', 0, -5.4, 20],
    ['dock causeway top', 0, -2.6, 0],
    ['main viaduct', 0, 5.8, 0],
    ['north overpass', 0, 5.2, -38],
    ['terminal 1F', 64, 3.4, -3],
    ['terminal 2F', 66, 7.2, -3],
    ['terminal 3F', 72, 11.0, -3],
    ['warehouse 1F', -66, 3.4, 1],
    ['warehouse catwalk', -61, 6.8, 1],
    ['fuel terminal', 0, 3.4, 78],
  ];
  const bad = spots.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('the new areas are reachable (container yard lanes, truck gate, rail platform, sheds, reefer stacks)', () => {
  const spots: Array<[string, number, number]> = [
    ['yard lane', 5, -83],
    ['yard back lane', 5, -111],
    ['truck gate', 104, 0],
    ['reefer lane', 70, -70],
    ['trailer park', -70, -70],
    ['rail crossing', -105, -7],
    ['between the sheds', -82, 64],
    ['bulk piles', 80, 56],
  ];
  const bad = spots.filter(([, x, z]) => !reachable(x, groundHeightAt('harbor', x, z), z, 1.2)).map(([n]) => n);
  assert.ok(reachable(-94.2, groundHeightAt('harbor', -94.2, 0) + 1.1, 0, 1.2), 'rail loading platform');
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

const DOCK = { x: 50, z: 64 }; // basin incl. its sloped rim
const crossesDock = (axis: 'x' | 'z', c: number, a: number, b: number) => {
  const [cross, along] = axis === 'x' ? [DOCK.z, DOCK.x] : [DOCK.x, DOCK.z];
  return Math.abs(c) < cross && Math.min(b, along) - Math.max(a, -along) > 20;
};
test('no clear ground-level line (east–west or north–south) longer than 120 m outside the drydock basin', () => {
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
          // lines across the drydock basin itself (pit with sloped rim, original layout) are not counted
          if (crossesDock(axis, c, a, b)) continue;
          const ay = groundHeightAt('harbor', ax, az) + 1.6;
          const by = groundHeightAt('harbor', bx, bz) + 1.6;
          const o = new THREE.Vector3(ax, ay, az);
          const d = new THREE.Vector3(bx - ax, by - ay, bz - az);
          const len = d.length();
          d.normalize();
          if (raycastWorldSegment('harbor', o, d, len, map.colliders) < len - 0.01) break;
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
console.log('all harbor tests passed');
