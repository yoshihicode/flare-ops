/**
 * 化学プラント (plant) layout numbers, shared by the map builder (maps/plant.ts), the minimap and the
 * tests. 180 m square, x east / z south. Spawn A at the west gate, B at the east workshop.
 *
 *   north : tank farm (6 storage tanks in a bund) with the flare stack in the NE corner
 *   middle: main pipe rack (east–west) with a walkable catwalk on top, the distillation tower with its
 *           scaffold platforms (15 m), heat exchangers, LPG spheres in the west
 *   south : control building (2 floors + roof) in the SW, drainage channel, truck yard with a loading
 *           gantry and a warehouse in the SE
 */
import type { Rect } from './metropolisLayout';

export const PLANT_HALF = 90;
export const PLANT_FENCE_H = 2.6;

export interface PlantTank {
  id: string;
  x: number;
  z: number;
  r: number;
  h: number;
}

/** Storage tanks of the tank farm. */
export const PLANT_TANKS: PlantTank[] = [
  { id: 'T1', x: -30, z: -72, r: 7, h: 11 },
  { id: 'T2', x: 0, z: -72, r: 7.5, h: 12 },
  { id: 'T3', x: 30, z: -72, r: 7, h: 11 },
  { id: 'T4', x: -30, z: -52, r: 6, h: 9 },
  { id: 'T5', x: 0, z: -52, r: 6.5, h: 10 },
  { id: 'T6', x: 30, z: -52, r: 6, h: 9 },
];
/** Bund (dike) around the tank farm: low wall with gaps. */
export const PLANT_BUND: Rect & { h: number; gapsX: number[]; gapsZ: number[] } = {
  x0: -44,
  x1: 44,
  z0: -84,
  z1: -42,
  h: 1.2,
  // gap centres on the south wall (x) and the west / east walls (z)
  gapsX: [-15, 15],
  gapsZ: [-62],
};

/** Main pipe rack east–west; catwalk on the south edge of the top tier. */
export const PLANT_RACK = {
  x0: -84,
  x1: 56,
  z0: -37,
  z1: -31,
  tier1: 4.0,
  tier2: 6.0,
  bay: 6.5,
  catwalk: { x0: -42, x1: 40, z0: -32.8, z1: -31.0 },
};
/** Secondary rack north–south toward the process area (pipes only). */
export const PLANT_RACK2 = { x0: 3, x1: 8, z0: -31, z1: 5, tier1: 4.5, bay: 6 };

/** Distillation column and its scaffold. Stair core on the west side of the platform. */
export const PLANT_TOWER = {
  cx: 24,
  cz: -8,
  r: 2.4,
  h: 22,
  platform: { x0: 18, x1: 30, z0: -14, z1: -2 },
  levels: [0, 3.75, 7.5, 11.25, 15],
  coreRun: 7.2,
};
/** Smaller second column beside the main one (no access). */
export const PLANT_COLUMN2 = { cx: 36, cz: -22, r: 1.6, h: 14 };

/** LPG spheres on legs in the west. */
export const PLANT_SPHERES = [
  { x: -68, z: -14, r: 5, cy: 7 },
  { x: -52, z: -14, r: 5, cy: 7 },
];

/** Control building: 2 floors + roof, stair core inside on the east wall. */
export const PLANT_CONTROL = { x0: -54, x1: -30, z0: 22, z1: 40, floors: [0, 3.6], roof: 7.2 };

/** Drainage channel east–west (sunken, open-air), crossed by grating bridges. */
export const PLANT_CHANNEL = { x0: -86, x1: 12, zc: 12, bedHalf: 1.5, bankHalf: 3.0, depth: -1.6, rampLen: 8 };
export const PLANT_CHANNEL_BRIDGES = [-64, -38, -14];

/** Truck yard: loading gantry (canopy + walkway) and warehouse. */
export const PLANT_GANTRY = { x0: 24, x1: 46, z0: 40, z1: 50, canopy: 6.5, walkway: 4.0 };
export const PLANT_WAREHOUSE = { x0: 52, x1: 82, z0: 54, z1: 82, h: 8, mezz: 3.6 };
/** Maintenance workshop by the east gate (one storey). */
export const PLANT_WORKSHOP = { x0: 60, x1: 82, z0: -40, z1: -20, h: 5 };
/** Gatehouse at the west gate. */
export const PLANT_GATEHOUSE = { x0: -82, x1: -74, z0: 16, z1: 22, h: 3.2 };

/** Flare stack in the NE corner. */
export const PLANT_FLARE = { x: 78, z: -78, h: 32 };

/** Ground: flat concrete, the drainage channel is the only dip. */
export function plantGroundHeight(x: number, z: number): number {
  const C = PLANT_CHANNEL;
  if (x < C.x0 - 1 || x > C.x1 + 1) return 0;
  const dz = Math.abs(z - C.zc);
  if (dz >= C.bankHalf) return 0;
  // depth across the channel
  let d = C.depth;
  if (dz > C.bedHalf) d = C.depth * (1 - (dz - C.bedHalf) / (C.bankHalf - C.bedHalf));
  // ramps up at both ends
  const endK = Math.min(1, Math.max(0, (x - C.x0) / C.rampLen), Math.max(0, (C.x1 - x) / C.rampLen));
  return d * endK;
}
