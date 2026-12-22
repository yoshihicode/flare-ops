// Movement speed rules (run: npm test).
import assert from 'node:assert/strict';
import { computeMoveSpeed, directionSpeedMult, MoveSpeedInput } from '../src/game/movement';
import { WEAPON_SPECS } from '../src/game/weapons';

const base: MoveSpeedInput = {
  stance: 'stand', isSprinting: false, moveFwd: 1, moveRight: 0, ads: false,
  bandaging: false, landingSlow: false, carryingFlag: false, mobilityFactor: 1,
};
const speed = (o: Partial<MoveSpeedInput>) => computeMoveSpeed({ ...base, ...o });
const near = (a: number, b: number, msg: string) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message}`); }
}

console.log('Movement speed (指示2)');
test('walk forward 3.1, sprint 6.0, crouch 2.15, prone 1.05', () => {
  near(speed({}), 3.1, 'walk');
  near(speed({ isSprinting: true }), 6.0, 'sprint');
  near(speed({ stance: 'crouch' }), 2.15, 'crouch');
  near(speed({ stance: 'prone' }), 1.05, 'prone');
});
test('backwards 60%, sideways 80%, diagonals blend', () => {
  near(speed({ moveFwd: -1 }), 3.1 * 0.6, 'back');
  near(speed({ moveFwd: 0, moveRight: 1 }), 3.1 * 0.8, 'strafe');
  near(speed({ moveFwd: 1, moveRight: 1 }), 3.1 * 0.9, 'forward-diagonal');
  near(speed({ moveFwd: -1, moveRight: -1 }), 3.1 * 0.7, 'back-diagonal');
  assert.ok(speed({ moveFwd: -1 }) < speed({ moveRight: 1 }) && speed({ moveRight: 1 }) < speed({}), 'back < strafe < forward');
});
test('no input means no target speed', () => {
  assert.equal(directionSpeedMult(0, 0), 0);
  assert.equal(speed({ moveFwd: 0, moveRight: 0 }), 0);
});
test('modifiers stack: ADS 0.55, bandaging 0.45, landing 0.68, flag 0.85, weapon mobility', () => {
  near(speed({ ads: true }), 3.1 * 0.55, 'ads');
  near(speed({ ads: true, moveFwd: -1 }), 3.1 * 0.6 * 0.55, 'ads backwards');
  near(speed({ bandaging: true, landingSlow: true, carryingFlag: true }), 3.1 * 0.45 * 0.68 * 0.85, 'stacked');
  near(speed({ mobilityFactor: WEAPON_SPECS.dmr.mobilityFactor }), 3.1 * WEAPON_SPECS.dmr.mobilityFactor, 'dmr weight');
});
test('sprint-to-fire: machine gun slowest, then the DMR; pistol fastest', () => {
  const t = Object.values(WEAPON_SPECS).map((w) => [w.id, w.sprintToFireSec] as const);
  const sorted = [...t].sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  assert.equal(sorted[0], 'pistol');
  assert.equal(sorted[sorted.length - 1], 'lmg');
  assert.equal(sorted[sorted.length - 2], 'dmr');
});

console.log(failures === 0 ? '\nAll movement tests passed.' : `\n${failures} test(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
