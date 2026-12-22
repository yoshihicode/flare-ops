/**
 * Gameplay tuning values. Every number meant to be adjusted while play-testing lives here
 * rather than inline in the engine.
 */
import type { MapId } from './types';

export const GAME_TUNING = {
  audio: {
    /** Max distance (m) at which a bot's footsteps are generated, by gait. */
    footstepRange: { sprint: 45, walk: 30, crouch: 14, prone: 6 },
    /** Distance (m) a bot covers per footstep, by gait. */
    botStride: { sprint: 2.3, walk: 1.95, crouch: 1.5, prone: 1.0 },
    /** At most this many bot footsteps start within one window (nearest first). */
    maxFootstepsPerWindow: 6,
    footstepWindowSec: 0.12,
    /** Friendly bots' footsteps are quieter so enemy steps stand out. */
    allyFootstepVolume: 0.6,
    /** Distance falloff for footsteps: gain = 1 / (1 + d * footstepFalloff). */
    footstepFalloff: 0.12,
  },
  movement: {
    /** Top speeds (m/s) by gait before modifiers. */
    walkSpeed: 3.1,
    sprintSpeed: 6.0,
    crouchSpeed: 2.15,
    proneSpeed: 1.05,
    /** Direction multipliers relative to moving forward. */
    strafeSpeedMult: 0.8,
    backwardSpeedMult: 0.6,
    /** Exponential approach rates (1/s): speeding up with input held, slowing down without. */
    groundAccel: 9.0,
    groundDecel: 11.0,
    airAccel: 4.5,
  },
  weapon: {
    /** A shot pressed while the weapon is still coming up from a sprint is kept this long (s). */
    semiShotBufferSec: 0.15,
  },
  bot: {
    /** Horizontal field of view (degrees): relaxed, and while alerted. */
    fovDeg: 120,
    fovAlertDeg: 160,
    /** Anyone closer than this (m) is noticed even outside the field of view. */
    nearSenseRange: 3.5,
    /** Seconds from spotting a target to the first shot. */
    reaction: {
      base: 0.35,
      jitter: 0.12,
      unalertedExtra: 0.25,
      alertedBonus: 0.15,
      perMeter: 0.003,
      proneTargetExtra: 0.2,
      min: 0.12,
    },
    /**
     * Spotting: a target in view is noticed only after spotting builds up to 1. Seconds to spot someone
     * standing in the open = baseSec + perMeter·distance, multiplied by the factors below.
     */
    spot: {
      instantWithin: 8,
      baseSec: 0.2,
      perMeter: 0.012,
      /** Only one of head / torso visible. */
      onePointMul: 1.6,
      crouchMul: 1.25,
      proneMul: 1.7,
      /** In or right beside foliage, under a camouflage net, or prone in grass. */
      concealMul: 2.2,
      /** Off to the side of where the bot is looking. */
      peripheralMul: 1.6,
      alertedMul: 0.65,
      /** Near where the bot already knows (or heard) the enemy is. */
      contactMul: 0.5,
      movingMul: 0.7,
      /** Fired within firedRecentSec: the muzzle flash gives the shooter away (instant within firedInstantWithin). */
      firedMul: 0.3,
      firedRecentSec: 1.2,
      firedInstantWithin: 30,
      /** Progress lost per second once the target has been out of sight for 0.6 s. */
      decayPerSec: 0.5,
      /** Prone in grass / crouched or prone under a net: hidden beyond this distance (m), when not seen from above. */
      hideBeyond: 25,
      /** Grass hides a prone soldier only when the viewer looks across it, flatter than this (rise / distance). */
      grassMaxSlope: 0.35,
    },
    /** Re-spotting the same target after losing it this long (s) costs a fresh reaction. */
    reacquireAfterSec: 1.5,
    /** Max turning speed (deg/s), and how far off the target a bot may still fire (deg). */
    turnRateDegPerSec: 260,
    fireConeDeg: 20,
    /** Aim settles from wide to steady over this long (s) after acquiring a target. */
    aimSettleTime: 0.9,
    aimSettleSpreadMult: 2.0,
    spreadMult: { moving: 1.8, underFire: 1.6, fastTarget: 1.3 },
    /** Target speed (m/s) above which it counts as a fast-moving target. */
    fastTargetSpeed: 4.0,
    /** Fraction of the target's travel during bullet flight the bot leads by. */
    leadFactor: 0.6,
    /** Bullet-drop compensation error (± fraction). */
    dropCompError: 0.2,
    /**
     * Bot weapons. Damage is about half the player's version of the same gun (bots are many);
     * headMultiplier applies to bot rounds that hit a head.
     * burst: shots per burst [min, max]; shotInterval: s between shots in a burst; burstPause: s between bursts.
     * spreadMult: hip accuracy vs the carbine; adsSpreadMult: spread multiplier when fully aimed.
     * adsMinDist: aims down sights at targets at least this far (m); maxRange: does not fire beyond (m).
     */
    weapons: {
      carbine: {
        damage: 14, muzzleSpeed: 185, headMultiplier: 2.0, pellets: 1, pelletSpread: 0,
        burst: [2, 4], shotInterval: 0.13, burstPause: [0.65, 1.23],
        spreadMult: 1.0, adsSpreadMult: 0.45, adsTimeSec: 0.35, adsMinDist: 15, maxRange: 95,
        magSize: 30, reserve: 90, reloadSec: 2.3,
      },
      smg: {
        damage: 11, muzzleSpeed: 156, headMultiplier: 2.0, pellets: 1, pelletSpread: 0,
        burst: [3, 6], shotInterval: 0.09, burstPause: [0.55, 1.0],
        spreadMult: 1.15, adsSpreadMult: 0.6, adsTimeSec: 0.28, adsMinDist: 22, maxRange: 60,
        magSize: 40, reserve: 120, reloadSec: 2.0,
      },
      dmr: {
        damage: 29, muzzleSpeed: 252, headMultiplier: 2.0, pellets: 1, pelletSpread: 0,
        burst: [1, 1], shotInterval: 0.3, burstPause: [0.95, 1.5],
        spreadMult: 0.85, adsSpreadMult: 0.3, adsTimeSec: 0.45, adsMinDist: 8, maxRange: 130,
        magSize: 10, reserve: 30, reloadSec: 2.6,
      },
      shotgun: {
        damage: 9, muzzleSpeed: 150, headMultiplier: 2.0, pellets: 8, pelletSpread: 0.06,
        burst: [1, 1], shotInterval: 0.3, burstPause: [1.0, 1.4],
        spreadMult: 1.0, adsSpreadMult: 1.0, adsTimeSec: 0.3, adsMinDist: 1e9, maxRange: 26,
        // Shotgun reloadSec is per shell (loaded one at a time after a 0.4s start).
        magSize: 8, reserve: 24, reloadSec: 0.45,
      },
      lmg: {
        // long walking bursts; wild unless prone (the engine scales spread by stance like the player's MG)
        damage: 12, muzzleSpeed: 190, headMultiplier: 2.0, pellets: 1, pelletSpread: 0,
        burst: [6, 12], shotInterval: 0.08, burstPause: [0.6, 1.1],
        spreadMult: 1.0, adsSpreadMult: 0.55, adsTimeSec: 0.5, adsMinDist: 18, maxRange: 95,
        magSize: 100, reserve: 100, reloadSec: 5.5,
      },
    },
    /** Chance of each weapon by squad role. */
    loadoutByRole: {
      pointman: { smg: 0.5, shotgun: 0.25, carbine: 0.25 },
      supporter: { carbine: 0.45, dmr: 0.3, lmg: 0.25 },
      flanker: { carbine: 0.5, smg: 0.5 },
      rear_guard: { dmr: 0.5, carbine: 0.5 },
    },
    /**
     * Ammunition. A bot reloads when the magazine is empty, or tops up with no target in sight for
     * tacticalReloadAfterSec once below tacticalReloadBelow of a magazine. With the reserve gone and the
     * magazine below resupplyBelow, it heads for the nearest supply crate or fallen soldier within
     * resupplySearchRadius and takes their ammunition within resupplyPickupRange.
     */
    ammo: {
      tacticalReloadBelow: 0.5,
      tacticalReloadAfterSec: 2.0,
      resupplyBelow: 0.34,
      resupplySearchRadius: 120,
      bodySearchRadius: 60,
      resupplyPickupRange: 2.2,
      /** Supply crate: HP restored and how long (s) it stays empty, as when the player uses it. */
      crateHeal: 25,
      crateCooldownSec: 25,
      /** Reload sounds of other soldiers carry this far (m). */
      reloadSoundRange: 18,
      /** Searching a fallen soldier for ammunition takes this long (s), crouched with both hands busy. */
      lootBodySec: 1.8,
      /** Taking what a supply crate holds takes this long (s), the same way. */
      lootCrateSec: 2.5,
      /** The player's search is abandoned on moving this far (m) from where it started. */
      lootCancelMoveDist: 0.6,
    },
    /** Aiming down sights: max movement speed (m/s) and horizontal field of view (deg) while aimed. */
    adsMoveSpeed: 0.9,
    adsFovDeg: 70,
    /** How far (m) the player's footsteps carry to enemy bots, by gait; walls cut it to wallFactor. */
    hearing: { sprint: 22, walk: 12, crouch: 5, prone: 2, wallFactor: 0.6, positionError: 3 },
    /** How long (s) a bot keeps looking toward a noise it heard. */
    noiseLookSec: 2.0,
    /** Target search (line-of-sight raycasts) per bot per second; aiming and firing still run every frame. */
    visionHz: 8,
  },
  render: {
    /** Camera distance (m) where bots switch to the mid and far models. */
    botLodDistances: [25, 60] as const,
    /** A bot moving back toward the camera switches back this much (m) closer, to avoid flicker. */
    botLodHysteresis: 3,
    /** How often (s) LOD and shadow choices are re-evaluated. */
    botLodUpdateSec: 0.25,
    /**
     * Internal picture height (lines) per quality, the same whatever the window or screen size, so a
     * distant soldier covers the same number of pixels for everyone (fair for multiplayer, and keeps
     * the deliberately rough look). The picture is stretched to the window: smoothly, or with
     * nearest-neighbour pixels for 'medium' / 'low'. Width follows the window's aspect ratio.
     */
    linesByQuality: { high: 720, medium: 480, low: 480 },
    /** Sun shadow map size per quality (0 = no shadows), and how near (m) a bot must be to cast one. */
    shadowMapByQuality: { high: 1024, medium: 512, low: 0 },
    botShadowDistanceByQuality: { high: 40, medium: 25, low: 0 },
    /** Spark particles per impact. */
    sparksByQuality: { high: 12, medium: 12, low: 5 },
    /** Suggest a lower quality after the frame rate stays under minFps for this many seconds of play. */
    qualityHint: { minFps: 30, seconds: 8 },
  },
  /** Capture the Flag (see ctf.ts). */
  ctf: {
    flagsPerTeam: 3,
    /** Small maps get fewer flags per team. */
    flagsPerTeamByMap: { tower: 2, complex: 2, subway: 2 } as Partial<Record<MapId, number>>,
    /** Kneel this long next to a flag to take it; moving this far or being hit cancels it. */
    pickupSec: 2.0,
    pickupRange: 2.2,
    pickupCancelMoveDist: 0.6,
    /** Bring a flag within this distance (m) of your own goal to score. */
    goalRadius: 3.2,
    /** Carriers move a little slower (sprinting is still allowed). */
    carrierSpeedMult: 0.85,
    /** Respawn delay (s) for player and bots, at the team's base. */
    respawnSec: 20,
    /** After respawning: invulnerable this long, or until firing. */
    spawnProtectSec: 3,
    /** Soldiers cannot enter the other team's base within this radius (m). */
    baseNoEntryRadius: 15,
    /** Smaller no-entry areas (and flag distance from base) on the small multi-floor maps. */
    baseNoEntryRadiusByMap: { tower: 8, complex: 10, subway: 10 } as Partial<Record<MapId, number>>,
    flagMinBaseDistByMap: { tower: 14, complex: 16, subway: 16 } as Partial<Record<MapId, number>>,
    /** The no-entry area only covers the base's own floor (± this height, m). */
    baseNoEntryHeight: 3.5,
    /** Flag sites keep at least this far (m) from their own base. */
    flagMinBaseDist: 22,
    /** Time limit choices (minutes, 0 = none) and the default. */
    timeLimitChoicesMin: [0, 10, 15, 20, 25, 30] as const,
    timeLimitDefaultMin: 15,
    /** Share of each team's bots sent to escort a friendly carrier, and to chase a carrier of their own flag. */
    escortShare: 0.3,
    retakeShare: 0.45,
  },
  /** Per-part hitboxes (metres, in the body model's bone space; see hitboxes.ts). */
  hitbox: {
    head: { centerY: 0.13, radius: 0.12 },
    chest: { y0: 0.3, y1: 0.42, radius: 0.15 },
    abdomen: { y0: 0.0, y1: 0.14, radius: 0.14 },
    upperArm: { length: 0.24, radius: 0.055 },
    forearm: { length: 0.24, radius: 0.045 },
    thigh: { length: 0.45, radius: 0.07 },
    shin: { length: 0.43, radius: 0.055 },
    /** Leaning moves the head by the full lean offset and the chest by this fraction of it. */
    leanChestFactor: 0.5,
    /** Rounds that miss this sphere around a character skip the per-part test. */
    boundRadius: 1.2,
  },
  damage: {
    /** Damage = weapon damage × part multiplier (head uses the weapon's headMultiplier). */
    partMultiplier: { chest: 1.0, abdomen: 0.9, arm: 0.6, leg: 0.65 },
    /** Chance that a hit starts bleeding, by part. */
    bleedChance: { head: 0, chest: 0.6, abdomen: 0.6, arm: 0.35, leg: 0.35 },
    /** Chest plate: absorbs armorReduction of each chest hit while durability lasts. */
    armorDurability: 100,
    armorReduction: 0.75,
    /** Leg wound: speed ×legSpeedMult and no sprinting. Arm wound: sway, reload and ADS time slower. */
    legSpeedMult: 0.75,
    armSwayMult: 1.6,
    armReloadMult: 1.25,
    armAdsTimeMult: 1.3,
    /** Arm wound: bot spread multiplier. */
    armBotSpreadMult: 1.6,
    /** A bandage halves limb wound effects (they never fully heal within a life / round). */
    bandageWoundRelief: 0.5,
    /** Chance that surviving a grenade blast leaves a leg wound. */
    grenadeLegWoundChance: 0.5,
  },
  elimination: {
    /** Team size = round(walkableArea × indoorFactor ÷ areaPerSoldier ÷ 2), clamped to min..max. */
    areaPerSoldier: 3500,
    minTeamSize: 6,
    maxTeamSize: 12,
    /** Indoor maps are smaller for the number of encounters they produce. Unlisted maps use 1.0. */
    indoorFactorByMap: { tower: 0.6, complex: 0.6 } as Partial<Record<MapId, number>>,
    /** Fixed team size per map; overrides the area-based value. */
    teamSizeOverrideByMap: { metropolis: 8, village: 8, plant: 7, subway: 5, harbor: 10, citadel: 9, valley: 9 } as Partial<Record<MapId, number>>,
    /** Large maps are fought inside a circle (m) around the map centre. */
    playAreaRadiusByMap: { jungle: 150 } as Partial<Record<MapId, number>>,
    roundsToWin: 3,
    maxRounds: 7,
    roundTimeSec: 180,
    /** Round result banner time (s) before the next round. */
    roundEndBannerSec: 4,
    /** Minimum spacing (m) between spawn points, and how far (m) from a side's anchor they may spread. */
    spawnSpacing: 2.5,
    spawnMaxRadius: 30,
    /**
     * Bots spread over lanes (left / centre / right) on the way to the other spawn instead of all
     * taking the shortest route. laneSpread = lane offset as a share of the spawn-to-spawn distance;
     * laneWeight = cost per metre off the lane; lanes fade out within laneFadeDist (m) of the target.
     */
    laneSpread: 0.28,
    laneWeight: 1.4,
    laneFadeDist: 45,
    /** Lane order per squad (team-relative squad index); default [-1, 1, 0] = left, right, centre. */
    laneOrderByMap: { subway: [0.3, -1, 1] } as Partial<Record<MapId, number[]>>,
    /** Maps with a route underneath: the centre lane (0) prefers waypoints below this height (m). */
    undergroundLaneYByMap: { subway: -9 } as Partial<Record<MapId, number>>,
    /**
     * Perch bots: per team, up to perchBotsPerTeamByMap[map] bots (maps not listed: none) (not squad leaders) climb to a waypoint at least
     * perchMinHeight (m) above the ground on their own half and hold it for perchHoldSec, shooting from
     * there. They give up if they have not arrived within perchTravelSec.
     */
    perchBotsPerTeamByMap: { plant: 2, harbor: 2, citadel: 3, valley: 2, town: 2, jungle: 2 } as Partial<Record<MapId, number>>,
    /** Perch spots filled first (on the team's own half), regardless of height or spacing: the citadel's
     * skybridge gate pockets, so the gate is held in crossfire. */
    perchPrioritySitesByMap: {
      citadel: [
        [7.2, 7.6, -51.5], [-7.2, 7.6, -51.5],
        [7.2, 7.6, 51.5], [-7.2, 7.6, 51.5],
      ],
    } as Partial<Record<MapId, [number, number, number][]>>,
    perchMinHeight: 3,
    perchHoldSec: 45,
    perchTravelSec: 55,
    /** In the last radarStartSec of a round, every radarIntervalSec all survivors show on the map for radarShowSec. */
    radarStartSec: 60,
    radarIntervalSec: 15,
    radarShowSec: 3,
    /** Spectator: wait (s) on a fallen ally before moving to the next one. */
    spectateAutoSwitchSec: 1.2,
    /** Single player only: Tab doubles game speed while spectating. */
    spectateFastForward: true,
  },
  nav: {
    /** Time (ms) per frame spent advancing path searches, and max searches finished per frame. */
    budgetMsPerFrame: 2.5,
    maxPathsPerFrame: 4,
    /** Node expansions before a search gives up and returns its closest approach. */
    maxExpand: 60000,
    /** Re-plan when the goal moves this far (m), and at least this often (s) while following a path. */
    repathGoalMove: 2.0,
    repathEverySec: 6.0,
    /** A path point counts as reached within this horizontal distance (m). */
    waypointReach: 1.0,
    /** …and within this distance (m) when the next leg climbs or descends (foot of stairs and ramps). */
    waypointReachClimb: 0.5,
    /** Dev log: a bot that wants to move but stays within 2m for this long (s) is reported. */
    stuckReportSec: 5.0,
  },
} as const;
