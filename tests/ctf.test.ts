// Capture the Flag rules and per-map layout — run: npm test
import assert from 'node:assert/strict';
import { buildWorldMap } from '../src/game/worldMap';
import { buildNavGrid, findNearestNode, findPath } from '../src/game/navGrid';
import {
  canTake,
  ctfBaseRadius,
  ctfFlagsPerTeam,
  ctfScore,
  decideCtfTimeUp,
  flagCarriedBy,
  flagsLeft,
  insideBaseZone,
  makeFlags,
  pickFlagSites,
  placeDroppedFlag,
  planCtfLayout,
  pushOutOfBaseZone,
} from '../src/game/ctf';
import { GAME_TUNING } from '../src/game/tuning';
import type { MapId } from '../src/game/types';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}
const d3 = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

console.log('Capture the Flag');
test('flags per team: 3, and 2 on the small maps', () => {
  assert.equal(ctfFlagsPerTeam('valley'), 3);
  assert.equal(ctfFlagsPerTeam('metropolis'), 3);
  assert.equal(ctfFlagsPerTeam('tower'), 2);
  assert.equal(ctfFlagsPerTeam('complex'), 2);
});

test('only the other team can take a flag, and only while it lies on the ground', () => {
  const flags = makeFlags({ ally: [{ x: 0, y: 0, z: 0 }], enemy: [{ x: 50, y: 0, z: 0 }] });
  const [allyFlag, enemyFlag] = flags;
  assert.ok(canTake(enemyFlag, 'ally') && !canTake(enemyFlag, 'enemy'));
  assert.ok(canTake(allyFlag, 'enemy') && !canTake(allyFlag, 'ally'), 'a team never picks up its own flag');
  enemyFlag.state = 'carried';
  enemyFlag.carrier = 'player';
  assert.ok(!canTake(enemyFlag, 'ally'));
  assert.equal(flagCarriedBy(flags, 'player'), enemyFlag);
  enemyFlag.state = 'dropped';
  enemyFlag.carrier = null;
  assert.ok(canTake(enemyFlag, 'ally'), 'a dropped flag can be taken again by the other team');
  enemyFlag.state = 'captured';
  assert.ok(!canTake(enemyFlag, 'ally'), 'scored flags are gone');
  assert.equal(ctfScore(flags, 'ally'), 1);
  assert.equal(flagsLeft(flags, 'enemy'), 0);
});

test('time-up: more points win, equal points draw', () => {
  assert.equal(decideCtfTimeUp(2, 1), 'victory');
  assert.equal(decideCtfTimeUp(0, 1), 'defeat');
  assert.equal(decideCtfTimeUp(1, 1), 'draw');
  assert.equal(decideCtfTimeUp(0, 0), 'draw');
});

test('base no-entry area: pushed out to the edge, only on the base floor', () => {
  const base = { x: 10, y: 0, z: 10 };
  assert.ok(insideBaseZone({ x: 15, y: 0, z: 10 }, base, 15));
  assert.ok(!insideBaseZone({ x: 15, y: 8, z: 10 }, base, 15), 'a floor above is not part of the area');
  const q = pushOutOfBaseZone({ x: 15, z: 10 }, base, 15);
  assert.ok(Math.abs(q.x - 25) < 1e-9 && Math.abs(q.z - 10) < 1e-9);
});

test('flag sites: own half, away from the base, spread apart', () => {
  const cands = [];
  for (let x = -100; x <= 100; x += 10) for (let z = -60; z <= 60; z += 10) cands.push({ x, y: 0, z });
  const own = { x: -90, y: 0, z: 0 };
  const foe = { x: 90, y: 0, z: 0 };
  const sites = pickFlagSites(cands, own, foe, 3, { minBaseDist: 22, reachable: () => true });
  assert.equal(sites.length, 3);
  for (const s of sites) {
    assert.ok(d3(s, own) >= 22 && d3(s, own) < d3(s, foe) * 0.75, `site (${s.x},${s.z})`);
  }
  const minSep = Math.min(d3(sites[0], sites[1]), d3(sites[0], sites[2]), d3(sites[1], sites[2]));
  assert.ok(minSep >= 40, `sites only ${minSep.toFixed(0)}m apart`);
});

const MAPS: MapId[] = ['valley', 'citadel', 'harbor', 'metropolis', 'tower', 'complex', 'jungle', 'town', 'village', 'plant', 'subway'];
for (const mapId of MAPS) {
  test(`${mapId}: every flag reachable by both teams, outside both bases, a path from the base to each`, () => {
    const map = buildWorldMap(makeStubPalette(), mapId);
    const nav = buildNavGrid(map);
    const lay = planCtfLayout(map, nav);
    const n = ctfFlagsPerTeam(mapId);
    const R = ctfBaseRadius(mapId);
    assert.equal(lay.sites.ally.length, n, 'ally flags');
    assert.equal(lay.sites.enemy.length, n, 'enemy flags');
    const minBase = GAME_TUNING.ctf.flagMinBaseDistByMap[mapId] ?? GAME_TUNING.ctf.flagMinBaseDist;
    const report: string[] = [];
    for (const side of ['ally', 'enemy'] as const) {
      const own = lay.bases[side];
      const foe = lay.bases[side === 'ally' ? 'enemy' : 'ally'];
      for (const s of lay.sites[side]) {
        assert.ok(d3(s, own) >= minBase, `${side} flag too close to its base`);
        assert.ok(!insideBaseZone(s, foe, R + 2), `${side} flag inside the other base`);
        assert.ok(d3(s, own) < d3(s, foe), `${side} flag (${s.x.toFixed(0)},${s.z.toFixed(0)}) not in its own territory`);
        const node = findNearestNode(nav, s.x, s.y, s.z, 3, 1.6);
        assert.ok(node >= 0 && lay.reach![node] === 1, `${side} flag (${s.x.toFixed(0)},${s.z.toFixed(0)}) not reachable by both`);
        // The attackers (other team) must be able to walk from their base to the flag and back home.
        const p = findPath(nav, foe, s, { maxExpand: GAME_TUNING.nav.maxExpand * 6 });
        assert.ok(p.complete, `no path from the other base to ${side} flag`);
      }
      report.push(`${side}: ${lay.sites[side].map((s) => `(${s.x.toFixed(0)},${s.y.toFixed(1)},${s.z.toFixed(0)}) ${d3(s, own).toFixed(0)}m`).join(' ')}`);
    }
    console.log(`       ${mapId} bases ${d3(lay.bases.ally, lay.bases.enemy).toFixed(0)}m apart — ${report.join(' | ')}`);
    // A flag dropped somewhere unreachable lands on the nearest spot both teams can reach.
    const off = { x: lay.bases.ally.x + (mapId === 'metropolis' ? 0 : 0), y: lay.bases.ally.y + 40, z: lay.bases.ally.z };
    const placed = placeDroppedFlag(nav, lay.reach!, off);
    const pn = findNearestNode(nav, placed.x, placed.y, placed.z, 1, 0.5);
    assert.ok(pn >= 0 && lay.reach![pn] === 1, 'dropped flag not moved onto reachable ground');
  });
}

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('all ctf tests passed');
