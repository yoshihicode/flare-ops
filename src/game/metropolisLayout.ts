/**
 * Layout of the metropolis map (大都市): a 200m × 200m city block among skyscrapers with four heights —
 * an underground station, the streets and park, the floors of five enterable buildings, and an
 * elevated expressway. Coordinates in metres, north = −Z, east = +X.
 *
 * Shared by the map builder (worldMap.ts), the minimap and the tests so they always agree.
 */

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export const METRO_HALF = 100;

/** East–west avenue (under the expressway) and north–south street, with 3m sidewalks outside them. */
export const METRO_AVENUE = { z0: -9, z1: 9 };
export const METRO_NS_STREET = { x0: -8, x1: 8 };
export const METRO_SIDEWALK = 3;

/** Elevated expressway over the avenue. */
export const METRO_HIGHWAY = { z0: -7, z1: 7, top: 7.2, thick: 0.8 };

/** Enterable buildings. Floor heights are the walking surfaces of each storey. */
export const METRO_OFFICE = { x0: -58, x1: -26, z0: -54, z1: -30, floors: [0, 3.6, 7.2, 10.8], roof: 14.4 };
export const METRO_APARTMENT = { x0: 23, x1: 67, z0: -36, z1: -24, floors: [0, 3.2, 6.4], roof: 9.6, corridor: 2 };
export const METRO_SHOPS: Rect[] = [
  { x0: 30, x1: 40, z0: -60, z1: -52 },
  { x0: 50, x1: 60, z0: -60, z1: -52 },
];
export const METRO_PARKING = { x0: -66, x1: -22, z0: 19, z1: 49, levels: [0, 3.6, 7.2, 10.8] };
export const METRO_ARCADE = { x0: 12, x1: 26, z0: 20, z1: 60, floors: [0, 4.0], roof: 8.0, passage: { z0: 38, z1: 42 } };

/** Underground station under the central intersection (floor −5.0, ceiling −1.0). */
export const METRO_SUBWAY = { x0: -30, x1: 30, z0: -24, z1: 24, floor: -5, ceil: -1 };
/** Stairs from the four corners of the intersection down to the station: top edge on the street, bottom inside. */
export const METRO_SUBWAY_STAIRS: Array<{ x0: number; x1: number; zTop: number; zBottom: number }> = [
  { x0: -20, x1: -16, zTop: -12, zBottom: -22 },
  { x0: 16, x1: 20, zTop: -12, zBottom: -22 },
  { x0: -20, x1: -16, zTop: 12, zBottom: 22 },
  { x0: 16, x1: 20, zTop: 12, zBottom: 22 },
];

/** Central park and what is in it. */
export const METRO_PARK: Rect = { x0: 28, x1: 96, z0: 18, z1: 96 };
export const METRO_MOUND = { x: 50, z: 46, r: 8, h: 2.5 };
export const METRO_POND: Rect & { depth: number } = { x0: 63, x1: 77, z0: 65, z1: 75, depth: -0.5 };
export const METRO_GAZEBO = { x: 82, z: 52, size: 6 };
export const METRO_PARK_OFFICE: Rect = { x0: 38, x1: 50, z0: 29, z1: 37 };
export const METRO_TOILET: Rect = { x0: 36, x1: 44, z0: 79.5, z1: 84.5 };

/** Links between heights. */
export const METRO_FOOTBRIDGE = { x0: -8, x1: 8, z0: 70.5, z1: 73.5, deck: 5.0 };
export const METRO_SKYBRIDGE: Rect = { x0: -42, x1: -38, z0: 7, z1: 19 }; // parking level 3 → expressway
export const METRO_CATWALK: Rect = { x0: -32, x1: -29, z0: -30, z1: -7 }; // office 3F → expressway
export const METRO_EAST_STAIRS = { x0: 58, x1: 72.4, z0: 7.2, z1: 9.0 }; // street → expressway

/** Buildings you cannot enter (facade only), with their heights. */
export const METRO_FACADES: Array<Rect & { h: number; name: string }> = [
  { x0: -92, x1: -68, z0: -78, z1: -54, h: 120, name: 'tower-nw' },
  { x0: -26, x1: -12, z0: -76, z1: -56, h: 40, name: 'hotel-nw' },
  { x0: 71, x1: 93, z0: -77, z1: -55, h: 150, name: 'tower-ne' },
  { x0: -94, x1: -70, z0: 64, z1: 88, h: 100, name: 'tower-sw' },
  { x0: -46, x1: -26, z0: 72, z1: 88, h: 30, name: 'office-sw' },
  { x0: 12, x1: 26, z0: 78, z1: 94, h: 20, name: 'small-se' },
];
/** Skyline wall along the north edge (facade only). */
export const METRO_SKYLINE: Array<Rect & { h: number }> = [
  { x0: -96, x1: -62, z0: -100, z1: -88, h: 90 },
  { x0: -56, x1: -10, z0: -100, z1: -88, h: 130 },
  { x0: 10, x1: 52, z0: -100, z1: -88, h: 110 },
  { x0: 58, x1: 96, z0: -100, z1: -88, h: 75 },
];

/** Street trees: both sidewalks of the avenue and of the north–south street, every 10m, with gaps. */
export function metroStreetTrees(): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (const x of [-95, -85, -75, -65, -55, -45, -35, -25, 25, 35, 45, 55, 65, 75, 85, 95]) {
    out.push({ x, z: -10.5 }, { x, z: 10.5 });
  }
  for (const z of [-85, -75, -65, -55, -45, -35, -25, 25, 35, 45, 55, 85, 95]) {
    out.push({ x: -9.5, z }, { x: 9.5, z });
  }
  return out;
}

export function metroGroundHeight(x: number, z: number): number {
  // Station box: the ground drops to the station floor; the street above is a slab.
  if (Math.abs(x) < 29.5 && Math.abs(z) < 23.5) return METRO_SUBWAY.floor;
  // Park mound and pond.
  const dm = Math.hypot(x - METRO_MOUND.x, z - METRO_MOUND.z);
  if (dm < METRO_MOUND.r) {
    const t = 1 - dm / METRO_MOUND.r;
    return METRO_MOUND.h * (t * t * (3 - 2 * t));
  }
  const p = METRO_POND;
  if (x > p.x0 - 1 && x < p.x1 + 1 && z > p.z0 - 1 && z < p.z1 + 1) {
    const edge = Math.min(x - (p.x0 - 1), p.x1 + 1 - x, z - (p.z0 - 1), p.z1 + 1 - z);
    return p.depth * Math.min(1, Math.max(0, edge));
  }
  return 0;
}
