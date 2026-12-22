/**
 * 渓谷 (valley) review additions — numbers shared by maps/valley.ts (dressValley) and the tests. The
 * original layout (ravine, three crossings, east command, west bunker, north radar, south yard, spawns,
 * objectives, terrain) is unchanged; these fill the empty grassland around it with features that give
 * cover and break the long ground-level sightlines.
 */

/** Ravine centre line (matches groundHeightAt). */
export const valleyCanyonCenter = (z: number) => Math.sin(z * 0.032) * 4.5;

/** South-west: farm. Barn (walls 4 m, open gable ends), round hay bales, fences, a tractor. */
export const VAL_FARM_SW = {
  barn: { x0: -88, x1: -72, z0: 62, z1: 72, h: 4.2 },
  bales: [
    [-60, 56],
    [-63, 58.5],
    [-64, 84],
    [-96, 52],
    [-99, 54],
    [-98, 84],
    [-80, 92],
  ] as Array<[number, number]>,
  /** fences [x0, x1, z0, z1] (1.0 m rails, posts) — gaps between the runs */
  fences: [
    [-104, -84, 47.8, 48.2],
    [-76, -56, 47.8, 48.2],
    [-104.2, -103.8, 48, 66],
    [-104.2, -103.8, 74, 86],
  ] as Array<[number, number, number, number]>,
  tractor: { x: -66, z: 74 },
};

/** North-west: logging camp. Log piles [cx, cz, 1 = logs along x / 0 = along z] (7 × 2.6 m, 2.2 m high). */
export const VAL_LOGGING_NW = {
  piles: [
    [-70, -60, 1],
    [-86, -68, 0],
    [-62, -86, 1],
    [-98, -50, 0],
    [-76, -98, 1],
  ] as Array<[number, number, number]>,
  /** sawmill shed: roof on posts with the saw bench under it */
  shed: { x0: -100, x1: -88, z0: -90, z1: -83, h: 4.0 },
  stumps: [
    [-56, -70],
    [-80, -80],
    [-92, -62],
    [-68, -108],
    [-108, -72],
    [-58, -100],
  ] as Array<[number, number]>,
};
/** Helipad (extraction) north-west of the ravine — kept clear. */
export const VAL_HELIPAD = { x: -24, z: -92, clear: 12 };

/** North-east: rock outcrops [cx, cz, scale] and a ruined stone hut. */
export const VAL_ROCKS_NE: Array<[number, number, number]> = [
  [64, -58, 1],
  [82, -44, 0.9],
  [94, -68, 1.2],
  [58, -100, 1],
  [104, -32, 0.8],
];
export const VAL_HUT_NE = { x0: 72, x1: 80, z0: -86, z1: -79 };

/** North radar pad (x 14..44, z −86..−58, 5.0 m): sandbag runs along its edges [x0, x1, z0, z1] (1.1 m),
 * gaps for the tower ramp (east, z −75..−69) and the approaches. */
export const VAL_RADAR_SANDBAGS: Array<[number, number, number, number]> = [
  [30, 42, -59.6, -58.6],
  [16, 24, -59.6, -58.6],
  [42.4, 43.4, -66, -59.6],
  [42.4, 43.4, -84, -77],
  [16, 26, -85.4, -84.4],
  [32, 42, -85.4, -84.4],
];

/** Crate stacks on the building pads, against the south walls of the west bunker and the east command
 * [x, z, y (pad), levels]. */
export const VAL_PAD_CRATES: Array<[number, number, number, number]> = [
  [-58, 18.8, 4.4, 2],
  [-76, 18.8, 4.4, 1],
  [68, 18.4, 3.6, 2],
  [56, 18.4, 3.6, 1],
];

/** South-east: checkpoint. Guard hut, sandbag posts [x0, x1, z0, z1], parked trucks [cx, cz, alongX]. */
export const VAL_CHECKPOINT_SE = {
  hut: { x0: 94, x1: 98, z0: 36, z1: 40 },
  sandbags: [
    [86, 92, 72, 73],
    [86, 87, 73, 78],
    [62, 68, 88, 89],
    [102, 108, 50, 51],
  ] as Array<[number, number, number, number]>,
  trucks: [
    [100, 62, 0],
    [72, 102, 1],
    [58, 70, 0],
  ] as Array<[number, number, number]>,
};
/** Foxhunt extraction (south-east) — kept clear. */
export const VAL_FOX_EXTRACT = { x: 76, z: 56, clear: 10 };

/** Boulders on the ravine floor [offset from the centre line, z]: cover in the long trench. */
export const VAL_RAVINE_BOULDERS: Array<[number, number]> = [
  [-3, -84],
  [3, -72],
  [-3, -44],
  [3, 66],
  [-3, 76],
];

/**
 * Boulders (5 × 2.5 × 3.2 m) placed offline (greedily, at least 8 m apart so they stay scattered) to
 * cut the remaining long ground-level sightlines to 150 m (the valley is a wide, open map): [x0, z0, 1 = long side along x / 0 = along z]. Kept clear of spawns, waypoints, ramps
 * and walkways.
 */
export const VAL_BOULDERS: Array<[number, number, number]> = [
  [42, 30, 0],
  [30, 22, 0],
  [84, -28, 1],
  [-14, 22, 0],
  [-26, 22, 0],
  [-42, 22, 0],
  [-24, -38, 0],
  [24, 38, 1],
  [46, 50, 0],
  [24, 64, 1],
  [24, -32, 0],
  [8, -32, 0],
  [-46, -32, 0],
  [70, 26, 0],
  [-20, 38, 0],
  [44, -54, 0],
  [24, 88, 0],
  [24, 10, 1],
  [-48, -64, 0],
  [-44, 42, 0],
  [24, 102, 1],
  [-50, -80, 0],
  [36, 80, 1],
  [36, -40, 1],
  [38, 92, 0],
  [106, 18, 1],
  [10, 96, 0],
  [-14, 96, 0],
  [-26, 96, 0],
  [-42, 96, 0],
  [-54, 22, 0],
  [30, -10, 1],
  [-114, 2, 1],
  [-56, 54, 0],
  [-60, -52, 0],
  [110, -8, 1],
  [-54, 96, 0],
  [-36, -80, 0],
  [-118, -12, 1],
  [-24, -84, 0],
  [-42, -98, 0],
  [-18, -98, 0],
  [-62, -74, 0],
  [56, -44, 0],
  [40, 4, 1],
  [-54, -98, 0],
  [62, 62, 0],
  [-74, -74, 0],
  [20, -50, 1],
  [58, 46, 0],
  [-72, -88, 0],
  [-68, 34, 1],
  [86, 16, 0],
  [8, -50, 0],
  [-74, -42, 1],
  [96, -16, 1],
  [112, 4, 1],
  [50, 70, 0],
  [-74, -54, 1],
  [-92, -74, 0],
  // second pass (lines that see over a nearer blocker from higher ground)
  [20, 16, 0],
  [-32, 16, 0],
  [-50, 46, 0],
  [14, -32, 0],
  [20, 70, 1],
  [36, 18, 0],
  [-32, -30, 0],
  [44, -32, 0],
  [-16, 14, 0],
  [-46, 16, 1],
  [28, -50, 1],
  [30, -38, 0],
  [32, 32, 0],
  [38, 52, 0],
  [-12, 32, 0],
  [52, 52, 0],
  [48, 32, 0],
  [56, -36, 1],
  [-52, -30, 0],
  [64, 48, 0],
  [-62, 26, 1],
  [74, -30, 0],
  // hand-placed
  [60, 56.5, 1],
  [-58, 56.5, 1],
];
