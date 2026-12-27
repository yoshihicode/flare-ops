// Per-part hitboxes (指示8) — run: npm test
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createBotActor } from '../src/game/entities';
import {
  absorbWithArmor,
  computeBodyPose,
  getHitboxes,
  hitGroup,
  rayCapsuleIntersect,
  rayHitboxes,
  raySphereIntersect,
  type HitboxPose,
} from '../src/game/hitboxes';
import { GAME_TUNING } from '../src/game/tuning';
import type { Stance } from '../src/game/types';
import { makeStubPalette } from './stubPalette';

let failures = 0;
function test(name: string, fn: () => void) {
  try { fn(); console.log(`  ok   ${name}`); } catch (e) { failures++; console.log(`  FAIL ${name}\n       ${(e as Error).message.split('\n').join('\n       ')}`); }
}
const near = (a: number, b: number, eps = 1e-4) => Math.abs(a - b) <= eps;
console.log('Hitboxes (指示8)');

test('ray vs capsule / sphere', () => {
  const o = { x: -5, y: 0, z: 0 };
  const d = { x: 1, y: 0, z: 0 };
  // vertical capsule at x=0 from y=-1..1, r=0.5 → hit at x=-0.5 (t=4.5)
  assert.ok(near(rayCapsuleIntersect(o, d, 0, -1, 0, 0, 1, 0, 0.5, 10)!, 4.5));
  // ray passing above the top cap centre at y=1.3 hits the rounded cap
  const t = rayCapsuleIntersect({ x: -5, y: 1.3, z: 0 }, d, 0, -1, 0, 0, 1, 0, 0.5, 10)!;
  assert.ok(near(t, 5 - Math.sqrt(0.25 - 0.09)), `cap t=${t}`);
  assert.equal(rayCapsuleIntersect({ x: -5, y: 1.6, z: 0 }, d, 0, -1, 0, 0, 1, 0, 0.5, 10), null);
  assert.equal(rayCapsuleIntersect(o, d, 0, -1, 0, 0, 1, 0, 0.5, 4.0), null, 'beyond maxT');
  assert.equal(rayCapsuleIntersect({ x: 0, y: 0, z: 0 }, d, 0, -1, 0, 0, 1, 0, 0.5, 4.0), 0, 'starting inside');
  assert.ok(near(raySphereIntersect(o, d, 0, 0, 0, 1, 10)!, 4));
  assert.equal(raySphereIntersect({ x: 5, y: 0, z: 0 }, d, 0, 0, 0, 1, 10), null, 'sphere behind');
});

// Bot skeleton posed with the same targets the animation eases to.
function posedBot(stance: Stance, moving: boolean, walkPhase: number, yaw: number, ads = 0, reload: number | null = null, looting = false) {
  const bot = createBotActor('t', 'enemy', new THREE.Vector3(3, 1, -2), makeStubPalette());
  const p = computeBodyPose({ stance, moving, sprinting: false, walkPhase, throwK: null, ads, reload, looting });
  bot.group.rotation.y = yaw;
  bot.bodyPivot.position.set(0, p.pivotY, p.pivotZ);
  bot.bodyPivot.rotation.set(p.pivotRx, 0, 0);
  bot.upperBody.rotation.set(p.upperRx, 0, 0);
  bot.headGroup.rotation.set(p.headRx, 0, 0);
  bot.leftArm.rotation.set(p.leftArmRx, p.leftArmRy, p.leftArmRz);
  bot.leftForearm.rotation.set(p.leftForeRx, 0, 0);
  bot.rightArm.rotation.set(p.rightArmRx, p.rightArmRy, p.rightArmRz);
  bot.rightForearm.rotation.set(p.rightForeRx, 0, 0);
  bot.leftLeg.rotation.set(p.leftLegRx, 0, p.leftLegRz);
  bot.leftKnee.rotation.set(p.leftKneeRx, 0, 0);
  bot.rightLeg.rotation.set(p.rightLegRx, 0, p.rightLegRz);
  bot.rightKnee.rotation.set(p.rightKneeRx, 0, 0);
  bot.rifleGroup.position.set(p.rifleX, p.rifleY, p.rifleZ);
  bot.rifleGroup.rotation.set(p.rifleRx, 0, 0);
  bot.group.updateMatrixWorld(true);
  const pose: HitboxPose = { x: 3, y: 1, z: -2, yaw, stance, moving, sprinting: false, walkPhase, throwK: null, ads, reload, looting, lean: 0 };
  return { bot, boxes: getHitboxes(pose) };
}

const CASES: Array<[Stance, boolean, number, number, (number | null)?, boolean?]> = [
  ['stand', false, 0, 0], ['stand', true, 1.2, 0], ['stand', true, 4.0, 0], ['crouch', false, 0, 0], ['crouch', true, 2.0, 0], ['prone', false, 0, 0],
  ['stand', false, 0, 1], ['crouch', false, 0, 1], ['stand', false, 0, 0, 0.3], ['crouch', true, 1.0, 0, 0.8], ['prone', false, 0, 0, 0.5], ['crouch', false, 0, 0, null, true],
];
for (const [stance, moving, phase, ads, reload = null, looting = false] of CASES) {
  const label = `${stance}${moving ? ` walking (phase ${phase})` : ''}${ads ? ' aiming down sights' : ''}${reload !== null ? ` reloading ${reload}` : ''}${looting ? ' searching a body' : ''}`;
  test(`${label}: hit parts follow the model's bones`, () => {
    const { bot, boxes } = posedBot(stance, moving, phase, 0.7, ads, reload, looting);
    const byPart = new Map(boxes.map((b) => [b.part, b]));
    const w = new THREE.Vector3();
    const check = (o: THREE.Object3D, part: string, lx = 0, ly = 0) => {
      w.set(lx, ly, 0).applyMatrix4(o.matrixWorld);
      const h = byPart.get(part as never)!;
      assert.ok(near(w.x, h.ax, 1e-3) && near(w.y, h.ay, 1e-3) && near(w.z, h.az, 1e-3), `${part}: model (${w.toArray().map((v) => v.toFixed(3))}) vs hitbox (${[h.ax, h.ay, h.az].map((v) => v.toFixed(3))})`);
    };
    check(bot.headGroup, 'head', 0, GAME_TUNING.hitbox.head.centerY);
    check(bot.leftArm, 'upperArmL');
    check(bot.rightArm, 'upperArmR');
    check(bot.leftForearm, 'forearmL');
    check(bot.rightForearm, 'forearmR');
    check(bot.leftLeg, 'thighL');
    check(bot.rightLeg, 'thighR');
    check(bot.leftKnee, 'shinL');
    check(bot.rightKnee, 'shinR');
  });
  test(`${label}: the model's surface lies on the hit parts`, () => {
    const { bot, boxes } = posedBot(stance, moving, phase, 0.7, ads, reload, looting);
    let total = 0, inside = 0;
    const v = new THREE.Vector3();
    const tol = 0.05;
    // The visible near model: skinned meshes whose vertices follow their bone (shadow-only mesh excluded).
    bot.group.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !m.visible || m === bot.shadowMesh) return;
      const pos = m.geometry.getAttribute('position');
      const skin = m.geometry.getAttribute('skinIndex');
      for (let i = 0; i < pos.count; i++) {
        if (m.skeleton.bones[skin.getX(i)] === (bot.rifleGroup as unknown)) continue; // the rifle cannot be shot
        m.applyBoneTransform(i, v.fromBufferAttribute(pos, i)).applyMatrix4(m.matrixWorld);
        total++;
        for (const h of boxes) {
          const abx = h.bx - h.ax, aby = h.by - h.ay, abz = h.bz - h.az;
          const ab2 = abx * abx + aby * aby + abz * abz;
          const t = ab2 > 0 ? Math.max(0, Math.min(1, ((v.x - h.ax) * abx + (v.y - h.ay) * aby + (v.z - h.az) * abz) / ab2)) : 0;
          const d = Math.hypot(v.x - h.ax - abx * t, v.y - h.ay - aby * t, v.z - h.az - abz * t);
          if (d <= h.r + tol) { inside++; break; }
        }
      }
    });
    const share = inside / total;
    console.log(`       ${label}: ${(share * 100).toFixed(1)}% of ${total} model vertices within ${tol * 100}cm of a hit part`);
    assert.ok(share >= 0.9, `only ${(share * 100).toFixed(1)}%`);
  });
}

test('stance shapes: standing head ~1.6m; prone lies flat, head forward and legs back', () => {
  const base = { x: 0, y: 0, z: 0, yaw: 0, moving: false, sprinting: false, walkPhase: 0, throwK: null, lean: 0 };
  const stand = getHitboxes({ ...base, stance: 'stand' });
  assert.ok(stand[0].ay > 1.5 && stand[0].ay < 1.7, `head y ${stand[0].ay}`);
  const prone = getHitboxes({ ...base, stance: 'prone' });
  const head = prone.find((h) => h.part === 'head')!;
  const shin = prone.find((h) => h.part === 'shinL')!;
  assert.ok(Math.max(...prone.map((h) => Math.max(h.ay, h.by))) < 0.55, 'prone body below 0.55m');
  assert.ok(head.az > 0.3 && shin.bz < -0.9, `head z ${head.az.toFixed(2)}, foot z ${shin.bz.toFixed(2)}`);
});

test('lean moves the head fully and the chest partly, legs not at all', () => {
  const base = { x: 0, y: 0, z: 0, yaw: 0, stance: 'stand' as Stance, moving: false, sprinting: false, walkPhase: 0, throwK: null };
  const a = getHitboxes({ ...base, lean: 0 }).map((h) => ({ ...h }));
  const b = getHitboxes({ ...base, lean: 0.36 });
  // yaw 0 faces +Z, so the body's right is -X
  const dx = (p: string) => b.find((h) => h.part === p)!.ax - a.find((h) => h.part === p)!.ax;
  assert.ok(near(dx('head'), -0.36) && near(dx('chest'), -0.18) && near(dx('thighL'), 0));
});

test('nearest part wins; a shot through the legs hits a leg', () => {
  const boxes = getHitboxes({ x: 0, y: 0, z: 0, yaw: 0, stance: 'stand', moving: false, sprinting: false, walkPhase: 0, throwK: null, lean: 0 });
  const shoot = (y: number) => rayHitboxes({ x: 0, y, z: 10 }, { x: 0, y: 0, z: -1 }, 20, boxes)?.part ?? null;
  assert.equal(shoot(1.6), 'head');
  assert.equal(shoot(1.3), 'chest');
  assert.equal(shoot(1.0), 'abdomen');
  const legShot = rayHitboxes({ x: 0.095, y: 0.5, z: 10 }, { x: 0, y: 0, z: -1 }, 20, boxes);
  assert.ok(legShot && hitGroup(legShot.part) === 'leg', `got ${legShot?.part}`);
  // From the side, level with the middle of the +X upper arm: the arm is in front of the chest.
  const ua = boxes.find((h) => h.part === 'upperArmR')!;
  const armShot = rayHitboxes({ x: 10, y: (ua.ay + ua.by) / 2, z: (ua.az + ua.bz) / 2 }, { x: -1, y: 0, z: 0 }, 20, boxes);
  assert.ok(armShot && armShot.part === 'upperArmR', `side shot at the upper arm got ${armShot?.part}`);
});

test('chest plate soaks 75% of chest hits until used up; other parts unaffected', () => {
  assert.deepEqual(absorbWithArmor(40, 'chest', 100), { damage: 10, armor: 70 });
  assert.deepEqual(absorbWithArmor(40, 'chest', 12), { damage: 28, armor: 0 });
  assert.deepEqual(absorbWithArmor(40, 'chest', 0), { damage: 40, armor: 0 });
  assert.deepEqual(absorbWithArmor(40, 'abdomen', 100), { damage: 40, armor: 100 });
  assert.deepEqual(absorbWithArmor(40, null, 100), { damage: 40, armor: 100 });
});

if (failures > 0) {
  console.log(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log('\nall hitbox tests passed');
