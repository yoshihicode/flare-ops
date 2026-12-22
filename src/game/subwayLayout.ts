/**
 * 地下鉄駅 (subway) layout numbers, shared by the map builder (maps/subway.ts), the minimap and the
 * tests. x east / z south. Three levels:
 *
 *   surface (y 0)   : plaza over the station between two roads, four exit canopies, kiosks, buses
 *   B1 (y −6)       : ticket concourse — unpaid halls at both ends (exits), fare gates, paid hall with
 *                     the four platform stairs
 *   B2 (y −12)      : two side platforms, two tracks (bed −13.2) with a stopped train on each, a pillar
 *                     row between the tracks, maintenance areas past the platform ends, and a service
 *                     corridor behind the south platform
 *
 * Spawn A at the west end of the plaza, B at the east end.
 */
import type { Rect } from './metropolisLayout';

export const SUB_HALF = 70;
export const SUB_Y = { surface: 0, b1: -6, b2: -12, bed: -13.2 };
/** Everything underground fits in this footprint; the ground inside it is the B2 floor. */
export const SUB_FOOT: Rect = { x0: -64, x1: 64, z0: -18, z1: 18 };

/** B2 bands across z. */
export const SUB_B2 = {
  x0: -58,
  x1: 58,
  platN: { z0: -14.5, z1: -5.5 },
  trackN: { z0: -5.5, z1: -0.5, c: -3 },
  pillars: { z0: -0.5, z1: 0.5, every: 8 },
  trackS: { z0: 0.5, z1: 5.5, c: 3 },
  platS: { z0: 5.5, z1: 14.5 },
  service: { z0: 14.8, z1: 17.7, doorsX: [-30, 30] },
  /** maintenance areas at platform level past the platform ends (x ±58..±63) */
  endX: 63,
};

/** Stopped trains: three 19 m cars each. */
export const SUB_TRAINS = [
  { track: 'N' as const, x0: -46, cars: 3 },
  { track: 'S' as const, x0: -14, cars: 3 },
];
export const SUB_CAR = { len: 19, gap: 1, width: 2.9, height: 2.5 };

/** B1 ticket concourse. Fare gate lines at x = ±gatesX; offices at both ends of each gate line. */
export const SUB_B1 = { x0: -46, x1: 46, z0: -14, z1: 14, gatesX: 18 };

/** Platform stairs B1 → B2 (descending along x; `top` is the x of the upper end). */
export interface SubStair extends Rect {
  top: 'x0' | 'x1';
}
export const SUB_PLAT_STAIRS: SubStair[] = [
  { x0: -14, x1: -3, z0: -11.5, z1: -9, top: 'x1' },
  { x0: 3, x1: 14, z0: -11.5, z1: -9, top: 'x0' },
  { x0: -14, x1: -3, z0: 9, z1: 11.5, top: 'x1' },
  { x0: 3, x1: 14, z0: 9, z1: 11.5, top: 'x0' },
];
/** Exit stairs B1 → surface (rising along x toward the outer end). */
export const SUB_EXITS: SubStair[] = [
  { x0: -44, x1: -33, z0: -13, z1: -10.5, top: 'x0' },
  { x0: -44, x1: -33, z0: 10.5, z1: 13, top: 'x0' },
  { x0: 33, x1: 44, z0: -13, z1: -10.5, top: 'x1' },
  { x0: 33, x1: 44, z0: 10.5, z1: 13, top: 'x1' },
];

/**
 * Emergency stairs: a switchback stair tower in each north-platform maintenance area (west and east
 * end), from the platform (−12) up to a small exit hut on the plaza. Core along z, 4.4 m wide.
 */
export const SUB_EMERGENCY = [
  { x0: -63, z0: -14.5, inner: 'east' as const },
  { x0: 58.6, z0: -14.5, inner: 'west' as const },
];
export const SUB_EMERGENCY_LEVELS = [-12, -9, -6, -3, 0];
export const SUB_EMERGENCY_RUN = 4.6;
/** Deeper landings than the default 1.6 m: room to turn round the divider at the bottom. */
export const SUB_EMERGENCY_LANDING = 1.9;
/** Footprint of an emergency stair core (width 4.4, length 2·0.3 + 2·landing + run). */
export function subEmergencyRect(e: { x0: number; z0: number }) {
  return { x0: e.x0, x1: e.x0 + 4.4, z0: e.z0, z1: e.z0 + 0.6 + 2 * SUB_EMERGENCY_LANDING + SUB_EMERGENCY_RUN };
}

/** Surface: roads north and south of the plaza; facade blocks beyond. */
export const SUB_ROADS = [
  { z0: -34, z1: -22 },
  { z0: 22, z1: 34 },
];
export const SUB_BLOCK_EDGE = 40; // facades start at |z| = 40 and |x| = 66

/**
 * Ground: track-bed level everywhere inside the footprint (platforms, the service corridor and the
 * maintenance areas are solid slabs on top, so their edges are real 1.2 m steps), street level outside.
 */
export function subwayGroundHeight(x: number, z: number): number {
  const F = SUB_FOOT;
  if (x <= F.x0 || x >= F.x1 || z <= F.z0 || z >= F.z1) return SUB_Y.surface;
  return SUB_Y.bed;
}
