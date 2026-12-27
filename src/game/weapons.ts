import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FireMode, WeaponId } from './types';
import { WireframePalette, createWireframeMesh } from './materials';
import { tx } from '../i18n';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  damage: number;
  headMultiplier: number;
  pellets: number;
  rpm: number;
  magSize: number;
  reserveMax: number;
  reloadSec: number;
  muzzleSpeed: number;
  baseSpread: number;
  adsSpread: number;
  recoilPitch: number;
  recoilYaw: number;
  adsFov: number;
  mobilityFactor: number;
  /** Time (s) after a sprint ends before the weapon is up and can fire or aim. */
  sprintToFireSec: number;
  supportsAuto: boolean;
  defaultFireMode: FireMode;
  hipOffset: THREE.Vector3;
  adsOffset: THREE.Vector3;
  muzzleOffset: THREE.Vector3;
  rightHandLocal: THREE.Vector3;
  leftHandLocal: THREE.Vector3;
  magWellLocal: THREE.Vector3;
  /** Spread / recoil multipliers by stance, replacing the defaults (prone 0.25, crouch 0.62, stand 1.55
   * for spread; 0.30 / 0.65 / 1.28 for recoil). The machine gun is only steady on its bipod. */
  stanceSpread?: { prone: number; crouch: number; stand: number };
  stanceRecoil?: { prone: number; crouch: number; stand: number };
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  carbine: {
    id: 'carbine',
    name: tx('VX-416 カービン', 'VX-416 Carbine'),
    shortName: 'VX-416',
    damage: 28,
    headMultiplier: 2.5,
    pellets: 1,
    rpm: 680,
    magSize: 30,
    reserveMax: 150,
    reloadSec: 2.05,
    muzzleSpeed: 290,
    baseSpread: 0.058,
    adsSpread: 0.0020,
    recoilPitch: 0.025,
    recoilYaw: 0.011,
    adsFov: 46,
    mobilityFactor: 1.0,
    sprintToFireSec: 0.25,
    supportsAuto: true,
    defaultFireMode: 'auto',
    hipOffset: new THREE.Vector3(0.22, -0.21, -0.44),
    adsOffset: new THREE.Vector3(0.0, -0.112, -0.34),
    muzzleOffset: new THREE.Vector3(0, 0.03, -0.62),
    rightHandLocal: new THREE.Vector3(0.0, -0.045, 0.088),
    leftHandLocal: new THREE.Vector3(0.0, -0.026, -0.255),
    magWellLocal: new THREE.Vector3(0.0, -0.095, -0.055),
  },
  smg: {
    id: 'smg',
    name: 'MP-90 PDW',
    shortName: 'MP-90',
    damage: 22,
    headMultiplier: 2.2,
    pellets: 1,
    rpm: 920,
    magSize: 40,
    reserveMax: 200,
    reloadSec: 1.75,
    muzzleSpeed: 245,
    baseSpread: 0.045,
    adsSpread: 0.0036,
    recoilPitch: 0.018,
    recoilYaw: 0.012,
    adsFov: 52,
    mobilityFactor: 1.06,
    sprintToFireSec: 0.18,
    supportsAuto: true,
    defaultFireMode: 'auto',
    hipOffset: new THREE.Vector3(0.20, -0.195, -0.40),
    adsOffset: new THREE.Vector3(0.0, -0.104, -0.30),
    muzzleOffset: new THREE.Vector3(0, 0.026, -0.44),
    rightHandLocal: new THREE.Vector3(0.0, -0.044, 0.072),
    leftHandLocal: new THREE.Vector3(0.0, -0.024, -0.21),
    magWellLocal: new THREE.Vector3(0.0, -0.108, -0.065),
  },
  dmr: {
    id: 'dmr',
    name: tx('M110 マークスマン', 'M110 Marksman'),
    shortName: 'M110',
    damage: 58,
    headMultiplier: 2.8,
    pellets: 1,
    rpm: 190,
    magSize: 10,
    reserveMax: 50,
    reloadSec: 2.45,
    muzzleSpeed: 395,
    baseSpread: 0.088,
    adsSpread: 0.0005,
    recoilPitch: 0.050,
    recoilYaw: 0.015,
    adsFov: 28,
    mobilityFactor: 0.94,
    sprintToFireSec: 0.35,
    supportsAuto: false,
    defaultFireMode: 'semi',
    hipOffset: new THREE.Vector3(0.23, -0.22, -0.45),
    adsOffset: new THREE.Vector3(0.0, -0.122, -0.23),
    muzzleOffset: new THREE.Vector3(0, 0.028, -0.78),
    rightHandLocal: new THREE.Vector3(0.0, -0.046, 0.102),
    leftHandLocal: new THREE.Vector3(-0.008, -0.014, -0.24),
    magWellLocal: new THREE.Vector3(0.0, -0.085, -0.05),
  },
  shotgun: {
    id: 'shotgun',
    name: tx('M890 タクティカルSG', 'M890 Tactical SG'),
    shortName: 'M890',
    damage: 18,
    headMultiplier: 1.6,
    pellets: 8,
    rpm: 88,
    magSize: 8,
    reserveMax: 40,
    reloadSec: 2.30,
    muzzleSpeed: 235,
    baseSpread: 0.095,
    adsSpread: 0.062,
    recoilPitch: 0.065,
    recoilYaw: 0.022,
    adsFov: 55,
    mobilityFactor: 0.98,
    sprintToFireSec: 0.28,
    supportsAuto: false,
    defaultFireMode: 'semi',
    hipOffset: new THREE.Vector3(0.22, -0.20, -0.42),
    adsOffset: new THREE.Vector3(0.0, -0.098, -0.32),
    muzzleOffset: new THREE.Vector3(0, 0.044, -0.66),
    rightHandLocal: new THREE.Vector3(0.0, -0.044, 0.112),
    leftHandLocal: new THREE.Vector3(0.0, -0.012, -0.26),
    magWellLocal: new THREE.Vector3(0.0, -0.045, -0.04),
  },
  lmg: {
    id: 'lmg',
    name: tx('MG-7 分隊支援機関銃', 'MG-7 Squad Automatic Weapon'),
    shortName: 'MG-7',
    damage: 26,
    headMultiplier: 2.2,
    pellets: 1,
    rpm: 760,
    magSize: 100,
    reserveMax: 200,
    reloadSec: 5.4,
    muzzleSpeed: 300,
    baseSpread: 0.075,
    adsSpread: 0.0105,
    recoilPitch: 0.03,
    recoilYaw: 0.02,
    adsFov: 52,
    mobilityFactor: 0.8,
    sprintToFireSec: 0.6,
    supportsAuto: true,
    defaultFireMode: 'auto',
    hipOffset: new THREE.Vector3(0.23, -0.23, -0.46),
    adsOffset: new THREE.Vector3(0.0, -0.142, -0.3),
    muzzleOffset: new THREE.Vector3(0, 0.03, -0.86),
    rightHandLocal: new THREE.Vector3(0.0, -0.05, 0.1),
    leftHandLocal: new THREE.Vector3(0.0, -0.03, -0.30),
    magWellLocal: new THREE.Vector3(-0.07, -0.06, -0.03),
    // standing or crouched the burst walks all over the place; on the bipod it is a laser
    stanceSpread: { prone: 0.32, crouch: 2.4, stand: 3.6 },
    stanceRecoil: { prone: 0.28, crouch: 1.7, stand: 2.5 },
  },
  pistol: {
    id: 'pistol',
    name: tx('P226 タクティカル', 'P226 Tactical'),
    shortName: 'P226',
    damage: 34,
    headMultiplier: 2.4,
    pellets: 1,
    rpm: 380,
    magSize: 15,
    reserveMax: 75,
    reloadSec: 1.45,
    muzzleSpeed: 220,
    baseSpread: 0.048,
    adsSpread: 0.0028,
    recoilPitch: 0.030,
    recoilYaw: 0.012,
    adsFov: 56,
    mobilityFactor: 1.08,
    sprintToFireSec: 0.12,
    supportsAuto: false,
    defaultFireMode: 'semi',
    hipOffset: new THREE.Vector3(0.20, -0.20, -0.40),
    adsOffset: new THREE.Vector3(0.0, -0.116, -0.34),
    muzzleOffset: new THREE.Vector3(0, 0.095, -0.20),
    rightHandLocal: new THREE.Vector3(0.004, 0.004, 0.048),
    leftHandLocal: new THREE.Vector3(-0.022, -0.006, 0.042),
    magWellLocal: new THREE.Vector3(0.0, -0.05, 0.04),
  },
};

export interface WeaponRuntimeState {
  id: WeaponId;
  mag: number;
  reserve: number;
  fireMode: FireMode;
}

export interface ViewmodelRig {
  root: THREE.Group;
  armsRoot: THREE.Group;
  groups: Record<WeaponId, THREE.Group>;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  /** MG-7 bipod legs (hinges): rotation.x 0 = folded along the barrel, deployed by the engine when prone. */
  lmgBipod: THREE.Group[];
  updateArms: (weaponId: WeaponId, reloadProgress: number, isReloading: boolean, adsBlend: number) => void;
  dispose: () => void;
}

/**
 * Merge meshes that never move relative to an ancestor into one mesh per material under that ancestor.
 * `keep` objects (left untouched, subtree included) and anything whose local transform or visibility changes while `states` are applied
 * (each a function that poses the rig) stay as they are, with their own children handled the same way.
 * Transforms and visibility are restored afterwards.
 */
function mergeStaticParts(
  roots: THREE.Object3D[],
  keep: Set<THREE.Object3D>,
  states: Array<() => void>,
  track: (g: THREE.BufferGeometry) => THREE.BufferGeometry,
  /** Objects switched by other code (e.g. per-weapon groups): never merged into their parent. */
  boundaries: THREE.Object3D[] = []
): void {
  const all: THREE.Object3D[] = [];
  for (const r of roots) r.traverse((o) => all.push(o));
  const snap = new Map(all.map((o) => [o, { p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone(), v: o.visible }]));
  const dynamic = new Set<THREE.Object3D>(keep);
  for (const apply of states) {
    apply();
    for (const o of all) {
      const b = snap.get(o)!;
      if (o.visible !== b.v || !o.position.equals(b.p) || !o.quaternion.equals(b.q) || !o.scale.equals(b.s)) dynamic.add(o);
    }
  }
  for (const o of all) {
    const b = snap.get(o)!;
    o.position.copy(b.p); o.quaternion.copy(b.q); o.scale.copy(b.s); o.visible = b.v;
    o.updateMatrix();
  }

  // Containers: the roots and every moving object; each one gets the static meshes hanging below it
  // (through non-moving, non-container objects) merged under itself.
  const containers = new Set<THREE.Object3D>([...roots, ...boundaries, ...[...dynamic].filter((o) => !keep.has(o))]);
  const tmp = new THREE.Matrix4();
  for (const c of containers) {
    const buckets = new Map<string, { mat: THREE.Material; mesh: THREE.Mesh; geos: THREE.BufferGeometry[]; srcs: THREE.Mesh[] }>();
    const walk = (o: THREE.Object3D, m: THREE.Matrix4) => {
      for (const ch of o.children) {
        if (containers.has(ch) || keep.has(ch) || !ch.visible) continue;
        ch.updateMatrix();
        const cm = tmp.clone().multiplyMatrices(m, ch.matrix);
        const mesh = ch as THREE.Mesh;
        if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material) && cm.determinant() > 0) {
          const g = mesh.geometry;
          const key = [mesh.material.uuid, mesh.renderOrder, mesh.castShadow, mesh.receiveShadow, g.index ? 'i' : 'n', Object.keys(g.attributes).sort().join(',')].join('|');
          let b = buckets.get(key);
          if (!b) buckets.set(key, (b = { mat: mesh.material, mesh, geos: [], srcs: [] }));
          b.geos.push(g.clone().applyMatrix4(cm));
          b.srcs.push(mesh);
        }
        walk(ch, cm);
      }
    };
    walk(c, new THREE.Matrix4());
    for (const b of buckets.values()) {
      if (b.srcs.length < 2) { b.geos.forEach((g) => g.dispose()); continue; }
      const merged = mergeGeometries(b.geos, false);
      b.geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const out = new THREE.Mesh(track(merged), b.mat);
      out.castShadow = b.mesh.castShadow;
      out.receiveShadow = b.mesh.receiveShadow;
      out.renderOrder = b.mesh.renderOrder;
      out.frustumCulled = false; // viewmodel always sits in front of the camera
      c.add(out);
      for (const src of b.srcs) src.removeFromParent();
    }
  }
  // Drop wrapper groups left empty.
  const prune = (o: THREE.Object3D): void => {
    for (const ch of [...o.children]) {
      prune(ch);
      if (ch.type === 'Group' && ch.children.length === 0 && !containers.has(ch) && !keep.has(ch)) ch.removeFromParent();
    }
  };
  roots.forEach(prune);
}

export function createWeaponViewmodels(palette: WireframePalette): ViewmodelRig {
  const root = new THREE.Group();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };

  const resolveWeaponMat = (
    lineMat: THREE.LineBasicMaterial,
    occluder: THREE.Material
  ): THREE.Material => {
    if (lineMat === palette.lineAmber) return palette.gunAccentTan;
    if (lineMat === palette.lineSlate) return palette.polymerDark;
    if (lineMat === palette.lineTeal) return palette.polymerDark;
    if (occluder === palette.occluderDark) return palette.gunmetal;
    return palette.gunmetal;
  };

  const addPart = (
    parent: THREE.Group,
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    lineMat: THREE.LineBasicMaterial = palette.lineCyan,
    occluder: THREE.Material = palette.occluderMetal
  ) => {
    const part = createWireframeMesh(
      track(geo),
      resolveWeaponMat(lineMat, occluder),
      lineMat,
      18,
      false,
      false
    );
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };

  const reticleCyanMat = new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide });
  const reticleTealMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide });
  const reticleAmberMat = new THREE.MeshBasicMaterial({ color: 0x111827, side: THREE.DoubleSide });
  const scopeRingMat = new THREE.MeshStandardMaterial({
    color: 0x272c33,
    roughness: 0.42,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  disposableMats.push(reticleCyanMat, reticleTealMat, reticleAmberMat, scopeRingMat);

  // ---- Detail helpers: many small parts merged into one mesh per material (one draw call each) ----
  const recessMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 0.85, metalness: 0.1 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.95, metalness: 0.0 });
  disposableMats.push(recessMat, rubberMat);
  type BoxSpec = [w: number, h: number, d: number, x: number, y: number, z: number, rx?: number];
  const boxesGeo = (specs: BoxSpec[]) => {
    const geos = specs.map(([w, h, d, x, y, z, rx = 0]) => {
      const g = new THREE.BoxGeometry(w, h, d);
      if (rx) g.rotateX(rx);
      g.translate(x, y, z);
      return g;
    });
    const merged = mergeGeometries(geos, false)!;
    geos.forEach((g) => g.dispose());
    return track(merged);
  };
  const addDetail = (parent: THREE.Group, specs: BoxSpec[], mat: THREE.Material) => {
    if (specs.length === 0) return;
    const m = new THREE.Mesh(boxesGeo(specs), mat);
    m.castShadow = false;
    parent.add(m);
  };
  const ringsGeo = (r: number, len: number, x: number, y: number, zs: number[]) => {
    const geos = zs.map((z) => {
      const g = new THREE.CylinderGeometry(r, r, len, 14);
      g.rotateX(Math.PI / 2);
      g.translate(x, y, z);
      return g;
    });
    const merged = mergeGeometries(geos, false)!;
    geos.forEach((g) => g.dispose());
    return track(merged);
  };
  /** Picatinny teeth along z (rail top at y), w wide. */
  const railTeeth = (x: number, y: number, z0: number, z1: number, w: number, step = 0.016): BoxSpec[] => {
    const out: BoxSpec[] = [];
    for (let z = z0; z <= z1; z += step) out.push([w, 0.006, 0.0075, x, y + 0.003, z]);
    return out;
  };
  /** Side-mounted teeth (rail on the side of a handguard, facing ±x). */
  const sideTeeth = (x: number, y: number, z0: number, z1: number, step = 0.016): BoxSpec[] => {
    const out: BoxSpec[] = [];
    for (let z = z0; z <= z1; z += step) out.push([0.006, 0.014, 0.0075, x, y, z]);
    return out;
  };
  const range = (a: number, b: number, step: number) => {
    const out: number[] = [];
    for (let v = a; v <= b + 1e-6; v += step) out.push(v);
    return out;
  };

  // ===========================================================================
  // 1. VX-416 TACTICAL CARBINE (Holographic sight aligned at y = 0.145)
  // ===========================================================================
  const carbineGroup = new THREE.Group();
  addPart(carbineGroup, new THREE.BoxGeometry(0.056, 0.072, 0.24), 0, 0.02, 0);
  addPart(carbineGroup, new THREE.BoxGeometry(0.05, 0.056, 0.25), 0, 0.024, -0.245, palette.lineTeal);
  addPart(carbineGroup, new THREE.BoxGeometry(0.032, 0.014, 0.44), 0, 0.061, -0.12, palette.lineSlate);

  const cBarrelGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 10));
  cBarrelGeo.rotateX(Math.PI / 2);
  const cBarrel = createWireframeMesh(cBarrelGeo, palette.gunmetal, palette.lineSlate, 20, false, false);
  cBarrel.position.set(0, 0.026, -0.42);
  carbineGroup.add(cBarrel);

  const cSuppGeo = track(new THREE.CylinderGeometry(0.021, 0.021, 0.16, 12));
  cSuppGeo.rotateX(Math.PI / 2);
  const cSupp = createWireframeMesh(cSuppGeo, palette.polymerDark, palette.lineCyan, 20, false, false);
  cSupp.position.set(0, 0.026, -0.54);
  carbineGroup.add(cSupp);

  addPart(carbineGroup, new THREE.BoxGeometry(0.044, 0.088, 0.20), 0, 0.008, 0.21, palette.lineSlate);
  const cGrip = addPart(carbineGroup, new THREE.BoxGeometry(0.036, 0.105, 0.044), 0, -0.055, 0.075, palette.lineSlate);
  cGrip.rotation.x = 0.28;
  const cMag = addPart(carbineGroup, new THREE.BoxGeometry(0.03, 0.15, 0.068), 0, -0.082, -0.055, palette.lineAmber);
  cMag.rotation.x = -0.14;
  addPart(carbineGroup, new THREE.BoxGeometry(0.028, 0.085, 0.032), 0, -0.042, -0.26, palette.lineSlate);

  // Carbine detail: rail teeth, side/bottom rails, vents, ejection port, forward assist, charging
  // handle, trigger guard, curved magazine, buffer tube and butt pad, suppressor rings, gas block.
  addDetail(carbineGroup, [
    ...railTeeth(0, 0.068, -0.335, 0.095, 0.034),
    ...sideTeeth(-0.029, 0.024, -0.355, -0.135),
    ...sideTeeth(0.029, 0.024, -0.355, -0.135),
    [0.022, 0.008, 0.22, 0, -0.008, -0.245],
    ...railTeeth(0, -0.018, -0.35, -0.14, 0.024, 0.018).map(([w, h, d, x, y, z]): BoxSpec => [w, h, d, x, y - 0.002, z]),
    [0.03, 0.009, 0.022, 0, 0.0615, 0.118], // charging handle
    [0.012, 0.016, 0.02, 0.029, 0.04, 0.07], // forward assist
    [0.006, 0.005, 0.075, 0, -0.03, 0.035], // trigger guard
    [0.022, 0.026, 0.02, 0, 0.026, -0.385], // gas block
    [0.018, 0.018, 0.014, 0, 0.068, -0.355], // folded front sight
    [0.036, 0.075, 0.064, 0, -0.165, -0.078, -0.32], // magazine, lower curve
    [0.04, 0.012, 0.072, 0, -0.205, -0.092, -0.32], // magazine base plate
    [0.02, 0.016, 0.15, 0, 0.058, 0.21], // stock cheek riser
  ], palette.gunmetal);
  addDetail(carbineGroup, [
    ...range(-0.345, -0.15, 0.04).map((z): BoxSpec => [0.052, 0.012, 0.022, 0, 0.022, z]), // handguard vents
    [0.06, 0.02, 0.05, 0, 0.03, 0.0], // ejection port (shows on the right)
    [0.031, 0.006, 0.07, 0, -0.082, -0.055, -0.14], // magazine rib
  ], recessMat);
  addDetail(carbineGroup, [[0.048, 0.098, 0.022, 0, 0.006, 0.318]], rubberMat); // butt pad
  {
    const rings = new THREE.Mesh(ringsGeo(0.0222, 0.007, 0, 0.026, range(-0.6, -0.48, 0.03)), palette.gunmetal);
    carbineGroup.add(rings);
    const tube = new THREE.Mesh(track(new THREE.CylinderGeometry(0.016, 0.016, 0.1, 14).rotateX(Math.PI / 2).translate(0, 0.03, 0.135)), palette.gunmetal);
    carbineGroup.add(tube);
  }

  // Open-window Holographic Optic seated directly on Picatinny rail at y = 0.112
  const holoGroup = new THREE.Group();
  holoGroup.position.set(0, 0.112, -0.01);
  addPart(holoGroup, new THREE.BoxGeometry(0.006, 0.044, 0.065), -0.022, 0, 0, palette.lineCyan);
  addPart(holoGroup, new THREE.BoxGeometry(0.006, 0.044, 0.065), 0.022, 0, 0, palette.lineCyan);
  addPart(holoGroup, new THREE.BoxGeometry(0.05, 0.006, 0.065), 0, 0.022, 0, palette.lineCyan);
  addPart(holoGroup, new THREE.BoxGeometry(0.048, 0.024, 0.074), 0, -0.033, 0, palette.lineSlate);
  const holoDot = new THREE.Mesh(track(new THREE.CircleGeometry(0.0014, 12)), reticleCyanMat);
  holoGroup.add(holoDot);
  const holoRing = new THREE.Mesh(track(new THREE.RingGeometry(0.007, 0.0085, 20)), reticleCyanMat);
  holoGroup.add(holoRing);
  carbineGroup.add(holoGroup);
  root.add(carbineGroup);

  // ===========================================================================
  // 2. MP-90 PDW (Reflex Red-Dot Sight aligned at y = 0.132)
  // ===========================================================================
  const smgGroup = new THREE.Group();
  // Compact monolith receiver & short vented shroud
  addPart(smgGroup, new THREE.BoxGeometry(0.052, 0.074, 0.24), 0, 0.022, -0.02, palette.lineCyan);
  addPart(smgGroup, new THREE.BoxGeometry(0.046, 0.054, 0.15), 0, 0.026, -0.21, palette.lineTeal);
  addPart(smgGroup, new THREE.BoxGeometry(0.028, 0.012, 0.31), 0, 0.063, -0.07, palette.lineSlate);
  // Short barrel & compact compensator
  const sBarrelGeo = track(new THREE.CylinderGeometry(0.013, 0.013, 0.11, 10));
  sBarrelGeo.rotateX(Math.PI / 2);
  const sBarrel = createWireframeMesh(sBarrelGeo, palette.gunmetal, palette.lineAmber, 20, false, false);
  sBarrel.position.set(0, 0.026, -0.34);
  smgGroup.add(sBarrel);
  addPart(smgGroup, new THREE.BoxGeometry(0.026, 0.030, 0.045), 0, 0.026, -0.405, palette.lineCyan);
  // Skeleton wire collapsible stock
  addPart(smgGroup, new THREE.BoxGeometry(0.010, 0.010, 0.16), -0.018, 0.036, 0.17, palette.lineSlate);
  addPart(smgGroup, new THREE.BoxGeometry(0.010, 0.010, 0.16), 0.018, 0.036, 0.17, palette.lineSlate);
  addPart(smgGroup, new THREE.BoxGeometry(0.046, 0.088, 0.022), 0, 0.002, 0.25, palette.lineSlate);
  // Pistol grip + angled stubby foregrip
  const sGrip = addPart(smgGroup, new THREE.BoxGeometry(0.034, 0.098, 0.042), 0, -0.052, 0.06, palette.lineSlate);
  sGrip.rotation.x = 0.25;
  const sFore = addPart(smgGroup, new THREE.BoxGeometry(0.028, 0.068, 0.030), 0, -0.034, -0.21, palette.lineSlate);
  sFore.rotation.x = -0.20;
  // Long 40-round stick magazine
  const sMag = addPart(smgGroup, new THREE.BoxGeometry(0.024, 0.195, 0.036), 0, -0.102, -0.065, palette.lineAmber);
  sMag.rotation.x = 0.12;

  addDetail(smgGroup, [
    ...railTeeth(0, 0.069, -0.215, 0.07, 0.03),
    ...sideTeeth(-0.026, 0.026, -0.27, -0.15),
    ...sideTeeth(0.026, 0.026, -0.27, -0.15),
    [0.03, 0.009, 0.02, 0, 0.064, 0.09],
    [0.006, 0.005, 0.07, 0, -0.022, 0.02],
  ], palette.gunmetal);
  addDetail(smgGroup, [
    ...range(-0.27, -0.15, 0.03).map((z): BoxSpec => [0.048, 0.01, 0.016, 0, 0.026, z]),
    [0.056, 0.02, 0.05, 0, 0.032, -0.02],
    [0.026, 0.005, 0.03, 0, -0.102, -0.065, 0.12],
  ], recessMat);

  // Compact open reflex sight seated flush onto rail at y = 0.104
  const reflexGroup = new THREE.Group();
  reflexGroup.position.set(0, 0.104, -0.03);
  addPart(reflexGroup, new THREE.BoxGeometry(0.042, 0.018, 0.055), 0, -0.029, 0, palette.lineSlate);
  addPart(reflexGroup, new THREE.BoxGeometry(0.004, 0.036, 0.014), -0.018, -0.003, 0, palette.lineTeal);
  addPart(reflexGroup, new THREE.BoxGeometry(0.004, 0.036, 0.014), 0.018, -0.003, 0, palette.lineTeal);
  addPart(reflexGroup, new THREE.BoxGeometry(0.040, 0.004, 0.014), 0, 0.015, 0, palette.lineTeal);
  const reflexDot = new THREE.Mesh(track(new THREE.CircleGeometry(0.0018, 12)), reticleTealMat);
  reflexGroup.add(reflexDot);
  smgGroup.add(reflexGroup);
  smgGroup.visible = false;
  root.add(smgGroup);

  // ===========================================================================
  // 3. M110 PRECISION MARKSMAN (Hollow Tactical Scope aligned at y = 0.148)
  // ===========================================================================
  const dmrGroup = new THREE.Group();
  // Heavy machined receiver & extended M-LOK handguard
  addPart(dmrGroup, new THREE.BoxGeometry(0.058, 0.076, 0.28), 0, 0.020, 0.01, palette.lineCyan);
  addPart(dmrGroup, new THREE.BoxGeometry(0.050, 0.054, 0.34), 0, 0.024, -0.30, palette.lineTeal);
  addPart(dmrGroup, new THREE.BoxGeometry(0.032, 0.014, 0.58), 0, 0.064, -0.15, palette.lineSlate);
  // Long heavy precision barrel + fluted suppressor
  const dBarrelGeo = track(new THREE.CylinderGeometry(0.013, 0.015, 0.22, 10));
  dBarrelGeo.rotateX(Math.PI / 2);
  const dBarrel = createWireframeMesh(dBarrelGeo, palette.gunmetal, palette.lineSlate, 20, false, false);
  dBarrel.position.set(0, 0.028, -0.56);
  dmrGroup.add(dBarrel);

  const dSuppGeo = track(new THREE.CylinderGeometry(0.023, 0.023, 0.21, 12));
  dSuppGeo.rotateX(Math.PI / 2);
  const dSupp = createWireframeMesh(dSuppGeo, palette.gunAccentTan, palette.lineAmber, 20, false, false);
  dSupp.position.set(0, 0.028, -0.71);
  dmrGroup.add(dSupp);

  // Folded bipod rails under handguard
  addPart(dmrGroup, new THREE.BoxGeometry(0.014, 0.018, 0.16), -0.026, -0.018, -0.39, palette.lineSlate);
  addPart(dmrGroup, new THREE.BoxGeometry(0.014, 0.018, 0.16), 0.026, -0.018, -0.39, palette.lineSlate);
  // Precision PRS stock + cheek rest
  addPart(dmrGroup, new THREE.BoxGeometry(0.044, 0.095, 0.24), 0, 0.004, 0.25, palette.lineSlate);
  addPart(dmrGroup, new THREE.BoxGeometry(0.038, 0.024, 0.14), 0, 0.060, 0.22, palette.lineCyan);
  // Grip & 10-round precision box magazine
  const dGrip = addPart(dmrGroup, new THREE.BoxGeometry(0.036, 0.105, 0.044), 0, -0.056, 0.09, palette.lineSlate);
  dGrip.rotation.x = 0.28;
  addPart(dmrGroup, new THREE.BoxGeometry(0.034, 0.095, 0.072), 0, -0.062, -0.05, palette.lineAmber);

  addDetail(dmrGroup, [
    ...railTeeth(0, 0.071, -0.44, 0.13, 0.034),
    ...sideTeeth(-0.026, 0.024, -0.46, -0.14),
    ...sideTeeth(0.026, 0.024, -0.46, -0.14),
    [0.03, 0.009, 0.022, 0, 0.064, 0.15],
    [0.006, 0.005, 0.075, 0, -0.03, 0.05],
  ], palette.gunmetal);
  addDetail(dmrGroup, [
    ...range(-0.45, -0.15, 0.05).map((z): BoxSpec => [0.052, 0.012, 0.024, 0, 0.022, z]),
    [0.062, 0.022, 0.06, 0, 0.03, 0.02],
  ], recessMat);
  addDetail(dmrGroup, [[0.046, 0.1, 0.022, 0, 0.004, 0.38]], rubberMat);
  dmrGroup.add(new THREE.Mesh(ringsGeo(0.0235, 0.008, 0, 0.028, range(-0.79, -0.63, 0.04)), palette.gunmetal));

  // Hollow Tactical Scope clamped onto upper rail at y = 0.122
  const scopeGroup = new THREE.Group();
  scopeGroup.position.set(0, 0.122, -0.02);
  // Continuous Picatinny cantilever mount + dual ring stanchions seated flush on rail (y_world = 0.068)
  addPart(scopeGroup, new THREE.BoxGeometry(0.040, 0.016, 0.16), 0, -0.048, -0.01, palette.lineSlate);
  addPart(scopeGroup, new THREE.BoxGeometry(0.024, 0.018, 0.022), 0, -0.037, -0.06, palette.lineSlate);
  addPart(scopeGroup, new THREE.BoxGeometry(0.024, 0.018, 0.022), 0, -0.037, 0.04, palette.lineSlate);
  // Open tactical scope bezel shroud (dark anodized aluminum bezels, clear sight window)
  const ringFrontGeo = track(new THREE.RingGeometry(0.030, 0.038, 16));
  const ringFront = new THREE.Mesh(ringFrontGeo, scopeRingMat);
  ringFront.position.set(0, 0, -0.10);
  scopeGroup.add(ringFront);
  const ringRearGeo = track(new THREE.RingGeometry(0.026, 0.034, 16));
  const ringRear = new THREE.Mesh(ringRearGeo, scopeRingMat);
  ringRear.position.set(0, 0, 0.08);
  scopeGroup.add(ringRear);
  // 4 longitudinal scope cage rails
  addPart(scopeGroup, new THREE.BoxGeometry(0.006, 0.006, 0.19), -0.032, 0, -0.01, palette.lineCyan);
  addPart(scopeGroup, new THREE.BoxGeometry(0.006, 0.006, 0.19), 0.032, 0, -0.01, palette.lineCyan);
  addPart(scopeGroup, new THREE.BoxGeometry(0.006, 0.006, 0.19), 0, 0.032, -0.01, palette.lineCyan);
  addPart(scopeGroup, new THREE.BoxGeometry(0.006, 0.006, 0.19), 0, -0.032, -0.01, palette.lineCyan);
  // Fine Mil-Dot Crosshair reticle
  const hLine = new THREE.Mesh(track(new THREE.PlaneGeometry(0.048, 0.0011)), reticleAmberMat);
  hLine.position.set(0, 0, -0.01);
  scopeGroup.add(hLine);
  const vLine = new THREE.Mesh(track(new THREE.PlaneGeometry(0.0011, 0.048)), reticleAmberMat);
  vLine.position.set(0, 0, -0.01);
  scopeGroup.add(vLine);
  const centerPip = new THREE.Mesh(track(new THREE.CircleGeometry(0.0016, 10)), reticleCyanMat);
  centerPip.position.set(0, 0, -0.01);
  scopeGroup.add(centerPip);
  dmrGroup.add(scopeGroup);
  dmrGroup.visible = false;
  root.add(dmrGroup);

  // ===========================================================================
  // 4. M890 TACTICAL SHOTGUN (Ghost-Ring Sight aligned at y = 0.125)
  // ===========================================================================
  const shotgunGroup = new THREE.Group();
  // Heavy receiver
  addPart(shotgunGroup, new THREE.BoxGeometry(0.056, 0.076, 0.25), 0, 0.025, 0.0, palette.lineCyan);
  // Upper barrel
  const sgBarrelGeo = track(new THREE.CylinderGeometry(0.015, 0.015, 0.48, 12));
  sgBarrelGeo.rotateX(Math.PI / 2);
  const sgBarrel = createWireframeMesh(sgBarrelGeo, palette.gunmetal, palette.lineCyan, 20, false, false);
  sgBarrel.position.set(0, 0.044, -0.365);
  shotgunGroup.add(sgBarrel);
  // Lower underbarrel tube magazine
  const sgTubeGeo = track(new THREE.CylinderGeometry(0.014, 0.014, 0.43, 12));
  sgTubeGeo.rotateX(Math.PI / 2);
  const sgTube = createWireframeMesh(sgTubeGeo, palette.gunmetal, palette.lineTeal, 20, false, false);
  sgTube.position.set(0, 0.006, -0.34);
  shotgunGroup.add(sgTube);
  // Ribbed pump-action forend
  addPart(shotgunGroup, new THREE.BoxGeometry(0.054, 0.052, 0.18), 0, 0.002, -0.26, palette.lineSlate);
  // Angled heavy stock & pistol grip
  const sgStock = addPart(shotgunGroup, new THREE.BoxGeometry(0.044, 0.090, 0.24), 0, -0.005, 0.22, palette.lineSlate);
  sgStock.rotation.x = 0.12;
  const sgGrip = addPart(shotgunGroup, new THREE.BoxGeometry(0.036, 0.098, 0.046), 0, -0.052, 0.10, palette.lineSlate);
  sgGrip.rotation.x = 0.34;
  // Side shell saddle (4 red/brass shells on left receiver)
  for (let i = 0; i < 4; i++) {
    addPart(shotgunGroup, new THREE.BoxGeometry(0.012, 0.036, 0.016), -0.033, 0.022, -0.05 + i * 0.026, palette.lineAmber);
  }
  shotgunGroup.add(new THREE.Mesh(ringsGeo(0.029, 0.008, 0, 0.002, range(-0.33, -0.19, 0.028)), recessMat)); // pump grooves
  addDetail(shotgunGroup, [
    [0.06, 0.024, 0.07, 0, 0.032, -0.03], // ejection port
    [0.03, 0.008, 0.07, 0, -0.025, 0.05],
  ], recessMat);
  addDetail(shotgunGroup, [
    [0.006, 0.005, 0.07, 0, -0.016, 0.06],
    [0.02, 0.03, 0.02, 0, 0.03, -0.555], // barrel clamp
  ], palette.gunmetal);
  addDetail(shotgunGroup, [[0.048, 0.1, 0.022, 0, -0.01, 0.345, 0.12]], rubberMat);

  // Ghost-Ring Rear Sight + Fiber Front Blade seated flush at y = 0.098
  const ghostRing = new THREE.Mesh(track(new THREE.RingGeometry(0.013, 0.016, 16)), scopeRingMat);
  ghostRing.position.set(0, 0.098, 0.07);
  shotgunGroup.add(ghostRing);
  addPart(shotgunGroup, new THREE.BoxGeometry(0.040, 0.028, 0.020), 0, 0.072, 0.07, palette.lineSlate);
  const sgFrontPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.004, 0.012, 0.008)), reticleCyanMat);
  sgFrontPost.position.set(0, 0.098, -0.58);
  shotgunGroup.add(sgFrontPost);
  addPart(shotgunGroup, new THREE.BoxGeometry(0.014, 0.040, 0.016), 0, 0.074, -0.58, palette.lineSlate);

  shotgunGroup.visible = false;
  root.add(shotgunGroup);

  // ===========================================================================
  // 6. MG-7 SQUAD SUPPORT MACHINE GUN (iron sights at y = 0.142, folding bipod, 100-round box)
  // ===========================================================================
  const lmgGroup = new THREE.Group();
  const ammoBoxMat = new THREE.MeshStandardMaterial({ color: 0x4a5236, roughness: 0.8, metalness: 0.15 });
  disposableMats.push(ammoBoxMat);
  // receiver, feed cover and long finned barrel under a perforated heat shield
  addPart(lmgGroup, new THREE.BoxGeometry(0.07, 0.1, 0.32), 0, 0.02, -0.02);
  addPart(lmgGroup, new THREE.BoxGeometry(0.074, 0.024, 0.22), 0, 0.082, -0.04, palette.lineSlate);
  {
    const g = track(new THREE.CylinderGeometry(0.015, 0.016, 0.5, 12));
    g.rotateX(Math.PI / 2);
    const barrel = createWireframeMesh(g, palette.gunmetal, palette.lineSlate, 20, false, false);
    barrel.position.set(0, 0.03, -0.42);
    lmgGroup.add(barrel);
    const hg = track(new THREE.CylinderGeometry(0.02, 0.02, 0.07, 10));
    hg.rotateX(Math.PI / 2);
    const hider = createWireframeMesh(hg, palette.polymerDark, palette.lineCyan, 20, false, false);
    hider.position.set(0, 0.03, -0.81);
    lmgGroup.add(hider);
  }
  addPart(lmgGroup, new THREE.BoxGeometry(0.05, 0.03, 0.3), 0, 0.058, -0.36, palette.lineSlate); // heat shield
  addPart(lmgGroup, new THREE.BoxGeometry(0.022, 0.022, 0.36), 0, -0.006, -0.38, palette.lineSlate); // gas tube
  addPart(lmgGroup, new THREE.BoxGeometry(0.056, 0.05, 0.16), 0, -0.002, -0.24, palette.lineTeal); // handguard
  // carry handle over the barrel trunnion
  addPart(lmgGroup, new THREE.BoxGeometry(0.012, 0.045, 0.012), 0.026, 0.09, -0.24, palette.lineSlate);
  addPart(lmgGroup, new THREE.BoxGeometry(0.012, 0.045, 0.012), 0.026, 0.09, -0.12, palette.lineSlate);
  addPart(lmgGroup, new THREE.BoxGeometry(0.016, 0.014, 0.14), 0.026, 0.118, -0.18, palette.lineSlate);
  // stock, pistol grip, 100-round box on the left with the belt into the feed tray
  addPart(lmgGroup, new THREE.BoxGeometry(0.046, 0.09, 0.26), 0, 0.0, 0.26, palette.lineSlate);
  const lGrip = addPart(lmgGroup, new THREE.BoxGeometry(0.036, 0.105, 0.046), 0, -0.064, 0.09, palette.lineSlate);
  lGrip.rotation.x = 0.28;
  addDetail(lmgGroup, [
    [0.07, 0.12, 0.13, -0.065, -0.07, -0.03], // ammo box
  ], ammoBoxMat);
  addDetail(lmgGroup, [
    ...range(-0.07, 0.0, 0.014).map((z): BoxSpec => [0.05, 0.012, 0.009, -0.06, 0.0 + (z + 0.07) * 0.6, z - 0.01, 0.5]), // belt links
    [0.006, 0.005, 0.08, 0, -0.034, 0.06], // trigger guard
    [0.03, 0.04, 0.03, 0, 0.11, 0.07], // rear sight tower
    [0.005, 0.02, 0.005, 0, 0.136, -0.66], // front sight post (top at 0.146)
    [0.03, 0.05, 0.02, 0, 0.1, -0.66], // front sight tower
  ], palette.gunmetal);
  addDetail(lmgGroup, [
    ...range(-0.48, -0.24, 0.04).map((z): BoxSpec => [0.052, 0.01, 0.016, 0, 0.073, z]), // shield holes
  ], recessMat);
  addDetail(lmgGroup, [[0.048, 0.098, 0.022, 0, 0.0, 0.4]], rubberMat); // butt pad
  {
    const ring = new THREE.Mesh(track(new THREE.RingGeometry(0.006, 0.011, 16)), palette.gunmetal);
    ring.position.set(0, 0.142, 0.07);
    lmgGroup.add(ring);
  }
  // bipod: two legs hinged under the barrel; folded back along it, swung down when prone
  const lmgBipod: THREE.Group[] = [];
  for (const sx of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(sx * 0.018, -0.004, -0.6);
    addPart(hinge, new THREE.BoxGeometry(0.01, 0.01, 0.2), 0, 0, 0.1, palette.lineSlate);
    hinge.userData.side = sx;
    lmgGroup.add(hinge);
    lmgBipod.push(hinge);
  }
  lmgGroup.visible = false;
  root.add(lmgGroup);

  // ===========================================================================
  // 5. P226 TACTICAL SIDEARM (Tritium Sights seated flush at y = 0.116)
  // ===========================================================================
  const pistolGroup = new THREE.Group();
  addPart(pistolGroup, new THREE.BoxGeometry(0.036, 0.036, 0.21), 0, 0.095, -0.04, palette.lineCyan);
  addPart(pistolGroup, new THREE.BoxGeometry(0.032, 0.026, 0.19), 0, 0.066, -0.03, palette.lineSlate);
  const pGrip = addPart(pistolGroup, new THREE.BoxGeometry(0.032, 0.10, 0.052), 0, 0.01, 0.035, palette.lineSlate);
  pGrip.rotation.x = 0.22;
  const pBarrelGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.04, 10));
  pBarrelGeo.rotateX(Math.PI / 2);
  const pBarrel = createWireframeMesh(pBarrelGeo, palette.gunmetal, palette.lineAmber, 20, false, false);
  pBarrel.position.set(0, 0.095, -0.155);
  pistolGroup.add(pBarrel);
  const frontPost = new THREE.Mesh(track(new THREE.BoxGeometry(0.0035, 0.008, 0.006)), reticleTealMat);
  frontPost.position.set(0, 0.116, -0.13);
  pistolGroup.add(frontPost);
  const rearLeft = new THREE.Mesh(track(new THREE.BoxGeometry(0.004, 0.008, 0.006)), reticleTealMat);
  rearLeft.position.set(-0.009, 0.116, 0.055);
  pistolGroup.add(rearLeft);
  const rearRight = new THREE.Mesh(track(new THREE.BoxGeometry(0.004, 0.008, 0.006)), reticleTealMat);
  rearRight.position.set(0.009, 0.116, 0.055);
  pistolGroup.add(rearRight);

  addDetail(pistolGroup, [
    ...range(0.02, 0.055, 0.007).flatMap((z): BoxSpec[] => [[0.002, 0.026, 0.0035, -0.0185, 0.095, z], [0.002, 0.026, 0.0035, 0.0185, 0.095, z]]), // slide serrations
    [0.002, 0.016, 0.04, 0.0185, 0.1, -0.06], // ejection port
    [0.02, 0.004, 0.05, 0, 0.0, 0.035, 0.22], // grip panel grooves
  ], recessMat);
  addDetail(pistolGroup, [
    [0.006, 0.005, 0.05, 0, 0.04, -0.03], // trigger guard
    [0.012, 0.014, 0.012, 0, 0.11, 0.065], // hammer
  ], palette.gunmetal);

  pistolGroup.visible = false;
  root.add(pistolGroup);

  // Muzzle Flash + Dynamic Light
  const flashGeo = track(new THREE.OctahedronGeometry(0.055, 0));
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffb74d,
    transparent: true,
    opacity: 0.88,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  disposableMats.push(flashMat);
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.visible = false;
  root.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xf59e0b, 0, 9, 2);
  root.add(muzzleLight);

  // ===========================================================================
  // 6. FIRST-PERSON TACTICAL CAMO ARMS (2-Bone IK Solver)
  // ===========================================================================
  const armsRoot = new THREE.Group();
  const ARM_L1 = 0.36;
  const ARM_L2 = 0.35;

  /** Low-poly faceted look for the arms (own normal per face), matching the soldier models. */
  const facet = <T extends THREE.BufferGeometry>(g: T): THREE.BufferGeometry => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.computeVertexNormals();
    return track(flat);
  };

  /**
   * Loose sleeve along y (−len/2 at the shoulder/elbow end, +len/2 toward the hand): radius profile
   * with folds that wobble around the arm, faceted.
   */
  const sleeveGeo = (profile: Array<[number, number]>, len: number, seed: number) => {
    const pts = profile.map(([r, t]) => new THREE.Vector2(r, -len / 2 + t * len));
    const g = new THREE.LatheGeometry(pts, 7);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const th = Math.atan2(x, z);
      const k = 1 + 0.09 * (Math.sin(th * 3 + y * 40 + seed) * 0.6 + Math.sin(th * 2 - y * 70 + seed * 1.7) * 0.4);
      pos.setXYZ(i, x * k, y, z * k);
    }
    return facet(g);
  };

  const createArmVisualRig = (isLeft: boolean) => {
    const upperGroup = new THREE.Group();

    // Rounded deltoid / shoulder cap + thicker tapered bicep sleeve (shoulder -> elbow)
    const shoulderCapGeo = facet(new THREE.SphereGeometry(0.068, 7, 5));
    shoulderCapGeo.scale(1.10, 1.00, 1.15);
    const shoulderCap = createWireframeMesh(
      shoulderCapGeo,
      palette.woodlandCamo,
      palette.lineSlate,
      18,
      false,
      false
    );
    shoulderCap.position.set(0, 0, 0.024);
    upperGroup.add(shoulderCap);

    // baggy sleeve: wide at the shoulder, a fold above the elbow (t: 0 = shoulder, 1 = elbow)
    const upperGeo = sleeveGeo(
      [[0.074, 0], [0.08, 0.2], [0.075, 0.45], [0.081, 0.68], [0.072, 0.88], [0.066, 1]],
      ARM_L1 - 0.01,
      isLeft ? 1 : 2
    );
    upperGeo.rotateX(Math.PI / 2);
    upperGeo.scale(1.08, 0.96, 1.0);
    const upperMesh = createWireframeMesh(
      upperGeo,
      palette.woodlandCamo,
      palette.lineSlate,
      18,
      false,
      false
    );
    upperMesh.position.set(0, 0, ARM_L1 * 0.5);
    upperGroup.add(upperMesh);

    const elbowPadGeo = facet(new THREE.SphereGeometry(0.052, 7, 5));
    elbowPadGeo.scale(1.00, 0.94, 1.28);
    const elbowPad = createWireframeMesh(
      elbowPadGeo,
      palette.vestAlly,
      palette.lineCyan,
      18,
      false,
      false
    );
    elbowPad.position.set(0, -0.004, ARM_L1 - 0.015);
    upperGroup.add(elbowPad);

    const foreGroup = new THREE.Group();
    const elbowJointGeo = facet(new THREE.SphereGeometry(0.048, 7, 5));
    const elbowJoint = createWireframeMesh(
      elbowJointGeo,
      palette.woodlandCamo,
      palette.lineCyan,
      18,
      false,
      false
    );
    foreGroup.add(elbowJoint);

    // sleeve hanging loose over the forearm, gathered at the cuff (t: 0 = elbow, 1 = wrist)
    const foreGeo = sleeveGeo(
      [[0.066, 0], [0.064, 0.25], [0.059, 0.5], [0.062, 0.72], [0.055, 0.9], [0.047, 1]],
      ARM_L2 - 0.01,
      isLeft ? 3 : 4
    );
    foreGeo.rotateX(Math.PI / 2);
    foreGeo.scale(1.06, 0.94, 1.0);
    const foreMesh = createWireframeMesh(
      foreGeo,
      palette.woodlandCamo,
      palette.lineCyan,
      18,
      false,
      false
    );
    foreMesh.position.set(0, 0, ARM_L2 * 0.5);
    foreGroup.add(foreMesh);

    const cuffGeo = facet(new THREE.CylinderGeometry(0.044, 0.048, 0.036, 7));
    cuffGeo.rotateX(Math.PI / 2);
    cuffGeo.scale(1.06, 0.94, 1.0);
    const cuffRing = createWireframeMesh(
      cuffGeo,
      palette.vestAlly,
      isLeft ? palette.lineTeal : palette.lineSlate,
      18,
      false,
      false
    );
    cuffRing.position.set(0, 0, ARM_L2 - 0.028);
    foreGroup.add(cuffRing);

    const wristCapGeo = facet(new THREE.SphereGeometry(0.030, 6, 4));
    wristCapGeo.scale(1.06, 0.88, 1.0);
    const wristCap = createWireframeMesh(
      wristCapGeo,
      palette.bootLeather,
      palette.lineTeal,
      18,
      false,
      false
    );
    wristCap.position.set(0, 0, ARM_L2);
    foreGroup.add(wristCap);

    const handGroup = new THREE.Group();
    const palmGeo = facet(new THREE.CapsuleGeometry(0.027, 0.044, 1, 6));
    palmGeo.rotateX(Math.PI / 2);
    palmGeo.scale(1.12, 0.78, 1.0);
    const palmMesh = createWireframeMesh(
      palmGeo,
      palette.bootLeather,
      palette.lineTeal,
      18,
      false,
      false
    );
    palmMesh.position.set(0, 0.003, 0.024);
    handGroup.add(palmMesh);

    // Molded tactical knuckle armor across back of glove
    const knuckleGeo = facet(new THREE.CapsuleGeometry(0.011, 0.030, 1, 5));
    knuckleGeo.rotateZ(Math.PI / 2);
    const knuckleMesh = createWireframeMesh(
      knuckleGeo,
      palette.vestAlly,
      palette.lineCyan,
      18,
      false,
      false
    );
    knuckleMesh.position.set(0, 0.017, 0.046);
    handGroup.add(knuckleMesh);

    // Curled fingers wrapping grip/handguard
    const fingerGeo = facet(new THREE.CapsuleGeometry(0.017, 0.028, 1, 6));
    fingerGeo.rotateZ(Math.PI / 2);
    fingerGeo.scale(1.0, 0.92, 0.96);
    const fingerBlock = createWireframeMesh(
      fingerGeo,
      palette.bootLeather,
      palette.lineCyan,
      18,
      false,
      false
    );
    fingerBlock.position.set(isLeft ? 0.009 : -0.009, 0.004, 0.066);
    handGroup.add(fingerBlock);

    // Articulated thumb
    const thumbGeo = facet(new THREE.CapsuleGeometry(0.010, 0.024, 1, 5));
    thumbGeo.rotateX(Math.PI * 0.36);
    const thumbMesh = createWireframeMesh(
      thumbGeo,
      palette.bootLeather,
      palette.lineTeal,
      18,
      false,
      false
    );
    thumbMesh.rotation.z = isLeft ? -0.45 : 0.45;
    thumbMesh.position.set(isLeft ? 0.025 : -0.025, 0.012, 0.042);
    handGroup.add(thumbMesh);

    armsRoot.add(upperGroup, foreGroup, handGroup);
    return { upperGroup, foreGroup, handGroup };
  };

  const leftArmVis = createArmVisualRig(true);
  const rightArmVis = createArmVisualRig(false);

  // Scratch vectors & matrices for zero-allocation IK solving
  const _shL = new THREE.Vector3();
  const _shR = new THREE.Vector3();
  const _wristL = new THREE.Vector3();
  const _gripL = new THREE.Vector3();
  const _wristR = new THREE.Vector3();
  const _magPos = new THREE.Vector3();
  const _pouchPos = new THREE.Vector3();
  const _elbow = new THREE.Vector3();
  const _toWrist = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _perp = new THREE.Vector3();
  const _rightAxis = new THREE.Vector3();
  const _upAxis = new THREE.Vector3();
  const _basis = new THREE.Matrix4();
  const _hintL = new THREE.Vector3(-0.56, -0.84, 0.12);
  const _hintR = new THREE.Vector3(0.58, -0.82, 0.10);
  const _worldUp = new THREE.Vector3(0, 1, 0);
  const _handFwd = new THREE.Vector3();

  const orientSegment = (
    seg: THREE.Group,
    start: THREE.Vector3,
    end: THREE.Vector3,
    upRef: THREE.Vector3
  ) => {
    _fwd.copy(end).sub(start);
    const len = _fwd.length();
    if (len < 1e-5) return;
    _fwd.divideScalar(len);
    _rightAxis.copy(upRef).cross(_fwd);
    if (_rightAxis.lengthSq() < 1e-5) {
      _rightAxis.set(1, 0, 0);
    } else {
      _rightAxis.normalize();
    }
    _upAxis.copy(_fwd).cross(_rightAxis).normalize();
    _basis.makeBasis(_rightAxis, _upAxis, _fwd);
    seg.position.copy(start);
    seg.quaternion.setFromRotationMatrix(_basis);
  };

  const solveArmIK = (
    rig: { upperGroup: THREE.Group; foreGroup: THREE.Group; handGroup: THREE.Group },
    shoulder: THREE.Vector3,
    wrist: THREE.Vector3,
    poleHint: THREE.Vector3,
    sideSign: number
  ) => {
    _toWrist.copy(wrist).sub(shoulder);
    const rawDist = _toWrist.length();
    const d = Math.max(0.10, Math.min(ARM_L1 + ARM_L2 - 0.005, rawDist));
    _fwd.copy(_toWrist).divideScalar(Math.max(1e-5, rawDist));

    const a = (ARM_L1 * ARM_L1 - ARM_L2 * ARM_L2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, ARM_L1 * ARM_L1 - a * a));

    _perp.copy(poleHint).addScaledVector(_fwd, -poleHint.dot(_fwd));
    if (_perp.lengthSq() < 1e-5) {
      _perp.set(sideSign, -1, 0);
    }
    _perp.normalize();

    _elbow.copy(shoulder).addScaledVector(_fwd, a).addScaledVector(_perp, h);

    orientSegment(rig.upperGroup, shoulder, _elbow, _worldUp);
    orientSegment(rig.foreGroup, _elbow, wrist, _worldUp);

    // Hand continues smoothly from wrist along forearm axis toward grip
    _handFwd.copy(wrist).sub(_elbow).normalize();
    _basis.makeBasis(
      _rightAxis.copy(_worldUp).cross(_handFwd).normalize(),
      _upAxis.copy(_handFwd).cross(_rightAxis).normalize(),
      _handFwd
    );
    rig.handGroup.position.copy(wrist).addScaledVector(_handFwd, -0.025);
    rig.handGroup.quaternion.setFromRotationMatrix(_basis);
  };

  const updateArms = (
    weaponId: WeaponId,
    reloadProgress: number,
    isReloading: boolean,
    adsBlend: number
  ) => {
    root.updateMatrix();
    const spec = WEAPON_SPECS[weaponId];

    // Right shoulder stays tucked back/right; Left shoulder blades slightly forward during ADS
    _shR.set(0.215, -0.255, -0.04);
    _shL.set(THREE.MathUtils.lerp(-0.20, -0.185, adsBlend), -0.265, THREE.MathUtils.lerp(-0.08, -0.13, adsBlend));

    _wristR.copy(spec.rightHandLocal).applyMatrix4(root.matrix);
    _wristL.copy(spec.leftHandLocal).applyMatrix4(root.matrix);
    _gripL.copy(_wristL);

    if (isReloading) {
      _magPos.copy(spec.magWellLocal).applyMatrix4(root.matrix);
      _pouchPos.set(-0.12, -0.38, -0.24);
      if (reloadProgress < 0.36) {
        const k = THREE.MathUtils.smoothstep(reloadProgress / 0.36, 0, 1);
        _wristL.lerp(_pouchPos, k);
      } else if (reloadProgress < 0.72) {
        const k = THREE.MathUtils.smoothstep((reloadProgress - 0.36) / 0.36, 0, 1);
        _wristL.copy(_pouchPos).lerp(_magPos, k);
      } else {
        const k = THREE.MathUtils.smoothstep((reloadProgress - 0.72) / 0.28, 0, 1);
        _wristL.copy(_magPos).lerp(_gripL, k);
      }
    }

    solveArmIK(rightArmVis, _shR, _wristR, _hintR, 1);
    solveArmIK(leftArmVis, _shL, _wristL, _hintL, -1);
  };

  // Merge parts that never move relative to their parent into one mesh per material (fewer draw calls).
  // What moves is found by driving every animation once: each weapon, hip / ADS, a whole reload, and the
  // rig swaying, plus the bipod legs and the muzzle flash, which the engine moves itself.
  const keep = new Set<THREE.Object3D>([muzzleFlash, muzzleLight, ...lmgBipod]);
  const states = [] as Array<() => void>;
  for (const wid of Object.keys(WEAPON_SPECS) as WeaponId[]) {
    for (const ads of [0, 0.5, 1]) {
      for (const [rx, ry, px] of [[0, 0, 0], [0.05, -0.04, 0.02], [-0.03, 0.06, -0.03]]) {
        states.push(() => {
          root.position.set(px, -px, px * 0.5);
          root.rotation.set(rx, ry, 0);
          updateArms(wid, 0, false, ads);
        });
        for (let k = 0; k <= 20; k++) states.push(() => updateArms(wid, k / 20, true, ads));
      }
    }
  }
  mergeStaticParts([root, armsRoot], keep, states, track, [carbineGroup, smgGroup, dmrGroup, shotgunGroup, lmgGroup, pistolGroup]);
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);

  return {
    root,
    armsRoot,
    groups: {
      carbine: carbineGroup,
      smg: smgGroup,
      dmr: dmrGroup,
      shotgun: shotgunGroup,
      lmg: lmgGroup,
      pistol: pistolGroup,
    },
    lmgBipod,
    muzzleFlash,
    muzzleLight,
    updateArms,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}
