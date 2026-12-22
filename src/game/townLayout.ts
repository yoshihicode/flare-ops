/**
 * 田園 (town) review additions — numbers shared by maps/town.ts (dressTown) and the tests. The original
 * layout (buildings, canal, bridges, square, spawns, objectives, terrain) is unchanged.
 */

/** Enterable buildings as built by addTownBuilding: [name, cx, cz, w, d, floors]. */
export const TOWN_BUILDINGS: Array<[string, number, number, number, number, 1 | 2 | 3]> = [
  ['town hall', 0, -56, 26, 18, 3],
  ['mill', -32, -24, 18, 20, 3],
  ['fire station', 68, -19, 16, 18, 3],
  ['general store', -24, 18, 16, 14, 2],
  ['inn', 24, -22, 18, 16, 2],
  ['clinic', 24, 20, 15, 15, 2],
  ['SW farmhouse', -58, 22, 14, 14, 2],
  ['NW farmhouse', -62, -22, 14, 14, 1],
  ['SW house', -24, 46, 14, 12, 2],
  ['SE house', 24, 48, 14, 12, 1],
  ['E riverside house', 68, 22, 14, 14, 2],
  ['orchard house', -56, -54, 13, 12, 1],
  ['canal house', 26, -52, 13, 12, 2],
];
/** Floor tops (1F / 2F / 3F) and storey height. */
export const TOWN_FLOOR_Y = [0.16, 3.71, 7.26];
export const TOWN_STOREY = 3.55;

/** North-east: plastic greenhouse tunnels [cx, cz] (5 × 16 m along z, 3 m high, open ends). */
export const TOWN_GREENHOUSES: Array<[number, number]> = [
  [86, -62],
  [94, -62],
  [102, -62],
  [86, -84],
  [94, -84],
];

/** South: shrine at the end of the north–south street (torii, approach, hall on a plinth, lanterns, cedars). */
export const TOWN_SHRINE = { x: 0, toriiZ: 88, hall: { x0: -5, x1: 5, z0: 98, z1: 106 }, cedars: [[-9, 96], [9, 96], [-11, 108], [11, 108]] as Array<[number, number]> };

/** West end of the east–west street: rice warehouse (door facing the street). */
export const TOWN_WAREHOUSE_W = { x0: -106, x1: -92, z0: -9, z1: 9, h: 5.0 };

/** South-east: equipment shed (roof on posts), fire lookout tower, farm machines. */
export const TOWN_FARMYARD_SE = {
  shed: { x0: 82, x1: 96, z0: 62, z1: 70, h: 3.6 },
  tower: { x: 102, z: 46 },
  tractor: { x: 78, z: 80 },
};

/** North-west: farm shed (closed, door south) and a stack of straw bales. */
export const TOWN_SHED_NW = { x0: -96, x1: -86, z0: -82, z1: -74 };

/** Vending machine pairs by the shop doors [x0, z0, 1 = side by side along x / 0 = along z]. */
export const TOWN_VENDING: Array<[number, number, number]> = [
  [-20, 26.6, 1],
  [28, -31.4, 1],
  [28.4, 28.4, 1],
  [-8.6, 50, 0],
];

/** Parked vehicles [cx, cz, 1 = along x / 0 = along z, kind 0 = kei truck, 1 = van]. */
export const TOWN_VEHICLES: Array<[number, number, number, number]> = [
  [-80, -4.2, 1, 1],
  [-26, 4.2, 1, 0],
  [30, -4.2, 1, 1],
  [66, 4.2, 1, 0],
  [4.2, -26, 0, 0],
  [-4.2, 22, 0, 1],
  [-4.2, -88, 0, 1],
  [-80, 30, 1, 0],
  [88, -40, 0, 0],
];

/**
 * Field-edge lines (12 × 1 m) placed offline (greedily, at least 10 m apart) to cut the long ground-level
 * sightlines to 150 m: rice drying racks (稲架掛け, timber frame hung with straw, 2.6 m) out in the
 * fields, clipped garden hedges (生垣, 2.1 m) inside the town basin. [x0, z0, 1 = along x / 0 = along z].
 */
export const TOWN_RACKS: Array<[number, number, number]> = [
  [-12, -96, 0],
  [0, -106, 0],
  [12, 84, 0],
  [100, -4, 1],
  [100, 8, 1],
  [100, -16, 1],
  [100, 20, 1],
  [100, -28, 1],
  [14, 106, 0],
  [92, -40, 1],
  [-26, 56, 0],
  [106, 32, 1],
  [-14, 88, 0],
  [-12, -44, 0],
  [16, -76, 0],
  [106, -62, 1], // hand-placed
  // field rows (racks standing in parallel rows after the harvest) and lot hedges in town
  [-104, 44, 1],
  [-104, 52, 1],
  [-104, 60, 1],
  [-104, -40, 1],
  [-104, -48, 1],
  [60, 92, 1],
  [60, 100, 1],
  [-46, 40, 1],
  [36, 36, 0],
  [-46, -40, 0],
  [12, -40, 0],
];
