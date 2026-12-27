/**
 * Per-part hitboxes for players and bots, built from the same skeleton the bot model uses
 * (entities.ts createBotActor) and the same pose targets its animation uses (computeBodyPose).
 * Pure math: no three.js scene, meshes or bone matrices, so the multiplayer server can run the
 * exact same hit test.
 */
import * as THREE from 'three';
import type { Stance } from './types';
import { GAME_TUNING } from './tuning';

export type HitPart =
  | 'head'
  | 'chest'
  | 'abdomen'
  | 'upperArmL'
  | 'upperArmR'
  | 'forearmL'
  | 'forearmR'
  | 'thighL'
  | 'thighR'
  | 'shinL'
  | 'shinR';

export type HitGroup = 'head' | 'chest' | 'abdomen' | 'arm' | 'leg';

export function hitGroup(part: HitPart): HitGroup {
  switch (part) {
    case 'head':
    case 'chest':
    case 'abdomen':
      return part;
    case 'upperArmL':
    case 'upperArmR':
    case 'forearmL':
    case 'forearmR':
      return 'arm';
    default:
      return 'leg';
  }
}

/** A capsule (segment a–b with radius r); a sphere when a == b. */
export interface Hitbox {
  part: HitPart;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  r: number;
}

// ───────────────────────────── Body pose (shared with the bot animation) ─────────────────────────────

export interface BodyPoseInput {
  stance: Stance;
  moving: boolean;
  sprinting: boolean;
  walkPhase: number;
  /** 0..1 progress of a grenade throw, or null. */
  throwK: number | null;
  /** 0..1 how far the rifle is raised to the cheek (aiming down sights). */
  ads?: number;
  /** Reload progress 0..1 while reloading, otherwise null. */
  reload?: number | null;
  /** Kneeling over a fallen soldier, searching for ammunition. */
  looting?: boolean;
}

/** Joint angles (radians) and pivot offsets (m) of the body model for a stance / gait. */
export interface BodyPose {
  pivotY: number;
  pivotZ: number;
  pivotRx: number;
  upperRx: number;
  headRx: number;
  leftLegRx: number;
  leftLegRz: number;
  leftKneeRx: number;
  rightLegRx: number;
  rightLegRz: number;
  rightKneeRx: number;
  leftArmRx: number;
  leftArmRz: number;
  /** Arm twist about the upper arm's own axis: turns the elbow hinge so the forearm can reach across to the rifle. */
  leftArmRy: number;
  leftForeRx: number;
  rightArmRx: number;
  rightArmRz: number;
  rightArmRy: number;
  rightForeRx: number;
  rifleX: number;
  rifleY: number;
  rifleZ: number;
  rifleRx: number;
}

/**
 * Arm angles [rx, ry, rz, forearm rx] for the shouldered rifle (rifle at x 0.06, y 0.60, z 0.24 in the upper
 * body's frame, held level). Solved offline so the right palm sits on the grip and the left palm under the
 * front of the receiver; the crouch set accounts for the rifle being tilted against the forward lean.
 */
const ADS_ARMS = {
  stand: { right: [-0.75, -0.975, 0.526, -1.753], left: [-1.758, 0.651, 0.525, -0.653] },
  crouch: { right: [-0.793, -0.991, 0.536, -1.681], left: [-1.83, 0.563, 0.54, -0.544] },
} as const;

/** Target pose of the body model. The bot animation eases toward it; hitboxes use it directly. */
export function computeBodyPose(i: BodyPoseInput, out?: BodyPose): BodyPose {
  const swingAmp = i.sprinting ? 0.68 : 0.44;
  const swing = i.moving ? Math.sin(i.walkPhase) * swingAmp : 0;
  const p: BodyPose = out ?? ({} as BodyPose);
  p.pivotY = 0.9;
  p.pivotZ = 0;
  p.pivotRx = 0;
  p.upperRx = 0;
  p.headRx = 0;
  p.leftLegRx = swing;
  p.leftLegRz = 0;
  p.leftKneeRx = i.moving ? Math.max(0.05, -swing * 0.65 + 0.1) : 0.04;
  p.rightLegRx = -swing;
  p.rightLegRz = 0;
  p.rightKneeRx = i.moving ? Math.max(0.05, swing * 0.65 + 0.1) : 0.04;
  // Ready stance: right hand on the pistol grip, left hand under the front of the receiver.
  p.leftArmRx = -1.8;
  p.leftArmRy = 1.3;
  p.leftArmRz = 0.9;
  p.leftForeRx = -0.7;
  p.rightArmRx = -0.2;
  p.rightArmRy = -0.7;
  p.rightArmRz = 0.0;
  p.rightForeRx = -1.5;
  p.rifleX = 0.045;
  p.rifleY = 0.34;
  p.rifleZ = 0.2;
  p.rifleRx = 0;

  if (i.stance === 'prone') {
    p.pivotY = 0.11;
    p.pivotZ = -0.18;
    p.pivotRx = 1.55;
    p.upperRx = -0.1;
    p.headRx = -1.28;
    p.leftLegRx = 0.04;
    p.leftLegRz = -0.14;
    p.leftKneeRx = 0.08;
    p.rightLegRx = 0.04;
    p.rightLegRz = 0.14;
    p.rightKneeRx = 0.08;
    p.leftArmRx = -2.9;
    p.leftArmRy = 0;
    p.leftArmRz = 0.22;
    p.leftForeRx = -0.8;
    p.rightArmRx = -2.8;
    p.rightArmRy = 0;
    p.rightArmRz = -0.22;
    p.rightForeRx = -0.95;
    p.rifleX = 0.05;
    p.rifleY = 0.54;
    p.rifleZ = -0.14;
    p.rifleRx = -1.45;
  } else if (i.stance === 'crouch') {
    if (i.moving) {
      const cSwing = Math.sin(i.walkPhase) * 0.56;
      const bob = Math.abs(Math.cos(i.walkPhase)) * 0.04;
      p.pivotY = 0.69 + bob;
      p.pivotZ = -0.04;
      p.pivotRx = 0.14;
      p.upperRx = 0.12;
      p.headRx = -0.22;
      p.leftLegRx = -0.78 + cSwing;
      p.leftLegRz = -0.05;
      p.leftKneeRx = 1.08 + Math.max(0, cSwing) * 0.52 - Math.min(0, cSwing) * 0.18;
      p.rightLegRx = -0.78 - cSwing;
      p.rightLegRz = 0.05;
      p.rightKneeRx = 1.08 + Math.max(0, -cSwing) * 0.52 - Math.min(0, -cSwing) * 0.18;
    } else {
      p.pivotY = 0.62;
      p.pivotZ = -0.05;
      p.pivotRx = 0.08;
      p.upperRx = 0.12;
      p.headRx = -0.18;
      p.leftLegRx = -1.24;
      p.leftLegRz = -0.06;
      p.leftKneeRx = 1.2;
      p.rightLegRx = 0.16;
      p.rightLegRz = 0.08;
      p.rightKneeRx = 1.32;
    }
    p.leftArmRx = -2.0;
    p.leftArmRy = 1.3;
    p.leftArmRz = 1.0;
    p.leftForeRx = -0.7;
    p.rightArmRx = -0.2;
    p.rightArmRy = -1.1;
    p.rightArmRz = 0.4;
    p.rightForeRx = -1.4;
    p.rifleRx = -0.14;
  } else if (i.sprinting) {
    p.pivotY = 0.87;
    p.pivotRx = 0.14;
    p.upperRx = 0.1;
    p.headRx = -0.2;
    p.leftArmRx = -1.2;
    p.leftArmRy = 1.1;
    p.leftArmRz = 0.5;
    p.leftForeRx = -0.7;
    p.rightArmRx = 0.0;
    p.rightArmRy = -1.1;
    p.rightArmRz = 0.5;
    p.rightForeRx = -1.5;
    p.rifleRx = 0.22;
  }

  // Aiming down sights (standing / crouching): rifle shouldered at cheek height and held level (the crouch lean
  // is cancelled out), head down on the stock, right hand on the grip with the elbow out, left hand under the
  // front of the receiver. Arm angles are solved so the hands land on the rifle (see ADS_ARMS).
  const ads = i.stance === 'prone' || i.sprinting ? 0 : Math.max(0, Math.min(1, i.ads ?? 0));
  if (ads > 0) {
    const mix = (a: number, b: number) => a + (b - a) * ads;
    const arms = i.stance === 'crouch' ? ADS_ARMS.crouch : ADS_ARMS.stand;
    p.rifleX = mix(p.rifleX, 0.06);
    p.rifleY = mix(p.rifleY, 0.6);
    p.rifleZ = mix(p.rifleZ, 0.24);
    p.rifleRx = mix(p.rifleRx, -(p.pivotRx + p.upperRx));
    p.headRx = mix(p.headRx, p.headRx + 0.22);
    p.rightArmRx = mix(p.rightArmRx, arms.right[0]);
    p.rightArmRy = mix(p.rightArmRy, arms.right[1]);
    p.rightArmRz = mix(p.rightArmRz, arms.right[2]);
    p.rightForeRx = mix(p.rightForeRx, arms.right[3]);
    p.leftArmRx = mix(p.leftArmRx, arms.left[0]);
    p.leftArmRy = mix(p.leftArmRy, arms.left[1]);
    p.leftArmRz = mix(p.leftArmRz, arms.left[2]);
    p.leftForeRx = mix(p.leftForeRx, arms.left[3]);
  }

  // Reloading: rifle canted muzzle-up and lowered, support hand to the pouch, then to the magazine well.
  if (i.reload !== null && i.reload !== undefined && !i.sprinting) {
    const k = Math.max(0, Math.min(1, i.reload));
    if (i.stance === 'prone') {
      p.rifleRx = -1.25;
      p.leftForeRx = -1.25;
    } else {
      p.rifleY = 0.3;
      p.rifleRx = -0.45;
      const toPouch = k < 0.45;
      p.leftArmRy = 0;
      p.leftArmRx = toPouch ? -0.2 : -0.62;
      p.leftArmRz = toPouch ? 0.32 : 0.42;
      p.leftForeRx = toPouch ? -0.95 : -1.4;
      p.headRx += 0.22;
    }
  }

  // Searching a body: bent forward over it, rifle slung low, both hands reaching down.
  if (i.looting && i.stance !== 'prone' && !i.sprinting) {
    p.upperRx += 0.5;
    p.headRx += 0.35;
    p.rifleY = 0.22;
    p.rifleRx = 0.5;
    p.leftArmRx = -0.35;
    p.leftArmRy = 0;
    p.leftArmRz = 0.15;
    p.leftForeRx = -0.25;
    p.rightArmRx = -0.3;
    p.rightArmRy = 0;
    p.rightArmRz = -0.15;
    p.rightForeRx = -0.3;
  }

  if (i.throwK !== null && i.stance !== 'prone') {
    const k = i.throwK;
    p.rightArmRx = k < 0.45 ? -2.45 : -2.45 + (-0.55 + 2.45) * ((k - 0.45) / 0.55);
    p.rightArmRz = -0.35;
    p.rightArmRy = 0;
    p.rightForeRx = k < 0.45 ? -0.95 : -0.28;
    p.upperRx += k < 0.45 ? -0.12 : 0.16;
  }
  return p;
}

// ───────────────────────────── Hitboxes ─────────────────────────────

export interface HitboxPose extends BodyPoseInput {
  /** Feet position. */
  x: number;
  y: number;
  z: number;
  /** Body yaw; the body faces +Z at 0 (bot convention). */
  yaw: number;
  /** Sideways lean (m) to the body's right: the head moves this far, the chest part of it. */
  lean: number;
  /** Optional shift (m) applied to every part, e.g. to put a player's head at their camera. */
  offsetX?: number;
  offsetY?: number;
  offsetZ?: number;
}

const _root = new THREE.Matrix4();
const _pivot = new THREE.Matrix4();
const _upper = new THREE.Matrix4();
const _head = new THREE.Matrix4();
const _limb = new THREE.Matrix4();
const _child = new THREE.Matrix4();
const _tmp = new THREE.Matrix4();
const _euler = new THREE.Euler();
const _va = new THREE.Vector3();
const _vb = new THREE.Vector3();
const _pose = {} as BodyPose;

function local(m: THREE.Matrix4, x: number, y: number, z: number, rx: number, rz = 0, ry = 0): THREE.Matrix4 {
  _euler.set(rx, ry, rz, 'XYZ');
  return m.makeRotationFromEuler(_euler).setPosition(x, y, z);
}

/**
 * The 11 hit parts of a character in world space. `out` is reused when given (no allocations per call).
 * Limb names follow the model's bones: "L" parts hang from the -X side of the body.
 */
export function getHitboxes(pose: HitboxPose, out: Hitbox[] = []): Hitbox[] {
  const t = GAME_TUNING.hitbox;
  const bp = computeBodyPose(pose, _pose);
  const ox = pose.offsetX ?? 0;
  const oy = pose.offsetY ?? 0;
  const oz = pose.offsetZ ?? 0;
  // Body right = local -X (the body faces +Z).
  const rightX = -Math.cos(pose.yaw);
  const rightZ = Math.sin(pose.yaw);

  _root.makeRotationY(pose.yaw).setPosition(pose.x, pose.y, pose.z);
  _pivot.multiplyMatrices(_root, local(_tmp, 0, bp.pivotY, bp.pivotZ, bp.pivotRx));
  _upper.multiplyMatrices(_pivot, local(_tmp, 0, 0, 0, bp.upperRx));
  _head.multiplyMatrices(_upper, local(_tmp, 0, 0.57, 0, bp.headRx));

  let n = 0;
  const put = (part: HitPart, m: THREE.Matrix4, y0: number, y1: number, r: number, shift: number) => {
    _va.set(0, y0, 0).applyMatrix4(m);
    _vb.set(0, y1, 0).applyMatrix4(m);
    const sx = ox + rightX * shift;
    const sz = oz + rightZ * shift;
    const h = out[n] ?? (out[n] = { part, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, r });
    h.part = part;
    h.ax = _va.x + sx;
    h.ay = _va.y + oy;
    h.az = _va.z + sz;
    h.bx = _vb.x + sx;
    h.by = _vb.y + oy;
    h.bz = _vb.z + sz;
    h.r = r;
    n++;
  };

  put('head', _head, t.head.centerY, t.head.centerY, t.head.radius, pose.lean);
  put('chest', _upper, t.chest.y0, t.chest.y1, t.chest.radius, pose.lean * t.leanChestFactor);
  put('abdomen', _upper, t.abdomen.y0, t.abdomen.y1, t.abdomen.radius, 0);

  const armShift = pose.lean * t.leanChestFactor;
  for (const side of [-1, 1] as const) {
    const L = side < 0;
    _limb.multiplyMatrices(
      _upper,
      local(_tmp, side * 0.205, 0.5, 0, L ? bp.leftArmRx : bp.rightArmRx, L ? bp.leftArmRz : bp.rightArmRz, L ? bp.leftArmRy : bp.rightArmRy)
    );
    put(L ? 'upperArmL' : 'upperArmR', _limb, 0, -t.upperArm.length, t.upperArm.radius, armShift);
    _child.multiplyMatrices(_limb, local(_tmp, 0, -0.24, 0, L ? bp.leftForeRx : bp.rightForeRx));
    put(L ? 'forearmL' : 'forearmR', _child, 0, -t.forearm.length, t.forearm.radius, armShift);

    _limb.multiplyMatrices(
      _pivot,
      local(_tmp, side * 0.095, 0, 0, L ? bp.leftLegRx : bp.rightLegRx, L ? bp.leftLegRz : bp.rightLegRz)
    );
    put(L ? 'thighL' : 'thighR', _limb, 0, -t.thigh.length, t.thigh.radius, 0);
    _child.multiplyMatrices(_limb, local(_tmp, 0, -0.45, 0, L ? bp.leftKneeRx : bp.rightKneeRx));
    put(L ? 'shinL' : 'shinR', _child, 0, -t.shin.length, t.shin.radius, 0);
  }
  out.length = n;
  return out;
}

/** Centre of the chest part (where bots aim). */
export function chestCenter(boxes: Hitbox[], out: { x: number; y: number; z: number }): typeof out {
  const c = boxes.find((b) => b.part === 'chest') ?? boxes[0];
  out.x = (c.ax + c.bx) * 0.5;
  out.y = (c.ay + c.by) * 0.5;
  out.z = (c.az + c.bz) * 0.5;
  return out;
}

/** Centre of a sphere that contains every part of a character in this stance (for the cheap pre-test). */
export function boundCenter(x: number, y: number, z: number, yaw: number, stance: Stance, out: { x: number; y: number; z: number }) {
  // Prone bodies lie along the facing direction, centred a little behind the feet position.
  const back = stance === 'prone' ? -0.25 : 0;
  out.x = x + Math.sin(yaw) * back;
  out.y = y + (stance === 'prone' ? 0.3 : stance === 'crouch' ? 0.7 : 0.9);
  out.z = z + Math.cos(yaw) * back;
  return out;
}

// ───────────────────────────── Ray tests ─────────────────────────────

type V3 = { x: number; y: number; z: number };

/** First hit distance (0..maxT) of a ray (unit dir) with a sphere, or null. Starting inside counts as 0. */
export function raySphereIntersect(o: V3, d: V3, cx: number, cy: number, cz: number, r: number, maxT: number): number | null {
  const ox = o.x - cx;
  const oy = o.y - cy;
  const oz = o.z - cz;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const c = ox * ox + oy * oy + oz * oz - r * r;
  if (c <= 0) return 0;
  if (b > 0) return null;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 && t <= maxT ? t : null;
}

/** First hit distance (0..maxT) of a ray (unit dir) with a capsule a–b of radius r, or null. */
export function rayCapsuleIntersect(
  o: V3,
  d: V3,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  r: number,
  maxT: number
): number | null {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const oax = o.x - ax;
  const oay = o.y - ay;
  const oaz = o.z - az;
  const baba = bax * bax + bay * bay + baz * baz;
  if (baba < 1e-10) return raySphereIntersect(o, d, ax, ay, az, r, maxT);
  const bard = bax * d.x + bay * d.y + baz * d.z;
  const baoa = bax * oax + bay * oay + baz * oaz;
  const rdoa = d.x * oax + d.y * oay + d.z * oaz;
  const oaoa = oax * oax + oay * oay + oaz * oaz;
  // Start inside the capsule?
  const h0 = Math.max(0, Math.min(1, baoa / baba));
  const ix = oax - bax * h0;
  const iy = oay - bay * h0;
  const iz = oaz - baz * h0;
  if (ix * ix + iy * iy + iz * iz <= r * r) return 0;

  const a = baba - bard * bard;
  const b = baba * rdoa - baoa * bard;
  const c = baba * oaoa - baoa * baoa - r * r * baba;
  let best: number | null = null;
  if (Math.abs(a) > 1e-10) {
    const h = b * b - a * c;
    if (h >= 0) {
      const t = (-b - Math.sqrt(h)) / a;
      const y = baoa + t * bard;
      if (y > 0 && y < baba && t >= 0 && t <= maxT) best = t;
    }
  }
  if (best === null) {
    const t1 = raySphereIntersect(o, d, ax, ay, az, r, maxT);
    const t2 = raySphereIntersect(o, d, bx, by, bz, r, maxT);
    if (t1 !== null) best = t1;
    if (t2 !== null && (best === null || t2 < best)) best = t2;
  }
  return best;
}

/** Nearest part a ray (unit dir) hits within maxT, or null. */
export function rayHitboxes(o: V3, d: V3, maxT: number, boxes: Hitbox[]): { t: number; part: HitPart } | null {
  let bestT = maxT;
  let bestPart: HitPart | null = null;
  for (const h of boxes) {
    const t = rayCapsuleIntersect(o, d, h.ax, h.ay, h.az, h.bx, h.by, h.bz, h.r, bestT);
    if (t !== null && t <= bestT) {
      bestT = t;
      bestPart = h.part;
    }
  }
  return bestPart ? { t: bestT, part: bestPart } : null;
}

// ───────────────────────────── Damage rules ─────────────────────────────

/**
 * Chest plate: while durability lasts it soaks armorReduction of a chest hit, and loses as much
 * durability as it soaked. Other parts and blasts are not reduced.
 */
export function absorbWithArmor(
  damage: number,
  part: HitPart | null,
  armor: number,
  t: typeof GAME_TUNING.damage = GAME_TUNING.damage
): { damage: number; armor: number } {
  if (part !== 'chest' || armor <= 0) return { damage, armor };
  const absorbed = Math.min(damage * t.armorReduction, armor);
  return { damage: damage - absorbed, armor: armor - absorbed };
}
