/**
 * 要塞 (citadel) review additions — numbers shared by maps/citadel.ts (dressCitadel), the minimap and
 * the tests. The original layout (sunken plaza, north/south citadels, skybridge, flank catwalks,
 * bastions, spawns, objectives, terrain) is unchanged; these fill the empty desert around it with
 * features that give cover and break the long ground-level sightlines.
 */

/** North-west: ruined old town. Houses [cx, cz, w (x), d (z), variant 0..3] — broken walls, no roofs. */
export const CIT_RUINS_NW: Array<[number, number, number, number, number]> = [
  [-58, -72, 9, 8, 0],
  [-76, -63, 10, 8, 1],
  [-95, -56, 9, 9, 2],
  [-112, -42, 8, 9, 3],
  [-66, -92, 10, 8, 2],
  [-86, -82, 9, 8, 3],
  [-104, -71, 8, 9, 0],
  [-76, -100, 9, 8, 1],
  [-57, -114, 10, 8, 3],
];

/** North-east: army camp. Tents [cx, cz, 1 = ridge along x / 0 = along z] (8 × 5 m). */
export const CIT_CAMP_NE = {
  tents: [
    [58, -68, 1],
    [58, -78, 1],
    [90, -62, 0],
    [100, -62, 0],
    [80, -88, 1],
    [62, -98, 1],
    [100, -84, 0],
  ] as Array<[number, number, number]>,
  /** HESCO barrier runs [x0, x1, z0, z1] (2.2 m tall) */
  hesco: [
    [48, 54, -90, -88.8],
    [70, 71.2, -76, -66],
    [86, 96, -74, -72.8],
    [72, 82, -108, -106.8],
  ] as Array<[number, number, number, number]>,
  /** water tanks / generators [x, z, kind 0 = tank, 1 = generator] */
  kit: [
    [76, -98, 0],
    [110, -70, 0],
    [68, -84, 1],
    [90, -94, 1],
  ] as Array<[number, number, number]>,
};
/** Helipad (extraction) in the camp — kept clear. */
export const CIT_HELIPAD = { x: 74, z: -48, clear: 12 };

/** South-west: supply depot. Container stacks [x0, z0, 1 = along x / 0 = along z, levels]. */
export const CIT_DEPOT_SW = {
  stacks: [
    [-64, 64, 1, 2],
    [-64, 72, 1, 1],
    [-92, 60, 0, 2],
    [-98, 60, 0, 1],
    [-82, 84, 1, 2],
    [-62, 98, 1, 1],
    [-100, 80, 0, 2],
  ] as Array<[number, number, number, number]>,
  /** crate stacks [x, z, levels] (1.2 m crates, 2 × 2) */
  crates: [
    [-56, 84, 2],
    [-72, 96, 1],
    [-108, 56, 2],
    [-84, 100, 1],
  ] as Array<[number, number, number]>,
  /** low fuel bladders [x0, x1, z0, z1] (1.0 m) */
  bladders: [
    [-78, -71, 64, 68],
    [-112, -106, 66, 72],
  ] as Array<[number, number, number, number]>,
};
/** Extraction start in the depot — kept clear. */
export const CIT_EXTRACT_START = { x: -74, z: 48, clear: 12 };

/** South-east: motor pool. Carport (roof on posts) and parked trucks [cx, cz, 1 = along x / 0 = along z]. */
export const CIT_MOTOR_SE = {
  carport: { x0: 68, x1: 92, z0: 56, z1: 66, h: 4.2 },
  trucks: [
    [73, 61, 0],
    [80, 61, 0],
    [87, 61, 0],
    [60, 80, 1],
    [98, 46, 0],
    [84, 92, 1],
    [64, 102, 1],
  ] as Array<[number, number, number]>,
  /** sandbag revetments [x0, x1, z0, z1] (1.1 m) */
  sandbags: [
    [55, 66, 74, 75],
    [94, 102, 40, 41],
    [78, 90, 97, 98],
    [104, 105, 64, 74],
  ] as Array<[number, number, number, number]>,
};

/** Rock outcrops beyond the bastions and behind the citadels [cx, cz, scale]. */
export const CIT_ROCKS: Array<[number, number, number]> = [
  [104, -12, 1],
  [112, 16, 1.2],
  [98, 32, 0.8],
  [-106, 10, 1.1],
  [-112, -18, 1],
  [-98, -30, 0.8],
  [24, -96, 1],
  [-28, -104, 1.1],
  [12, -122, 0.8],
  [-22, 100, 1],
  [30, 106, 1.1],
  [-6, 124, 0.8],
];

/** Sunken plaza (−3.2 m): sandbag nests, jersey barriers, crate stacks. */
export const CIT_PLAZA = {
  /** U-shaped sandbag nests [cx, cz, open side: 1 = +z / -1 = −z] */
  nests: [
    [-6, -14, 1],
    [6, 14, -1],
  ] as Array<[number, number, number]>,
  /** jersey barriers [x0, x1, z0, z1] (1.0 m) */
  barriers: [
    [-22, -18, 17.6, 18.4],
    [18, 22, -18.4, -17.6],
    [-11, -7, 9.6, 10.4],
    [7, 11, -10.4, -9.6],
  ] as Array<[number, number, number, number]>,
  crates: [
    [-23, -22, 2],
    [23, 22, 2],
  ] as Array<[number, number, number]>,
};

/**
 * Flank catwalks (x = ±40, deck 4.2 m, rails at ±2.45): steel shield panels in chicane pairs at
 * z = ±(16, 22) — each covers one side of the deck (2.6 m of 4.4 m) so the 112 m deck has no
 * straight line along it but a 1.8 m passage stays open on alternating sides.
 */
export const CIT_CATWALK_SHIELDS = { deckY: 4.2, inner: 2.2, cover: 2.6, h: 1.9, pairs: [-22, 16] as number[] };

/**
 * Concrete blast walls (T-walls, 6 × 1 × 3.2 m) placed offline (greedily) to cut the remaining long
 * ground-level sightlines: [x0, z0, 1 = long side along x / 0 = along z]. Kept clear of spawns,
 * waypoints, ramps and walkways.
 */
export const CIT_BLAST_WALLS: Array<[number, number, number]> = [
  [-46, 36, 0],
  [80, 16, 1],
  [46, -54, 0],
  [46, 48, 0],
  [50, -54, 0],
  [50, 48, 0],
  [-54, -20, 1],
  [46, -42, 0],
  [-50, 40, 0],
  [-88, 0, 1],
  [48, 20, 1],
  [56, 16, 1],
  [-98, 0, 1],
  [-2, -86, 0],
  [-22, 74, 0],
  [54, -52, 0],
  [6, 84, 0],
  [-84, -18, 1],
  [54, 48, 0],
  [52, 24, 1],
  [10, 80, 0],
  [36, -60, 1],
  [34, 60, 1],
  [-54, -52, 0],
  [-54, 46, 0],
  [-40, -60, 1],
  [-30, 88, 0],
  [-58, 30, 1],
  [-40, 60, 1],
  [-50, -60, 1],
  [-122, 0, 1],
  [116, 0, 1],
  [44, 60, 1],
  [-44, -64, 1],
  [40, -64, 1],
  [-58, -56, 0],
  [-46, 64, 1],
  [-34, 92, 0],
  [48, 74, 0],
  [-92, -36, 1],
  [-54, 56, 1],
  [-94, -40, 1],
  [-20, -112, 0],
  [-58, 50, 0],
  [-66, -48, 0],
  [-126, -4, 1],
  [-22, 110, 0],
  [86, 10, 1],
  [-18, 114, 0],
  [32, -68, 1],
  [30, -46, 0],
  [82, -42, 1],
  [90, 16, 1],
  [48, 34, 0],
  [-26, 76, 0],
  [76, -18, 1],
  [-64, 42, 0],
  [-20, -90, 0],
  [-62, -64, 0],
  [-46, -42, 0],
  [38, 72, 1],
  [-16, -116, 0],
  [-94, -48, 1],
  [-94, -44, 1],
  [-22, -80, 0],
  [-44, 92, 0],
  [-40, 92, 0],
  [-48, 92, 0],
  [-92, -32, 1],
  [-82, -48, 0],
  // top-up pass
  [-52, 92, 0],
  [-14, 92, 0],
  [58, 42, 0],
  [-44.8, 18, 0], // beside the flank catwalks (lines along their outer edges)
  [43.8, -24, 0],
  [30, -77, 1], // behind the north citadel
];

/**
 * Skybridge gates (v0.27.1): the 2F end of the skybridge used to open the full 8.4 m bridge width
 * into the citadel. Concrete jambs narrow it to a 3.4 m gate, and a sandbag wall on each side just
 * inside makes a defender pocket (behind the front parapet) that covers the gate lane from the side.
 * Values for the north citadel; the south one mirrors in z.
 */
export const CIT_SKY_GATE = {
  /** jambs: x from |1.7| to |4.2|, 2.3 m tall, 0.5 m deep on the 2F side of the front edge */
  jambInnerX: 1.7,
  jambOuterX: 4.2,
  jambH: 2.3,
  /** defender walls: along z at x = ±(4.9..5.5), from 1.0 to 3.8 m inside the front edge */
  wallX0: 4.9,
  wallX1: 5.5,
  wallIn0: 1.0,
  wallIn1: 3.8,
  /** the defenders' spots behind them */
  pocketX: 7.2,
  pocketIn: 2.3,
} as const;
