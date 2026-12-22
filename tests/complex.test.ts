// 3層大型複合オフィスビル (complex) review checks — run: npm test
import assert from 'node:assert/strict';
import { buildWorldMap } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import { GAME_TUNING } from '../src/game/tuning';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}

console.log('3層大型複合オフィスビル review');
const map = buildWorldMap(makeStubPalette(), 'complex');
const g = buildNavGrid(map);
const spawn = map.anchors.playerSpawnDefault;
const reach = floodReachable(g, findNearestNode(g, spawn.x, spawn.y, spawn.z));
const reachable = (x: number, y: number, z: number, dy = 0.8) => {
  const n = findNearestNode(g, x, y, z, 3, dy);
  return n >= 0 && reach[n] === 1 && Math.abs(g.nodeY[n] - y) < dy;
};
console.log(`       walkable area ${walkableArea(g).toFixed(0)} m², waypoints ${map.waypoints.length}`);

const FLOORS: Array<[string, number, number, number]> = [];
for (let f = 0; f < 3; f++) {
  const y = f === 0 ? 0.06 : f * 4.0;
  FLOORS.push([`${f + 1}F west`, -20, y, 0], [`${f + 1}F east`, 20, y, 0], [`${f + 1}F north`, 0, y, -20]);
}
FLOORS.push(['west exterior stair landing', -45.8, 4.0, -8.5], ['east exterior stair landing', 45.8, 4.0, 8.5]);

test('every floor is reachable', () => {
  const bad = FLOORS.filter(([, x, y, z]) => !reachable(x, y, z)).map(([n]) => n);
  assert.deepEqual(bad, []);
});

test('bots can walk up every floor from the ground floor (complete nav paths)', () => {
  const bad: string[] = [];
  const from = { x: FLOORS[0][1], y: FLOORS[0][2], z: FLOORS[0][3] };
  for (const [n, x, y, z] of FLOORS) {
    if (y < 1) continue;
    if (!findPath(g, from, { x, y, z }, { maxExpand: GAME_TUNING.nav.maxExpand * 8 }).complete) bad.push(n);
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

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all complex tests passed');
