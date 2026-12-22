/**
 * 砂漠の村 (village): layout shared by the map builder, the minimap and the tests.
 * 200 m square (x east, z south). A main street runs west–east (spawn A in the west, B in the east),
 * a cross street north–south. Adobe houses with flat roofs in four blocks, a mosque with a minaret
 * (balcony at 12.5 m) in the north-east block, a market square in the south-west, a dry riverbed
 * (wadi) across the south, a palm grove beyond it, and a rocky hill on the north edge.
 */
import type { Rect } from './metropolisLayout';

export const VIL_HALF = 100;
/** Main street (west–east) and cross street (north–south). */
export const VIL_MAIN_STREET = { z0: -4, z1: 4 };
export const VIL_CROSS_STREET = { x0: -4, x1: 4, z0: -58, z1: 50 };

export type Side = 'n' | 's' | 'e' | 'w';
export interface VilDoor {
  side: Side;
  /** Along the wall (x for n/s walls, z for e/w walls). */
  a: number;
  b: number;
}
export interface VilHouse extends Rect {
  id: string;
  storeys: 1 | 2;
  doors: VilDoor[];
  /** One-storey houses on a roof route have a walkable roof (others are flat but out of reach). */
  ruined?: boolean;
}

const H = (id: string, x0: number, x1: number, z0: number, z1: number, storeys: 1 | 2, doors: VilDoor[], ruined = false): VilHouse => ({
  id,
  x0,
  x1,
  z0,
  z1,
  storeys,
  doors,
  ruined,
});
const d = (side: Side, a: number, b: number): VilDoor => ({ side, a, b });

/** Storey height (m) and parapet height on roofs. */
export const VIL_STOREY = 3.2;
export const VIL_PARAPET = 0.7;

export const VIL_HOUSES: VilHouse[] = [
  // north-west block
  H('nw1', -58, -46, -52, -40, 1, [d('s', -54, -52.8), d('e', -47, -45.8)]),
  H('nw2', -43, -31, -52, -42, 2, [d('s', -38, -36.8), d('w', -46, -44.8)]),
  H('nw3', -28, -16, -50, -38, 1, [d('s', -23, -21.8), d('n', -20, -18.8)]),
  H('nw4', -13, -6, -48, -36, 1, [d('e', -42, -40.8), d('s', -10, -8.8)]),
  H('nw5', -58, -48, -34, -22, 1, [d('e', -29, -27.8), d('n', -54, -52.8)]),
  H('nw6', -45, -33, -36, -24, 1, [d('w', -30, -28.8), d('s', -38, -36.8)]),
  H('nw7', -30, -18, -34, -22, 2, [d('n', -26, -24.8), d('e', -26, -24.8)]),
  H('nw8', -15, -6, -30, -10, 1, [d('e', -22, -20.8), d('e', -15, -13.8), d('w', -26, -24.8)]),
  H('nw9', -58, -44, -18, -8, 1, [d('s', -53, -51.8), d('n', -50, -48.8)]),
  H('nw10', -40, -24, -18, -8, 1, [d('s', -33, -31.8), d('e', -14, -12.8)]),
  // north-east block (mosque in the middle)
  H('ne1', 6, 12, -54, -40, 1, [d('e', -48, -46.8), d('s', 8.4, 9.6)]),
  H('ne2', 45, 58, -54, -42, 1, [d('w', -48, -46.8), d('s', 50, 51.2)]),
  H('ne3', 45, 58, -38, -26, 2, [d('w', -33, -31.8), d('s', 52, 53.2)]),
  H('ne4', 6, 18, -22, -8, 1, [d('s', 10, 11.2), d('w', -16, -14.8)]),
  H('ne5', 22, 34, -21, -8, 1, [d('s', 27, 28.2), d('n', 30, 31.2)]),
  H('ne6', 38, 50, -20, -8, 1, [d('s', 43, 44.2), d('w', -16, -14.8)]),
  H('ne7', 53, 62, -20, -8, 1, [d('s', 56, 57.2), d('w', -12, -10.8)], true),
  // south-west block (market square in the middle)
  H('sw1', -60, -48, 8, 20, 1, [d('n', -55, -53.8), d('e', 13, 14.2)]),
  H('sw2', -60, -48, 24, 36, 2, [d('e', 28, 29.2), d('n', -52, -50.8)]),
  H('sw3', -60, -46, 39, 47, 1, [d('n', -53, -51.8), d('e', 42, 43.2)]),
  H('sw4', -42, -30, 38, 47, 1, [d('n', -37, -35.8), d('w', 42, 43.2)]),
  H('sw5', -26, -14, 38, 47, 1, [d('n', -21, -19.8), d('e', 42, 43.2)]),
  H('sw6', -12, -6, 8, 19, 1, [d('e', 12, 13.2), d('w', 14, 15.2)]),
  H('sw7', -12, -6, 23, 34, 1, [d('e', 27, 28.2), d('w', 29, 30.2)]),
  // south-east block
  H('se1', 6, 18, 8, 20, 1, [d('n', 10, 11.2), d('w', 14, 15.2)]),
  H('se2', 22, 34, 8, 20, 2, [d('n', 27, 28.2), d('s', 30, 31.2)]),
  H('se3', 38, 50, 8, 20, 1, [d('n', 42, 43.2), d('w', 12, 13.2)]),
  H('se4', 53, 62, 8, 22, 1, [d('n', 56, 57.2), d('w', 16, 17.2)]),
  H('se5', 38, 50, 24, 36, 1, [d('w', 28, 29.2), d('s', 44, 45.2)]),
  H('se6', 6, 18, 24, 36, 1, [d('n', 10, 11.2), d('e', 30, 31.2)]),
  H('se7', 22, 34, 24, 36, 1, [d('w', 30, 31.2), d('s', 26, 27.2)]),
  H('se8', 6, 30, 40, 47, 1, [d('n', 12, 13.2), d('n', 24, 25.2)]),
  H('se9', 36, 60, 40, 47, 1, [d('n', 42, 43.2), d('w', 43, 44.2)], true),
];

/**
 * Roof routes: houses whose roofs you can walk on, reached by one outside stair each and joined by
 * plank bridges over the alleys. Every other roof is out of reach.
 */
export const VIL_ROOF_ROUTES: Array<{ id: string; houses: string[]; stair: { house: string; x0: number; x1: number; z0: number; z1: number; axis: 'x' | 'z'; highAt: 'min' | 'max' }; bridges: Rect[] }> = [
  {
    id: 'north',
    houses: ['nw5', 'nw6', 'nw9', 'nw10'],
    // along the west wall of nw9, rising northward
    stair: { house: 'nw9', x0: -59.8, x1: -58.2, z0: -16, z1: -9, axis: 'z', highAt: 'min' },
    bridges: [
      { x0: -54, x1: -52.8, z0: -22.2, z1: -17.8 }, // nw5 → nw9
      { x0: -48.2, x1: -44.8, z0: -30, z1: -28.8 }, // nw5 → nw6
      { x0: -44.2, x1: -39.8, z0: -14, z1: -12.8 }, // nw9 → nw10
    ],
  },
  {
    id: 'south',
    houses: ['se3', 'se4', 'se5'],
    // along the east wall of se5, rising southward
    stair: { house: 'se5', x0: 50.2, x1: 51.8, z0: 26, z1: 33, axis: 'z', highAt: 'max' },
    bridges: [
      { x0: 43, x1: 44.2, z0: 19.8, z1: 24.2 }, // se3 → se5
      { x0: 49.8, x1: 53.2, z0: 14, z1: 15.2 }, // se3 → se4
    ],
  },
];

/** Mosque: courtyard walls with two gates, prayer hall with a dome, minaret with a balcony. */
export const VIL_MOSQUE = {
  court: { x0: 14, x1: 42, z0: -54, z1: -26 },
  wallH: 2.6,
  gates: { south: { a: 26, b: 30 }, west: { a: -40, b: -37 } },
  hall: { x0: 16, x1: 36, z0: -53.6, z1: -43 },
  hallH: 5.0,
  dome: { x: 26, z: -48.3, r: 4.2 },
  /** Minaret stair core: 4.4 wide (x), 9.6 long (z); levels every 2.5 m, balcony at the top level. */
  minaret: { x0: 36.6, z0: -38.6, levels: [0, 2.5, 5, 7.5, 10, 12.5], top: 16.5, balconyW: 1.3 },
};

/** Market square: open ground with stalls (awnings block sight only). */
export const VIL_MARKET: Rect = { x0: -44, x1: -16, z0: 10, z1: 34 };
export const VIL_STALLS: Rect[] = [
  { x0: -42, x1: -38, z0: 13, z1: 15.5 },
  { x0: -34, x1: -30, z0: 13, z1: 15.5 },
  { x0: -26, x1: -22, z0: 13, z1: 15.5 },
  { x0: -42, x1: -38, z0: 28.5, z1: 31 },
  { x0: -34, x1: -30, z0: 28.5, z1: 31 },
  { x0: -26, x1: -22, z0: 28.5, z1: 31 },
  { x0: -36, x1: -33, z0: 20.5, z1: 23.5 },
];
/** Well in the market (cover) and a water tower beside the east road. */
export const VIL_WELL = { x: -24, z: 22, r: 1.4 };

/** Wadi (dry riverbed) across the south: centre line meanders around z = 58. */
export const VIL_WADI = { zc: 58, amp: 3, freq: 0.045, bedHalf: 3, bankHalf: 7.5, depth: -2.6 };
export const vilWadiCentre = (x: number) => VIL_WADI.zc + VIL_WADI.amp * Math.sin(x * VIL_WADI.freq);
/** Stone bridge carrying the cross street over the wadi. */
export const VIL_BRIDGE = { x0: -3, x1: 3, deck: 0.4 };

/** Palm grove beyond the wadi with low mud field walls. */
export const VIL_GROVE: Rect = { x0: -58, x1: 58, z0: 68, z1: 96 };
export const VIL_PUMPHOUSE: Rect = { x0: 18, x1: 26, z0: 76, z1: 82 };

/** Rocky hill on the north edge (elliptical), with a ruined watch post on top. */
export const VIL_HILL = { x: 0, z: -84, rx: 46, rz: 24, h: 12 };
export const VIL_POST: Rect = { x0: -5, x1: 5, z0: -89, z1: -81 };

function smooth(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Ground height of the village map. */
export function villageGroundHeight(x: number, z: number): number {
  let h = 0;
  // rocky hill
  const hx = (x - VIL_HILL.x) / VIL_HILL.rx;
  const hz = (z - VIL_HILL.z) / VIL_HILL.rz;
  const t = Math.hypot(hx, hz);
  if (t < 1.2) {
    const k = Math.max(0, 1 - t * t);
    const bumps = Math.sin(x * 0.31) * Math.cos(z * 0.27) * 0.6 + Math.sin(x * 0.11 + z * 0.17) * 0.5;
    h = Math.max(h, VIL_HILL.h * Math.pow(k, 1.3) + bumps * k);
  }
  // wadi
  const dz = Math.abs(z - vilWadiCentre(x));
  if (dz < VIL_WADI.bankHalf) {
    h = Math.min(h, VIL_WADI.depth * (1 - smooth(VIL_WADI.bedHalf, VIL_WADI.bankHalf, dz)));
  }
  // dunes beyond the edge of the map (visual)
  const edge = Math.max(Math.abs(x), Math.abs(z));
  if (edge > VIL_HALF) {
    h += 9 * smooth(VIL_HALF, VIL_HALF + 28, edge) * (0.75 + 0.25 * Math.sin(x * 0.05 + z * 0.07));
    // meet the flat far desert (y = 6) at the edge of the terrain mesh without a step
    const k = smooth(VIL_HALF + 24, VIL_HALF + 34, edge);
    h = h * (1 - k) + 6 * k;
  }
  return h;
}

/** Palms in the grove and a few in the village (positions only). */
export function villagePalms(): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let x = -52; x <= 52; x += 9) {
    for (let z = 72; z <= 92; z += 8) {
      const jx = Math.sin(x * 1.7 + z) * 1.8;
      const jz = Math.cos(x * 0.9 - z * 1.3) * 1.6;
      const px = x + jx;
      const pz = z + jz;
      if (px > VIL_PUMPHOUSE.x0 - 2 && px < VIL_PUMPHOUSE.x1 + 2 && pz > VIL_PUMPHOUSE.z0 - 2 && pz < VIL_PUMPHOUSE.z1 + 2) continue;
      out.push({ x: px, z: pz });
    }
  }
  out.push({ x: -30, z: 6.5 }, { x: 20, z: -6.5 }, { x: -20, z: 36.5 }, { x: 36, z: 6.5 }, { x: -64, z: -6 }, { x: 64, z: 6 });
  return out;
}
