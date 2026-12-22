/**
 * 港湾 (harbor) review additions — numbers shared by maps/harbor.ts (dressHarbor), the minimap and the
 * tests. The original layout (drydock, viaducts, east terminal, west warehouse, fuel terminal, spawns,
 * objectives, terrain) is unchanged; these fill the empty ring around it with port features that give
 * cover and break the long sightlines.
 */
import type { Rect } from './metropolisLayout';

export const HARBOR_SEAWALL_Y = 3.4;

/** North container yard: rows of container stacks (along x) with lanes between them. */
export const HARBOR_YARD_N = {
  rows: [-76, -90, -104, -118],
  x0: -46,
  x1: 46,
  /** blocks of two containers (13.2 m) separated by 4 m gaps */
  block: 13.2,
  gap: 4,
};

/** North-east reefer stacks (rows along z) and north-west trailer park. */
export const HARBOR_REEFER_NE = { cols: [64, 76, 88, 100], z0: -104, z1: -52 };
export const HARBOR_TRAILERS_NW = { cols: [-64, -76, -88, -100], z0: -100, z1: -54 };

/** East truck gate beyond the terminal: gate house, barriers, parked trucks. */
export const HARBOR_GATE_E: Rect & { gateX: number } = { x0: 94, x1: 132, z0: -38, z1: 38, gateX: 112 };

/** West rail sidings: three tracks along z with wagons, and a loading platform. */
export const HARBOR_RAIL_W = { tracks: [-100, -110, -120], z0: -62, z1: 62, platform: { x0: -95.5, x1: -93, z0: -40, z1: 40, h: 1.1 } };

/** South: storage sheds (south-west) and bulk piles (south-east). */
export const HARBOR_SHEDS_SW: Rect[] = [
  { x0: -104, x1: -62, z0: 46, z1: 58 },
  { x0: -100, x1: -66, z0: 70, z1: 82 },
];
export const HARBOR_PILES_SE = [
  { x: 68, z: 50, r: 9, h: 5 },
  { x: 92, z: 40, r: 7, h: 4 },
  { x: 84, z: 72, r: 10, h: 6 },
];

/** Ship-to-shore cranes straddling the north and south dock edges (legs only collide). */
export const HARBOR_CRANES = [
  { x: -30, z0: -74, z1: -66, boomTo: -30 },
  { x: 30, z0: -74, z1: -66, boomTo: -30 },
  { x: -30, z0: 64, z1: 72, boomTo: 30 },
  { x: 30, z0: 64, z1: 72, boomTo: 30 },
];

/**
 * Loose containers on the quays and in the open ring, placed (offline, greedily) to cut the long
 * ground-level sightlines: [x0, z0, 1 = long side along x / 0 = along z]. Kept clear of spawns,
 * waypoints, ramps and walkways.
 */
export const HARBOR_BLOCKERS: Array<[number, number, number]> = [
  // second greedy pass (every pair of points on a line, like the test)
  [63, -39, 0],
  [-57, 30, 0],
  [-51, -51, 0],
  [51, 24, 0],
  [-18, -72, 1],
  [90, 54, 1],
  [39, -72, 1],
  [51, -51, 0],
  [0, -72, 1],
  [84, 24, 1],
  [18, -84, 1],
  [-63, 36, 0],
  [-36, 81, 1],
  [51, 48, 0],
  [-21, 69, 1],
  [-66, -36, 0],
  [69, -36, 0],
  [12, 99, 1],
  [57, 42, 0],
  [57, -66, 0],
  [-66, -48, 0],
  [93, 48, 1],
  [-57, 42, 1],
  [-57, -57, 0],
  [-57, -30, 1],
  [-105, 27, 1],
  [-9, 75, 1],
  [63, 30, 0],
  [3, 123, 1],
  [12, 69, 0],
  [-36, -111, 1],
  [-51, 75, 1],
  [30, -99, 1],
  [36, -111, 1],
  [15, -72, 1],
  [-15, 75, 0],
  [-6, 129, 1],
  [45, -81, 1],
  [129, 18, 0],
  [-54, 51, 0],
  // hand-placed: south dock edge (between the cranes and the fuel tanks), seawall strips at the north corners
  [-53, 84, 1],
  [-47, 96, 1],
  [-45, 70, 1],
  [-39, 68, 1],
  [-18, 88, 1],
  [18, 92, 1],
  [28, 76, 1],
  [37, 74, 1],
  [43.5, 70, 1],
  [52, 57, 1],
  [52, -67, 0],
  [-54.45, -67, 0],
  [0, 90, 0],
  [-6, 96, 0],
  [0, 102, 0],
  [-3, -114, 0],
  [-117, -3, 1],
  [-6, 108, 0],
  [0, 114, 0],
  [-45, 69, 1],
  [48, 60, 1],
  [-108, -12, 1],
  [48, -75, 0],
  [18, 72, 0],
  [-51, -99, 0],
  [-48, -72, 0],
  [51, 39, 0],
  [48, -63, 1],
  [-57, 60, 1],
  [-123, -9, 1],
  [-57, -90, 0],
  [-96, -51, 1],
  [39, -105, 0],
  [69, 36, 1],
  [42, 69, 1],
  [39, -84, 0],
  [-57, -105, 0],
  [72, -45, 0],
  [24, 75, 1],
  [39, -126, 0],
  [45, -93, 0],
  [-114, 21, 1],
  [-63, 66, 1],
  [45, -120, 0],
  [90, -48, 0],
  [-6, 120, 0],
  [-57, -78, 1],
  [-42, 75, 1],
  [78, 57, 0],
  [45, -108, 1],
  [-63, -96, 0],
  [-51, -111, 0],
  [-129, 21, 1],
  [51, -90, 0],
  [-57, -117, 1],
  [57, 66, 1],
  [57, 33, 0],
  [36, 75, 1],
  [-99, -90, 1],
];

/** Extra containers on the dock floor (−5.4 m): [x0, z0, 1 = along x / 0 = along z]. */
export const HARBOR_DOCK_BOXES: Array<[number, number, number]> = [
  [-39.2, -17, 0],
  [36.8, 11, 0],
  [-17, 43, 1],
  [11, -45.45, 1],
  [29, 6, 0],
  [21, 36, 0],
  [-31.45, -6, 0],
  [-23.45, 34, 0],
];
