/**
 * 密林 (jungle) review additions — numbers shared by maps/jungle.ts (dressJungle) and the tests. The
 * original layout (stream, bridges, stilt village, outposts, spawns, objectives, terrain) is unchanged.
 */

/** Stilt huts as built by addVillageHut: [name, cx, cz, w, d, floorY, twoStory]. */
export const JUNGLE_HUTS: Array<[string, number, number, number, number, number, boolean]> = [
  ['SW supply barn', -48, 40, 14, 16, 0.45, true],
  ['NW clinic', -52, -44, 14, 14, 0.45, true],
  ['E stilt hut N', 36, -22, 11, 12, 0.65, false],
  ['E stilt hut C', 48, 14, 12, 12, 0.65, true],
  ['SE river hut', 30, 46, 11, 10, 0.6, false],
  ['S guard hut', -18, 60, 12, 10, 0.45, false],
  ['NE outpost', 54, -48, 11, 11, 0.45, false],
  ['far W outpost', -118, -16, 15, 16, 0.45, true],
  ['far NW camp', -108, -96, 12, 12, 0.55, false],
  ['far SW depot', -104, 98, 14, 14, 0.5, true],
  ['far NE riverbank hut', 96, -102, 12, 11, 0.55, false],
  ['far SE supply hut', 98, 96, 12, 12, 0.5, false],
];
export const JUNGLE_HUT_STOREY = 3.2;

/** 3-storey bamboo watchtowers [name, cx, cz, size] (floors 0.25 / 3.65 / 7.05). */
export const JUNGLE_TOWERS: Array<[string, number, number, number]> = [
  ['north watchtower', 16, -48, 9],
  ['far E signal lodge', 116, 12, 11],
];
export const JUNGLE_TOWER_FLOORS = [0.25, 3.65, 7.05];

/** Chief longhouse (x −50..−34, z −15..7): floors 0.75 / 4.15, stair x −49.9..−46.0, z −12..−2. */
export const JUNGLE_LONGHOUSE = { x0: -50, x1: -34, z0: -15, z1: 7, fy1: 0.75, fy2: 4.15, stair: { x0: -49.9, x1: -46.0, z0: -12, z1: -2 } };

/** Crashed helicopter in the north-west forest (fuselage axis along x, nose to +x). */
export const JUNGLE_CRASH = { x: -72, z: -78 };
/** Overgrown stone temple ruins (south-east): platform 12 × 12 m, 1.2 m high, steps north and west. */
export const JUNGLE_TEMPLE = { x: 66, z: 72, half: 6, h: 1.2 };
/** Airdropped supply cache (crates and the parachute draped over the undergrowth). */
export const JUNGLE_AIRDROP = { x: -22, z: -112 };
/** Sampan moored at the stream bank [z, offset from the stream centre]; stepping stones [z, offsets]. */
export const JUNGLE_SAMPAN = { z: -46, off: 3.2 };
export const JUNGLE_STONES: Array<[number, number[]]> = [
  [50, [-3, 0, 3]],
  [-104, [-3.2, 0, 3.2]],
];
/** Sandbag positions at two outposts [x0, x1, z0, z1] (1.1 m). */
export const JUNGLE_SANDBAGS: Array<[number, number, number, number]> = [
  [-128, -124, -5, -4],
  [-128, -127, -9, -5],
  [60, 64, -56, -55],
  [63, 64, -60, -56],
];
