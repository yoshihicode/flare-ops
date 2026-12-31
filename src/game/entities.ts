import * as THREE from 'three';
import { GAME_TUNING } from './tuning';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Stance } from './types';
import { WireframePalette } from './materials';
import { computeBodyPose } from './hitboxes';
import { SHADOW_ONLY_LAYER } from './shadowProxy';

export type BotTacticalRole = 'pointman' | 'supporter' | 'flanker' | 'rear_guard';

function makeSolidPart(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  castShadow = true,
  receiveShadow = false
): THREE.Group {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  group.add(mesh);
  return group;
}

interface BotSharedAssets {
  torsoGeo: THREE.CylinderGeometry;
  shoulderBridgeGeo: THREE.SphereGeometry;
  pelvisGeo: THREE.CapsuleGeometry;
  rigGeo: THREE.CylinderGeometry;
  pouchGeo: THREE.CapsuleGeometry;
  packGeo: THREE.CapsuleGeometry;
  neckGeo: THREE.CylinderGeometry;
  headGeo: THREE.SphereGeometry;
  helmetDomeGeo: THREE.SphereGeometry;
  helmetRimGeo: THREE.CylinderGeometry;
  visorLensGeo: THREE.CapsuleGeometry;
  allyVisorMat: THREE.MeshStandardMaterial;
  enemyVisorMat: THREE.MeshStandardMaterial;
  shoulderJointGeo: THREE.SphereGeometry;
  upperArmGeo: THREE.CylinderGeometry;
  elbowJointGeo: THREE.SphereGeometry;
  forearmGeo: THREE.CylinderGeometry;
  handGloveGeo: THREE.SphereGeometry;
  rifleBodyGeo: THREE.BoxGeometry;
  rifleBarrelGeo: THREE.CylinderGeometry;
  hipJointGeo: THREE.SphereGeometry;
  thighGeo: THREE.CylinderGeometry;
  kneePadGeo: THREE.SphereGeometry;
  shinGeo: THREE.CylinderGeometry;
  bootAnkleGeo: THREE.CylinderGeometry;
  bootFootGeo: THREE.CapsuleGeometry;
  crateBoxGeo: THREE.BoxGeometry;
  crateIconGeo: THREE.OctahedronGeometry;
  crateIconMat: THREE.MeshStandardMaterial;
}

let cachedBotAssets: BotSharedAssets | null = null;

function getBotSharedAssets(): BotSharedAssets {
  if (cachedBotAssets) return cachedBotAssets;

  const torsoGeo = new THREE.CylinderGeometry(0.148, 0.122, 0.45, 14);
  torsoGeo.scale(1.06, 1.0, 0.72);

  const shoulderBridgeGeo = new THREE.SphereGeometry(0.155, 14, 10);
  shoulderBridgeGeo.scale(1.24, 0.56, 0.68);

  const pelvisGeo = new THREE.CapsuleGeometry(0.114, 0.09, 5, 12);
  pelvisGeo.rotateZ(Math.PI / 2);
  pelvisGeo.scale(1.0, 0.92, 0.76);

  const rigGeo = new THREE.CylinderGeometry(0.156, 0.142, 0.30, 14);
  rigGeo.scale(1.07, 1.0, 0.76);

  const pouchGeo = new THREE.CapsuleGeometry(0.036, 0.12, 4, 8);
  pouchGeo.rotateZ(Math.PI / 2);
  pouchGeo.scale(1.0, 1.15, 0.75);

  const packGeo = new THREE.CapsuleGeometry(0.068, 0.12, 4, 10);
  packGeo.scale(1.2, 1.0, 0.72);

  const neckGeo = new THREE.CylinderGeometry(0.050, 0.060, 0.11, 10);

  const headGeo = new THREE.SphereGeometry(0.094, 14, 12);
  headGeo.scale(0.94, 1.12, 1.02);

  const helmetDomeGeo = new THREE.SphereGeometry(0.122, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  helmetDomeGeo.scale(0.98, 0.94, 1.07);

  const helmetRimGeo = new THREE.CylinderGeometry(0.118, 0.126, 0.044, 16);
  helmetRimGeo.scale(0.98, 1.0, 1.07);

  const visorLensGeo = new THREE.CapsuleGeometry(0.019, 0.028, 4, 8);
  visorLensGeo.rotateZ(Math.PI / 2);

  const thighGeo = new THREE.CylinderGeometry(0.064, 0.050, 0.42, 12);
  const shinGeo = new THREE.CylinderGeometry(0.049, 0.039, 0.39, 12);
  const kneePadGeo = new THREE.SphereGeometry(0.052, 10, 8);
  kneePadGeo.scale(0.96, 1.08, 1.06);

  const bootAnkleGeo = new THREE.CylinderGeometry(0.042, 0.046, 0.095, 10);
  const bootFootGeo = new THREE.CapsuleGeometry(0.046, 0.105, 4, 10);
  bootFootGeo.rotateX(Math.PI / 2);
  bootFootGeo.scale(1.0, 0.72, 1.0);

  const handGloveGeo = new THREE.SphereGeometry(0.036, 10, 8);
  handGloveGeo.scale(0.92, 1.18, 0.88);

  const shoulderJointGeo = new THREE.SphereGeometry(0.060, 12, 10);
  shoulderJointGeo.scale(1.06, 0.98, 1.04);

  const upperArmGeo = new THREE.CylinderGeometry(0.058, 0.044, 0.24, 12);
  upperArmGeo.scale(1.06, 1.0, 0.96);

  const forearmGeo = new THREE.CylinderGeometry(0.045, 0.032, 0.22, 12);
  forearmGeo.scale(1.04, 1.0, 0.96);

  const rifleBarrelGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.34, 8);
  rifleBarrelGeo.rotateX(Math.PI / 2);

  cachedBotAssets = {
    torsoGeo,
    shoulderBridgeGeo,
    pelvisGeo,
    rigGeo,
    pouchGeo,
    packGeo,
    neckGeo,
    headGeo,
    helmetDomeGeo,
    helmetRimGeo,
    visorLensGeo,
    allyVisorMat: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.12,
      roughness: 0.2,
      metalness: 0.6,
    }),
    enemyVisorMat: new THREE.MeshStandardMaterial({
      color: 0x92400e,
      emissive: 0x78350f,
      emissiveIntensity: 0.08,
      roughness: 0.25,
      metalness: 0.5,
    }),
    shoulderJointGeo,
    upperArmGeo,
    elbowJointGeo: new THREE.SphereGeometry(0.046, 10, 8),
    forearmGeo,
    handGloveGeo,
    rifleBodyGeo: new THREE.BoxGeometry(0.052, 0.088, 0.48),
    rifleBarrelGeo,
    hipJointGeo: new THREE.SphereGeometry(0.060, 10, 8),
    thighGeo,
    kneePadGeo,
    shinGeo,
    bootAnkleGeo,
    bootFootGeo,
    crateBoxGeo: new THREE.BoxGeometry(1.1, 0.65, 0.75),
    crateIconGeo: new THREE.OctahedronGeometry(0.20, 0),
    crateIconMat: new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.35,
      roughness: 0.35,
      metalness: 0.5,
    }),
  };
  return cachedBotAssets;
}

export interface BotActor {
  id: string;
  /** Elimination: preferred lateral lane across the spawn-to-spawn axis (-1 left … +1 right). */
  elimLane?: number;
  /** Elimination: a high point (catwalk, scaffold, roof) this bot climbs to and holds for a while. */
  elimPerch?: { pos: THREE.Vector3; travelLeft: number; holdLeft: number; reached: boolean };
  /** Elimination endgame: last radar position of the nearest opponent; the bot heads there until it arrives. */
  elimHunt?: THREE.Vector3;
  team: 'enemy' | 'ally';
  squadId: number;
  platoonId: number;
  role: BotTacticalRole;
  flankSide: 1 | -1;
  flankGoal: THREE.Vector3 | null;
  flankTimer: number;
  contactPos: THREE.Vector3 | null;
  contactTargetYaw: number | null;
  contactTimer: number;
  suppressTimer: number;
  boundPhaseOffset: number;
  fragGrenades: number;
  /** Field dressings carried (bots don't use them; a fallen soldier's can be looted). */
  bandages: number;
  smokeGrenades: number;
  grenadeCooldown: number;
  throwAnimTimer: number;
  smokeRushTimer: number;
  tacticalIntent: 'advance' | 'overwatch' | 'flank' | 'breach' | 'regroup' | 'evade';
  peekPhase: number;
  group: THREE.Group;
  bodyPivot: THREE.Group;
  headMesh: THREE.Object3D;
  headGroup: THREE.Group;
  torsoMesh: THREE.Object3D;
  leftLeg: THREE.Group;
  leftKnee: THREE.Group;
  rightLeg: THREE.Group;
  rightKnee: THREE.Group;
  leftArm: THREE.Group;
  leftForearm: THREE.Group;
  rightArm: THREE.Group;
  rightForearm: THREE.Group;
  rifleGroup: THREE.Group;
  upperBody: THREE.Group;
  /** Render LOD: lodGroups[level] holds that level's skinned meshes (see setBotRenderLod). */
  lodGroups: [THREE.Object3D[], THREE.Object3D[], THREE.Object3D[]];
  /** Shadow-only skinned mesh (layer SHADOW_ONLY_LAYER, seen by the sun's shadow camera only). */
  shadowMesh: THREE.Object3D;
  lodLevel: 0 | 1 | 2;
  castsShadow: boolean;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  stance: Stance;
  sprinting: boolean;
  proneTimer: number;
  proneCooldown: number;
  underFireTimer: number;
  hasCover: boolean;
  lowCover: boolean;
  coverEvalTimer: number;
  coverPos: THREE.Vector3 | null;
  coverSearchTimer: number;
  fireCooldown: number;
  burstRemaining: number;
  burstPause: number;
  alertTimer: number;
  lastSpottedTimer: number;
  waypointIndex: number;
  repathTimer: number;
  walkPhase: number;
  footstepAccum: number;
  hitFlashTimer: number;
  /** Perception / aim state (see GAME_TUNING.bot). */
  reactionTimer: number;
  lastTargetId: string | null;
  targetLostTimer: number;
  aimSettle: number;
  noiseLookTimer: number;
  noiseLookYaw: number;
  /** Time (s) until the next target search, and the target found by the last search. */
  visionTimer: number;
  visionTargetId: string | null;
  /** Primary weapon carried, and how far it is raised to aim down sights (0..1). */
  weapon: BotWeaponId;
  adsBlend: number;
  /** Rounds in the magazine and carried; reload time left (s) and the total for the pose. */
  mag: number;
  reserve: number;
  reloadTimer: number;
  reloadTotal: number;
  /** Where the bot is going for ammunition (a supply crate or a fallen soldier), and when to look again. */
  resupply: { kind: 'crate' | 'body'; id: string; pos: THREE.Vector3 } | null;
  resupplySearchTimer: number;
  /** Time (s) left searching a fallen soldier for ammunition (kneeling, not firing). */
  lootTimer: number;
  /** Chest plate durability left. */
  armor: number;
  /** Limb wound severity: 0 none, 1 fresh wound (bandaged wounds count half). */
  legWound: number;
  armWound: number;
  /** Being bandaged by the player: holds still, crouched, while > 0 (renewed every frame of the aid). */
  aidTimer: number;
  /** Horizontal speed over the last frame (m/s), for animation and online snapshots. */
  speedNow: number;
  /** Online: this soldier is another human player (their room cid); the host skips its AI. */
  remoteCid: string | null;
  /** Spotting progress toward each possible target (0..1, 1 = spotted), and when it was last raised. */
  spot: Map<string, { p: number; t: number }>;
  /** Sim time of this soldier's last shot (a muzzle flash gives a hidden shooter away). */
  lastShotAt: number;
  /** Counters of how the bot reacted to being shot at with no cover around it (debug / tests). */
  underFireStats: { toCover: number; prone: number; crouch: number };
  /** A* path following (see navGrid.ts / GAME_TUNING.nav). */
  navPath: Array<{ x: number; y: number; z: number; crouch: boolean }> | null;
  navIndex: number;
  navGoal: THREE.Vector3 | null;
  navPending: boolean;
  navRepathTimer: number;
  navSteer: THREE.Vector3;
  progressAnchor: THREE.Vector3;
  noProgressTimer: number;
  stuckReported: boolean;
  steerBias: 1 | -1;
  steerHoldTimer: number;
  stuckTimer: number;
  stuckAnchorX: number;
  stuckAnchorZ: number;
  unstuckTimer: number;
  assaultOrder: 'suppress' | 'assault' | 'normal';
  deathTimer: number;
  deathFallPitch: number;
  deathFallRoll: number;
  deathStartY: number;
  deathStartPitch: number;
}

// ---------------------------------------------------------------------------------------------
// Bot render model: parts are declared once in BOT_PARTS and baked, per material, into one skinned
// mesh that spans the whole body (every vertex rigidly bound to its bone), at three levels of detail.
// Shared, cached geometry; the skeleton groups the animation code drives are the bones.
// ---------------------------------------------------------------------------------------------

export type BotBone = 'pelvis' | 'upperBody' | 'head' | 'arm' | 'forearm' | 'rifle' | 'leg' | 'knee';
type BotMat = 'bdu' | 'rig' | 'boot' | 'visor' | 'gun' | 'polymer' | 'skin';
type BotGeoKey =
  | 'torso' | 'hips' | 'crotch' | 'vest' | 'pouch' | 'pouchFlap' | 'grenade' | 'belt' | 'buckle' | 'canteen' | 'buttPack'
  | 'pack' | 'bedroll' | 'collar' | 'neck' | 'head' | 'nose' | 'ear' | 'eye' | 'brow' | 'mouth' | 'helmet' | 'helmetBand' | 'visor'
  | 'upperArm' | 'forearm' | 'cuff' | 'palm' | 'fingers' | 'thumb'
  | 'thigh' | 'cargoPocket' | 'shin' | 'bootUpper' | 'bootFoot' | 'sole'
  | 'rifleBody' | 'rifleBarrel' | 'rifleMag' | 'rifleStock' | 'rifleGrip' | 'rifleHandle'
  | 'smgBody' | 'smgBarrel' | 'smgMag' | 'dmrBody' | 'dmrBarrel' | 'dmrScope' | 'sgBody' | 'sgBarrel' | 'sgPump'
  | 'lmgBody' | 'lmgBarrel' | 'lmgBox' | 'lmgBipod';

/** Primary weapons a bot can carry (each has its own model and a profile in GAME_TUNING.bot.weapons). */
export type BotWeaponId = 'carbine' | 'smg' | 'dmr' | 'shotgun' | 'lmg';

interface BotPart {
  bone: BotBone;
  geo: BotGeoKey;
  mat: BotMat;
  pos: [number, number, number];
  rotY?: number;
  rotX?: number;
  rotZ?: number;
  shadow?: boolean;
  /** Rifle-bone parts belong to one weapon model. */
  weapon?: BotWeaponId;
}

// Body parts are shaped (lathe profiles: radius by height) with small creases in the cloth, so limbs
// have deltoids, calves and baggy trousers instead of plain cylinders. Frames: upperBody origin at the
// pelvis (+y up, +z forward); head origin at the base of the neck; arm/forearm/leg/knee hang along −y.
const BOT_PARTS: BotPart[] = [
  // torso, trouser seat, collar
  { bone: 'upperBody', geo: 'torso', mat: 'bdu', pos: [0, 0, 0], shadow: true },
  { bone: 'upperBody', geo: 'hips', mat: 'bdu', pos: [0, 0, 0] },
  { bone: 'upperBody', geo: 'collar', mat: 'bdu', pos: [0, 0, 0] },
  // load-bearing vest: shell, three magazine pouches with flaps, grenades on the sides
  { bone: 'upperBody', geo: 'vest', mat: 'rig', pos: [0, 0, 0] },
  { bone: 'upperBody', geo: 'pouch', mat: 'rig', pos: [-0.078, 0.27, 0.146] },
  { bone: 'upperBody', geo: 'pouch', mat: 'rig', pos: [0, 0.27, 0.152] },
  { bone: 'upperBody', geo: 'pouch', mat: 'rig', pos: [0.078, 0.27, 0.146] },
  { bone: 'upperBody', geo: 'pouchFlap', mat: 'rig', pos: [-0.078, 0.322, 0.15] },
  { bone: 'upperBody', geo: 'pouchFlap', mat: 'rig', pos: [0, 0.322, 0.156] },
  { bone: 'upperBody', geo: 'pouchFlap', mat: 'rig', pos: [0.078, 0.322, 0.15] },
  { bone: 'upperBody', geo: 'grenade', mat: 'polymer', pos: [-0.172, 0.25, 0.05] },
  { bone: 'upperBody', geo: 'grenade', mat: 'polymer', pos: [0.172, 0.25, 0.05] },
  // pistol belt, buckle, canteen, butt pack
  { bone: 'upperBody', geo: 'belt', mat: 'rig', pos: [0, 0, 0] },
  { bone: 'upperBody', geo: 'buckle', mat: 'gun', pos: [0, 0.075, 0.122] },
  { bone: 'upperBody', geo: 'canteen', mat: 'rig', pos: [-0.155, 0.04, -0.07] },
  { bone: 'upperBody', geo: 'buttPack', mat: 'rig', pos: [0, 0.06, -0.135] },
  // ALICE pack with a bedroll on top
  { bone: 'upperBody', geo: 'pack', mat: 'rig', pos: [0, 0.19, -0.16], shadow: true },
  { bone: 'upperBody', geo: 'bedroll', mat: 'rig', pos: [0, 0.5, -0.15] },
  // neck, face, helmet with cover, band and goggles
  { bone: 'head', geo: 'neck', mat: 'skin', pos: [0, 0.035, 0] },
  { bone: 'head', geo: 'head', mat: 'skin', pos: [0, 0, 0], shadow: true },
  { bone: 'head', geo: 'nose', mat: 'skin', pos: [0, 0.122, 0.09] },
  { bone: 'head', geo: 'ear', mat: 'skin', pos: [-0.079, 0.13, -0.005] },
  { bone: 'head', geo: 'ear', mat: 'skin', pos: [0.079, 0.13, -0.005] },
  { bone: 'head', geo: 'eye', mat: 'polymer', pos: [-0.029, 0.148, 0.077] },
  { bone: 'head', geo: 'eye', mat: 'polymer', pos: [0.029, 0.148, 0.077] },
  { bone: 'head', geo: 'brow', mat: 'boot', pos: [-0.03, 0.165, 0.079], rotZ: 0.12 },
  { bone: 'head', geo: 'brow', mat: 'boot', pos: [0.03, 0.165, 0.079], rotZ: -0.12 },
  { bone: 'head', geo: 'mouth', mat: 'boot', pos: [0, 0.083, 0.078] },
  { bone: 'head', geo: 'helmet', mat: 'bdu', pos: [0, 0.0, -0.008], shadow: true },
  { bone: 'head', geo: 'helmetBand', mat: 'rig', pos: [0, 0.0, -0.008] },
  { bone: 'head', geo: 'visor', mat: 'visor', pos: [-0.034, 0.212, 0.122], rotY: -0.22, rotX: -0.35 },
  { bone: 'head', geo: 'visor', mat: 'visor', pos: [0.034, 0.212, 0.122], rotY: 0.22, rotX: -0.35 },
  // arms: sleeve with deltoid and bicep, forearm, cuff, gloved hand
  { bone: 'arm', geo: 'upperArm', mat: 'bdu', pos: [0, 0, 0], shadow: true },
  { bone: 'forearm', geo: 'forearm', mat: 'bdu', pos: [0, 0, 0] },
  { bone: 'forearm', geo: 'cuff', mat: 'bdu', pos: [0, -0.19, 0] },
  { bone: 'forearm', geo: 'palm', mat: 'boot', pos: [0, -0.245, 0.004] },
  { bone: 'forearm', geo: 'fingers', mat: 'boot', pos: [0, -0.285, 0.016] },
  { bone: 'forearm', geo: 'thumb', mat: 'boot', pos: [0, -0.252, 0.03], rotX: 0.5 },
  // carbine: receiver, barrel, curved magazine, stock, grip, carry handle
  { bone: 'rifle', geo: 'rifleBody', mat: 'gun', pos: [0, 0, 0.14], shadow: true, weapon: 'carbine' },
  { bone: 'rifle', geo: 'rifleBarrel', mat: 'polymer', pos: [0, 0.01, 0.44], weapon: 'carbine' },
  { bone: 'rifle', geo: 'rifleMag', mat: 'gun', pos: [0, -0.1, 0.2], rotX: 0.22, weapon: 'carbine' },
  { bone: 'rifle', geo: 'rifleStock', mat: 'polymer', pos: [0, -0.012, -0.18], weapon: 'carbine' },
  { bone: 'rifle', geo: 'rifleGrip', mat: 'polymer', pos: [0, -0.075, 0.03], rotX: 0.35, weapon: 'carbine' },
  { bone: 'rifle', geo: 'rifleHandle', mat: 'gun', pos: [0, 0.062, 0.1], weapon: 'carbine' },
  // compact SMG: short receiver and barrel, long magazine
  { bone: 'rifle', geo: 'smgBody', mat: 'gun', pos: [0, 0, 0.1], shadow: true, weapon: 'smg' },
  { bone: 'rifle', geo: 'smgBarrel', mat: 'polymer', pos: [0, 0.012, 0.3], weapon: 'smg' },
  { bone: 'rifle', geo: 'smgMag', mat: 'polymer', pos: [0, -0.1, 0.13], weapon: 'smg' },
  { bone: 'rifle', geo: 'rifleGrip', mat: 'polymer', pos: [0, -0.07, 0.0], rotX: 0.3, weapon: 'smg' },
  // DMR: long receiver and barrel, scope on top
  { bone: 'rifle', geo: 'dmrBody', mat: 'gun', pos: [0, 0, 0.16], shadow: true, weapon: 'dmr' },
  { bone: 'rifle', geo: 'dmrBarrel', mat: 'polymer', pos: [0, 0.01, 0.68], weapon: 'dmr' },
  { bone: 'rifle', geo: 'dmrScope', mat: 'polymer', pos: [0, 0.075, 0.14], weapon: 'dmr' },
  { bone: 'rifle', geo: 'rifleMag', mat: 'gun', pos: [0, -0.085, 0.22], rotX: 0.05, weapon: 'dmr' },
  { bone: 'rifle', geo: 'rifleStock', mat: 'polymer', pos: [0, -0.012, -0.2], weapon: 'dmr' },
  { bone: 'rifle', geo: 'rifleGrip', mat: 'polymer', pos: [0, -0.075, 0.03], rotX: 0.35, weapon: 'dmr' },
  // pump shotgun: thick barrel with the pump grip under it
  { bone: 'rifle', geo: 'sgBody', mat: 'gun', pos: [0, 0, 0.15], shadow: true, weapon: 'shotgun' },
  { bone: 'rifle', geo: 'sgBarrel', mat: 'polymer', pos: [0, 0.012, 0.56], weapon: 'shotgun' },
  { bone: 'rifle', geo: 'sgPump', mat: 'polymer', pos: [0, -0.045, 0.44], weapon: 'shotgun' },
  { bone: 'rifle', geo: 'rifleStock', mat: 'polymer', pos: [0, -0.02, -0.18], rotX: 0.08, weapon: 'shotgun' },
  // machine gun: bulky receiver, long barrel, ammo box on the left, folded bipod
  { bone: 'rifle', geo: 'lmgBody', mat: 'gun', pos: [0, 0, 0.14], shadow: true, weapon: 'lmg' },
  { bone: 'rifle', geo: 'lmgBarrel', mat: 'polymer', pos: [0, 0.012, 0.62], weapon: 'lmg' },
  { bone: 'rifle', geo: 'lmgBox', mat: 'rig', pos: [-0.06, -0.075, 0.2], weapon: 'lmg' },
  { bone: 'rifle', geo: 'lmgBipod', mat: 'polymer', pos: [0, -0.03, 0.62], weapon: 'lmg' },
  { bone: 'rifle', geo: 'rifleStock', mat: 'polymer', pos: [0, -0.01, -0.2], weapon: 'lmg' },
  { bone: 'rifle', geo: 'rifleGrip', mat: 'polymer', pos: [0, -0.08, 0.03], rotX: 0.35, weapon: 'lmg' },
  // trouser seat and crotch on the pelvis (the hip pivot the legs hang from), so the legs join like trousers
  { bone: 'pelvis', geo: 'crotch', mat: 'bdu', pos: [0, 0, 0], shadow: true },
  // legs: baggy BDU trousers with a cargo pocket, trousers bloused into boots
  { bone: 'leg', geo: 'thigh', mat: 'bdu', pos: [0, 0, 0], shadow: true },
  { bone: 'leg', geo: 'cargoPocket', mat: 'bdu', pos: [0, -0.24, 0.083] },
  { bone: 'knee', geo: 'shin', mat: 'bdu', pos: [0, 0, 0], shadow: true },
  { bone: 'knee', geo: 'bootUpper', mat: 'boot', pos: [0, 0, 0] },
  { bone: 'knee', geo: 'bootFoot', mat: 'boot', pos: [0, -0.4, 0.04] },
  { bone: 'knee', geo: 'sole', mat: 'polymer', pos: [0, -0.433, 0.035] },
];

/** Deterministic cloth creases: a few low-frequency waves of radius around and along the part. */
function crease(theta: number, y: number, seed: number): number {
  return (
    Math.sin(theta * 3 + y * 23 + seed) * 0.5 +
    Math.sin(theta * 5 - y * 37 + seed * 1.7) * 0.3 +
    Math.sin(theta * 2 + y * 61 + seed * 2.3) * 0.2
  );
}

/**
 * Body of revolution from a profile of [radius, y] points (bottom to top), flattened by sx/sz and
 * wrinkled by `wrinkle` (fraction of the radius). Closed ends when the profile starts/ends at r = 0.
 */
function latheGeo(profile: Array<[number, number]>, segments: number, sx = 1, sz = 1, wrinkle = 0, seed = 0): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), segments);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const theta = Math.atan2(x, z);
    const k = wrinkle > 0 && Math.hypot(x, z) > 0.002 ? 1 + wrinkle * crease(theta, y, seed) : 1;
    pos.setXYZ(i, x * k * sx, y, z * k * sz);
  }
  // Faceted (flat-shaded) like late-90s low-poly models: each face gets its own normal.
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** A box with its edges pulled in (cheap rounded box for pouches and packs). */
function softBox(w: number, h: number, d: number, bevel = 0.25): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2);
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    const y = pos.getY(i) / (h / 2);
    const z = pos.getZ(i) / (d / 2);
    const corner = (Math.abs(x) + Math.abs(y) + Math.abs(z)) / 3;
    const k = 1 - bevel * Math.max(0, corner - 0.6);
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k, pos.getZ(i) * k);
  }
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Part geometry at a detail level. 0 = close-up, 1 = roughly half the segments, 2 = roughly a quarter.
 */
function makeBotPartGeo(key: BotGeoKey, detail: 0 | 1 | 2): THREE.BufferGeometry {
  const seg = (n: number, min = 4) => (detail === 0 ? n : Math.max(min, Math.round(n / (detail === 1 ? 2 : 4))));
  const wr = detail === 2 ? 0 : 1; // no creases on the far model
  let g: THREE.BufferGeometry;
  switch (key) {
    case 'torso':
      g = latheGeo([[0, -0.05], [0.12, -0.04], [0.132, 0.03], [0.124, 0.13], [0.138, 0.23], [0.155, 0.34], [0.162, 0.42], [0.148, 0.49], [0.105, 0.54], [0.058, 0.565], [0, 0.572]], seg(8, 5), 1.2, 0.74, 0.03 * wr, 1);
      break;
    case 'hips':
      g = latheGeo([[0, -0.13], [0.09, -0.12], [0.135, -0.07], [0.148, 0.0], [0.136, 0.06], [0, 0.07]], seg(8, 5), 1.15, 0.8, 0.03 * wr, 2);
      break;
    case 'crotch':
      // seat and fly of the trousers: wide at the hips, closing between the tops of the thighs
      g = latheGeo([[0, -0.18], [0.074, -0.175], [0.13, -0.125], [0.156, -0.05], [0.158, 0.0], [0.142, 0.04], [0, 0.05]], seg(8, 5), 1.15, 0.8, 0.04 * wr, 9);
      break;
    case 'collar':
      g = latheGeo([[0.074, 0.53], [0.08, 0.565], [0.07, 0.6]], seg(8, 5), 1.1, 1.0, 0.04 * wr, 3);
      break;
    case 'vest':
      g = latheGeo([[0.147, 0.14], [0.168, 0.22], [0.178, 0.33], [0.176, 0.43], [0.16, 0.475]], seg(8, 5), 1.17, 0.78, 0.0, 0);
      break;
    case 'pouch': g = softBox(0.068, 0.09, 0.05); break;
    case 'pouchFlap': g = softBox(0.074, 0.022, 0.056, 0.15); break;
    case 'grenade': g = new THREE.SphereGeometry(0.032, seg(6, 4), seg(4, 3)); g.scale(1, 1.15, 1); break;
    case 'belt': g = latheGeo([[0.142, 0.05], [0.146, 0.075], [0.142, 0.1]], seg(8, 5), 1.18, 0.82); break;
    case 'buckle': g = new THREE.BoxGeometry(0.05, 0.034, 0.012); break;
    case 'canteen': g = new THREE.CylinderGeometry(0.044, 0.044, 0.12, seg(6, 4)); g.scale(1, 1, 0.6); break;
    case 'buttPack': g = softBox(0.16, 0.08, 0.07); break;
    case 'pack':
      g = latheGeo([[0, 0.0], [0.1, 0.008], [0.128, 0.05], [0.134, 0.2], [0.115, 0.27], [0.06, 0.29], [0, 0.292]], seg(6, 4), 0.9, 0.38, 0.03 * wr, 4);
      break;
    case 'bedroll': g = new THREE.CylinderGeometry(0.044, 0.044, 0.24, seg(6, 4)); g.rotateZ(Math.PI / 2); break;
    case 'neck': g = new THREE.CylinderGeometry(0.05, 0.058, 0.1, seg(6, 4), 1, true); break;
    case 'head':
      // skull and face: chin, jaw, cheekbones, crown
      g = latheGeo([[0, 0.02], [0.04, 0.026], [0.066, 0.055], [0.08, 0.1], [0.087, 0.145], [0.086, 0.185], [0.07, 0.222], [0.04, 0.242], [0, 0.248]], seg(8, 5), 0.92, 1.06);
      break;
    case 'nose': g = new THREE.ConeGeometry(0.014, 0.034, seg(6, 3)); g.rotateX(0.35); break;
    case 'ear': g = new THREE.SphereGeometry(0.018, seg(6, 4), seg(5, 3)); g.scale(0.5, 1.2, 0.9); break;
    case 'eye': g = new THREE.SphereGeometry(0.009, seg(6, 4), seg(5, 3)); g.scale(1.3, 0.8, 0.6); break;
    case 'brow': g = new THREE.BoxGeometry(0.03, 0.007, 0.008); break;
    case 'mouth': g = new THREE.BoxGeometry(0.028, 0.005, 0.006); break;
    case 'helmet': {
      // PASGT shape: dome flaring to a skirt that sits lower at the back and sides
      g = latheGeo([[0.152, 0.0], [0.146, 0.02], [0.137, 0.055], [0.127, 0.1], [0.1, 0.14], [0.058, 0.163], [0, 0.17]], seg(10, 6), 1.0, 1.1);
      g.rotateX(-0.2);
      g.translate(0, 0.118, 0);
      break;
    }
    case 'helmetBand': {
      g = latheGeo([[0.141, 0.05], [0.142, 0.068], [0.136, 0.084]], seg(10, 6), 1.0, 1.1);
      g.rotateX(-0.2);
      g.translate(0, 0.118, 0);
      break;
    }
    case 'visor': g = new THREE.CapsuleGeometry(0.018, 0.026, seg(4, 2), seg(8, 4)); g.rotateZ(Math.PI / 2); break;
    case 'upperArm':
      // loose BDU sleeve: wide all the way down, a fold bunched above the elbow
      g = latheGeo([[0, -0.25], [0.058, -0.246], [0.07, -0.215], [0.076, -0.17], [0.07, -0.13], [0.077, -0.08], [0.08, -0.03], [0.078, 0.01], [0.064, 0.045], [0, 0.066]], seg(7, 4), 1.06, 1.0, 0.09 * wr, 5);
      break;
    case 'forearm':
      // sleeve hangs loose over the forearm and gathers at the cuff
      g = latheGeo([[0, -0.2], [0.046, -0.196], [0.058, -0.175], [0.063, -0.14], [0.058, -0.1], [0.063, -0.055], [0.066, -0.01], [0.06, 0.025], [0, 0.046]], seg(7, 4), 1.08, 0.96, 0.09 * wr, 6);
      break;
    case 'cuff': g = latheGeo([[0.042, -0.02], [0.05, 0.0], [0.047, 0.02]], seg(7, 4)); break;
    case 'palm': g = new THREE.SphereGeometry(0.034, seg(6, 4), seg(4, 3)); g.scale(0.85, 1.25, 0.7); break;
    case 'fingers': g = new THREE.CapsuleGeometry(0.019, 0.034, seg(2, 1), seg(6, 4)); g.rotateZ(Math.PI / 2); g.scale(0.95, 1, 1.1); break;
    case 'thumb': g = new THREE.CapsuleGeometry(0.011, 0.026, seg(3, 2), seg(6, 4)); break;
    case 'thigh':
      // loose BDU trouser leg: full through the thigh, a sag of cloth above the knee
      g = latheGeo([[0, -0.47], [0.063, -0.462], [0.074, -0.425], [0.079, -0.36], [0.086, -0.27], [0.091, -0.17], [0.097, -0.07], [0.099, -0.01], [0.088, 0.035], [0, 0.07]], seg(6, 4), 0.96, 1.06, 0.08 * wr, 7);
      break;
    case 'cargoPocket': g = softBox(0.08, 0.11, 0.03, 0.2); break;
    case 'shin':
      // trouser leg hangs loose over the shin and is bloused (tucked and puffed) over the boot top
      g = latheGeo([[0, -0.34], [0.062, -0.333], [0.072, -0.305], [0.069, -0.27], [0.063, -0.22], [0.067, -0.15], [0.071, -0.07], [0.073, 0.0], [0.066, 0.045], [0, 0.066]], seg(6, 4), 1.0, 1.06, 0.08 * wr, 8);
      break;
    case 'bootUpper': g = latheGeo([[0.05, -0.425], [0.054, -0.38], [0.052, -0.31], [0.049, -0.29]], seg(6, 4)); break;
    case 'bootFoot': g = new THREE.CapsuleGeometry(0.047, 0.1, seg(2, 1), seg(6, 4)); g.rotateX(Math.PI / 2); g.scale(1.0, 0.72, 1.0); break;
    case 'sole': g = new THREE.BoxGeometry(0.095, 0.022, 0.2); break;
    case 'rifleBody': g = new THREE.BoxGeometry(0.052, 0.088, 0.48); break;
    case 'rifleBarrel': g = new THREE.CylinderGeometry(0.015, 0.015, 0.34, seg(8, 4)); g.rotateX(Math.PI / 2); break;
    case 'rifleMag': g = new THREE.BoxGeometry(0.028, 0.13, 0.06); break;
    case 'rifleStock': g = new THREE.BoxGeometry(0.04, 0.085, 0.2); break;
    case 'rifleGrip': g = new THREE.BoxGeometry(0.028, 0.08, 0.036); break;
    case 'rifleHandle': g = new THREE.BoxGeometry(0.018, 0.03, 0.12); break;
    case 'smgBody': g = new THREE.BoxGeometry(0.05, 0.085, 0.3); break;
    case 'smgBarrel': g = new THREE.CylinderGeometry(0.014, 0.014, 0.12, seg(8, 4)); g.rotateX(Math.PI / 2); break;
    case 'smgMag': g = new THREE.BoxGeometry(0.03, 0.15, 0.045); break;
    case 'dmrBody': g = new THREE.BoxGeometry(0.05, 0.09, 0.58); break;
    case 'dmrBarrel': g = new THREE.CylinderGeometry(0.014, 0.014, 0.5, seg(8, 4)); g.rotateX(Math.PI / 2); break;
    case 'dmrScope': g = new THREE.CylinderGeometry(0.026, 0.026, 0.24, seg(10, 5)); g.rotateX(Math.PI / 2); break;
    case 'sgBody': g = new THREE.BoxGeometry(0.055, 0.075, 0.5); break;
    case 'sgBarrel': g = new THREE.CylinderGeometry(0.021, 0.021, 0.36, seg(10, 5)); g.rotateX(Math.PI / 2); break;
    case 'sgPump': g = new THREE.CylinderGeometry(0.028, 0.028, 0.16, seg(10, 5)); g.rotateX(Math.PI / 2); break;
    case 'lmgBody': g = new THREE.BoxGeometry(0.07, 0.1, 0.52); break;
    case 'lmgBarrel': g = new THREE.CylinderGeometry(0.017, 0.017, 0.5, seg(8, 4)); g.rotateX(Math.PI / 2); break;
    case 'lmgBox': g = new THREE.BoxGeometry(0.07, 0.12, 0.13); break;
    case 'lmgBipod': g = new THREE.BoxGeometry(0.05, 0.016, 0.22); break;
  }
  // mergeGeometries needs the same attributes everywhere (lathe and box both have uv + normal; drop index mismatch)
  // Everything faceted: own normal per face.
  const out = g!.index ? g!.toNonIndexed() : g!;
  if (out !== g!) g!.dispose();
  out.computeVertexNormals();
  return out;
}

/** Approximate on-screen colour of each material, for the far LOD's single vertex-coloured mesh. */
const BOT_FAR_COLORS: Record<'ally' | 'enemy', Record<BotMat, number>> = {
  ally: { bdu: 0x4a4f34, rig: 0x4d5638, boot: 0x23201c, visor: 0x1f6f99, gun: 0x23272b, polymer: 0x2a2d31, skin: 0xb48464 },
  enemy: { bdu: 0x8f7a5a, rig: 0x5f503c, boot: 0x23201c, visor: 0x6b3412, gun: 0x23272b, polymer: 0x2a2d31, skin: 0x8a5f43 },
};

const botGeoCache = new Map<string, THREE.BufferGeometry>();
let botFarMaterial: THREE.MeshStandardMaterial | null = null;

function partMatrix(p: BotPart): THREE.Matrix4 {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0, 'YXZ'));
  m.setPosition(p.pos[0], p.pos[1], p.pos[2]);
  return m;
}

function partsOf(bone: BotBone, weapon: BotWeaponId): BotPart[] {
  return BOT_PARTS.filter((p) => p.bone === bone && (!p.weapon || p.weapon === weapon));
}

/** Bones of the skinned model, in skin-index order: [bone kind, index within that kind]. */
const BOT_SKIN_BONES: ReadonlyArray<readonly [BotBone, number]> = [
  ['pelvis', 0], ['upperBody', 0], ['head', 0], ['arm', 0], ['arm', 1], ['forearm', 0], ['forearm', 1],
  ['rifle', 0], ['leg', 0], ['leg', 1], ['knee', 0], ['knee', 1],
];



/** Bot-local bounds used for frustum culling (covers standing, prone and the death fall). */
const BOT_BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.8);

/**
 * One skinned geometry for the whole body: the parts chosen by `pick` on every bone, each placed in its
 * bone's frame and bound to that bone with weight 1 (cached, shared by all bots with the same weapon).
 * `colors` bakes a flat per-material colour into the vertices (far model).
 */
function skinnedBotGeo(
  key: string,
  detail: 0 | 1 | 2,
  weapon: BotWeaponId,
  pick: (p: BotPart) => boolean,
  colors?: Record<BotMat, number>
): THREE.BufferGeometry | null {
  const cacheKey = `${key}|${detail}|${weapon}`;
  if (botGeoCache.has(cacheKey)) return botGeoCache.get(cacheKey)!;
  const c = new THREE.Color();
  const geos: THREE.BufferGeometry[] = [];
  BOT_SKIN_BONES.forEach(([bone], boneIndex) => {
    for (const p of partsOf(bone, weapon)) {
      if (!pick(p)) continue;
      const g = makeBotPartGeo(p.geo, detail).applyMatrix4(partMatrix(p));
      const n = g.getAttribute('position').count;
      const skinIndex = new Uint16Array(n * 4);
      const skinWeight = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { skinIndex[i * 4] = boneIndex; skinWeight[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
      g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
      if (colors) {
        c.setHex(colors[p.mat]);
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      }
      geos.push(g);
    }
  });
  const merged = geos.length ? mergeGeometries(geos, false) : null;
  geos.forEach((g) => g.dispose());
  botGeoCache.set(cacheKey, merged as THREE.BufferGeometry);
  return merged;
}

function botMaterial(mat: BotMat, team: 'ally' | 'enemy', palette: WireframePalette): THREE.Material {
  switch (mat) {
    case 'bdu': return team === 'ally' ? palette.woodlandCamo : palette.desertCamo;
    case 'rig': return team === 'ally' ? palette.vestAlly : palette.vestEnemy;
    case 'boot': return palette.bootLeather;
    case 'visor': { const a = getBotSharedAssets(); return team === 'enemy' ? a.enemyVisorMat : a.allyVisorMat; }
    case 'gun': return palette.gunmetal;
    case 'polymer': return palette.polymerDark;
    case 'skin': return botSkinMaterial(team);
  }
}

const botSkinMats: Partial<Record<'ally' | 'enemy', THREE.MeshStandardMaterial>> = {};
function botSkinMaterial(team: 'ally' | 'enemy'): THREE.MeshStandardMaterial {
  return (botSkinMats[team] ??= new THREE.MeshStandardMaterial({ color: team === 'ally' ? 0xc49372 : 0x94664a, roughness: 0.72, metalness: 0.0 }));
}

const BOT_MATS: BotMat[] = ['bdu', 'rig', 'boot', 'visor', 'gun', 'polymer', 'skin'];
const IDENTITY = new THREE.Matrix4();

function skinnedMesh(geo: THREE.BufferGeometry, mat: THREE.Material, skeleton: THREE.Skeleton): THREE.SkinnedMesh {
  const mesh = new THREE.SkinnedMesh(geo, mat);
  // Vertices are already in their bone's frame and the bones' inverses are identity, so a vertex ends up
  // at boneWorld × position wherever the mesh sits; the mesh only needs bounds for culling.
  mesh.bind(skeleton, IDENTITY);
  mesh.boundingSphere = BOT_BOUNDS.clone();
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  return mesh;
}

/**
 * Build the bot's render meshes under `root`: per detail level one skinned mesh per material (near, mid),
 * one vertex-coloured skinned mesh (far), and one shadow-only skinned mesh of the shadow-casting parts.
 * Returns the meshes per LOD level (level 0 visible initially) and the shadow mesh.
 */
function attachBotLodMeshes(
  root: THREE.Group,
  bones: Record<BotBone, THREE.Group[]>,
  team: 'ally' | 'enemy',
  palette: WireframePalette,
  weapon: BotWeaponId,
  /** Reuse this skeleton (same bones) instead of making one: used when only the weapon changes. */
  reuse?: THREE.Skeleton
): { levels: [THREE.Object3D[], THREE.Object3D[], THREE.Object3D[]]; shadowMesh: THREE.Object3D } {
  if (!botFarMaterial) botFarMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.05 });
  // Any Object3D works as a skeleton bone (only its matrixWorld is read).
  const boneObjs = BOT_SKIN_BONES.map(([bone, i]) => bones[bone][i]) as unknown as THREE.Bone[];
  const skeleton = reuse ?? new THREE.Skeleton(boneObjs, boneObjs.map(() => new THREE.Matrix4()));
  const levels: [THREE.Object3D[], THREE.Object3D[], THREE.Object3D[]] = [[], [], []];
  for (const detail of [0, 1] as const) {
    for (const mat of BOT_MATS) {
      const geo = skinnedBotGeo(`m:${mat}`, detail, weapon, (p) => p.mat === mat);
      if (!geo) continue;
      const mesh = skinnedMesh(geo, botMaterial(mat, team, palette), skeleton);
      mesh.visible = detail === 0;
      root.add(mesh);
      levels[detail].push(mesh);
    }
  }
  const far = skinnedMesh(skinnedBotGeo(`far:${team}`, 2, weapon, () => true, BOT_FAR_COLORS[team])!, botFarMaterial, skeleton);
  far.visible = false;
  root.add(far);
  levels[2].push(far);

  // Shadow casters: every part sharing a bone and material with a part marked `shadow` (as before merging).
  const casts = (p: BotPart) => partsOf(p.bone, weapon).some((q) => q.mat === p.mat && q.shadow);
  const shadowMesh = skinnedMesh(skinnedBotGeo('shadow', 0, weapon, casts)!, botFarMaterial, skeleton);
  shadowMesh.layers.set(SHADOW_ONLY_LAYER);
  shadowMesh.castShadow = true;
  root.add(shadowMesh);
  return { levels, shadowMesh };
}

/** Show one LOD level of a bot's model. */
export function setBotRenderLod(bot: BotActor, level: 0 | 1 | 2): void {
  if (bot.lodLevel === level) return;
  for (const g of bot.lodGroups[bot.lodLevel]) g.visible = false;
  for (const g of bot.lodGroups[level]) g.visible = true;
  bot.lodLevel = level;
}

/**
 * Rebuild a soldier's render meshes for another weapon (a player who deployed with a different one),
 * keeping its bones, pose, LOD level and shadow state.
 */
export function setBotWeaponModel(bot: BotActor, weapon: BotWeaponId, palette: WireframePalette): void {
  if (bot.weapon === weapon) return;
  const skeleton = (bot.shadowMesh as THREE.SkinnedMesh).skeleton;
  const bones = {} as Record<BotBone, THREE.Group[]>;
  BOT_SKIN_BONES.forEach(([bone, i], k) => {
    (bones[bone] ??= [])[i] = skeleton.bones[k] as unknown as THREE.Group;
  });
  for (const m of [...bot.lodGroups.flat(), bot.shadowMesh]) m.removeFromParent();
  const { levels, shadowMesh } = attachBotLodMeshes(bot.group, bones, bot.team, palette, weapon, skeleton);
  levels.forEach((meshes, level) => meshes.forEach((m) => (m.visible = level === bot.lodLevel)));
  shadowMesh.visible = bot.castsShadow;
  bot.lodGroups = levels;
  bot.shadowMesh = shadowMesh;
  bot.weapon = weapon;
}

/** Take a bot's model out of the scene and free its skeleton's GPU data (the geometry is shared and kept). */
export function releaseBotActor(bot: BotActor): void {
  bot.group.removeFromParent();
  (bot.shadowMesh as THREE.SkinnedMesh).skeleton?.dispose();
}

/** Turn the bot's shadow on or off. */
export function setBotShadow(bot: BotActor, on: boolean): void {
  if (bot.castsShadow === on) return;
  bot.castsShadow = on;
  bot.shadowMesh.visible = on;
}

export function createBotActor(
  id: string,
  team: 'enemy' | 'ally',
  spawnPos: THREE.Vector3,
  palette: WireframePalette,
  weapon: BotWeaponId = 'carbine'
): BotActor {
  const group = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.90, 0);
  group.add(bodyPivot);


  const upperBody = new THREE.Group();
  bodyPivot.add(upperBody);

  // Skeleton: the groups the animation code moves. Parts are attached below as merged meshes.
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.57, 0);
  upperBody.add(headGroup);

  const buildArm = (xOffset: number) => {
    const arm = new THREE.Group();
    arm.position.set(xOffset, 0.50, 0);
    const forearm = new THREE.Group();
    forearm.position.set(0, -0.24, 0);
    arm.add(forearm);
    upperBody.add(arm);
    return { arm, forearm };
  };
  const leftArmRig = buildArm(-0.205);
  const rightArmRig = buildArm(0.205);

  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.075, 0.34, 0.20);
  upperBody.add(rifleGroup);

  const buildLeg = (xOffset: number) => {
    const leg = new THREE.Group();
    leg.position.set(xOffset, 0, 0);
    const knee = new THREE.Group();
    knee.position.set(0, -0.45, 0);
    leg.add(knee);
    bodyPivot.add(leg);
    return { leg, knee };
  };
  const leftLegRig = buildLeg(-0.095);
  const rightLegRig = buildLeg(0.095);

  const bones: Record<BotBone, THREE.Group[]> = {
    pelvis: [bodyPivot],
    upperBody: [upperBody],
    head: [headGroup],
    arm: [leftArmRig.arm, rightArmRig.arm],
    forearm: [leftArmRig.forearm, rightArmRig.forearm],
    rifle: [rifleGroup],
    leg: [leftLegRig.leg, rightLegRig.leg],
    knee: [leftLegRig.knee, rightLegRig.knee],
  };
  const { levels: lodGroups, shadowMesh } = attachBotLodMeshes(group, bones, team, palette, weapon);

  // Start in the ready stance (rifle held, elbows bent) so a bot never shows straight arms before its
  // first animation update, e.g. during the deployment countdown.
  const rest = computeBodyPose({ stance: 'stand', moving: false, sprinting: false, walkPhase: 0, throwK: null, ads: 0, reload: null, looting: false });
  bodyPivot.position.set(0, rest.pivotY, rest.pivotZ);
  leftArmRig.arm.rotation.set(rest.leftArmRx, rest.leftArmRy, rest.leftArmRz);
  leftArmRig.forearm.rotation.set(rest.leftForeRx, 0, 0);
  rightArmRig.arm.rotation.set(rest.rightArmRx, rest.rightArmRy, rest.rightArmRz);
  rightArmRig.forearm.rotation.set(rest.rightForeRx, 0, 0);
  leftLegRig.knee.rotation.set(rest.leftKneeRx, 0, 0);
  rightLegRig.knee.rotation.set(rest.rightKneeRx, 0, 0);
  rifleGroup.position.set(rest.rifleX, rest.rifleY, rest.rifleZ);

  group.position.copy(spawnPos);

  return {
    id,
    team,
    squadId: 0,
    platoonId: 0,
    role: 'pointman',
    flankSide: Math.random() < 0.5 ? 1 : -1,
    flankGoal: null,
    flankTimer: 0,
    contactPos: null,
    contactTargetYaw: null,
    contactTimer: 0,
    suppressTimer: 0,
    boundPhaseOffset: Math.random() * 4.0,
    fragGrenades: 2,
    bandages: 1,
    smokeGrenades: 2,
    grenadeCooldown: 3.0 + Math.random() * 4.5,
    throwAnimTimer: 0,
    smokeRushTimer: 0,
    tacticalIntent: 'advance',
    peekPhase: Math.random() * Math.PI * 2,
    group,
    bodyPivot,
    headMesh: headGroup,
    headGroup,
    torsoMesh: upperBody,
    leftLeg: leftLegRig.leg,
    leftKnee: leftLegRig.knee,
    rightLeg: rightLegRig.leg,
    rightKnee: rightLegRig.knee,
    leftArm: leftArmRig.arm,
    leftForearm: leftArmRig.forearm,
    rightArm: rightArmRig.arm,
    rightForearm: rightArmRig.forearm,
    rifleGroup,
    upperBody,
    lodGroups,
    shadowMesh,
    lodLevel: 0,
    castsShadow: true,
    position: spawnPos.clone(),
    velocity: new THREE.Vector3(),
    yaw: 0,
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnTimer: 0,
    stance: 'stand',
    sprinting: false,
    proneTimer: 0,
    proneCooldown: 0,
    underFireTimer: 0,
    hasCover: false,
    lowCover: false,
    coverEvalTimer: Math.random() * 0.1,
    coverPos: null,
    coverSearchTimer: Math.random() * 0.8,
    fireCooldown: 0.6 + Math.random() * 0.8,
    burstRemaining: 0,
    burstPause: 0,
    alertTimer: 0,
    lastSpottedTimer: 0,
    waypointIndex: 0,
    repathTimer: 0,
    walkPhase: Math.random() * Math.PI * 2,
    footstepAccum: Math.random() * 1.5,
    hitFlashTimer: 0,
    reactionTimer: 0,
    lastTargetId: null,
    targetLostTimer: 99,
    aimSettle: 1,
    noiseLookTimer: 0,
    noiseLookYaw: 0,
    visionTimer: 0,
    visionTargetId: null,
    weapon,
    adsBlend: 0,
    mag: GAME_TUNING.bot.weapons[weapon].magSize,
    reserve: GAME_TUNING.bot.weapons[weapon].reserve,
    reloadTimer: 0,
    reloadTotal: 0,
    resupply: null,
    resupplySearchTimer: 0,
    lootTimer: 0,
    armor: GAME_TUNING.damage.armorDurability,
    legWound: 0,
    armWound: 0,
    aidTimer: 0,
    speedNow: 0,
    remoteCid: null,
    spot: new Map(),
    lastShotAt: -99,
    underFireStats: { toCover: 0, prone: 0, crouch: 0 },
    navPath: null,
    navIndex: 0,
    navGoal: null,
    navPending: false,
    navRepathTimer: 0,
    navSteer: new THREE.Vector3(),
    progressAnchor: spawnPos.clone(),
    noProgressTimer: 0,
    stuckReported: false,
    steerBias: Math.random() < 0.5 ? 1 : -1,
    steerHoldTimer: 0,
    stuckTimer: 0,
    stuckAnchorX: spawnPos.x,
    stuckAnchorZ: spawnPos.z,
    unstuckTimer: 0,
    assaultOrder: 'normal',
    deathTimer: 0,
    deathFallPitch: 1.52,
    deathFallRoll: 0,
    deathStartY: 0.90,
    deathStartPitch: 0,
  };
}

export interface FlagEntity {
  team: 'ally' | 'enemy';
  homePos: THREE.Vector3;
  pos: THREE.Vector3;
  status: 'home' | 'taken' | 'dropped';
  carrier: 'player' | string | null;
  dropTimer: number;
  group: THREE.Group;
  pennant: THREE.Mesh;
}

export function createFlagBeacon(team: 'ally' | 'enemy', pos: THREE.Vector3): FlagEntity {
  const color = team === 'enemy' ? 0xdc2626 : 0x0284c7;
  const group = new THREE.Group();
  group.position.copy(pos);

  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.04, 3.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.8 })
  );
  pole.position.y = 1.6;
  pole.castShadow = true;
  group.add(pole);

  const pennant = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.68, 0.04),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05 })
  );
  pennant.position.set(0.60, 2.75, 0);
  pennant.castShadow = true;
  group.add(pennant);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.35, 1.55, 32),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.06;
  group.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.36, 14, 10, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.09, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 7;
  group.add(beam);

  return {
    team,
    homePos: pos.clone(),
    pos: pos.clone(),
    status: 'home',
    carrier: null,
    dropTimer: 0,
    group,
    pennant,
  };
}

export interface ZoneEntity {
  id: 'A' | 'B' | 'C';
  label: string;
  pos: THREE.Vector3;
  radius: number;
  owner: 'ally' | 'enemy' | 'neutral';
  progress: number;
  contested: boolean;
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  crystal: THREE.Mesh;
  crystalMat: THREE.MeshBasicMaterial;
}

/**
 * A team's CTF base: the goal (tall pole, team-coloured ring and light beam, easy to find) and the
 * edge of the no-entry area the other team cannot cross (a faint ring on the ground).
 */
export function createCtfBaseMarker(team: 'ally' | 'enemy', pos: THREE.Vector3, goalRadius: number, zoneRadius: number): THREE.Group {
  const color = team === 'enemy' ? 0xdc2626 : 0x0284c7;
  const group = new THREE.Group();
  group.position.copy(pos);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.09, 0.12, 6.0, 8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.4, metalness: 0.7 })
  );
  pole.position.y = 3.0;
  pole.castShadow = true;
  group.add(pole);
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.0, 0.05),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8, emissive: color, emissiveIntensity: 0.25 })
  );
  banner.position.set(0.95, 5.3, 0);
  group.add(banner);
  const goalRing = new THREE.Mesh(
    new THREE.RingGeometry(goalRadius - 0.25, goalRadius, 48),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  goalRing.rotation.x = -Math.PI / 2;
  goalRing.position.y = 0.07;
  group.add(goalRing);
  const goalFill = new THREE.Mesh(
    new THREE.CircleGeometry(goalRadius - 0.25, 48),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.16, depthWrite: false })
  );
  goalFill.rotation.x = -Math.PI / 2;
  goalFill.position.y = 0.06;
  group.add(goalFill);
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.35, 40, 10, 1, true),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 20;
  group.add(beam);
  const zone = new THREE.Mesh(
    new THREE.RingGeometry(zoneRadius - 0.35, zoneRadius, 96),
    new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.4, depthWrite: false })
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.y = 0.08;
  group.add(zone);
  return group;
}

export function createDominationZone(
  id: 'A' | 'B' | 'C',
  label: string,
  pos: THREE.Vector3,
  radius: number
): ZoneEntity {
  const group = new THREE.Group();
  group.position.copy(pos);

  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.45, 1.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.65, metalness: 0.45 })
  );
  ped.position.y = 0.6;
  ped.castShadow = true;
  group.add(ped);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xcbd5e1,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.68,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.18, radius, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const crystalMat = new THREE.MeshBasicMaterial({
    color: 0xcbd5e1,
  });
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), crystalMat);
  crystal.position.y = 2.4;
  group.add(crystal);

  return {
    id,
    label,
    pos: pos.clone(),
    radius,
    owner: 'neutral',
    progress: 0,
    contested: false,
    group,
    ringMat,
    crystal,
    crystalMat,
  };
}

export interface IntelNode {
  id: string;
  pos: THREE.Vector3;
  collected: boolean;
  group: THREE.Group;
  core: THREE.Mesh;
}

export function createIntelNode(id: string, pos: THREE.Vector3): IntelNode {
  const group = new THREE.Group();
  group.position.copy(pos);

  const ped = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.56, 0.62),
    new THREE.MeshStandardMaterial({ color: 0x4b5842, roughness: 0.72, metalness: 0.25 })
  );
  ped.position.y = 0.28;
  ped.castShadow = true;
  ped.receiveShadow = true;
  group.add(ped);

  const core = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.34, 0.36),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xb45309,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.45,
    })
  );
  core.position.y = 0.95;
  core.castShadow = true;
  group.add(core);

  return { id, pos: pos.clone(), collected: false, group, core };
}

export interface SupplyCrate {
  id: string;
  pos: THREE.Vector3;
  cooldown: number;
  group: THREE.Group;
  icon: THREE.Mesh;
}

export function createSupplyCrate(id: string, pos: THREE.Vector3, palette: WireframePalette): SupplyCrate {
  const assets = getBotSharedAssets();
  const group = new THREE.Group();
  group.position.copy(pos);

  const box = makeSolidPart(assets.crateBoxGeo, palette.crateMilitary, true, true);
  box.position.y = 0.325;
  group.add(box);

  const icon = new THREE.Mesh(assets.crateIconGeo, assets.crateIconMat);
  icon.position.y = 1.05;
  group.add(icon);

  return { id, pos: pos.clone(), cooldown: 0, group, icon };
}

export interface DefenseCoreEntity {
  pos: THREE.Vector3;
  group: THREE.Group;
  core: THREE.Mesh;
  cage: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  ringMat: THREE.MeshBasicMaterial;
}

export function createDefenseCore(pos: THREE.Vector3): DefenseCoreEntity {
  const group = new THREE.Group();
  group.position.copy(pos);

  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.75, 0.95, 0.8, 10),
    new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.6 })
  );
  ped.position.y = 0.4;
  ped.castShadow = true;
  ped.receiveShadow = true;
  group.add(ped);

  const coreMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.58, 1), coreMat);
  core.position.y = 1.55;
  group.add(core);

  const cage = new THREE.Mesh(
    new THREE.BoxGeometry(1.15, 0.16, 1.15),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.7 })
  );
  cage.position.y = 1.05;
  group.add(cage);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.65, 48), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.36, 14, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.10, side: THREE.DoubleSide, depthWrite: false })
  );
  beam.position.y = 7.0;
  group.add(beam);

  return {
    pos: pos.clone(),
    group,
    core,
    cage,
    coreMat,
    ringMat,
  };
}
