import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CompassObjective,
  GameMode,
  GameSettings,
  GraphicsQuality,
  HudState,
  KillFeedEntry,
  MapId,
  MatchPhase,
  MinimapMarker,
  PrimaryWeaponId,
  Stance,
  WeaponId,
  PRIMARY_WEAPON_CATALOG,
} from './types';
import { FootstepGait, FootstepSurface, TacticalAudioEngine } from './audio';
import { GAME_TUNING } from './tuning';
import type { NetSession } from '../net/session';
import type { ActorState, RosterEntry, RoomSettings, SnapshotMsg, StartMsg } from '../net/protocol';
import { computeMoveSpeed } from './movement';
import {
  NavGrid,
  PathSearch,
  buildNavGrid,
  findNearestNode,
  findPath,
  floodReachable,
  nodeX,
  nodeZ,
  walkableArea,
} from './navGrid';
import {
  Side,
  computeTeamSize,
  decideMatchResult,
  decideRoundResult,
  eliminationPlayArea,
  insidePlayArea,
  pickOpposingAnchor,
  selectSpawnPoints,
  sidesForRound,
} from './elimination';
import {
  CtfFlag,
  canTake,
  ctfBaseRadius,
  ctfFlagsPerTeam,
  ctfScore,
  decideCtfTimeUp,
  flagCarriedBy,
  flagsLeft,
  insideBaseZone,
  makeFlags,
  placeDroppedFlag,
  planCtfLayout,
  pushOutOfBaseZone,
} from './ctf';
import {
  BodyPose,
  Hitbox,
  absorbWithArmor,
  HitPart,
  boundCenter,
  chestCenter,
  computeBodyPose,
  getHitboxes,
  hitGroup,
  raySphereIntersect as raySphereHit,
  rayHitboxes,
} from './hitboxes';
import {
  WireframePalette,
  afterDraw,
  createTacticalSkyDome,
  createWireframePalette,
  detectSoftwareGl,
  getMapAtmosphere,
  registerPaletteContext,
  updateTacticalSkyDome,
} from './materials';
import {
  VaultCandidate,
  WorldMapData,
  buildWorldMap,
  checkUnderFloorSnap,
  findVaultCandidate,
  getRampWalkables,
  getFootstepSurface,
  getSupportHeightAt,
  groundHeightAt,
  hasHeadClearance,
  raycastVisionSegment,
  raycastWorldSegment,
  resolveHorizontalCollision,
} from './worldMap';
import {
  ViewmodelRig,
  WEAPON_SPECS,
  WeaponRuntimeState,
  createWeaponViewmodels,
} from './weapons';
import {
  BotActor,
  BotTacticalRole,
  BotWeaponId,
  DefenseCoreEntity,
  FlagEntity,
  IntelNode,
  SupplyCrate,
  ZoneEntity,
  createBotActor,
  setBotRenderLod,
  setBotWeaponModel,
  releaseBotActor,
  setBotShadow,
  createDefenseCore,
  createDominationZone,
  createCtfBaseMarker,
  createFlagBeacon,
  createIntelNode,
  createSupplyCrate,
} from './entities';
import { SHADOW_ONLY_LAYER } from './shadowProxy';
import { tx } from '../i18n';

interface Projectile {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  ownerTeam: 'ally' | 'enemy';
  ownerId: string;
  isPlayer: boolean;
  damage: number;
  headMult: number;
  life: number;
  mesh: THREE.Mesh;
  /** Online lag compensation: hit tests use where soldiers were this long ago (s), i.e. what the shooter saw. */
  rewind: number;
}

/** One frame of a soldier's past (host, online), for lag compensation. */
interface PastPose {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  stance: Stance;
  /** players only: eye height and lean, to put the head at the camera */
  eye: number;
  lean: number;
}

/** How far back a guest's shot may be judged (s): beyond this, the shooter's view is too stale to trust. */
/** Keys that pick the next primary while down, in PRIMARY_WEAPON_CATALOG order. */
const LOADOUT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
const BOT_WEAPONS: readonly string[] = ['carbine', 'smg', 'dmr', 'shotgun', 'lmg'];
const isBotWeapon = (w: string): w is BotWeaponId => BOT_WEAPONS.includes(w);

const LAG_COMP_MAX_SEC = 0.3;
/** How much history the host keeps (s). */
const LAG_COMP_KEEP_SEC = 0.6;

interface SparkBurst {
  points: THREE.Points;
  velocities: Float32Array;
  life: number;
  maxLife: number;
}

interface BloodBurst {
  points: THREE.Points;
  velocities: Float32Array;
  floorY: number;
  life: number;
  maxLife: number;
}

interface BloodPool {
  mesh: THREE.Mesh;
  age: number;
  maxRadius: number;
  life: number;
}

type GrenadeKind = 'frag' | 'smoke';

interface ThrownGrenade {
  kind: GrenadeKind;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuseTimer: number;
  bounces: number;
  spinAxis: THREE.Vector3;
  mesh: THREE.Mesh;
  ownerId: string;
  ownerTeam: 'ally' | 'enemy';
  isPlayer: boolean;
  /** Online clients draw the host's grenades (and their own) without dealing damage. */
  visualOnly?: boolean;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshStandardMaterial;
  dir: THREE.Vector3;
  maxOffset: number;
  baseScale: number;
}

interface SmokeCloud {
  center: THREE.Vector3;
  group: THREE.Group;
  puffs: SmokePuff[];
  age: number;
  duration: number;
  currentRadius: number;
  maxRadius: number;
}

interface ExplosionFlash {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
  age: number;
  duration: number;
}

const _vecA = new THREE.Vector3();
const _ctfGoal = new THREE.Vector3();
const _vintageSize = new THREE.Vector2();
const _spotHead = new THREE.Vector3();
const _spotTorso = new THREE.Vector3();
const _spotAim = new THREE.Vector3();
const _spotDir = new THREE.Vector3();
/** Head and torso heights above the feet, by stance (what a bot looks for when spotting someone). */
const SPOT_HEAD_Y: Record<Stance, number> = { stand: 1.45, crouch: 1.0, prone: 0.38 };
const SPOT_TORSO_Y: Record<Stance, number> = { stand: 1.05, crouch: 0.7, prone: 0.25 };
const _listenerFwd = new THREE.Vector3();
const _noiseEar = new THREE.Vector3();
const _noiseDir = new THREE.Vector3();
const _listenerUp = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _vecD = new THREE.Vector3();
const _vecE = new THREE.Vector3();
const _vecF = new THREE.Vector3();
const _vecG = new THREE.Vector3();
const _targetPosScratch = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _botPose = {} as BodyPose;
const _bound = { x: 0, y: 0, z: 0 };
const _chest = { x: 0, y: 0, z: 0 };
const _pelletDir = new THREE.Vector3();
const _vecH = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camFwd = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _camUp = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();

/** Squads (they move as a unit behind their leader) take the left, right and centre lanes in turn. */
function elimLaneForSquad(squadIdx: number, mapId: MapId): number {
  const order = GAME_TUNING.elimination.laneOrderByMap[mapId] ?? [-1, 1, 0];
  return order[Math.max(0, squadIdx) % order.length] + (Math.random() - 0.5) * 0.3;
}

/** Respawn team modes in which marksman bots take sniper posts, and how long they hold one (s). */
const SNIPER_POST_MODES = new Set<GameMode>(['tdm', 'domination', 'ctf', 'defense']);
const SNIPER_POST_HOLD_SEC = 120;

/** Bandaging a teammate: reach (m), time (s, kneeling) and HP restored. */
const AID_RANGE = 2.2;
const AID_SEC = 2.4;
const AID_HEAL = 38;

/** Online match state held by the engine. Teams are 0 / 1 in the host's frame (0 = the host's side). */
interface NetMatch {
  session: NetSession;
  role: 'host' | 'client';
  myCid: string;
  myTeam: 0 | 1;
  roster: RosterEntry[];
  settings: RoomSettings;
  sendAccum: number;
  seq: number;
  /** host: latest state of each remote player (by cid) */
  remote: Map<string, { s: ActorState; at: number }>;
  /** host: remote players' models; client: every other soldier, from the host's snapshots */
  avatars: Map<string, BotActor>;
  /** client: recent snapshots with their arrival time (ms) for interpolation */
  snaps: { at: number; m: SnapshotMsg }[];
  /** last phase the host reported, to catch the end of the match */
  lastPhase: string;
  result: 0 | 1 | -1 | null;
  /** host: effects (rounds, grenades) to send with the next snapshot */
  fx: (string | number)[][];
  /** host: grenades already announced */
  sentGrenades: WeakSet<object>;
  /** measurements for the network display (see netSampleStatus) */
  mon: NetMonitor;
}

interface NetMonitor {
  hostRtt: number | null;
  hostPingSent: Map<number, number>;
  hostPingSeq: number;
  /** wall clock (ms) of the last host ping */
  hostPingAccum: number;
  /** client: arrival times (ms) of recent snapshots */
  snapArrivals: number[];
  /** host: arrival times (ms) of recent states, per player */
  stateArrivals: Map<string, number[]>;
  /** wall clock (ms) of the last status sample */
  sampleAccum: number;
  lastStats: { at: number; msgsIn: number; bytesIn: number; msgsOut: number; bytesOut: number } | null;
  status: NetStatus | null;
  /** client: how far behind the newest snapshot the world is drawn (ms), tuned to the arrival pattern */
  interpDelay: number;
  /** client: the host match clock of what is on screen right now (for lag compensation) */
  viewHostTime: number;
}

/** What the network display shows (refreshed once a second). */
export interface NetStatus {
  role: 'host' | 'client';
  players: number;
  serverRtt: number | null;
  hostRtt: number | null;
  snapHz: number;
  snapJitterMs: number;
  lastSnapAgeMs: number;
  kbInPerSec: number;
  kbOutPerSec: number;
  msgsOutPerSec: number;
  /** host: each other player's state rate and age */
  peers: { name: string; hz: number; ageMs: number }[];
  /** host: estimated Durable Object billed requests per hour (WebSocket messages count 1/20) */
  doReqPerHour: number;
  /** client: current interpolation buffer (ms) */
  interpDelayMs: number;
  quality: 'good' | 'fair' | 'poor';
  note: string | null;
}

/** How far behind the newest snapshot clients draw the world (ms), so there are two to blend between. */
const NET_INTERP_DELAY_MS = 110;
const NET_SEND_INTERVAL = 0.05;
/** Keys typed into a text box (online chat) are not game input. */
const isTypingTarget = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
const NET_BOT_NAMES = ['ROMEO', 'SIERRA', 'TANGO', 'UNIFORM', 'VICTOR', 'WHISKEY', 'XRAY', 'YANKEE', 'ZULU', 'LIMA', 'MIKE'];
const NET_STANCES: Stance[] = ['stand', 'crouch', 'prone'];
const r2 = (v: number) => Math.round(v * 100) / 100;
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** DMR scope powers selectable with the mouse wheel. */
const SCOPE_ZOOMS = [3, 4.5, 6];

export class WireframeFpsEngine {
  private container: HTMLElement;
  private onHudUpdate: (hud: HudState) => void;
  private audio = new TacticalAudioEngine();

  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;
  private skyDome!: THREE.Mesh;
  private currentShadowSize = 2048;
  private isSoftwareGl = false;

  private palette!: WireframePalette;
  private worldMap!: WorldMapData;
  private viewmodel!: ViewmodelRig;

  private frameId = 0;
  private lastTime = performance.now();
  private disposed = false;

  // Settings & Lifecycle
  private settings: GameSettings = {
    sensitivity: 1.0,
    quality: 'medium',
    ctfTimeLimitMin: GAME_TUNING.ctf.timeLimitDefaultMin,
    volume: 0.65,
    showHud: true,
    showEnemiesOnMap: true,
    friendlyFire: false,
    supplyCrates: true,
  };
  private phase: MatchPhase = 'menu';
  private mode: GameMode = 'annihilation';
  private mapId: MapId = 'valley';
  private pointerLocked = false;
  private menuOrbitAngle = 0;

  // Player Physics & Survival State
  private playerPos = new THREE.Vector3(28, 3.2, 8);
  private playerVel = new THREE.Vector3();
  private playerYaw = Math.PI * 0.5;
  private playerPitch = 0;
  private stance: Stance = 'stand';
  private currentEyeHeight = 1.66;
  private leanTarget = 0; // -1, 0, +1
  private currentLean = 0;
  private grounded = true;
  private fallPeakY = 0;
  private jumpCooldown = 0;
  private landingSlowTimer = 0;
  private staminaRegenDelay = 0;
  private landingDip = 0;
  private vaultState: {
    kind: 'vault' | 'mantle';
    startPos: THREE.Vector3;
    crestPos: THREE.Vector3;
    endPos: THREE.Vector3;
    elapsed: number;
    duration: number;
    requiresCrouch: boolean;
    dirX: number;
    dirZ: number;
  } | null = null;
  private hp = 100;
  private maxHp = 100;
  private stamina = 100;
  private bleeding = false;
  private bleedTickTimer = 0;
  private bandaging = false;
  private bandageTimer = 0;
  private bandages = 3;
  private fragGrenades = 2;
  private smokeGrenades = 2;
  private grenadeThrowCooldown = 0;
  private botTeamFragCooldown: Record<'ally' | 'enemy', number> = { ally: 3.5, enemy: 4.5 };
  private botTeamSmokeCooldown: Record<'ally' | 'enemy', number> = { ally: 4.0, enemy: 5.0 };
  private footstepAccum = 0;
  // Bot footsteps queued this frame; the nearest ones are played within a per-window budget.
  private pendingBotSteps: Array<{
    x: number;
    y: number;
    z: number;
    surface: FootstepSurface;
    gait: FootstepGait;
    dist: number;
    volume: number;
  }> = [];
  private botStepWindowTimer = 0;
  private botStepsInWindow = 0;
  // Navigation grid for the loaded map and the queue of bot path requests (one search runs at a time).
  private nav: NavGrid | null = null;
  private navQueue: BotActor[] = [];
  private navActive: { bot: BotActor; search: PathSearch; goal: THREE.Vector3 } | null = null;
  // Dev overlays: F9 grid + bot paths, F10 path from the player to the aim point.
  private navDebugGroup: THREE.Group | null = null;
  private navDebugMode: 0 | 1 = 0;
  private hitboxDebug: THREE.LineSegments | null = null;
  private navProbeLine: THREE.Line | null = null;
  private botLodTimer = 0;
  // F8 performance overlay
  private perfOverlay: HTMLDivElement | null = null;
  private perfFrameMs = 16.7;
  /** Slow-frame-rate detector behind the "lower the quality?" suggestion. */
  private slowSec = 0;
  private slowFrames = 0;
  private slowWindow = 0;
  private qualityHint: GraphicsQuality | null = null;
  private qualityHintFps = 0;
  /** The player said no: don't ask again this session. */
  private qualityHintDismissed = false;
  private perfAccum = 0;
  private onStructureSurface = false;

  // Weapon & Recoil State
  private selectedPrimaryId: PrimaryWeaponId = 'carbine';
  /** Primary for the next deploy (respawn or elimination round); chosen while down or from the pause menu. */
  private nextPrimaryId: PrimaryWeaponId = 'carbine';
  private activeWeaponId: WeaponId = 'carbine';
  /** Variable-power scope on the DMR: index into SCOPE_ZOOMS (mouse wheel while playing). */
  private scopeZoomIndex = 0;
  private weapons: Record<WeaponId, WeaponRuntimeState> = this.createInitialWeapons();
  private reloading = false;
  private reloadTimer = 0;
  private reloadDuration = 1.75;
  private reloadStage = 0;
  /** Rounds left in the magazine being swapped out (dropped with it). */
  private reloadDiscard = 0;
  private shotgunReloadTotalShells = 0;
  private shotgunReloadLoadedCount = 0;
  private fireCooldown = 0;
  /** Sim time of the player's last shot: a muzzle flash gives a concealed player away to the bots. */
  private playerLastShotAt = -99;
  private adsActive = false;
  private adsBlend = 0;
  /** Sprint state from the last movement update, and the weapon-raise time left after a sprint. */
  private playerSprinting = false;
  private sprintRecoveryTimer = 0;
  private sprintPoseBlend = 0;
  /** A trigger press made while the weapon was still coming up; fired once it is ready. */
  private bufferedShotTimer = 0;
  private wallTuckBlend = 0;
  private recoilKickZ = 0;
  private recoilPitchOffset = 0;
  private recoilYawOffset = 0;
  private muzzleFlashTimer = 0;
  private walkBobPhase = 0;

  // Feedback State
  private hitMarker: 'none' | 'hit' | 'kill' | 'headshot' = 'none';
  private hitMarkerTimer = 0;
  private damageFlash = 0;
  private damageDirDeg: number | null = null;
  private playerDying = false;
  private playerDeathTimer = 0;
  private playerDeathDuration = 1.65;
  private playerDeathOutcome: 'defeat' | 'respawn' | 'spectate' = 'defeat';
  private playerDeathRollSign = 1;
  private playerDeathStartEyeY = 1.66;
  private playerDeathStartPitch = 0;
  private kills = 0;
  private deaths = 0;
  private elapsedSec = 0;
  private countdownTimer = 0;
  private lastCountdownBeep = 0;
  private goBannerTimer = 0;
  private killFeed: KillFeedEntry[] = [];
  private nextKillFeedId = 1;
  private hudEmitAccum = 0;

  // Input State
  private keys: Record<string, boolean> = {};
  private mouseDownLeft = false;
  private shotQueued = false;

  // Dynamic Entities & Projectiles
  private bots: BotActor[] = [];
  private projectiles: Projectile[] = [];
  private projectilePool: Projectile[] = [];
  private sparks: SparkBurst[] = [];
  private sparkPool: SparkBurst[] = [];
  private bloodBursts: BloodBurst[] = [];
  private bloodBurstPool: BloodBurst[] = [];
  private bloodPools: BloodPool[] = [];
  private bloodPoolPool: BloodPool[] = [];
  private thrownGrenades: ThrownGrenade[] = [];
  private smokeClouds: SmokeCloud[] = [];
  private explosionFlashes: ExplosionFlash[] = [];
  private supplyCrates: SupplyCrate[] = [];
  private modeGroup = new THREE.Group();
  private needsStaticRender = true;

  // Mode-specific State
  // Elimination (mode 'annihilation'): rounds without respawn
  private elimTeamSize = 6;
  private elimRound = 1;
  private elimScore: Record<Side, number> = { ally: 0, enemy: 0 };
  private elimHistory: Array<'win' | 'loss' | 'draw'> = [];
  private elimRoundTimeLeft = 180;
  private elimRoundOver = false;
  private elimBannerTimer = 0;
  private elimBanner: 'win' | 'loss' | 'draw' | null = null;
  private elimRadarTimer = 0;
  private elimRadarShowTimer = 0;
  /** Spawn anchors of the two sides (A = the map's player spawn, B = the far side); teams swap each round. */
  private elimAnchors: { A: THREE.Vector3; B: THREE.Vector3 } | null = null;
  /** Where each team heads when it has no contact: the other team's spawn area. */
  private elimFocus: Record<Side, THREE.Vector3> = { ally: new THREE.Vector3(), enemy: new THREE.Vector3() };
  private elimWaypoints: THREE.Vector3[] = [];
  private elimNames = new Map<string, string>();
  /** Nodes of the nav grid connected to the player spawn (spawn points are only chosen from these). */
  private navReach: Uint8Array | null = null;
  /** Per-frame cache of hit parts by actor id ('player' for the player). */
  private hitboxCache = new Map<string, { frame: number; boxes: Hitbox[] }>();
  private hitFrame = 0;
  /** Player chest plate and limb wounds (0 none, 1 fresh, 0.5 bandaged). */
  private armor: number = GAME_TUNING.damage.armorDurability;
  private playerWounds = { legWound: 0, armWound: 0 };
  /** Searching a fallen soldier for ammunition: which body, time left, and where the search started. */
  private looting: { kind: 'body' | 'crate' | 'flag' | 'aid'; id: string; timer: number; total: number; x: number; z: number } | null = null;
  /** Sideways camera lean actually applied this frame (m, + = right), after wall clamping. */
  private appliedLean = 0;
  /** Bots by id, rebuilt at the start of every bot update. */
  private botById = new Map<string, BotActor>();
  // Player out for the rest of the round, watching a living teammate
  private playerEliminated = false;
  private spectateTargetId: string | null = null;
  private spectateSwitchTimer = 0;
  private spectateYaw = 0;
  private spectatePitch = 0;
  private fastForward = false;
  // Effective play bounds (a mode may shrink the map's own bounds)
  private playRadius = 142;
  private boundsShape: 'circle' | 'square' = 'circle';

  // ───── Capture the Flag (rules in ctf.ts) ─────
  private ctfFlags: CtfFlag[] = [];
  private ctfFlagMeshes = new Map<string, FlagEntity>();
  /** Each team's base: spawn area, goal, and the no-entry area for the other team. */
  private ctfBases: { ally: THREE.Vector3; enemy: THREE.Vector3 } | null = null;
  private ctfSpawnSpots: { ally: THREE.Vector3[]; enemy: THREE.Vector3[] } = { ally: [], enemy: [] };
  /** Nav nodes both teams can walk to (where a dropped flag may lie). */
  private ctfReach: Uint8Array | null = null;
  private ctfTimeLeft = Infinity;
  /** Bots kneeling to take a flag. */
  private ctfBotPick = new Map<string, { flagId: string; timer: number; x: number; z: number }>();
  private ctfZoneWarnTimer = 0;
  /** Seconds of spawn protection left ('player' or a bot id); firing ends it. */
  private spawnProtect = new Map<string, number>();

  private domZones: ZoneEntity[] = [];
  private domAllyScore = 0;
  private domEnemyScore = 0;
  private readonly domTargetScore = 250;

  private intelNodes: IntelNode[] = [];
  private extractZoneMesh: THREE.Group | null = null;
  private extractPos = new THREE.Vector3(14, 0, -48);
  private extractProgressSec = 0;
  private readonly extractRequiredSec = 15;
  private extractWaveTimer = 0;

  private defenseCore: DefenseCoreEntity | null = null;
  private defenseWave = 1;
  private readonly defenseTotalWaves = 4;
  private defenseTotalWaveEnemies = 7;
  private defenseCoreHp = 600;
  private readonly defenseCoreMaxHp = 600;
  private defenseCoreHitTimer = 0;

  private foxhuntExtractPos = new THREE.Vector3();
  private foxhuntProgressSec = 0;
  private readonly foxhuntRequiredSec = 5;
  private foxhuntRadarTimer = 18;
  private foxhuntHuntedTimer = 0;
  private foxhuntReinforceTimer = 0;

  private tdmAllyScore = 0;
  /** Online match state (null in single player). See the "Multiplayer" section. */
  private net: NetMatch | null = null;
  /** Online client, team deathmatch: when the host is expected to bring us back (ms clock), for the HUD. */
  private netRespawnAt = 0;
  private tdmEnemyScore = 0;
  private readonly tdmTargetScore = 40;

  private ffaScores = new Map<string, number>();
  private readonly ffaTargetScore = 25;
  private ffaLeaderMilestone = 0;

  private sharedTracerGeo = new THREE.BoxGeometry(0.035, 0.035, 0.95);
  private sharedAllyTracerMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  private sharedEnemyTracerMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  private sharedBloodPoolGeo = new THREE.CircleGeometry(1, 16);
  private sharedBloodPoolMat = new THREE.MeshBasicMaterial({
    color: 0x470505,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  private sharedFragGeo = new THREE.SphereGeometry(0.068, 10, 8);
  private sharedFragMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d36,
    roughness: 0.55,
    metalness: 0.45,
  });
  private sharedSmokeCanGeo = new THREE.CylinderGeometry(0.048, 0.048, 0.145, 10);
  private sharedSmokeCanMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.45,
    metalness: 0.55,
  });
  private sharedSmokePuffGeo = new THREE.IcosahedronGeometry(1.0, 1);
  private sharedBlastSphereGeo = new THREE.SphereGeometry(1, 14, 10);

  constructor(container: HTMLElement, onHudUpdate: (hud: HudState) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.sharedBloodPoolGeo.rotateX(-Math.PI / 2);
    this.initThree();
    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private initThree(): void {
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.03;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ab0c2);
    this.scene.fog = new THREE.FogExp2(0x9ab0c2, 0.0044);

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.06, 4200);
    this.scene.add(this.camera);

    // Environment reflection for PBR metals and painted surfaces
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Three-point Tactical Daylight Rig
    this.hemiLight = new THREE.HemisphereLight(0xcfe4f7, 0x4b563c, 0.82);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff0d4, 1.9);
    this.keyLight.position.set(78, 115, 68);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    // Bots and static scenery cast their shadows from shadow-only meshes on their own layer.
    this.keyLight.shadow.camera.layers.enable(SHADOW_ONLY_LAYER);
    this.keyLight.shadow.camera.near = 5;
    this.keyLight.shadow.camera.far = 300;
    this.keyLight.shadow.camera.left = -140;
    this.keyLight.shadow.camera.right = 140;
    this.keyLight.shadow.camera.top = 140;
    this.keyLight.shadow.camera.bottom = -140;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x8ab4d9, 0.40);
    this.rimLight.position.set(-48, 30, -40);
    this.scene.add(this.rimLight);

    // Sky Dome
    this.skyDome = createTacticalSkyDome();
    this.scene.add(this.skyDome);

    // Palette & World Map
    this.palette = createWireframePalette(this.renderer.capabilities.getMaxAnisotropy());
    registerPaletteContext(this.palette);
    this.applyQualitySettings();
    this.loadMap('valley');

    // First-Person Viewmodel & Tactical Arms attached to camera
    this.viewmodel = createWeaponViewmodels(this.palette);
    this.camera.add(this.viewmodel.root);
    this.camera.add(this.viewmodel.armsRoot);
    this.viewmodel.root.visible = false;
    this.viewmodel.armsRoot.visible = false;

    this.scene.add(this.modeGroup);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('wheel', this.handleWheel, { passive: false });
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('contextmenu', this.handleContextMenu);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private handleContextMenu = (e: MouseEvent): void => {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.qualityPixelRatio(h));
    this.renderer.setSize(w, h);
    this.needsStaticRender = true;
  };

  private handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    if (!this.pointerLocked && this.phase === 'playing') {
      this.phase = 'paused';
      this.keys = {};
      this.mouseDownLeft = false;
      this.adsActive = false;
      this.needsStaticRender = true;
      this.emitHud();
    } else {
      this.emitHud();
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.phase !== 'playing' || !this.pointerLocked) return;
    e.preventDefault();
    if (this.activeWeaponId !== 'dmr' || e.deltaY === 0) return;
    const next = THREE.MathUtils.clamp(this.scopeZoomIndex + (e.deltaY < 0 ? 1 : -1), 0, SCOPE_ZOOMS.length - 1);
    if (next !== this.scopeZoomIndex) {
      this.scopeZoomIndex = next;
      this.audio.playReloadStep('in');
      this.emitHud();
    }
  };

  /** ADS field of view for the active weapon: the DMR's from its scope power, others from the spec. */
  private adsFovFor(id: WeaponId): number {
    if (id !== 'dmr') return WEAPON_SPECS[id].adsFov;
    const mag = SCOPE_ZOOMS[this.scopeZoomIndex];
    return THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(72 / 2)) / mag));
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || !this.pointerLocked || this.playerDown) return;
    // ADS slows the turn rate; through the DMR scope the slowdown follows the magnification
    const adsSensFactor = this.adsActive
      ? this.activeWeaponId === 'dmr'
        ? 0.58 * (SCOPE_ZOOMS[0] / SCOPE_ZOOMS[this.scopeZoomIndex])
        : 0.58
      : 1.0;
    const sens = 0.0021 * this.settings.sensitivity * adsSensFactor;
    this.playerYaw -= e.movementX * sens;
    this.playerPitch = THREE.MathUtils.clamp(
      this.playerPitch - e.movementY * sens,
      -1.44,
      1.44
    );
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (this.phase !== 'playing' || this.playerDying) return;
    if (!this.pointerLocked) {
      this.requestPointerLock();
      return;
    }
    if (this.playerEliminated) {
      // Spectating: left / right click watches the next / previous living teammate.
      if (e.button === 0) this.cycleSpectate(1);
      else if (e.button === 2) this.cycleSpectate(-1);
      return;
    }
    this.audio.init();
    if (this.countdownTimer > 0) return;
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.shotQueued = true;
    } else if (e.button === 2) {
      this.adsActive = true;
    }
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseDownLeft = false;
    } else if (e.button === 2) {
      this.adsActive = false;
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    // Down or spectating: 1–5 pick the primary for the next deploy
    if (this.phase === 'playing' && (this.playerDying || this.playerEliminated) && !e.repeat) {
      const k = LOADOUT_KEYS.indexOf(e.code);
      if (k >= 0 && k < PRIMARY_WEAPON_CATALOG.length) {
        this.setNextPrimary(PRIMARY_WEAPON_CATALOG[k].id);
        return;
      }
    }
    if (this.phase !== 'playing' || this.playerDying) return;
    const code = e.code;
    if (this.playerEliminated) {
      if (code === 'Tab' || code === 'Space') e.preventDefault();
      if (e.repeat) return;
      if (code === 'KeyE') this.cycleSpectate(1);
      else if (code === 'KeyQ') this.cycleSpectate(-1);
      else if (code === 'Tab' && GAME_TUNING.elimination.spectateFastForward && this.spectateTargetId && !this.net) {
        this.fastForward = !this.fastForward;
        this.emitHud();
      } else if (code === 'F8') {
        e.preventDefault();
        this.togglePerfOverlay();
      } else if (code === 'F7' && import.meta.env.DEV) {
        e.preventDefault();
        this.toggleHitboxDebug();
      }
      return;
    }

    // Prevent scrolling or browser defaults for Space/Ctrl/Tab
    if (['Space', 'ControlLeft', 'Tab'].includes(code)) {
      e.preventDefault();
    }

    if (!this.keys[code]) {
      this.keys[code] = true;

      // Crouch toggle (C or Left Ctrl)
      if (code === 'KeyC' || code === 'ControlLeft') {
        if (this.stance === 'crouch') {
          if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.80, this.worldMap.colliders)) {
            this.stance = 'stand';
          }
        } else {
          if (this.stance === 'prone') {
            if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.18, this.worldMap.colliders)) {
              this.stance = 'crouch';
            }
          } else {
            this.stance = 'crouch';
          }
        }
      }

      // Prone toggle (Z or X)
      if (code === 'KeyZ' || code === 'KeyX') {
        if (this.stance === 'prone') {
          if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.80, this.worldMap.colliders)) {
            this.stance = 'stand';
          } else if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.18, this.worldMap.colliders)) {
            this.stance = 'crouch';
          }
        } else {
          this.stance = 'prone';
        }
      }

      // Vault / Mantle / Tactical Low Jump (Space)
      if (code === 'Space') {
        if (this.stance === 'prone') {
          if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.80, this.worldMap.colliders)) {
            this.stance = 'stand';
          } else if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.18, this.worldMap.colliders)) {
            this.stance = 'crouch';
          }
        } else if (this.countdownTimer <= 0 && !this.vaultState) {
          const dirX = -Math.sin(this.playerYaw);
          const dirZ = -Math.cos(this.playerYaw);
          const vault: VaultCandidate | null =
            this.grounded || this.playerVel.y > -3.2
              ? findVaultCandidate(
                  this.mapId,
                  this.playerPos,
                  dirX,
                  dirZ,
                  this.worldMap.colliders,
                  this.worldMap.walkables,
                  this.playRadius,
                  this.boundsShape
                )
              : null;

          if (vault && this.stamina >= 16) {
            this.vaultState = {
              kind: vault.kind,
              startPos: this.playerPos.clone(),
              crestPos: vault.crestPos,
              endPos: vault.endPos,
              elapsed: 0,
              duration: vault.duration,
              requiresCrouch: vault.requiresCrouch,
              dirX,
              dirZ,
            };
            this.stance = 'stand';
            this.stamina = Math.max(0, this.stamina - 16);
            this.staminaRegenDelay = 0.65;
            this.jumpCooldown = 0.55;
            this.adsActive = false;
            this.bandaging = false;
            this.playerVel.set(0, 0, 0);
            this.grounded = true;
            this.fallPeakY = vault.crestPos.y;
            this.audio.playVault(vault.kind);
          } else if (this.stance === 'crouch') {
            if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.80, this.worldMap.colliders)) {
              this.stance = 'stand';
            }
          } else if (this.grounded && this.jumpCooldown <= 0 && this.stamina >= 24) {
            // Realistic low tactical hop (heavy stamina cost + cooldown prevents bunny-hopping)
            this.playerVel.y = 3.9;
            this.grounded = false;
            this.stamina = Math.max(0, this.stamina - 24);
            this.staminaRegenDelay = 0.70;
            this.jumpCooldown = 0.85;
            this.playerFootstep('stand');
          }
        }
      }

      // Reload (R)
      if (code === 'F8') {
        e.preventDefault();
        this.togglePerfOverlay();
        return;
      }
      if (import.meta.env.DEV && (code === 'F7' || code === 'F9' || code === 'F10')) {
        e.preventDefault();
        if (code === 'F7') this.toggleHitboxDebug();
        else if (code === 'F9') this.toggleNavDebug();
        else this.probeNavPath();
        return;
      }
      if (code === 'KeyR') {
        this.startReload();
      }

      // Fire mode toggle (B)
      if (code === 'KeyB') {
        const w = this.weapons[this.activeWeaponId];
        if (WEAPON_SPECS[this.activeWeaponId].supportsAuto) {
          w.fireMode = w.fireMode === 'auto' ? 'semi' : 'auto';
          this.audio.playDryFire();
        }
      }

      // Weapon Switch (1 / 2)
      if (code === 'Digit1') this.switchWeapon(this.selectedPrimaryId);
      if (code === 'Digit2') this.switchWeapon('pistol');

      // Bandage / Heal (H or 4)
      if (code === 'KeyH' || code === 'Digit4') {
        this.startBandage();
      }

      // Throw Frag Grenade (G) / Smoke Grenade (T)
      if (code === 'KeyG' && this.countdownTimer <= 0) {
        this.throwGrenade('frag');
      }
      if (code === 'KeyT' && this.countdownTimer <= 0) {
        this.throwGrenade('smoke');
      }

      // Interact (F) — Supply crate or Intel
      if (code === 'KeyF') {
        this.tryInteract();
      }
    }

    // Lean Q / E (hold)
    this.leanTarget = (this.keys['KeyE'] ? 1 : 0) - (this.keys['KeyQ'] ? 1 : 0);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys[e.code] = false;
    this.leanTarget = (this.keys['KeyE'] ? 1 : 0) - (this.keys['KeyQ'] ? 1 : 0);
  };

  /** Modes where the primary can be changed between lives or rounds. */
  private loadoutChangeAllowed(): boolean {
    return this.mode === 'annihilation' || this.mode === 'tdm' || this.mode === 'domination' || this.mode === 'ctf' || this.mode === 'ffa';
  }

  /** Choose the primary for the next deploy (respawn, or the next elimination round). */
  public setNextPrimary(id: PrimaryWeaponId): boolean {
    if (!this.loadoutChangeAllowed() || !WEAPON_SPECS[id]) return false;
    if (this.nextPrimaryId !== id) {
      this.nextPrimaryId = id;
      this.audio.playDryFire();
    }
    this.emitHud();
    return true;
  }

  public requestPointerLock(): void {
    try {
      // rejected without a recent click (a guest when the host starts): the HUD then asks for one
      const p = this.renderer.domElement.requestPointerLock() as Promise<void> | undefined;
      p?.catch(() => {});
    } catch {
      // Ignore pointer lock rejection in automated browsers
    }
  }

  private applyQualitySettings(): void {
    if (!this.renderer) return;
    const q = this.settings.quality;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.qualityPixelRatio(h));
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.imageRendering = q !== 'high' ? 'pixelated' : '';

    if (!this.isSoftwareGl && this.keyLight) {
      const targetShadow = GAME_TUNING.render.shadowMapByQuality[q];
      // no shadows at all on 'low': the light stops casting (materials recompile without shadow lookups)
      this.keyLight.castShadow = targetShadow > 0;
      if (targetShadow > 0 && this.currentShadowSize !== targetShadow) {
        this.currentShadowSize = targetShadow;
        this.keyLight.shadow.mapSize.set(targetShadow, targetShadow);
        if (this.keyLight.shadow.map) {
          this.keyLight.shadow.map.dispose();
          this.keyLight.shadow.map = null;
        }
      }
    }
  }

  /** Pixel ratio that gives the quality's fixed internal height (GAME_TUNING.render.linesByQuality). */
  private qualityPixelRatio(cssHeight: number): number {
    const lines = GAME_TUNING.render.linesByQuality[this.settings.quality];
    return lines / Math.max(1, cssHeight);
  }

  /** Supply crates in play: none when the item setting is OFF. */
  private get activeCrates(): SupplyCrate[] {
    return this.settings.supplyCrates ? this.supplyCrates : [];
  }

  private applySupplyCrateSetting(): void {
    for (const c of this.supplyCrates) c.group.visible = this.settings.supplyCrates;
  }

  public updateSettings(partial: Partial<GameSettings>): void {
    const qualityChanged = partial.quality !== undefined && partial.quality !== this.settings.quality;
    this.settings = { ...this.settings, ...partial };
    this.applySupplyCrateSetting();
    this.audio.setVolume(this.settings.volume);
    if (qualityChanged) {
      this.applyQualitySettings();
      if (this.settings.quality === 'high') this.disposeVintage();
      this.qualityHint = null;
      this.slowSec = 0;
    }
    this.needsStaticRender = true;
    if (this.phase === 'playing') {
      this.emitHud();
    }
  }

  private loadMap(mapId: MapId): void {
    this.mapId = mapId;
    if (this.worldMap) {
      this.scene.remove(this.worldMap.group);
      this.worldMap.dispose();
    }
    for (const c of this.supplyCrates) {
      this.scene.remove(c.group);
    }
    this.supplyCrates = [];

    const atmo = getMapAtmosphere(mapId);
    if (this.skyDome) {
      updateTacticalSkyDome(this.skyDome, atmo);
    }
    (this.scene.background as THREE.Color).setHex(atmo.fogColor);
    this.scene.fog = new THREE.FogExp2(atmo.fogColor, atmo.fogDensity);
    if (this.hemiLight) {
      this.hemiLight.color.setHex(atmo.hemiSky);
      this.hemiLight.groundColor.setHex(atmo.hemiGround);
      this.hemiLight.intensity = atmo.hemiIntensity;
    }
    if (this.keyLight) {
      this.keyLight.color.setHex(atmo.keyColor);
      this.keyLight.intensity = atmo.keyIntensity;
      this.keyLight.position.copy(atmo.keyPosition);
      const shadowHalf = mapId === 'jungle' ? 205 : 140;
      this.keyLight.shadow.camera.left = -shadowHalf;
      this.keyLight.shadow.camera.right = shadowHalf;
      this.keyLight.shadow.camera.top = shadowHalf;
      this.keyLight.shadow.camera.bottom = -shadowHalf;
      this.keyLight.shadow.camera.far = mapId === 'jungle' ? 460 : 300;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    }
    if (this.rimLight) {
      this.rimLight.color.setHex(atmo.rimColor);
      this.rimLight.intensity = atmo.rimIntensity;
    }
    this.renderer.toneMappingExposure = atmo.exposure;

    this.worldMap = buildWorldMap(this.palette, mapId);
    this.scene.add(this.worldMap.group);
    this.playRadius = this.worldMap.playRadius;
    this.boundsShape = this.worldMap.boundsShape;
    this.nav = buildNavGrid(this.worldMap);
    this.navReach = null;
    this.navQueue = [];
    this.navActive = null;
    this.clearNavDebug();
    if (import.meta.env.DEV) {
      console.info(`[nav:${mapId}] ${this.nav.nodeCount} nodes in ${this.nav.buildMs.toFixed(0)}ms`);
      const issues = checkUnderFloorSnap(this.worldMap);
      if (issues.length > 0) {
        console.warn(`[map:${mapId}] ${issues.length} under-floor snap-through point(s)`, issues.slice(0, 20));
      } else {
        console.info(`[map:${mapId}] under-floor snap check passed`);
      }
    }

    for (const sp of this.worldMap.supplyPoints) {
      const crate = createSupplyCrate(sp.id, new THREE.Vector3(sp.x, sp.y, sp.z), this.palette);
      this.scene.add(crate.group);
      this.supplyCrates.push(crate);
    }
    this.applySupplyCrateSetting();
  }

  public previewMap(mapId: MapId): void {
    if (this.mapId === mapId) return;
    this.loadMap(mapId);
    this.emitHud();
  }

  private createInitialWeapons(): Record<WeaponId, WeaponRuntimeState> {
    return {
      carbine: { id: 'carbine', mag: WEAPON_SPECS.carbine.magSize, reserve: WEAPON_SPECS.carbine.reserveMax, fireMode: WEAPON_SPECS.carbine.defaultFireMode },
      smg: { id: 'smg', mag: WEAPON_SPECS.smg.magSize, reserve: WEAPON_SPECS.smg.reserveMax, fireMode: WEAPON_SPECS.smg.defaultFireMode },
      dmr: { id: 'dmr', mag: WEAPON_SPECS.dmr.magSize, reserve: WEAPON_SPECS.dmr.reserveMax, fireMode: WEAPON_SPECS.dmr.defaultFireMode },
      shotgun: { id: 'shotgun', mag: WEAPON_SPECS.shotgun.magSize, reserve: WEAPON_SPECS.shotgun.reserveMax, fireMode: WEAPON_SPECS.shotgun.defaultFireMode },
      lmg: { id: 'lmg', mag: WEAPON_SPECS.lmg.magSize, reserve: WEAPON_SPECS.lmg.reserveMax, fireMode: WEAPON_SPECS.lmg.defaultFireMode },
      pistol: { id: 'pistol', mag: WEAPON_SPECS.pistol.magSize, reserve: WEAPON_SPECS.pistol.reserveMax, fireMode: WEAPON_SPECS.pistol.defaultFireMode },
    };
  }

  public startGame(
    mode: GameMode,
    mapId: MapId = this.mapId,
    primaryId: PrimaryWeaponId = this.selectedPrimaryId
  ): void {
    this.audio.init();
    this.mode = mode;
    this.clearDynamicEntities();
    if (this.mapId !== mapId) {
      this.loadMap(mapId);
    }
    this.playRadius = this.worldMap.playRadius;
    this.boundsShape = this.worldMap.boundsShape;

    this.selectedPrimaryId = primaryId;
    this.nextPrimaryId = primaryId;
    this.kills = 0;
    this.deaths = 0;
    this.elapsedSec = 0;
    // poses are stamped with elapsedSec: ones from an earlier match would be taken for the past of this one
    this.netHistory.clear();
    this.playerLastShotAt = -99;
    this.killFeed = [];
    this.resetPlayerForDeploy();
    this.keys = {};

    if (mode === 'annihilation') {
      this.startEliminationMatch();
    } else {
      // Reset Supply Crates
      for (const c of this.supplyCrates) {
        c.cooldown = 0;
        c.icon.visible = true;
      }
      this.applySupplyCrateSetting();
      this.setupModeEntities(mode);
      this.fallPeakY = this.playerPos.y;
      this.countdownTimer = 3.0;
      this.lastCountdownBeep = 3;
      this.goBannerTimer = 0;
    }
    this.syncCountdownCamera(0);
    this.phase = 'playing';
    this.audio.playCountdownBeep(false);
    this.requestPointerLock();
    this.emitHud();
  }

  /** Full health, ammo, grenades and a neutral stance; used at deploy and at every elimination round. */
  private resetPlayerForDeploy(): void {
    this.selectedPrimaryId = this.nextPrimaryId; // a full kit: the weapons are rebuilt below
    this.hp = 100;
    this.looting = null;
    this.armor = GAME_TUNING.damage.armorDurability;
    this.playerWounds = { legWound: 0, armWound: 0 };
    this.stamina = 100;
    this.bleeding = false;
    this.bleedTickTimer = 0;
    this.bandaging = false;
    this.bandageTimer = 0;
    this.bandages = 3;
    this.fragGrenades = 2;
    this.smokeGrenades = 2;
    this.grenadeThrowCooldown = 0;
    this.stance = 'stand';
    this.currentEyeHeight = 1.66;
    this.playerVel.set(0, 0, 0);
    this.grounded = true;
    this.jumpCooldown = 0;
    this.landingSlowTimer = 0;
    this.staminaRegenDelay = 0;
    this.landingDip = 0;
    this.vaultState = null;
    this.leanTarget = 0;
    this.currentLean = 0;
    this.adsActive = false;
    this.adsBlend = 0;
    this.playerSprinting = false;
    this.sprintRecoveryTimer = 0;
    this.sprintPoseBlend = 0;
    this.bufferedShotTimer = 0;
    this.wallTuckBlend = 0;
    this.recoilKickZ = 0;
    this.recoilPitchOffset = 0;
    this.recoilYawOffset = 0;
    this.mouseDownLeft = false;
    this.shotQueued = false;
    this.damageFlash = 0;
    this.damageDirDeg = null;
    this.hitMarker = 'none';
    this.hitMarkerTimer = 0;
    this.playerDying = false;
    this.playerDeathTimer = 0;
    this.playerEliminated = false;
    this.spectateTargetId = null;
    this.fastForward = false;
    this.reloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;
    this.activeWeaponId = this.selectedPrimaryId;
    this.weapons = this.createInitialWeapons();
    (Object.keys(this.viewmodel.groups) as WeaponId[]).forEach((wid) => {
      this.viewmodel.groups[wid].visible = wid === this.selectedPrimaryId;
    });
    this.viewmodel.root.visible = true;
    this.viewmodel.armsRoot.visible = true;
  }

  private syncCountdownCamera(dt: number): void {
    this.camera.position.set(
      this.playerPos.x,
      this.playerPos.y + this.currentEyeHeight,
      this.playerPos.z
    );
    _euler.set(
      THREE.MathUtils.clamp(this.playerPitch, -1.45, 1.45),
      this.playerYaw,
      0,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);
    if (this.camera.fov !== 72) {
      this.camera.fov = 72;
      this.camera.updateProjectionMatrix();
    }
    const spec = WEAPON_SPECS[this.activeWeaponId];
    const t = performance.now() * 0.001;
    const breathX = Math.cos(t * 1.6) * 0.004;
    const breathY = Math.sin(t * 2.2) * 0.004;
    this.viewmodel.root.position.set(
      spec.hipOffset.x + breathX,
      spec.hipOffset.y + breathY,
      spec.hipOffset.z
    );
    this.viewmodel.root.rotation.set(breathY * 1.5, breathX * 1.5, 0);
    this.viewmodel.updateArms(this.activeWeaponId, 0, false, 0);
    void dt;
  }

  public resumeGame(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.needsStaticRender = true;
      this.requestPointerLock();
      this.emitHud();
    }
  }

  public returnToMenu(): void {
    this.phase = 'menu';
    this.fastForward = false;
    this.playerEliminated = false;
    this.spectateTargetId = null;
    this.needsStaticRender = true;
    this.viewmodel.root.visible = false;
    this.viewmodel.armsRoot.visible = false;
    this.clearDynamicEntities();
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.emitHud();
  }

  private clearDynamicEntities(): void {
    for (const b of this.bots) {
      releaseBotActor(b);
    }
    this.bots = [];
    this.navQueue = [];
    this.navActive = null;

    for (const p of this.projectiles) {
      p.mesh.visible = false;
      this.projectilePool.push(p);
    }
    this.projectiles.length = 0;

    for (const s of this.sparks) {
      s.points.visible = false;
      this.sparkPool.push(s);
    }
    this.sparks.length = 0;

    for (const bb of this.bloodBursts) {
      bb.points.visible = false;
      this.bloodBurstPool.push(bb);
    }
    this.bloodBursts.length = 0;

    for (const bp of this.bloodPools) {
      bp.mesh.visible = false;
      this.bloodPoolPool.push(bp);
    }
    this.bloodPools.length = 0;

    for (const g of this.thrownGrenades) {
      this.scene.remove(g.mesh);
    }
    this.thrownGrenades.length = 0;

    for (const sc of this.smokeClouds) {
      this.scene.remove(sc.group);
      for (const puff of sc.puffs) {
        puff.mat.dispose();
      }
    }
    this.smokeClouds.length = 0;

    for (const ef of this.explosionFlashes) {
      this.scene.remove(ef.mesh);
      this.scene.remove(ef.light);
      ef.mat.dispose();
    }
    this.explosionFlashes.length = 0;

    while (this.modeGroup.children.length > 0) {
      this.modeGroup.remove(this.modeGroup.children[0]);
    }
    this.ctfFlags = [];
    this.ctfFlagMeshes.clear();
    this.ctfBases = null;
    this.ctfBotPick.clear();
    this.spawnProtect.clear();
    this.domZones = [];
    this.intelNodes = [];
    this.extractZoneMesh = null;
    this.defenseCore = null;
    this.ffaScores.clear();
    this.ffaLeaderMilestone = 0;
    this.botTeamFragCooldown = { ally: 3.5, enemy: 4.5 };
    this.botTeamSmokeCooldown = { ally: 4.0, enemy: 5.0 };
  }

  private setupModeEntities(mode: GameMode): void {
    const a = this.worldMap.anchors;

    if (mode === 'ctf') {
      this.setupCtf();
    } else if (mode === 'domination') {
      this.playerPos.copy(a.playerSpawnDefault);
      this.playerYaw = a.playerYawDefault;
      this.playerPitch = 0;
      this.domAllyScore = 0;
      this.domEnemyScore = 0;

      this.domZones = a.domZones.map((z) => createDominationZone(z.id, z.label, z.pos, z.radius));
      this.domZones.forEach((z) => this.modeGroup.add(z.group));

      if (this.net?.role === 'host') {
        this.netSpawnTeams(a.allyBotSpawns, a.enemyBotSpawns, 'dom');
      } else {
        a.allyBotSpawns.forEach((sp, i) => {
          this.spawnBot(`ally-${i}`, 'ally', sp.clone());
        });
        this.selectSafeEnemySpawns(a.enemyBotSpawns, this.playerPos, 8).forEach((sp, i) => {
          this.spawnBot(`enemy-${i}`, 'enemy', sp.clone());
        });
      }
    } else if (mode === 'extraction') {
      this.playerPos.copy(a.extractStartPos);
      this.playerYaw = 0;
      this.playerPitch = 0;
      this.extractProgressSec = 0;
      this.extractWaveTimer = 0;

      this.intelNodes = a.extractIntelPositions.map((pos, idx) =>
        createIntelNode(`intel-${idx}`, pos)
      );
      this.intelNodes.forEach((n) => this.modeGroup.add(n.group));

      this.extractPos.copy(a.extractHelipadPos);
      const padGroup = new THREE.Group();
      padGroup.position.copy(this.extractPos);
      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(4.2, 4.5, 48),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.y = 0.1;
      padGroup.add(padRing);
      const padH = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.5, 22, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthWrite: false })
      );
      padH.position.y = 11;
      padH.visible = false;
      padH.name = 'extractBeam';
      padGroup.add(padH);
      this.modeGroup.add(padGroup);
      this.extractZoneMesh = padGroup;

      this.selectSafeEnemySpawns(a.enemyBotSpawns, this.playerPos, a.enemyBotSpawns.length).forEach((sp, idx) => {
        this.spawnBot(`guard-${idx}`, 'enemy', sp.clone());
      });
    } else if (mode === 'defense') {
      if (this.mapId === 'tower') {
        this.playerPos.set(0, 4 * 3.8, 15.5);
        this.playerYaw = 0;
      } else if (this.mapId === 'complex') {
        this.playerPos.set(0, 4.0, 18.9);
        this.playerYaw = 0;
      } else {
        this.playerPos.copy(a.playerSpawnDefault);
        this.playerYaw = a.playerYawDefault;
      }
      this.playerPitch = 0;
      this.defenseWave = 1;
      this.defenseCoreHp = this.defenseCoreMaxHp;
      this.defenseCoreHitTimer = 0;

      const core = createDefenseCore(a.defenseCorePos);
      this.modeGroup.add(core.group);
      this.defenseCore = core;

      a.allyBotSpawns.slice(0, 2).forEach((sp, i) => {
        const spawnAt =
          this.mapId === 'tower'
            ? new THREE.Vector3(i === 0 ? -14 : 14, 4 * 3.8, 0)
            : this.mapId === 'complex'
              ? new THREE.Vector3(i === 0 ? -24 : 24, 4.0, 0)
              : sp.clone();
        const ally = this.spawnBot(`def-ally-${i}`, 'ally', spawnAt);
        ally.maxHp = 130;
        ally.hp = 130;
      });
      this.spawnDefenseWaveBots(7);
    } else if (mode === 'foxhunt') {
      this.playerPos.copy(a.foxhuntStartPos);
      this.playerYaw = a.foxhuntStartYaw;
      this.playerPitch = 0;
      this.foxhuntProgressSec = 0;
      this.foxhuntRadarTimer = 18;
      this.foxhuntHuntedTimer = 0;
      this.foxhuntReinforceTimer = 0;

      this.foxhuntExtractPos.copy(a.foxhuntExtractPos);
      const exGroup = new THREE.Group();
      exGroup.position.copy(this.foxhuntExtractPos);
      const exRing = new THREE.Mesh(
        new THREE.RingGeometry(4.3, 4.6, 48),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
      );
      exRing.rotation.x = -Math.PI / 2;
      exRing.position.y = 0.1;
      exGroup.add(exRing);
      const exBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.55, 24, 12, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
      );
      exBeam.position.y = 12;
      exGroup.add(exBeam);
      this.modeGroup.add(exGroup);

      const candidates = [...a.enemyBotSpawns, ...this.worldMap.waypoints];
      const count = 11;
      this.selectSafeEnemySpawns(candidates, a.foxhuntStartPos, count).forEach((sp, i) => {
        const jitter = new THREE.Vector3((Math.random() - 0.5) * 2.5, 0, (Math.random() - 0.5) * 2.5);
        this.spawnBot(`fox-hunter-${i}`, 'enemy', sp.clone().add(jitter));
      });
    } else if (mode === 'tdm') {
      this.playerPos.copy(a.playerSpawnDefault);
      this.playerYaw = a.playerYawDefault;
      this.playerPitch = 0;
      this.tdmAllyScore = 0;
      this.tdmEnemyScore = 0;

      if (this.net?.role === 'host') {
        this.netSpawnTdm();
      } else {
        a.allyBotSpawns.slice(0, 5).forEach((sp, i) => {
          this.spawnBot(`tdm-ally-${i}`, 'ally', sp.clone());
        });
        this.selectSafeEnemySpawns(a.enemyBotSpawns, this.playerPos, 6).forEach((sp, i) => {
          const jitter = new THREE.Vector3((Math.random() - 0.5) * 2.0, 0, (Math.random() - 0.5) * 2.0);
          this.spawnBot(`tdm-enemy-${i}`, 'enemy', sp.clone().add(jitter));
        });
      }
    } else if (mode === 'ffa') {
      this.playerPos.copy(a.playerSpawnDefault);
      this.playerYaw = a.playerYawDefault;
      this.playerPitch = 0;
      this.ffaScores.clear();
      this.ffaLeaderMilestone = 0;

      const candidates = [...a.enemyBotSpawns, ...a.allyBotSpawns, ...this.worldMap.waypoints];
      const safePool = this.selectSafeEnemySpawns(candidates, this.playerPos, 24);
      const chosen: THREE.Vector3[] = [];
      for (const sp of safePool) {
        if (chosen.every((c) => c.distanceTo(sp) >= 12)) {
          chosen.push(sp);
        }
        if (chosen.length >= 9) break;
      }
      while (chosen.length < 9) {
        chosen.push(safePool[chosen.length % safePool.length]);
      }
      chosen.forEach((sp, i) => {
        const bot = this.spawnBot(`ffa-${i}`, 'enemy', sp.clone());
        this.ffaScores.set(bot.id, 0);
      });
    }
  }

  private selectSafeEnemySpawns(
    candidates: THREE.Vector3[],
    origin: THREE.Vector3,
    count: number,
    maxDist = Infinity
  ): THREE.Vector3[] {
    const minDist =
      this.mapId === 'metropolis' || this.mapId === 'village' || this.mapId === 'plant'
        ? 60
        : this.mapId === 'subway'
        ? 45
        : this.mapId === 'tower'
          ? 32
          : this.mapId === 'complex'
            ? 38
            : 75;
    let withinRange = candidates.filter((p) => {
      const d = p.distanceTo(origin);
      return d >= minDist && d <= maxDist;
    });
    if (this.mapId === 'tower') {
      const diffFloor = withinRange.filter((p) => Math.abs(p.y - origin.y) >= 11.0);
      if (diffFloor.length >= 4) {
        withinRange = diffFloor;
      } else {
        const twoFloors = candidates.filter(
          (p) => Math.abs(p.y - origin.y) >= 7.2 && p.distanceTo(origin) >= 24 && p.distanceTo(origin) <= maxDist
        );
        if (twoFloors.length >= 4) withinRange = twoFloors;
      }
    } else if (this.mapId === 'complex') {
      const diffFloor = withinRange.filter((p) => Math.abs(p.y - origin.y) >= 3.6);
      if (diffFloor.length >= 4) {
        withinRange = diffFloor;
      }
    }
    const basePool =
      withinRange.length > 0
        ? withinRange
        : [...candidates].sort((a, b) => b.distanceTo(origin) - a.distanceTo(origin)).slice(0, Math.max(4, Math.ceil(candidates.length * 0.5)));

    const eyeOrigin = _vecD.set(origin.x, origin.y + 1.65, origin.z);
    const noLos: THREE.Vector3[] = [];
    const withLos: THREE.Vector3[] = [];
    for (const p of basePool) {
      const targetEye = _vecE.set(p.x, p.y + 1.55, p.z);
      const dist = eyeOrigin.distanceTo(targetEye);
      const dir = _vecF.copy(targetEye).sub(eyeOrigin).normalize();
      const wallDist = raycastVisionSegment(
        this.mapId,
        eyeOrigin,
        dir,
        dist,
        this.worldMap.colliders,
        this.worldMap.sightOccluders
      );
      if (wallDist < dist - 0.5) {
        noLos.push(p);
      } else {
        withLos.push(p);
      }
    }

    noLos.sort((a, b) => b.distanceTo(origin) - a.distanceTo(origin));
    withLos.sort((a, b) => b.distanceTo(origin) - a.distanceTo(origin));
    const prioritized = noLos.length > 0 ? noLos : withLos;
    const result: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      result.push(prioritized[i % prioritized.length]);
    }
    return result;
  }

  private spawnDefenseWaveBots(count: number): void {
    this.defenseTotalWaveEnemies = count;
    const corePos = this.worldMap.anchors.defenseCorePos;
    const minCoreDist = this.mapId === 'tower' ? 16 : this.mapId === 'complex' ? 24 : 40;
    const sourcePool =
      this.mapId === 'tower' || this.mapId === 'complex'
        ? [...this.worldMap.anchors.enemyBotSpawns, ...this.worldMap.waypoints]
        : this.worldMap.anchors.enemyBotSpawns;
    const farSpawns = sourcePool.filter((p) => {
      const dc = p.distanceTo(corePos);
      return dc >= minCoreDist && (this.mapId !== 'metropolis' || dc <= 120);
    });
    const pool = this.selectSafeEnemySpawns(
      farSpawns.length > 0 ? farSpawns : sourcePool,
      this.playerPos,
      count,
      this.mapId === 'metropolis' ? 150 : Infinity
    );
    const jitterAmp = this.mapId === 'tower' || this.mapId === 'complex' ? 1.5 : 3.0;
    for (let i = 0; i < count; i++) {
      const base = pool[i % pool.length];
      const jitter = new THREE.Vector3((Math.random() - 0.5) * jitterAmp, 0, (Math.random() - 0.5) * jitterAmp);
      const spawned = this.spawnBot(`def-wave-${this.defenseWave}-${i}`, 'enemy', base.clone().add(jitter));
      spawned.alertTimer = 4.0;
    }
  }

  // ───────────────────────── Elimination (殲滅戦・ラウンド制) ─────────────────────────

  /** Sets up a new elimination match on the loaded map: team size, play area, spawn sides, round 1. */
  private startEliminationMatch(): void {
    const area = eliminationPlayArea(this.mapId, this.worldMap.playRadius, this.worldMap.boundsShape);
    this.playRadius = area.radius;
    this.boundsShape = area.shape;
    const inside = (x: number, z: number) => insidePlayArea(x, z, area.radius, area.shape, 3);
    const walkArea = this.nav ? walkableArea(this.nav, (x, z) => insidePlayArea(x, z, area.radius, area.shape)) : 0;
    this.elimTeamSize = computeTeamSize(walkArea, this.mapId);
    console.info(
      `[elimination:${this.mapId}] walkableArea ${Math.round(walkArea)}m² → ${this.elimTeamSize} vs ${this.elimTeamSize}` +
        (area.restricted ? ` (play area r=${area.radius}m)` : '')
    );

    const a = this.worldMap.anchors;
    const anchorA = a.playerSpawnDefault.clone();
    const anchorB = pickOpposingAnchor(anchorA, a.enemyBotSpawns, inside);
    this.elimAnchors = { A: anchorA, B: new THREE.Vector3(anchorB.x, anchorB.y, anchorB.z) };
    this.elimWaypoints = this.worldMap.waypoints.filter((w) => inside(w.x, w.z));
    if (this.elimWaypoints.length === 0) this.elimWaypoints = [...this.worldMap.waypoints];
    if (this.nav && !this.navReach) {
      this.navReach = floodReachable(this.nav, findNearestNode(this.nav, anchorA.x, anchorA.y, anchorA.z));
    }

    this.elimRound = 1;
    this.elimScore = { ally: 0, enemy: 0 };
    this.elimHistory = [];
    this.startEliminationRound();
  }

  /** Everyone back to full kit at their side's spawn area, then the usual deployment countdown. */
  private startEliminationRound(): void {
    const t = GAME_TUNING.elimination;
    this.clearDynamicEntities();
    this.resetPlayerForDeploy();
    for (const c of this.activeCrates) {
      c.cooldown = 0;
      c.icon.visible = true;
    }
    this.elimRoundTimeLeft = t.roundTimeSec;
    this.elimRoundOver = false;
    this.elimBanner = null;
    this.elimBannerTimer = 0;
    this.elimRadarTimer = 0;
    this.elimRadarShowTimer = 0;
    this.elimNames.clear();

    const anchors = this.elimAnchors!;
    const sides = sidesForRound(this.elimRound);
    const allyAnchor = anchors[sides.ally];
    const enemyAnchor = anchors[sides.enemy];
    this.elimFocus.ally.copy(enemyAnchor);
    this.elimFocus.enemy.copy(allyAnchor);
    const inside = (x: number, z: number) => insidePlayArea(x, z, this.playRadius, this.boundsShape, 3);
    const pick = (anchor: THREE.Vector3): THREE.Vector3[] => {
      if (!this.nav) return Array.from({ length: this.elimTeamSize }, () => anchor.clone());
      return selectSpawnPoints(this.nav, anchor, this.elimTeamSize, {
        spacing: t.spawnSpacing,
        maxRadius: t.spawnMaxRadius,
        inside,
        reachable: this.navReach ?? undefined,
      }).map((p) => new THREE.Vector3(p.x, p.y, p.z));
    };
    const online = this.net?.role === 'host' ? this.netTeamCounts() : null;
    const allySpots = online
      ? this.nav
        ? selectSpawnPoints(this.nav, allyAnchor, online.n0, { spacing: t.spawnSpacing, maxRadius: t.spawnMaxRadius, inside, reachable: this.navReach ?? undefined }).map((p) => new THREE.Vector3(p.x, p.y, p.z))
        : Array.from({ length: online.n0 }, () => allyAnchor.clone())
      : pick(allyAnchor);
    const enemySpots = online
      ? this.nav
        ? selectSpawnPoints(this.nav, enemyAnchor, online.n1, { spacing: t.spawnSpacing, maxRadius: t.spawnMaxRadius, inside, reachable: this.navReach ?? undefined }).map((p) => new THREE.Vector3(p.x, p.y, p.z))
        : Array.from({ length: online.n1 }, () => enemyAnchor.clone())
      : pick(enemyAnchor);

    // Face the other side's spawn area. Player yaw looks down -Z at 0; bot yaw looks down +Z at 0.
    const dx = enemyAnchor.x - allyAnchor.x;
    const dz = enemyAnchor.z - allyAnchor.z;
    this.playerPos.copy(allySpots[0]);
    this.playerYaw = Math.atan2(-dx, -dz);
    this.playerPitch = 0;
    this.fallPeakY = this.playerPos.y;

    const callsigns = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL', 'INDIA', 'JULIET', 'KILO'];
    // Online: the other humans take the first spots of their side and are told where to stand.
    let allyFrom = 1;
    let enemyFrom = 0;
    if (online && this.net) {
      const facingAlly = Math.atan2(-dx, -dz);
      const facingEnemy = Math.atan2(dx, dz);
      const humans0 = this.net.roster.filter((r) => r.team === 0 && r.cid !== this.net!.myCid);
      const humans1 = this.net.roster.filter((r) => r.team === 1);
      humans0.forEach((r, i) => {
        const sp = allySpots[1 + i] ?? allySpots[0];
        this.netSpawnRemoteSoldier(r, sp, facingAlly);
        this.netSendSpawn(r.cid, sp, facingAlly);
      });
      humans1.forEach((r, i) => {
        const sp = enemySpots[i] ?? enemySpots[0];
        this.netSpawnRemoteSoldier(r, sp, facingEnemy);
        this.netSendSpawn(r.cid, sp, facingEnemy);
      });
      allyFrom = 1 + humans0.length;
      enemyFrom = humans1.length;
      this.elimTeamSize = Math.max(online.n0, online.n1);
    }
    for (let i = allyFrom; i < allySpots.length; i++) {
      const b = this.spawnBot(`elim-ally-${i}`, 'ally', allySpots[i]);
      b.yaw = Math.atan2(dx, dz);
      b.waypointIndex = Math.floor(Math.random() * this.elimWaypoints.length);
      // ally squad 0 follows the player, so lanes start from squad 1
      b.elimLane = elimLaneForSquad(b.squadId - 1, this.mapId);
      this.elimNames.set(b.id, callsigns[(i - 1) % callsigns.length]);
    }
    for (let i = enemyFrom; i < enemySpots.length; i++) {
      const b = this.spawnBot(`elim-enemy-${i}`, 'enemy', enemySpots[i]);
      b.yaw = Math.atan2(-dx, -dz);
      b.waypointIndex = Math.floor(Math.random() * this.elimWaypoints.length);
      b.elimLane = elimLaneForSquad(b.squadId, this.mapId);
    }

    for (const b of this.bots) b.elimHunt = undefined;
    this.assignElimPerches();

    this.countdownTimer = 3.0;
    this.lastCountdownBeep = 3;
    this.goBannerTimer = 0;
  }

  private sniperPostRetry = new Map<string, number>();

  /**
   * Respawn team modes: a marksman (DMR) bot picks a high waypoint on its own side and shoots from there
   * instead of pushing forward. Held for sniperPostHoldSec, then it relocates to another one.
   */
  private maybeAssignSniperPost(bot: BotActor, dt: number): void {
    const left = (this.sniperPostRetry.get(bot.id) ?? 0) - dt;
    this.sniperPostRetry.set(bot.id, left);
    if (left > 0) return;
    this.sniperPostRetry.set(bot.id, 6);
    const tn = GAME_TUNING.elimination;
    const own = bot.team === 'ally' ? this.worldMap.anchors.allyBotSpawns : this.worldMap.anchors.enemyBotSpawns;
    const opp = bot.team === 'ally' ? this.worldMap.anchors.enemyBotSpawns : this.worldMap.anchors.allyBotSpawns;
    if (own.length === 0 || opp.length === 0) return;
    const centre = (l: THREE.Vector3[]) => l.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / l.length);
    const home = centre(own), away = centre(opp);
    const taken = this.bots.filter((o) => o !== bot && o.alive && o.elimPerch).map((o) => o.elimPerch!.pos);
    const spots = this.worldMap.waypoints.filter((w) => {
      if (w.y - groundHeightAt(this.mapId, w.x, w.z) < tn.perchMinHeight) return false;
      if (w.distanceTo(home) > w.distanceTo(away)) return false;
      if (bot.elimPerch === undefined && w.distanceTo(bot.position) < 2) return false;
      if (taken.some((t) => t.distanceTo(w) < 20)) return false;
      if (this.nav && this.navReach) {
        const n = findNearestNode(this.nav, w.x, w.y, w.z);
        if (n < 0 || this.navReach[n] !== 1) return false;
      }
      return true;
    });
    if (spots.length === 0) return;
    // high, but not across the map: the walk there is time not spent covering the team
    const pick = spots.map((w) => ({ w, k: w.y + Math.random() * 8 - w.distanceTo(bot.position) * 0.12 })).sort((a, b) => b.k - a.k)[0].w;
    bot.elimPerch = { pos: pick.clone(), travelLeft: tn.perchTravelSec, holdLeft: SNIPER_POST_HOLD_SEC, reached: false };
  }

  /** Picks a few bots per team to climb to and hold high points on their own half (see GAME_TUNING.elimination). */
  private assignElimPerches(): void {
    const tn = GAME_TUNING.elimination;
    // maps without perch bots still send their marksmen (DMR) up high
    const perTeam = tn.perchBotsPerTeamByMap[this.mapId] ?? 0;
    for (const team of ['ally', 'enemy'] as const) {
      const focus = this.elimFocus[team];
      const home = this.elimFocus[team === 'ally' ? 'enemy' : 'ally'];
      const spots = this.elimWaypoints.filter((w) => {
        if (w.y - groundHeightAt(this.mapId, w.x, w.z) < tn.perchMinHeight) return false;
        if (w.distanceTo(home) > w.distanceTo(focus) * 1.15) return false;
        if (this.nav && this.navReach) {
          const n = findNearestNode(this.nav, w.x, w.y, w.z);
          if (n < 0 || this.navReach[n] !== 1) return false;
        }
        return true;
      });
      if (spots.length === 0) continue;
      // shuffle, then prefer the higher spots
      const pool = spots.map((w) => ({ w, k: w.y + Math.random() * 6 })).sort((a, b) => b.k - a.k);
      const bots = this.bots.filter((b) => b.alive && !b.remoteCid && b.team === team && !(team === 'ally' && b.squadId === 0));
      // pointmen lead their squads (see the squad pass in updateBots); the others can go up alone
      const candidates = bots.filter((b) => b.role !== 'pointman');
      // one bot per structure: two in one narrow stairwell would block each other
      const chosen: THREE.Vector3[] = [];
      for (const [x, y, z] of tn.perchPrioritySitesByMap[this.mapId] ?? []) {
        const w = new THREE.Vector3(x, y, z);
        if (chosen.length < perTeam && w.distanceTo(home) <= w.distanceTo(focus)) chosen.push(w);
      }
      for (const { w } of pool) {
        if (chosen.length >= perTeam) break;
        if (chosen.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < 35)) continue;
        chosen.push(w);
      }
      const prioCount = Math.min(chosen.length, (tn.perchPrioritySitesByMap[this.mapId] ?? []).filter(([x, y, z]) => {
        const w = new THREE.Vector3(x, y, z);
        return w.distanceTo(home) <= w.distanceTo(focus);
      }).length);
      // marksmen (DMR) take the high spots and stay up there; the gate pockets go to rifles / MGs
      const extraForDmr = candidates.filter((b) => b.weapon === 'dmr').length;
      for (const { w } of pool) {
        if (chosen.length >= perTeam + extraForDmr) break;
        if (chosen.some((c) => Math.hypot(c.x - w.x, c.z - w.z) < 35)) continue;
        chosen.push(w);
      }
      chosen.forEach((w, i) => {
        if (candidates.length === 0) return;
        const prio = i < prioCount;
        const dmrs = candidates.filter((b) => b.weapon === 'dmr');
        const others = candidates.filter((b) => b.weapon !== 'dmr');
        const fromList = prio ? (others.length ? others : dmrs) : dmrs.length ? dmrs : i < perTeam ? others : [];
        if (fromList.length === 0) return;
        const b = fromList[Math.floor(Math.random() * fromList.length)];
        candidates.splice(candidates.indexOf(b), 1);
        const hold = b.weapon === 'dmr' && !prio ? Infinity : tn.perchHoldSec;
        b.elimPerch = { pos: w.clone(), travelLeft: tn.perchTravelSec, holdLeft: hold, reached: false };
      });
    }
  }

  // ───────────────────────── Capture the Flag (rules: ctf.ts) ─────────────────────────

  /** Bases, flag sites, spawn spots and both teams for a new CTF match. */
  private setupCtf(): void {
    const t = GAME_TUNING.ctf;
    const zoneR = ctfBaseRadius(this.mapId);
    const inside = (x: number, z: number) => insidePlayArea(x, z, this.playRadius, this.boundsShape, 3);
    const layout = planCtfLayout(this.worldMap, this.nav);
    const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
    const baseA = v3(layout.bases.ally);
    const baseB = v3(layout.bases.enemy);
    this.ctfBases = { ally: baseA, enemy: baseB };
    const reach = layout.reach;
    this.ctfReach = reach;
    const count = ctfFlagsPerTeam(this.mapId);
    const allySites = layout.sites.ally;
    const enemySites = layout.sites.enemy;
    this.ctfFlags = makeFlags({ ally: allySites, enemy: enemySites });
    for (const f of this.ctfFlags) {
      const mesh = createFlagBeacon(f.owner, new THREE.Vector3(f.home.x, f.home.y, f.home.z));
      this.ctfFlagMeshes.set(f.id, mesh);
      this.modeGroup.add(mesh.group);
    }
    for (const side of ['ally', 'enemy'] as const) {
      this.modeGroup.add(createCtfBaseMarker(side, this.ctfBases[side], t.goalRadius, zoneR));
    }
    console.info(
      `[ctf:${this.mapId}] ${count} flags per team — ally ${allySites.map((p) => `(${p.x.toFixed(0)},${p.z.toFixed(0)})`).join(' ')}` +
        ` / enemy ${enemySites.map((p) => `(${p.x.toFixed(0)},${p.z.toFixed(0)})`).join(' ')}`
    );

    // Teams sized like elimination, spawning around their base.
    const walkArea = this.nav ? walkableArea(this.nav, (x, z) => insidePlayArea(x, z, this.playRadius, this.boundsShape)) : 0;
    const teamSize = computeTeamSize(walkArea, this.mapId);
    // Spawn spots around the base but outside the goal circle (so nobody appears standing in the goal).
    const spots = (base: THREE.Vector3) => {
      if (!this.nav) return Array.from({ length: teamSize }, () => base.clone());
      const all = selectSpawnPoints(this.nav, base, teamSize + 8, {
        spacing: GAME_TUNING.elimination.spawnSpacing,
        maxRadius: Math.max(t.goalRadius + 4, zoneR - 2),
        inside,
        reachable: reach ?? undefined,
      }).map((p) => new THREE.Vector3(p.x, p.y, p.z));
      const clear = all.filter((p) => Math.hypot(p.x - base.x, p.z - base.z) >= t.goalRadius + 1.5);
      return (clear.length >= teamSize ? clear : all).slice(0, teamSize);
    };
    this.ctfSpawnSpots = { ally: spots(baseA), enemy: spots(baseB) };
    const dx = baseB.x - baseA.x;
    const dz = baseB.z - baseA.z;
    this.playerPos.copy(this.ctfSpawnSpots.ally[0] ?? baseA);
    this.playerYaw = Math.atan2(-dx, -dz);
    this.playerPitch = 0;
    if (this.net?.role === 'host') {
      // online: the room's humans and bots, at the same spots around each base
      this.netSpawnTeams(this.ctfSpawnSpots.ally.slice(1), this.ctfSpawnSpots.enemy, 'ctf');
    } else if (this.net?.role !== 'client') {
      for (let i = 1; i < teamSize; i++) {
        const b = this.spawnBot(`ally-${i}`, 'ally', (this.ctfSpawnSpots.ally[i] ?? baseA).clone());
        b.yaw = Math.atan2(dx, dz);
      }
      for (let i = 0; i < teamSize; i++) {
        const b = this.spawnBot(`enemy-${i}`, 'enemy', (this.ctfSpawnSpots.enemy[i] ?? baseB).clone());
        b.yaw = Math.atan2(-dx, -dz);
      }
    }
    this.ctfTimeLeft = this.settings.ctfTimeLimitMin > 0 ? this.settings.ctfTimeLimitMin * 60 : Infinity;
    this.ctfZoneWarnTimer = 0;
  }

  /** A respawn spot at the team's base. */
  private ctfRespawnSpot(side: Side): THREE.Vector3 {
    const list = this.ctfSpawnSpots[side];
    const base = this.ctfBases![side];
    return (list.length > 0 ? list[Math.floor(Math.random() * list.length)] : base).clone();
  }

  /** Drop a carried flag where its carrier fell (or at the nearest spot both teams can walk to). */
  private dropCtfFlag(f: CtfFlag, at: THREE.Vector3, allyCarrier: boolean): void {
    const p = this.nav && this.ctfReach ? placeDroppedFlag(this.nav, this.ctfReach, at) : { x: at.x, y: at.y, z: at.z };
    f.state = 'dropped';
    f.carrier = null;
    f.pos = p;
    const mesh = this.ctfFlagMeshes.get(f.id);
    if (mesh) {
      mesh.group.visible = true;
      mesh.group.position.set(p.x, p.y, p.z);
    }
    this.pushKillFeed(
      f.owner === 'ally' ? tx('味方フラッグが落ちた — 敵に拾わせるな', 'Our flag is down — don\'t let them pick it up') : tx('敵フラッグが落ちた', 'Enemy flag dropped'),
      false,
      allyCarrier
    );
  }

  private ctfTake(f: CtfFlag, soldierId: string, side: Side): void {
    f.state = 'carried';
    f.carrier = soldierId;
    if (soldierId === 'player') {
      this.audio.playObjectiveCue('pickup');
      this.pushKillFeed(tx('敵フラッグを確保 — 自陣ゴールへ運べ', 'You have the enemy flag — bring it home'), false, true);
    } else if (side === 'ally') {
      this.pushKillFeed(tx('味方が敵フラッグを確保', 'A teammate grabbed the enemy flag'), false, true);
    } else {
      this.audio.playObjectiveCue('alert');
      this.pushKillFeed(tx('敵が味方フラッグを奪った！', 'The enemy took our flag!'), false, false);
    }
  }

  /** Flag rules each frame. Returns true when the match ended. */
  private updateCtf(dt: number): boolean {
    const t = GAME_TUNING.ctf;
    const bases = this.ctfBases!;
    if (this.ctfZoneWarnTimer > 0) this.ctfZoneWarnTimer -= dt;
    for (const [id, left] of this.spawnProtect) {
      if (left - dt <= 0) this.spawnProtect.delete(id);
      else this.spawnProtect.set(id, left - dt);
    }

    // Carried flags follow their carrier; flags on the ground wave.
    for (const f of this.ctfFlags) {
      const mesh = this.ctfFlagMeshes.get(f.id);
      if (!mesh) continue;
      mesh.pennant.rotation.y = Math.sin(this.elapsedSec * 4 + f.home.x) * 0.25;
      if (f.state === 'captured') {
        mesh.group.visible = false;
      } else if (f.state === 'carried') {
        const c = f.carrier === 'player' ? this.playerPos : this.botById.get(f.carrier!)?.position;
        if (c) {
          f.pos = { x: c.x, y: c.y, z: c.z };
          mesh.group.position.set(c.x, c.y + 0.5, c.z);
        }
        mesh.group.visible = f.carrier !== 'player';
      }
    }

    // Bots kneeling to take a flag.
    for (const [id, pick] of this.ctfBotPick) {
      const b = this.botById.get(id);
      const f = this.ctfFlags.find((k) => k.id === pick.flagId);
      if (!b || !b.alive || !f || !canTake(f, b.team) || flagCarriedBy(this.ctfFlags, id) ||
          Math.hypot(b.position.x - pick.x, b.position.z - pick.z) > t.pickupCancelMoveDist) {
        this.ctfBotPick.delete(id);
        continue;
      }
      pick.timer -= dt;
      if (pick.timer <= 0) {
        this.ctfBotPick.delete(id);
        this.ctfTake(f, id, b.team);
      }
    }
    // Bots next to a flag they can take start kneeling.
    for (const b of this.bots) {
      if (!b.alive || b.remoteCid || this.ctfBotPick.has(b.id) || flagCarriedBy(this.ctfFlags, b.id) || b.lootTimer > 0) continue;
      for (const f of this.ctfFlags) {
        if (!canTake(f, b.team)) continue;
        // Bots stop a little short of nav goals, so they get a bit more reach than the player.
        if (Math.hypot(f.pos.x - b.position.x, f.pos.z - b.position.z) > t.pickupRange + 0.9 || Math.abs(f.pos.y - b.position.y) > 1.6) continue;
        // someone already kneeling at this flag?
        let taken = false;
        for (const p of this.ctfBotPick.values()) if (p.flagId === f.id) taken = true;
        if (this.looting?.kind === 'flag' && this.looting.id === f.id) taken = true;
        if (taken) continue;
        this.ctfBotPick.set(b.id, { flagId: f.id, timer: t.pickupSec, x: b.position.x, z: b.position.z });
        break;
      }
    }

    // Scoring: a carrier at their own goal.
    const scoreAt = (f: CtfFlag, side: Side, pos: THREE.Vector3): boolean => {
      const goal = bases[side];
      if (Math.hypot(pos.x - goal.x, pos.z - goal.z) > t.goalRadius || Math.abs(pos.y - goal.y) > 2.5) return false;
      f.state = 'captured';
      f.carrier = null;
      const pts = ctfScore(this.ctfFlags, side);
      const need = ctfFlagsPerTeam(this.mapId);
      this.audio.playObjectiveCue(side === 'ally' ? 'capture' : 'alert');
      this.pushKillFeed(side === 'ally' ? tx(`敵フラッグを持ち帰った (${pts}/${need})`, `Enemy flag captured (${pts}/${need})`) : tx(`敵チームが味方フラッグを持ち帰った (${pts}/${need})`, `The enemy captured our flag (${pts}/${need})`), false, side === 'ally');
      if (flagsLeft(this.ctfFlags, side === 'ally' ? 'enemy' : 'ally') === 0) {
        this.endMatch(side === 'ally' ? 'victory' : 'defeat');
        return true;
      }
      return false;
    };
    const pf = flagCarriedBy(this.ctfFlags, 'player');
    if (pf && !this.playerDown && scoreAt(pf, 'ally', this.playerPos)) return true;
    for (const b of this.bots) {
      if (!b.alive) continue;
      const f = flagCarriedBy(this.ctfFlags, b.id);
      if (f && scoreAt(f, b.team, b.position)) return true;
    }

    // Time limit.
    if (Number.isFinite(this.ctfTimeLeft)) {
      this.ctfTimeLeft -= dt;
      if (this.ctfTimeLeft <= 0) {
        this.endMatch(decideCtfTimeUp(ctfScore(this.ctfFlags, 'ally'), ctfScore(this.ctfFlags, 'enemy')));
        return true;
      }
    }
    return false;
  }

  /** Keep a soldier of `side` out of the other team's base. Returns true when it pushed. */
  private ctfKeepOutOfEnemyBase(pos: THREE.Vector3, side: Side): boolean {
    if (this.mode !== 'ctf' || !this.ctfBases) return false;
    const base = this.ctfBases[side === 'ally' ? 'enemy' : 'ally'];
    const R = ctfBaseRadius(this.mapId);
    if (!insideBaseZone(pos, base, R)) return false;
    const q = pushOutOfBaseZone(pos, base, R);
    pos.x = q.x;
    pos.z = q.z;
    return true;
  }

  /**
   * Where a bot heads in CTF. Carriers go home. Some bots escort a friendly carrier, some chase the
   * carrier of one of their own flags (or stand guard over it where it was dropped); the rest attack
   * the other team's flags, spread over them, or guard their own.
   */
  private ctfBotGoal(bot: BotActor, targetPos: THREE.Vector3 | null): THREE.Vector3 {
    const t = GAME_TUNING.ctf;
    const bases = this.ctfBases!;
    const side = bot.team;
    const foe: Side = side === 'ally' ? 'enemy' : 'ally';
    const v = (p: { x: number; y: number; z: number }) => _ctfGoal.set(p.x, p.y, p.z);
    const mine = flagCarriedBy(this.ctfFlags, bot.id);
    if (mine) return v(bases[side]);
    const pick = this.ctfBotPick.get(bot.id);
    if (pick) {
      const f = this.ctfFlags.find((k) => k.id === pick.flagId);
      if (f) return v(f.pos);
    }
    // Stable per-bot number to split the team into roles.
    const idx = parseInt(bot.id.replace(/\D+/g, ''), 10) || 0;
    const team = this.bots.filter((b) => b.team === side).length + (side === 'ally' ? 1 : 0);
    const roleK = ((idx * 0.618) % 1 + 1) % 1;

    // 1. Our own flag being carried off: chase its carrier.
    const stolen = this.ctfFlags.filter((f) => f.owner === side && f.state === 'carried');
    if (stolen.length > 0 && roleK < t.retakeShare) {
      const f = stolen[idx % stolen.length];
      return v(f.pos);
    }
    // 2. A friendly carrier: escort (a few metres behind, toward our goal).
    const friendlyCarried = this.ctfFlags.filter((f) => f.owner === foe && f.state === 'carried');
    if (friendlyCarried.length > 0 && roleK >= 1 - t.escortShare) {
      const f = friendlyCarried[idx % friendlyCarried.length];
      const toGoalX = bases[side].x - f.pos.x;
      const toGoalZ = bases[side].z - f.pos.z;
      const d = Math.hypot(toGoalX, toGoalZ) || 1;
      const off = 4 + (idx % 3);
      const ang = ((idx % 5) - 2) * 0.5;
      const ox = (-toGoalX / d) * Math.cos(ang) - (-toGoalZ / d) * Math.sin(ang);
      const oz = (-toGoalX / d) * Math.sin(ang) + (-toGoalZ / d) * Math.cos(ang);
      return _ctfGoal.set(f.pos.x + ox * off, f.pos.y, f.pos.z + oz * off);
    }
    // 3. Our own flag lying dropped: guard it (enemies will come for it).
    const droppedOwn = this.ctfFlags.filter((f) => f.owner === side && f.state === 'dropped');
    if (droppedOwn.length > 0 && roleK < t.retakeShare + 0.15) {
      const f = droppedOwn[idx % droppedOwn.length];
      const a = idx * 2.4;
      return _ctfGoal.set(f.pos.x + Math.cos(a) * 4, f.pos.y, f.pos.z + Math.sin(a) * 4);
    }
    // 4. Defend (a quarter of the team): hold near one of our flags, fighting whoever comes.
    const ownAtHome = this.ctfFlags.filter((f) => f.owner === side && f.state === 'home');
    if (ownAtHome.length > 0 && roleK < 0.25 && team > 3) {
      if (targetPos) return targetPos;
      const f = ownAtHome[idx % ownAtHome.length];
      const a = idx * 1.7;
      return _ctfGoal.set(f.pos.x + Math.cos(a) * 5, f.pos.y, f.pos.z + Math.sin(a) * 5);
    }
    // Attackers keep pushing toward the flag while they fight (they still shoot on the move); only a
    // close enemy makes them turn to fight it.
    if (targetPos && targetPos.distanceTo(bot.position) < 18) return targetPos;
    const targets = this.ctfFlags.filter((f) => canTake(f, side));
    if (targets.length > 0) {
      // Dropped flags first (quick points), then spread attackers over the flags still at home.
      const dropped = targets.filter((f) => f.state === 'dropped');
      const list = dropped.length > 0 && roleK < 0.75 ? dropped : targets;
      return v(list[idx % list.length].pos);
    }
    return v(bases[foe]);
  }

  private countElimAlive(): Record<Side, number> {
    const alive = { ally: this.playerDown ? 0 : 1, enemy: 0 };
    for (const b of this.net?.role === 'client' ? this.net.avatars.values() : this.bots) {
      if (b.alive) alive[b.team] += 1;
    }
    return alive;
  }

  /**
   * Round clock, the end-of-round check and the last-minute radar. Runs after every damage source of the
   * frame (bullets, grenades, bleeding), so two teams wiped out in the same frame make a draw.
   */
  private updateElimination(dt: number): void {
    const t = GAME_TUNING.elimination;
    if (this.elimRoundOver) {
      this.elimBannerTimer -= dt;
      if (this.elimBannerTimer <= 0) {
        const played = this.elimHistory.length;
        const result = decideMatchResult(this.elimScore.ally, this.elimScore.enemy, played);
        if (result) {
          this.endMatch(result);
        } else {
          this.elimRound += 1;
          this.startEliminationRound();
          this.audio.playCountdownBeep(false);
        }
      }
      return;
    }

    this.elimRoundTimeLeft = Math.max(0, this.elimRoundTimeLeft - dt);
    const alive = this.countElimAlive();
    const result = decideRoundResult(alive.ally, alive.enemy, this.elimRoundTimeLeft <= 0);
    if (result) {
      this.elimRoundOver = true;
      this.elimBannerTimer = t.roundEndBannerSec;
      this.elimBanner = result === 'ally' ? 'win' : result === 'enemy' ? 'loss' : 'draw';
      if (result !== 'draw') this.elimScore[result] += 1;
      this.elimHistory.push(this.elimBanner);
      this.elimRadarShowTimer = 0;
      this.audio.playObjectiveCue(result === 'ally' ? 'capture' : 'alert');
      const label = this.elimBanner === 'win' ? tx('ラウンド勝利', 'Round won') : this.elimBanner === 'loss' ? tx('ラウンド敗北', 'Round lost') : tx('ラウンド引き分け', 'Round drawn');
      this.pushKillFeed(`ROUND ${this.elimRound} ${label}`, false, this.elimBanner === 'win');
      return;
    }

    // Last minute: every radarIntervalSec, all survivors show up on the map for radarShowSec.
    if (this.elimRadarShowTimer > 0) this.elimRadarShowTimer = Math.max(0, this.elimRadarShowTimer - dt);
    if (this.elimRoundTimeLeft <= t.radarStartSec) {
      this.elimRadarTimer -= dt;
      if (this.elimRadarTimer <= 0) {
        this.elimRadarTimer = t.radarIntervalSec;
        this.elimRadarShowTimer = t.radarShowSec;
        this.audio.playObjectiveCue('alert');
        this.revealSurvivorsToBots();
      }
    }
  }

  /** Bots read the radar sweep too: each heads for the nearest revealed opponent. */
  private revealSurvivorsToBots(): void {
    for (const b of this.bots) {
      if (!b.alive) continue;
      let best: THREE.Vector3 | null = null;
      let bestD = Infinity;
      if (b.team === 'enemy' && !this.playerDown) {
        bestD = b.position.distanceTo(this.playerPos);
        best = this.playerPos;
      }
      for (const o of this.bots) {
        if (!o.alive || o.team === b.team) continue;
        const d = b.position.distanceTo(o.position);
        if (d < bestD) {
          bestD = d;
          best = o.position;
        }
      }
      if (!best) continue;
      if (!b.contactPos) b.contactPos = new THREE.Vector3();
      b.contactPos.set(best.x, best.y + 1.05, best.z);
      b.contactTimer = Math.max(b.contactTimer, 6.0);
      b.alertTimer = Math.max(b.alertTimer, 6.0);
      // keep going there after the contact fades, even across levels (stairs take longer than 6 s)
      b.elimHunt = new THREE.Vector3(best.x, best.y, best.z);
    }
  }

  /** Movement goal of an elimination bot with no target in sight. */
  private eliminationGoal(bot: BotActor, dt: number): THREE.Vector3 {
    const perch = bot.elimPerch;
    if (perch) {
      // timers run in the perch block of the bot update; on the way up only a close contact pulls the bot off its route
      if (!perch.reached && bot.contactPos && bot.contactTimer > 1.5 && bot.position.distanceTo(bot.contactPos) < 12) return bot.contactPos;
      return perch.pos;
    }
    if (bot.contactPos && bot.contactTimer > 1.5) return bot.contactPos;
    if (bot.elimHunt) {
      if (bot.position.distanceTo(bot.elimHunt) < 4) bot.elimHunt = undefined;
      else return bot.elimHunt;
    }
    // The player's own squad sticks with the player while they are alive.
    if (bot.team === 'ally' && bot.squadId === 0 && !this.playerDown && bot.position.distanceTo(this.playerPos) > 12) {
      return this.playerPos;
    }
    const wps = this.elimWaypoints;
    let goal = wps[bot.waypointIndex % wps.length];
    bot.repathTimer -= dt;
    if (bot.repathTimer <= 0 || bot.position.distanceTo(goal) < 3.0) {
      bot.repathTimer = 5 + Math.random() * 5;
      // Push toward the other team's spawn area along the bot's own lane (left / centre / right).
      const tn = GAME_TUNING.elimination;
      const focus = this.elimFocus[bot.team];
      const home = this.elimFocus[bot.team === 'ally' ? 'enemy' : 'ally'];
      const ax = focus.x - home.x;
      const az = focus.z - home.z;
      const axisLen = Math.hypot(ax, az) || 1;
      const laneOff = (bot.elimLane ?? 0) * tn.laneSpread * axisLen;
      const botToFocus = bot.position.distanceTo(focus);
      const laneFade = Math.min(1, Math.max(0, (botToFocus - 10) / tn.laneFadeDist));
      const laneK = tn.laneWeight * laneFade;
      // maps with a route underneath (subway): the centre lane keeps below this height until near the target
      const underY = tn.undergroundLaneYByMap[this.mapId];
      const underLane = underY !== undefined && Math.abs(bot.elimLane ?? 1) < 0.5;
      let bestIdx = Math.floor(Math.random() * wps.length);
      let bestScore = Infinity;
      for (let i = 0; i < wps.length; i++) {
        const w = wps[i];
        // signed lateral distance from the home→focus axis (same sign convention for both teams)
        const lat = ((w.x - home.x) * az - (w.z - home.z) * ax) / axisLen;
        const sideSign = bot.team === 'ally' ? 1 : -1;
        const dFocus = w.distanceTo(focus);
        const sc =
          dFocus +
          laneK * Math.abs(lat * sideSign - laneOff) +
          (dFocus > botToFocus + 4 ? 25 : 0) +
          (underLane && w.y > underY ? 60 * laneFade : 0) +
          Math.random() * 18 +
          (w.distanceTo(bot.position) < 6 ? 40 : 0);
        if (sc < bestScore) {
          bestScore = sc;
          bestIdx = i;
        }
      }
      bot.waypointIndex = bestIdx;
      goal = wps[bestIdx];
    }
    return goal;
  }

  private get playerDown(): boolean {
    return this.playerDying || this.playerEliminated;
  }

  /** Living teammates to watch, in a fixed order. */
  /** Soldiers that can be watched: the simulated bots, or online clients' copies from the host's snapshots. */
  private spectatePool(): BotActor[] {
    return this.net?.role === 'client' ? [...this.net.avatars.values()] : this.bots;
  }

  private spectateCandidates(): BotActor[] {
    return this.spectatePool().filter((b) => b.alive && b.team === 'ally');
  }

  private enterSpectate(): void {
    this.playerEliminated = true;
    this.viewmodel.root.visible = false;
    this.viewmodel.armsRoot.visible = false;
    this.adsActive = false;
    this.bleeding = false;
    this.spectateTargetId = null;
    this.cycleSpectate(1);
    this.emitHud();
  }

  private cycleSpectate(step: 1 | -1): void {
    const list = this.spectateCandidates();
    const pool = this.spectatePool();
    const prev = this.spectateTargetId ? pool.find((b) => b.id === this.spectateTargetId) : undefined;
    if (prev && prev.alive) prev.group.visible = true;
    if (list.length === 0) {
      this.spectateTargetId = null;
      this.fastForward = false;
      return;
    }
    // Step through teammates in roster order, starting from the current one (alive or just fallen).
    const roster = pool.filter((b) => b.team === 'ally');
    const start = prev ? roster.indexOf(prev) : -1;
    let next = list[0];
    if (start >= 0) {
      for (let k = 1; k <= roster.length; k++) {
        const c = roster[(start + step * k + roster.length * k) % roster.length];
        if (c.alive) {
          next = c;
          break;
        }
      }
    }
    this.spectateTargetId = next.id;
    this.spectateSwitchTimer = 0;
    this.spectateYaw = next.yaw + Math.PI;
    this.spectatePitch = 0;
  }

  /** First-person view from the watched teammate's eyes, smoothly following where they look. */
  private updateSpectateCamera(dt: number): void {
    const pool = this.spectatePool();
    let target = this.spectateTargetId ? pool.find((b) => b.id === this.spectateTargetId) : undefined;
    if (target && !target.alive) {
      this.spectateSwitchTimer += dt;
      if (this.spectateSwitchTimer >= GAME_TUNING.elimination.spectateAutoSwitchSec) {
        this.cycleSpectate(1);
        target = this.spectateTargetId ? pool.find((b) => b.id === this.spectateTargetId) : undefined;
      }
    } else if (!target && this.spectateCandidates().length > 0) {
      this.cycleSpectate(1);
      target = this.spectateTargetId ? pool.find((b) => b.id === this.spectateTargetId) : undefined;
    }
    if (!target) return;

    if (target.alive) target.group.visible = false;
    const eyeH = !target.alive ? 0.3 : target.stance === 'prone' ? 0.38 : target.stance === 'crouch' ? 1.12 : 1.58;
    const eyeX = target.position.x;
    const eyeY = target.position.y + eyeH;
    const eyeZ = target.position.z;

    // Pitch toward the teammate's current target if they have one, otherwise level.
    let pitch = typeof target.group.userData.netPitch === 'number' ? (target.group.userData.netPitch as number) : 0;
    const tgtId = target.visionTargetId;
    if (target.alive && tgtId) {
      let tp: THREE.Vector3 | null = null;
      let th = 1.4;
      if (tgtId === 'player') {
        tp = this.playerPos;
      } else {
        const o = this.bots.find((b) => b.id === tgtId);
        if (o && o.alive) {
          tp = o.position;
          th = o.stance === 'prone' ? 0.3 : o.stance === 'crouch' ? 1.0 : 1.4;
        }
      }
      if (tp) {
        const horiz = Math.hypot(tp.x - eyeX, tp.z - eyeZ);
        pitch = Math.atan2(tp.y + th - eyeY, Math.max(0.5, horiz));
      }
    }
    const k = 1 - Math.exp(-10 * dt);
    let dyaw = target.yaw + Math.PI - this.spectateYaw;
    while (dyaw > Math.PI) dyaw -= Math.PI * 2;
    while (dyaw < -Math.PI) dyaw += Math.PI * 2;
    this.spectateYaw += dyaw * k;
    this.spectatePitch += (pitch - this.spectatePitch) * k;

    this.camera.position.set(eyeX, eyeY, eyeZ);
    _euler.set(THREE.MathUtils.clamp(this.spectatePitch, -1.2, 1.2), this.spectateYaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);
    if (this.camera.fov !== 72) {
      this.camera.fov = 72;
      this.camera.updateProjectionMatrix();
    }
  }

  // ───────────────────────── Bot ammunition: reload and resupply ─────────────────────────

  private botReloadSound(bot: BotActor, step: 'out' | 'in' | 'rack' | 'shell'): void {
    const d = bot.position.distanceTo(this.camera.position);
    if (d > GAME_TUNING.bot.ammo.reloadSoundRange) return;
    _vecH.set(bot.position.x, bot.position.y + 1.1, bot.position.z);
    this.audio.playReloadStep(step, d, _vecH);
  }

  /** Starts a reload if there is ammunition to load. Shotguns load shell by shell. */
  private startBotReload(bot: BotActor): void {
    const wp = GAME_TUNING.bot.weapons[bot.weapon];
    if (bot.reloadTimer > 0 || bot.reserve <= 0 || bot.mag >= wp.magSize) return;
    const rounds = Math.min(wp.magSize - bot.mag, bot.reserve);
    bot.reloadTotal = bot.weapon === 'shotgun' ? 0.4 + rounds * wp.reloadSec : wp.reloadSec;
    bot.reloadTimer = bot.reloadTotal;
    bot.burstRemaining = 0;
    this.botReloadSound(bot, bot.weapon === 'shotgun' ? 'shell' : 'out');
  }

  /** Reload countdown; reloads an empty magazine, and tops up a low one when nothing is in sight. */
  private updateBotAmmo(bot: BotActor, dt: number, hasTarget: boolean): void {
    const wp = GAME_TUNING.bot.weapons[bot.weapon];
    const am = GAME_TUNING.bot.ammo;
    if (bot.reloadTimer > 0) {
      bot.reloadTimer -= dt;
      if (bot.reloadTimer <= 0) {
        bot.reloadTimer = 0;
        const rounds = Math.min(wp.magSize - bot.mag, bot.reserve);
        bot.mag += rounds;
        bot.reserve -= rounds;
        this.botReloadSound(bot, bot.weapon === 'shotgun' ? 'rack' : 'in');
      }
      return;
    }
    if (bot.mag <= 0) this.startBotReload(bot);
    else if (!hasTarget && bot.targetLostTimer > am.tacticalReloadAfterSec && bot.mag < wp.magSize * am.tacticalReloadBelow) {
      this.startBotReload(bot);
    }
  }

  /** Out of spare ammunition and running low: find the nearest supply crate or fallen soldier with ammo. */
  private updateBotResupply(bot: BotActor, dt: number, hasTarget: boolean): void {
    const wp = GAME_TUNING.bot.weapons[bot.weapon];
    const am = GAME_TUNING.bot.ammo;
    const needs = bot.reserve <= 0 && bot.mag <= Math.ceil(wp.magSize * am.resupplyBelow);
    if (!needs) {
      bot.resupply = null;
      bot.lootTimer = 0;
      return;
    }
    // Drop a target someone else took first.
    if (bot.resupply) {
      const r = bot.resupply;
      const ok =
        r.kind === 'crate'
          ? this.activeCrates.some((c) => c.id === r.id && c.cooldown <= 0)
          : (() => {
              const body = this.botById.get(r.id);
              return !!body && !body.alive && body.group.visible && body.mag + body.reserve > 0;
            })();
      if (!ok) bot.resupply = null;
    }
    bot.resupplySearchTimer -= dt;
    if (!bot.resupply && bot.resupplySearchTimer <= 0) {
      bot.resupplySearchTimer = 2.0;
      let best: BotActor['resupply'] = null;
      let bestD = Infinity;
      for (const c of this.activeCrates) {
        if (c.cooldown > 0) continue;
        const d = c.pos.distanceTo(bot.position);
        if (d < bestD && d <= am.resupplySearchRadius) {
          bestD = d;
          best = { kind: 'crate', id: c.id, pos: c.pos };
        }
      }
      const respawns = this.mode === 'ctf' || this.mode === 'domination' || this.mode === 'tdm' || this.mode === 'ffa';
      for (const b of this.bots) {
        if (b.alive || !b.group.visible || b.mag + b.reserve <= 0) continue;
        if (respawns && b.respawnTimer < 3) continue;
        const d = b.position.distanceTo(bot.position);
        if (d < bestD && d <= am.bodySearchRadius) {
          bestD = d;
          best = { kind: 'body', id: b.id, pos: b.position };
        }
      }
      bot.resupply = best;
    }
    // Pick up on arrival.
    const r = bot.resupply;
    if (!r) {
      bot.lootTimer = 0;
      return;
    }
    if (Math.hypot(r.pos.x - bot.position.x, r.pos.z - bot.position.z) > am.resupplyPickupRange || Math.abs(r.pos.y - bot.position.y) > 1.6) {
      bot.lootTimer = 0;
      return;
    }
    // Searching a body or emptying a crate takes time (kneeling, hands busy); stop to fight if a target
    // shows up while there are still rounds in the magazine.
    if (hasTarget && bot.mag > 0) {
      bot.lootTimer = 0;
      return;
    }
    if (bot.lootTimer <= 0) {
      bot.lootTimer = r.kind === 'crate' ? am.lootCrateSec : am.lootBodySec;
      return;
    }
    bot.lootTimer -= dt;
    if (bot.lootTimer > 0) return;
    bot.lootTimer = 0;
    if (r.kind === 'crate') {
      const c = this.activeCrates.find((k) => k.id === r.id);
      if (c && c.cooldown <= 0) {
        c.cooldown = am.crateCooldownSec;
        c.icon.visible = false;
        bot.reserve = wp.reserve;
        bot.hp = Math.min(bot.maxHp, bot.hp + am.crateHeal);
        bot.fragGrenades = Math.min(2, bot.fragGrenades + 1);
      }
    } else {
      const body = this.botById.get(r.id);
      if (body && !body.alive) {
        // Take the fallen soldier's rounds, counted in magazines of this bot's own weapon.
        const bodyWp = GAME_TUNING.bot.weapons[body.weapon];
        const mags = (body.mag + body.reserve) / bodyWp.magSize;
        bot.reserve = Math.min(wp.reserve, bot.reserve + Math.max(1, Math.round(mags * wp.magSize)));
        body.mag = 0;
        body.reserve = 0;
      }
    }
    bot.resupply = null;
    this.startBotReload(bot);
  }

  /** Weapon for a bot by squad role, drawn from GAME_TUNING.bot.loadoutByRole. */
  private pickBotWeapon(role: BotTacticalRole): BotWeaponId {
    const table = GAME_TUNING.bot.loadoutByRole[role] as Partial<Record<BotWeaponId, number>>;
    const entries = Object.entries(table) as Array<[BotWeaponId, number]>;
    let r = Math.random() * entries.reduce((sum, [, w]) => sum + w, 0);
    for (const [w, weight] of entries) {
      r -= weight;
      if (r <= 0) return w;
    }
    return entries[0]?.[0] ?? 'carbine';
  }

  private spawnBot(id: string, team: 'ally' | 'enemy', pos: THREE.Vector3): BotActor {
    const teamCount = this.bots.filter((b) => b.team === team).length;
    const slotRole: BotTacticalRole =
      this.mode === 'ffa'
        ? teamCount % 2 === 0
          ? 'flanker'
          : 'pointman'
        : (['pointman', 'supporter', 'flanker'] as BotTacticalRole[])[teamCount % 3] ?? 'rear_guard';
    const bot = createBotActor(id, team, pos, this.palette, this.pickBotWeapon(slotRole));
    if (this.mode === 'ffa') {
      bot.squadId = teamCount;
      bot.platoonId = teamCount;
      bot.role = teamCount % 2 === 0 ? 'flanker' : 'pointman';
      bot.flankSide = teamCount % 2 === 0 ? 1 : -1;
    } else {
      bot.squadId = Math.floor(teamCount / 3);
      bot.platoonId = Math.floor(bot.squadId / 2);
      const slot = teamCount % 3;
      const roles: BotTacticalRole[] = ['pointman', 'supporter', 'flanker'];
      bot.role = roles[slot] ?? 'rear_guard';
      bot.flankSide = bot.squadId % 2 === 0 ? 1 : -1;
    }
    bot.fragGrenades = 2;
    bot.smokeGrenades = 2;
    bot.bandages = 1;
    bot.grenadeCooldown = 3.0 + Math.random() * 4.5;
    bot.boundPhaseOffset = (teamCount % 3) * 1.4 + Math.random() * 0.5;
    bot.fireCooldown = 1.8 + Math.random() * 1.4;
    bot.waypointIndex = Math.floor(Math.random() * this.worldMap.waypoints.length);
    // Spread target searches over time so bots do not all raycast in the same frame.
    bot.visionTimer = ((this.bots.length * 0.618) % 1) / GAME_TUNING.bot.visionHz;
    this.scene.add(bot.group);
    this.bots.push(bot);
    return bot;
  }

  private switchWeapon(id: WeaponId): void {
    if (this.activeWeaponId === id) return;
    this.activeWeaponId = id;
    this.reloading = false;
    this.reloadTimer = 0;
    (Object.keys(this.viewmodel.groups) as WeaponId[]).forEach((wid) => {
      this.viewmodel.groups[wid].visible = wid === id;
    });
    this.audio.playReloadStep('out');
  }

  private startReload(): void {
    if (this.countdownTimer > 0 || this.reloading || this.looting) return;
    const w = this.weapons[this.activeWeaponId];
    const spec = WEAPON_SPECS[this.activeWeaponId];
    if (w.mag >= spec.magSize || w.reserve <= 0) return;
    this.reloading = true;
    this.reloadStage = 0;
    this.adsActive = false;

    if (this.activeWeaponId === 'shotgun') {
      const shellsToLoad = Math.min(spec.magSize - w.mag, w.reserve);
      this.shotgunReloadTotalShells = shellsToLoad;
      this.shotgunReloadLoadedCount = 0;
      this.reloadDuration = Math.max(0.55, shellsToLoad * 0.38);
      this.reloadTimer = this.reloadDuration;
    } else {
      this.shotgunReloadTotalShells = 0;
      this.shotgunReloadLoadedCount = 0;
      this.reloadDiscard = w.mag;
      this.reloadDuration = spec.reloadSec;
      this.reloadTimer = this.reloadDuration;
      this.audio.playReloadStep('out');
    }
  }

  private startBandage(): void {
    if (this.countdownTimer > 0 || this.bandaging || this.looting || this.bandages <= 0) return;
    if (this.hp >= this.maxHp && !this.bleeding && this.playerWounds.legWound < 1 && this.playerWounds.armWound < 1) return;
    this.bandaging = true;
    this.bandageTimer = 1.6;
    this.adsActive = false;
    this.reloading = false;
  }

  private tryInteract(): void {
    if (this.countdownTimer > 0) return;
    // 0. Capture the Flag: kneel next to an enemy flag to take it
    const flag = this.nearestTakeableFlag();
    if (flag) {
      this.startPlayerLoot('flag', flag.id, GAME_TUNING.ctf.pickupSec);
      return;
    }
    // 1. Supply Crates (taken over lootCrateSec, crouched, like searching a body)
    for (const c of this.activeCrates) {
      if (c.cooldown <= 0 && this.playerPos.distanceTo(c.pos) < 2.8) {
        this.startPlayerLoot('crate', c.id, GAME_TUNING.bot.ammo.lootCrateSec);
        return;
      }
    }
    // 2. A wounded teammate within reach: bandage them with one of the player's own dressings
    const hurt = this.nearestWoundedAlly();
    if (hurt) {
      this.startPlayerLoot('aid', hurt.id, AID_SEC);
      return;
    }
    // 2b. A fallen soldier's ammunition, throwables and dressings (only bodies with something to take)
    const body = this.nearestLootableBody();
    if (body) {
      this.startPlayerLoot('body', body.id, GAME_TUNING.bot.ammo.lootBodySec);
      return;
    }
    // 3. Extraction Intel Nodes
    if (this.mode === 'extraction') {
      for (const n of this.intelNodes) {
        if (!n.collected && this.playerPos.distanceTo(n.pos) < 3.0) {
          n.collected = true;
          n.group.visible = false;
          this.audio.playObjectiveCue('capture');
          this.pushKillFeed(tx('機密データコアを確保', 'Intel core secured'), false, true);
          return;
        }
      }
    }
  }

  private resetBotPerception(b: BotActor): void {
    b.reactionTimer = 0;
    b.lastTargetId = null;
    b.targetLostTimer = 99;
    b.aimSettle = 1;
    b.noiseLookTimer = 0;
  }

  /** The player's own footstep: the sound, plus the noise nearby enemies can hear. */
  private playerFootstep(stance: Stance): void {
    this.audio.playFootstep(this.playerFootSurface(), stance);
    const h = GAME_TUNING.bot.hearing;
    const radius =
      stance === 'prone' ? h.prone : stance === 'crouch' ? h.crouch : this.playerSprinting ? h.sprint : h.walk;
    this.emitNoise(this.playerPos, radius, 'ally');
  }

  /**
   * A noise at src (footsteps, movement) heard by every bot not on sourceTeam within radius.
   * Through walls it only carries hearing.wallFactor of the radius. Hearers get alert, look toward
   * the sound and go to investigate a spot near it (not exactly on it).
   */
  private emitNoise(src: THREE.Vector3, radius: number, sourceTeam: 'ally' | 'enemy'): void {
    const h = GAME_TUNING.bot.hearing;
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (this.mode !== 'ffa' && b.team === sourceTeam) continue;
      const d = b.position.distanceTo(src);
      if (d > radius) continue;
      if (d > radius * h.wallFactor) {
        _noiseEar.set(b.position.x, b.position.y + 1.5, b.position.z);
        _noiseDir.set(src.x - _noiseEar.x, src.y + 0.8 - _noiseEar.y, src.z - _noiseEar.z);
        const len = _noiseDir.length();
        _noiseDir.multiplyScalar(1 / Math.max(1e-4, len));
        if (raycastWorldSegment(this.mapId, _noiseEar, _noiseDir, len, this.worldMap.colliders) < len - 0.3) continue;
      }
      const ex = src.x + (Math.random() * 2 - 1) * h.positionError;
      const ez = src.z + (Math.random() * 2 - 1) * h.positionError;
      b.alertTimer = Math.max(b.alertTimer, 4.0);
      if (!b.contactPos) b.contactPos = new THREE.Vector3(ex, src.y + 1.0, ez);
      else if (b.contactTimer < 2.0) b.contactPos.set(ex, src.y + 1.0, ez);
      // 2.0s keeps it an investigation: suppressive fire at a contact needs a fresher sighting (> 2.0s).
      b.contactTimer = Math.max(b.contactTimer, 2.0);
      b.noiseLookYaw = Math.atan2(ex - b.position.x, ez - b.position.z);
      b.noiseLookTimer = GAME_TUNING.bot.noiseLookSec;
    }
  }

  /**
   * Next point a bot should walk to on its A* path toward goal, or null if it has no usable path yet
   * (a request is queued; the caller falls back to steering straight at the goal meanwhile).
   */
  private followNavPath(bot: BotActor, goal: THREE.Vector3, dt: number): THREE.Vector3 | null {
    if (!this.nav) return null;
    const tn = GAME_TUNING.nav;
    bot.navRepathTimer -= dt;
    const goalMoved = !bot.navGoal || bot.navGoal.distanceTo(goal) > tn.repathGoalMove;
    if ((goalMoved || bot.navRepathTimer <= 0) && !bot.navPending) {
      if (!bot.navGoal) bot.navGoal = goal.clone();
      else bot.navGoal.copy(goal);
      bot.navPending = true;
      this.navQueue.push(bot);
    }
    if (goalMoved && bot.navPath) {
      // The old path led somewhere else; walk straight until the new one arrives.
      bot.navPath = null;
    }
    const path = bot.navPath;
    if (!path || path.length === 0) return null;

    // Advance past points already reached (or overtaken).
    while (bot.navIndex < path.length - 1) {
      const p = path[bot.navIndex];
      const q = path[bot.navIndex + 1];
      // Before a leg that climbs or descends (stairs, ramps), reach the foot of it closely so the bot
      // lines up with the flight instead of cutting the corner into the stair walls.
      const climbing = Math.abs(q.y - p.y) > 0.6;
      // …and likewise at sharp turns (switchback landings), so the bot does not clip the end of a wall.
      const prev = bot.navIndex > 0 ? path[bot.navIndex - 1] : bot.position;
      const ax = p.x - prev.x, az = p.z - prev.z, bx = q.x - p.x, bz = q.z - p.z;
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      const sharpTurn = la > 0.2 && lb > 0.2 && (ax * bx + az * bz) / (la * lb) < 0.7;
      const precise = climbing || sharpTurn;
      const reach = precise ? tn.waypointReachClimb : tn.waypointReach;
      const near = Math.hypot(p.x - bot.position.x, p.z - bot.position.z) < reach && Math.abs(p.y - bot.position.y) < 1.2;
      const past =
        !precise &&
        Math.hypot(q.x - bot.position.x, q.z - bot.position.z) < Math.hypot(q.x - p.x, q.z - p.z) &&
        Math.abs(q.y - bot.position.y) < 1.2;
      if (near || past) bot.navIndex++;
      else break;
    }
    const p = path[bot.navIndex];
    if (bot.navIndex >= path.length - 1) {
      // Final leg: head for the real goal (the last node is only the nearest grid point to it).
      return null;
    }
    return bot.navSteer.set(p.x, p.y, p.z);
  }

  /** Advance queued path searches within the per-frame time budget. */
  private updateNavPlanner(): void {
    if (!this.nav) return;
    const tn = GAME_TUNING.nav;
    const t0 = performance.now();
    let finished = 0;
    while (finished < tn.maxPathsPerFrame && performance.now() - t0 < tn.budgetMsPerFrame) {
      if (!this.navActive) {
        let bot: BotActor | undefined;
        while ((bot = this.navQueue.shift()) && (!bot.alive || !bot.navGoal)) bot.navPending = false;
        if (!bot || !bot.navGoal) break;
        this.navActive = {
          bot,
          goal: bot.navGoal.clone(),
          search: new PathSearch(this.nav, bot.position, bot.navGoal, { maxExpand: tn.maxExpand }),
        };
      }
      const a = this.navActive;
      if (!a.search.step(80)) continue;
      const res = a.search.result!;
      a.bot.navPending = false;
      a.bot.navRepathTimer = tn.repathEverySec;
      if (a.bot.alive && res.points.length > 0) {
        a.bot.navPath = res.points;
        a.bot.navIndex = 0;
      } else {
        a.bot.navPath = null;
      }
      this.navActive = null;
      finished++;
    }
    if (this.navDebugMode === 1) this.updateNavDebug();
  }

  /**
   * Pick each bot's model detail and shadow casting from its distance to the camera:
   * full model within 25m, half-detail to 60m, single-mesh far model beyond; shadows only within 40m.
   */
  private updateBotRenderLod(force: boolean, dt = 0): void {
    const tr = GAME_TUNING.render;
    this.botLodTimer -= dt;
    if (!force && this.botLodTimer > 0) return;
    this.botLodTimer = tr.botLodUpdateSec;
    const cam = this.camera.position;
    const [nearD, farD] = tr.botLodDistances;
    const hy = tr.botLodHysteresis;
    // online clients draw the host's soldiers as copies outside this.bots: they get the same treatment
    const drawn = this.net?.role === 'client' ? [...this.bots, ...this.net.avatars.values()] : this.bots;
    for (const b of drawn) {
      if (!b.group.visible) continue;
      const d = b.position.distanceTo(cam);
      let level = b.lodLevel;
      if (level === 0 && d > nearD) level = d > farD ? 2 : 1;
      else if (level === 1) level = d > farD ? 2 : d < nearD - hy ? 0 : 1;
      else if (level === 2 && d < farD - hy) level = d < nearD - hy ? 0 : 1;
      if (force) level = d > farD ? 2 : d > nearD ? 1 : 0;
      setBotRenderLod(b, level);
      setBotShadow(b, level < 2 && d < tr.botShadowDistanceByQuality[this.settings.quality]);
    }
  }

  private togglePerfOverlay(): void {
    if (this.perfOverlay) {
      this.perfOverlay.remove();
      this.perfOverlay = null;
      return;
    }
    const el = document.createElement('div');
    el.style.cssText =
      'position:fixed;left:8px;top:120px;z-index:60;padding:6px 9px;border-radius:4px;background:rgba(2,6,12,0.78);' +
      'color:#a7f3d0;font:12px/1.45 ui-monospace,monospace;white-space:pre;pointer-events:none';
    document.body.appendChild(el);
    this.perfOverlay = el;
  }

  /** F8 overlay: frame rate, draw calls and triangles of the last frame, bot LOD split. */
  private updatePerfOverlay(dt: number): void {
    if (!this.perfOverlay) return;
    this.perfFrameMs = this.perfFrameMs * 0.92 + dt * 1000 * 0.08;
    this.perfAccum += dt;
    if (this.perfAccum < 0.25) return;
    this.perfAccum = 0;
    const r = this.renderer.info.render;
    const lod = [0, 0, 0];
    let shadows = 0;
    for (const b of this.net?.role === 'client' ? [...this.bots, ...this.net.avatars.values()] : this.bots) {
      if (!b.group.visible) continue;
      lod[b.lodLevel]++;
      if (b.castsShadow && b.lodLevel < 2) shadows++;
    }
    let netText = '';
    const ns = this.net?.mon.status;
    if (ns) {
      const ms = (v: number | null) => (v === null ? '—' : `${v} ms`);
      netText =
        tx(`\n— ネットワーク（${ns.role === 'host' ? 'ホスト' : '参加者'}・${ns.players}人）—\n`, `\n— Network (${ns.role === 'host' ? 'host' : 'guest'}, ${ns.players} players) —\n`) +
        `ping Cloudflare ${ms(ns.serverRtt)}` + (ns.role === 'client' ? `  ${tx('ホスト', 'host')} ${ms(ns.hostRtt)}` : '') + '\n' +
        (ns.role === 'client'
          ? tx(
              `更新 ${ns.snapHz.toFixed(1)}/s  ばらつき ${ns.snapJitterMs} ms  最終 ${ns.lastSnapAgeMs} ms前\n補間の余裕 ${ns.interpDelayMs} ms\n`,
              `updates ${ns.snapHz.toFixed(1)}/s  jitter ${ns.snapJitterMs} ms  last ${ns.lastSnapAgeMs} ms ago\ninterp buffer ${ns.interpDelayMs} ms\n`,
            )
          : tx(`配信 ${ns.msgsOutPerSec.toFixed(1)}通/s\n`, `sending ${ns.msgsOutPerSec.toFixed(1)} msgs/s\n`) +
            ns.peers.map((p) => `  ${p.name}: ${p.hz.toFixed(1)}/s  ${Number.isFinite(p.ageMs) ? Math.round(p.ageMs) + tx(' ms前', ' ms ago') : tx('未受信', 'none yet')}`).join('\n') +
            (ns.peers.length ? '\n' : '') +
            tx(
              `DO 推定 ${ns.doReqPerHour.toLocaleString()} req/時（無料枠 10万/日 ≒ ${ns.doReqPerHour > 0 ? (100000 / ns.doReqPerHour).toFixed(1) : '—'} 時間）\n`,
              `DO est. ${ns.doReqPerHour.toLocaleString()} req/h (free tier 100k/day ≈ ${ns.doReqPerHour > 0 ? (100000 / ns.doReqPerHour).toFixed(1) : '—'} h)\n`,
            )) +
        tx(`受信 ${ns.kbInPerSec} KB/s  送信 ${ns.kbOutPerSec} KB/s`, `in ${ns.kbInPerSec} KB/s  out ${ns.kbOutPerSec} KB/s`) +
        (ns.note ? `\n! ${ns.note}` : '');
    }
    this.perfOverlay.textContent =
      `FPS ${(1000 / this.perfFrameMs).toFixed(0)}  (${this.perfFrameMs.toFixed(1)} ms)\n` +
      `draw calls ${r.calls}\n` +
      `triangles ${(r.triangles / 1000).toFixed(1)}k\n` +
      `bots near/mid/far ${lod[0]}/${lod[1]}/${lod[2]}  shadow ${shadows}` +
      netText;
  }

  /** F7 (dev): wireframe of every living bot's hit parts, coloured by part. */
  private toggleHitboxDebug(): void {
    if (this.hitboxDebug) {
      this.scene.remove(this.hitboxDebug);
      this.hitboxDebug.geometry.dispose();
      (this.hitboxDebug.material as THREE.Material).dispose();
      this.hitboxDebug = null;
      return;
    }
    const maxVerts = 40 * 11 * 2 * 32;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3));
    const mat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true });
    this.hitboxDebug = new THREE.LineSegments(geo, mat);
    this.hitboxDebug.frustumCulled = false;
    this.hitboxDebug.renderOrder = 999;
    this.scene.add(this.hitboxDebug);
    this.updateHitboxDebug();
  }

  private updateHitboxDebug(): void {
    const lines = this.hitboxDebug;
    if (!lines) return;
    const pos = lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const col = lines.geometry.getAttribute('color') as THREE.BufferAttribute;
    const P = pos.array as Float32Array;
    const C = col.array as Float32Array;
    const max = P.length / 3;
    const colors: Record<string, [number, number, number]> = {
      head: [1, 0.25, 0.25],
      chest: [1, 0.85, 0.2],
      abdomen: [1, 0.55, 0.15],
      arm: [0.3, 0.85, 1],
      leg: [0.35, 1, 0.45],
    };
    let v = 0;
    const seg = (x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, c: [number, number, number]) => {
      if (v + 2 > max) return;
      P.set([x1, y1, z1, x2, y2, z2], v * 3);
      C.set([c[0], c[1], c[2], c[0], c[1], c[2]], v * 3);
      v += 2;
    };
    const axis = new THREE.Vector3();
    const u = new THREE.Vector3();
    const w = new THREE.Vector3();
    const RING = 12;
    for (const b of this.bots) {
      if (!b.alive) continue;
      for (const h of this.botHitboxes(b)) {
        const c = colors[hitGroup(h.part)];
        axis.set(h.bx - h.ax, h.by - h.ay, h.bz - h.az);
        const len = axis.length();
        if (len > 1e-5) axis.multiplyScalar(1 / len);
        else axis.set(0, 1, 0);
        u.set(1, 0, 0);
        if (Math.abs(axis.dot(u)) > 0.9) u.set(0, 0, 1);
        u.cross(axis).normalize();
        w.copy(axis).cross(u).normalize();
        // Rings at both ends (and the equator for spheres), plus four lines along the side.
        const rings = len > 1e-5 ? [0, 1] : [0];
        for (const k of rings) {
          const cx = h.ax + (h.bx - h.ax) * k;
          const cy = h.ay + (h.by - h.ay) * k;
          const cz = h.az + (h.bz - h.az) * k;
          for (let i = 0; i < RING; i++) {
            const a0 = (i / RING) * Math.PI * 2;
            const a1 = ((i + 1) / RING) * Math.PI * 2;
            const p0x = cx + (u.x * Math.cos(a0) + w.x * Math.sin(a0)) * h.r;
            const p0y = cy + (u.y * Math.cos(a0) + w.y * Math.sin(a0)) * h.r;
            const p0z = cz + (u.z * Math.cos(a0) + w.z * Math.sin(a0)) * h.r;
            const p1x = cx + (u.x * Math.cos(a1) + w.x * Math.sin(a1)) * h.r;
            const p1y = cy + (u.y * Math.cos(a1) + w.y * Math.sin(a1)) * h.r;
            const p1z = cz + (u.z * Math.cos(a1) + w.z * Math.sin(a1)) * h.r;
            seg(p0x, p0y, p0z, p1x, p1y, p1z, c);
            // Second ring across the axis, so spheres and end caps read as round.
            const q0x = cx + (u.x * Math.cos(a0) + axis.x * Math.sin(a0)) * h.r;
            const q0y = cy + (u.y * Math.cos(a0) + axis.y * Math.sin(a0)) * h.r;
            const q0z = cz + (u.z * Math.cos(a0) + axis.z * Math.sin(a0)) * h.r;
            const q1x = cx + (u.x * Math.cos(a1) + axis.x * Math.sin(a1)) * h.r;
            const q1y = cy + (u.y * Math.cos(a1) + axis.y * Math.sin(a1)) * h.r;
            const q1z = cz + (u.z * Math.cos(a1) + axis.z * Math.sin(a1)) * h.r;
            seg(q0x, q0y, q0z, q1x, q1y, q1z, c);
          }
        }
        if (len > 1e-5) {
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2;
            const ox = (u.x * Math.cos(a) + w.x * Math.sin(a)) * h.r;
            const oy = (u.y * Math.cos(a) + w.y * Math.sin(a)) * h.r;
            const oz = (u.z * Math.cos(a) + w.z * Math.sin(a)) * h.r;
            seg(h.ax + ox, h.ay + oy, h.az + oz, h.bx + ox, h.by + oy, h.bz + oz, c);
          }
        }
      }
    }
    lines.geometry.setDrawRange(0, v);
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  private clearNavDebug(): void {
    if (this.navDebugGroup) {
      this.scene.remove(this.navDebugGroup);
      this.navDebugGroup.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
      });
      this.navDebugGroup = null;
    }
    if (this.navProbeLine) {
      this.scene.remove(this.navProbeLine);
      this.navProbeLine.geometry.dispose();
      this.navProbeLine = null;
    }
    this.navDebugMode = 0;
  }

  /** F9: show every walkable node (coloured by height, crouch-only in red) plus each bot's current path. */
  private toggleNavDebug(): void {
    if (!this.nav) return;
    if (this.navDebugMode === 1) {
      this.clearNavDebug();
      return;
    }
    const g = this.nav;
    const pos = new Float32Array(g.nodeCount * 3);
    const col = new Float32Array(g.nodeCount * 3);
    const c = new THREE.Color();
    for (let n = 0; n < g.nodeCount; n++) {
      pos[n * 3] = nodeX(g, n);
      pos[n * 3 + 1] = g.nodeY[n] + 0.08;
      pos[n * 3 + 2] = nodeZ(g, n);
      if (g.nodeFlags[n] & 1) c.setRGB(1, 0.2, 0.2);
      else c.setHSL((((g.nodeY[n] * 0.08) % 1) + 1) % 1, 0.9, 0.55);
      col[n * 3] = c.r; col[n * 3 + 1] = c.g; col[n * 3 + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.12, vertexColors: true, depthWrite: false }));
    this.navDebugGroup = new THREE.Group();
    this.navDebugGroup.add(points);
    this.scene.add(this.navDebugGroup);
    this.navDebugMode = 1;
    this.updateNavDebug();
    console.info(`[nav] F9 grid overlay: ${g.nodeCount} nodes (red = crouch-only)`);
  }

  private updateNavDebug(): void {
    if (!this.navDebugGroup) return;
    // children[0] is the node cloud; the rest are path lines rebuilt each frame
    while (this.navDebugGroup.children.length > 1) {
      const l = this.navDebugGroup.children.pop() as THREE.Line;
      l.geometry.dispose();
    }
    for (const b of this.bots) {
      if (!b.alive || !b.navPath || b.navPath.length < 2) continue;
      const pts = [new THREE.Vector3(b.position.x, b.position.y + 0.3, b.position.z)];
      for (let i = b.navIndex; i < b.navPath.length; i++) pts.push(new THREE.Vector3(b.navPath[i].x, b.navPath[i].y + 0.3, b.navPath[i].z));
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: b.team === 'ally' ? 0x38bdf8 : 0xf97316 })
      );
      this.navDebugGroup.add(line);
    }
  }

  /** F10: path from the player to where the crosshair meets the world. */
  private probeNavPath(): void {
    if (!this.nav) return;
    if (this.navProbeLine) {
      this.scene.remove(this.navProbeLine);
      this.navProbeLine.geometry.dispose();
      this.navProbeLine = null;
      return;
    }
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    const dist = raycastWorldSegment(this.mapId, this.camera.position, dir, 250, this.worldMap.colliders);
    const hit = this.camera.position.clone().addScaledVector(dir, Math.max(0, dist - 0.2));
    const t0 = performance.now();
    const res = findPath(this.nav, this.playerPos, hit, { maxExpand: 200000 });
    const ms = performance.now() - t0;
    const pts = [this.playerPos.clone().setY(this.playerPos.y + 0.3), ...res.points.map((p) => new THREE.Vector3(p.x, p.y + 0.3, p.z))];
    this.navProbeLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: res.complete ? 0x4ade80 : 0xfacc15 })
    );
    this.scene.add(this.navProbeLine);
    console.info(`[nav] F10 path: ${res.complete ? 'complete' : 'partial'}, ${res.points.length} points, ${res.expanded} nodes expanded in ${ms.toFixed(1)}ms`);
  }

  private playerFootSurface(): FootstepSurface {
    return getFootstepSurface(this.mapId, this.playerPos.x, this.playerPos.z, this.onStructureSurface);
  }

  /**
   * Called as a soldier moves (a bot, or online another human's soldier); queues a footstep each time it
   * has covered one stride. Returns true when a stride was completed (whether or not it is in earshot).
   */
  private queueBotFootstep(bot: BotActor, movedHoriz: number, onStructure: boolean): boolean {
    const tune = GAME_TUNING.audio;
    const gait = bot.stance === 'prone' ? 'prone' : bot.stance === 'crouch' ? 'crouch' : bot.sprinting ? 'sprint' : 'walk';
    bot.footstepAccum += movedHoriz;
    const stride = tune.botStride[gait];
    if (bot.footstepAccum < stride) return false;
    bot.footstepAccum %= stride;

    const dist = bot.position.distanceTo(this.camera.position);
    if (dist > tune.footstepRange[gait]) return true;

    const isAlly = this.mode !== 'ffa' && bot.team === 'ally';
    this.pendingBotSteps.push({
      x: bot.position.x,
      y: bot.position.y + 0.05,
      z: bot.position.z,
      surface: getFootstepSurface(this.mapId, bot.position.x, bot.position.z, onStructure),
      gait: gait === 'sprint' || gait === 'walk' ? 'stand' : gait,
      dist,
      volume: (isAlly ? tune.allyFootstepVolume : 1) * (gait === 'sprint' ? 1.25 : 1),
    });
    return true;
  }

  /**
   * Online: footsteps for a soldier placed from network updates (no physics of its own). Teleports
   * (respawns, catching up after a gap) make no sound. Whether it stands on a structure is judged from
   * its height above the terrain.
   */
  private netSoldierFootstep(s: BotActor, movedHoriz: number): boolean {
    if (!s.alive || movedHoriz > 2) return false;
    const onStructure = s.position.y > groundHeightAt(this.mapId, s.position.x, s.position.z) + 0.35;
    return this.queueBotFootstep(s, movedHoriz, onStructure);
  }

  /** Plays this frame's queued bot footsteps, nearest first, within the per-window budget. */
  private flushBotFootsteps(dt: number): void {
    const tune = GAME_TUNING.audio;
    this.botStepWindowTimer -= dt;
    if (this.botStepWindowTimer <= 0) {
      this.botStepWindowTimer = tune.footstepWindowSec;
      this.botStepsInWindow = 0;
    }
    if (this.pendingBotSteps.length === 0) return;
    this.pendingBotSteps.sort((a, b) => a.dist - b.dist);
    for (const st of this.pendingBotSteps) {
      if (this.botStepsInWindow >= tune.maxFootstepsPerWindow) break;
      this.botStepsInWindow++;
      this.audio.playFootstep(st.surface, st.gait, st, st.volume, st.dist, tune.footstepFalloff);
    }
    this.pendingBotSteps.length = 0;
  }

  private pushKillFeed(text: string, isHeadshot: boolean, isAlly: boolean): void {
    this.killFeed.unshift({
      id: this.nextKillFeedId++,
      text,
      isHeadshot,
      isAlly,
      timestamp: performance.now(),
    });
    if (this.killFeed.length > 4) this.killFeed.length = 4;
  }

  /**
   * Count frames per second of play; after GAME_TUNING.render.qualityHint.seconds in a row under minFps,
   * suggest the next lower quality (once per quality, until the player says no).
   */
  private watchFrameRate(rawDt: number): void {
    if (this.isSoftwareGl || this.qualityHint || this.qualityHintDismissed || this.settings.quality === 'low') return;
    if (this.phase !== 'playing' || document.hidden || rawDt > 0.5) {
      this.slowFrames = 0;
      this.slowWindow = 0;
      return;
    }
    this.slowFrames++;
    this.slowWindow += rawDt;
    if (this.slowWindow < 1) return;
    const fps = this.slowFrames / this.slowWindow;
    this.slowFrames = 0;
    this.slowWindow = 0;
    const cfg = GAME_TUNING.render.qualityHint;
    if (fps >= cfg.minFps) {
      this.slowSec = 0;
      return;
    }
    this.slowSec++;
    this.qualityHintFps = this.qualityHintFps ? this.qualityHintFps * 0.7 + fps * 0.3 : fps;
    if (this.slowSec >= cfg.seconds) {
      this.qualityHint = this.settings.quality === 'high' ? 'medium' : 'low';
      this.slowSec = 0;
    }
  }

  /** The player answered the suggestion (the UI applies the new quality itself); "no" isn't asked again. */
  public answerQualityHint(accept: boolean): void {
    this.qualityHint = null;
    this.qualityHintFps = 0;
    if (!accept) this.qualityHintDismissed = true;
    this.needsStaticRender = true;
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      this.lastTime = now;
      this.watchFrameRate(rawDt);

      this.update(dt);
      // Spectating in single player: Tab runs the simulation twice per frame (2x speed, same step size).
      if (this.fastForward && !this.net && this.playerEliminated && this.phase === 'playing') this.update(dt);
      if (this.phase === 'playing' || this.phase === 'menu' || this.needsStaticRender) {
        this.updateBotRenderLod(false, dt);
        if (this.hitboxDebug) this.updateHitboxDebug();
        this.render();
        this.updatePerfOverlay(dt);
        if (this.phase !== 'playing' && this.phase !== 'menu') {
          this.needsStaticRender = false;
        }
      }

      if (this.isSoftwareGl) {
        this.frameId = afterDraw(this.renderer, tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = afterDraw(this.renderer, tick);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
    this.startHiddenTabTicker();
  }

  private hiddenTicker: Worker | null = null;

  /**
   * Browsers stop requestAnimationFrame in a hidden tab (and throttle its timers to ~1/s). Online the host's
   * tab *is* the server, so while it is hidden a worker's timer (not throttled the same way) keeps the
   * simulation and the snapshots going, without rendering.
   */
  private startHiddenTabTicker(): void {
    if (typeof Worker === 'undefined' || this.hiddenTicker) return;
    try {
      const src = 'let t=setInterval(()=>postMessage(0),33);onmessage=(e)=>{if(e.data==="stop")clearInterval(t)};';
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.hiddenTicker = new Worker(url);
      URL.revokeObjectURL(url);
      this.hiddenTicker.onmessage = () => {
        if (this.disposed || !document.hidden || !this.net) return;
        const now = performance.now();
        let left = Math.min(0.25, Math.max(0, (now - this.lastTime) / 1000));
        this.lastTime = now;
        while (left > 0.0005) {
          const step = Math.min(0.05, left);
          this.update(step);
          left -= step;
        }
      };
    } catch {
      this.hiddenTicker = null;
    }
  }

  private update(dt: number): void {
    if (this.phase === 'menu') {
      this.menuOrbitAngle += dt * 0.12;
      const r =
        this.mapId === 'plant'
          ? 110
          : this.mapId === 'subway'
          ? 95
          : this.mapId === 'metropolis' || this.mapId === 'village'
          ? 120
          : this.mapId === 'jungle'
            ? 128
            : this.mapId === 'tower'
              ? 66
              : this.mapId === 'complex'
                ? 88
                : this.mapId === 'town'
                  ? 86
                  : 82;
      const orbitH =
        this.mapId === 'metropolis' || this.mapId === 'village' || this.mapId === 'plant'
          ? 48
          : this.mapId === 'jungle'
            ? 34
            : this.mapId === 'tower'
              ? 12
              : this.mapId === 'complex'
                ? 22
                : this.mapId === 'town'
                  ? 22
                  : 26;
      const target = this.worldMap.anchors.orbitTarget;
      this.camera.position.set(
        target.x + Math.cos(this.menuOrbitAngle) * r,
        target.y + orbitH + Math.sin(this.menuOrbitAngle * 0.7) * 8,
        target.z + Math.sin(this.menuOrbitAngle) * r
      );
      this.camera.lookAt(target);
      return;
    }

    if (this.net) this.updateNet(dt);
    // Online the world does not stop for one player's pause menu (the host's browser is the server).
    if (this.phase !== 'playing' && !(this.net && this.phase === 'paused')) {
      return;
    }

    if (this.countdownTimer > 0) {
      this.countdownTimer = Math.max(0, this.countdownTimer - dt);
      const currentSec = Math.ceil(this.countdownTimer);
      this.syncCountdownCamera(dt);

      if (currentSec > 0 && currentSec < this.lastCountdownBeep) {
        this.lastCountdownBeep = currentSec;
        this.audio.playCountdownBeep(false);
        this.emitHud();
      } else if (this.countdownTimer === 0) {
        this.lastCountdownBeep = 0;
        this.goBannerTimer = 0.85;
        this.shotQueued = false;
        this.mouseDownLeft = false;
        this.audio.playCountdownBeep(true);
        this.emitHud();
      } else {
        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.08) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }
      return;
    }

    if (this.goBannerTimer > 0) {
      this.goBannerTimer = Math.max(0, this.goBannerTimer - dt);
    }

    this.elapsedSec += dt;
    this.hitFrame++;

    // 1. Update Player Physics, Stances & Lean (or Player Collapse Sequence)
    if (this.playerDying) {
      this.updatePlayerDeath(dt);
      if (this.phase !== 'playing') return;
    } else if (this.playerEliminated) {
      // Out for the round: the camera follows a teammate (updated after the bots below).
    } else {
      this.updatePlayer(dt);
      // 2. Update Weapons, Reloading, Firing & Bandaging
      this.updateWeapons(dt);
    }

    // 3. Update Projectiles, Grenades, Smoke, Sparks & Blood Effects
    this.updateProjectiles(dt);
    this.updateGrenades(dt);
    this.updateSmokeAndFlashes(dt);
    this.updateSparks(dt);
    this.updateBloodEffects(dt);

    // 4. Update AI Bots (online clients only draw the host's bots)
    if (this.net?.role !== 'client') {
      this.updateNavPlanner();
      this.updateBots(dt);
    }
    // bots' footsteps; online also other humans' (host) or every other soldier's (guests, from snapshots)
    this.flushBotFootsteps(dt);
    if (this.net?.role === 'host') this.netRecordHistory();

    // 5. Update Supply Crates & Game Mode Rules (the host owns the rules online)
    this.updateSupplyCrates(dt);
    if (this.net?.role !== 'client') this.updateModeLogic(dt);
    if (this.phase !== 'playing' && !(this.net && this.phase === 'paused')) return;
    if (this.playerEliminated && this.countdownTimer <= 0) this.updateSpectateCamera(dt);

    // 6. Decay HUD feedback timers
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.damageFlash > 0 && !this.playerDying) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    }

    // Expire old kill feed entries (> 5s)
    const nowMs = performance.now();
    this.killFeed = this.killFeed.filter((k) => nowMs - k.timestamp < 5200);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.05) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    // Bleeding damage over time
    if (this.bleeding) {
      this.bleedTickTimer += dt;
      if (this.bleedTickTimer >= 1.0) {
        this.bleedTickTimer = 0;
        this.applyPlayerDamage(3.0, null, false);
      }
    }

    // Searching a fallen soldier
    if (this.looting) this.updatePlayerLoot(dt);

    // Bandaging progress
    if (this.bandaging) {
      this.bandageTimer -= dt;
      if (this.bandageTimer <= 0) {
        this.bandaging = false;
        this.bandages = Math.max(0, this.bandages - 1);
        this.bleeding = false;
        // A dressing halves limb wound effects; they do not heal completely.
        const relief = GAME_TUNING.damage.bandageWoundRelief;
        this.playerWounds.legWound = Math.min(this.playerWounds.legWound, relief);
        this.playerWounds.armWound = Math.min(this.playerWounds.armWound, relief);
        this.hp = Math.min(this.maxHp, this.hp + 38);
        this.netReportHeal(38);
        this.audio.playObjectiveCue('capture');
      }
    }

    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.landingSlowTimer = Math.max(0, this.landingSlowTimer - dt);
    this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - dt);
    this.landingDip = THREE.MathUtils.damp(this.landingDip, 0, 14, dt);

    // Active Vault / Mantle Traversal Arc
    if (this.vaultState) {
      const vs = this.vaultState;
      vs.elapsed += dt;
      const t = Math.min(1, vs.elapsed / vs.duration);

      if (t <= 0.48) {
        const k = THREE.MathUtils.smoothstep(t / 0.48, 0, 1);
        this.playerPos.x = THREE.MathUtils.lerp(vs.startPos.x, vs.crestPos.x, k);
        this.playerPos.y = THREE.MathUtils.lerp(vs.startPos.y, vs.crestPos.y, k);
        this.playerPos.z = THREE.MathUtils.lerp(vs.startPos.z, vs.crestPos.z, k);
      } else {
        const k = THREE.MathUtils.smoothstep((t - 0.48) / 0.52, 0, 1);
        this.playerPos.x = THREE.MathUtils.lerp(vs.crestPos.x, vs.endPos.x, k);
        this.playerPos.y = THREE.MathUtils.lerp(vs.crestPos.y, vs.endPos.y, k);
        this.playerPos.z = THREE.MathUtils.lerp(vs.crestPos.z, vs.endPos.z, k);
      }

      const targetVaultEye = vs.requiresCrouch ? 1.08 : 1.44;
      this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetVaultEye, 14, dt);
      this.currentLean = THREE.MathUtils.damp(this.currentLean, 0, 12, dt);

      const arcSin = Math.sin(t * Math.PI);
      const vaultPitch = arcSin * (vs.kind === 'mantle' ? -0.10 : -0.07);
      const vaultRoll = arcSin * (vs.kind === 'vault' ? 0.065 : 0.032);
      this.camera.position.set(
        this.playerPos.x,
        this.playerPos.y + this.currentEyeHeight + arcSin * 0.04,
        this.playerPos.z
      );
      _euler.set(
        THREE.MathUtils.clamp(this.playerPitch + vaultPitch, -1.45, 1.45),
        this.playerYaw,
        vaultRoll,
        'YXZ'
      );
      this.camera.quaternion.setFromEuler(_euler);
      this.fallPeakY = this.playerPos.y;

      if (t >= 1) {
        this.playerPos.copy(vs.endPos);
        this.playerVel.set(vs.dirX * 1.35, 0, vs.dirZ * 1.35);
        this.grounded = true;
        this.fallPeakY = vs.endPos.y;
        this.landingDip = -0.055;
        const canStand = hasHeadClearance(
          this.playerPos.x,
          this.playerPos.y,
          this.playerPos.z,
          0.36,
          1.80,
          this.worldMap.colliders
        );
        this.stance = vs.requiresCrouch || !canStand ? 'crouch' : 'stand';
        this.playerFootstep(this.stance);
        this.vaultState = null;
      }
      return;
    }

    const moveFwd = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
    const moveRight = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
    const wantsSprint =
      Boolean(this.keys['ShiftLeft'] || this.keys['ShiftRight']) &&
      moveFwd > 0 &&
      !this.adsActive &&
      !this.mouseDownLeft &&
      !this.bandaging &&
      !this.looting &&
      !this.bleeding &&
      this.playerWounds.legWound < 1 &&
      this.stamina > 4;

    if (wantsSprint && this.stance !== 'stand') {
      if (hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.36, 1.80, this.worldMap.colliders)) {
        this.stance = 'stand';
      }
    }

    const isSprinting = wantsSprint && this.stance === 'stand';
    this.playerSprinting = isSprinting;
    if (isSprinting) {
      this.sprintRecoveryTimer = WEAPON_SPECS[this.activeWeaponId].sprintToFireSec;
    } else {
      this.sprintRecoveryTimer = Math.max(0, this.sprintRecoveryTimer - dt);
    }
    if (isSprinting) {
      this.stamina = Math.max(0, this.stamina - 16 * dt);
    } else if (this.staminaRegenDelay <= 0) {
      const regen = this.stance === 'prone' ? 22 : this.stance === 'crouch' ? 16 : 12;
      this.stamina = Math.min(100, this.stamina + regen * dt);
    }

    // Target speed: gait, direction (strafe / backpedal slower), ADS, bandaging, landing, flag, weapon weight
    const maxSpeed = computeMoveSpeed({
      stance: this.stance,
      isSprinting,
      moveFwd,
      moveRight,
      ads: this.adsActive,
      bandaging: this.bandaging || this.looting !== null,
      landingSlow: this.landingSlowTimer > 0,
      carryingFlag: flagCarriedBy(this.ctfFlags, 'player') !== undefined,
      mobilityFactor: WEAPON_SPECS[this.activeWeaponId].mobilityFactor,
    }) * (1 - (1 - GAME_TUNING.damage.legSpeedMult) * this.playerWounds.legWound);

    _forward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    _right.set(Math.cos(this.playerYaw), 0, -Math.sin(this.playerYaw));

    _vecA.set(0, 0, 0);
    _vecA.addScaledVector(_forward, moveFwd);
    _vecA.addScaledVector(_right, moveRight);
    if (_vecA.lengthSq() > 0.001) {
      _vecA.normalize();
    }

    const mv = GAME_TUNING.movement;
    const hasMoveInput = moveFwd !== 0 || moveRight !== 0;
    const accel = !this.grounded ? mv.airAccel : hasMoveInput ? mv.groundAccel : mv.groundDecel;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, _vecA.x * maxSpeed, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, _vecA.z * maxSpeed, accel, dt);

    // Gravity
    this.playerVel.y -= 17.5 * dt;
    const preImpactVy = this.playerVel.y;

    // Integrate horizontal & resolve wall collisions
    this.playerPos.x += this.playerVel.x * dt;
    this.playerPos.z += this.playerVel.z * dt;

    const actorHeight = this.stance === 'prone' ? 0.54 : this.stance === 'crouch' ? 1.18 : 1.80;
    if (this.ctfKeepOutOfEnemyBase(this.playerPos, 'ally')) this.ctfZoneWarnTimer = 1.2;
    resolveHorizontalCollision(
      this.playerPos,
      0.36,
      actorHeight,
      this.worldMap.colliders,
      this.playRadius,
      this.boundsShape
    );

    // Vertical & floor support (terrain + bridge deck + multi-floor slabs + ramps)
    if (
      this.playerVel.y > 0 &&
      !hasHeadClearance(this.playerPos.x, this.playerPos.y, this.playerPos.z, 0.34, actorHeight + 0.14, this.worldMap.colliders)
    ) {
      this.playerVel.y = 0;
    }
    const wasGrounded = this.grounded;
    this.playerPos.y += this.playerVel.y * dt;
    const support = getSupportHeightAt(
      this.mapId,
      this.playerPos.x,
      this.playerPos.y,
      this.playerPos.z,
      this.worldMap.walkables
    );
    this.onStructureSurface = support.isStructure;

    if (this.playerPos.y <= support.y) {
      if (!wasGrounded) {
        if (preImpactVy <= -2.4) {
          this.landingSlowTimer = Math.max(this.landingSlowTimer, 0.28);
          this.jumpCooldown = Math.max(this.jumpCooldown, 0.42);
          this.landingDip = Math.min(this.landingDip, -0.075 * Math.min(1.5, Math.abs(preImpactVy) / 5.5));
          this.playerFootstep(this.stance);
        }
        const fallDist = this.fallPeakY - support.y;
        if (fallDist >= 3.6 && preImpactVy <= -7.8) {
          const fallDamage = Math.min(120, Math.round((fallDist - 2.7) * 13));
          if (fallDamage > 0) {
            this.audio.playPlayerHurt();
            this.applyPlayerDamage(fallDamage, null, false);
            if (fallDist >= 7.0 && this.hp > 0) {
              this.bleeding = true;
            }
            if (this.hp > 0) {
              this.pushKillFeed(tx(`落下ダメージ (-${fallDamage} HP)`, `Fall damage (-${fallDamage} HP)`), false, false);
            }
          }
        }
      }
      this.playerPos.y = support.y;
      this.playerVel.y = 0;
      this.grounded = true;
      this.fallPeakY = support.y;
    } else if (wasGrounded && preImpactVy <= 0.05 && this.playerPos.y - support.y <= 0.36) {
      // Snap cleanly when walking/running down ramps or sloped hills so traction stays locked
      this.playerPos.y = support.y;
      this.playerVel.y = 0;
      this.grounded = true;
      this.fallPeakY = support.y;
    } else {
      if (wasGrounded) {
        this.fallPeakY = Math.max(this.fallPeakY, this.playerPos.y);
      } else if (this.playerPos.y > this.fallPeakY) {
        this.fallPeakY = this.playerPos.y;
      }
      this.grounded = false;
    }

    // Footstep cadence & walk bob
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    if (this.grounded && horizSpeed > 0.45) {
      this.walkBobPhase += dt * horizSpeed * 2.25;
      this.footstepAccum += horizSpeed * dt;
      const stepDist = this.stance === 'prone' ? 1.0 : this.stance === 'crouch' ? 1.5 : 1.95;
      if (this.footstepAccum >= stepDist) {
        this.footstepAccum = 0;
        this.playerFootstep(this.stance);
      }
    } else {
      this.walkBobPhase = THREE.MathUtils.damp(this.walkBobPhase, 0, 6, dt);
    }

    // Smooth camera eye height & lean
    const targetEye = this.stance === 'prone' ? 0.38 : this.stance === 'crouch' ? 1.05 : 1.66;
    this.currentEyeHeight = THREE.MathUtils.damp(this.currentEyeHeight, targetEye, 10, dt);
    this.currentLean = THREE.MathUtils.damp(this.currentLean, this.leanTarget, 11, dt);

    // Realistic Stance, ADS & Movement Breathing/Stride Sway + Recoil Recovery
    this.recoilPitchOffset = THREE.MathUtils.damp(this.recoilPitchOffset, 0, 8.5, dt);
    this.recoilYawOffset = THREE.MathUtils.damp(this.recoilYawOffset, 0, 8.5, dt);

    const stanceSway = this.stance === 'prone' ? 0.14 : this.stance === 'crouch' ? 0.50 : 1.45;
    const adsCameraSway = THREE.MathUtils.lerp(1.55, 0.42, this.adsBlend);
    const fatigue = this.stamina < 25 ? 1.85 : 1.0;
    const moveRatio = Math.min(1.6, horizSpeed / 3.2);
    const moveInstability = 1 + moveRatio * 2.1;
    const armSway = 1 + (GAME_TUNING.damage.armSwayMult - 1) * this.playerWounds.armWound;
    const totalSway = stanceSway * adsCameraSway * fatigue * moveInstability * armSway;

    const strideAmp = this.grounded
      ? Math.min(1.3, horizSpeed / 2.6) * (this.adsActive ? 0.65 : 1.15)
      : 1.5;
    const stridePitch = Math.sin(this.walkBobPhase * 2.0) * 0.0062 * strideAmp;
    const strideYaw = Math.cos(this.walkBobPhase) * 0.0074 * strideAmp;

    const breathY = (Math.sin(this.elapsedSec * 2.1) * 0.0052 + Math.sin(this.elapsedSec * 4.7) * 0.0018) * totalSway;
    const breathX = (Math.cos(this.elapsedSec * 1.4) * 0.0042 + Math.cos(this.elapsedSec * 3.3) * 0.0016) * totalSway;
    const bobY = this.grounded ? Math.sin(this.walkBobPhase) * 0.026 * Math.min(1, horizSpeed / 3.4) : 0;

    // Clamp lateral lean against world colliders so camera never clips through walls
    let leanOffset = this.currentLean * 0.36;
    if (Math.abs(leanOffset) > 0.01) {
      const centerEye = _vecA.set(this.playerPos.x, this.playerPos.y + this.currentEyeHeight + bobY, this.playerPos.z);
      const leanDir = _vecB.copy(_right).multiplyScalar(leanOffset > 0 ? 1 : -1);
      const maxLeanDist = Math.abs(leanOffset) + 0.16;
      const clearDist = raycastWorldSegment(this.mapId, centerEye, leanDir, maxLeanDist, this.worldMap.colliders);
      const clampedMag = Math.max(0, Math.min(Math.abs(leanOffset), clearDist - 0.16));
      leanOffset = (leanOffset > 0 ? 1 : -1) * clampedMag;
    }
    this.appliedLean = leanOffset;

    this.camera.position.set(
      this.playerPos.x + _right.x * leanOffset,
      this.playerPos.y + this.currentEyeHeight + bobY + this.landingDip,
      this.playerPos.z + _right.z * leanOffset
    );

    _euler.set(
      THREE.MathUtils.clamp(this.playerPitch + this.recoilPitchOffset + breathY + stridePitch, -1.45, 1.45),
      this.playerYaw + this.recoilYawOffset + breathX + strideYaw,
      -this.currentLean * 0.16,
      'YXZ'
    );
    this.camera.quaternion.setFromEuler(_euler);
  }

  private updateWeapons(dt: number): void {
    const spec = WEAPON_SPECS[this.activeWeaponId];
    const state = this.weapons[this.activeWeaponId];

    // Reload progress
    if (this.reloading) {
      this.reloadTimer -= dt / (1 + (GAME_TUNING.damage.armReloadMult - 1) * this.playerWounds.armWound);
      if (this.activeWeaponId === 'shotgun' && this.shotgunReloadTotalShells > 0) {
        const elapsed = this.reloadDuration - Math.max(0, this.reloadTimer);
        const shellInterval = this.reloadDuration / this.shotgunReloadTotalShells;
        while (
          this.shotgunReloadLoadedCount < this.shotgunReloadTotalShells &&
          elapsed >= (this.shotgunReloadLoadedCount + 0.48) * shellInterval
        ) {
          this.shotgunReloadLoadedCount += 1;
          if (state.mag < spec.magSize && state.reserve > 0) {
            state.mag += 1;
            state.reserve -= 1;
          }
          this.audio.playReloadStep('shell');
        }
        if (this.reloadTimer <= 0) {
          while (
            this.shotgunReloadLoadedCount < this.shotgunReloadTotalShells &&
            state.mag < spec.magSize &&
            state.reserve > 0
          ) {
            this.shotgunReloadLoadedCount += 1;
            state.mag += 1;
            state.reserve -= 1;
            this.audio.playReloadStep('shell');
          }
          this.reloading = false;
        }
      } else {
        if (this.reloadStage === 0 && this.reloadTimer <= this.reloadDuration * 0.36) {
          this.reloadStage = 1;
          this.audio.playReloadStep('in');
        }
        if (this.reloadTimer <= 0) {
          this.reloading = false;
          // Magazine change: the magazine coming out is dropped with whatever is left in it, and a full
          // spare goes in (spares are always full, so the reserve is whole magazines).
          const take = Math.min(spec.magSize, state.reserve);
          state.mag = take;
          state.reserve -= take;
        }
      }
    }

    // Firing logic
    if (this.fireCooldown > 0) this.fireCooldown -= dt;

    if (this.bufferedShotTimer > 0) this.bufferedShotTimer -= dt;
    const weaponUp = !this.playerSprinting && this.sprintRecoveryTimer <= 0;
    let triggerActive =
      state.fireMode === 'auto'
        ? this.mouseDownLeft || this.shotQueued
        : this.shotQueued;
    if (!weaponUp) {
      // Still lowered from a sprint: remember a fresh press for a moment, fire nothing yet.
      if (this.shotQueued) this.bufferedShotTimer = GAME_TUNING.weapon.semiShotBufferSec;
      triggerActive = false;
    } else if (this.bufferedShotTimer > 0) {
      triggerActive = true;
    }
    this.shotQueued = false;

    if (triggerActive && this.fireCooldown <= 0 && !this.reloading && !this.bandaging && !this.looting && !this.vaultState) {
      this.bufferedShotTimer = 0;
      if (state.mag > 0) {
        this.firePlayerWeapon();
      } else {
        // Empty magazine: realistic mechanical dry-fire click ("カチカチ") — manual [R] reload required
        this.fireCooldown = state.fireMode === 'auto' ? 0.19 : 0.16;
        this.recoilKickZ = Math.max(this.recoilKickZ, 0.005);
        this.audio.playDryFire();
      }
    }

    // Muzzle flash decay
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.viewmodel.muzzleFlash.visible = false;
        this.viewmodel.muzzleLight.intensity = 0;
      }
    }

    // Multi-ray Weapon Wall/Cover Clearance Check (prevents viewmodel clipping into walls, corners & low cover)
    const weaponReach =
      this.activeWeaponId === 'dmr'
        ? 1.24
        : this.activeWeaponId === 'shotgun'
          ? 1.09
          : this.activeWeaponId === 'carbine'
            ? 1.07
            : this.activeWeaponId === 'smg'
              ? 0.85
              : 0.62;
    const queryDist = weaponReach + 0.14;
    _camFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);
    _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);

    // 1. Center eye forward ray
    const clearEye = raycastWorldSegment(this.mapId, this.camera.position, _camFwd, queryDist, this.worldMap.colliders);

    // 2. Hip/weapon-axis ray (catches waist/chest-high barriers, cars & railings below eye line)
    const gunLat = THREE.MathUtils.lerp(Math.max(0.14, spec.hipOffset.x * 0.85), 0.0, this.adsBlend);
    const gunDown = THREE.MathUtils.lerp(0.16, 0.10, this.adsBlend);
    _rayOrigin
      .copy(this.camera.position)
      .addScaledVector(_camRight, gunLat)
      .addScaledVector(_camUp, -gunDown);
    const clearGun = raycastWorldSegment(this.mapId, _rayOrigin, _camFwd, queryDist, this.worldMap.colliders);

    // 3. Angled right-corner ray (catches wall corners / doorframes beside the muzzle)
    _rayOrigin
      .copy(this.camera.position)
      .addScaledVector(_camRight, gunLat * 0.55)
      .addScaledVector(_camUp, -gunDown * 0.5);
    _rayDir.copy(_camFwd).addScaledVector(_camRight, 0.16).normalize();
    const clearCorner = raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, queryDist, this.worldMap.colliders);

    // 4. Right-shoulder lateral clearance (prevents side-clipping when hugging a wall on your right)
    let sideBlocked = 0;
    if (gunLat > 0.04) {
      const sideProbe = gunLat + 0.14;
      const clearSide = raycastWorldSegment(this.mapId, this.camera.position, _camRight, sideProbe, this.worldMap.colliders);
      if (clearSide < sideProbe) {
        sideBlocked = THREE.MathUtils.clamp((sideProbe - clearSide) / 0.18, 0, 1);
      }
    }

    const minClear = Math.min(clearEye, clearGun, clearCorner);
    const penetration = Math.max(0, (weaponReach + 0.08) - minClear);
    const targetTuck = Math.max(THREE.MathUtils.clamp(penetration / 0.56, 0, 1), sideBlocked);
    this.wallTuckBlend = THREE.MathUtils.damp(this.wallTuckBlend, targetTuck, 22, dt);

    // Smooth ADS FOV & Viewmodel Positioning (release ADS cleanly when pressed against cover/walls or vaulting)
    const wantAds =
      this.adsActive &&
      this.sprintRecoveryTimer <= 0 &&
      !this.reloading &&
      !this.bandaging &&
      !this.looting &&
      !this.vaultState &&
      targetTuck < 0.22;
    // Sprint carry pose: fully lowered while sprinting, raised back as the recovery time runs out.
    const sprintTarget = this.playerSprinting
      ? 1
      : this.sprintRecoveryTimer / Math.max(0.01, spec.sprintToFireSec);
    this.sprintPoseBlend = THREE.MathUtils.damp(this.sprintPoseBlend, sprintTarget, 16, dt);
    const adsRate = 14 / (1 + (GAME_TUNING.damage.armAdsTimeMult - 1) * this.playerWounds.armWound);
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, wantAds ? 1 : 0, adsRate, dt);
    const targetFov = THREE.MathUtils.lerp(72, this.adsFovFor(this.activeWeaponId), this.adsBlend);
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = targetFov;
      this.camera.updateProjectionMatrix();
    }

    this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 14, dt);

    _vecA.lerpVectors(spec.hipOffset, spec.adsOffset, this.adsBlend);
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const moveFactor = Math.min(1.5, horizSpeed / 2.8);
    const stanceWeaponSway = this.stance === 'prone' ? 0.16 : this.stance === 'crouch' ? 0.52 : 1.40;
    const adsWeaponSway = THREE.MathUtils.lerp(1.45, 0.28, this.adsBlend);
    const swayAmt = stanceWeaponSway * adsWeaponSway * (0.45 + moveFactor * 1.55);
    const reloadDur = Math.max(0.1, this.reloadDuration);
    const reloadDip = this.reloading ? Math.sin((this.reloadTimer / reloadDur) * Math.PI) * 0.14 : 0;
    const bandageDip = this.bandaging || this.looting ? 0.22 : 0;
    const vaultSwing = this.vaultState
      ? Math.sin(Math.min(1, this.vaultState.elapsed / this.vaultState.duration) * Math.PI)
      : 0;

    const idleDriftX = Math.cos(this.elapsedSec * 1.7) * 0.007 * swayAmt;
    const idleDriftY = Math.sin(this.elapsedSec * 2.3) * 0.006 * swayAmt;
    const strideBobX = Math.cos(this.walkBobPhase) * 0.013 * moveFactor * adsWeaponSway;
    const strideBobY = Math.abs(Math.sin(this.walkBobPhase)) * 0.014 * moveFactor * adsWeaponSway;

    const tuck = this.wallTuckBlend;
    const sp = this.sprintPoseBlend;
    const basePosX = _vecA.x + idleDriftX + strideBobX + vaultSwing * 0.05 + sp * 0.06;
    const basePosY = _vecA.y + idleDriftY + strideBobY - reloadDip - bandageDip - vaultSwing * 0.13 + this.landingDip * 0.35 - sp * 0.09;
    const basePosZ = _vecA.z + this.recoilKickZ + vaultSwing * 0.04;

    const tuckPitch = this.activeWeaponId === 'pistol' ? 0.96 : 1.40;
    const tuckYaw = this.activeWeaponId === 'pistol' ? 0.40 : 0.66;

    this.viewmodel.root.position.set(
      THREE.MathUtils.lerp(basePosX, 0.07, tuck),
      THREE.MathUtils.lerp(basePosY, -0.25, tuck),
      THREE.MathUtils.lerp(basePosZ, -0.14, tuck)
    );
    this.viewmodel.root.rotation.set(
      this.recoilKickZ * 1.4 - reloadDip * 2.2 + idleDriftY * 2.4 + strideBobY * 1.8 - vaultSwing * 0.48 + tuck * tuckPitch - sp * 0.42,
      idleDriftX * 2.5 + strideBobX * 2.2 + vaultSwing * 0.22 + tuck * tuckYaw + sp * 0.32,
      (this.reloading ? 0.35 : -strideBobX * 1.8) + vaultSwing * 0.30 - tuck * 0.20 + sp * 0.35
    );

    let reloadProg = 0;
    if (this.reloading) {
      if (this.activeWeaponId === 'shotgun' && this.shotgunReloadTotalShells > 0) {
        const elapsed = reloadDur - Math.max(0, this.reloadTimer);
        const interval = reloadDur / this.shotgunReloadTotalShells;
        reloadProg = (elapsed % interval) / interval;
      } else {
        reloadProg = Math.max(0, Math.min(1, 1 - this.reloadTimer / reloadDur));
      }
    }
    this.viewmodel.updateArms(this.activeWeaponId, reloadProg, this.reloading, this.adsBlend);
    if (this.activeWeaponId === 'lmg') {
      // bipod swings down (and splays) when prone, folds back along the barrel otherwise
      const deploy = this.stance === 'prone' ? 1 : 0;
      for (const leg of this.viewmodel.lmgBipod) {
        leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, deploy * 2.0, 0.2);
        leg.rotation.z = THREE.MathUtils.lerp(leg.rotation.z, deploy * 0.35 * (leg.userData.side as number), 0.2);
      }
    }
  }

  private firePlayerWeapon(): void {
    this.spawnProtect.delete('player');
    const spec = WEAPON_SPECS[this.activeWeaponId];
    const state = this.weapons[this.activeWeaponId];

    state.mag -= 1;
    this.fireCooldown = 60 / spec.rpm;
    this.playerLastShotAt = this.elapsedSec;
    this.audio.playGunshot(this.activeWeaponId, 0);

    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const moveNorm = Math.min(1.6, horizSpeed / 3.2);

    // Recoil scaled strongly by stance (prone = lowest, stand = highest), ADS, and movement
    const sr = spec.stanceRecoil ?? { prone: 0.3, crouch: 0.65, stand: 1.28 };
    const stanceRecoilMult = sr[this.stance];
    const adsRecoilMult = this.adsActive ? 0.62 : 1.22;
    const moveRecoilMult = 1 + moveNorm * 0.38;
    this.recoilPitchOffset += spec.recoilPitch * stanceRecoilMult * adsRecoilMult * moveRecoilMult;
    this.recoilYawOffset += (Math.random() - 0.5) * spec.recoilYaw * stanceRecoilMult * adsRecoilMult * moveRecoilMult;
    this.recoilKickZ = this.adsActive ? 0.036 : 0.052;

    // Muzzle flash
    this.viewmodel.muzzleFlash.visible = true;
    this.viewmodel.muzzleFlash.position.copy(spec.muzzleOffset);
    this.viewmodel.muzzleFlash.rotation.z = Math.random() * Math.PI;
    this.viewmodel.muzzleLight.position.copy(this.viewmodel.muzzleFlash.position);
    this.viewmodel.muzzleLight.intensity = spec.pellets > 1 ? 4.4 : 3.2;
    this.muzzleFlashTimer = 0.045;

    // Ballistic ray direction: Prone is sharpest, Standing, non-ADS & movement add significant dispersion
    const baseDir = _vecD.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const ss = spec.stanceSpread ?? { prone: 0.25, crouch: 0.62, stand: 1.55 };
    const stanceSpreadMult = ss[this.stance];
    const spreadBase = THREE.MathUtils.lerp(spec.baseSpread, spec.adsSpread, this.adsBlend);
    const airbornePenalty = this.grounded ? 0 : 0.055;
    const moveBloom = moveNorm * (this.adsActive ? 0.022 : 0.048) + airbornePenalty;
    const spread = spreadBase * stanceSpreadMult + moveBloom;

    const pellets = spec.pellets ?? 1;
    const netDirs: number[][] | null = this.net?.role === 'client' ? [] : null;
    for (let p = 0; p < pellets; p++) {
      const dir = _vecE.copy(baseDir);
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.z += (Math.random() - 0.5) * spread;
      dir.normalize();

      // Prevent projectile from spawning past a wall/cover the player is pressed against
      const muzzleClear = raycastWorldSegment(this.mapId, this.camera.position, dir, 0.45, this.worldMap.colliders);
      const spawnOffset = muzzleClear < 0.45 ? 0 : 0.35;
      const spawnPos = _vecF.copy(this.camera.position).addScaledVector(dir, spawnOffset);
      this.spawnProjectile(spawnPos, dir, spec.muzzleSpeed, 'ally', 'player', true, netDirs ? 0 : spec.damage, spec.headMultiplier);
      netDirs?.push([r3(dir.x), r3(dir.y), r3(dir.z)]);
    }
    if (netDirs && this.net) {
      // the host fires the real rounds (with damage) from this player's soldier
      const c = this.camera.position;
      this.net.session.sendRaw({
        t: 'ev',
        e: { k: 'shot', w: this.activeWeaponId, o: [r2(c.x), r2(c.y), r2(c.z)], d: netDirs, ht: r3(this.net.mon.viewHostTime) },
      });
    }

    // Alert nearby bots to gunfire noise and trigger suppressive drop-prone + squad contact intel
    const noiseRadius = this.mode === 'foxhunt' ? 56 : 42;
    for (const b of this.bots) {
      if (!b.alive || b.team !== 'enemy') continue;
      if ((this.mapId === 'tower' || this.mapId === 'complex') && Math.abs(b.position.y - this.playerPos.y) > 7.5) continue;
      const d = b.position.distanceTo(this.playerPos);
      if (d < noiseRadius) {
        b.alertTimer = Math.max(b.alertTimer, this.mode === 'foxhunt' ? 7.5 : 5.0);
        b.noiseLookYaw = Math.atan2(this.playerPos.x - b.position.x, this.playerPos.z - b.position.z);
        b.noiseLookTimer = GAME_TUNING.bot.noiseLookSec;
        if (!b.contactPos) b.contactPos = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
        else b.contactPos.set(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
        b.contactTargetYaw = this.playerYaw + Math.PI;
        b.contactTimer = Math.max(b.contactTimer, 4.5);
      }
      if (d > 6 && d < 110) {
        _vecB.set(b.position.x - this.camera.position.x, b.position.y + 1.0 - this.camera.position.y, b.position.z - this.camera.position.z);
        const proj = _vecB.dot(baseDir);
        if (proj > 6 && proj < 110) {
          const perpSq = _vecB.lengthSq() - proj * proj;
          if (perpSq < 16) {
            const wallClear = raycastWorldSegment(this.mapId, this.camera.position, baseDir, proj, this.worldMap.colliders);
            if (wallClear >= proj - 2.0) {
              b.alertTimer = Math.max(b.alertTimer, 6.5);
              b.underFireTimer = 3.0;
              b.coverSearchTimer = Math.min(b.coverSearchTimer, 0.15);
              if (!b.contactPos) b.contactPos = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
              else b.contactPos.set(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
              b.contactTargetYaw = this.playerYaw + Math.PI;
              b.contactTimer = Math.max(b.contactTimer, 6.0);
              if (b.proneCooldown <= 0 && b.stance !== 'prone') {
                b.stance = 'prone';
                b.proneTimer = 1.5 + Math.random() * 1.2;
                b.proneCooldown = 5.2;
                b.fireCooldown = Math.max(b.fireCooldown, 0.35);
              }
            }
          }
        }
      }
    }
  }

  private spawnProjectile(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    ownerTeam: 'ally' | 'enemy',
    ownerId: string,
    isPlayer: boolean,
    damage: number,
    headMult: number,
    rewind = 0
  ): void {
    const mat = ownerTeam === 'ally' ? this.sharedAllyTracerMat : this.sharedEnemyTracerMat;
    let proj = this.projectilePool.pop();
    if (!proj) {
      const mesh = new THREE.Mesh(this.sharedTracerGeo, mat);
      this.scene.add(mesh);
      proj = {
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        ownerTeam,
        ownerId,
        isPlayer,
        damage,
        headMult,
        life: 1.8,
        mesh,
        rewind,
      };
    } else {
      proj.mesh.material = mat;
      proj.mesh.visible = true;
    }

    proj.pos.copy(origin);
    proj.vel.copy(dir).multiplyScalar(speed);
    proj.ownerTeam = ownerTeam;
    proj.ownerId = ownerId;
    proj.isPlayer = isPlayer;
    proj.damage = damage;
    proj.headMult = headMult;
    proj.life = 1.8;
    proj.rewind = rewind;
    proj.mesh.position.copy(origin);
    _vecG.copy(origin).add(dir);
    proj.mesh.lookAt(_vecG);

    this.projectiles.push(proj);
    if (this.net?.role === 'host' && damage > 0 && this.net.fx.length < 120) {
      const owner = ownerId === 'player' ? 'p:' + this.net.myCid : ownerId;
      const w = ownerId === 'player' ? this.activeWeaponId : this.bots.find((b) => b.id === ownerId)?.weapon ?? 'carbine';
      this.net.fx.push(['s', r2(origin.x), r2(origin.y), r2(origin.z), r3(dir.x), r3(dir.y), r3(dir.z), ownerTeam === 'ally' ? 0 : 1, owner, w]);
    }
  }

  private recycleProjectileAt(index: number): void {
    const last = this.projectiles.length - 1;
    const removed = this.projectiles[index];
    removed.mesh.visible = false;
    this.projectilePool.push(removed);
    if (index !== last) {
      this.projectiles[index] = this.projectiles[last];
    }
    this.projectiles.pop();
  }

  private spawnSparks(pos: THREE.Vector3, colorHex: number): void {
    const count = 12; // buffer size; 'low' fills only part of it
    const used = GAME_TUNING.render.sparksByQuality[this.settings.quality];
    let burst = this.sparkPool.pop();
    if (!burst) {
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({ color: colorHex, size: 0.11, transparent: true, opacity: 1 });
      const points = new THREE.Points(geo, mat);
      this.scene.add(points);
      burst = { points, velocities, life: 0.35, maxLife: 0.35 };
    }

    const posAttr = burst.points.geometry.attributes.position as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const velArr = burst.velocities;
    for (let i = 0; i < count; i++) {
      const o = i * 3;
      posArr[o] = pos.x;
      posArr[o + 1] = pos.y;
      posArr[o + 2] = pos.z;
      velArr[o] = (Math.random() - 0.5) * 8;
      velArr[o + 1] = Math.random() * 5 + 1;
      velArr[o + 2] = (Math.random() - 0.5) * 8;
    }
    posAttr.needsUpdate = true;
    burst.points.geometry.setDrawRange(0, used);
    const mat = burst.points.material as THREE.PointsMaterial;
    mat.color.setHex(colorHex);
    mat.opacity = 1;
    burst.points.visible = true;
    burst.life = 0.35;
    this.sparks.push(burst);
  }

  private updateSparks(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        s.points.visible = false;
        this.sparkPool.push(s);
        const last = this.sparks.length - 1;
        if (i !== last) this.sparks[i] = this.sparks[last];
        this.sparks.pop();
        continue;
      }
      const posAttr = s.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vels = s.velocities;
      for (let k = 0; k < posAttr.count; k++) {
        const o = k * 3;
        vels[o + 1] -= 14 * dt;
        arr[o] += vels[o] * dt;
        arr[o + 1] += vels[o + 1] * dt;
        arr[o + 2] += vels[o + 2] * dt;
      }
      posAttr.needsUpdate = true;
      (s.points.material as THREE.PointsMaterial).opacity = s.life / s.maxLife;
    }
  }

  private spawnBloodSplatter(
    pos: THREE.Vector3,
    bulletDir: THREE.Vector3,
    floorY: number,
    isHeadshot: boolean,
    isKill: boolean
  ): void {
    const count = 24;
    let burst = this.bloodBurstPool.pop();
    if (!burst) {
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: 0x8b0808,
        size: 0.22,
        transparent: true,
        opacity: 0.96,
        depthWrite: false,
      });
      const points = new THREE.Points(geo, mat);
      this.scene.add(points);
      burst = { points, velocities, floorY, life: 0.5, maxLife: 0.5 };
    }

    const posAttr = burst.points.geometry.attributes.position as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const velArr = burst.velocities;
    const speedMult = isKill ? 1.35 : isHeadshot ? 1.2 : 0.9;

    for (let i = 0; i < count; i++) {
      const o = i * 3;
      posArr[o] = pos.x + (Math.random() - 0.5) * 0.14;
      posArr[o + 1] = pos.y + (Math.random() - 0.5) * 0.14;
      posArr[o + 2] = pos.z + (Math.random() - 0.5) * 0.14;

      if (i < 14) {
        // Ballistic exit-cone blood spray along bullet trajectory
        const fwd = (3.4 + Math.random() * 5.6) * speedMult;
        velArr[o] = bulletDir.x * fwd + (Math.random() - 0.5) * 2.6;
        velArr[o + 1] = bulletDir.y * fwd + Math.random() * 2.4 + 0.5;
        velArr[o + 2] = bulletDir.z * fwd + (Math.random() - 0.5) * 2.6;
      } else {
        // Radial entry splatter mist & heavy droplets
        velArr[o] = (Math.random() - 0.5) * 4.4 * speedMult;
        velArr[o + 1] = (Math.random() * 2.8 + 0.4) * speedMult;
        velArr[o + 2] = (Math.random() - 0.5) * 4.4 * speedMult;
      }
    }
    posAttr.needsUpdate = true;

    const mat = burst.points.material as THREE.PointsMaterial;
    mat.color.setHex(isHeadshot ? 0x990c0c : isKill ? 0x7f0707 : 0x6b0505);
    mat.size = isKill || isHeadshot ? 0.25 : 0.20;
    mat.opacity = 0.96;
    burst.points.visible = true;
    burst.floorY = floorY + 0.03;
    burst.maxLife = isKill ? 0.56 : 0.44;
    burst.life = burst.maxLife;
    this.bloodBursts.push(burst);
  }

  private spawnBloodPool(pos: THREE.Vector3, maxRadius: number): void {
    if (this.bloodPools.length >= 26) {
      const oldest = this.bloodPools.shift();
      if (oldest) {
        oldest.mesh.visible = false;
        this.bloodPoolPool.push(oldest);
      }
    }

    let pool = this.bloodPoolPool.pop();
    if (!pool) {
      const mesh = new THREE.Mesh(this.sharedBloodPoolGeo, this.sharedBloodPoolMat);
      this.scene.add(mesh);
      pool = { mesh, age: 0, maxRadius, life: 18 };
    }

    pool.mesh.position.set(pos.x, pos.y + 0.025, pos.z);
    pool.mesh.scale.set(0.08, 1, 0.08);
    pool.mesh.visible = true;
    pool.age = 0;
    pool.maxRadius = maxRadius;
    pool.life = 17.5;
    this.bloodPools.push(pool);
  }

  private updateBloodEffects(dt: number): void {
    for (let i = this.bloodBursts.length - 1; i >= 0; i--) {
      const b = this.bloodBursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        b.points.visible = false;
        this.bloodBurstPool.push(b);
        const last = this.bloodBursts.length - 1;
        if (i !== last) this.bloodBursts[i] = this.bloodBursts[last];
        this.bloodBursts.pop();
        continue;
      }

      const posAttr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const vels = b.velocities;
      for (let k = 0; k < posAttr.count; k++) {
        const o = k * 3;
        if (arr[o + 1] > b.floorY || vels[o + 1] > 0) {
          vels[o + 1] -= 13.5 * dt;
          arr[o] += vels[o] * dt;
          arr[o + 1] += vels[o + 1] * dt;
          arr[o + 2] += vels[o + 2] * dt;
          if (arr[o + 1] <= b.floorY) {
            arr[o + 1] = b.floorY;
            vels[o] *= 0.2;
            vels[o + 1] = 0;
            vels[o + 2] *= 0.2;
          }
        }
      }
      posAttr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(0, (b.life / b.maxLife) * 0.95);
    }

    for (let i = this.bloodPools.length - 1; i >= 0; i--) {
      const p = this.bloodPools[i];
      p.age += dt;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        this.bloodPoolPool.push(p);
        const last = this.bloodPools.length - 1;
        if (i !== last) this.bloodPools[i] = this.bloodPools[last];
        this.bloodPools.pop();
        continue;
      }
      const growT = Math.min(1, p.age / 1.45);
      const easeGrow = 1 - Math.pow(1 - growT, 2.2);
      const shrinkT = p.life < 1.2 ? Math.max(0, p.life / 1.2) : 1;
      const r = (0.10 + (p.maxRadius - 0.10) * easeGrow) * shrinkT;
      p.mesh.scale.set(r, 1, r * 0.88);
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.recycleProjectileAt(i);
        continue;
      }

      // Gravity bullet drop
      p.vel.y -= 9.81 * dt;
      const stepDist = p.vel.length() * dt;
      _vecA.copy(p.vel).normalize();

      // World geometry check
      const worldHitDist = raycastWorldSegment(this.mapId, p.pos, _vecA, stepDist, this.worldMap.colliders);
      let consumed = false;

      // Bot hitbox check (closest intersection <= worldHitDist)
      let bestHitT = worldHitDist;
      let hitBot: BotActor | null = null;
      let hitPart: HitPart = 'chest';

      for (const b of this.bots) {
        if (!b.alive) continue;
        if (this.mode === 'ffa' || this.settings.friendlyFire) {
          if (b.id === p.ownerId) continue;
        } else if (b.team === p.ownerTeam) {
          continue;
        }

        // Near-miss projectile suppression so suppressive fire pins opposing bots
        const btx = b.position.x - p.pos.x;
        const bty = b.position.y + 1.0 - p.pos.y;
        const btz = b.position.z - p.pos.z;
        const projT = Math.max(0, Math.min(worldHitDist, btx * _vecA.x + bty * _vecA.y + btz * _vecA.z));
        const nearDx = btx - _vecA.x * projT;
        const nearDy = bty - _vecA.y * projT;
        const nearDz = btz - _vecA.z * projT;
        if (nearDx * nearDx + nearDy * nearDy + nearDz * nearDz < 9.0) {
          b.underFireTimer = Math.max(b.underFireTimer, 1.35);
        }

        // Per-part hit test (head, chest, abdomen, arms, legs), skipped for rounds that miss the bounding sphere.
        // A guest's round is tested against where the soldier was when the guest saw it (lag compensation).
        const past = p.rewind > 0 ? this.netPoseAt(b.id, this.elapsedSec - p.rewind) : null;
        if (past) boundCenter(past.x, past.y, past.z, past.yaw, past.stance, _bound);
        else boundCenter(b.position.x, b.position.y, b.position.z, b.yaw, b.stance, _bound);
        if (raySphereHit(p.pos, _vecA, _bound.x, _bound.y, _bound.z, GAME_TUNING.hitbox.boundRadius, bestHitT) !== null) {
          const hit = rayHitboxes(p.pos, _vecA, bestHitT, past ? this.pastHitboxes(past, false) : this.botHitboxes(b));
          if (hit && hit.t < bestHitT) {
            bestHitT = hit.t;
            hitBot = b;
            hitPart = hit.part;
          }
        }
      }

      // Player hitbox check for hostile rounds (and stray friendly rounds when FF is ON)
      const canHitPlayer =
        this.mode === 'ffa' || this.settings.friendlyFire
          ? p.ownerId !== 'player'
          : p.ownerTeam === 'enemy';
      if (canHitPlayer && p.damage > 0 && !this.playerDown) {
        const pastP = p.rewind > 0 ? this.netPoseAt('player', this.elapsedSec - p.rewind) : null;
        if (pastP) boundCenter(pastP.x, pastP.y, pastP.z, pastP.yaw, pastP.stance, _bound);
        else boundCenter(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerYaw + Math.PI, this.stance, _bound);
        const nearPlayer =
          raySphereHit(p.pos, _vecA, _bound.x, _bound.y, _bound.z, GAME_TUNING.hitbox.boundRadius + 0.4, bestHitT) !== null;
        const playerHit = nearPlayer ? rayHitboxes(p.pos, _vecA, bestHitT, pastP ? this.pastHitboxes(pastP, true) : this.playerHitboxes()) : null;
        if (playerHit && playerHit.t < bestHitT) {
          _vecD.copy(p.pos).addScaledVector(_vecA, playerHit.t);
          const mult = playerHit.part === 'head' ? p.headMult : this.partDamageMult(playerHit.part);
          this.applyPlayerDamage(p.damage * mult, _vecD, true, p.ownerId, playerHit.part);
          this.recycleProjectileAt(i);
          continue;
        }

        if (p.ownerTeam === 'enemy' && this.mode === 'defense' && this.defenseCore && !hitBot) {
          _vecB.set(this.defenseCore.pos.x, this.defenseCore.pos.y + 1.35, this.defenseCore.pos.z);
          const coreT = raySphereHit(p.pos, _vecA, _vecB.x, _vecB.y, _vecB.z, 1.15, bestHitT);
          if (coreT !== null && coreT < bestHitT) {
            _vecD.copy(p.pos).addScaledVector(_vecA, coreT);
            this.spawnSparks(_vecD, 0xf59e0b);
            this.defenseCoreHp = Math.max(0, this.defenseCoreHp - p.damage * 0.75);
            this.defenseCoreHitTimer = 1.1;
            this.recycleProjectileAt(i);
            if (this.defenseCoreHp <= 0) {
              this.endMatch('defeat');
            }
            continue;
          }
        }
      }

      if (hitBot) {
        const mult = hitPart === 'head' ? p.headMult : this.partDamageMult(hitPart);
        const dmg = Math.round(p.damage * mult);
        _vecD.copy(p.pos).addScaledVector(_vecA, bestHitT);
        const matchEnded = this.applyDamageToBot(hitBot, dmg, _vecD, _vecA, hitPart, {
          isPlayer: p.isPlayer,
          ownerId: p.ownerId,
          ownerTeam: p.ownerTeam,
        });
        if (matchEnded) {
          this.recycleProjectileAt(i);
          return;
        }
        consumed = true;
      } else if (worldHitDist < stepDist) {
        _vecD.copy(p.pos).addScaledVector(_vecA, worldHitDist);
        this.spawnSparks(_vecD, 0x38bdf8);
        // Near-impact suppression: nearby bots drop prone under incoming gunfire
        for (const b of this.bots) {
          if (!b.alive) continue;
          if (this.mode === 'ffa' ? b.id === p.ownerId : b.team === p.ownerTeam) continue;
          if (b.position.distanceToSquared(_vecD) < 25) {
            b.alertTimer = Math.max(b.alertTimer, 5.5);
            b.underFireTimer = 2.6;
            b.coverSearchTimer = Math.min(b.coverSearchTimer, 0.2);
            b.coverEvalTimer = 0;
            if (b.proneCooldown <= 0 && b.stance !== 'prone' && Math.random() < 0.78) {
              b.stance = 'prone';
              b.proneTimer = 1.4 + Math.random() * 1.1;
              b.proneCooldown = 5.0;
            }
          }
        }
        consumed = true;
      }

      if (consumed) {
        this.recycleProjectileAt(i);
      } else {
        p.pos.addScaledVector(p.vel, dt);
        p.mesh.position.copy(p.pos);
        _vecB.copy(p.pos).add(_vecA);
        p.mesh.lookAt(_vecB);
      }
    }
  }

  /** Damage multiplier of a body part (heads use the weapon's own headMultiplier instead). */
  private partDamageMult(part: HitPart): number {
    const m = GAME_TUNING.damage.partMultiplier;
    const g = hitGroup(part);
    return g === 'arm' ? m.arm : g === 'leg' ? m.leg : g === 'abdomen' ? m.abdomen : m.chest;
  }

  /** Limb wounds last for the rest of the life / round; a grenade blast may wound the legs. */
  private applyWound(target: { legWound: number; armWound: number }, part: HitPart | null, explosive: boolean): void {
    const g = part ? hitGroup(part) : null;
    if (g === 'leg' || (explosive && Math.random() < GAME_TUNING.damage.grenadeLegWoundChance)) target.legWound = 1;
    if (g === 'arm') target.armWound = 1;
  }

  /** Hit parts of a bot this frame (computed once per frame and cached). */
  private botHitboxes(b: BotActor): Hitbox[] {
    let e = this.hitboxCache.get(b.id);
    if (!e) {
      e = { frame: -1, boxes: [] };
      this.hitboxCache.set(b.id, e);
    }
    if (e.frame !== this.hitFrame) {
      e.frame = this.hitFrame;
      getHitboxes(
        {
          x: b.position.x,
          y: b.position.y,
          z: b.position.z,
          yaw: b.yaw,
          stance: b.stance,
          moving: Math.hypot(b.velocity.x, b.velocity.z) > 0.28,
          sprinting: b.sprinting,
          walkPhase: b.walkPhase,
          throwK: b.throwAnimTimer > 0 ? 1 - b.throwAnimTimer / 0.42 : null,
          ads: b.adsBlend,
          reload: b.reloadTimer > 0 ? 1 - b.reloadTimer / Math.max(0.01, b.reloadTotal) : null,
          looting: b.lootTimer > 0,
          lean: 0,
        },
        e.boxes
      );
    }
    return e.boxes;
  }

  /**
   * Hit parts of the player: the same body as the bots, shifted so the head sits at the camera
   * (eye height and lean included), since the player sees the world from their own head.
   */
  private playerHitboxes(): Hitbox[] {
    let e = this.hitboxCache.get('player');
    if (!e) {
      e = { frame: -1, boxes: [] };
      this.hitboxCache.set('player', e);
    }
    if (e.frame === this.hitFrame) return e.boxes;
    e.frame = this.hitFrame;
    const pose = {
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.playerYaw + Math.PI,
      stance: this.stance,
      moving: Math.hypot(this.playerVel.x, this.playerVel.z) > 0.28,
      sprinting: this.playerSprinting,
      walkPhase: this.walkBobPhase,
      throwK: null,
      ads: this.adsBlend,
      lean: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    };
    const head = getHitboxes(pose, e.boxes)[0];
    pose.offsetX = this.playerPos.x - head.ax;
    pose.offsetY = this.playerPos.y + this.currentEyeHeight - 0.04 - head.ay;
    pose.offsetZ = this.playerPos.z - head.az;
    pose.lean = this.appliedLean;
    getHitboxes(pose, e.boxes);
    return e.boxes;
  }

  private applyDamageToBot(
    hitBot: BotActor,
    dmg: number,
    impactPos: THREE.Vector3,
    impulseDir: THREE.Vector3,
    part: HitPart | null,
    attacker: { isPlayer: boolean; ownerId: string; ownerTeam: 'ally' | 'enemy' },
    isExplosive = false
  ): boolean {
    // Elimination: once the round is decided nobody else can be hurt until the next round.
    if (this.mode === 'annihilation' && this.elimRoundOver) return false;
    // Spawn protection (CTF): no damage for a few seconds after respawning.
    if (this.spawnProtect.has(hitBot.id)) return false;
    this.ctfBotPick.delete(hitBot.id);
    const isHeadshot = part === 'head';
    // Chest plate soaks part of chest hits until it is used up (not grenades: part is null for blasts).
    const soaked = absorbWithArmor(dmg, part, hitBot.armor);
    hitBot.armor = soaked.armor;
    dmg = Math.round(soaked.damage);
    this.applyWound(hitBot, part, isExplosive);
    hitBot.lootTimer = 0;
    hitBot.hp -= dmg;
    hitBot.alertTimer = 6.0;
    hitBot.hitFlashTimer = 0.14;

    const isLethalHit = hitBot.hp <= 0;
    this.spawnBloodSplatter(impactPos, impulseDir, hitBot.position.y, isHeadshot, isLethalHit);
    if (this.net?.role === 'host') {
      if (hitBot.remoteCid) this.netNotifyRemoteHp(hitBot, impactPos, attacker.ownerId);
      if (attacker.ownerId.startsWith('p:')) this.netNotifyShooter(attacker.ownerId.slice(2), isHeadshot, isLethalHit);
      if (isLethalHit) this.netBroadcastKill(attacker.ownerId, attacker.ownerTeam, hitBot.id, hitBot.team, isHeadshot, isExplosive);
    }

    if (isLethalHit) {
      hitBot.alive = false;
      hitBot.group.visible = true;
      hitBot.deathTimer = 0;
      hitBot.deathStartY = hitBot.bodyPivot.position.y;
      hitBot.deathStartPitch = hitBot.bodyPivot.rotation.x;

      const fwdDot = impulseDir.x * Math.sin(hitBot.yaw) + impulseDir.z * Math.cos(hitBot.yaw);
      if (fwdDot < -0.15) {
        hitBot.deathFallPitch = -1.52;
      } else if (fwdDot > 0.15) {
        hitBot.deathFallPitch = 1.52;
      } else {
        hitBot.deathFallPitch = Math.random() < 0.5 ? -1.52 : 1.52;
      }
      hitBot.deathFallRoll = (Math.random() - 0.5) * 0.72;

      this.spawnBloodPool(hitBot.position, isHeadshot || isExplosive ? 0.8 : 0.62);
      this.audio.playBodyImpact(hitBot.position.distanceTo(this.playerPos), true, hitBot.position);

      hitBot.respawnTimer =
        this.mode === 'ctf'
          ? GAME_TUNING.ctf.respawnSec
          : this.mode === 'domination'
          ? 15.0
          : this.mode === 'tdm'
            ? 12.0
            : this.mode === 'ffa'
              ? 7.5
              : 9999;

      const isFriendlyFireHit = this.mode !== 'ffa' && hitBot.team === attacker.ownerTeam;
      if (attacker.isPlayer) {
        if (isFriendlyFireHit) {
          this.pushKillFeed(
            isExplosive ? tx('味方ユニットを手榴弾で誤射排除 (FF)', 'You killed a teammate with a grenade (FF)') : tx('味方ユニットを誤射排除 (FF)', 'You killed a teammate (FF)'),
            isHeadshot,
            false
          );
        } else {
          this.kills += 1;
          this.pushKillFeed(
            this.mode === 'ffa'
              ? isExplosive
                ? tx('ライバルを手榴弾で排除', 'Rival killed with a grenade')
                : isHeadshot
                  ? tx('ライバルをヘッドショット排除', 'Rival killed — headshot')
                  : tx('ライバルを排除', 'Rival killed')
              : isExplosive
                ? tx('敵ユニットを手榴弾で排除', 'Enemy killed with a grenade')
                : isHeadshot
                  ? tx('敵ユニットをヘッドショット排除', 'Enemy killed — headshot')
                  : tx('敵ユニットを排除', 'Enemy killed'),
            isHeadshot,
            true
          );
        }
      } else if (this.mode !== 'ffa' && !(this.net && (attacker.ownerId.startsWith('p:') || hitBot.remoteCid))) {
        if (attacker.ownerTeam === 'ally' && hitBot.team === 'enemy') {
          this.pushKillFeed(tx('味方部隊が敵ユニットを排除', 'Your squad killed an enemy'), isHeadshot, true);
        } else if (attacker.ownerTeam === 'ally' && hitBot.team === 'ally') {
          this.pushKillFeed(tx('味方同士の誤射が発生 (FF)', 'Friendly fire between teammates (FF)'), false, false);
        } else if (hitBot.team === 'ally') {
          this.pushKillFeed(tx('味方ユニットがダウン', 'A teammate is down'), false, false);
        } else if (attacker.ownerTeam === 'enemy' && hitBot.team === 'enemy') {
          this.pushKillFeed(tx('敵部隊同士の誤射が発生 (FF)', 'Enemy friendly fire (FF)'), false, true);
        }
      }

      if (this.mode === 'tdm') {
        if (hitBot.team === 'enemy' && attacker.ownerTeam === 'ally') {
          this.tdmAllyScore += 1;
          if (this.tdmAllyScore >= this.tdmTargetScore) {
            this.endMatch('victory');
            return true;
          }
        } else if (hitBot.team === 'ally' && attacker.ownerTeam === 'enemy') {
          this.tdmEnemyScore += 1;
          if (this.tdmEnemyScore >= this.tdmTargetScore) {
            this.endMatch('defeat');
            return true;
          }
        }
      } else if (this.mode === 'ffa') {
        if (attacker.isPlayer) {
          if (this.kills >= this.ffaTargetScore) {
            this.endMatch('victory');
            return true;
          }
        } else if (attacker.ownerId !== 'player') {
          const nextScore = (this.ffaScores.get(attacker.ownerId) ?? 0) + 1;
          this.ffaScores.set(attacker.ownerId, nextScore);
          if (nextScore >= 20 && this.ffaLeaderMilestone < 20) {
            this.ffaLeaderMilestone = 20;
            this.pushKillFeed(tx(`警戒: 首位AIが ${nextScore} 撃破に到達！`, `Warning: the leading AI has ${nextScore} kills!`), false, false);
          } else if (nextScore >= 15 && this.ffaLeaderMilestone < 15) {
            this.ffaLeaderMilestone = 15;
            this.pushKillFeed(tx(`首位AIが ${nextScore} 撃破に到達`, `The leading AI has ${nextScore} kills`), false, false);
          }
          if (nextScore >= this.ffaTargetScore) {
            this.endMatch('defeat');
            return true;
          }
        }
      }

      this.ctfBotPick.delete(hitBot.id);
      const carried = flagCarriedBy(this.ctfFlags, hitBot.id);
      if (carried) this.dropCtfFlag(carried, hitBot.position, hitBot.team === 'ally');
      return false;
    }

    const isFriendlyFireHit = this.mode !== 'ffa' && hitBot.team === attacker.ownerTeam;
    hitBot.underFireTimer = 3.6;
    hitBot.coverSearchTimer = 0;
    hitBot.coverEvalTimer = 0;
    if (!isFriendlyFireHit) {
      if (attacker.isPlayer) {
        if (!hitBot.contactPos) {
          hitBot.contactPos = new THREE.Vector3(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
        } else {
          hitBot.contactPos.set(this.playerPos.x, this.playerPos.y + 1.05, this.playerPos.z);
        }
        hitBot.contactTargetYaw = this.playerYaw + Math.PI;
        hitBot.contactTimer = 6.5;
      } else {
        const shooter = this.bots.find((sb) => sb.id === attacker.ownerId && sb.alive);
        if (shooter) {
          if (!hitBot.contactPos) {
            hitBot.contactPos = new THREE.Vector3(shooter.position.x, shooter.position.y + 1.05, shooter.position.z);
          } else {
            hitBot.contactPos.set(shooter.position.x, shooter.position.y + 1.05, shooter.position.z);
          }
          hitBot.contactTargetYaw = shooter.yaw;
          hitBot.contactTimer = 6.5;
        }
      }
    }
    if (hitBot.stance === 'stand') {
      hitBot.stance = 'crouch';
    }
    hitBot.fireCooldown = Math.max(hitBot.fireCooldown, 0.24);
    if (attacker.isPlayer) {
      this.audio.playBodyImpact(hitBot.position.distanceTo(this.playerPos), false, hitBot.position);
    }
    return false;
  }

  private throwGrenade(kind: GrenadeKind): void {
    if (this.playerDown || this.vaultState || this.looting || this.grenadeThrowCooldown > 0) return;
    if (kind === 'frag') {
      if (this.fragGrenades <= 0) return;
      this.fragGrenades -= 1;
    } else {
      if (this.smokeGrenades <= 0) return;
      this.smokeGrenades -= 1;
    }

    this.grenadeThrowCooldown = 0.65;
    this.bandaging = false;
    this.recoilKickZ = Math.max(this.recoilKickZ, 0.036);
    this.audio.playGrenadePinAndThrow();

    _camFwd.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    _camRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    _camUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion).normalize();

    const desiredOrigin = new THREE.Vector3()
      .copy(this.camera.position)
      .addScaledVector(_camFwd, 0.45)
      .addScaledVector(_camRight, 0.14)
      .addScaledVector(_camUp, -0.06);
    const toOrigin = _vecA.copy(desiredOrigin).sub(this.camera.position);
    const toLen = toOrigin.length();
    if (toLen > 0.01) {
      toOrigin.multiplyScalar(1 / toLen);
      const wallT = raycastWorldSegment(this.mapId, this.camera.position, toOrigin, toLen + 0.12, this.worldMap.colliders);
      if (wallT < toLen + 0.12) {
        desiredOrigin.copy(this.camera.position).addScaledVector(toOrigin, Math.max(0.08, wallT - 0.12));
      }
    }

    const vel = new THREE.Vector3()
      .copy(_camFwd)
      .multiplyScalar(19.2)
      .addScaledVector(this.playerVel, 0.35);
    vel.y += 3.2;

    const mesh =
      kind === 'frag'
        ? new THREE.Mesh(this.sharedFragGeo, this.sharedFragMat)
        : new THREE.Mesh(this.sharedSmokeCanGeo, this.sharedSmokeCanMat);
    if (kind === 'frag') {
      mesh.scale.set(1, 1.24, 1);
    }
    mesh.castShadow = true;
    mesh.position.copy(desiredOrigin);
    this.scene.add(mesh);

    if (this.net?.role === 'client') {
      this.net.session.sendRaw({
        t: 'ev',
        e: { k: 'nade', g: kind === 'frag' ? 0 : 1, o: [r2(desiredOrigin.x), r2(desiredOrigin.y), r2(desiredOrigin.z)], v: [r2(vel.x), r2(vel.y), r2(vel.z)] },
      });
    }
    this.thrownGrenades.push({
      visualOnly: this.net?.role === 'client',
      kind,
      pos: desiredOrigin,
      vel,
      fuseTimer: kind === 'frag' ? 3.0 : 1.1,
      bounces: 0,
      spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      mesh,
      ownerId: 'player',
      ownerTeam: 'ally',
      isPlayer: true,
    });
  }

  private hasNearbySmokeCloud(pos: THREE.Vector3, minDist: number): boolean {
    const minSq = minDist * minDist;
    for (const sc of this.smokeClouds) {
      const dx = sc.center.x - pos.x;
      const dz = sc.center.z - pos.z;
      if (dx * dx + dz * dz < minSq) return true;
    }
    for (const g of this.thrownGrenades) {
      if (g.kind !== 'smoke') continue;
      const dx = g.pos.x - pos.x;
      const dz = g.pos.z - pos.z;
      if (dx * dx + dz * dz < minSq) return true;
    }
    return false;
  }

  private countFriendlyNear(
    pos: THREE.Vector3,
    team: 'ally' | 'enemy',
    selfId: string,
    radius: number
  ): number {
    let count = 0;
    const rSq = radius * radius;
    if (this.mode !== 'ffa' && team === 'ally' && !this.playerDown) {
      if (this.playerPos.distanceToSquared(pos) < rSq) count += 1;
    }
    for (const b of this.bots) {
      if (!b.alive) continue;
      if (b.id === selfId) {
        if (b.position.distanceToSquared(pos) < rSq) count += 1;
        continue;
      }
      if (this.mode !== 'ffa' && b.team === team && b.position.distanceToSquared(pos) < rSq) {
        count += 1;
      }
    }
    return count;
  }

  private botThrowGrenade(bot: BotActor, kind: GrenadeKind, targetPos: THREE.Vector3): boolean {
    if (kind === 'frag' && bot.fragGrenades <= 0) return false;
    if (kind === 'smoke' && bot.smokeGrenades <= 0) return false;

    const fwdX = Math.sin(bot.yaw);
    const fwdZ = Math.cos(bot.yaw);
    const rightX = fwdZ;
    const rightZ = -fwdX;
    const handY = bot.position.y + (bot.stance === 'crouch' ? 1.18 : 1.50);
    const origin = new THREE.Vector3(
      bot.position.x + fwdX * 0.44 + rightX * 0.22,
      handY,
      bot.position.z + fwdZ * 0.44 + rightZ * 0.22
    );

    const spread = kind === 'frag' ? 0.95 : 1.35;
    const aimX = targetPos.x + (Math.random() - 0.5) * spread;
    const aimZ = targetPos.z + (Math.random() - 0.5) * spread;
    const dx = aimX - origin.x;
    const dz = aimZ - origin.z;
    const horizDist = Math.hypot(dx, dz);
    if (horizDist < 4.5 || horizDist > 38) return false;

    const dy = targetPos.y + 0.15 - origin.y;
    const gravity = 16.5;
    let flightT = THREE.MathUtils.clamp(horizDist / (kind === 'frag' ? 16.0 : 15.2), 0.58, 2.05);
    let vx = dx / flightT;
    let vz = dz / flightT;
    let vy = (dy + 0.5 * gravity * flightT * flightT) / flightT;

    // Verify immediate throw corridor is clear of walls/ceilings; fall back to flatter arc indoors
    const launchDir = _vecD.set(vx, vy, vz);
    const launchSpeed = launchDir.length();
    if (launchSpeed < 0.1) return false;
    launchDir.multiplyScalar(1 / launchSpeed);
    let wallClear = raycastWorldSegment(this.mapId, origin, launchDir, 2.4, this.worldMap.colliders);
    if (wallClear < 2.1) {
      flightT = THREE.MathUtils.clamp(horizDist / 21.5, 0.42, 1.35);
      vx = dx / flightT;
      vz = dz / flightT;
      vy = (dy + 0.5 * gravity * flightT * flightT) / flightT;
      launchDir.set(vx, vy, vz).normalize();
      wallClear = raycastWorldSegment(this.mapId, origin, launchDir, 2.1, this.worldMap.colliders);
      if (wallClear < 1.8) return false;
    }

    if (kind === 'frag') {
      bot.fragGrenades -= 1;
    } else {
      bot.smokeGrenades -= 1;
    }
    bot.grenadeCooldown = 7.5 + Math.random() * 4.5;
    bot.throwAnimTimer = 0.42;
    bot.fireCooldown = Math.max(bot.fireCooldown, 0.55);
    bot.yaw = Math.atan2(dx, dz);

    this.audio.playGrenadePinAndThrow(bot.position.distanceTo(this.playerPos), bot.position);

    const mesh =
      kind === 'frag'
        ? new THREE.Mesh(this.sharedFragGeo, this.sharedFragMat)
        : new THREE.Mesh(this.sharedSmokeCanGeo, this.sharedSmokeCanMat);
    if (kind === 'frag') {
      mesh.scale.set(1, 1.24, 1);
    }
    mesh.castShadow = true;
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.thrownGrenades.push({
      kind,
      pos: origin,
      vel: new THREE.Vector3(vx, vy, vz),
      fuseTimer: kind === 'frag' ? 2.75 : 1.05,
      bounces: 0,
      spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      mesh,
      ownerId: bot.id,
      ownerTeam: bot.team,
      isPlayer: false,
    });
    return true;
  }

  private updateGrenades(dt: number): void {
    if (this.grenadeThrowCooldown > 0) {
      this.grenadeThrowCooldown = Math.max(0, this.grenadeThrowCooldown - dt);
    }

    const radius = 0.075;
    for (let i = this.thrownGrenades.length - 1; i >= 0; i--) {
      const g = this.thrownGrenades[i];
      g.fuseTimer -= dt;
      g.vel.y -= 16.5 * dt;

      // Axis-separated movement with wall & floor bounce
      const dx = g.vel.x * dt;
      if (Math.abs(dx) > 1e-5) {
        _vecA.set(dx > 0 ? 1 : -1, 0, 0);
        const hitX = raycastWorldSegment(this.mapId, g.pos, _vecA, Math.abs(dx) + radius, this.worldMap.colliders);
        if (hitX < Math.abs(dx) + radius) {
          g.pos.x += (dx > 0 ? 1 : -1) * Math.max(0, hitX - radius);
          const speed = Math.abs(g.vel.x);
          g.vel.x = -g.vel.x * 0.44;
          g.vel.z *= 0.72;
          if (speed > 1.8 && g.bounces < 6) {
            g.bounces += 1;
            this.audio.playGrenadeBounce(g.pos.distanceTo(this.playerPos), g.pos);
          }
        } else {
          g.pos.x += dx;
        }
      }

      const dz = g.vel.z * dt;
      if (Math.abs(dz) > 1e-5) {
        _vecA.set(0, 0, dz > 0 ? 1 : -1);
        const hitZ = raycastWorldSegment(this.mapId, g.pos, _vecA, Math.abs(dz) + radius, this.worldMap.colliders);
        if (hitZ < Math.abs(dz) + radius) {
          g.pos.z += (dz > 0 ? 1 : -1) * Math.max(0, hitZ - radius);
          const speed = Math.abs(g.vel.z);
          g.vel.z = -g.vel.z * 0.44;
          g.vel.x *= 0.72;
          if (speed > 1.8 && g.bounces < 6) {
            g.bounces += 1;
            this.audio.playGrenadeBounce(g.pos.distanceTo(this.playerPos), g.pos);
          }
        } else {
          g.pos.z += dz;
        }
      }

      const dy = g.vel.y * dt;
      const sup = getSupportHeightAt(this.mapId, g.pos.x, g.pos.y, g.pos.z, this.worldMap.walkables);
      const floorY = sup.y + radius;
      if (dy > 1e-5) {
        _vecA.set(0, 1, 0);
        const ceilHit = raycastWorldSegment(this.mapId, g.pos, _vecA, dy + radius, this.worldMap.colliders);
        if (ceilHit < dy + radius) {
          g.pos.y += Math.max(0, ceilHit - radius);
          g.vel.y = -g.vel.y * 0.35;
        } else {
          g.pos.y += dy;
        }
      } else {
        let nextY = g.pos.y + dy;
        if (Math.abs(dy) > 1e-5) {
          _vecA.set(0, -1, 0);
          const slabHit = raycastWorldSegment(this.mapId, g.pos, _vecA, Math.abs(dy) + radius, this.worldMap.colliders);
          if (slabHit < Math.abs(dy) + radius) {
            nextY = Math.max(nextY, g.pos.y - Math.max(0, slabHit - radius));
          }
        }
        if (nextY <= floorY) {
          g.pos.y = floorY;
          const impactVy = Math.abs(g.vel.y);
          if (impactVy > 1.35) {
            g.vel.y = impactVy * 0.36;
            g.vel.x *= 0.64;
            g.vel.z *= 0.64;
            if (g.bounces < 6) {
              g.bounces += 1;
              this.audio.playGrenadeBounce(g.pos.distanceTo(this.playerPos), g.pos);
            }
          } else {
            g.vel.y = 0;
            g.vel.x *= Math.max(0, 1 - 6.5 * dt);
            g.vel.z *= Math.max(0, 1 - 6.5 * dt);
          }
        } else {
          g.pos.y = nextY;
        }
      }

      const speed = g.vel.length();
      g.mesh.position.copy(g.pos);
      if (speed > 0.25) {
        g.mesh.rotateOnAxis(g.spinAxis, Math.min(18, speed * 1.6) * dt);
      }

      if (g.fuseTimer <= 0) {
        const detPos = g.pos.clone();
        const kind = g.kind;
        const owner = { isPlayer: g.isPlayer, ownerId: g.ownerId, ownerTeam: g.ownerTeam };
        const visualOnly = g.visualOnly === true;
        this.scene.remove(g.mesh);
        this.thrownGrenades.splice(i, 1);
        if (kind === 'frag') {
          this.detonateFragGrenade(detPos, owner, visualOnly);
        } else {
          this.detonateSmokeGrenade(detPos);
        }
      }
    }
  }

  private detonateFragGrenade(
    center: THREE.Vector3,
    owner: { isPlayer: boolean; ownerId: string; ownerTeam: 'ally' | 'enemy' } = {
      isPlayer: true,
      ownerId: 'player',
      ownerTeam: 'ally',
    },
    visualOnly = false
  ): void {
    const distToPlayer = center.distanceTo(this.playerPos);
    this.audio.playExplosion(distToPlayer, center);

    this.spawnSparks(center, 0xff7b1a);
    _vecD.copy(center).setY(center.y + 0.35);
    this.spawnSparks(_vecD, 0xfacc15);
    _vecD.copy(center).setY(center.y + 0.2);
    this.spawnSparks(_vecD, 0x334155);

    const mat = new THREE.MeshBasicMaterial({
      color: 0xff8a1c,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.sharedBlastSphereGeo, mat);
    mesh.position.copy(center);
    mesh.scale.setScalar(0.35);
    this.scene.add(mesh);

    const light = new THREE.PointLight(0xff7722, 8.5, 22);
    light.position.set(center.x, center.y + 0.45, center.z);
    this.scene.add(light);

    this.explosionFlashes.push({
      mesh,
      mat,
      light,
      age: 0,
      duration: 0.44,
    });

    if (distToPlayer < 24) {
      const shake = (1 - distToPlayer / 24) * 0.045;
      this.recoilPitchOffset += (Math.random() - 0.35) * shake;
      this.recoilYawOffset += (Math.random() - 0.5) * shake;
    }

    if (visualOnly) return;
    const blastOrigin = _vecB.set(center.x, center.y + 0.18, center.z);
    const maxRadius = 8.8;

    for (const b of this.bots) {
      if (!b.alive) continue;
      if (this.mode !== 'ffa' && !this.settings.friendlyFire && b.team === owner.ownerTeam) continue;

      const targetCenter = _vecC.set(b.position.x, b.position.y + (b.stance === 'prone' ? 0.28 : 0.95), b.position.z);
      const dist = blastOrigin.distanceTo(targetCenter);
      if (dist > maxRadius) continue;

      let dmg = dist <= 3.6 ? 135 : 135 * Math.max(0, 1 - (dist - 3.6) / (maxRadius - 3.6 + 0.2));
      const dir = _vecE.copy(targetCenter).sub(blastOrigin).multiplyScalar(1 / Math.max(0.001, dist));
      const wallHit = raycastWorldSegment(this.mapId, blastOrigin, dir, dist, this.worldMap.colliders);
      if (wallHit < dist - 0.35) {
        dmg *= 0.26;
      }

      const finalDmg = Math.round(dmg);
      if (finalDmg < 6) continue;

      const ended = this.applyDamageToBot(b, finalDmg, targetCenter, dir, null, owner, true);
      if (ended) return;
    }

    const canHitPlayer =
      owner.isPlayer || this.mode === 'ffa' || owner.ownerTeam === 'enemy' || this.settings.friendlyFire;
    if (canHitPlayer && !this.playerDown) {
      const playerTorso = _vecC.set(this.playerPos.x, this.playerPos.y + this.currentEyeHeight * 0.55, this.playerPos.z);
      const playerDist = blastOrigin.distanceTo(playerTorso);
      if (playerDist <= maxRadius) {
        let selfDmg =
          playerDist <= 3.4 ? 115 : 115 * Math.max(0, 1 - (playerDist - 3.4) / (maxRadius - 3.4 + 0.2));
        const dir = _vecE.copy(playerTorso).sub(blastOrigin).multiplyScalar(1 / Math.max(0.001, playerDist));
        const wallHit = raycastWorldSegment(this.mapId, blastOrigin, dir, playerDist, this.worldMap.colliders);
        if (wallHit < playerDist - 0.35) {
          selfDmg *= 0.22;
        }
        const finalSelfDmg = Math.round(selfDmg);
        if (finalSelfDmg >= 4) {
          this.applyPlayerDamage(finalSelfDmg, center, finalSelfDmg >= 22, owner.ownerId, null, true);
        }
      }
    }
  }

  private detonateSmokeGrenade(center: THREE.Vector3): void {
    this.audio.playSmokeHiss(center.distanceTo(this.playerPos), center);

    const group = new THREE.Group();
    group.position.set(center.x, center.y + 0.2, center.z);
    this.scene.add(group);

    const puffs: SmokePuff[] = [];
    const puffCount = 9;
    for (let i = 0; i < puffCount; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: i % 2 === 0 ? 0xd8dee6 : 0xcbd5e1,
        roughness: 0.96,
        metalness: 0.0,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedSmokePuffGeo, mat);
      const angle = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const dir =
        i === 0
          ? new THREE.Vector3(0, 0.45, 0)
          : new THREE.Vector3(Math.cos(angle), 0.18 + Math.random() * 0.42, Math.sin(angle)).normalize();
      const maxOffset = i === 0 ? 1.1 : 2.1 + Math.random() * 1.4;
      const baseScale = i === 0 ? 2.8 : 2.1 + Math.random() * 0.75;
      mesh.scale.setScalar(0.35);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
      group.add(mesh);
      puffs.push({ mesh, mat, dir, maxOffset, baseScale });
    }

    this.smokeClouds.push({
      center: new THREE.Vector3(center.x, center.y + 1.35, center.z),
      group,
      puffs,
      age: 0,
      duration: 15.0,
      currentRadius: 1.0,
      maxRadius: 5.0,
    });
  }

  private updateSmokeAndFlashes(dt: number): void {
    for (let i = this.explosionFlashes.length - 1; i >= 0; i--) {
      const ef = this.explosionFlashes[i];
      ef.age += dt;
      if (ef.age >= ef.duration) {
        this.scene.remove(ef.mesh);
        this.scene.remove(ef.light);
        ef.mat.dispose();
        this.explosionFlashes.splice(i, 1);
        continue;
      }
      const k = ef.age / ef.duration;
      const radius = 0.4 + Math.pow(k, 0.45) * 3.8;
      ef.mesh.scale.setScalar(radius);
      ef.mat.opacity = Math.max(0, (1 - k) * 0.88);
      ef.light.intensity = Math.max(0, (1 - k) * 8.5);
    }

    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.age += dt;
      if (sc.age >= sc.duration) {
        this.scene.remove(sc.group);
        for (const p of sc.puffs) {
          p.mat.dispose();
        }
        this.smokeClouds.splice(i, 1);
        continue;
      }

      const growT = Math.min(1, sc.age / 1.45);
      const easeGrow = 1 - Math.pow(1 - growT, 2.4);
      const remaining = sc.duration - sc.age;
      const fadeT = remaining < 3.0 ? Math.max(0, remaining / 3.0) : 1.0;

      sc.currentRadius = sc.maxRadius * (0.28 + 0.72 * easeGrow) * (remaining < 1.2 ? Math.max(0, remaining / 1.2) : 1);

      for (let k = 0; k < sc.puffs.length; k++) {
        const p = sc.puffs[k];
        p.mesh.position.copy(p.dir).multiplyScalar(p.maxOffset * easeGrow);
        const s = p.baseScale * (0.25 + 0.75 * easeGrow) * (1 + Math.sin(sc.age * 1.1 + k) * 0.05);
        p.mesh.scale.set(s, s * 0.82, s);
        p.mesh.rotation.y += dt * (k % 2 === 0 ? 0.14 : -0.11);
        p.mat.opacity = Math.min(0.82, growT * 0.82) * fadeT;
      }
    }
  }

  /**
   * What a bot's eye can see of a soldier standing at `feet`: its head and torso points are each checked
   * against walls, foliage, smoke and concealment (prone in grass / low under a net, far enough away).
   * Null when neither is visible; otherwise how many, whether the soldier is concealed, and where to aim.
   */
  private spotVisibility(
    eye: THREE.Vector3,
    feet: THREE.Vector3,
    headY: number,
    torsoY: number,
    stance: Stance,
    fired: boolean,
    /** Already tracking this target: one visible point is enough (saves the second raycast). */
    quick = false
  ): { count: number; concealed: boolean; dist: number; aim: THREE.Vector3 } | null {
    const sp = GAME_TUNING.bot.spot;
    const cg = this.worldMap.conceal;
    let count = 0;
    let concealed = false;
    let dist = 0;
    for (let k = 0; k < 2; k++) {
      const pt = (k === 0 ? _spotHead : _spotTorso).set(feet.x, feet.y + (k === 0 ? headY : torsoY), feet.z);
      const d = eye.distanceTo(pt);
      if (k === 0) dist = d;
      // concealment at the point (a muzzle flash gives it away)
      let hidden = false;
      let conc = false;
      if (!fired && d > sp.instantWithin) {
        if (stance === 'prone' && cg.onGrass(pt.x, pt.z) && (eye.y - pt.y) / d < sp.grassMaxSlope) {
          if (d > sp.hideBeyond) hidden = true;
          else conc = true;
        }
        if (cg.underNet(pt.x, pt.y, pt.z)) {
          if (stance !== 'stand' && d > sp.hideBeyond) hidden = true;
          else conc = true;
        }
        if (cg.inFoliage(pt.x, pt.y, pt.z)) conc = true;
      }
      if (hidden) continue;
      const dir = _spotDir.copy(pt).sub(eye).multiplyScalar(1 / Math.max(1e-4, d));
      const wall = raycastVisionSegment(this.mapId, eye, dir, d, this.worldMap.colliders, this.worldMap.sightOccluders);
      if (wall < d - 0.5 || this.isBlockedBySmoke(eye, dir, d)) continue;
      if (count === 0) _spotAim.copy(pt);
      count++;
      if (conc) concealed = true;
      if (quick) break;
    }
    if (count === 0) return null;
    return { count, concealed, dist, aim: _spotAim };
  }

  /** The bot is on this target now, or lost it only a moment ago. */
  private isTrackingTarget(bot: BotActor, id: string): boolean {
    return id === bot.visionTargetId || (id === bot.lastTargetId && bot.targetLostTimer < GAME_TUNING.bot.reacquireAfterSec);
  }

  /**
   * Spotting builds up while a target stays in view; true once it is spotted (or was already being tracked).
   * Partway there the bot turns its head toward the movement it half-noticed.
   */
  private spotProgress(
    bot: BotActor,
    id: string,
    d: number,
    count: number,
    concealed: boolean,
    stance: Stance,
    speed: number,
    fired: boolean,
    dirX: number,
    dirZ: number,
    feet: THREE.Vector3,
    fwdX: number,
    fwdZ: number
  ): boolean {
    const tb = GAME_TUNING.bot;
    const sp = tb.spot;
    const now = this.elapsedSec;
    const tracked = this.isTrackingTarget(bot, id);
    let e = bot.spot.get(id);
    if (!e) {
      e = { p: 0, t: now };
      bot.spot.set(id, e);
    } else if (now - e.t > 0.6) {
      e.p = Math.max(0, e.p - (now - e.t - 0.6) * sp.decayPerSec);
    }
    if (tracked || d <= sp.instantWithin || (fired && d <= sp.firedInstantWithin)) {
      e.p = 1;
      e.t = now;
      return true;
    }
    let sec = sp.baseSec + sp.perMeter * d;
    if (count < 2) sec *= sp.onePointMul;
    if (stance === 'crouch') sec *= sp.crouchMul;
    else if (stance === 'prone') sec *= sp.proneMul;
    if (concealed) sec *= sp.concealMul;
    if (dirX * fwdX + dirZ * fwdZ < 0.5) sec *= sp.peripheralMul;
    if (bot.alertTimer > 0) sec *= sp.alertedMul;
    if (bot.contactPos && bot.contactTimer > 0 && bot.contactPos.distanceToSquared(feet) < 36) sec *= sp.contactMul;
    if (speed > 3.5) sec *= sp.movingMul;
    if (fired) sec *= sp.firedMul;
    e.p += 1 / tb.visionHz / sec;
    e.t = now;
    if (e.p >= 1) return true;
    if (e.p >= 0.35) {
      bot.noiseLookYaw = Math.atan2(dirX, dirZ);
      bot.noiseLookTimer = Math.max(bot.noiseLookTimer, 0.8);
    }
    return false;
  }

  private isBlockedBySmoke(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): boolean {
    if (this.smokeClouds.length === 0 || maxDist < 2.2) return false;
    for (let i = 0; i < this.smokeClouds.length; i++) {
      const sc = this.smokeClouds[i];
      if (sc.currentRadius < 1.2 || sc.age > sc.duration - 1.4) continue;
      const r = sc.currentRadius * 0.92;
      if (origin.distanceToSquared(sc.center) < r * r) return true;
      const hitT = raySphereHit(origin, dir, sc.center.x, sc.center.y, sc.center.z, r, maxDist);
      if (hitT !== null) return true;
    }
    return false;
  }

  private applyPlayerDamage(
    amount: number,
    fromPos: THREE.Vector3 | null,
    canBleed: boolean,
    attackerId?: string,
    part: HitPart | null = null,
    explosive = false
  ): void {
    if ((this.phase !== 'playing' && !(this.net && this.phase === 'paused')) || this.playerDown) return;
    if (this.mode === 'annihilation' && this.elimRoundOver) return;
    if (this.spawnProtect.has('player')) return;
    if (this.net?.role === 'client') {
      // online the host owns everyone's health: report self-inflicted damage (falls) and wait for its verdict
      if (!attackerId || attackerId === 'player') this.net.session.sendRaw({ t: 'ev', e: { k: 'selfdmg', a: Math.round(amount), x: explosive } });
      return;
    }
    const soaked = absorbWithArmor(amount, part, this.armor);
    this.armor = soaked.armor;
    amount = soaked.damage;
    amount = Math.round(amount);
    if (part || explosive) this.applyWound(this.playerWounds, part, explosive);
    if (fromPos) this.looting = null;
    this.hp = Math.max(0, this.hp - amount);
    this.damageFlash = 1.0;

    if (fromPos) {
      this.audio.playPlayerHurt();
      const dx = fromPos.x - this.playerPos.x;
      const dz = fromPos.z - this.playerPos.z;
      const worldAngle = Math.atan2(dx, dz);
      // Relative angle to player facing (-PI to PI)
      let rel = worldAngle - (this.playerYaw + Math.PI);
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      this.damageDirDeg = THREE.MathUtils.radToDeg(rel);

      // Bullet wounds bleed by body part; other damage (blasts) keeps the old rule.
      const bleedChance = part ? GAME_TUNING.damage.bleedChance[hitGroup(part)] : amount >= 16 ? 1 : 0.35;
      if (canBleed && Math.random() < bleedChance) {
        this.bleeding = true;
      }
    }

    if (this.net?.role === 'host' && attackerId?.startsWith('p:')) this.netNotifyShooter(attackerId.slice(2), part === 'head', this.hp <= 0);
    if (this.hp <= 0 && this.net?.role === 'host') {
      const killer = attackerId ?? 'player';
      const kTeam = this.bots.find((b) => b.id === killer)?.team ?? 'enemy';
      this.netBroadcastKill(killer, kTeam, 'player', 'ally', part === 'head', explosive);
    }
    if (this.hp <= 0) {
      this.deaths += 1;
      const isSurvivalMode =
        this.mode === 'extraction' ||
        this.mode === 'defense' ||
        this.mode === 'foxhunt';

      let scoreDefeat = false;
      if (this.mode === 'tdm') {
        this.tdmEnemyScore += 1;
        scoreDefeat = this.tdmEnemyScore >= this.tdmTargetScore;
      } else if (this.mode === 'ffa' && attackerId && attackerId !== 'player') {
        const nextScore = (this.ffaScores.get(attackerId) ?? 0) + 1;
        this.ffaScores.set(attackerId, nextScore);
        scoreDefeat = nextScore >= this.ffaTargetScore;
      }

      {
        const carried = flagCarriedBy(this.ctfFlags, 'player');
        if (carried) this.dropCtfFlag(carried, this.playerPos, true);
      }

      this.playerDying = true;
      this.playerDeathTimer = 0;
      this.playerDeathOutcome =
        this.mode === 'annihilation' ? 'spectate' : isSurvivalMode || scoreDefeat ? 'defeat' : 'respawn';
      this.playerDeathDuration =
        this.playerDeathOutcome === 'defeat' || this.playerDeathOutcome === 'spectate'
          ? 1.75
          : this.mode === 'ctf'
            ? GAME_TUNING.ctf.respawnSec
            : this.mode === 'domination'
            ? 12.0
            : this.mode === 'tdm'
              ? 10.0
              : 6.5;
      this.playerDeathRollSign =
        this.damageDirDeg !== null ? (this.damageDirDeg >= 0 ? -1 : 1) : Math.random() < 0.5 ? 1 : -1;
      this.playerDeathStartEyeY = this.currentEyeHeight;
      this.playerDeathStartPitch = this.playerPitch;
      this.adsActive = false;
      this.mouseDownLeft = false;
      this.reloading = false;
      this.bandaging = false;
      this.damageFlash = 1.0;
      this.audio.playPlayerDowned();
    }
  }

  private updatePlayerDeath(dt: number): void {
    this.playerDeathTimer += dt;

    // Settle player cleanly onto ground if killed mid-air
    const sup = getSupportHeightAt(
      this.mapId,
      this.playerPos.x,
      this.playerPos.y,
      this.playerPos.z,
      this.worldMap.walkables
    );
    if (this.playerPos.y > sup.y + 0.02) {
      this.playerVel.y -= 20 * dt;
      this.playerPos.y = Math.max(sup.y, this.playerPos.y + this.playerVel.y * dt);
    } else {
      this.playerPos.y = sup.y;
      this.playerVel.y = 0;
    }

    const t = Math.min(1, this.playerDeathTimer / 0.72);
    const dropK =
      t < 0.78 ? Math.pow(t / 0.78, 2.1) : 1 - Math.sin(((t - 0.78) / 0.22) * Math.PI) * 0.08;

    const eyeY = THREE.MathUtils.lerp(this.playerDeathStartEyeY, 0.16, dropK);
    const roll = THREE.MathUtils.lerp(0, this.playerDeathRollSign * 1.18, dropK);
    const pitch = THREE.MathUtils.lerp(
      this.playerDeathStartPitch,
      this.playerDeathStartPitch * 0.25 + 0.16,
      dropK
    );

    this.camera.position.set(this.playerPos.x, this.playerPos.y + eyeY, this.playerPos.z);
    _euler.set(THREE.MathUtils.clamp(pitch, -1.45, 1.45), this.playerYaw, roll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    if (this.camera.fov !== 72) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 72, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    if (dropK > 0.72) {
      this.viewmodel.root.visible = false;
    } else {
      this.viewmodel.root.position.y -= dt * 0.65;
      this.viewmodel.root.rotation.z += this.playerDeathRollSign * dt * 1.6;
    }
    this.damageFlash = Math.max(this.damageFlash, this.playerDeathTimer < 1.4 ? 0.78 : 0.38);

    if (this.playerDeathTimer >= this.playerDeathDuration) {
      this.playerDying = false;
      if (this.playerDeathOutcome === 'spectate') {
        this.enterSpectate();
      } else if (this.playerDeathOutcome === 'defeat') {
        this.endMatch('defeat');
      } else {
        this.respawnPlayerAfterCollapse();
      }
    }
  }

  private respawnPlayerAfterCollapse(): void {
    if (this.nextPrimaryId !== this.selectedPrimaryId) {
      // a different primary for this life: it comes with a full load, the old one is put away
      this.selectedPrimaryId = this.nextPrimaryId;
      this.weapons[this.selectedPrimaryId] = this.createInitialWeapons()[this.selectedPrimaryId];
      this.activeWeaponId = this.selectedPrimaryId;
      this.reloading = false;
      this.reloadTimer = 0;
      this.fireCooldown = 0;
      (Object.keys(this.viewmodel.groups) as WeaponId[]).forEach((wid) => {
        this.viewmodel.groups[wid].visible = wid === this.selectedPrimaryId;
      });
    }
    this.hp = 100;
    this.looting = null;
    this.armor = GAME_TUNING.damage.armorDurability;
    this.playerWounds = { legWound: 0, armWound: 0 };
    this.stamina = 100;
    this.bleeding = false;
    this.bandaging = false;
    this.bandages = Math.max(this.bandages, 2);
    this.fragGrenades = Math.max(this.fragGrenades, 1);
    this.smokeGrenades = Math.max(this.smokeGrenades, 1);
    this.damageFlash = 0;
    this.stance = 'stand';
    this.currentEyeHeight = 1.66;
    this.viewmodel.root.visible = true;
    this.viewmodel.armsRoot.visible = true;

    const primarySpec = WEAPON_SPECS[this.selectedPrimaryId];
    {
      const pw = this.weapons[this.selectedPrimaryId];
      pw.reserve = Math.max(Math.ceil(pw.reserve / primarySpec.magSize) * primarySpec.magSize, primarySpec.magSize * 2);
      pw.reserve = Math.min(pw.reserve, primarySpec.reserveMax);
    }
    if (this.weapons[this.selectedPrimaryId].mag <= 0) {
      this.weapons[this.selectedPrimaryId].mag = primarySpec.magSize;
    }

    if (this.mode === 'ffa') {
      const pool = [
        this.worldMap.anchors.playerSpawnDefault,
        ...this.worldMap.anchors.allyBotSpawns,
        ...this.worldMap.anchors.enemyBotSpawns,
        ...this.worldMap.waypoints,
      ];
      let bestSpawn = this.worldMap.anchors.playerSpawnDefault;
      let bestMinDist = -1;
      for (const sp of pool) {
        let minBotD = Infinity;
        for (const b of this.bots) {
          if (b.alive) {
            const d = b.position.distanceTo(sp);
            if (d < minBotD) minBotD = d;
          }
        }
        if (minBotD > bestMinDist) {
          bestMinDist = minBotD;
          bestSpawn = sp;
        }
      }
      this.playerPos.copy(bestSpawn);
    } else if (this.mode === 'ctf' && this.ctfBases) {
      this.playerPos.copy(this.ctfRespawnSpot('ally'));
      const b = this.ctfBases;
      this.playerYaw = Math.atan2(-(b.enemy.x - b.ally.x), -(b.enemy.z - b.ally.z));
      this.spawnProtect.set('player', GAME_TUNING.ctf.spawnProtectSec);
    } else {
      this.playerPos.copy(this.worldMap.anchors.playerSpawnDefault);
    }
    this.playerVel.set(0, 0, 0);
    this.grounded = true;
    this.jumpCooldown = 0;
    this.landingSlowTimer = 0;
    this.staminaRegenDelay = 0;
    this.landingDip = 0;
    this.vaultState = null;
    this.fallPeakY = this.playerPos.y;
    this.pushKillFeed(tx('戦線復帰 (リスポーン)', 'Back in action (respawn)'), false, false);
  }

  private updateBots(dt: number): void {
    this.botById.clear();
    for (const b of this.bots) this.botById.set(b.id, b);
    this.botTeamFragCooldown.ally = Math.max(0, this.botTeamFragCooldown.ally - dt);
    this.botTeamFragCooldown.enemy = Math.max(0, this.botTeamFragCooldown.enemy - dt);
    this.botTeamSmokeCooldown.ally = Math.max(0, this.botTeamSmokeCooldown.ally - dt);
    this.botTeamSmokeCooldown.enemy = Math.max(0, this.botTeamSmokeCooldown.enemy - dt);

    // 1. Pre-pass: Build Platoon & Squad Hierarchy, Leader Promotion & Radio Nets
    interface SquadInfo {
      leader: BotActor;
      leaderRank: number;
      goal: THREE.Vector3;
      centerPos: THREE.Vector3;
      memberCount: number;
      maxSpreadDist: number;
      underFireCount: number;
      contactPos: THREE.Vector3 | null;
      contactTargetYaw: number | null;
      contactTimer: number;
      flankerActive: boolean;
    }
    interface PlatoonInfo {
      squadIds: number[];
      contactPos: THREE.Vector3 | null;
      contactTargetYaw: number | null;
      contactTimer: number;
      suppressActive: boolean;
      pinnedSquadId: number | null;
    }
    interface TeamTacticInfo {
      squadIds: number[];
      contactPos: THREE.Vector3 | null;
      contactTargetYaw: number | null;
      contactTimer: number;
      suppressActive: boolean;
    }

    const roleRank = (r: BotTacticalRole): number =>
      r === 'pointman' ? 4 : r === 'supporter' ? 3 : r === 'flanker' ? 2 : 1;

    const squads = new Map<string, SquadInfo>();
    const platoons = new Map<string, PlatoonInfo>();
    const teams = new Map<'ally' | 'enemy', TeamTacticInfo>();

    if (this.mode !== 'ffa') {
      for (const bot of this.bots) {
        if (!bot.alive || bot.remoteCid) continue;
        const sqKey = `${bot.team}-${bot.squadId}`;
        const rank = roleRank(bot.role);
        let sq = squads.get(sqKey);
        if (!sq) {
          sq = {
            leader: bot,
            leaderRank: rank,
            goal: this.worldMap.waypoints[bot.waypointIndex] ?? bot.position,
            centerPos: bot.position.clone(),
            memberCount: 1,
            maxSpreadDist: 0,
            underFireCount: bot.underFireTimer > 0.2 ? 1 : 0,
            contactPos: bot.contactPos ? bot.contactPos.clone() : null,
            contactTargetYaw: bot.contactTargetYaw,
            contactTimer: bot.contactTimer,
            flankerActive: bot.role === 'flanker' && bot.flankGoal !== null,
          };
          squads.set(sqKey, sq);
        } else {
          sq.centerPos.add(bot.position);
          sq.memberCount += 1;
          if (bot.underFireTimer > 0.2) sq.underFireCount += 1;
          if (rank > sq.leaderRank) {
            sq.leader = bot;
            sq.leaderRank = rank;
          }
          if (bot.contactTimer > sq.contactTimer && bot.contactPos) {
            sq.contactPos = bot.contactPos.clone();
            sq.contactTargetYaw = bot.contactTargetYaw;
            sq.contactTimer = bot.contactTimer;
          }
          if (bot.role === 'flanker' && bot.flankGoal !== null) {
            sq.flankerActive = true;
          }
        }

        const plKey = `${bot.team}-${bot.platoonId}`;
        let pl = platoons.get(plKey);
        if (!pl) {
          pl = {
            squadIds: [],
            contactPos: null,
            contactTargetYaw: null,
            contactTimer: 0,
            suppressActive: false,
            pinnedSquadId: null,
          };
          platoons.set(plKey, pl);
        }
        if (!pl.squadIds.includes(bot.squadId)) pl.squadIds.push(bot.squadId);
        if (bot.contactPos && bot.contactTimer > pl.contactTimer) {
          pl.contactPos = bot.contactPos.clone();
          pl.contactTargetYaw = bot.contactTargetYaw;
          pl.contactTimer = bot.contactTimer;
        }
        if (bot.suppressTimer > 0 || (bot.assaultOrder === 'suppress' && bot.burstRemaining > 0)) {
          pl.suppressActive = true;
        }

        let tInfo = teams.get(bot.team);
        if (!tInfo) {
          tInfo = {
            squadIds: [],
            contactPos: null,
            contactTargetYaw: null,
            contactTimer: 0,
            suppressActive: false,
          };
          teams.set(bot.team, tInfo);
        }
        if (!tInfo.squadIds.includes(bot.squadId)) {
          tInfo.squadIds.push(bot.squadId);
        }
        if (bot.contactPos && bot.contactTimer > tInfo.contactTimer) {
          tInfo.contactPos = bot.contactPos.clone();
          tInfo.contactTargetYaw = bot.contactTargetYaw;
          tInfo.contactTimer = bot.contactTimer;
        }
        if (bot.suppressTimer > 0 || (bot.assaultOrder === 'suppress' && bot.burstRemaining > 0)) {
          tInfo.suppressActive = true;
        }
      }

      for (const sq of squads.values()) {
        sq.centerPos.multiplyScalar(1 / Math.max(1, sq.memberCount));
      }
      for (const bot of this.bots) {
        if (!bot.alive || bot.remoteCid) continue;
        const sq = squads.get(`${bot.team}-${bot.squadId}`);
        if (sq) {
          const d = bot.position.distanceTo(sq.leader.position);
          if (d > sq.maxSpreadDist) sq.maxSpreadDist = d;
        }
      }

      for (const pl of platoons.values()) {
        pl.squadIds.sort((a, b) => a - b);
      }
      for (const tInfo of teams.values()) {
        tInfo.squadIds.sort((a, b) => a - b);
      }

      // Compute pinned squad per platoon so the unpinned sister squad flanks/assaults while pinned squad suppresses
      for (const [plKey, pl] of platoons.entries()) {
        if (pl.squadIds.length < 2) continue;
        const teamName = plKey.startsWith('ally-') ? 'ally' : 'enemy';
        let bestPinnedId: number | null = null;
        let maxFire = 0;
        let hasUnpinned = false;
        for (const sid of pl.squadIds) {
          const sq = squads.get(`${teamName}-${sid}`);
          if (!sq) continue;
          if (sq.underFireCount > 0) {
            if (sq.underFireCount > maxFire) {
              maxFire = sq.underFireCount;
              bestPinnedId = sid;
            }
          } else {
            hasUnpinned = true;
          }
        }
        if (bestPinnedId !== null && hasUnpinned) {
          pl.pinnedSquadId = bestPinnedId;
        }
      }

      // Share squad/platoon/team radio contacts & assign Platoon Fire-and-Maneuver orders
      for (const bot of this.bots) {
        if (!bot.alive || bot.remoteCid) continue;
        const sqKey = `${bot.team}-${bot.squadId}`;
        const plKey = `${bot.team}-${bot.platoonId}`;
        const sq = squads.get(sqKey);
        const pl = platoons.get(plKey);
        const tInfo = teams.get(bot.team);

        // Fire and manoeuvre inside every squad, by role: the support element (supporters, rear guards,
        // machine gunners and marksmen) holds and lays down covering fire; the assault element (pointmen,
        // flankers) moves on the enemy / the objective while that fire is going in. A squad that is pinned
        // down keeps only its flankers moving.
        const supportElement =
          bot.role === 'supporter' || bot.role === 'rear_guard' || bot.weapon === 'lmg' || bot.weapon === 'dmr';
        if (supportElement) {
          bot.assaultOrder = 'suppress';
        } else if (pl && pl.pinnedSquadId !== null && bot.squadId === pl.pinnedSquadId) {
          bot.assaultOrder = bot.role === 'flanker' ? 'assault' : 'suppress';
        } else if (pl || tInfo) {
          bot.assaultOrder = 'assault';
        }

        // Platoon-wide contact sharing
        if (pl && pl.contactPos && pl.contactTimer > 2.0 && bot.contactTimer < 1.8) {
          if (!bot.contactPos) bot.contactPos = pl.contactPos.clone();
          else bot.contactPos.copy(pl.contactPos);
          bot.contactTargetYaw = pl.contactTargetYaw;
          bot.contactTimer = Math.max(bot.contactTimer, pl.contactTimer * 0.85);
          bot.alertTimer = Math.max(bot.alertTimer, bot.contactTimer);
        }

        // Team-wide fallback radio relay
        if (tInfo && tInfo.contactPos && tInfo.contactTimer > 2.8 && bot.contactTimer < 1.4) {
          if (!bot.contactPos) bot.contactPos = tInfo.contactPos.clone();
          else bot.contactPos.copy(tInfo.contactPos);
          bot.contactTargetYaw = tInfo.contactTargetYaw;
          bot.contactTimer = Math.max(bot.contactTimer, tInfo.contactTimer * 0.72);
          bot.alertTimer = Math.max(bot.alertTimer, bot.contactTimer);
        }

        if (!sq) continue;

        if (sq.contactPos && sq.contactTimer > bot.contactTimer + 0.4) {
          if (!bot.contactPos) bot.contactPos = sq.contactPos.clone();
          else bot.contactPos.copy(sq.contactPos);
          bot.contactTargetYaw = sq.contactTargetYaw;
          bot.contactTimer = sq.contactTimer;
          bot.alertTimer = Math.max(bot.alertTimer, sq.contactTimer);
        }

        // Nearby friendly squad radio relay (within 42m) on fresh contact
        if (sq.contactPos && sq.contactTimer > 4.6) {
          for (const [otherKey, otherSq] of squads.entries()) {
            if (otherKey === sqKey || otherSq.leader.team !== bot.team) continue;
            if (otherSq.leader.position.distanceTo(sq.leader.position) < 42 && otherSq.contactTimer < 3.5) {
              otherSq.contactPos = sq.contactPos.clone();
              otherSq.contactTargetYaw = sq.contactTargetYaw;
              otherSq.contactTimer = 4.6;
            }
          }
        }
      }
    } else {
      for (const bot of this.bots) {
        if (bot.alive) bot.assaultOrder = 'normal';
      }
    }

    for (const bot of this.bots) {
      if (!bot.alive) {
        bot.deathTimer += dt;
        const isRespawnMode =
          this.mode === 'ctf' ||
          this.mode === 'domination' ||
          this.mode === 'tdm' ||
          this.mode === 'ffa';

        if (isRespawnMode) {
          bot.respawnTimer -= dt;
        }

        const keepVisible = isRespawnMode
          ? bot.respawnTimer > 0.3 && bot.deathTimer < 14.0
          : bot.deathTimer < 18.0;
        if (keepVisible) {
          bot.group.visible = true;
          this.animateBotDeathCollapse(bot, dt);
        } else {
          bot.group.visible = false;
        }

        if (isRespawnMode && bot.respawnTimer <= 0) {
          bot.alive = true;
          this.resetBotPerception(bot);
          bot.hp = bot.maxHp;
          bot.armor = GAME_TUNING.damage.armorDurability;
          bot.legWound = 0;
          bot.armWound = 0;
          bot.mag = GAME_TUNING.bot.weapons[bot.weapon].magSize;
          bot.reserve = GAME_TUNING.bot.weapons[bot.weapon].reserve;
          bot.reloadTimer = 0;
          bot.resupply = null;
          bot.lootTimer = 0;
          bot.elimPerch = undefined;
          bot.adsBlend = 0;
          bot.deathTimer = 0;
          bot.group.visible = true;
          this.resetBotPoseTransform(bot);
          const rawList =
            this.mode === 'ffa'
              ? [
                  ...this.worldMap.anchors.enemyBotSpawns,
                  ...this.worldMap.anchors.allyBotSpawns,
                  ...this.worldMap.waypoints,
                ]
              : bot.team === 'ally'
                ? this.worldMap.anchors.allyBotSpawns
                : this.worldMap.anchors.enemyBotSpawns;
          const respawnMinDist =
            this.mapId === 'tower' ? 26 : this.mapId === 'complex' ? 32 : this.mode === 'ffa' ? 42 : 50;
          const filteredList =
            this.mode === 'ffa' || bot.team === 'enemy'
              ? rawList.filter(
                  (p) =>
                    p.distanceTo(this.playerPos) >= respawnMinDist &&
                    (this.mapId !== 'tower' || Math.abs(p.y - this.playerPos.y) >= 7.2)
                )
              : rawList;
          const list = filteredList.length > 0 ? filteredList : rawList;
          const base = this.mode === 'ctf' && this.ctfBases ? this.ctfRespawnSpot(bot.team) : list[Math.floor(Math.random() * list.length)];
          bot.position.copy(base);
          if (bot.remoteCid) this.netRespawnRemote(bot);
          if (this.mode === 'ctf') {
            this.spawnProtect.set(bot.id, GAME_TUNING.ctf.spawnProtectSec);
            this.ctfBotPick.delete(bot.id);
          }
          bot.stance = 'stand';
          bot.sprinting = false;
          bot.proneTimer = 0;
          bot.proneCooldown = 0;
          bot.underFireTimer = 0;
          bot.hasCover = false;
          bot.coverPos = null;
          bot.flankGoal = null;
          bot.flankTimer = 0;
          bot.contactPos = null;
          bot.contactTargetYaw = null;
          bot.contactTimer = 0;
          bot.suppressTimer = 0;
          bot.steerHoldTimer = 0;
          bot.stuckTimer = 0;
          bot.unstuckTimer = 0;
          bot.stuckAnchorX = bot.position.x;
          bot.stuckAnchorZ = bot.position.z;
          bot.fireCooldown = 1.6 + Math.random() * 1.2;
          bot.fragGrenades = 2;
          bot.smokeGrenades = 2;
          bot.grenadeCooldown = 3.0 + Math.random() * 4.0;
          bot.throwAnimTimer = 0;
          bot.smokeRushTimer = 0;
        }
        continue;
      }
      if (bot.remoteCid) {
        // another human: placed from their reports, no AI
        this.netDriveRemoteSoldier(bot, dt);
        continue;
      }

      if (bot.alertTimer > 0) bot.alertTimer -= dt;
      if (bot.lastSpottedTimer > 0) bot.lastSpottedTimer -= dt;
      if (bot.fireCooldown > 0) bot.fireCooldown -= dt;
      if (bot.proneTimer > 0) bot.proneTimer = Math.max(0, bot.proneTimer - dt);
      if (bot.proneCooldown > 0) bot.proneCooldown = Math.max(0, bot.proneCooldown - dt);
      if (bot.aidTimer > 0) bot.aidTimer = Math.max(0, bot.aidTimer - dt);
      if (bot.underFireTimer > 0) bot.underFireTimer = Math.max(0, bot.underFireTimer - dt);
      if (bot.coverSearchTimer > 0) bot.coverSearchTimer = Math.max(0, bot.coverSearchTimer - dt);
      if (bot.coverEvalTimer > 0) bot.coverEvalTimer = Math.max(0, bot.coverEvalTimer - dt);
      if (bot.flankTimer > 0) bot.flankTimer = Math.max(0, bot.flankTimer - dt);
      if (bot.suppressTimer > 0) bot.suppressTimer = Math.max(0, bot.suppressTimer - dt);
      if (bot.steerHoldTimer > 0) bot.steerHoldTimer = Math.max(0, bot.steerHoldTimer - dt);
      if (bot.unstuckTimer > 0) bot.unstuckTimer = Math.max(0, bot.unstuckTimer - dt);
      if (bot.grenadeCooldown > 0) bot.grenadeCooldown = Math.max(0, bot.grenadeCooldown - dt);
      if (bot.throwAnimTimer > 0) bot.throwAnimTimer = Math.max(0, bot.throwAnimTimer - dt);
      if (bot.smokeRushTimer > 0) bot.smokeRushTimer = Math.max(0, bot.smokeRushTimer - dt);
      if (bot.contactTimer > 0) {
        bot.contactTimer = Math.max(0, bot.contactTimer - dt);
        if (bot.contactTimer <= 0) {
          bot.contactPos = null;
          bot.contactTargetYaw = null;
        }
      }

      // Check incoming live frag grenades to evade blast radius immediately
      let evadeGrenadePos: THREE.Vector3 | null = null;
      let nearestGrenSq = 9.5 * 9.5;
      for (const g of this.thrownGrenades) {
        if (g.kind !== 'frag') continue;
        if (
          this.mode !== 'ffa' &&
          !this.settings.friendlyFire &&
          !g.isPlayer &&
          g.ownerTeam === bot.team
        ) {
          continue;
        }
        if (Math.abs(g.pos.y - bot.position.y) > 2.8) continue;
        const dSq =
          (g.pos.x - bot.position.x) * (g.pos.x - bot.position.x) +
          (g.pos.z - bot.position.z) * (g.pos.z - bot.position.z);
        if (dSq < nearestGrenSq) {
          nearestGrenSq = dSq;
          evadeGrenadePos = g.pos;
        }
      }

      const yawAtFrameStart = bot.yaw;
      const tb = GAME_TUNING.bot;
      if (bot.reactionTimer > 0) bot.reactionTimer -= dt;
      if (bot.noiseLookTimer > 0) bot.noiseLookTimer -= dt;
      bot.aimSettle = Math.max(0, bot.aimSettle - dt / tb.aimSettleTime);
      // Looking through the sights narrows the field of view.
      const baseFov = bot.alertTimer > 0 ? tb.fovAlertDeg : tb.fovDeg;
      const fovCos = Math.cos(THREE.MathUtils.degToRad((baseFov + (tb.adsFovDeg - baseFov) * bot.adsBlend) * 0.5));
      // Horizontal field-of-view test against the bot's facing; very close targets are sensed regardless.
      const inFov = (dx: number, dz: number, dist: number): boolean => {
        if (dist <= tb.nearSenseRange) return true;
        const h = Math.hypot(dx, dz);
        if (h < 1e-4) return true;
        return (dx * Math.sin(yawAtFrameStart) + dz * Math.cos(yawAtFrameStart)) / h >= fovCos;
      };

      // Determine detection range based on player stance
      const detectRange =
        this.mode === 'foxhunt'
          ? this.stance === 'prone'
            ? 22
            : this.stance === 'crouch'
              ? 34
              : 56
          : this.stance === 'prone'
            ? 30
            : this.stance === 'crouch'
              ? 44
              : 62;

      // Find highest-priority visible opposing target (weighted by distance, threat orientation, flag carrier)
      let targetPos: THREE.Vector3 | null = null;
      let targetDist = Infinity;
      let targetScore = Infinity;
      let targetFwdYaw: number | null = null;
      let targetId: string | null = null;
      let targetVel: THREE.Vector3 | null = null;
      let targetStance: Stance = 'stand';

      const botEye = _vecA.set(bot.position.x, bot.position.y + 1.55, bot.position.z);
      const botFwdX = Math.sin(bot.yaw);
      const botFwdZ = Math.cos(bot.yaw);

      // Target search (line-of-sight raycasts) runs visionHz times a second per bot, staggered across bots;
      // in between, the bot keeps tracking whatever the last search found.
      bot.visionTimer -= dt;
      const scanNow = bot.visionTimer <= 0;
      if (scanNow) {
        bot.visionTimer = Math.max(bot.visionTimer + 1 / tb.visionHz, 0);
      } else if (bot.visionTargetId) {
        const tid = bot.visionTargetId;
        if (tid === 'player') {
          if (bot.team === 'enemy' && !this.playerDown) {
            targetPos = _targetPosScratch.set(
              this.playerPos.x,
              this.playerPos.y + this.currentEyeHeight * 0.85,
              this.playerPos.z
            );
            targetDist = botEye.distanceTo(targetPos);
            targetFwdYaw = this.playerYaw + Math.PI;
            targetId = 'player';
            targetVel = this.playerVel;
            targetStance = this.stance;
          }
        } else {
          const other = this.botById.get(tid);
          if (other && other.alive) {
            targetPos = _targetPosScratch.set(other.position.x, other.position.y + SPOT_HEAD_Y[other.stance], other.position.z);
            targetDist = botEye.distanceTo(targetPos);
            targetFwdYaw = other.yaw;
            targetId = other.id;
            targetVel = other.velocity;
            targetStance = other.stance;
          }
        }
        if (!targetPos) bot.visionTargetId = null;
      }

      if (scanNow && bot.spot.size > 12) {
        for (const [k, v] of bot.spot) if (this.elapsedSec - v.t > 4) bot.spot.delete(k);
      }

      if (scanNow && bot.team === 'enemy' && this.elapsedSec >= 2.0 && !this.playerDown) {
        const pEye = _vecB.set(
          this.playerPos.x,
          this.playerPos.y + this.currentEyeHeight * 0.85,
          this.playerPos.z
        );
        const maxPlayerRange = bot.alertTimer > 0 ? 84 : detectRange;
        const distPSq = botEye.distanceToSquared(pEye);
        if (distPSq < maxPlayerRange * maxPlayerRange) {
          const distP = Math.sqrt(distPSq);
          const dirX = (pEye.x - botEye.x) / Math.max(1e-4, distP);
          const dirZ = (pEye.z - botEye.z) / Math.max(1e-4, distP);
          const fired = this.elapsedSec - this.playerLastShotAt < tb.spot.firedRecentSec;
          const vis = !inFov(dirX, dirZ, distP)
            ? null
            : this.spotVisibility(
                botEye,
                this.playerPos,
                this.currentEyeHeight * 0.85,
                SPOT_TORSO_Y[this.stance],
                this.stance,
                fired,
                this.isTrackingTarget(bot, 'player')
              );
          if (
            vis &&
            this.spotProgress(bot, 'player', vis.dist, vis.count, vis.concealed, this.stance,
              Math.hypot(this.playerVel.x, this.playerVel.z), fired, dirX, dirZ, this.playerPos, botFwdX, botFwdZ)
          ) {
            const pFwdYaw = this.playerYaw + Math.PI;
            const lookingAtBot = (Math.sin(pFwdYaw) * -dirX + Math.cos(pFwdYaw) * -dirZ) > 0.72;
            const inFront = dirX * botFwdX + dirZ * botFwdZ > 0.35;
            const flagBonus = flagCarriedBy(this.ctfFlags, 'player') ? 12 : 0;
            const scoreP = vis.dist - (lookingAtBot ? 7 : 0) - (inFront ? 3 : 0) - flagBonus;
            targetPos = _targetPosScratch.copy(vis.aim);
            targetDist = vis.dist;
            targetScore = scoreP;
            targetFwdYaw = pFwdYaw;
            targetId = 'player';
            targetVel = this.playerVel;
            targetStance = this.stance;
          }
        }
      }

      // Check opposing bots (or all other bots in Free-For-All)
      if (scanNow) for (const other of this.bots) {
        if (!other.alive || other.id === bot.id) continue;
        if (this.mode !== 'ffa' && other.team === bot.team) continue;
        const maxBotRange = 60;
        const headY = SPOT_HEAD_Y[other.stance];
        const dx = other.position.x - botEye.x;
        const dy = other.position.y + headY - botEye.y;
        const dz = other.position.z - botEye.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < maxBotRange * maxBotRange) {
          const d = Math.sqrt(dSq);
          if (d > targetScore + 12) continue;
          if (!inFov(dx, dz, d)) continue;
          const fired = this.elapsedSec - other.lastShotAt < tb.spot.firedRecentSec;
          const vis = this.spotVisibility(botEye, other.position, headY, SPOT_TORSO_Y[other.stance], other.stance, fired, this.isTrackingTarget(bot, other.id));
          if (!vis) continue;
          const dirX = dx / Math.max(1e-4, d);
          const dirZ = dz / Math.max(1e-4, d);
          if (!this.spotProgress(bot, other.id, vis.dist, vis.count, vis.concealed, other.stance, other.speedNow, fired, dirX, dirZ, other.position, botFwdX, botFwdZ)) continue;
          const aimingAtMe = (Math.sin(other.yaw) * -dirX + Math.cos(other.yaw) * -dirZ) > 0.72;
          const inFront = dirX * botFwdX + dirZ * botFwdZ > 0.35;
          const carryingFlag = flagCarriedBy(this.ctfFlags, other.id) ? 12 : 0;
          const scoreO = vis.dist - (aimingAtMe ? 7 : 0) - (inFront ? 3 : 0) - carryingFlag;
          if (scoreO < targetScore) {
            targetScore = scoreO;
            targetPos = _targetPosScratch.copy(vis.aim);
            targetDist = vis.dist;
            targetFwdYaw = other.yaw;
            targetId = other.id;
            targetVel = other.velocity;
            targetStance = other.stance;
          }
        }
      }

      if (scanNow) bot.visionTargetId = targetId;

      // Reaction time: a new target, or one re-spotted after losing it, must be reacted to before firing.
      if (targetPos && targetId) {
        if (targetId !== bot.lastTargetId || bot.targetLostTimer > tb.reacquireAfterSec) {
          const r = tb.reaction;
          bot.reactionTimer = Math.max(
            r.min,
            r.base +
              (Math.random() * 2 - 1) * r.jitter +
              (bot.alertTimer > 0 ? -r.alertedBonus : r.unalertedExtra) +
              targetDist * r.perMeter +
              (targetStance === 'prone' ? r.proneTargetExtra : 0)
          );
          bot.aimSettle = 1;
        }
        bot.lastTargetId = targetId;
        bot.targetLostTimer = 0;
      } else {
        bot.targetLostTimer += dt;
      }

      this.updateBotAmmo(bot, dt, targetPos !== null);
      this.updateBotResupply(bot, dt, targetPos !== null);

      // Refresh personal, squad & platoon contact intel whenever target is spotted
      if (targetPos) {
        if (!bot.contactPos) bot.contactPos = targetPos.clone();
        else bot.contactPos.copy(targetPos);
        bot.contactTargetYaw = targetFwdYaw;
        bot.contactTimer = 6.8;
        bot.alertTimer = Math.max(bot.alertTimer, 6.8);
        if (this.mode !== 'ffa') {
          const sq = squads.get(`${bot.team}-${bot.squadId}`);
          if (sq) {
            if (!sq.contactPos) sq.contactPos = targetPos.clone();
            else sq.contactPos.copy(targetPos);
            sq.contactTargetYaw = targetFwdYaw;
            sq.contactTimer = 6.8;
          }
          const pl = platoons.get(`${bot.team}-${bot.platoonId}`);
          if (pl) {
            if (!pl.contactPos) pl.contactPos = targetPos.clone();
            else pl.contactPos.copy(targetPos);
            pl.contactTargetYaw = targetFwdYaw;
            pl.contactTimer = 6.8;
          }
        }
      }

      // In Defense mode, enemy attackers also target the Defense Core when within LOS
      if (this.mode === 'defense' && bot.team === 'enemy' && this.defenseCore && !targetPos) {
        const coreCenter = _vecE.set(
          this.defenseCore.pos.x,
          this.defenseCore.pos.y + 1.35,
          this.defenseCore.pos.z
        );
        const distCSq = botEye.distanceToSquared(coreCenter);
        if (distCSq < 484) {
          const distC = Math.sqrt(distCSq);
          const dirC = _vecC.copy(coreCenter).sub(botEye).multiplyScalar(1 / Math.max(0.0001, distC));
          const wallDist = raycastVisionSegment(
            this.mapId,
            botEye,
            dirC,
            distC,
            this.worldMap.colliders,
            this.worldMap.sightOccluders
          );
          if (wallDist >= distC - 0.6 && !this.isBlockedBySmoke(botEye, dirC, distC)) {
            targetPos = _targetPosScratch.copy(coreCenter);
            targetDist = distC;
          }
        }
      }

      // 2. Strategic Goal & Squad / Platoon Formation Selection
      const sqInfo = this.mode !== 'ffa' ? squads.get(`${bot.team}-${bot.squadId}`) : undefined;
      const plInfo = this.mode !== 'ffa' ? platoons.get(`${bot.team}-${bot.platoonId}`) : undefined;
      const isSquadLeader = !sqInfo || sqInfo.leader.id === bot.id;
      let moveGoal = this.worldMap.waypoints[bot.waypointIndex];

      if (this.mode === 'ctf' && this.ctfBases) {
        moveGoal = this.ctfBotGoal(bot, targetPos);
      } else if (this.mode === 'domination' && this.domZones.length > 0) {
        // Assign different squads to split-capture objectives cleanly
        const uncaptured = this.domZones.filter((z) => z.owner !== bot.team);
        const desiredZone =
          uncaptured.length > 0
            ? uncaptured[bot.squadId % uncaptured.length]
            : this.domZones[(bot.squadId + 1) % this.domZones.length];
        moveGoal = desiredZone.pos;
      } else if (this.mode === 'extraction') {
        if (this.intelNodes.every((n) => n.collected)) {
          moveGoal = this.extractPos;
        } else if (targetPos) {
          moveGoal = targetPos;
        } else if (bot.contactPos && bot.contactTimer > 1.5) {
          moveGoal = bot.contactPos;
        } else {
          bot.repathTimer -= dt;
          if (bot.repathTimer <= 0 || bot.position.distanceTo(moveGoal) < 3.0) {
            bot.repathTimer = 5 + Math.random() * 5;
            bot.waypointIndex = Math.floor(Math.random() * this.worldMap.waypoints.length);
            moveGoal = this.worldMap.waypoints[bot.waypointIndex];
          }
        }
      } else if (this.mode === 'defense' && this.defenseCore) {
        if (bot.team === 'enemy') {
          const distToCore = bot.position.distanceTo(this.defenseCore.pos);
          if (targetPos && (bot.assaultOrder !== 'assault' || distToCore <= 18)) {
            moveGoal = targetPos;
          } else {
            moveGoal = this.defenseCore.pos;
          }
        } else if (targetPos) {
          moveGoal = targetPos;
        } else if (bot.contactPos && bot.contactTimer > 1.5) {
          moveGoal = bot.contactPos;
        } else {
          let nearestEnemy: BotActor | null = null;
          let minD = Infinity;
          for (const other of this.bots) {
            if (other.alive && other.team === 'enemy') {
              const ed = other.position.distanceTo(this.defenseCore.pos);
              if (ed < minD) {
                minD = ed;
                nearestEnemy = other;
              }
            }
          }
          if (nearestEnemy && minD < 26) {
            moveGoal = nearestEnemy.position;
          } else {
            moveGoal = this.defenseCore.pos;
          }
        }
      } else if (this.mode === 'foxhunt') {
        if (targetPos) {
          moveGoal = targetPos;
        } else if (bot.alertTimer > 0 && bot.contactPos) {
          moveGoal = bot.contactPos;
        } else {
          bot.repathTimer -= dt;
          if (bot.repathTimer <= 0 || bot.position.distanceTo(moveGoal) < 3.0) {
            bot.repathTimer = 4 + Math.random() * 4;
            bot.waypointIndex = Math.floor(Math.random() * this.worldMap.waypoints.length);
            moveGoal = this.worldMap.waypoints[bot.waypointIndex];
          }
        }
      } else if (this.mode === 'tdm' || this.mode === 'ffa') {
        if (targetPos) {
          moveGoal = targetPos;
        } else if (bot.contactPos && bot.contactTimer > 0) {
          moveGoal = bot.contactPos;
        } else if (bot.alertTimer > 0 && bot.team === 'enemy' && bot.position.distanceTo(this.playerPos) < 62) {
          moveGoal = this.playerPos;
        } else {
          bot.repathTimer -= dt;
          if (bot.repathTimer <= 0 || bot.position.distanceTo(moveGoal) < 2.8) {
            bot.repathTimer = 3.5 + Math.random() * 4.0;
            let bestIdx = Math.floor(Math.random() * this.worldMap.waypoints.length);
            if (Math.random() < 0.62) {
              const rivals: THREE.Vector3[] = [];
              if (bot.team === 'enemy') rivals.push(this.playerPos);
              for (const other of this.bots) {
                if (other.alive && other.id !== bot.id && (this.mode === 'ffa' || other.team !== bot.team)) {
                  rivals.push(other.position);
                }
              }
              if (rivals.length > 0) {
                const focus = rivals[Math.floor(Math.random() * rivals.length)];
                let minD = Infinity;
                this.worldMap.waypoints.forEach((wp, idx) => {
                  const dw = wp.distanceTo(focus) + Math.random() * 16;
                  if (dw < minD) {
                    minD = dw;
                    bestIdx = idx;
                  }
                });
              }
            }
            bot.waypointIndex = bestIdx;
            moveGoal = this.worldMap.waypoints[bestIdx];
          }
        }
      } else if (this.mode === 'annihilation') {
        moveGoal = targetPos ?? this.eliminationGoal(bot, dt);
      }

      if (sqInfo && isSquadLeader) {
        sqInfo.goal = moveGoal.clone();
      }

      const carryingImportantObj = this.mode === 'ctf' && flagCarriedBy(this.ctfFlags, bot.id) !== undefined;

      // 3. Squad Wedge / Diamond Formation Cohesion & Regrouping
      let squadNeedsRegroup = false;
      // CTF: each bot follows its own role (attack / defend / escort / retake), not the squad formation.
      if (sqInfo && !isSquadLeader && !carryingImportantObj && !targetPos && !bot.contactPos && this.mode !== 'ctf' && !bot.elimPerch) {
        const leader = sqInfo.leader;
        const lFwdX = Math.sin(leader.yaw);
        const lFwdZ = Math.cos(leader.yaw);
        const lRightX = lFwdZ;
        const lRightZ = -lFwdX;

        let latOffset = 0;
        let backOffset = 3.6;
        if (bot.role === 'supporter') {
          latOffset = -3.8 * bot.flankSide;
          backOffset = 3.8;
        } else if (bot.role === 'flanker') {
          latOffset = 4.4 * bot.flankSide;
          backOffset = 2.8;
        } else if (bot.role === 'rear_guard') {
          latOffset = 0;
          backOffset = 5.4;
        }

        const fx = leader.position.x + lRightX * latOffset - lFwdX * backOffset;
        const fz = leader.position.z + lRightZ * latOffset - lFwdZ * backOffset;
        const distToLeader = leader.position.distanceTo(bot.position);
        if (distToLeader > 14.5) squadNeedsRegroup = true;
        if (distToLeader > 3.2) {
          const fSup = getSupportHeightAt(this.mapId, fx, leader.position.y, fz, this.worldMap.walkables);
          moveGoal = Math.abs(fSup.y - leader.position.y) <= 1.8 ? new THREE.Vector3(fx, fSup.y, fz) : sqInfo.goal;
        } else {
          moveGoal = sqInfo.goal;
        }
      } else if (sqInfo && isSquadLeader && !carryingImportantObj && !targetPos && sqInfo.maxSpreadDist > 20 && bot.underFireTimer <= 0 && this.mode !== 'ctf') {
        // Squad Leader slows stride slightly so trailing squadmates catch up into formation
        squadNeedsRegroup = true;
      }

      // 4. Flanking & Coordinated Platoon Fire-and-Maneuver (小隊・分隊の制圧＋包囲突撃)
      const teamInfo = this.mode !== 'ffa' ? teams.get(bot.team) : undefined;
      const platoonSuppressActive = plInfo ? plInfo.suppressActive : false;
      const teamSuppressActive = platoonSuppressActive || (teamInfo ? teamInfo.suppressActive : false);
      const defenseCorePushActive =
        this.mode === 'defense' &&
        bot.team === 'enemy' &&
        this.defenseCore !== null &&
        bot.assaultOrder === 'assault';
      const distToDefenseCore =
        defenseCorePushActive && this.defenseCore ? bot.position.distanceTo(this.defenseCore.pos) : Infinity;

      const activeContact =
        targetPos ??
        bot.contactPos ??
        (defenseCorePushActive && this.defenseCore && distToDefenseCore < 42 ? this.defenseCore.pos : null);
      const activeTargetYaw =
        targetFwdYaw ??
        bot.contactTargetYaw ??
        (activeContact
          ? Math.atan2(bot.position.x - activeContact.x, bot.position.z - activeContact.z)
          : null);
      const assaultPushActive =
        this.mode !== 'ffa' &&
        bot.assaultOrder === 'assault' &&
        !carryingImportantObj &&
        ((teamSuppressActive && activeContact !== null) ||
          bot.smokeRushTimer > 0 ||
          (defenseCorePushActive && distToDefenseCore > 12));

      const shouldFlank =
        !carryingImportantObj &&
        activeContact !== null &&
        activeTargetYaw !== null &&
        (bot.role === 'flanker' ||
          assaultPushActive ||
          (this.mode === 'ffa' && bot.position.distanceTo(activeContact) > 12) ||
          (bot.role === 'pointman' && bot.underFireTimer > 0.7 && bot.position.distanceTo(activeContact) > 14));

      let isActivelyFlanking = false;
      if (shouldFlank && activeContact && activeTargetYaw !== null) {
        if (bot.flankTimer <= 0 || (bot.flankGoal && bot.position.distanceTo(bot.flankGoal) < 2.4)) {
          bot.flankTimer = 1.5 + Math.random() * 0.7;
          bot.flankGoal = this.findFlankGoal(bot, activeContact, activeTargetYaw);
        }
        if (bot.flankGoal) {
          const tFwdX = Math.sin(activeTargetYaw);
          const tFwdZ = Math.cos(activeTargetYaw);
          const toBotX = bot.position.x - activeContact.x;
          const toBotZ = bot.position.z - activeContact.z;
          const distToT = Math.hypot(toBotX, toBotZ);
          const frontDot = distToT > 0.1 ? (toBotX * tFwdX + toBotZ * tFwdZ) / distToT : 1;
          if (frontDot < -0.22 && distToT < 24) {
            bot.flankGoal = null;
          } else {
            moveGoal = bot.flankGoal;
            isActivelyFlanking = true;
          }
        }
      } else {
        bot.flankGoal = null;
      }

      // 5. Cover Awareness & Cover Seeking Under Fire (staggered ~10Hz evaluation)
      if (bot.coverEvalTimer <= 0) {
        bot.coverEvalTimer = 0.09 + Math.random() * 0.04;
        const evalRes = this.evaluateBotCover(bot, targetPos ?? bot.contactPos);
        bot.hasCover = evalRes.hasCover;
        bot.lowCover = evalRes.lowCover;
      }
      const hasCover = bot.hasCover;
      const lowCover = bot.lowCover;
      if (!hasCover && (bot.underFireTimer > 0 || (targetPos && targetDist > 16)) && bot.coverSearchTimer <= 0) {
        bot.coverSearchTimer = 2.0 + Math.random() * 1.1;
        const threat = targetPos ?? bot.contactPos ?? (bot.team === 'enemy' ? this.playerPos : null);
        bot.coverPos = this.findNearestCoverPos(bot, threat);
        if (bot.underFireTimer > 0 && !carryingImportantObj) {
          const threatDist = threat ? bot.position.distanceTo(threat) : 0;
          if (bot.coverPos) {
            // freshly shot at with cover in reach: break off the burst and get behind it first
            if (bot.underFireTimer > 2.4) {
              bot.burstRemaining = 0;
              bot.fireCooldown = Math.max(bot.fireCooldown, 0.55);
              bot.underFireStats.toCover++;
            }
          } else if (threatDist > 12 && bot.proneCooldown <= 0 && bot.stance !== 'prone' && bot.weapon !== 'shotgun') {
            // nowhere to hide: get down and fire from the ground (limited, so they do not lie there all fight)
            bot.stance = 'prone';
            bot.proneTimer = 2.2 + Math.random() * 1.4;
            bot.proneCooldown = 6.5;
            bot.underFireStats.prone++;
          } else {
            bot.underFireStats.crouch++;
          }
        }
      } else if (hasCover || (bot.coverPos && bot.position.distanceTo(bot.coverPos) < 1.3)) {
        bot.coverPos = null;
      } else if (bot.underFireTimer <= 0 && !targetPos) {
        bot.coverPos = null;
      }

      const suppressFarCoverPause =
        (assaultPushActive && (!targetPos || targetDist > 10) && bot.hp >= 40) ||
        (defenseCorePushActive && distToDefenseCore > 18 && bot.hp >= 40);

      if (
        bot.coverPos &&
        bot.proneTimer <= 0 &&
        !carryingImportantObj &&
        !suppressFarCoverPause &&
        (bot.underFireTimer > 0 || bot.hp < 75)
      ) {
        moveGoal = bot.coverPos;
      }

      // 5B. Tactical Smoke & Frag Grenade Usage (smoke screen + cover-flush frag)
      if (!evadeGrenadePos && bot.grenadeCooldown <= 0 && bot.throwAnimTimer <= 0) {
        const grenAnchor = targetPos ?? bot.contactPos;
        const teamSmokeReady = this.mode === 'ffa' || this.botTeamSmokeCooldown[bot.team] <= 0;
        const teamFragReady = this.mode === 'ffa' || this.botTeamFragCooldown[bot.team] <= 0;

        let threwGrenade = false;
        if (grenAnchor && bot.smokeGrenades > 0 && teamSmokeReady) {
          const dAnchor = bot.position.distanceTo(grenAnchor);
          const needSmokeScreen =
            (bot.underFireTimer > 0.45 && !hasCover && dAnchor >= 11 && dAnchor <= 54) ||
            ((assaultPushActive || isActivelyFlanking || carryingImportantObj) &&
              !hasCover &&
              dAnchor >= 13 &&
              dAnchor <= 54) ||
            (this.mode !== 'ffa' &&
              bot.assaultOrder === 'suppress' &&
              plInfo !== undefined &&
              plInfo.squadIds.length >= 2 &&
              bot.contactTimer > 3.2 &&
              dAnchor >= 16 &&
              dAnchor <= 48 &&
              Math.random() < 0.25);

          if (needSmokeScreen) {
            const frac = THREE.MathUtils.clamp(9.5 / Math.max(10, dAnchor), 0.34, 0.56);
            const sx = THREE.MathUtils.lerp(bot.position.x, grenAnchor.x, frac);
            const sz = THREE.MathUtils.lerp(bot.position.z, grenAnchor.z, frac);
            const sSup = getSupportHeightAt(this.mapId, sx, bot.position.y, sz, this.worldMap.walkables);
            const smokeSpot = new THREE.Vector3(sx, sSup.y, sz);
            if (
              Math.abs(sSup.y - bot.position.y) <= 3.5 &&
              !this.hasNearbySmokeCloud(smokeSpot, 8.5) &&
              this.botThrowGrenade(bot, 'smoke', smokeSpot)
            ) {
              threwGrenade = true;
              this.botTeamSmokeCooldown[bot.team] = 6.5;
              if (this.mode !== 'ffa') {
                for (const mate of this.bots) {
                  if (mate.alive && mate.team === bot.team && mate.platoonId === bot.platoonId) {
                    mate.smokeRushTimer = Math.max(mate.smokeRushTimer, 6.5);
                  }
                }
              }
            }
          }
        }

        if (!threwGrenade && grenAnchor && bot.fragGrenades > 0 && teamFragReady) {
          const dAnchor = bot.position.distanceTo(grenAnchor);
          if (dAnchor >= 7.8 && dAnchor <= 33) {
            let enemiesClustered = 0;
            if (bot.team === 'enemy' && !this.playerDown && this.playerPos.distanceTo(grenAnchor) < 6.5) {
              enemiesClustered += 1;
            }
            for (const other of this.bots) {
              if (!other.alive || other.id === bot.id) continue;
              if (this.mode !== 'ffa' && other.team === bot.team) continue;
              if (other.position.distanceTo(grenAnchor) < 6.5) enemiesClustered += 1;
            }

            const enemyConcealed = !targetPos && bot.contactTimer > 1.8;
            const enemyDugIn =
              targetPos !== null &&
              targetDist > 9.0 &&
              (bot.underFireTimer > 0.35 || bot.assaultOrder === 'suppress' || bot.assaultOrder === 'assault');

            const friendlySafe =
              this.countFriendlyNear(grenAnchor, bot.team, bot.id, 7.2) === 0 &&
              (bot.team !== 'ally' || this.playerDown || this.playerPos.distanceTo(grenAnchor) > 7.5);

            if (friendlySafe && (enemyConcealed || enemyDugIn || enemiesClustered >= 2)) {
              const fragTarget = new THREE.Vector3(grenAnchor.x, grenAnchor.y - 0.8, grenAnchor.z);
              const fSup = getSupportHeightAt(
                this.mapId,
                fragTarget.x,
                Math.max(bot.position.y, grenAnchor.y),
                fragTarget.z,
                this.worldMap.walkables
              );
              if (Math.abs(fSup.y - grenAnchor.y) < 3.0) fragTarget.y = fSup.y;
              if (this.botThrowGrenade(bot, 'frag', fragTarget)) {
                this.botTeamFragCooldown[bot.team] = 5.5;
              }
            }
          }
        }
      }

      // Elimination perch: head for it while fighting (unless an enemy is close), then stay up there.
      if (this.mode !== 'annihilation' && SNIPER_POST_MODES.has(this.mode) && bot.weapon === 'dmr' && !bot.elimPerch && !carryingImportantObj) {
        this.maybeAssignSniperPost(bot, dt);
      }
      if ((this.mode === 'annihilation' || SNIPER_POST_MODES.has(this.mode)) && bot.elimPerch && !carryingImportantObj) {
        const perch = bot.elimPerch;
        if (!perch.reached) {
          perch.travelLeft -= dt;
          if (bot.position.distanceTo(perch.pos) < 2.2 && Math.abs(bot.position.y - perch.pos.y) < 1.0) perch.reached = true;
        } else {
          perch.holdLeft -= dt;
        }
        // the last two of a team come down and fight it out rather than wait the clock out
        let teamAlive = 99;
        if (this.mode === 'annihilation') {
          teamAlive = 0;
          for (const o of this.bots) if (o.alive && o.team === bot.team) teamAlive++;
          if (bot.team === 'ally' && !this.playerDown) teamAlive++;
        }
        if (perch.travelLeft <= 0 || perch.holdLeft <= 0 || teamAlive <= 2) {
          bot.elimPerch = undefined;
        } else if (!evadeGrenadePos && (perch.reached || !targetPos || targetDist > 12)) {
          moveGoal = perch.pos;
          isActivelyFlanking = false;
        }
      }

      // Out of ammunition: go and get some (unless a target is in sight and there are still rounds to fire).
      const goingForAmmo = bot.resupply !== null && !evadeGrenadePos && (!targetPos || bot.mag <= 0);
      if (goingForAmmo && bot.resupply) {
        moveGoal = bot.resupply.pos;
        isActivelyFlanking = false;
      }

      // 5C. Multi-floor Stairwell & Escalator Navigation
      if (evadeGrenadePos) {
        const ex = bot.position.x - evadeGrenadePos.x;
        const ez = bot.position.z - evadeGrenadePos.z;
        const eLen = Math.max(0.1, Math.hypot(ex, ez));
        moveGoal = new THREE.Vector3(
          bot.position.x + (ex / eLen) * 11,
          bot.position.y,
          bot.position.z + (ez / eLen) * 11
        );
        isActivelyFlanking = false;
      } else {
        // Walk the A* path toward the tactical goal; until a path is ready fall back to the old
        // straight-line steering (with the stair guide for goals on another floor).
        const steer = this.followNavPath(bot, moveGoal, dt);
        if (steer) {
          moveGoal = steer;
        } else if (Math.abs(moveGoal.y - bot.position.y) > 2.2) {
          const stairGuide = this.findStairGuideTarget(bot, moveGoal);
          if (stairGuide) {
            moveGoal = stairGuide;
            isActivelyFlanking = false;
          }
        }
      }

      // 6. Tactical Stance, Bounding Overwatch, Suppressive Fire & Engagement Decisions
      let moveSpeed = 2.65;
      bot.sprinting = false;

      const wp = tb.weapons[bot.weapon];
      let botWantsAds = false;
      const boundWave = Math.sin(this.elapsedSec * 1.15 + bot.boundPhaseOffset);
      const holdingOverwatch =
        this.mode !== 'ffa' &&
        sqInfo !== undefined &&
        (sqInfo.contactTimer > 0 || bot.assaultOrder === 'suppress') &&
        (bot.role === 'supporter' || bot.assaultOrder === 'suppress') &&
        boundWave < 0.35;

      if (evadeGrenadePos) {
        bot.tacticalIntent = 'evade';
        bot.proneTimer = 0;
        bot.stance = 'stand';
        bot.sprinting = true;
        moveSpeed = 5.25;
        const gdx = moveGoal.x - bot.position.x;
        const gdz = moveGoal.z - bot.position.z;
        if (gdx * gdx + gdz * gdz > 0.1) {
          bot.yaw = this.lerpAngle(bot.yaw, Math.atan2(gdx, gdz), 11 * dt);
        }
      } else if (targetPos) {
        bot.lastSpottedTimer = 1.8;
        const dx = targetPos.x - bot.position.x;
        const dz = targetPos.z - bot.position.z;
        const desiredYaw = Math.atan2(dx, dz);

        if (bot.proneTimer > 0) {
          bot.tacticalIntent = 'overwatch';
          bot.stance = 'prone';
          moveSpeed = 0.0;
          bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, 9 * dt);
        } else if (assaultPushActive && targetDist > 10 && bot.hp >= 35) {
          bot.tacticalIntent = 'breach';
          bot.stance = 'stand';
          bot.sprinting = true;
          moveSpeed = bot.smokeRushTimer > 0 ? 5.15 : 4.95;
          const gdx = moveGoal.x - bot.position.x;
          const gdz = moveGoal.z - bot.position.z;
          const goalYaw = gdx * gdx + gdz * gdz > 0.25 ? Math.atan2(gdx, gdz) : desiredYaw;
          bot.yaw = this.lerpAngle(bot.yaw, goalYaw, 8 * dt);
        } else if (isActivelyFlanking && !bot.coverPos && targetDist > 11) {
          bot.tacticalIntent = 'flank';
          const tFwdX = activeTargetYaw !== null ? Math.sin(activeTargetYaw) : 0;
          const tFwdZ = activeTargetYaw !== null ? Math.cos(activeTargetYaw) : 1;
          const frontDot = (-dx * tFwdX + -dz * tFwdZ) / Math.max(0.1, Math.hypot(dx, dz));
          if (frontDot > 0.15) {
            bot.stance = 'stand';
            bot.sprinting = true;
            moveSpeed = 4.75;
            const gdx = moveGoal.x - bot.position.x;
            const gdz = moveGoal.z - bot.position.z;
            bot.yaw = this.lerpAngle(bot.yaw, Math.atan2(gdx, gdz), 8 * dt);
          } else {
            bot.stance = hasCover ? 'stand' : 'crouch';
            moveSpeed = 1.45;
            bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, 9 * dt);
          }
        } else if (!hasCover) {
          bot.tacticalIntent = holdingOverwatch ? 'overwatch' : 'advance';
          bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, 8 * dt);
          if (bot.coverPos && !suppressFarCoverPause && bot.underFireTimer > 0 && bot.fireCooldown > 0.45 && bot.burstRemaining <= 0) {
            bot.stance = 'stand';
            bot.sprinting = true;
            moveSpeed = 4.65;
          } else {
            bot.stance = 'crouch';
            moveSpeed = holdingOverwatch ? 0.55 : targetDist < 12 ? 1.35 : 0.85;
          }
        } else if (lowCover) {
          bot.tacticalIntent = 'overwatch';
          bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, 8 * dt);
          if (bot.fireCooldown > 0.32 && bot.burstRemaining <= 0) {
            bot.stance = 'crouch';
            moveSpeed = 0.55;
          } else {
            bot.stance = 'stand';
            moveSpeed = 0.95;
          }
        } else {
          bot.tacticalIntent = holdingOverwatch ? 'overwatch' : 'advance';
          bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, 8 * dt);
          bot.stance = targetDist > 14 || holdingOverwatch ? 'crouch' : 'stand';
          moveSpeed = holdingOverwatch ? 0.55 : targetDist < 12 ? 1.45 : bot.stance === 'crouch' ? 1.25 : 1.75;
        }

        // Out of the weapon's range (shotgun / SMG at distance): close in instead of trading shots.
        if (targetDist > wp.maxRange && bot.proneTimer <= 0 && !bot.sprinting) {
          if (bot.stance === 'prone') bot.stance = 'crouch';
          moveSpeed = Math.max(moveSpeed, 1.9);
        }
        // Aim down sights at targets far enough for the weapon: slower movement, tighter spread.
        botWantsAds =
          !bot.sprinting && bot.throwAnimTimer <= 0 && targetDist >= wp.adsMinDist && targetDist <= wp.maxRange;

        // Fire burst only when not sprinting, not mid-throw, and muzzle has clear line of fire
        const facingErr = Math.abs(
          Math.atan2(Math.sin(desiredYaw - yawAtFrameStart), Math.cos(desiredYaw - yawAtFrameStart))
        );
        if (
          bot.fireCooldown <= 0 &&
          !bot.sprinting &&
          bot.throwAnimTimer <= 0 &&
          bot.reactionTimer <= 0 &&
          bot.mag > 0 &&
          bot.reloadTimer <= 0 &&
          bot.lootTimer <= 0 &&
          targetDist <= wp.maxRange &&
          facingErr < THREE.MathUtils.degToRad(tb.fireConeDeg)
        ) {
          const muzzleY =
            bot.position.y + (bot.stance === 'prone' ? 0.44 : bot.stance === 'crouch' ? 1.12 : 1.45);
          const muzzle = _vecE.set(bot.position.x, muzzleY, bot.position.z);
          // Aim point: lead the target's motion and hold over for bullet drop (with human error).
          const flightTime = muzzle.distanceTo(targetPos) / wp.muzzleSpeed;
          // Aim at the centre of the chest; head hits only come from spread.
          const aimBoxes =
            targetId === 'player'
              ? this.playerHitboxes()
              : targetId
                ? (() => {
                    const o = this.botById.get(targetId);
                    return o && o.alive ? this.botHitboxes(o) : null;
                  })()
                : null;
          const aimPoint = aimBoxes ? _vecG.copy(chestCenter(aimBoxes, _chest)) : _vecG.copy(targetPos);
          if (targetVel) aimPoint.addScaledVector(targetVel, flightTime * tb.leadFactor);
          aimPoint.y += 0.5 * 9.81 * flightTime * flightTime * (1 + (Math.random() * 2 - 1) * tb.dropCompError);
          const aimDir = _vecF.copy(aimPoint).sub(muzzle);
          const distMuzzle = aimDir.length();
          aimDir.multiplyScalar(1 / Math.max(0.0001, distMuzzle));
          const muzzleWallDist = raycastWorldSegment(this.mapId, muzzle, aimDir, distMuzzle, this.worldMap.colliders);

          if (muzzleWallDist >= distMuzzle - 0.4) {
            if (bot.burstRemaining <= 0) {
              const [bMin, bMax] = wp.burst;
              const longer = bMax > 1 && (bot.role === 'supporter' || bot.assaultOrder === 'suppress') ? 1 : 0;
              bot.burstRemaining = bMin + longer + Math.floor(Math.random() * (bMax - bMin + 1));
              // machine gunners drop onto the bipod to fire at range
              if (bot.weapon === 'lmg' && distMuzzle > 12 && bot.stance !== 'prone' && bot.proneCooldown <= 0) {
                bot.stance = 'prone';
                bot.proneTimer = 3.5 + Math.random() * 2.5;
                bot.proneCooldown = 4.0;
                bot.fireCooldown = Math.max(bot.fireCooldown, 0.5);
              }
            }
            if (bot.assaultOrder === 'suppress') {
              bot.suppressTimer = Math.max(bot.suppressTimer, 2.5);
            }
            const stanceSpreadBonus =
              bot.weapon === 'lmg'
                ? bot.stance === 'prone' ? 0.02 : bot.stance === 'crouch' ? 0.075 : 0.11
                : bot.stance === 'prone' ? 0.025 : bot.stance === 'crouch' ? 0.032 : 0.048;
            const sm = tb.spreadMult;
            const botMoving = Math.hypot(bot.velocity.x, bot.velocity.z) > 0.5;
            const targetFast = targetVel !== null && Math.hypot(targetVel.x, targetVel.z) > tb.fastTargetSpeed;
            const spread =
              (stanceSpreadBonus + (targetStance === 'prone' ? 0.022 : targetStance === 'crouch' ? 0.010 : 0)) *
              (1 + bot.aimSettle * tb.aimSettleSpreadMult) *
              (botMoving ? sm.moving : 1) *
              (bot.underFireTimer > 0 || bot.suppressTimer > 0 ? sm.underFire : 1) *
              (targetFast ? sm.fastTarget : 1) *
              (1 + (GAME_TUNING.damage.armBotSpreadMult - 1) * bot.armWound) *
              wp.spreadMult *
              (1 + (wp.adsSpreadMult - 1) * bot.adsBlend);
            aimDir.x += (Math.random() - 0.5) * spread;
            aimDir.y += (Math.random() - 0.5) * spread;
            aimDir.z += (Math.random() - 0.5) * spread;
            aimDir.normalize();

            // Shotguns fire a spread of pellets around the aim line.
            for (let k = 0; k < wp.pellets; k++) {
              const dir = k === 0 && wp.pellets === 1 ? aimDir : _pelletDir.copy(aimDir);
              if (wp.pellets > 1) {
                dir.x += (Math.random() - 0.5) * wp.pelletSpread;
                dir.y += (Math.random() - 0.5) * wp.pelletSpread;
                dir.z += (Math.random() - 0.5) * wp.pelletSpread;
                dir.normalize();
              }
              this.spawnProjectile(muzzle, dir, wp.muzzleSpeed, bot.team, bot.id, false, wp.damage, wp.headMultiplier);
            }
            const distToPlayer = bot.position.distanceTo(this.playerPos);
            bot.lastShotAt = this.elapsedSec;
            this.audio.playGunshot(bot.weapon, distToPlayer, muzzle);
            bot.mag -= 1;
            this.spawnProtect.delete(bot.id);

            bot.burstRemaining -= 1;
            if (bot.mag <= 0) bot.burstRemaining = 0;
            const [pMin, pMax] = wp.burstPause;
            const pause = (pMin + Math.random() * (pMax - pMin)) * (bot.assaultOrder === 'suppress' ? 0.68 : 1);
            bot.fireCooldown = bot.burstRemaining > 0 ? wp.shotInterval : pause;
          } else {
            if (bot.stance === 'prone') {
              bot.proneTimer = 0;
              bot.stance = 'crouch';
            } else {
              bot.stance = 'stand';
            }
            bot.fireCooldown = 0.16;
          }
        }
      } else {
        const defSuppressAnchor =
          this.mode === 'defense' &&
          bot.team === 'enemy' &&
          this.defenseCore !== null &&
          bot.assaultOrder === 'suppress' &&
          bot.position.distanceTo(this.defenseCore.pos) > 15 &&
          bot.position.distanceTo(this.defenseCore.pos) < 38
            ? this.defenseCore.pos
            : null;
        const suppressAnchor =
          bot.contactPos && bot.contactTimer > 2.0 ? bot.contactPos : defSuppressAnchor;
        const anchorDist = suppressAnchor ? bot.position.distanceTo(suppressAnchor) : Infinity;
        const canSuppress =
          this.mode !== 'ffa' &&
          suppressAnchor !== null &&
          (bot.assaultOrder === 'suppress' ||
            bot.role === 'supporter' ||
            (sqInfo?.flankerActive && bot.role === 'pointman')) &&
          anchorDist < Math.min(58, wp.maxRange) &&
          anchorDist > 8 &&
          bot.weapon !== 'shotgun' &&
          bot.reloadTimer <= 0 &&
          bot.mag + bot.reserve > wp.magSize &&
          (!bot.coverPos || suppressAnchor === defSuppressAnchor);

        if (bot.proneTimer > 0) {
          bot.tacticalIntent = 'overwatch';
          bot.stance = 'prone';
          moveSpeed = 0.0;
        } else if (canSuppress && suppressAnchor) {
          bot.tacticalIntent = 'overwatch';
          bot.stance = 'crouch';
          moveSpeed = 0.45;
          bot.suppressTimer = Math.max(bot.suppressTimer, 2.3);
          const dx = suppressAnchor.x - bot.position.x;
          const dz = suppressAnchor.z - bot.position.z;
          bot.yaw = this.lerpAngle(bot.yaw, Math.atan2(dx, dz), 7 * dt);

          if (bot.fireCooldown <= 0 && bot.throwAnimTimer <= 0 && bot.mag > 0) {
            const muzzle = _vecE.set(bot.position.x, bot.position.y + 1.12, bot.position.z);
            const supTargetY = suppressAnchor.y + (suppressAnchor === defSuppressAnchor ? 1.4 : 0);
            const supAim = _vecF.set(
              suppressAnchor.x - muzzle.x,
              supTargetY - muzzle.y,
              suppressAnchor.z - muzzle.z
            );
            const supDist = supAim.length();
            supAim.multiplyScalar(1 / Math.max(0.0001, supDist));
            const clear = raycastWorldSegment(this.mapId, muzzle, supAim, supDist, this.worldMap.colliders);
            if (clear >= 5.5) {
              supAim.x += (Math.random() - 0.5) * 0.068;
              supAim.y += (Math.random() - 0.5) * 0.040;
              supAim.z += (Math.random() - 0.5) * 0.068;
              supAim.normalize();
              this.spawnProjectile(muzzle, supAim, wp.muzzleSpeed, bot.team, bot.id, false, wp.damage, wp.headMultiplier);
              bot.lastShotAt = this.elapsedSec;
              this.audio.playGunshot(bot.weapon, bot.position.distanceTo(this.playerPos), muzzle);
              bot.mag -= 1;
              this.spawnProtect.delete(bot.id);
              if (bot.burstRemaining <= 0) bot.burstRemaining = Math.max(1, Math.min(3, wp.burst[1]));
              else bot.burstRemaining -= 1;
              bot.fireCooldown = bot.burstRemaining > 0 ? wp.shotInterval + 0.02 : 0.80 + Math.random() * 0.50;
            } else {
              bot.fireCooldown = 0.50;
            }
          }
        } else if (squadNeedsRegroup && isSquadLeader) {
          bot.tacticalIntent = 'regroup';
          bot.stance = 'stand';
          moveSpeed = 1.95;
        } else if (squadNeedsRegroup || !hasCover || isActivelyFlanking || assaultPushActive || defenseCorePushActive || bot.smokeRushTimer > 0) {
          bot.tacticalIntent = isActivelyFlanking ? 'flank' : squadNeedsRegroup ? 'regroup' : 'advance';
          bot.stance = 'stand';
          bot.sprinting = true;
          moveSpeed = assaultPushActive || bot.smokeRushTimer > 0 ? 5.05 : isActivelyFlanking ? 4.75 : 4.50;
        } else {
          bot.tacticalIntent = 'advance';
          bot.stance = 'stand';
          moveSpeed = holdingOverwatch ? 1.55 : 2.75;
        }

        if (!canSuppress) {
          const dx = moveGoal.x - bot.position.x;
          const dz = moveGoal.z - bot.position.z;
          if (dx * dx + dz * dz > 0.5) {
            const desiredYaw = Math.atan2(dx, dz);
            bot.yaw = this.lerpAngle(bot.yaw, desiredYaw, (bot.sprinting ? 7 : 5) * dt);
          }
        }
      }

      const prevBotX = bot.position.x;
      const prevBotZ = bot.position.z;
      const prevBotY = bot.position.y;

      // 7. Movement with Tactical Separation, Combat Strafe-Juke & Obstacle Whisker Steering
      const moveDir = _vecE.set(moveGoal.x - bot.position.x, 0, moveGoal.z - bot.position.z);
      if (bot.unstuckTimer > 0 && moveSpeed < 3.0) {
        moveSpeed = 3.2;
      }
      // Reloading under fire: get low and slow down. Going for ammunition: move with purpose, no going prone.
      if (bot.reloadTimer > 0) {
        botWantsAds = false;
        if (targetPos && bot.stance === 'stand' && !bot.sprinting) bot.stance = 'crouch';
        if (targetPos) moveSpeed = Math.min(moveSpeed, 1.6);
      }
      const flagPick = this.ctfBotPick.get(bot.id);
      if (flagPick && targetPos && targetDist < 12) this.ctfBotPick.delete(bot.id); // an enemy right there: fight first
      if (bot.lootTimer > 0 || bot.aidTimer > 0 || this.ctfBotPick.has(bot.id)) {
        botWantsAds = false;
        bot.sprinting = false;
        bot.proneTimer = 0;
        bot.stance = 'crouch';
        moveSpeed = 0;
      } else if (goingForAmmo) {
        botWantsAds = false;
        bot.proneTimer = 0;
        if (bot.stance === 'prone') bot.stance = 'crouch';
        moveSpeed = Math.max(moveSpeed, targetPos ? 2.4 : 2.65);
      }
      // Sights up / down over the weapon's ADS time; aimed bots move slowly.
      {
        const step = dt / wp.adsTimeSec;
        bot.adsBlend = botWantsAds ? Math.min(1, bot.adsBlend + step) : Math.max(0, bot.adsBlend - step);
        if (botWantsAds && !evadeGrenadePos) moveSpeed = Math.min(moveSpeed, tb.adsMoveSpeed);
      }
      // Leg wound: no sprinting while fresh, and slower movement (halved once bandaged).
      if (bot.legWound > 0) {
        if (bot.legWound >= 1 && bot.sprinting) {
          bot.sprinting = false;
          moveSpeed = Math.min(moveSpeed, 2.2);
        }
        moveSpeed *= 1 - (1 - GAME_TUNING.damage.legSpeedMult) * bot.legWound;
      }
      if (this.mode === 'ctf' && flagCarriedBy(this.ctfFlags, bot.id)) {
        // Carriers head home with purpose: no hunting for cover, running unless an enemy is close
        // (they still return fire on the move).
        bot.coverPos = null;
        bot.proneTimer = 0;
        if (bot.stance !== 'stand') bot.stance = 'stand';
        const close = targetPos !== null && targetDist < 20;
        bot.sprinting = !close && bot.legWound < 1;
        moveSpeed = Math.max(moveSpeed, close ? 2.6 : 4.75) * GAME_TUNING.ctf.carrierSpeedMult;
      }
      // Dead zone around the goal; small while following a path so the bot can reach stair feet exactly.
      const moveDeadZoneSq = bot.navPath && bot.navIndex < bot.navPath.length - 1 ? 0.04 : 0.8;
      if (moveSpeed > 0.05 && (moveDir.lengthSq() > moveDeadZoneSq || bot.unstuckTimer > 0 || evadeGrenadePos !== null)) {
        if (moveDir.lengthSq() > 0.01) moveDir.normalize();
        else moveDir.set(Math.sin(bot.yaw), 0, Math.cos(bot.yaw));

        if (!evadeGrenadePos && targetPos && targetDist < 15 && !bot.coverPos && !isActivelyFlanking && bot.unstuckTimer <= 0 && !(bot.elimPerch && !bot.elimPerch.reached && targetDist > 12)) {
          const perp = _vecF.set(-moveDir.z, 0, moveDir.x);
          const strafePhase = Math.sin(this.elapsedSec * 1.45 + bot.peekPhase);
          moveDir.copy(perp).multiplyScalar(strafePhase >= 0 ? 1 : -1);
        }

        this.steerAroundObstacles(bot, moveDir);

        let sepX = 0;
        let sepZ = 0;
        // no pushing apart in narrow stairwells (two bots on one flight would stall each other)
        const onClimbLeg = bot.navPath ? Math.abs((bot.navPath[bot.navIndex]?.y ?? bot.position.y) - bot.position.y) > 0.5 : false;
        if (!onClimbLeg) for (const other of this.bots) {
          if (!other.alive || other.id === bot.id) continue;
          const sx = bot.position.x - other.position.x;
          const sz = bot.position.z - other.position.z;
          const distSq = sx * sx + sz * sz;
          if (distSq > 0.001 && distSq < 5.3) {
            const d = Math.sqrt(distSq);
            const push = (2.3 - d) / 2.3;
            sepX += (sx / d) * push;
            sepZ += (sz / d) * push;
          }
        }
        if (sepX !== 0 || sepZ !== 0) {
          moveDir.x += sepX * 0.65;
          moveDir.z += sepZ * 0.65;
          if (moveDir.lengthSq() > 0.001) moveDir.normalize();
        }

        bot.position.x += moveDir.x * moveSpeed * dt;
        bot.position.z += moveDir.z * moveSpeed * dt;
      }

      this.ctfKeepOutOfEnemyBase(bot.position, bot.team);
      resolveHorizontalCollision(
        bot.position,
        0.34, // inside the nav grid's clearance radius (0.35), so every planned gap really fits
        bot.stance === 'prone' ? 0.56 : bot.stance === 'crouch' ? 1.25 : 1.78,
        this.worldMap.colliders,
        this.playRadius,
        this.boundsShape
      );
      let support = getSupportHeightAt(this.mapId, bot.position.x, prevBotY, bot.position.z, this.worldMap.walkables);
      if (prevBotY - support.y > 2.0) {
        const supXOnly = getSupportHeightAt(this.mapId, bot.position.x, prevBotY, prevBotZ, this.worldMap.walkables);
        const supZOnly = getSupportHeightAt(this.mapId, prevBotX, prevBotY, bot.position.z, this.worldMap.walkables);
        if (prevBotY - supXOnly.y <= 2.0) {
          bot.position.z = prevBotZ;
          support = supXOnly;
        } else if (prevBotY - supZOnly.y <= 2.0) {
          bot.position.x = prevBotX;
          support = supZOnly;
        } else {
          bot.position.x = prevBotX;
          bot.position.z = prevBotZ;
          support = getSupportHeightAt(this.mapId, prevBotX, prevBotY, prevBotZ, this.worldMap.walkables);
          bot.flankGoal = null;
        }
      }
      const botVerticalDamp = Math.abs(bot.position.y - support.y) <= 0.45 ? 28 : 14;
      bot.position.y = THREE.MathUtils.damp(bot.position.y, support.y, botVerticalDamp, dt);

      const movedHoriz = Math.hypot(bot.position.x - prevBotX, bot.position.z - prevBotZ);
      bot.velocity.set((bot.position.x - prevBotX) / Math.max(dt, 0.001), 0, (bot.position.z - prevBotZ) / Math.max(dt, 0.001));
      const actualSpeed = movedHoriz / Math.max(dt, 0.001);
      bot.speedNow = actualSpeed;
      if (actualSpeed > 0.25) {
        bot.walkPhase += movedHoriz * (bot.sprinting ? 2.45 : 2.15);
        this.queueBotFootstep(bot, movedHoriz, support.isStructure);
      }

      const distFromAnchor = Math.hypot(bot.position.x - bot.stuckAnchorX, bot.position.z - bot.stuckAnchorZ);
      if (distFromAnchor >= 0.75 || moveSpeed <= 0.55) {
        bot.stuckAnchorX = bot.position.x;
        bot.stuckAnchorZ = bot.position.z;
        bot.stuckTimer = 0;
      } else {
        bot.stuckTimer += dt;
        if (bot.stuckTimer > 0.85) {
          bot.navPath = null;
          bot.navGoal = null;
          bot.steerBias = bot.steerBias === 1 ? -1 : 1;
          bot.flankSide = bot.steerBias;
          bot.steerHoldTimer = 1.4;
          bot.unstuckTimer = 1.2;
          bot.stuckTimer = 0;
          bot.stuckAnchorX = bot.position.x;
          bot.stuckAnchorZ = bot.position.z;
          bot.flankGoal = null;
          bot.coverPos = null;
          if (this.worldMap.waypoints.length > 0 && !targetPos) {
            bot.waypointIndex =
              (bot.waypointIndex + 1 + Math.floor(Math.random() * 3)) % this.worldMap.waypoints.length;
          }
        }
      }

      // Long-stall detector (dev report): wants to move but has stayed within 2m.
      if (moveSpeed > 0.55 && bot.progressAnchor.distanceTo(bot.position) < 2.0) {
        bot.noProgressTimer += dt;
        if (import.meta.env.DEV && !bot.stuckReported && bot.noProgressTimer > GAME_TUNING.nav.stuckReportSec) {
          bot.stuckReported = true;
          console.warn(
            `[nav] bot ${bot.id} stuck ${bot.noProgressTimer.toFixed(1)}s at (${bot.position.x.toFixed(1)}, ${bot.position.y.toFixed(1)}, ${bot.position.z.toFixed(1)}) heading for (${moveGoal.x.toFixed(1)}, ${moveGoal.y.toFixed(1)}, ${moveGoal.z.toFixed(1)})`
          );
        }
      } else {
        bot.progressAnchor.copy(bot.position);
        bot.noProgressTimer = 0;
        bot.stuckReported = false;
      }

      // Turning is rate-limited: however the tactics above chose a facing, the body turns at most
      // turnRateDegPerSec. With nothing in sight, a recently heard noise draws the bot's look.
      {
        let wantYaw = bot.yaw;
        if (!targetPos && bot.noiseLookTimer > 0) wantYaw = bot.noiseLookYaw;
        const diff = Math.atan2(Math.sin(wantYaw - yawAtFrameStart), Math.cos(wantYaw - yawAtFrameStart));
        const maxStep = THREE.MathUtils.degToRad(tb.turnRateDegPerSec) * dt;
        bot.yaw = yawAtFrameStart + THREE.MathUtils.clamp(diff, -maxStep, maxStep);
      }

      this.applyBotPose(bot, dt, actualSpeed > 0.28);
    }
  }

  // ===========================================================================================
  // Multiplayer (host-run simulation relayed by a Cloudflare Durable Object; see src/net/)
  // ===========================================================================================

  /** Starts an online match from the room's start message. The host simulates; others draw its snapshots. */
  public startNetMatch(session: NetSession, start: StartMsg, primaryId: PrimaryWeaponId): void {
    const myCid = session.view.you ?? '';
    const host = start.roster.find((r) => r.host);
    // The simulation has the host's side as team 0 ("ally"). When the host is on the room's team B, everyone
    // swaps the two teams for the match, so hits, scores and spawns agree on who is on whose side.
    const swapTeams = host?.team === 1;
    const inHostFrame = (list: RosterEntry[]): RosterEntry[] =>
      swapTeams ? list.map((r) => ({ ...r, team: r.team === 0 ? 1 : 0 })) : list;
    const startRoster = inHostFrame(start.roster);
    const me = startRoster.find((r) => r.cid === myCid);
    this.endNetMatch(false);
    this.net = {
      session,
      role: host?.cid === myCid ? 'host' : 'client',
      myCid,
      myTeam: me?.team ?? 0,
      roster: startRoster,
      settings: start.settings,
      sendAccum: 0,
      seq: 0,
      remote: new Map(),
      avatars: new Map(),
      snaps: [],
      lastPhase: 'playing',
      result: null,
      fx: [],
      sentGrenades: new WeakSet(),
      mon: {
        hostRtt: null,
        hostPingSent: new Map(),
        hostPingSeq: 0,
        hostPingAccum: 0,
        snapArrivals: [],
        stateArrivals: new Map(),
        sampleAccum: 0,
        lastStats: null,
        status: null,
        interpDelay: NET_INTERP_DELAY_MS,
        viewHostTime: 0,
      },
    };
    session.game = {
      onSnapshot: (m) => {
        const n = this.net;
        if (!n || n.role !== 'client') return;
        const now = performance.now();
        n.snaps.push({ at: now, m });
        if (n.snaps.length > 8) n.snaps.shift();
        n.mon.snapArrivals.push(now);
        if (n.mon.snapArrivals.length > 60) n.mon.snapArrivals.shift();
        if (m.fx) this.netPlayFx(m.fx);
        this.netApplyScores(m.sc);
        if (m.el) this.netApplyElimState(m.el);
        if (m.ob) this.netApplyObjectives(m.ob);
      },
      onPlayerState: (from, st) => {
        const n = this.net;
        if (!n || n.role !== 'host') return;
        const now = performance.now();
        n.remote.set(from, { s: st, at: now });
        let arr = n.mon.stateArrivals.get(from);
        if (!arr) n.mon.stateArrivals.set(from, (arr = []));
        arr.push(now);
        if (arr.length > 60) arr.shift();
      },
      onEvent: (from, e) => this.onNetEvent(from, e),
      onRoster: (roomRoster) => {
        const n = this.net;
        if (!n) return;
        const roster = inHostFrame(roomRoster);
        const joined = roster.filter((r) => !n.roster.some((x) => x.cid === r.cid));
        n.roster = n.roster.filter((r) => roster.some((x) => x.cid === r.cid));
        if (n.role === 'host' && joined.length && (this.mode === 'tdm' || this.mode === 'domination' || this.mode === 'ctf')) {
          // joined a running match: a soldier at their side's spawn, and tell them where
          const a = this.worldMap.anchors;
          for (const r of joined) {
            n.roster.push(r);
            const list = r.team === 0 ? a.allyBotSpawns : a.enemyBotSpawns;
            const sp =
              this.mode === 'ctf' && this.ctfBases
                ? this.ctfRespawnSpot(r.team === 0 ? 'ally' : 'enemy')
                : (list[Math.floor(Math.random() * list.length)] ?? a.playerSpawnDefault).clone();
            sp.x += (Math.random() - 0.5) * 2.4;
            sp.z += (Math.random() - 0.5) * 2.4;
            const toward = (r.team === 0 ? a.enemyBotSpawns[0] : a.allyBotSpawns[0]) ?? this.playerPos;
            const yaw = Math.atan2(-(toward.x - sp.x), -(toward.z - sp.z));
            this.netSpawnRemoteSoldier(r, sp, yaw);
            this.netSendSpawn(r.cid, sp, yaw);
            this.pushKillFeed(tx(`${r.name} が参加しました`, `${r.name} joined`), false, r.team === 0);
          }
        } else if (joined.length) {
          for (const r of joined) {
            n.roster.push(r);
            if (n.role === 'client') this.pushKillFeed(tx(`${r.name} が参加しました`, `${r.name} joined`), false, r.team === n.myTeam);
          }
        }
        if (n.role === 'host') {
          // a player who left: their soldier is gone
          for (const b of [...this.bots]) {
            if (b.remoteCid && !n.roster.some((r) => r.cid === b.remoteCid)) {
              this.pushKillFeed(tx(`${this.netName(b.id)} が退出しました`, `${this.netName(b.id)} left`), false, b.team === 'ally');
              releaseBotActor(b);
              this.bots.splice(this.bots.indexOf(b), 1);
              n.remote.delete(b.remoteCid);
            }
          }
        }
        for (const [id, av] of n.avatars) {
          if (id.startsWith('p:') && !n.roster.some((r) => 'p:' + r.cid === id)) {
            releaseBotActor(av);
            n.avatars.delete(id);
            n.remote.delete(id.slice(2));
          }
        }
      },
      onEnded: () => this.finishNetMatchFromServer(),
    };
    this.startGame(start.settings.mode, start.settings.map, primaryId);
    if (this.net.role === 'client') {
      // the host's bots are drawn from snapshots; nothing is simulated here
      for (const b of this.bots) releaseBotActor(b);
      this.bots = [];
      if (this.mode === 'ctf' && this.net.myTeam === 1) this.netMirrorCtf();
      if (this.net.myTeam === 1) {
        // stand on the far side until the host's spawn message arrives
        const sp = this.worldMap.anchors.enemyBotSpawns[0];
        if (sp) this.playerPos.copy(sp);
      }
    }
  }

  /** Lets go of every held key / button (e.g. when the chat box takes the keyboard). */
  public releaseInput(): void {
    this.keys = {};
    this.mouseDownLeft = false;
    this.adsActive = false;
  }

  public get isOnline(): boolean {
    return this.net !== null;
  }

  public get isNetHost(): boolean {
    return this.net?.role === 'host';
  }

  /** Leaves the online match: removes the remote soldiers and detaches from the session. */
  public endNetMatch(toMenu = true): void {
    const n = this.net;
    if (!n) {
      // already detached (the match ended): still leave the end screen for the room / lobby
      if (toMenu && this.phase !== 'menu') this.returnToMenu();
      return;
    }
    for (const av of n.avatars.values()) releaseBotActor(av);
    n.session.game = {};
    this.net = null;
    if (toMenu) this.returnToMenu();
  }

  /** The room said the match is over (host ended it or left). */
  private finishNetMatchFromServer(): void {
    const n = this.net;
    if (!n) return;
    const result = n.result;
    this.endNetMatch(false);
    if (result === null || this.phase === 'menu') {
      this.returnToMenu();
      return;
    }
    // keep the end screen the engine already shows for the host; clients get theirs from the result
    if (this.phase === 'playing' || this.phase === 'paused') this.returnToMenu();
  }

  /** Bots per side: filled so both sides end up the same size where the bot count allows. */
  private netTeamCounts(): { h0: number; h1: number; b0: number; b1: number; n0: number; n1: number } {
    const n = this.net!;
    const h0 = n.roster.filter((r) => r.team === 0).length;
    const h1 = n.roster.filter((r) => r.team === 1).length;
    let b0 = 0;
    let b1 = 0;
    for (let k = 0; k < n.settings.bots; k++) {
      if (h0 + b0 <= h1 + b1) b0++;
      else b1++;
    }
    return { h0, h1, b0, b1, n0: h0 + b0, n1: h1 + b1 };
  }

  /** Host, team deathmatch: bots for both sides and spawn points for the other humans. */
  private netSpawnTdm(): void {
    const a = this.worldMap.anchors;
    this.netSpawnTeams(a.allyBotSpawns, a.enemyBotSpawns, 'tdm');
  }

  /** Host: `prefix`-named bots for both sides at the given spawn lists, and the other humans after them. */
  private netSpawnTeams(allyList: THREE.Vector3[], enemyList: THREE.Vector3[], prefix: string): void {
    const a = this.worldMap.anchors;
    const c = this.netTeamCounts();
    const jitter = () => new THREE.Vector3((Math.random() - 0.5) * 2.4, 0, (Math.random() - 0.5) * 2.4);
    const allySp = allyList.length ? allyList : [a.playerSpawnDefault];
    const enemySp = enemyList.length ? enemyList : [a.playerSpawnDefault];
    const towardEnemy = (sp: THREE.Vector3, side: 'ally' | 'enemy') => {
      const t = side === 'ally' ? enemySp[0] : allySp[0];
      return Math.atan2(t.x - sp.x, t.z - sp.z);
    };
    for (let i = 0; i < c.b0; i++) {
      const sp = allySp[i % allySp.length];
      this.spawnBot(`${prefix}-ally-${i}`, 'ally', sp.clone().add(jitter())).yaw = towardEnemy(sp, 'ally');
    }
    for (let i = 0; i < c.b1; i++) {
      const sp = enemySp[i % enemySp.length];
      this.spawnBot(`${prefix}-enemy-${i}`, 'enemy', sp.clone().add(jitter())).yaw = towardEnemy(sp, 'enemy');
    }
    const n = this.net!;
    let k0 = 0;
    let k1 = 0;
    for (const r of n.roster) {
      if (r.cid === n.myCid) continue;
      const sp = r.team === 0 ? allySp[(c.b0 + k0++) % allySp.length] : enemySp[(c.b1 + k1++) % enemySp.length];
      const toward = r.team === 0 ? enemySp[0] : allySp[0];
      const pos = sp.clone().add(jitter());
      const yaw = Math.atan2(-(toward.x - sp.x), -(toward.z - sp.z));
      this.netSpawnRemoteSoldier(r, pos, yaw);
      this.netSendSpawn(r.cid, pos, yaw);
    }
  }

  private netSendSpawn(cid: string, pos: THREE.Vector3, yaw: number): void {
    this.net?.session.sendRaw({ t: 'ev', to: cid, e: { k: 'spawn', x: r2(pos.x), y: r2(pos.y), z: r2(pos.z), yaw: r3(yaw), mode: this.mode } });
  }

  private onNetEvent(from: string, e: unknown): void {
    const n = this.net;
    if (!n || typeof e !== 'object' || e === null) return;
    const ev = e as { k?: string; [key: string]: unknown };
    if (n.role === 'host') {
      if (ev.k === 'hping') {
        n.session.sendRaw({ t: 'ev', to: from, e: { k: 'hpong', n: ev.n } });
        return;
      }
      this.netHostEvent(from, ev);
      return;
    }
    if (ev.k === 'hpong') {
      const t0 = n.mon.hostPingSent.get(Number(ev.n));
      if (t0 !== undefined) {
        n.mon.hostPingSent.delete(Number(ev.n));
        const rtt = performance.now() - t0;
        n.mon.hostRtt = n.mon.hostRtt === null ? rtt : n.mon.hostRtt * 0.7 + rtt * 0.3;
      }
      return;
    }
    if (ev.k === 'hp') {
      this.netClientHp(ev);
      return;
    }
    if (ev.k === 'hit') {
      const kill = ev.kill === true;
      this.hitMarker = kill ? 'kill' : ev.h === true ? 'headshot' : 'hit';
      this.hitMarkerTimer = kill ? 0.5 : 0.22;
      if (kill) this.kills += 1;
      this.audio.playBodyImpact(0, kill);
      return;
    }
    if (ev.k === 'kill') {
      const mine = n.myTeam;
      const kt = Number(ev.kt);
      const vt = Number(ev.vt);
      const me = n.roster.find((r) => r.cid === n.myCid)?.name;
      const kn = ev.kh ? String(ev.kn) : kt === mine ? tx('味方兵', 'Ally') : tx('敵兵', 'Enemy');
      const vn = ev.vh ? String(ev.vn) : vt === mine ? tx('味方兵', 'ally') : tx('敵兵', 'enemy');
      const how = ev.x ? tx('手榴弾で', ' with a grenade') : ev.h ? tx('ヘッドショットで', ' with a headshot') : '';
      const text =
        ev.kh && ev.kn === me
          ? tx(`${vn} を${how}撃破`, `You killed ${vn}${how}`)
          : vt === mine && ev.vh && ev.vn === me
            ? tx(`${kn} に倒された`, `Killed by ${kn}`)
            : tx(`${kn} が ${vn} を${how}撃破`, `${kn} killed ${vn}${how}`);
      this.pushKillFeed(text, ev.h === true, kt === mine);
      return;
    }
    if (ev.k === 'spawn' && n.role === 'client') {
      // a new life / round: full kit at the given spot, then the usual countdown
      this.resetPlayerForDeploy();
      this.playerPos.set(Number(ev.x), Number(ev.y), Number(ev.z));
      this.playerYaw = Number(ev.yaw);
      this.playerPitch = 0;
      this.fallPeakY = this.playerPos.y;
      this.playerDying = false;
      this.playerEliminated = false;
      this.spectateTargetId = null;
      this.netRespawnAt = 0;
      this.viewmodel.root.visible = true;
      this.viewmodel.armsRoot.visible = true;
      this.countdownTimer = 3.0;
      this.lastCountdownBeep = 3;
      this.syncCountdownCamera(0);
      this.emitHud();
    } else if (ev.k === 'result' && n.role === 'client') {
      const w = Number(ev.w);
      n.result = w === 0 || w === 1 ? w : -1;
      this.phase = n.result === -1 ? 'draw' : n.result === n.myTeam ? 'victory' : 'defeat';
      if (document.pointerLockElement) document.exitPointerLock();
      this.emitHud();
    }
  }

  /** The local player's state in wire form (bot yaw convention: 0 looks down +Z). */
  private netLocalState(): ActorState {
    const n = this.net!;
    const moving = Math.hypot(this.playerVel.x, this.playerVel.z) > 0.4;
    return {
      id: 'p:' + n.myCid,
      team: n.myTeam,
      x: r2(this.playerPos.x),
      y: r2(this.playerPos.y),
      z: r2(this.playerPos.z),
      yaw: r3(this.playerYaw + Math.PI),
      pitch: r3(this.playerPitch),
      st: this.stance === 'prone' ? 2 : this.stance === 'crouch' ? 1 : 0,
      w: this.activeWeaponId,
      alive: !this.playerDying && !this.playerEliminated && this.hp > 0,
      f: (moving ? 1 : 0) | (this.playerSprinting ? 2 : 0) | (this.adsActive ? 4 : 0) | (this.reloading ? 8 : 0),
      name: n.roster.find((r) => r.cid === n.myCid)?.name,
    };
  }

  private netBotState(b: BotActor): ActorState {
    return {
      id: b.remoteCid ? 'p:' + b.remoteCid : b.id,
      team: b.team === 'ally' ? 0 : 1,
      x: r2(b.position.x),
      y: r2(b.position.y),
      z: r2(b.position.z),
      yaw: r3(b.yaw),
      pitch: 0,
      st: b.stance === 'prone' ? 2 : b.stance === 'crouch' ? 1 : 0,
      w: b.weapon,
      alive: b.alive,
      f: (b.speedNow > 0.28 ? 1 : 0) | (b.sprinting ? 2 : 0) | (b.adsBlend > 0.5 ? 4 : 0) | (b.reloadTimer > 0 ? 8 : 0),
      name: this.elimNames.get(b.id) ?? NET_BOT_NAMES[(Number(b.id.replace(/\D+/g, '')) || 0) % NET_BOT_NAMES.length],
    };
  }

  private updateNet(dt: number): void {
    const n = this.net!;
    // host: notice the end of the match and tell everyone who won
    if (n.role === 'host' && n.lastPhase !== this.phase) {
      const ph = this.phase;
      n.lastPhase = ph;
      if (ph === 'victory' || ph === 'defeat' || ph === 'draw') {
        n.result = ph === 'victory' ? 0 : ph === 'defeat' ? 1 : -1;
        n.session.sendRaw({ t: 'ev', e: { k: 'result', w: n.result } });
        n.session.end();
      }
    }
    if (n.role === 'client') {
      this.netUpdateClientWorld(dt);
      this.netUpdateObjectiveVisuals(dt);
    } else {
      for (const g of this.thrownGrenades) {
        if (g.visualOnly || n.sentGrenades.has(g) || n.fx.length >= 120) continue;
        n.sentGrenades.add(g);
        const owner = g.ownerId === 'player' ? 'p:' + n.myCid : g.ownerId;
        n.fx.push(['g', g.kind === 'frag' ? 0 : 1, r2(g.pos.x), r2(g.pos.y), r2(g.pos.z), r2(g.vel.x), r2(g.vel.y), r2(g.vel.z), r2(g.fuseTimer), owner]);
      }
    }

    // measured on the wall clock: frame time says nothing about the network
    const wall = performance.now();
    if (n.role === 'client') {
      if (wall - n.mon.hostPingAccum >= 2000) {
        n.mon.hostPingAccum = wall;
        const k = ++n.mon.hostPingSeq;
        n.mon.hostPingSent.set(k, performance.now());
        if (n.mon.hostPingSent.size > 10) n.mon.hostPingSent.delete(n.mon.hostPingSent.keys().next().value as number);
        n.session.sendRaw({ t: 'ev', e: { k: 'hping', n: k } });
      }
    }
    if (wall - n.mon.sampleAccum >= 1000) {
      n.mon.sampleAccum = wall;
      this.netSampleStatus();
    }

    n.sendAccum += dt;
    if (n.sendAccum < NET_SEND_INTERVAL) return;
    n.sendAccum = 0;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    if (n.role === 'client') {
      n.session.sendRaw({ t: 'st', s: this.netLocalState() });
      return;
    }
    const actors: ActorState[] = [this.netLocalState()];
    for (const b of this.bots) {
      const st = this.netBotState(b);
      if (b.remoteCid) {
        // a human: their own report for pose / aim, the host's word for position and life
        const rep = n.remote.get(b.remoteCid)?.s;
        st.name = n.roster.find((r) => r.cid === b.remoteCid)?.name;
        if (rep) {
          st.pitch = rep.pitch;
          st.w = rep.w;
          st.f = rep.f;
        }
      }
      actors.push(st);
    }
    const sc: [number, number] =
      this.mode === 'annihilation'
        ? [this.elimScore.ally, this.elimScore.enemy]
        : this.mode === 'domination'
          ? [Math.floor(this.domAllyScore), Math.floor(this.domEnemyScore)]
          : this.mode === 'ctf'
            ? [ctfScore(this.ctfFlags, 'ally'), ctfScore(this.ctfFlags, 'enemy')]
            : [this.tdmAllyScore, this.tdmEnemyScore];
    let ob: SnapshotMsg['ob'];
    if (this.mode === 'domination') {
      ob = { z: this.domZones.map((z) => [z.owner === 'ally' ? 0 : z.owner === 'enemy' ? 1 : -1, Math.round(z.progress), z.contested ? 1 : 0]) };
    } else if (this.mode === 'ctf') {
      const st = (f: CtfFlag) => (f.state === 'home' ? 'h' : f.state === 'carried' ? 'c' : f.state === 'dropped' ? 'd' : 'x');
      ob = {
        f: this.ctfFlags.map((f) => [st(f), r2(f.pos.x), r2(f.pos.y), r2(f.pos.z), f.carrier === 'player' ? 'p:' + n.myCid : f.carrier ?? '']),
        t: Number.isFinite(this.ctfTimeLeft) ? Math.ceil(this.ctfTimeLeft) : -1,
      };
    }
    const fx = n.fx.length ? n.fx : undefined;
    n.fx = [];
    const code = (b: 'win' | 'loss' | 'draw' | null) => (b === 'win' ? 'w' : b === 'loss' ? 'l' : b === 'draw' ? 'd' : '');
    const el: SnapshotMsg['el'] =
      this.mode === 'annihilation'
        ? [
            this.elimRound,
            Math.ceil(this.elimRoundTimeLeft),
            this.elimRadarShowTimer > 0 ? 1 : 0,
            this.elimRoundOver ? 1 : 0,
            this.elimRoundOver ? code(this.elimBanner) : '',
            this.elimHistory.map(code).join(''),
            this.elimTeamSize,
          ]
        : undefined;
    n.session.sendRaw({ t: 'snap', seq: ++n.seq, tm: r2(this.elapsedSec), a: actors, sc, fx, el, ob });
  }

  /** A model for a remote soldier (not part of this.bots: the AI and hit tests ignore it for now). */
  private netEnsureAvatar(st: ActorState): BotActor {
    const n = this.net!;
    let av = n.avatars.get(st.id);
    const localTeam: 'ally' | 'enemy' = st.team === (n.role === 'host' ? 0 : n.myTeam) ? 'ally' : 'enemy';
    // on the pistol (or an unknown id) the soldier keeps showing their primary
    const weapon: BotWeaponId = isBotWeapon(st.w) ? st.w : (av?.weapon ?? 'carbine');
    if (av && av.team !== localTeam) {
      releaseBotActor(av);
      n.avatars.delete(st.id);
      av = undefined;
    }
    if (av && av.weapon !== weapon) setBotWeaponModel(av, weapon, this.palette);
    if (!av) {
      av = createBotActor(st.id, localTeam, new THREE.Vector3(st.x, st.y, st.z), this.palette, weapon);
      av.yaw = st.yaw;
      this.scene.add(av.group);
      n.avatars.set(st.id, av);
    }
    return av;
  }

  /** Applies a remote soldier's state to its model: position, facing, stance, life. */
  private netPoseAvatar(av: BotActor, st: ActorState, pos: THREE.Vector3, yaw: number, dt: number): void {
    const moved = Math.hypot(pos.x - av.position.x, pos.z - av.position.z);
    av.group.userData.netPitch = st.pitch;
    av.group.userData.netName = st.name ?? (st.id.startsWith('p:') ? 'PLAYER' : 'bot');
    av.position.copy(pos);
    av.yaw = yaw;
    av.stance = NET_STANCES[st.st] ?? 'stand';
    av.sprinting = (st.f & 2) !== 0;
    av.adsBlend = THREE.MathUtils.damp(av.adsBlend, (st.f & 4) !== 0 ? 1 : 0, 8, dt);
    const moving = (st.f & 1) !== 0 || moved > 0.02;
    if (moving) av.walkPhase += dt * (av.sprinting ? 11 : 7.5);
    if (st.alive && !av.alive) {
      av.alive = true;
      this.resetBotPoseTransform(av);
    } else if (!st.alive && av.alive) {
      av.alive = false;
      av.deathTimer = 0;
      av.deathStartY = av.bodyPivot.position.y;
      av.deathStartPitch = av.bodyPivot.rotation.x;
      av.deathFallPitch = Math.random() < 0.5 ? -1.52 : 1.52;
      av.deathFallRoll = (Math.random() - 0.5) * 0.72;
    }
    if (av.alive) {
      av.group.visible = true;
      this.applyBotPose(av, dt, moving);
      this.netSoldierFootstep(av, moved);
    } else {
      av.group.position.copy(av.position);
      av.group.rotation.y = av.yaw;
      av.deathTimer += dt;
      this.animateBotDeathCollapse(av, dt);
    }
  }

  /** Host: another human's soldier, in this.bots so bots fight it and rounds hit it (its AI is skipped). */
  private netSpawnRemoteSoldier(r: RosterEntry, pos: THREE.Vector3, yaw: number): BotActor {
    const n = this.net!;
    const id = 'p:' + r.cid;
    const old = this.bots.find((b) => b.id === id);
    if (old) {
      releaseBotActor(old);
      this.bots.splice(this.bots.indexOf(old), 1);
    }
    const rep = n.remote.get(r.cid)?.s;
    const w = (rep && ['carbine', 'smg', 'dmr', 'shotgun', 'lmg'].includes(rep.w) ? rep.w : 'carbine') as BotWeaponId;
    const team: 'ally' | 'enemy' = r.team === 0 ? 'ally' : 'enemy';
    const b = createBotActor(id, team, pos.clone(), this.palette, w);
    b.remoteCid = r.cid;
    b.yaw = yaw + Math.PI;
    b.squadId = 900 + n.roster.indexOf(r);
    b.platoonId = b.squadId;
    b.role = 'pointman';
    b.fireCooldown = 9999;
    this.scene.add(b.group);
    this.bots.push(b);
    n.remote.set(r.cid, { s: { ...(rep ?? this.netBotState(b)), x: pos.x, y: pos.y, z: pos.z, yaw: b.yaw }, at: performance.now() });
    return b;
  }

  /** Host, per frame: move a human's soldier toward their latest report and pose it. */
  private netDriveRemoteSoldier(b: BotActor, dt: number): void {
    const n = this.net;
    const r = n?.remote.get(b.remoteCid!);
    if (!r) {
      this.applyBotPose(b, dt, false);
      return;
    }
    const st = r.s;
    // they deployed with another primary: their soldier carries it (others see it through the snapshots)
    if (st.w !== b.weapon && isBotWeapon(st.w)) setBotWeaponModel(b, st.w, this.palette);
    const far = Math.hypot(st.x - b.position.x, st.z - b.position.z) > 5 || Math.abs(st.y - b.position.y) > 2.5;
    const k = far || performance.now() - r.at > 1500 ? 1 : 1 - Math.exp(-18 * dt);
    const px = b.position.x;
    const pz = b.position.z;
    b.position.x += (st.x - b.position.x) * k;
    b.position.y += (st.y - b.position.y) * k;
    b.position.z += (st.z - b.position.z) * k;
    b.velocity.set((b.position.x - px) / Math.max(dt, 0.001), 0, (b.position.z - pz) / Math.max(dt, 0.001));
    b.speedNow = Math.hypot(b.velocity.x, b.velocity.z);
    b.yaw = this.lerpAngle(b.yaw, st.yaw, Math.min(1, 18 * dt));
    b.stance = NET_STANCES[st.st] ?? 'stand';
    b.sprinting = (st.f & 2) !== 0;
    b.adsBlend = THREE.MathUtils.damp(b.adsBlend, (st.f & 4) !== 0 ? 1 : 0, 8, dt);
    const moving = (st.f & 1) !== 0 || b.speedNow > 0.3;
    if (moving) b.walkPhase += dt * (b.sprinting ? 11 : 7.5);
    this.applyBotPose(b, dt, moving);
    // their footsteps: heard by the host, and by the bots of the other side (like the host's own steps)
    if (!far && this.netSoldierFootstep(b, Math.hypot(b.position.x - px, b.position.z - pz))) {
      const h = GAME_TUNING.bot.hearing;
      const radius = b.stance === 'prone' ? h.prone : b.stance === 'crouch' ? h.crouch : b.sprinting ? h.sprint : h.walk;
      this.emitNoise(b.position, radius, b.team);
    }
  }

  /** Host: a human's soldier came back (TDM respawn timer): tell them where they are. */
  private netRespawnRemote(b: BotActor): void {
    const n = this.net;
    if (!n || !b.remoteCid) return;
    const toward = (b.team === 'ally' ? this.worldMap.anchors.enemyBotSpawns[0] : this.worldMap.anchors.allyBotSpawns[0]) ?? this.playerPos;
    const yaw = Math.atan2(-(toward.x - b.position.x), -(toward.z - b.position.z));
    b.yaw = yaw + Math.PI;
    n.remote.set(b.remoteCid, { s: { ...this.netBotState(b), x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.yaw }, at: performance.now() });
    this.netSendSpawn(b.remoteCid, b.position, yaw);
  }

  /** Host: a human's soldier was hurt (or killed): their own screen shows it. */
  private netNotifyRemoteHp(b: BotActor, from: THREE.Vector3, attackerId: string): void {
    const n = this.net;
    if (!n || !b.remoteCid) return;
    const src = attackerId === 'player' ? this.playerPos : this.bots.find((x) => x.id === attackerId)?.position ?? from;
    n.session.sendRaw({
      t: 'ev',
      to: b.remoteCid,
      e: { k: 'hp', hp: Math.max(0, Math.round(b.hp)), ar: Math.round(b.armor), f: [r2(src.x), r2(src.y), r2(src.z)], leg: b.legWound, arm: b.armWound },
    });
  }

  /** Host: confirm a hit to the human who fired it (hit marker, and their kill count). */
  private netNotifyShooter(cid: string, head: boolean, kill: boolean): void {
    this.net?.session.sendRaw({ t: 'ev', to: cid, e: { k: 'hit', h: head, kill } });
  }

  private netName(id: string): string {
    const n = this.net!;
    if (id === 'player') return n.roster.find((r) => r.cid === n.myCid)?.name ?? 'HOST';
    if (id.startsWith('p:')) return n.roster.find((r) => r.cid === id.slice(2))?.name ?? 'PLAYER';
    return this.elimNames.get(id) ?? 'bot';
  }

  /** Host: everyone's kill feed. Teams in the host frame (0 = host side). */
  private netBroadcastKill(killerId: string, killerTeam: 'ally' | 'enemy', victimId: string, victimTeam: 'ally' | 'enemy', head: boolean, explosive: boolean): void {
    const n = this.net;
    if (!n) return;
    const human = (id: string) => id === 'player' || id.startsWith('p:');
    const e = {
      k: 'kill',
      kn: this.netName(killerId),
      kt: killerTeam === 'ally' ? 0 : 1,
      kh: human(killerId),
      vn: this.netName(victimId),
      vt: victimTeam === 'ally' ? 0 : 1,
      vh: human(victimId),
      h: head,
      x: explosive,
    };
    n.session.sendRaw({ t: 'ev', e });
    // the host's own feed names the humans too
    if (human(killerId) && killerId !== 'player') {
      const victim = e.vh ? e.vn : tx('敵兵', 'enemy');
      const how = explosive ? tx('手榴弾で', ' with a grenade') : head ? tx('ヘッドショットで', ' with a headshot') : '';
      this.pushKillFeed(tx(`${e.kn} が ${victim} を${how}撃破`, `${e.kn} killed ${victim}${how}`), head, killerTeam === 'ally');
    } else if (victimId.startsWith('p:')) {
      this.pushKillFeed(tx(`${e.vn} がダウン`, `${e.vn} is down`), false, victimTeam !== 'ally');
    }
  }

  /** Client: healing (dressing, crate) is local, so tell the host, who keeps our real health. */
  private netReportHeal(amount: number): void {
    if (this.net?.role === 'client') this.net.session.sendRaw({ t: 'ev', e: { k: 'heal', a: Math.round(amount) } });
  }

  // ---------------------------------------------------------------- lag compensation (host)
  private netHistory = new Map<string, PastPose[]>();

  /** Host, every frame: where each soldier (and the host player) is, kept for LAG_COMP_KEEP_SEC. */
  private netRecordHistory(): void {
    const t = this.elapsedSec;
    const push = (id: string, pose: PastPose) => {
      let h = this.netHistory.get(id);
      if (!h) this.netHistory.set(id, (h = []));
      if (h.length && h[h.length - 1].t === t) h[h.length - 1] = pose;
      else h.push(pose);
      while (h.length > 2 && h[1].t < t - LAG_COMP_KEEP_SEC) h.shift();
    };
    for (const b of this.bots) {
      if (!b.alive) continue;
      push(b.id, { t, x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.yaw, stance: b.stance, eye: 0, lean: 0 });
    }
    push('player', {
      t,
      x: this.playerPos.x,
      y: this.playerPos.y,
      z: this.playerPos.z,
      yaw: this.playerYaw + Math.PI,
      stance: this.stance,
      eye: this.currentEyeHeight,
      lean: this.appliedLean,
    });
    if (this.netHistory.size > this.bots.length + 8) {
      for (const id of this.netHistory.keys()) if (id !== 'player' && !this.bots.some((b) => b.id === id)) this.netHistory.delete(id);
    }
  }

  /** Where a soldier was at host time t (blended between frames), or null without history. */
  private netPoseAt(id: string, t: number): PastPose | null {
    const h = this.netHistory.get(id);
    if (!h || h.length === 0) return null;
    if (t <= h[0].t) return h[0];
    if (t >= h[h.length - 1].t) return null; // now: use the live pose
    let i = h.length - 2;
    while (i > 0 && h[i].t > t) i--;
    const a = h[i];
    const b = h[i + 1];
    const k = (t - a.t) / Math.max(1e-6, b.t - a.t);
    const dyaw = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    return {
      t,
      x: a.x + (b.x - a.x) * k,
      y: a.y + (b.y - a.y) * k,
      z: a.z + (b.z - a.z) * k,
      yaw: a.yaw + dyaw * k,
      stance: k < 0.5 ? a.stance : b.stance,
      eye: a.eye + (b.eye - a.eye) * k,
      lean: a.lean + (b.lean - a.lean) * k,
    };
  }

  private pastBoxes: Hitbox[] = [];

  /** Hit parts at a past pose (a still body; players get their head put at their camera height). */
  private pastHitboxes(h: PastPose, isPlayer: boolean): Hitbox[] {
    const pose = {
      x: h.x,
      y: h.y,
      z: h.z,
      yaw: h.yaw,
      stance: h.stance,
      moving: false,
      sprinting: false,
      walkPhase: 0,
      throwK: null,
      ads: 0,
      reload: null,
      looting: false,
      lean: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    };
    if (isPlayer) {
      const head = getHitboxes(pose, this.pastBoxes)[0];
      pose.offsetX = h.x - head.ax;
      pose.offsetY = h.y + h.eye - 0.04 - head.ay;
      pose.offsetZ = h.z - head.az;
      pose.lean = h.lean;
    }
    return getHitboxes(pose, this.pastBoxes);
  }

  /** Host: things the other players ask for — their rounds, grenades and self-inflicted damage. */
  private netHostEvent(from: string, ev: { k?: string; [key: string]: unknown }): void {
    const soldier = this.bots.find((b) => b.remoteCid === from);
    if (!soldier || !soldier.alive) return;
    if (this.countdownTimer > 0) return;
    const vec = (v: unknown): THREE.Vector3 | null =>
      Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x)) ? new THREE.Vector3(v[0], v[1], v[2]) : null;
    if (ev.k === 'shot') {
      const w = String(ev.w) as WeaponId;
      const spec = WEAPON_SPECS[w];
      const o = vec(ev.o);
      if (!spec || !o || !Array.isArray(ev.d)) return;
      // rounds must start at the shooter (allow for latency), at most one weapon's pellets per message
      if (o.distanceTo(soldier.position) > 4.5) o.set(soldier.position.x, soldier.position.y + 1.5, soldier.position.z);
      // lag compensation: the host clock of what the shooter had on screen (older than LAG_COMP_MAX_SEC is not trusted)
      const ht = Number(ev.ht);
      const rewind = Number.isFinite(ht) ? THREE.MathUtils.clamp(this.elapsedSec - ht, 0, LAG_COMP_MAX_SEC) : 0;
      for (const d of (ev.d as unknown[]).slice(0, spec.pellets ?? 1)) {
        const dir = vec(d);
        if (!dir || dir.lengthSq() < 0.5) continue;
        dir.normalize();
        this.spawnProjectile(o, dir, spec.muzzleSpeed, soldier.team, soldier.id, false, spec.damage, spec.headMultiplier, rewind);
      }
      soldier.lastShotAt = this.elapsedSec;
      this.audio.playGunshot((['carbine', 'smg', 'dmr', 'shotgun', 'lmg', 'pistol'].includes(w) ? w : 'carbine') as BotWeaponId, soldier.position.distanceTo(this.playerPos), o);
    } else if (ev.k === 'nade') {
      const o = vec(ev.o);
      const v = vec(ev.v);
      if (!o || !v || o.distanceTo(soldier.position) > 4.5 || v.length() > 40) return;
      const kind: GrenadeKind = ev.g === 1 ? 'smoke' : 'frag';
      this.netAddGrenade(kind, o, v, kind === 'frag' ? 3.0 : 1.1, soldier.id, soldier.team, false);
    } else if (ev.k === 'flag') {
      const f = this.ctfFlags[Number(ev.i)];
      if (!f || this.mode !== 'ctf' || !canTake(f, soldier.team) || flagCarriedBy(this.ctfFlags, soldier.id)) return;
      if (Math.hypot(f.pos.x - soldier.position.x, f.pos.z - soldier.position.z) > GAME_TUNING.ctf.pickupRange + 1.5) return;
      for (const p of this.ctfBotPick.values()) if (p.flagId === f.id) return;
      this.ctfTake(f, soldier.id, soldier.team);
    } else if (ev.k === 'heal') {
      const a = Math.max(0, Math.min(60, Number(ev.a) || 0));
      soldier.hp = Math.min(soldier.maxHp, soldier.hp + a);
      const relief = GAME_TUNING.damage.bandageWoundRelief;
      soldier.legWound = Math.min(soldier.legWound, relief);
      soldier.armWound = Math.min(soldier.armWound, relief);
    } else if (ev.k === 'selfdmg') {
      const a = Math.max(0, Math.min(200, Number(ev.a) || 0));
      if (a <= 0) return;
      this.applyDamageToBot(soldier, a, soldier.position, _vecH.set(0, -1, 0), null, { isPlayer: false, ownerId: soldier.id, ownerTeam: soldier.team }, ev.x === true);
    }
  }

  /** A grenade in flight: real (host) or for drawing only (clients). */
  private netAddGrenade(kind: GrenadeKind, pos: THREE.Vector3, vel: THREE.Vector3, fuse: number, ownerId: string, ownerTeam: 'ally' | 'enemy', visualOnly: boolean): void {
    const mesh = kind === 'frag' ? new THREE.Mesh(this.sharedFragGeo, this.sharedFragMat) : new THREE.Mesh(this.sharedSmokeCanGeo, this.sharedSmokeCanMat);
    if (kind === 'frag') mesh.scale.set(1, 1.24, 1);
    mesh.castShadow = true;
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.thrownGrenades.push({
      kind,
      pos: pos.clone(),
      vel: vel.clone(),
      fuseTimer: fuse,
      bounces: 0,
      spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
      mesh,
      ownerId,
      ownerTeam,
      isPlayer: false,
      visualOnly,
    });
  }

  /** Client: draw the host's rounds and grenades (not our own, already drawn when fired). */
  private netPlayFx(fx: (string | number)[][]): void {
    const n = this.net!;
    const myId = 'p:' + n.myCid;
    for (const f of fx) {
      if (f[0] === 's' && f.length >= 10) {
        if (f[8] === myId) continue;
        const o = _vecH.set(Number(f[1]), Number(f[2]), Number(f[3]));
        const d = _vecG.set(Number(f[4]), Number(f[5]), Number(f[6])).normalize();
        const team: 'ally' | 'enemy' = Number(f[7]) === n.myTeam ? 'ally' : 'enemy';
        const w = String(f[9]);
        const speed = (WEAPON_SPECS as Record<string, { muzzleSpeed: number }>)[w]?.muzzleSpeed ?? 250;
        this.spawnProjectile(o.clone(), d.clone(), speed, team, String(f[8]), false, 0, 0);
        this.audio.playGunshot((['carbine', 'smg', 'dmr', 'shotgun', 'lmg', 'pistol'].includes(w) ? w : 'carbine') as BotWeaponId, o.distanceTo(this.playerPos), o);
      } else if (f[0] === 'g' && f.length >= 10) {
        if (f[9] === myId) continue;
        const kind: GrenadeKind = Number(f[1]) === 1 ? 'smoke' : 'frag';
        this.netAddGrenade(kind, new THREE.Vector3(Number(f[2]), Number(f[3]), Number(f[4])), new THREE.Vector3(Number(f[5]), Number(f[6]), Number(f[7])), Number(f[8]), String(f[9]), 'enemy', true);
      }
    }
  }

  /** Client: the host's word on our health. Lower = we were hit (flash, direction, sound); 0 = down. */
  private netClientHp(ev: { [key: string]: unknown }): void {
    const hp = Math.max(0, Number(ev.hp) || 0);
    const f = Array.isArray(ev.f) ? (ev.f as number[]) : null;
    if (hp < this.hp) {
      this.damageFlash = 1.0;
      this.looting = null;
      if (f) {
        this.audio.playPlayerHurt();
        let rel = Math.atan2(f[0] - this.playerPos.x, f[2] - this.playerPos.z) - (this.playerYaw + Math.PI);
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        this.damageDirDeg = THREE.MathUtils.radToDeg(rel);
      }
    }
    this.hp = hp;
    if (typeof ev.ar === 'number') this.armor = ev.ar;
    if (typeof ev.leg === 'number') this.playerWounds.legWound = ev.leg;
    if (typeof ev.arm === 'number') this.playerWounds.armWound = ev.arm;
    if (hp <= 0 && !this.playerDying && !this.playerEliminated) {
      // down: the death fall, then wait for the host (TDM respawn / next elimination round)
      this.deaths += 1;
      this.bleeding = false;
      this.playerDying = true;
      this.playerDeathTimer = 0;
      this.playerDeathOutcome = 'spectate';
      this.playerDeathDuration = 1.75;
      this.playerDeathRollSign = this.damageDirDeg !== null ? (this.damageDirDeg >= 0 ? -1 : 1) : 1;
      // the host's respawn timer for soldiers in team deathmatch (elimination: out until the next round)
      this.netRespawnAt = this.mode === 'tdm' ? performance.now() + 12000 : 0;
      this.reloading = false;
      this.adsActive = false;
      this.mouseDownLeft = false;
    }
    this.emitHud();
  }

  /** Client: the host's elimination round state, turned to our side's point of view. */
  private netApplyElimState(el: NonNullable<SnapshotMsg['el']>): void {
    const n = this.net!;
    const flip = n.myTeam === 1;
    const conv = (c: string): 'win' | 'loss' | 'draw' | null =>
      c === 'w' ? (flip ? 'loss' : 'win') : c === 'l' ? (flip ? 'win' : 'loss') : c === 'd' ? 'draw' : null;
    const [round, timeLeft, radar, over, banner, history, teamSize] = el;
    const wasOver = this.elimRoundOver;
    this.elimRound = round;
    this.elimRoundTimeLeft = timeLeft;
    if (radar && this.elimRadarShowTimer <= 0) this.audio.playObjectiveCue('alert');
    this.elimRadarShowTimer = radar ? 1 : 0;
    this.elimRoundOver = over === 1;
    this.elimBanner = conv(banner);
    this.elimHistory = [...history].map(conv).filter((x): x is 'win' | 'loss' | 'draw' => x !== null);
    this.elimTeamSize = teamSize;
    if (this.elimRoundOver && !wasOver && this.elimBanner) {
      this.audio.playObjectiveCue(this.elimBanner === 'win' ? 'capture' : 'alert');
      const label = this.elimBanner === 'win' ? tx('ラウンド勝利', 'Round won') : this.elimBanner === 'loss' ? tx('ラウンド敗北', 'Round lost') : tx('ラウンド引き分け', 'Round drawn');
      this.pushKillFeed(`ROUND ${round} ${label}`, false, this.elimBanner === 'win');
    }
  }

  /** Once a second: rates, delays and a quality verdict for the network display. */
  private netSampleStatus(): void {
    const n = this.net!;
    const m = n.mon;
    const now = performance.now();
    const st = n.session.stats;
    const prev = m.lastStats;
    const span = prev ? Math.max(0.2, (now - prev.at) / 1000) : 1;
    const kbIn = prev ? (st.bytesIn - prev.bytesIn) / 1024 / span : 0;
    const kbOut = prev ? (st.bytesOut - prev.bytesOut) / 1024 / span : 0;
    const msgsOut = prev ? (st.msgsOut - prev.msgsOut) / span : 0;
    m.lastStats = { at: now, msgsIn: st.msgsIn, bytesIn: st.bytesIn, msgsOut: st.msgsOut, bytesOut: st.bytesOut };

    const rate = (arr: number[]) => arr.filter((t) => now - t <= 2000).length / 2;
    const snapHz = rate(m.snapArrivals);
    const recent = m.snapArrivals.filter((t) => now - t <= 3000);
    let jitter = 0;
    if (recent.length > 2) {
      const gaps = recent.slice(1).map((t, i) => t - recent[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      jitter = Math.sqrt(gaps.reduce((a, g) => a + (g - mean) ** 2, 0) / gaps.length);
    }
    const lastSnapAge = m.snapArrivals.length ? now - m.snapArrivals[m.snapArrivals.length - 1] : Infinity;
    if (n.role === 'client' && recent.length > 4) {
      // keep enough of a buffer that the next snapshot is (almost) always there before we need it:
      // one and a half usual gaps plus two standard deviations of their spread, eased in
      const gaps = recent.slice(1).map((t, i) => t - recent[i]);
      const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
      const target = THREE.MathUtils.clamp(mean * 1.5 + jitter * 2 + 10, 90, 260);
      m.interpDelay += (target - m.interpDelay) * 0.5;
    }

    const peers: NetStatus['peers'] = [];
    let peerMsgs = 0;
    if (n.role === 'host') {
      for (const r of n.roster) {
        if (r.cid === n.myCid) continue;
        const arr = m.stateArrivals.get(r.cid) ?? [];
        const hz = rate(arr);
        peerMsgs += hz;
        peers.push({ name: r.name, hz, ageMs: arr.length ? now - arr[arr.length - 1] : Infinity });
      }
    }
    // messages arriving at the Durable Object per second: the host's snapshots and events, every player's
    // states, their host pings (and the replies), and everyone's room pings; billed at 20 messages = 1 request
    const players = n.roster.length;
    const doMsgsPerSec = n.role === 'host' ? msgsOut + peerMsgs + (players - 1) * 0.5 + 0.5 : 0;
    const doReqPerHour = Math.round((doMsgsPerSec / 20) * 3600);

    const rtt = Math.max(st.serverRtt ?? 0, m.hostRtt ?? 0);
    let quality: NetStatus['quality'] = rtt < 90 ? 'good' : rtt < 170 ? 'fair' : 'poor';
    let note: string | null = null;
    if (n.role === 'client') {
      if (lastSnapAge > 800) {
        quality = 'poor';
        note = tx('ホストからの更新が途切れています', 'Updates from the host have stopped');
      } else if (snapHz < 12) {
        quality = quality === 'good' ? 'fair' : 'poor';
        note = tx('ホストの更新が遅れています（ホストの処理落ち・回線）', 'Host updates are late (host slowdown or network)');
      } else if (jitter > 40 && quality === 'good') {
        quality = 'fair';
        note = tx('更新の間隔がばらついています', 'Update timing is uneven');
      }
    } else {
      const late = peers.filter((p) => p.ageMs > 800);
      if (late.length) {
        quality = 'poor';
        note = tx(`${late.map((p) => p.name).join('・')} からの更新が途切れています`, `Updates from ${late.map((p) => p.name).join(', ')} have stopped`);
      }
    }
    m.status = {
      role: n.role,
      players,
      serverRtt: st.serverRtt === null ? null : Math.round(st.serverRtt),
      hostRtt: m.hostRtt === null ? null : Math.round(m.hostRtt),
      snapHz,
      snapJitterMs: Math.round(jitter),
      lastSnapAgeMs: Number.isFinite(lastSnapAge) ? Math.round(lastSnapAge) : -1,
      kbInPerSec: Math.round(kbIn * 10) / 10,
      kbOutPerSec: Math.round(kbOut * 10) / 10,
      msgsOutPerSec: Math.round(msgsOut * 10) / 10,
      peers,
      doReqPerHour,
      interpDelayMs: Math.round(m.interpDelay),
      quality,
      note,
    };
  }

  private netUpdateClientWorld(dt: number): void {
    const n = this.net!;
    if (n.snaps.length === 0) return;
    const renderAt = performance.now() - n.mon.interpDelay;
    let a = n.snaps[0];
    let b = n.snaps[n.snaps.length - 1];
    for (let i = 0; i < n.snaps.length - 1; i++) {
      if (n.snaps[i].at <= renderAt && n.snaps[i + 1].at >= renderAt) {
        a = n.snaps[i];
        b = n.snaps[i + 1];
        break;
      }
    }
    const span = Math.max(1, b.at - a.at);
    const k = THREE.MathUtils.clamp((renderAt - a.at) / span, 0, 1);
    n.mon.viewHostTime = THREE.MathUtils.lerp(a.m.tm, b.m.tm, k);
    const prev = new Map(a.m.a.map((x) => [x.id, x]));
    const seen = new Set<string>();
    const myId = 'p:' + n.myCid;
    for (const st of b.m.a) {
      if (st.id === myId) continue;
      seen.add(st.id);
      const av = this.netEnsureAvatar(st);
      const p0 = prev.get(st.id) ?? st;
      const pos = _vecH.set(
        THREE.MathUtils.lerp(p0.x, st.x, k),
        THREE.MathUtils.lerp(p0.y, st.y, k),
        THREE.MathUtils.lerp(p0.z, st.z, k)
      );
      const dyaw = Math.atan2(Math.sin(st.yaw - p0.yaw), Math.cos(st.yaw - p0.yaw));
      this.netPoseAvatar(av, st, pos.clone(), p0.yaw + dyaw * k, dt);
    }
    for (const [id, av] of n.avatars) {
      if (!seen.has(id)) {
        releaseBotActor(av);
        n.avatars.delete(id);
      }
    }
  }

  /** Client: team scores from a snapshot, in our side's frame (applied on arrival). */
  private netApplyScores(sc: [number, number]): void {
    const n = this.net!;
    const mine = sc[n.myTeam];
    const theirs = sc[n.myTeam === 0 ? 1 : 0];
    if (this.mode === 'annihilation') {
      this.elimScore.ally = mine;
      this.elimScore.enemy = theirs;
    } else if (this.mode === 'domination') {
      this.domAllyScore = mine;
      this.domEnemyScore = theirs;
    } else if (this.mode !== 'ctf') {
      this.tdmAllyScore = mine;
      this.tdmEnemyScore = theirs;
    }
  }

  /**
   * Client on team 1: the CTF layout was built in the host's frame (its base = "ally"). Swap the sides so
   * our base, our flags and their colours are ours; flags keep their order, which the snapshots rely on.
   */
  private netMirrorCtf(): void {
    if (!this.ctfBases) return;
    this.ctfBases = { ally: this.ctfBases.enemy, enemy: this.ctfBases.ally };
    this.ctfSpawnSpots = { ally: this.ctfSpawnSpots.enemy, enemy: this.ctfSpawnSpots.ally };
    for (const f of this.ctfFlags) f.owner = f.owner === 'ally' ? 'enemy' : 'ally';
    // rebuild the coloured flags and base markers
    for (const c of [...this.modeGroup.children]) this.modeGroup.remove(c);
    this.ctfFlagMeshes.clear();
    for (const f of this.ctfFlags) {
      const mesh = createFlagBeacon(f.owner, new THREE.Vector3(f.home.x, f.home.y, f.home.z));
      this.ctfFlagMeshes.set(f.id, mesh);
      this.modeGroup.add(mesh.group);
    }
    for (const side of ['ally', 'enemy'] as const) {
      this.modeGroup.add(createCtfBaseMarker(side, this.ctfBases[side], GAME_TUNING.ctf.goalRadius, ctfBaseRadius(this.mapId)));
    }
  }

  /** Client: zones / flags from the host, in our side's frame (team 1 sees the sides swapped). */
  private netApplyObjectives(ob: NonNullable<SnapshotMsg['ob']>): void {
    const n = this.net!;
    const flip = n.myTeam === 1;
    const side = (t: number): 'ally' | 'enemy' => ((t === 0) !== flip ? 'ally' : 'enemy');
    if (ob.z && this.mode === 'domination') {
      ob.z.forEach(([owner, progress, contested], i) => {
        const z = this.domZones[i];
        if (!z) return;
        const prev = z.owner;
        z.owner = owner === -1 ? 'neutral' : side(owner);
        z.progress = flip ? -progress : progress;
        z.contested = contested === 1;
        if (prev !== z.owner && z.owner !== 'neutral') {
          this.audio.playObjectiveCue(z.owner === 'ally' ? 'capture' : 'alert');
          this.pushKillFeed(z.owner === 'ally' ? tx(`拠点 ${z.id} (${z.label}) を制圧`, `Zone ${z.id} (${z.label}) captured`) : tx(`拠点 ${z.id} (${z.label}) が敵に奪取された`, `The enemy took zone ${z.id} (${z.label})`), false, z.owner === 'ally');
        }
      });
    }
    if (ob.f && this.mode === 'ctf') {
      const myId = 'p:' + n.myCid;
      ob.f.forEach(([st, x, y, z, carrier], i) => {
        const f = this.ctfFlags[i];
        if (!f) return;
        const prevState = f.state;
        const prevCarrier = f.carrier;
        f.state = st === 'h' ? 'home' : st === 'c' ? 'carried' : st === 'd' ? 'dropped' : 'captured';
        f.pos = { x, y, z };
        f.carrier = st === 'c' ? (carrier === myId ? 'player' : carrier || null) : null;
        if (f.state !== prevState || f.carrier !== prevCarrier) {
          const mineFlag = f.owner === 'ally';
          if (f.state === 'carried' && f.carrier === 'player') {
            this.audio.playObjectiveCue('pickup');
            this.pushKillFeed(tx('敵フラッグを確保 — 自陣ゴールへ運べ', 'You have the enemy flag — bring it home'), false, true);
          } else if (f.state === 'carried') {
            if (mineFlag) this.audio.playObjectiveCue('alert');
            this.pushKillFeed(mineFlag ? tx('敵が味方フラッグを奪った！', 'The enemy took our flag!') : tx('味方が敵フラッグを確保', 'A teammate grabbed the enemy flag'), false, !mineFlag);
          } else if (f.state === 'dropped' && prevState === 'carried') {
            this.pushKillFeed(mineFlag ? tx('味方フラッグが落ちた — 敵に拾わせるな', 'Our flag is down — don\'t let them pick it up') : tx('敵フラッグが落ちた', 'Enemy flag dropped'), false, !mineFlag);
          } else if (f.state === 'captured') {
            this.audio.playObjectiveCue(mineFlag ? 'alert' : 'capture');
            this.pushKillFeed(mineFlag ? tx('敵チームが味方フラッグを持ち帰った', 'The enemy team captured our flag') : tx('敵フラッグを持ち帰った', 'Enemy flag captured'), false, !mineFlag);
          } else if (f.state === 'home' && prevState === 'dropped') {
            this.pushKillFeed(mineFlag ? tx('味方フラッグが自陣に戻った', 'Our flag is back at base') : tx('敵フラッグが敵陣に戻った', 'The enemy flag returned to their base'), false, mineFlag);
          }
        }
      });
      if (typeof ob.t === 'number') this.ctfTimeLeft = ob.t < 0 ? Infinity : ob.t;
    }
  }

  /** Client, per frame: zone colours and flag positions (the host's rule code does this on the host). */
  private netUpdateObjectiveVisuals(dt: number): void {
    const n = this.net!;
    if (this.mode === 'domination') {
      for (const z of this.domZones) {
        z.crystal.rotation.y += dt * 1.3;
        const col = z.owner === 'ally' ? 0x38bdf8 : z.owner === 'enemy' ? 0xf43f5e : 0x94a3b8;
        z.ringMat.color.setHex(col);
        z.crystalMat.color.setHex(col);
      }
    } else if (this.mode === 'ctf') {
      for (const f of this.ctfFlags) {
        const mesh = this.ctfFlagMeshes.get(f.id);
        if (!mesh) continue;
        mesh.pennant.rotation.y = Math.sin(this.elapsedSec * 4 + f.home.x) * 0.25;
        if (f.state === 'captured') {
          mesh.group.visible = false;
        } else if (f.state === 'carried') {
          const c = f.carrier === 'player' ? this.playerPos : f.carrier ? n.avatars.get(f.carrier)?.position : undefined;
          if (c) mesh.group.position.set(c.x, c.y + 0.5, c.z);
          mesh.group.visible = f.carrier !== 'player';
        } else {
          mesh.group.visible = true;
          mesh.group.position.set(f.pos.x, f.pos.y, f.pos.z);
        }
      }
    }
  }

  /** Places a bot's model and eases its joints toward the pose for its stance / movement / actions. */
  private applyBotPose(bot: BotActor, dt: number, isMoving: boolean): void {
      // Update articulated visual mesh across Stand / Crouch / Prone / Sprint / Grenade Throw
      bot.group.position.copy(bot.position);
      bot.group.rotation.y = bot.yaw;

      // Pose targets come from the same function the hitboxes use, so the model and its hit parts agree.
      const bp = computeBodyPose(
        {
          stance: bot.stance,
          moving: isMoving,
          sprinting: bot.sprinting,
          walkPhase: bot.walkPhase,
          throwK: bot.throwAnimTimer > 0 ? 1 - bot.throwAnimTimer / 0.42 : null,
          ads: bot.adsBlend,
          reload: bot.reloadTimer > 0 ? 1 - bot.reloadTimer / Math.max(0.01, bot.reloadTotal) : null,
          looting: bot.lootTimer > 0 || bot.aidTimer > 0 || this.ctfBotPick.has(bot.id),
        },
        _botPose
      );
      const targetPivotY = bp.pivotY;
      const targetPivotZ = bp.pivotZ;
      const targetPivotRx = bp.pivotRx;
      const targetUpperRx = bp.upperRx;
      const targetHeadRx = bp.headRx;
      const targetLeftLegRx = bp.leftLegRx;
      const targetLeftLegRz = bp.leftLegRz;
      const targetLeftKneeRx = bp.leftKneeRx;
      const targetRightLegRx = bp.rightLegRx;
      const targetRightLegRz = bp.rightLegRz;
      const targetRightKneeRx = bp.rightKneeRx;
      const targetLeftArmRx = bp.leftArmRx;
      const targetLeftArmRz = bp.leftArmRz;
      const targetLeftForeRx = bp.leftForeRx;
      const targetRightArmRx = bp.rightArmRx;
      const targetRightArmRz = bp.rightArmRz;
      const targetRightForeRx = bp.rightForeRx;
      const targetRifleX = bp.rifleX;
      const targetRifleY = bp.rifleY;
      const targetRifleZ = bp.rifleZ;
      const targetRifleRx = bp.rifleRx;

      const d12 = 12;
      const d14 = 14;
      bot.bodyPivot.position.y = THREE.MathUtils.damp(bot.bodyPivot.position.y, targetPivotY, d12, dt);
      bot.bodyPivot.position.z = THREE.MathUtils.damp(bot.bodyPivot.position.z, targetPivotZ, d12, dt);
      bot.bodyPivot.rotation.x = THREE.MathUtils.damp(bot.bodyPivot.rotation.x, targetPivotRx, d12, dt);
      bot.bodyPivot.rotation.z = THREE.MathUtils.damp(bot.bodyPivot.rotation.z, 0, d12, dt);
      bot.upperBody.rotation.x = THREE.MathUtils.damp(bot.upperBody.rotation.x, targetUpperRx, d12, dt);
      bot.headGroup.rotation.x = THREE.MathUtils.damp(bot.headGroup.rotation.x, targetHeadRx, d12, dt);

      bot.leftLeg.rotation.x = THREE.MathUtils.damp(bot.leftLeg.rotation.x, targetLeftLegRx, d14, dt);
      bot.leftLeg.rotation.z = THREE.MathUtils.damp(bot.leftLeg.rotation.z, targetLeftLegRz, d14, dt);
      bot.leftKnee.rotation.x = THREE.MathUtils.damp(bot.leftKnee.rotation.x, targetLeftKneeRx, d14, dt);
      bot.rightLeg.rotation.x = THREE.MathUtils.damp(bot.rightLeg.rotation.x, targetRightLegRx, d14, dt);
      bot.rightLeg.rotation.z = THREE.MathUtils.damp(bot.rightLeg.rotation.z, targetRightLegRz, d14, dt);
      bot.rightKnee.rotation.x = THREE.MathUtils.damp(bot.rightKnee.rotation.x, targetRightKneeRx, d14, dt);

      bot.leftArm.rotation.x = THREE.MathUtils.damp(bot.leftArm.rotation.x, targetLeftArmRx, d12, dt);
      bot.leftArm.rotation.z = THREE.MathUtils.damp(bot.leftArm.rotation.z, targetLeftArmRz, d12, dt);
      bot.leftArm.rotation.y = THREE.MathUtils.damp(bot.leftArm.rotation.y, bp.leftArmRy, d12, dt);
      bot.leftForearm.rotation.x = THREE.MathUtils.damp(bot.leftForearm.rotation.x, targetLeftForeRx, d12, dt);
      bot.rightArm.rotation.x = THREE.MathUtils.damp(bot.rightArm.rotation.x, targetRightArmRx, 18, dt);
      bot.rightArm.rotation.z = THREE.MathUtils.damp(bot.rightArm.rotation.z, targetRightArmRz, 18, dt);
      bot.rightArm.rotation.y = THREE.MathUtils.damp(bot.rightArm.rotation.y, bp.rightArmRy, 18, dt);
      bot.rightForearm.rotation.x = THREE.MathUtils.damp(bot.rightForearm.rotation.x, targetRightForeRx, 18, dt);

      bot.rifleGroup.position.x = THREE.MathUtils.damp(bot.rifleGroup.position.x, targetRifleX, d12, dt);
      bot.rifleGroup.position.y = THREE.MathUtils.damp(bot.rifleGroup.position.y, targetRifleY, d12, dt);
      bot.rifleGroup.position.z = THREE.MathUtils.damp(bot.rifleGroup.position.z, targetRifleZ, d12, dt);
      bot.rifleGroup.rotation.x = THREE.MathUtils.damp(bot.rifleGroup.rotation.x, targetRifleRx, d12, dt);
      bot.rifleGroup.rotation.z = THREE.MathUtils.damp(bot.rifleGroup.rotation.z, 0, d12, dt);
  }

  private animateBotDeathCollapse(bot: BotActor, dt: number): void {
    const t = Math.min(1, bot.deathTimer / 0.46);
    const k = t < 0.7 ? (t / 0.7) * (t / 0.7) * 0.92 : 0.92 + ((t - 0.7) / 0.3) * 0.08;

    bot.bodyPivot.position.y = THREE.MathUtils.lerp(bot.deathStartY, 0.12, k);
    bot.bodyPivot.position.z = THREE.MathUtils.damp(bot.bodyPivot.position.z, 0, 10, dt);
    bot.bodyPivot.rotation.x = THREE.MathUtils.lerp(bot.deathStartPitch, bot.deathFallPitch, k);
    bot.bodyPivot.rotation.z = THREE.MathUtils.lerp(0, bot.deathFallRoll, k);

    bot.upperBody.rotation.x = THREE.MathUtils.damp(bot.upperBody.rotation.x, 0.06, 10, dt);
    bot.headGroup.rotation.x = THREE.MathUtils.damp(
      bot.headGroup.rotation.x,
      bot.deathFallPitch < 0 ? 0.28 : -0.32,
      10,
      dt
    );

    const kneeBuckle = t < 0.45 ? Math.sin((t / 0.45) * Math.PI) * 1.15 : 0.18;
    bot.leftKnee.rotation.x = kneeBuckle;
    bot.rightKnee.rotation.x = kneeBuckle * 0.85;
    bot.leftLeg.rotation.z = THREE.MathUtils.lerp(0, -0.22, k);
    bot.rightLeg.rotation.z = THREE.MathUtils.lerp(0, 0.24, k);
    bot.leftLeg.rotation.x = THREE.MathUtils.lerp(0, 0.08, k);
    bot.rightLeg.rotation.x = THREE.MathUtils.lerp(0, -0.06, k);

    const armPitch = bot.deathFallPitch < 0 ? -0.35 : -1.15;
    bot.leftArm.rotation.x = THREE.MathUtils.lerp(-0.5, armPitch, k);
    bot.leftArm.rotation.z = THREE.MathUtils.lerp(0.12, 0.72, k);
    bot.leftArm.rotation.y = THREE.MathUtils.lerp(bot.leftArm.rotation.y, 0, k);
    bot.leftForearm.rotation.x = THREE.MathUtils.lerp(-0.82, -0.24, k);
    bot.rightArm.rotation.x = THREE.MathUtils.lerp(-0.45, armPitch + 0.18, k);
    bot.rightArm.rotation.z = THREE.MathUtils.lerp(-0.08, -0.68, k);
    bot.rightArm.rotation.y = THREE.MathUtils.lerp(bot.rightArm.rotation.y, 0, k);
    bot.rightForearm.rotation.x = THREE.MathUtils.lerp(-1.02, -0.20, k);

    bot.rifleGroup.position.x = THREE.MathUtils.lerp(0.075, 0.28, k);
    bot.rifleGroup.position.y = THREE.MathUtils.lerp(0.34, 0.04, k);
    bot.rifleGroup.position.z = THREE.MathUtils.lerp(0.20, 0.04, k);
    bot.rifleGroup.rotation.x = THREE.MathUtils.lerp(0, 0.18, k);
    bot.rifleGroup.rotation.z = THREE.MathUtils.lerp(0, 1.42, k);
  }

  private resetBotPoseTransform(bot: BotActor): void {
    bot.bodyPivot.position.set(0, 0.90, 0);
    bot.bodyPivot.rotation.set(0, 0, 0);
    bot.upperBody.rotation.set(0, 0, 0);
    bot.headGroup.rotation.set(0, 0, 0);
    bot.leftLeg.rotation.set(0, 0, 0);
    bot.leftKnee.rotation.set(0.04, 0, 0);
    bot.rightLeg.rotation.set(0, 0, 0);
    bot.rightKnee.rotation.set(0.04, 0, 0);
    bot.leftArm.rotation.set(-1.8, 1.3, 0.9);
    bot.leftForearm.rotation.set(-0.7, 0, 0);
    bot.rightArm.rotation.set(-0.2, -0.7, 0.0);
    bot.rightForearm.rotation.set(-1.5, 0, 0);
    bot.rifleGroup.position.set(0.045, 0.34, 0.20);
    bot.rifleGroup.rotation.set(0, 0, 0);
  }

  private findFlankGoal(
    bot: BotActor,
    targetPos: THREE.Vector3,
    targetFwdYaw: number
  ): THREE.Vector3 | null {
    const tFwdX = Math.sin(targetFwdYaw);
    const tFwdZ = Math.cos(targetFwdYaw);
    const botEye = _vecF.set(bot.position.x, bot.position.y + 1.15, bot.position.z);
    const dxB = bot.position.x - targetPos.x;
    const dzB = bot.position.z - targetPos.z;
    const distToT = Math.max(0.5, Math.hypot(dxB, dzB));
    const curFrontDot = (dxB * tFwdX + dzB * tFwdZ) / distToT;

    const sideSign = bot.flankSide;
    const arcSpecs: Array<[number, number]> =
      curFrontDot > 0.25
        ? [
            [sideSign * 1.45, 16],
            [sideSign * 1.95, 20],
            [sideSign * 2.45, 16],
            [-sideSign * 1.55, 18],
            [sideSign * 1.25, 24],
          ]
        : [
            [sideSign * 2.65, 13],
            [Math.PI, 12],
            [-sideSign * 2.65, 14],
            [sideSign * 2.25, 17],
          ];

    const limit = this.playRadius - 4.5;
    let bestScore = -Infinity;
    let bestPt: THREE.Vector3 | null = null;

    for (const [angOffset, radius] of arcSpecs) {
      const worldAng = targetFwdYaw + angOffset;
      const cx = targetPos.x + Math.sin(worldAng) * radius;
      const cz = targetPos.z + Math.cos(worldAng) * radius;
      if (this.boundsShape === 'square') {
        if (Math.abs(cx) > limit || Math.abs(cz) > limit) continue;
      } else if (Math.hypot(cx, cz) > limit) {
        continue;
      }

      const sup = getSupportHeightAt(this.mapId, cx, bot.position.y, cz, this.worldMap.walkables);
      if (Math.abs(sup.y - bot.position.y) > 1.8) continue;

      const candPos = _vecG.set(cx, sup.y + 1.15, cz);
      const toCand = _rayDir.copy(candPos).sub(botEye);
      const dCand = toCand.length();
      if (dCand < 3.0) continue;
      toCand.multiplyScalar(1 / dCand);

      const exitClear = raycastWorldSegment(this.mapId, botEye, toCand, Math.min(dCand, 12), this.worldMap.colliders);
      if (exitClear < Math.min(dCand * 0.55, 4.2)) continue;

      const candFrontDot = Math.cos(angOffset);
      let score = (curFrontDot - candFrontDot) * 14 - dCand * 0.22;

      // Prefer flanking routes that stay out of the target's direct sightline behind buildings
      const tEye = _rayOrigin.set(targetPos.x, targetPos.y + 1.4, targetPos.z);
      const tToC = _rayDir.copy(candPos).sub(tEye);
      const dTC = tToC.length();
      if (dTC > 2) {
        tToC.multiplyScalar(1 / dTC);
        const tLos = raycastWorldSegment(this.mapId, tEye, tToC, dTC, this.worldMap.colliders);
        if (tLos < dTC - 1.2) score += 8.0;
      }

      if (score > bestScore) {
        bestScore = score;
        if (!bestPt) bestPt = new THREE.Vector3(cx, sup.y, cz);
        else bestPt.set(cx, sup.y, cz);
      }
    }

    // Waypoint-corridor flank fallback when dense city blocks wall off direct arcs
    if (!bestPt) {
      for (const wp of this.worldMap.waypoints) {
        const dBot = wp.distanceTo(bot.position);
        if (dBot < 8 || dBot > 55) continue;
        if (Math.abs(wp.y - bot.position.y) > 2.2) continue;
        const wx = wp.x - targetPos.x;
        const wz = wp.z - targetPos.z;
        const dw = Math.max(1, Math.hypot(wx, wz));
        const wpFrontDot = (wx * tFwdX + wz * tFwdZ) / dw;
        if (wpFrontDot > curFrontDot - 0.15) continue;

        const dir = _rayDir.set(wp.x - botEye.x, 0, wp.z - botEye.z).normalize();
        const clear = raycastWorldSegment(this.mapId, botEye, dir, 7.0, this.worldMap.colliders);
        if (clear < 5.0) continue;

        const score = (curFrontDot - wpFrontDot) * 12 - dBot * 0.18;
        if (score > bestScore) {
          bestScore = score;
          if (!bestPt) bestPt = wp.clone();
          else bestPt.copy(wp);
        }
      }
    }

    return bestPt;
  }

  private findStairGuideTarget(bot: BotActor, goal: THREE.Vector3): THREE.Vector3 | null {
    const dy = goal.y - bot.position.y;
    if (Math.abs(dy) <= 2.2) return null;
    const goingUp = dy > 0;

    let bestTarget: THREE.Vector3 | null = null;
    let bestScore = Infinity;
    const ramps = getRampWalkables(this.worldMap.walkables);

    for (const r of ramps) {

      const lowY = Math.min(r.yStart, r.yEnd);
      const highY = Math.max(r.yStart, r.yEnd);
      if (goingUp && bot.position.y >= highY - 0.55) continue;
      if (!goingUp && bot.position.y <= lowY + 0.55) continue;

      const currentBandY = goingUp ? lowY : highY;
      const exitY = goingUp ? highY : lowY;
      const onRampFootprint =
        bot.position.x >= r.minX - 0.7 &&
        bot.position.x <= r.maxX + 0.7 &&
        bot.position.z >= r.minZ - 1.6 &&
        bot.position.z <= r.maxZ + 1.6 &&
        bot.position.y >= lowY - 0.8 &&
        bot.position.y <= highY + 0.8;

      if (!onRampFootprint && Math.abs(currentBandY - bot.position.y) > 1.6) continue;

      let entryX = (r.minX + r.maxX) * 0.5;
      let entryZ = (r.minZ + r.maxZ) * 0.5;
      let exitX = entryX;
      let exitZ = entryZ;

      if (r.rampAxis === 'z') {
        const lowIsMin = r.yStart < r.yEnd;
        entryZ = goingUp ? (lowIsMin ? r.minZ - 1.4 : r.maxZ + 1.4) : lowIsMin ? r.maxZ + 1.4 : r.minZ - 1.4;
        exitZ = goingUp ? (lowIsMin ? r.maxZ + 1.8 : r.minZ - 1.8) : lowIsMin ? r.minZ - 1.8 : r.maxZ + 1.8;
      } else {
        const lowIsMin = r.yStart < r.yEnd;
        entryX = goingUp ? (lowIsMin ? r.minX - 1.4 : r.maxX + 1.4) : lowIsMin ? r.maxX + 1.4 : r.minX - 1.4;
        exitX = goingUp ? (lowIsMin ? r.maxX + 1.8 : r.minX - 1.8) : lowIsMin ? r.minX - 1.8 : r.maxX + 1.8;
      }

      const distToEntry = Math.hypot(entryX - bot.position.x, entryZ - bot.position.z);
      if (distToEntry > 130) continue;

      const exitDistToGoal = Math.hypot(exitX - goal.x, exitZ - goal.z);
      const score = distToEntry + exitDistToGoal * 0.32;

      if (score < bestScore) {
        bestScore = score;
        if (onRampFootprint || distToEntry < 1.5) {
          bestTarget = new THREE.Vector3(exitX, exitY, exitZ);
        } else {
          bestTarget = new THREE.Vector3(entryX, currentBandY, entryZ);
        }
      }
    }

    return bestTarget;
  }

  private steerAroundObstacles(bot: BotActor, moveDir: THREE.Vector3): void {
    // On a path leg that climbs or descends (stairs, ramps) the knee-height whisker sees the steps
    // ahead as a wall and turns the bot away; the A* path already keeps it clear of the walls there.
    const np = bot.navPath?.[bot.navIndex];
    if (np && Math.abs(np.y - bot.position.y) > 0.5 && bot.unstuckTimer <= 0) return;
    // Close to the next path point the A* path is already clear; the whisker would only fight it at corners.
    if (np && bot.unstuckTimer <= 0 && Math.hypot(np.x - bot.position.x, np.z - bot.position.z) < 2.5) return;
    const probeDist = 2.8;
    const hasHighDrop = (ang: number): boolean => {
      const sx = Math.sin(ang);
      const sz = Math.cos(ang);
      for (const d of [0.85, 1.55]) {
        const sup = getSupportHeightAt(
          this.mapId,
          bot.position.x + sx * d,
          bot.position.y,
          bot.position.z + sz * d,
          this.worldMap.walkables
        );
        if (bot.position.y - sup.y > 1.85) return true;
      }
      return false;
    };

    _rayOrigin.set(bot.position.x, bot.position.y + 0.95, bot.position.z);
    _rayDir.set(moveDir.x, 0, moveDir.z).normalize();
    const fwdClear = raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, probeDist, this.worldMap.colliders);
    const baseAng = Math.atan2(moveDir.x, moveDir.z);
    const fwdDrop = hasHighDrop(baseAng);
    if (bot.unstuckTimer <= 0 && fwdClear >= probeDist - 0.35 && !fwdDrop) return;

    const offsets =
      bot.unstuckTimer > 0
        ? [0.78, 1.45, 2.15, 2.85, -0.78, -1.45, -2.15, -2.85]
        : [0.62, 1.18, 1.75, 2.38, -0.62, -1.18, -1.75, -2.38];
    let bestScore = bot.unstuckTimer > 0 ? -100 : fwdDrop ? -100 : fwdClear;
    let bestAng = baseAng;
    let bestSide: 1 | -1 = bot.steerBias;
    for (const off of offsets) {
      const a = baseAng + off * bot.steerBias;
      _rayDir.set(Math.sin(a), 0, Math.cos(a));
      const c = raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, probeDist, this.worldMap.colliders);
      const drop = hasHighDrop(a);
      const sameSideBonus = bot.steerHoldTimer > 0 && off > 0 ? 0.75 : 0;
      const score = (drop ? -100 : 0) + c + sameSideBonus;
      if (score > bestScore + 0.25) {
        bestScore = score;
        bestAng = a;
        bestSide = off > 0 ? bot.steerBias : bot.steerBias === 1 ? -1 : 1;
      }
    }
    if (bestAng !== baseAng) {
      bot.steerBias = bestSide;
      bot.steerHoldTimer = Math.max(bot.steerHoldTimer, 0.75);
      moveDir.set(Math.sin(bestAng), 0, Math.cos(bestAng));
    }
  }

  private evaluateBotCover(
    bot: BotActor,
    targetPos: THREE.Vector3 | null
  ): { hasCover: boolean; lowCover: boolean } {
    const chestY = bot.position.y + 0.95;
    _rayOrigin.set(bot.position.x, chestY, bot.position.z);
    let hasCover = false;
    const probeDist = 2.4;

    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      _rayDir.set(dx, 0, dz);
      if (raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, probeDist, this.worldMap.colliders) < probeDist) {
        hasCover = true;
        break;
      }
    }

    let lowCover = false;
    if (targetPos) {
      _rayDir.set(targetPos.x - bot.position.x, 0, targetPos.z - bot.position.z);
      const horizD = Math.hypot(_rayDir.x, _rayDir.z);
      if (horizD > 1.5) {
        _rayDir.multiplyScalar(1 / horizD);
        const chestClear = raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, 2.5, this.worldMap.colliders);
        if (chestClear < 2.2) {
          hasCover = true;
          _rayOrigin.y = bot.position.y + 1.48;
          const headClear = raycastWorldSegment(this.mapId, _rayOrigin, _rayDir, 2.5, this.worldMap.colliders);
          if (headClear >= 2.2) {
            lowCover = true;
          }
        }
      }
    }

    return { hasCover, lowCover };
  }

  private findNearestCoverPos(bot: BotActor, threatPos: THREE.Vector3 | null): THREE.Vector3 | null {
    const origin = _vecF.set(bot.position.x, bot.position.y + 0.95, bot.position.z);
    const maxProbe = 13;
    let bestScore = -Infinity;
    let bestPos: THREE.Vector3 | null = null;

    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2;
      const dir = _rayOrigin.set(Math.cos(ang), 0, Math.sin(ang));
      const hitDist = raycastWorldSegment(this.mapId, origin, dir, maxProbe, this.worldMap.colliders);
      if (hitDist >= maxProbe - 0.5 || hitDist < 1.8) continue;

      const standDist = hitDist - 1.15;
      const cx = bot.position.x + dir.x * standDist;
      const cz = bot.position.z + dir.z * standDist;
      const sup = getSupportHeightAt(this.mapId, cx, bot.position.y, cz, this.worldMap.walkables);
      if (Math.abs(sup.y - bot.position.y) > 1.2) continue;

      let score = -standDist * 0.55;
      if (threatPos) {
        // Only cover that actually hides the bot from the threat counts, and not by running at it.
        const candEye = _vecG.set(cx, sup.y + 1.0, cz);
        const toThreat = _rayDir.set(threatPos.x - candEye.x, threatPos.y - candEye.y, threatPos.z - candEye.z);
        const td = toThreat.length();
        if (td > 1) {
          toThreat.multiplyScalar(1 / td);
          const los = raycastWorldSegment(this.mapId, candEye, toThreat, td, this.worldMap.colliders);
          if (los >= td - 0.8) continue;
          const tdx = threatPos.x - bot.position.x, tdz = threatPos.z - bot.position.z;
          const tl = Math.hypot(tdx, tdz);
          const towards = tl > 0.1 ? (dir.x * tdx + dir.z * tdz) / tl : 0;
          if (towards > 0.75 && standDist > 3) continue;
          score += 14 - towards * 3;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        if (!bestPos) bestPos = new THREE.Vector3(cx, sup.y, cz);
        else bestPos.set(cx, sup.y, cz);
      }
    }
    return bestPos;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(1, t);
  }

  private updateSupplyCrates(dt: number): void {
    for (const c of this.activeCrates) {
      if (c.cooldown > 0) {
        c.cooldown -= dt;
        if (c.cooldown <= 0) {
          c.cooldown = 0;
          c.icon.visible = true;
        }
      }
      if (c.icon.visible) {
        c.icon.rotation.y += dt * 1.6;
        c.icon.position.y = 1.05 + Math.sin(this.elapsedSec * 2.5) * 0.08;
      }
    }
  }

  private updateModeLogic(dt: number): void {
    if (this.mode === 'annihilation') {
      this.updateElimination(dt);
    } else if (this.mode === 'ctf' && this.ctfBases) {
      if (this.updateCtf(dt)) return;
    } else if (this.mode === 'domination') {
      for (const z of this.domZones) {
        z.crystal.rotation.y += dt * 1.3;
        let allyPresence = this.playerPos.distanceTo(z.pos) <= z.radius && Math.abs(this.playerPos.y - z.pos.y) < 2.5 ? 1 : 0;
        let enemyPresence = 0;

        for (const b of this.bots) {
          if (!b.alive) continue;
          if (b.position.distanceTo(z.pos) <= z.radius && Math.abs(b.position.y - z.pos.y) < 2.5) {
            if (b.team === 'ally') allyPresence += 1;
            else enemyPresence += 1;
          }
        }

        z.contested = allyPresence > 0 && enemyPresence > 0;
        if (!z.contested) {
          const net = allyPresence - enemyPresence;
          if (net !== 0) {
            const prevOwner = z.owner;
            z.progress = THREE.MathUtils.clamp(z.progress + net * 24 * dt, -100, 100);
            if (z.progress >= 100) z.owner = 'ally';
            else if (z.progress <= -100) z.owner = 'enemy';
            else if (Math.abs(z.progress) < 15) z.owner = 'neutral';

            if (prevOwner !== z.owner) {
              if (z.owner === 'ally') {
                this.audio.playObjectiveCue('capture');
                this.pushKillFeed(tx(`拠点 ${z.id} (${z.label}) を制圧`, `Zone ${z.id} (${z.label}) captured`), false, true);
              } else if (z.owner === 'enemy') {
                this.audio.playObjectiveCue('alert');
                this.pushKillFeed(tx(`拠点 ${z.id} (${z.label}) が敵に奪取された`, `The enemy took zone ${z.id} (${z.label})`), false, false);
              }
            }
          }
        }

        // Update Zone color
        const col = z.owner === 'ally' ? 0x38bdf8 : z.owner === 'enemy' ? 0xf43f5e : 0x94a3b8;
        z.ringMat.color.setHex(col);
        z.crystalMat.color.setHex(col);

        if (z.owner === 'ally') this.domAllyScore += 2.6 * dt;
        else if (z.owner === 'enemy') this.domEnemyScore += 2.6 * dt;
      }

      if (this.domAllyScore >= this.domTargetScore) {
        this.endMatch('victory');
      } else if (this.domEnemyScore >= this.domTargetScore) {
        this.endMatch('defeat');
      }
    } else if (this.mode === 'extraction') {
      // Animate intel cores
      for (const n of this.intelNodes) {
        if (!n.collected) {
          n.core.rotation.y += dt * 1.8;
          n.core.position.y = 1.4 + Math.sin(this.elapsedSec * 2.5) * 0.12;
          // Auto collect if standing right next to it for ease of flow
          if (this.playerPos.distanceTo(n.pos) < 1.85) {
            n.collected = true;
            n.group.visible = false;
            this.audio.playObjectiveCue('capture');
            this.pushKillFeed(tx('機密データコアを確保', 'Intel core secured'), false, true);
          }
        }
      }

      const collectedCount = this.intelNodes.filter((n) => n.collected).length;
      const extractActive = collectedCount >= this.intelNodes.length;
      if (this.extractZoneMesh) {
        const beam = this.extractZoneMesh.getObjectByName('extractBeam');
        if (beam) beam.visible = extractActive;
      }

      if (extractActive) {
        const inZone =
          Math.hypot(this.playerPos.x - this.extractPos.x, this.playerPos.z - this.extractPos.z) <= 4.4 &&
          Math.abs(this.playerPos.y - this.extractPos.y) < 3.0;
        if (inZone) {
          this.extractProgressSec += dt;
          // Periodic pursuit reinforcements during extraction holdout
          this.extractWaveTimer += dt;
          if (this.extractWaveTimer >= 5.5) {
            this.extractWaveTimer = 0;
            const aliveCount = this.bots.filter((b) => b.alive).length;
            if (aliveCount < 8) {
              if (this.mapId === 'tower' || this.mapId === 'complex') {
                const towerPool = this.worldMap.anchors.enemyBotSpawns.filter(
                  (p) => p.distanceTo(this.playerPos) >= 14
                );
                const sp = (towerPool.length > 0 ? towerPool : this.worldMap.anchors.enemyBotSpawns)[
                  Math.floor(Math.random() * (towerPool.length || this.worldMap.anchors.enemyBotSpawns.length))
                ];
                this.spawnBot(`hunter-${Date.now()}`, 'enemy', sp.clone());
              } else {
                const angle = Math.random() * Math.PI * 2;
                const sx = this.extractPos.x + Math.cos(angle) * 28;
                const sz = this.extractPos.z + Math.sin(angle) * 28;
                this.spawnBot(`hunter-${Date.now()}`, 'enemy', new THREE.Vector3(sx, groundHeightAt(this.mapId, sx, sz), sz));
              }
            }
          }
          if (this.extractProgressSec >= this.extractRequiredSec) {
            this.endMatch('victory');
          }
        } else {
          this.extractProgressSec = Math.max(0, this.extractProgressSec - dt * 0.5);
        }
      }
    } else if (this.mode === 'defense' && this.defenseCore) {
      this.defenseCore.core.rotation.y += dt * 1.6;
      this.defenseCore.cage.rotation.y -= dt * 0.9;
      if (this.defenseCoreHitTimer > 0) {
        this.defenseCoreHitTimer = Math.max(0, this.defenseCoreHitTimer - dt);
        this.defenseCore.coreMat.color.setHex(0xf43f5e);
        this.defenseCore.ringMat.color.setHex(0xf59e0b);
      } else {
        this.defenseCore.coreMat.color.setHex(0x38bdf8);
        this.defenseCore.ringMat.color.setHex(0x38bdf8);
      }

      // Close-range enemy breach sabotage damage
      for (const b of this.bots) {
        if (b.alive && b.team === 'enemy' && b.position.distanceTo(this.defenseCore.pos) < 3.6) {
          this.defenseCoreHp = Math.max(0, this.defenseCoreHp - 10 * dt);
          this.defenseCoreHitTimer = 0.5;
        }
      }
      if (this.defenseCoreHp <= 0) {
        this.endMatch('defeat');
        return;
      }

      const aliveEnemies = this.bots.filter((b) => b.team === 'enemy' && b.alive).length;
      if (aliveEnemies === 0) {
        if (this.defenseWave < this.defenseTotalWaves) {
          this.defenseWave += 1;
          this.defenseCoreHp = Math.min(this.defenseCoreMaxHp, this.defenseCoreHp + 120);
          // Revive fallen allied defender between waves
          this.bots.forEach((b, idx) => {
            if (b.team === 'ally') {
              if (!b.alive) {
                b.alive = true;
                this.resetBotPerception(b);
                b.deathTimer = 0;
                b.group.visible = true;
                this.resetBotPoseTransform(b);
                const sp = this.worldMap.anchors.allyBotSpawns[idx % this.worldMap.anchors.allyBotSpawns.length];
                b.position.copy(sp);
              }
              b.hp = b.maxHp;
              b.fragGrenades = 2;
              b.smokeGrenades = 2;
              b.grenadeCooldown = 2.0 + Math.random() * 2.0;
            }
          });
          this.audio.playObjectiveCue('capture');
          this.pushKillFeed(tx(`WAVE ${this.defenseWave - 1} 防衛成功！ コア一部修復 · 次波接近中`, `WAVE ${this.defenseWave - 1} held! Core partly repaired · next wave inbound`), false, true);
          this.spawnDefenseWaveBots(7 + (this.defenseWave - 1) * 3);
        } else {
          this.endMatch('victory');
        }
      }
    } else if (this.mode === 'foxhunt') {
      if (this.foxhuntHuntedTimer > 0) {
        this.foxhuntHuntedTimer = Math.max(0, this.foxhuntHuntedTimer - dt);
      }

      // Periodic enemy radar sweep that alerts nearest pursuers
      this.foxhuntRadarTimer -= dt;
      if (this.foxhuntRadarTimer <= 0) {
        this.foxhuntRadarTimer = 18;
        this.foxhuntHuntedTimer = 4.5;
        const aliveHunters = this.bots
          .filter((b) => b.alive && b.team === 'enemy')
          .sort((a, b) => a.position.distanceTo(this.playerPos) - b.position.distanceTo(this.playerPos));
        aliveHunters.slice(0, 5).forEach((b) => {
          b.alertTimer = 11.0;
        });
        this.audio.playObjectiveCue('alert');
        this.pushKillFeed(tx('敵レーダー掃射！ 追跡部隊が接近中', 'Enemy radar sweep! Hunters inbound'), false, false);
      }

      // Periodic pursuer reinforcements
      this.foxhuntReinforceTimer += dt;
      if (this.foxhuntReinforceTimer >= 11) {
        this.foxhuntReinforceTimer = 0;
        const aliveCount = this.bots.filter((b) => b.alive && b.team === 'enemy').length;
        if (aliveCount < 14) {
          const farWps = this.worldMap.waypoints.filter((w) => {
            const d = w.distanceTo(this.playerPos);
            const minR = this.mapId === 'tower' ? 16 : this.mapId === 'complex' ? 22 : 28;
            return d >= minR && (this.mapId !== 'metropolis' || d <= 150);
          });
          const pool = farWps.length > 0 ? farWps : this.worldMap.waypoints;
          const sp = pool[Math.floor(Math.random() * pool.length)];
          const hunter = this.spawnBot(`fox-reinf-${Date.now()}`, 'enemy', sp.clone());
          hunter.alertTimer = 9.0;
        }
      }

      const inZone =
        Math.hypot(this.playerPos.x - this.foxhuntExtractPos.x, this.playerPos.z - this.foxhuntExtractPos.z) <= 4.5 &&
        Math.abs(this.playerPos.y - this.foxhuntExtractPos.y) < 3.6;
      if (inZone) {
        this.foxhuntProgressSec += dt;
        if (this.foxhuntProgressSec >= this.foxhuntRequiredSec) {
          this.endMatch('victory');
        }
      } else {
        this.foxhuntProgressSec = Math.max(0, this.foxhuntProgressSec - dt * 0.8);
      }
    }
  }

  private endMatch(result: 'victory' | 'defeat' | 'draw'): void {
    this.phase = result;
    this.fastForward = false;
    this.playerDying = false;
    this.needsStaticRender = true;
    this.mouseDownLeft = false;
    this.adsActive = false;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    this.audio.playObjectiveCue(result === 'victory' ? 'capture' : 'alert');
    for (const b of this.bots) {
      if (b.alive) b.group.visible = true;
    }
    this.emitHud();
  }

  /** Kneel and take: hands are busy until it finishes (moving away or being hit cancels it). */
  private startPlayerLoot(kind: 'body' | 'crate' | 'flag' | 'aid', id: string, sec: number): void {
    if (this.looting || this.bandaging) return;
    this.looting = { kind, id, timer: sec, total: sec, x: this.playerPos.x, z: this.playerPos.z };
    this.adsActive = false;
    this.reloading = false;
    if (this.stance === 'stand') this.stance = 'crouch';
    this.audio.playReloadStep('out');
  }

  private updatePlayerLoot(dt: number): void {
    const l = this.looting!;
    const am = GAME_TUNING.bot.ammo;
    const moved = Math.hypot(this.playerPos.x - l.x, this.playerPos.z - l.z) > am.lootCancelMoveDist;
    if (l.kind === 'flag') {
      const f = this.ctfFlags.find((k) => k.id === l.id);
      if (!f || !canTake(f, 'ally') || moved || flagCarriedBy(this.ctfFlags, 'player')) {
        this.looting = null;
        return;
      }
      l.timer -= dt;
      if (l.timer > 0) return;
      this.looting = null;
      if (this.net?.role === 'client') {
        // the host owns the flags: ask it (it checks we are still at the flag)
        this.net.session.sendRaw({ t: 'ev', e: { k: 'flag', i: this.ctfFlags.indexOf(f) } });
        return;
      }
      this.ctfTake(f, 'player', 'ally');
      return;
    }
    if (l.kind === 'aid') {
      // Bandaging a wounded teammate with one of the player's own dressings
      const ally = this.botById.get(l.id) ?? this.bots.find((b) => b.id === l.id);
      if (
        !ally || !ally.alive || moved || this.bandages <= 0 ||
        Math.hypot(ally.position.x - this.playerPos.x, ally.position.z - this.playerPos.z) > AID_RANGE + 0.8
      ) {
        this.looting = null;
        return;
      }
      ally.aidTimer = 0.25;
      l.timer -= dt;
      if (l.timer > 0) return;
      this.looting = null;
      this.bandages -= 1;
      const relief = GAME_TUNING.damage.bandageWoundRelief;
      ally.legWound = Math.min(ally.legWound, relief);
      ally.armWound = Math.min(ally.armWound, relief);
      const before = ally.hp;
      ally.hp = Math.min(ally.maxHp, ally.hp + AID_HEAL);
      this.audio.playObjectiveCue('capture');
      this.pushKillFeed(tx(`味方を手当て (+${Math.round(ally.hp - before)} HP)`, `Treated a teammate (+${Math.round(ally.hp - before)} HP)`), false, true);
      return;
    }
    if (l.kind === 'crate') {
      const c = this.activeCrates.find((k) => k.id === l.id);
      // Someone else emptied it first, or the player walked off.
      if (!c || c.cooldown > 0 || moved) {
        this.looting = null;
        return;
      }
      l.timer -= dt;
      if (l.timer > 0) return;
      this.looting = null;
      c.cooldown = am.crateCooldownSec;
      c.icon.visible = false;
      this.weapons[this.selectedPrimaryId].reserve = WEAPON_SPECS[this.selectedPrimaryId].reserveMax;
      this.weapons.pistol.reserve = WEAPON_SPECS.pistol.reserveMax;
      this.bandages = Math.min(4, this.bandages + 2);
      this.fragGrenades = Math.min(3, this.fragGrenades + 1);
      this.smokeGrenades = Math.min(3, this.smokeGrenades + 1);
      this.hp = Math.min(this.maxHp, this.hp + am.crateHeal);
      this.netReportHeal(am.crateHeal);
      this.audio.playObjectiveCue('pickup');
      this.pushKillFeed(tx('補給物資を回収 (弾薬/包帯/投擲物補充)', 'Supplies collected (ammo / bandages / grenades)'), false, true);
      return;
    }
    const body = this.botById.get(l.id) ?? this.bots.find((b) => b.id === l.id);
    if (!body || body.alive || !this.bodyHasLootForPlayer(body) || moved) {
      this.looting = null;
      return;
    }
    l.timer -= dt;
    if (l.timer > 0) return;
    this.looting = null;
    const w = this.weapons[this.selectedPrimaryId];
    const spec = WEAPON_SPECS[this.selectedPrimaryId];
    const got: string[] = [];
    // Rounds are counted in magazines and converted to the player's own weapon.
    if (body.mag + body.reserve > 0 && w.reserve + spec.magSize <= spec.reserveMax) {
      // counted in magazines and handed over as full magazines for the player's own weapon
      const mags = (body.mag + body.reserve) / GAME_TUNING.bot.weapons[body.weapon].magSize;
      const takenMags = Math.min(Math.max(1, Math.round(mags)), Math.floor((spec.reserveMax - w.reserve) / spec.magSize));
      w.reserve += takenMags * spec.magSize;
      body.mag = 0;
      body.reserve = 0;
      got.push(this.selectedPrimaryId === 'shotgun' ? tx(`弾薬+${takenMags * spec.magSize}`, `ammo +${takenMags * spec.magSize}`) : tx(`マガジン+${takenMags}`, `mags +${takenMags}`));
    }
    // Grenades, smoke and field dressings, up to what the player can carry (same caps as a crate).
    const take = (have: number, cap: number, avail: number) => Math.max(0, Math.min(avail, cap - have));
    const fr = take(this.fragGrenades, 3, body.fragGrenades);
    const sm = take(this.smokeGrenades, 3, body.smokeGrenades);
    const bd = take(this.bandages, 4, body.bandages);
    this.fragGrenades += fr; body.fragGrenades -= fr;
    this.smokeGrenades += sm; body.smokeGrenades -= sm;
    this.bandages += bd; body.bandages -= bd;
    if (fr) got.push(tx(`手榴弾+${fr}`, `frags +${fr}`));
    if (sm) got.push(tx(`スモーク+${sm}`, `smoke +${sm}`));
    if (bd) got.push(tx(`包帯+${bd}`, `bandages +${bd}`));
    this.audio.playReloadStep('in');
    this.pushKillFeed(tx(`倒れた兵士から回収 (${got.join(' / ') || 'なし'})`, `Took from the fallen (${got.join(' / ') || 'nothing'})`), false, true);
  }

  /** Something on a fallen soldier the player could still take (rounds while short, or a throwable or
   * dressing below the carry cap). */
  private bodyHasLootForPlayer(b: BotActor): boolean {
    const w = this.weapons[this.selectedPrimaryId];
    const sp = WEAPON_SPECS[this.selectedPrimaryId];
    const needAmmo = w.reserve + sp.magSize <= sp.reserveMax;
    return (
      (needAmmo && b.mag + b.reserve > 0) ||
      (b.fragGrenades > 0 && this.fragGrenades < 3) ||
      (b.smokeGrenades > 0 && this.smokeGrenades < 3) ||
      (b.bandages > 0 && this.bandages < 4)
    );
  }

  /** A dead soldier (either side) still carrying ammunition, within reach of the player. */
  /** A living teammate within reach who is hurt or has a limb wound (and the player has a dressing). */
  private nearestWoundedAlly(): BotActor | null {
    if (this.bandages <= 0) return null;
    let best: BotActor | null = null;
    let bestD = AID_RANGE;
    for (const b of this.bots) {
      if (!b.alive || b.team !== 'ally' || b.remoteCid) continue;
      const relief = GAME_TUNING.damage.bandageWoundRelief;
      if (b.hp > b.maxHp - 8 && b.legWound <= relief && b.armWound <= relief) continue;
      if (Math.abs(b.position.y - this.playerPos.y) > 1.6) continue;
      const d = Math.hypot(b.position.x - this.playerPos.x, b.position.z - this.playerPos.z);
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  private nearestLootableBody(): BotActor | null {
    const range = GAME_TUNING.bot.ammo.resupplyPickupRange;
    let best: BotActor | null = null;
    let bestD: number = range;
    for (const b of this.bots) {
      if (b.alive || !b.group.visible || !this.bodyHasLootForPlayer(b)) continue;
      if (Math.abs(b.position.y - this.playerPos.y) > 1.6) continue;
      const d = Math.hypot(b.position.x - this.playerPos.x, b.position.z - this.playerPos.z);
      if (d <= bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  /** An enemy flag within reach of the player that nobody else is taking. */
  private nearestTakeableFlag(): CtfFlag | null {
    if (this.mode !== 'ctf' || flagCarriedBy(this.ctfFlags, 'player')) return null;
    const r = GAME_TUNING.ctf.pickupRange;
    for (const f of this.ctfFlags) {
      if (!canTake(f, 'ally')) continue;
      if (Math.hypot(f.pos.x - this.playerPos.x, f.pos.z - this.playerPos.z) > r || Math.abs(f.pos.y - this.playerPos.y) > 1.6) continue;
      let busy = false;
      for (const p of this.ctfBotPick.values()) if (p.flagId === f.id) busy = true;
      if (!busy) return f;
    }
    return null;
  }

  private getInteractPrompt(): string | null {
    if (this.looting) return null;
    if (this.nearestTakeableFlag()) return tx('[F] 敵フラッグを確保 (しゃがんで2秒)', '[F] Grab the enemy flag (crouch 2 s)');
    for (const c of this.activeCrates) {
      if (c.cooldown <= 0 && this.playerPos.distanceTo(c.pos) < 2.8) {
        return tx('[F] 補給物資を回収 (弾薬・包帯・投擲物・HP回復)', '[F] Collect supplies (ammo, bandages, grenades, HP)');
      }
    }
    if (this.looting) return null;
    if (this.nearestWoundedAlly()) return tx(`[F] 負傷した味方を手当て (包帯 残り${this.bandages})`, `[F] Treat the wounded teammate (${this.bandages} bandages left)`);
    if (this.nearestLootableBody()) return tx('[F] 倒れた兵士から装備を回収', '[F] Take gear from the fallen soldier');
    if (this.mode === 'extraction') {
      for (const n of this.intelNodes) {
        if (!n.collected && this.playerPos.distanceTo(n.pos) < 3.0) {
          return tx('[F] 機密データコアを回収', '[F] Collect the intel core');
        }
      }
    }
    if (this.phase === 'playing' && this.countdownTimer <= 0 && !this.vaultState && this.stance !== 'prone') {
      const vault = findVaultCandidate(
        this.mapId,
        this.playerPos,
        -Math.sin(this.playerYaw),
        -Math.cos(this.playerYaw),
        this.worldMap.colliders,
        this.worldMap.walkables,
        this.playRadius,
        this.boundsShape
      );
      if (vault) {
        if (this.stamina < 16) {
          return tx('スタミナ不足 — 乗り越え不可', 'Not enough stamina to vault');
        }
        return vault.kind === 'vault'
          ? tx('[Space] 乗り越え (スタミナ16)', '[Space] Vault (16 stamina)')
          : tx('[Space] よじ登り (スタミナ16)', '[Space] Climb (16 stamina)');
      }
    }
    return null;
  }

  private emitHud(): void {
    const spec = WEAPON_SPECS[this.activeWeaponId];
    const wState = this.weapons[this.activeWeaponId];
    const horizSpeed = Math.hypot(this.playerVel.x, this.playerVel.z);
    const moveNorm = Math.min(1.6, horizSpeed / 3.2);
    const stanceSpread = (WEAPON_SPECS[this.activeWeaponId].stanceSpread ?? { prone: 0.25, crouch: 0.62, stand: 1.55 })[this.stance];
    const spreadPx = this.adsActive
      ? Math.round(moveNorm * 14 + this.recoilKickZ * 120)
      : Math.round(10 + stanceSpread * 16 + moveNorm * 28 + this.recoilKickZ * 280);

    let stabilityLabel = tx('腰だめ (ブレ大)', 'Hip fire (wide)');
    if (horizSpeed > 0.45) {
      stabilityLabel = this.adsActive ? tx('精密照準 · 移動中 (ブレ中)', 'Aiming · moving (medium sway)') : tx('移動腰だめ (ブレ極大)', 'Hip fire · moving (very wide)');
    } else if (this.adsActive) {
      if (this.stance === 'prone') stabilityLabel = tx('精密照準 · 伏せ (最高精度)', 'Aiming · prone (most accurate)');
      else if (this.stance === 'crouch') stabilityLabel = tx('精密照準 · しゃがみ (安定)', 'Aiming · crouched (steady)');
      else stabilityLabel = tx('精密照準 · 立位 (微ブレ)', 'Aiming · standing (slight sway)');
    } else {
      if (this.stance === 'prone') stabilityLabel = tx('伏せ腰だめ (拡散中)', 'Hip fire · prone (medium)');
      else if (this.stance === 'crouch') stabilityLabel = tx('しゃがみ腰だめ (ブレ中)', 'Hip fire · crouched (medium)');
      else stabilityLabel = tx('立位腰だめ (ブレ大 · 右クリックで精密照準)', 'Standing, hip fire (wide spread · right click to aim)');
    }

    // Single-pass combatant & intel counters
    let aliveAllies = 0;
    let totalAllies = 0;
    let aliveEnemies = 0;
    const counted = this.net?.role === 'client' ? [...this.net.avatars.values()] : this.bots;
    for (const b of counted) {
      if (b.team === 'ally') {
        totalAllies += 1;
        if (b.alive) aliveAllies += 1;
      } else if (b.alive) {
        aliveEnemies += 1;
      }
    }

    let collectedIntel = 0;
    for (const n of this.intelNodes) {
      if (n.collected) collectedIntel += 1;
    }

    const spectated =
      this.playerEliminated && this.spectateTargetId
        ? (this.net?.role === 'client' ? this.net.avatars.get(this.spectateTargetId) : this.botById.get(this.spectateTargetId)) ?? null
        : null;
    const viewPos = spectated ? spectated.position : this.playerPos;
    const viewYaw = spectated ? this.spectateYaw : this.playerYaw;
    const elimAlive = this.mode === 'annihilation' ? this.countElimAlive() : { ally: 0, enemy: 0 };

    // Minimap Markers & Compass Objectives (skipped when tactical HUD is disabled)
    const markers: MinimapMarker[] = [];
    const objectives: CompassObjective[] = [];

    if (this.settings.showHud) {
      const addCompassObj = (label: string, pos: THREE.Vector3, color: string) => {
        const dx = pos.x - this.playerPos.x;
        const dz = pos.z - this.playerPos.z;
        const dist = Math.round(Math.hypot(dx, dz));
        const worldYaw = Math.atan2(-dx, -dz);
        let rel = worldYaw - this.playerYaw;
        while (rel > Math.PI) rel -= Math.PI * 2;
        while (rel < -Math.PI) rel += Math.PI * 2;
        objectives.push({
          label,
          angleDeg: THREE.MathUtils.radToDeg(rel),
          distance: dist,
          color,
        });
      };

      const spotRadius = this.mapId === 'metropolis' || this.mapId === 'village' || this.mapId === 'plant' || this.mapId === 'subway' ? 40 : this.mapId === 'tower' ? 28 : this.mapId === 'complex' ? 36 : 34;
      const spotRadiusSq = spotRadius * spotRadius;
      const elimRadar = this.mode === 'annihilation' && this.elimRadarShowTimer > 0;
      // While spectating, only what the watched teammate is looking at (plus the radar sweep) is shown.
      const watchedTargetId = spectated && spectated.alive ? spectated.visionTargetId : null;
      for (const b of this.bots) {
        if (!b.alive) continue;
        if (b.team === 'ally') {
          if (b !== spectated) markers.push({ id: b.id, x: b.position.x, z: b.position.z, type: 'ally' });
        } else if (elimRadar) {
          markers.push({ id: b.id, x: b.position.x, z: b.position.z, type: 'enemy' });
        } else if (this.playerEliminated) {
          if (b.id === watchedTargetId) markers.push({ id: b.id, x: b.position.x, z: b.position.z, type: 'enemy' });
        } else if (
          this.settings.showEnemiesOnMap &&
          (b.lastSpottedTimer > 0 || b.position.distanceToSquared(this.playerPos) < spotRadiusSq)
        ) {
          markers.push({ id: b.id, x: b.position.x, z: b.position.z, type: 'enemy' });
        }
      }
      // online clients: the soldiers drawn from the host's snapshots (allies always, enemies when close)
      if (this.net?.role === 'client') {
        for (const av of this.net.avatars.values()) {
          if (!av.alive) continue;
          if (av.team === 'ally') {
            if (av !== spectated) markers.push({ id: av.id, x: av.position.x, z: av.position.z, type: 'ally' });
          } else if (elimRadar || (!this.playerEliminated && this.settings.showEnemiesOnMap && av.position.distanceToSquared(this.playerPos) < spotRadiusSq))
            markers.push({ id: av.id, x: av.position.x, z: av.position.z, type: 'enemy' });
        }
      }

      for (const c of this.activeCrates) {
        if (c.cooldown <= 0) {
          markers.push({ id: c.id, x: c.pos.x, z: c.pos.z, type: 'supply' });
        }
      }

      if (this.mode === 'ctf' && this.ctfBases) {
        const R = ctfBaseRadius(this.mapId);
        markers.push({ id: 'goal-ally', x: this.ctfBases.ally.x, z: this.ctfBases.ally.z, type: 'goal', owner: 'ally', label: 'G', radius: R });
        markers.push({ id: 'goal-enemy', x: this.ctfBases.enemy.x, z: this.ctfBases.enemy.z, type: 'goal', owner: 'enemy', label: 'G', radius: R });
        for (const f of this.ctfFlags) {
          if (f.state === 'captured') continue;
          markers.push({ id: f.id, x: f.pos.x, z: f.pos.z, type: f.owner === 'ally' ? 'flag_ally' : 'flag_enemy', label: f.state });
        }
        const carrying = flagCarriedBy(this.ctfFlags, 'player');
        if (carrying) {
          addCompassObj(tx('自陣ゴール', 'Home goal'), this.ctfBases.ally, '#38bdf8');
        } else {
          let nearest: CtfFlag | null = null;
          let nd = Infinity;
          for (const f of this.ctfFlags) {
            if (!canTake(f, 'ally')) continue;
            const d = Math.hypot(f.pos.x - this.playerPos.x, f.pos.z - this.playerPos.z);
            if (d < nd) {
              nd = d;
              nearest = f;
            }
          }
          if (nearest) addCompassObj(tx('敵フラッグ', 'Enemy flag'), new THREE.Vector3(nearest.pos.x, nearest.pos.y, nearest.pos.z), '#f43f5e');
        }
      } else if (this.mode === 'domination') {
        for (const z of this.domZones) {
          markers.push({ id: z.id, x: z.pos.x, z: z.pos.z, type: 'zone', label: z.id, owner: z.owner });
          const col = z.owner === 'ally' ? '#38bdf8' : z.owner === 'enemy' ? '#f43f5e' : '#cbd5e1';
          addCompassObj(tx(`拠点 ${z.id}`, `Zone ${z.id}`), z.pos, col);
        }
      } else if (this.mode === 'extraction') {
        for (const n of this.intelNodes) {
          if (!n.collected) {
            markers.push({ id: n.id, x: n.pos.x, z: n.pos.z, type: 'intel', label: 'INTEL' });
            addCompassObj('INTEL', n.pos, '#f59e0b');
          }
        }
        markers.push({ id: 'extract', x: this.extractPos.x, z: this.extractPos.z, type: 'extract', label: tx('脱出', 'Exit') });
        if (collectedIntel >= this.intelNodes.length) {
          addCompassObj(tx('脱出地点', 'Extraction'), this.extractPos, '#2dd4bf');
        }
      } else if (this.mode === 'defense' && this.defenseCore) {
        markers.push({
          id: 'defense-core',
          x: this.defenseCore.pos.x,
          z: this.defenseCore.pos.z,
          type: 'defense_core',
          label: tx('コア', 'Core'),
        });
        addCompassObj(tx('防衛コア', 'Defense core'), this.defenseCore.pos, this.defenseCoreHitTimer > 0 ? '#f43f5e' : '#38bdf8');
      } else if (this.mode === 'foxhunt') {
        markers.push({
          id: 'foxhunt-extract',
          x: this.foxhuntExtractPos.x,
          z: this.foxhuntExtractPos.z,
          type: 'extract',
          label: tx('脱出', 'Exit'),
        });
        addCompassObj(tx('脱出ゲート', 'Exit gate'), this.foxhuntExtractPos, '#2dd4bf');
      } else if (this.mode === 'tdm' || this.mode === 'ffa') {
        let nearestCratePos: THREE.Vector3 | null = null;
        let minCrateDSq = Infinity;
        for (const c of this.activeCrates) {
          if (c.cooldown <= 0) {
            const dcSq = c.pos.distanceToSquared(this.playerPos);
            if (dcSq < minCrateDSq) {
              minCrateDSq = dcSq;
              nearestCratePos = c.pos;
            }
          }
        }
        if (nearestCratePos) {
          addCompassObj(tx('最寄補給', 'Nearest supplies'), nearestCratePos, '#2dd4bf');
        }
      }
    }

    const extractActive = this.mode === 'extraction' && collectedIntel >= this.intelNodes.length;

    let ffaLeaderKills = this.kills;
    let ffaHigherCount = 0;
    this.ffaScores.forEach((sc) => {
      if (sc > ffaLeaderKills) ffaLeaderKills = sc;
      if (sc > this.kills) ffaHigherCount += 1;
    });
    const ffaTotalCombatants = 1 + this.ffaScores.size;

    const hud: HudState = {
      phase: this.phase,
      mode: this.mode,
      mapId: this.mapId,
      primaryWeaponId: this.selectedPrimaryId,
      primaryShortName: WEAPON_SPECS[this.selectedPrimaryId].shortName,
      nextPrimaryWeaponId: this.nextPrimaryId,
      loadoutChangeable: this.loadoutChangeAllowed(),
      countdownSec: this.countdownTimer > 0 ? Math.ceil(this.countdownTimer) : 0,
      goBannerTimer: this.goBannerTimer,
      respawnTimerSec:
        this.playerDying && this.playerDeathOutcome === 'respawn'
          ? Math.max(1, Math.ceil(this.playerDeathDuration - this.playerDeathTimer))
          : this.net?.role === 'client' && this.netRespawnAt > 0 && (this.playerDying || this.playerEliminated)
            ? Math.max(1, Math.ceil((this.netRespawnAt - performance.now()) / 1000))
            : 0,
      hp: Math.ceil(this.hp),
      maxHp: this.maxHp,
      stamina: Math.round(this.stamina),
      bleeding: this.bleeding,
      armor: Math.ceil(this.armor),
      armorMax: GAME_TUNING.damage.armorDurability,
      wounds: { arm: this.playerWounds.armWound, leg: this.playerWounds.legWound },
      bandaging: this.bandaging,
      bandageProgress: this.bandaging ? Math.max(0, 1 - this.bandageTimer / 1.6) : 0,
      lootProgress: this.looting ? Math.max(0, 1 - this.looting.timer / this.looting.total) : null,
      lootLabel: this.looting
        ? this.looting.kind === 'aid'
          ? tx('味方を手当て中', 'Treating teammate')
          : this.looting.kind === 'crate'
          ? tx('補給物資を回収中', 'Collecting supplies')
          : this.looting.kind === 'flag'
            ? tx('敵フラッグを確保中', 'Grabbing the flag')
            : tx('装備を回収中', 'Taking gear')
        : null,
      bandages: this.bandages,
      fragGrenades: this.fragGrenades,
      smokeGrenades: this.smokeGrenades,
      stance: this.stance,
      lean: this.leanTarget,
      sprinting: this.playerSprinting && horizSpeed > 4.0,
      stabilityLabel,
      weapon: {
        id: this.activeWeaponId,
        name: spec.name,
        mag: wState.mag,
        magSize: spec.magSize,
        reserve: wState.reserve,
        spareMags: this.activeWeaponId === 'shotgun' ? null : Math.floor(wState.reserve / spec.magSize),
        reloadDiscard: this.reloading && this.activeWeaponId !== 'shotgun' ? this.reloadDiscard : 0,
        maxMags: this.activeWeaponId === 'shotgun' ? null : Math.round(spec.reserveMax / spec.magSize),
        fireMode: wState.fireMode,
        reloading: this.reloading,
        reloadProgress: this.reloading
          ? Math.max(0, Math.min(1, 1 - this.reloadTimer / Math.max(0.1, this.reloadDuration)))
          : 0,
        ads: this.adsActive,
        scopeZoom: this.activeWeaponId === 'dmr' ? SCOPE_ZOOMS[this.scopeZoomIndex] : null,
      },
      crosshairSpread: spreadPx,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      damageDirectionDeg: this.damageDirDeg,
      playerX: viewPos.x,
      playerY: viewPos.y,
      playerZ: viewPos.z,
      playerYawRad: viewYaw,
      kills: this.kills,
      deaths: this.deaths,
      elapsedSec: Math.floor(this.elapsedSec),
      elimination: {
        round: this.elimRound,
        roundsToWin: GAME_TUNING.elimination.roundsToWin,
        maxRounds: GAME_TUNING.elimination.maxRounds,
        allyScore: this.elimScore.ally,
        enemyScore: this.elimScore.enemy,
        teamSize: this.elimTeamSize,
        aliveAllies: elimAlive.ally,
        aliveEnemies: elimAlive.enemy,
        roundTimeLeftSec: Math.ceil(this.elimRoundTimeLeft),
        roundBanner: this.elimRoundOver ? this.elimBanner : null,
        radarActive: this.mode === 'annihilation' && this.elimRadarShowTimer > 0,
        spectating: spectated
          ? {
              name: (spectated.group.userData.netName as string | undefined) ?? this.elimNames.get(spectated.id) ?? spectated.id,
              weapon: WEAPON_SPECS[spectated.weapon].shortName,
              ammo: `${spectated.mag} / ${spectated.reserve}`,
              status:
                spectated.reloadTimer > 0
                  ? tx('リロード中', 'Reloading')
                  : spectated.lootTimer > 0
                    ? spectated.resupply?.kind === 'crate'
                      ? tx('補給物資を回収中', 'Collecting supplies')
                      : tx('倒れた兵士から装備を回収中', 'Taking gear from the fallen')
                    : spectated.resupply
                      ? tx('弾薬の補給へ移動中', 'Going for ammo')
                      : null,
              hp: Math.max(0, Math.ceil(spectated.hp)),
              maxHp: spectated.maxHp,
            }
          : null,
        fastForward: this.fastForward && this.playerEliminated,
        canFastForward: !this.net,
        history: [...this.elimHistory],
      },
      playArea:
        this.mode === 'annihilation' && this.playRadius < this.worldMap.playRadius ? { radius: this.playRadius } : null,
      ctf: {
        allyScore: ctfScore(this.ctfFlags, 'ally'),
        enemyScore: ctfScore(this.ctfFlags, 'enemy'),
        targetScore: ctfFlagsPerTeam(this.mapId),
        carryingEnemyFlag: flagCarriedBy(this.ctfFlags, 'player') !== undefined,
        flags: this.ctfFlags.map((f) => ({ id: f.id, owner: f.owner, state: f.state })),
        timeLeftSec: Number.isFinite(this.ctfTimeLeft) ? Math.max(0, Math.ceil(this.ctfTimeLeft)) : null,
        spawnProtectSec: this.spawnProtect.get('player') ?? 0,
        zoneWarning: this.ctfZoneWarnTimer > 0,
      },
      domination: {
        allyScore: Math.floor(this.domAllyScore),
        enemyScore: Math.floor(this.domEnemyScore),
        targetScore: this.domTargetScore,
        zones: this.domZones.map((z) => ({
          id: z.id,
          label: z.label,
          owner: z.owner,
          progress: Math.round(z.progress),
          contested: z.contested,
          x: z.pos.x,
          z: z.pos.z,
        })),
      },
      extraction: {
        intelCollected: collectedIntel,
        intelTotal: this.intelNodes.length,
        extractActive,
        extractProgressSec: Number(this.extractProgressSec.toFixed(1)),
        extractRequiredSec: this.extractRequiredSec,
        inExtractZone:
          extractActive &&
          Math.hypot(this.playerPos.x - this.extractPos.x, this.playerPos.z - this.extractPos.z) <= 4.4 &&
          Math.abs(this.playerPos.y - this.extractPos.y) < 3.0,
      },
      defense: {
        wave: this.defenseWave,
        totalWaves: this.defenseTotalWaves,
        coreHp: Math.ceil(this.defenseCoreHp),
        coreMaxHp: this.defenseCoreMaxHp,
        remainingEnemies: aliveEnemies,
        totalWaveEnemies: this.defenseTotalWaveEnemies,
        aliveAllies,
        totalAllies,
        coreUnderAttack: this.defenseCoreHitTimer > 0,
      },
      foxhunt: {
        escapedSec: Number(this.foxhuntProgressSec.toFixed(1)),
        requiredSec: this.foxhuntRequiredSec,
        inExtractZone:
          this.mode === 'foxhunt' &&
          Math.hypot(this.playerPos.x - this.foxhuntExtractPos.x, this.playerPos.z - this.foxhuntExtractPos.z) <= 4.5 &&
          Math.abs(this.playerPos.y - this.foxhuntExtractPos.y) < 3.6,
        extractDistance: Math.round(this.playerPos.distanceTo(this.foxhuntExtractPos)),
        aliveHunters: aliveEnemies,
        radarScanInSec: Math.max(0, Math.ceil(this.foxhuntRadarTimer)),
        huntedAlert: this.foxhuntHuntedTimer > 0,
      },
      tdm: {
        allyScore: this.tdmAllyScore,
        enemyScore: this.tdmEnemyScore,
        targetScore: this.tdmTargetScore,
        aliveAllies,
        aliveEnemies,
      },
      ffa: {
        playerKills: this.kills,
        targetScore: this.ffaTargetScore,
        leaderKills: ffaLeaderKills,
        playerRank: 1 + ffaHigherCount,
        totalCombatants: ffaTotalCombatants,
      },
      interactPrompt: this.settings.showHud ? this.getInteractPrompt() : null,
      markers,
      objectives,
      killFeed: this.settings.showHud ? [...this.killFeed] : [],
      pointerLocked: this.pointerLocked,
      qualityHint: this.qualityHint,
      qualityHintFps: Math.round(this.qualityHintFps),
      net: this.net?.mon.status
        ? {
            role: this.net.mon.status.role,
            // what matters to a player: to the host (clients) / to Cloudflare (the host)
            pingMs: this.net.role === 'client' ? this.net.mon.status.hostRtt ?? this.net.mon.status.serverRtt : this.net.mon.status.serverRtt,
            snapHz: this.net.mon.status.snapHz,
            quality: this.net.mon.status.quality,
            note: this.net.mon.status.note,
            players: this.net.mon.status.players,
          }
        : null,
    };

    this.onHudUpdate(hud);
  }

  private render(): void {
    this.camera.getWorldDirection(_listenerFwd);
    _listenerUp.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.audio.setListener(this.camera.position, _listenerFwd, _listenerUp);
    if (this.settings.quality !== 'high') {
      this.renderVintage();
      return;
    }
    this.renderer.render(this.scene, this.camera);
  }

  // ---- 'medium' / 'low' quality: late-90s look. The canvas itself is drawn at 480 lines (see
  // applyQualitySettings) and stretched by the browser with nearest-neighbour scaling (CSS pixelated);
  // after the normal render the finished picture is copied and reduced to 16-bit colour (5-6-5) with a
  // 4x4 ordered dither. Colour handling is the normal path; only the picture changes, not the game.
  private vintageTexture: THREE.FramebufferTexture | null = null;
  private vintageScene: THREE.Scene | null = null;
  private vintageCamera: THREE.OrthographicCamera | null = null;
  private vintageMaterial: THREE.ShaderMaterial | null = null;

  private renderVintage(): void {
    this.renderer.render(this.scene, this.camera);
    const buf = this.renderer.getDrawingBufferSize(_vintageSize);
    const w = Math.max(1, Math.floor(buf.x));
    const h = Math.max(1, Math.floor(buf.y));
    if (!this.vintageTexture || this.vintageTexture.image.width !== w || this.vintageTexture.image.height !== h) {
      this.vintageTexture?.dispose();
      this.vintageTexture = new THREE.FramebufferTexture(w, h);
      this.vintageTexture.minFilter = THREE.NearestFilter;
      this.vintageTexture.magFilter = THREE.NearestFilter;
      if (this.vintageMaterial) this.vintageMaterial.uniforms.tScene.value = this.vintageTexture;
    }
    if (!this.vintageMaterial) {
      this.vintageMaterial = new THREE.ShaderMaterial({
        uniforms: { tScene: { value: this.vintageTexture } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `
          uniform sampler2D tScene;
          varying vec2 vUv;
          float bayer4(vec2 p) {
            int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
            float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
            return m[i] / 16.0 - 0.5;
          }
          void main() {
            vec3 col = texture2D(tScene, vUv).rgb;
            vec3 levels = vec3(31.0, 63.0, 31.0);
            vec3 c = col * levels + bayer4(gl_FragCoord.xy) * 0.9;
            gl_FragColor = vec4(clamp(floor(c + 0.5) / levels, 0.0, 1.0), 1.0);
          }`,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      });
      this.vintageScene = new THREE.Scene();
      this.vintageCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      this.vintageScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.vintageMaterial));
    }
    this.renderer.copyFramebufferToTexture(this.vintageTexture);
    this.renderer.render(this.vintageScene!, this.vintageCamera!);
  }

  private disposeVintage(): void {
    this.vintageTexture?.dispose();
    this.vintageMaterial?.dispose();
    this.vintageScene?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.vintageTexture = null;
    this.vintageMaterial = null;
    this.vintageScene = null;
    this.vintageCamera = null;
  }

  public dispose(): void {
    this.disposed = true;
    this.perfOverlay?.remove();
    this.perfOverlay = null;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.hiddenTicker?.terminate();
    this.hiddenTicker = null;

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('wheel', this.handleWheel);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('contextmenu', this.handleContextMenu);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.clearDynamicEntities();
    for (const p of this.projectilePool) {
      this.scene.remove(p.mesh);
    }
    this.projectilePool.length = 0;
    for (const s of this.sparkPool) {
      this.scene.remove(s.points);
      s.points.geometry.dispose();
      (s.points.material as THREE.Material).dispose();
    }
    this.sparkPool.length = 0;
    for (const bb of this.bloodBurstPool) {
      this.scene.remove(bb.points);
      bb.points.geometry.dispose();
      (bb.points.material as THREE.Material).dispose();
    }
    this.bloodBurstPool.length = 0;
    for (const bp of this.bloodPoolPool) {
      this.scene.remove(bp.mesh);
    }
    this.bloodPoolPool.length = 0;
    this.worldMap.dispose();
    this.viewmodel.dispose();
    this.palette?.dispose();
    if (this.skyDome) {
      this.skyDome.geometry.dispose();
      (this.skyDome.material as THREE.Material).dispose();
    }
    this.sharedTracerGeo.dispose();
    this.sharedAllyTracerMat.dispose();
    this.sharedEnemyTracerMat.dispose();
    this.sharedBloodPoolGeo.dispose();
    this.sharedBloodPoolMat.dispose();
    this.sharedFragGeo.dispose();
    this.sharedFragMat.dispose();
    this.sharedSmokeCanGeo.dispose();
    this.sharedSmokeCanMat.dispose();
    this.sharedSmokePuffGeo.dispose();
    this.sharedBlastSphereGeo.dispose();
    this.disposeVintage();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
