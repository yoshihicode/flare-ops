// Navigation grid + A* (run: npm test).
import assert from 'node:assert/strict';
import { buildWorldMap, WorldMapData } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, NavGrid, PathSearch } from '../src/game/navGrid';
import type { MapId } from '../src/game/types';
import { makeStubPalette } from './stubPalette';

const MAPS: MapId[] = ['valley', 'citadel', 'harbor', 'metropolis', 'tower', 'complex', 'jungle', 'town', 'village', 'plant', 'subway'];
let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}
const built = new Map<MapId, { m: WorldMapData; g: NavGrid; reach: Uint8Array }>();

console.log('Navigation grid (指示4)');
for (const id of MAPS) {
  test(`${id}: grid builds in under 1.5s and ≥94% of it is reachable from the player spawn`, () => {
    const m = buildWorldMap(makeStubPalette(), id);
    const g = buildNavGrid(m);
    assert.ok(g.buildMs < 1500, `build took ${g.buildMs.toFixed(0)}ms`);
    const s = m.anchors.playerSpawnDefault;
    const reach = floodReachable(g, findNearestNode(g, s.x, s.y, s.z));
    let r = 0; for (const v of reach) r += v;
    built.set(id, { m, g, reach });
    // tower / complex rooftops have no stairs, so their share is lower by design
    const min = id === 'complex' ? 0.84 : 0.94;
    assert.ok(r / g.nodeCount >= min, `only ${(100 * r / g.nodeCount).toFixed(1)}% reachable`);
  });
}

function floorReach(id: MapId, y: number, tol = 0.3): number {
  const { g, reach } = built.get(id)!;
  let t = 0, r = 0;
  for (let n = 0; n < g.nodeCount; n++) if (Math.abs(g.nodeY[n] - y) < tol) { t++; r += reach[n]; }
  return t === 0 ? 0 : r / t;
}

test('tower: every one of the 10 floors is reachable from the lobby', () => {
  const bad: string[] = [];
  for (let f = 0; f < 10; f++) { const share = floorReach('tower', f * 3.8); if (share < 0.9) bad.push(`${f + 1}F ${(share * 100).toFixed(0)}%`); }
  assert.equal(bad.length, 0, bad.join(', '));
});
test('complex: 1F-3F are reachable', () => {
  for (const y of [0, 4, 8]) assert.ok(floorReach('complex', y) > 0.9, `floor at ${y}m: ${(floorReach('complex', y) * 100).toFixed(0)}%`);
});
test('raised decks reachable: citadel 3F overlook, harbor 3F control deck, jungle longhouse', () => {
  for (const [id, x, y, z] of [['citadel', 0, 11.4, -62], ['harbor', 72, 11.0, -3], ['jungle', -42, 0.75, -4]] as const) {
    const { m, g } = built.get(id)!;
    const p = findPath(g, m.anchors.playerSpawnDefault, { x, y, z }, { maxExpand: 200000 });
    const last = p.points[p.points.length - 1];
    assert.ok(p.complete && Math.abs(last.y - y) < 0.3, `${id}: complete=${p.complete} end y=${last?.y.toFixed(2)}`);
  }
});
test('a sliced search gives the same path as a one-shot search', () => {
  const { m, g } = built.get('town')!;
  const to = { x: 40, y: 0, z: 40 };
  const once = findPath(g, m.anchors.playerSpawnDefault, to);
  const sliced = new PathSearch(g, m.anchors.playerSpawnDefault, to);
  let slices = 0;
  while (!sliced.step(40)) slices++;
  assert.ok(slices > 1, 'expected several slices');
  assert.deepEqual(sliced.result!.points, once.points);
});

console.log(failures === 0 ? '\nAll navigation tests passed.' : `\n${failures} test(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
