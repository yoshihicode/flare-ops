// Elimination rules (指示6) — run: npm test
import assert from 'node:assert/strict';
import { buildWorldMap } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath, floodReachable, walkableArea } from '../src/game/navGrid';
import {
  ELIMINATION_WALKABLE_AREA,
  computeTeamSize,
  decideMatchResult,
  decideRoundResult,
  eliminationPlayArea,
  insidePlayArea,
  pickOpposingAnchor,
  selectSpawnPoints,
  sidesForRound,
} from '../src/game/elimination';
import { GAME_TUNING } from '../src/game/tuning';
import type { MapId } from '../src/game/types';
import { makeStubPalette } from './stubPalette';

const MAPS: MapId[] = ['valley', 'citadel', 'harbor', 'metropolis', 'tower', 'complex', 'jungle', 'town', 'village', 'plant', 'subway'];
let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}
const T = GAME_TUNING.elimination;

console.log('Elimination rules (指示6)');
test('round: wipe-out, simultaneous wipe-out = draw, time-out by survivors', () => {
  assert.equal(decideRoundResult(3, 0, false), 'ally');
  assert.equal(decideRoundResult(0, 2, false), 'enemy');
  assert.equal(decideRoundResult(0, 0, false), 'draw');
  assert.equal(decideRoundResult(2, 2, false), null);
  assert.equal(decideRoundResult(3, 2, true), 'ally');
  assert.equal(decideRoundResult(1, 4, true), 'enemy');
  assert.equal(decideRoundResult(2, 2, true), 'draw');
});
test(`match: first to ${T.roundsToWin}; after ${T.maxRounds} rounds more wins decides, else draw`, () => {
  assert.equal(decideMatchResult(3, 1, 4), 'victory');
  assert.equal(decideMatchResult(2, 3, 5), 'defeat');
  assert.equal(decideMatchResult(2, 2, 6), null);
  assert.equal(decideMatchResult(2, 1, 7), 'victory'); // 4 drawn rounds
  assert.equal(decideMatchResult(1, 1, 7), 'draw');
  assert.equal(decideMatchResult(0, 0, 7), 'draw');
});
test('sides swap every round', () => {
  assert.deepEqual(sidesForRound(1), { ally: 'A', enemy: 'B' });
  assert.deepEqual(sidesForRound(2), { ally: 'B', enemy: 'A' });
  assert.deepEqual(sidesForRound(3), { ally: 'A', enemy: 'B' });
});
test('team size clamps to min/max and honours overrides', () => {
  // (a map without a fixed size in teamSizeOverrideByMap)
  assert.equal(computeTeamSize(1000, 'town'), T.minTeamSize);
  assert.equal(computeTeamSize(1e7, 'town'), T.maxTeamSize);
  assert.equal(computeTeamSize(70000, 'town'), 10);
  assert.equal(computeTeamSize(70000, 'tower'), T.minTeamSize); // indoor factor 0.6 → 6
  const custom = { ...T, teamSizeOverrideByMap: { valley: 4 } };
  assert.equal(computeTeamSize(70000, 'valley', custom), 4);
});

for (const id of MAPS) {
  test(`${id}: team size, play area and spawn points`, () => {
    const m = buildWorldMap(makeStubPalette(), id);
    const g = buildNavGrid(m);
    const area = eliminationPlayArea(id, m.playRadius, m.boundsShape);
    const live = walkableArea(g, (x, z) => insidePlayArea(x, z, area.radius, area.shape));
    const table = ELIMINATION_WALKABLE_AREA[id];
    assert.ok(Math.abs(live - table) / table < 0.02, `briefing table ${table} vs live ${Math.round(live)} — update ELIMINATION_WALKABLE_AREA`);
    const n = computeTeamSize(live, id);
    assert.equal(n, computeTeamSize(table, id));
    // a fixed per-map size (teamSizeOverrideByMap) may sit outside the area-based range
    const fixed = T.teamSizeOverrideByMap[id];
    assert.ok(fixed !== undefined ? n === fixed : n >= T.minTeamSize && n <= T.maxTeamSize);

    const inside = (x: number, z: number) => insidePlayArea(x, z, area.radius, area.shape, 3);
    const A = m.anchors.playerSpawnDefault;
    const B = pickOpposingAnchor(A, m.anchors.enemyBotSpawns, inside);
    assert.ok(inside(A.x, A.z) && inside(B.x, B.z), 'both spawn anchors inside the play area');
    const reach = floodReachable(g, findNearestNode(g, A.x, A.y, A.z));
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const anchor of [A, B]) {
      const pts = selectSpawnPoints(g, anchor, n, { spacing: T.spawnSpacing, maxRadius: T.spawnMaxRadius, inside, reachable: reach, random: rnd });
      assert.equal(pts.length, n);
      for (let i = 0; i < pts.length; i++) {
        assert.ok(inside(pts[i].x, pts[i].z), 'spawn inside play area');
        assert.ok(Math.abs(pts[i].y - anchor.y) <= 1.2, `spawn on the anchor's floor (${pts[i].y.toFixed(1)} vs ${anchor.y.toFixed(1)})`);
        for (let j = 0; j < i; j++) {
          const d = Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
          assert.ok(d >= T.spawnSpacing - 1e-6, `spawns ${i}/${j} only ${d.toFixed(2)}m apart`);
        }
      }
    }
    // The two sides can reach each other on foot.
    const s = findNearestNode(g, A.x, A.y, A.z);
    const e = findNearestNode(g, B.x, B.y, B.z);
    assert.ok(reach[e], 'side B spawn connected to side A');
    const path = findPath(g, { x: A.x, y: A.y, z: A.z }, { x: B.x, y: B.y, z: B.z }, { maxExpand: GAME_TUNING.nav.maxExpand });
    assert.ok(path.complete && s >= 0, 'path between the two spawn areas');
    console.log(`       ${id}: ${n}対${n}, area ${Math.round(live)}m², A(${A.x.toFixed(0)},${A.y.toFixed(1)},${A.z.toFixed(0)}) B(${B.x.toFixed(0)},${B.y.toFixed(1)},${B.z.toFixed(0)}), ${Math.round(Math.hypot(A.x - B.x, A.z - B.z))}m apart`);
  });
}

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('\nall elimination tests passed');
