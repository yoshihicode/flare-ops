import { tx } from '../i18n';
export type GameMode =
  | 'annihilation'
  | 'ctf'
  | 'domination'
  | 'extraction'
  | 'defense'
  | 'foxhunt'
  | 'tdm'
  | 'ffa';

export type MapId = 'valley' | 'citadel' | 'harbor' | 'metropolis' | 'tower' | 'complex' | 'jungle' | 'town' | 'village' | 'plant' | 'subway';

export type Stance = 'stand' | 'crouch' | 'prone';

export type FireMode = 'auto' | 'semi';

export type PrimaryWeaponId = 'carbine' | 'smg' | 'dmr' | 'shotgun' | 'lmg';

export type WeaponId = PrimaryWeaponId | 'pistol';

export interface PrimaryWeaponCatalogEntry {
  id: PrimaryWeaponId;
  name: string;
  shortName: string;
  category: string;
  damageLabel: string;
  rpmLabel: string;
  magLabel: string;
  rangeLabel: string;
  summary: string;
}

export const PRIMARY_WEAPON_CATALOG: PrimaryWeaponCatalogEntry[] = [
  {
    id: 'carbine',
    name: tx('VX-416 カービン', 'VX-416 Carbine'),
    shortName: 'VX-416',
    category: tx('アサルトライフル', 'Assault rifle'),
    damageLabel: '28',
    rpmLabel: '680',
    magLabel: tx('30発', '30 rds'),
    rangeLabel: tx('全距離バランス', 'All-round'),
    summary: tx('フル/セミ切替対応。ホロサイト搭載で近〜中距離を万能に制圧。', 'Full / semi auto with a holographic sight. Handles close to medium range.'),
  },
  {
    id: 'smg',
    name: 'MP-90 PDW',
    shortName: 'MP-90',
    category: tx('サブマシンガン', 'Submachine gun'),
    damageLabel: '22',
    rpmLabel: '920',
    magLabel: tx('40発', '40 rds'),
    rangeLabel: tx('近〜中距離・高機動', 'Close to medium range, mobile'),
    summary: tx('高連射920RPM・40発マガジン。軽快な機動力と低い初弾反動。', '920 RPM and 40-round magazines. Light, with low first-shot recoil.'),
  },
  {
    id: 'dmr',
    name: tx('M110 マークスマン', 'M110 Marksman'),
    shortName: 'M110',
    category: tx('精密狙撃銃 (DMR)', 'Marksman rifle (DMR)'),
    damageLabel: '58',
    rpmLabel: '190',
    magLabel: tx('10発', '10 rds'),
    rangeLabel: tx('中〜遠距離・高倍率', 'Medium to long range, magnified'),
    summary: tx('可変倍率スコープ (3〜6倍・ホイール)。伏せADSで極限精度、頭部一撃162ダメージ。', 'Variable scope (3–6x, mouse wheel). Pin-point accurate when prone; 162 damage to the head.'),
  },
  {
    id: 'shotgun',
    name: tx('M890 タクティカルSG', 'M890 Tactical SG'),
    shortName: 'M890',
    category: tx('ショットガン', 'Shotgun'),
    damageLabel: '18×8',
    rpmLabel: '88',
    magLabel: tx('8発', '8 rds'),
    rangeLabel: tx('近距離・屋内制圧', 'Close range, indoors'),
    summary: tx('8粒散弾で橋上・屋内を一撃粉砕。ゴーストリング照準で集弾向上。', '8 pellets that clear bridges and rooms in one shot. Ghost-ring sights tighten the spread.'),
  },
  {
    id: 'lmg',
    name: tx('MG-7 分隊支援機関銃', 'MG-7 Squad Automatic Weapon'),
    shortName: 'MG-7',
    category: tx('機関銃 (LMG)', 'Machine gun (LMG)'),
    damageLabel: '26',
    rpmLabel: '760',
    magLabel: tx('100発ベルト', '100-rd belt'),
    rangeLabel: tx('伏せて弾幕・制圧', 'Suppression from prone'),
    summary: tx('100発ベルトで弾幕を張る。立ち・しゃがみではほぼ当たらず、伏せると二脚で安定。重く、リロードも長い。', 'A 100-round belt for suppressive fire. Barely hits standing or crouched; steady on its bipod when prone. Heavy, with a long reload.'),
  },
];

/**
 * 'high' = 720 lines, full colour, shadows. 'medium' / 'low' = 90s look (480 lines, nearest-neighbour
 * upscale, 16-bit colour with dithering); 'low' also drops shadows and thins out effects.
 * What players can see (fog, grass, smoke, draw distance, soldier models) is the same in all three.
 */
export type GraphicsQuality = 'high' | 'medium' | 'low';
export const GRAPHICS_QUALITIES: GraphicsQuality[] = ['high', 'medium', 'low'];
export const GRAPHICS_QUALITY_LABEL: Record<GraphicsQuality, string> = { high: tx('高', 'High'), medium: tx('中', 'Medium'), low: tx('低', 'Low') };

export type MatchPhase = 'menu' | 'playing' | 'paused' | 'victory' | 'defeat' | 'draw';

export interface WeaponHudInfo {
  id: WeaponId;
  name: string;
  mag: number;
  magSize: number;
  reserve: number;
  /** Spare (full) magazines, and how many can be carried; null for the tube-fed shotgun. */
  spareMags: number | null;
  maxMags: number | null;
  /** Rounds dropped with the magazine being swapped out during the current reload. */
  reloadDiscard: number;
  fireMode: FireMode;
  reloading: boolean;
  reloadProgress: number;
  ads: boolean;
  /** Scope magnification (variable-power scope only, else null). */
  scopeZoom: number | null;
}

export interface ZoneHudInfo {
  id: 'A' | 'B' | 'C';
  label: string;
  owner: 'ally' | 'enemy' | 'neutral';
  progress: number; // -100 (enemy) to +100 (ally)
  contested: boolean;
  x: number;
  z: number;
}

export interface MinimapMarker {
  id: string;
  x: number;
  z: number;
  type: 'enemy' | 'ally' | 'flag_enemy' | 'flag_ally' | 'zone' | 'intel' | 'extract' | 'supply' | 'defense_core' | 'goal';
  label?: string;
  owner?: 'ally' | 'enemy' | 'neutral';
  /** World radius (m), e.g. a base's no-entry area. */
  radius?: number;
}

export interface CompassObjective {
  label: string;
  angleDeg: number; // relative to player yaw (-180 to 180)
  distance: number;
  color: string;
}

export interface KillFeedEntry {
  id: number;
  text: string;
  isHeadshot: boolean;
  isAlly: boolean;
  timestamp: number;
}

export interface MapMetadata {
  id: MapId;
  name: string;
  subtitle: string;
  elevationRange: string;
  summary: string;
}

export const MAP_CATALOG: MapMetadata[] = [
  {
    id: 'valley',
    name: tx('渓谷トラス橋', 'Ravine Bridges'),
    subtitle: 'Ravine Multi-Bridge Complex',
    elevationRange: tx('-5.2m ～ +11.2m', '-5.2 m to +11.2 m'),
    summary: tx('中央トラス橋・北吊り橋・南沈水堰の3本の橋が深部渓谷を跨ぎ、L字2F東指令棟・西バンカー・北レーダー基地・南コンテナヤードが連結する広域戦場。', 'Three bridges — the central truss bridge, the north suspension bridge and the south weir — span a deep ravine, linking the L-shaped east command post, the west bunker, the north radar base and the south container yard.'),
  },
  {
    id: 'citadel',
    name: tx('高層要塞・三重連絡網', 'Citadel & Skybridges'),
    subtitle: 'Mega Citadel & Skybridges',
    elevationRange: tx('-3.2m ～ +11.4m', '-3.2 m to +11.4 m'),
    summary: tx('地下通路付き陥没広場を中心に、3層構造の南北巨大要塞と東西外郭砦を中央スカイブリッジと両翼キャットウォークが結ぶ立体迷宮。', 'A sunken plaza with an underground passage, ringed by two 3-level citadels and two outer forts, joined by the central skybridge and catwalks on both flanks.'),
  },
  {
    id: 'harbor',
    name: tx('大規模地下ドック・高架港湾', 'Drydock Harbor'),
    subtitle: 'Mega Drydock & Dual Viaduct',
    elevationRange: tx('-5.4m ～ +11.0m', '-5.4 m to +11.0 m'),
    summary: tx('多層コンテナ迷路を抱える深部ドライドックを2本の高架橋が横断し、3F東管制ターミナル・2層西税関倉庫・南燃料基地へ繋がる複合港湾。', 'Two viaducts cross a deep drydock full of stacked containers, leading to the 3-floor east port terminal, the 2-level west customs warehouse and the south fuel depot.'),
  },
  {
    id: 'metropolis',
    name: tx('大都市', 'Metropolis'),
    subtitle: 'City Block',
    elevationRange: tx('-5.0m ～ +10.8m', '-5.0 m to +10.8 m'),
    summary: tx('超高層ビルに囲まれた200m四方の街区。入れるビル4棟（オフィス・集合住宅・立体駐車場・商業棟）、地下駅、都市高速の高架、中央公園が立体的につながる市街戦マップ。', 'A 200 m city block among skyscrapers: four enterable buildings (offices, apartments, a parking garage, a mall), an underground station, an elevated expressway and a central park, all connected in 3D.'),
  },
  {
    id: 'tower',
    name: tx('10層高層ビル', '10-Story Tower'),
    subtitle: '10-Story Corporate Tower',
    elevationRange: tx('0.0m ～ +34.2m (1F–10F)', '0.0 m to +34.2 m (1F–10F)'),
    summary: tx('全10階建て・56m四方の巨大オフィスビル内部戦域。吹き抜けアトリウム・両翼非常階段・パーティション迷路・サーバールーム・最上階ペントハウスで多層近接戦を展開。', 'Inside a 56 m square, 10-floor office tower: an atrium, emergency stairs on both wings, cubicle mazes, a server room and a penthouse on top. Close-quarters fights across many floors.'),
  },
  {
    id: 'complex',
    name: tx('3層大型複合オフィスビル', 'Office Complex'),
    subtitle: '3-Story Wide Tactical Complex',
    elevationRange: tx('0.0m ～ +12.0m (1F–3F)', '0.0 m to +12.0 m (1F–3F)'),
    summary: tx('88m×76mの広大な3階建て低層ビルと外周キャンパス。吹き抜け大ロビー・4基の階段網・広幅廊下・執務フロア・3F屋上テラスで中〜近距離戦を展開。', 'A wide 88 × 76 m, 3-floor office building and its campus: a lobby atrium, four stairwells, wide corridors, office floors and a roof terrace. Close to medium range.'),
  },
  {
    id: 'jungle',
    name: tx('密林・高床集落', 'Jungle Village'),
    subtitle: 'Dense Rainforest, Bamboo & Outposts',
    elevationRange: tx('-1.7m ～ +10.5m (430m広域・最大3F)', '-1.7 m to +10.5 m (430 m wide, up to 3F)'),
    summary: tx('430m四方の深い熱帯密林に巨大樹冠・竹林・シダ群生が生い茂るジャングル戦域。蛇行する川と4本の木橋を挟み、中央の高床集落や森奥の前哨基地・3F監視櫓で屋内戦と密林ゲリラ戦を展開。', '430 m of dense rainforest with giant canopies, bamboo and ferns. A winding stream and four timber bridges, a stilt village in the middle, outposts deep in the forest and a 3-floor watchtower.'),
  },
  {
    id: 'town',
    name: tx('田園・田舎町の商店街', 'Country Town'),
    subtitle: 'Rural Countryside Town & Canal',
    elevationRange: tx('-2.2m ～ +11.4m (最大3F)', '-2.2 m to +11.4 m (up to 3F)'),
    summary: tx('田畑と用水路に囲まれたのどかな田舎町。全ての建物に屋内侵入でき、3階建て役場・消防屯所・木造旅館・商店・民家が並ぶ市街＆屋内戦域。', 'A quiet town among rice fields and canals. Every building can be entered: the 3-floor town hall, the fire station, a wooden inn, shops and houses.'),
  },
  {
    id: 'village',
    name: tx('砂漠の村', 'Desert Village'),
    subtitle: 'Desert Village & Wadi',
    elevationRange: tx('-2.6m ～ +12.5m', '-2.6 m to +12.5 m'),
    summary: tx('日干しれんがの家が並ぶ200m四方の村。細い路地と屋根伝いの経路、モスクの塔（見張り台12.5m）、市場、涸れ川（ワジ）、ヤシ林、北の岩山で、近距離と長距離が入り混じる。', 'A 200 m village of adobe houses: narrow alleys and rooftop routes, a minaret (lookout at 12.5 m), a market, a dry riverbed (wadi), a palm grove and a rocky hill to the north. Close and long range mixed.'),
  },
  {
    id: 'plant',
    name: tx('化学プラント', 'Chemical Plant'),
    subtitle: 'Chemical Plant & Tank Farm',
    elevationRange: tx('-1.6m ～ +15m', '-1.6 m to +15 m'),
    summary: tx('180m四方の化学プラント。貯蔵タンク群、上を歩けるパイプラック、足場に囲まれた15mの蒸留塔、LPG球形タンク、2階建ての制御棟、排水溝、トラックヤードと倉庫。高所の撃ち合いと配管の陰の接近戦。', 'A 180 m chemical plant: a tank farm, walkable pipe racks, a 15 m distillation tower in scaffolding, LPG spheres, a 2-floor control building, a drainage ditch, a truck yard and a warehouse. Fights from high ground and among the pipes.'),
  },
  {
    id: 'subway',
    name: tx('地下鉄駅', 'Subway Station'),
    subtitle: 'Subway Station & Plaza',
    elevationRange: tx('-13.2m ～ 0m (地上＋地下2層)', '-13.2 m to 0 m (street + 2 underground levels)'),
    summary: tx('駅前広場の地下に広がる2層の地下鉄駅。地下1階の改札コンコース、地下2階の相対式ホーム2面と停車中の電車2編成、線路、ホーム裏の通路、4か所の出入口。地上の撃ち合いと地下の接近戦。', 'A 2-level subway station under a plaza: the ticket concourse on B1; two side platforms, two parked trains and the tracks on B2; a passage behind a platform and four entrances. Fights in the street and underground.'),
  },
];

export interface HudState {
  phase: MatchPhase;
  mode: GameMode;
  mapId: MapId;
  primaryWeaponId: PrimaryWeaponId;
  primaryShortName: string;
  /** Primary for the next deploy (respawn / next elimination round). */
  nextPrimaryWeaponId: PrimaryWeaponId;
  /** Whether this mode lets the player change primary between lives or rounds. */
  loadoutChangeable: boolean;
  countdownSec: number;
  goBannerTimer: number;
  respawnTimerSec: number;
  hp: number;
  maxHp: number;
  stamina: number;
  bleeding: boolean;
  /** Chest plate durability left and its full value. */
  armor: number;
  armorMax: number;
  /** Limb wounds: 0 none, 1 fresh, 0.5 bandaged. */
  wounds: { arm: number; leg: number };
  bandaging: boolean;
  bandageProgress: number;
  /** Progress 0..1 of searching a fallen soldier for ammunition, or null. */
  lootProgress: number | null;
  lootLabel: string | null;
  bandages: number;
  fragGrenades: number;
  smokeGrenades: number;
  stance: Stance;
  lean: number; // -1 left, 0 center, 1 right
  sprinting: boolean;
  stabilityLabel: string;
  weapon: WeaponHudInfo;
  crosshairSpread: number;
  hitMarker: 'none' | 'hit' | 'kill' | 'headshot';
  damageFlash: number; // 0 to 1
  damageDirectionDeg: number | null;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerYawRad: number;
  // Mode specific
  kills: number;
  deaths: number;
  elapsedSec: number;
  /** Elimination (GameMode 'annihilation'): rounds, no respawn. */
  elimination: {
    round: number;
    roundsToWin: number;
    maxRounds: number;
    allyScore: number;
    enemyScore: number;
    teamSize: number;
    aliveAllies: number;
    aliveEnemies: number;
    roundTimeLeftSec: number;
    /** Result banner of the round just finished. */
    roundBanner: 'win' | 'loss' | 'draw' | null;
    /** Survivors are being shown on the minimap (last minute of the round). */
    radarActive: boolean;
    spectating: { name: string; weapon: string; ammo: string; status: string | null; hp: number; maxHp: number } | null;
    fastForward: boolean;
    /** Tab fast-forward is single player only. */
    canFastForward?: boolean;
    /** Round-by-round results so far, for the result screen. */
    history: Array<'win' | 'loss' | 'draw'>;
  };
  /** Restricted play area drawn on the minimap (circle around the map centre), if any. */
  playArea: { radius: number } | null;
  ctf: {
    allyScore: number;
    enemyScore: number;
    /** Points needed to win = flags per team. */
    targetScore: number;
    carryingEnemyFlag: boolean;
    flags: Array<{ id: string; owner: 'ally' | 'enemy'; state: 'home' | 'carried' | 'dropped' | 'captured' }>;
    /** Seconds left, or null without a time limit. */
    timeLeftSec: number | null;
    spawnProtectSec: number;
    /** The player is pushed back at the edge of the enemy base. */
    zoneWarning: boolean;
  };
  domination: {
    allyScore: number;
    enemyScore: number;
    targetScore: number;
    zones: ZoneHudInfo[];
  };
  extraction: {
    intelCollected: number;
    intelTotal: number;
    extractActive: boolean;
    extractProgressSec: number;
    extractRequiredSec: number;
    inExtractZone: boolean;
  };
  defense: {
    wave: number;
    totalWaves: number;
    coreHp: number;
    coreMaxHp: number;
    remainingEnemies: number;
    totalWaveEnemies: number;
    aliveAllies: number;
    totalAllies: number;
    coreUnderAttack: boolean;
  };
  foxhunt: {
    escapedSec: number;
    requiredSec: number;
    inExtractZone: boolean;
    extractDistance: number;
    aliveHunters: number;
    radarScanInSec: number;
    huntedAlert: boolean;
  };
  tdm: {
    allyScore: number;
    enemyScore: number;
    targetScore: number;
    aliveAllies: number;
    aliveEnemies: number;
  };
  ffa: {
    playerKills: number;
    targetScore: number;
    leaderKills: number;
    playerRank: number;
    totalCombatants: number;
  };
  interactPrompt: string | null;
  markers: MinimapMarker[];
  objectives: CompassObjective[];
  killFeed: KillFeedEntry[];
  pointerLocked: boolean;
  /** Online only: connection badge (role, round trip, update rate, verdict). */
  net?: {
    role: 'host' | 'client';
    pingMs: number | null;
    snapHz: number;
    quality: 'good' | 'fair' | 'poor';
    note: string | null;
    players: number;
  } | null;
  /** Frame rate has stayed low: suggest this lower quality (null = no suggestion). */
  qualityHint: GraphicsQuality | null;
  /** Average frame rate behind the suggestion. */
  qualityHintFps: number;
}

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: string;
}

export interface WalkableSurface {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  // If flat, yStart == yEnd. If ramp, interpolates along axis.
  yStart: number;
  yEnd: number;
  rampAxis?: 'x' | 'z';
  minSupportY?: number; // minimum player Y to snap onto this surface (for bridge deck vs under-bridge)
  // Bottom face of the solid slab under this surface (floors / decks). Actors whose feet are below it
  // are underneath the slab and must not be snapped up through it.
  slabBottomY?: number;
}

export interface GameSettings {
  sensitivity: number;
  quality: GraphicsQuality;
  volume: number;
  showHud: boolean;
  showEnemiesOnMap: boolean;
  friendlyFire: boolean;
  /** Supply crates on the map (OFF = harder: only fallen soldiers can be looted). */
  supplyCrates: boolean;
  /** Capture the Flag time limit in minutes (0 = none). */
  ctfTimeLimitMin: number;
}
