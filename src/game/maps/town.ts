/**
 * 田園 (town): flat countryside town basin with the sunken east irrigation canal (−2.2 m) and its three
 * bridges, enterable 1F–3F houses and shops (town hall, mill, fire station 3F), the south square gazebo.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressTown below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { groundHeightAt } from '../worldMap';
import { resolveSurfaceMaterial } from '../materials';
import { createBuildKit } from './buildKit';
import {
  TOWN_BUILDINGS,
  TOWN_FARMYARD_SE,
  TOWN_FLOOR_Y,
  TOWN_GREENHOUSES,
  TOWN_RACKS,
  TOWN_SHED_NW,
  TOWN_SHRINE,
  TOWN_VENDING,
  TOWN_VEHICLES,
  TOWN_WAREHOUSE_W,
} from '../townLayout';
import { tx } from '../../i18n';

export type TownBuildContext = HarborBuildContext;

export function buildTown(ctx: TownBuildContext): MetroAnchors {
  const { palette, group, colliders, walkables, supplyPoints, waypoints, trackGeo, addRamp, addShippingContainer } = ctx;
  dressTown(ctx);
  // =========================================================================
  // MAP 8: RURAL TOWN — Enterable Countryside Houses, Shops, Inn,
  // 3F Town Hall & Fire Station, Irrigation Canal Bridges & Garden Walls
  // =========================================================================
  interface TBox {
    cx: number;
    cy: number;
    cz: number;
    w: number;
    h: number;
    d: number;
    mat: THREE.Material;
    rx?: number;
    ry?: number;
    rz?: number;
  }
  const tBoxes: TBox[] = [];
  const addTBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    occluder: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    options?: { collide?: boolean; walkableTop?: boolean; minSupportY?: number; rx?: number; ry?: number; rz?: number }
  ) => {
    tBoxes.push({
      cx,
      cy,
      cz,
      w,
      h,
      d,
      mat: resolveSurfaceMaterial(palette, occluder, lineMat, 'town'),
      rx: options?.rx,
      ry: options?.ry,
      rz: options?.rz,
    });
    if (options?.collide !== false) {
      colliders.push({
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minY: cy - h * 0.5,
        maxY: cy + h * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        tag: options?.walkableTop ? 'slab' : undefined,
      });
    }
    if (options?.walkableTop) {
      walkables.push({
        minX: cx - w * 0.5,
        maxX: cx + w * 0.5,
        minZ: cz - d * 0.5,
        maxZ: cz + d * 0.5,
        yStart: cy + h * 0.5,
        yEnd: cy + h * 0.5,
        minSupportY: options.minSupportY,
        slabBottomY: options.collide !== false ? cy - h * 0.5 : undefined,
      });
    }
  };

  const addTFloorSlab = (
    cx: number,
    floorY: number,
    cz: number,
    w: number,
    d: number,
    occ: THREE.Material,
    lmat: THREE.LineBasicMaterial
  ) => {
    addTBox(cx, floorY - 0.12, cz, w, 0.24, d, occ, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: floorY - 0.85,
    });
  };

  type TOpening = { s: number; e: number; kind: 'door' | 'window' };
  const T_DOOR_H = 2.55;
  const T_SILL_H = 0.92;
  const T_WIN_TOP = 2.42;
  const T_WT = 0.26;

  const addTWallX = (
    x1: number,
    x2: number,
    z: number,
    fy: number,
    wh: number,
    openings: TOpening[],
    occ: THREE.Material,
    lmat: THREE.LineBasicMaterial
  ) => {
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cur = x1;
    for (const op of sorted) {
      const os = Math.max(x1, op.s);
      const oe = Math.min(x2, op.e);
      if (os - cur > 0.12) {
        addTBox((cur + os) * 0.5, fy + wh * 0.5, z, os - cur, wh, T_WT, occ, lmat);
      }
      if (oe - os > 0.12) {
        if (op.kind === 'door') {
          if (wh > T_DOOR_H + 0.12) {
            addTBox((os + oe) * 0.5, fy + (T_DOOR_H + wh) * 0.5, z, oe - os, wh - T_DOOR_H, T_WT, occ, lmat);
          }
        } else {
          addTBox((os + oe) * 0.5, fy + T_SILL_H * 0.5, z, oe - os, T_SILL_H, T_WT, occ, lmat);
          if (wh > T_WIN_TOP + 0.12) {
            addTBox((os + oe) * 0.5, fy + (T_WIN_TOP + wh) * 0.5, z, oe - os, wh - T_WIN_TOP, T_WT, occ, lmat);
          }
        }
      }
      cur = Math.max(cur, oe);
    }
    if (x2 - cur > 0.12) {
      addTBox((cur + x2) * 0.5, fy + wh * 0.5, z, x2 - cur, wh, T_WT, occ, lmat);
    }
  };

  const addTWallZ = (
    x: number,
    z1: number,
    z2: number,
    fy: number,
    wh: number,
    openings: TOpening[],
    occ: THREE.Material,
    lmat: THREE.LineBasicMaterial
  ) => {
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cur = z1;
    for (const op of sorted) {
      const os = Math.max(z1, op.s);
      const oe = Math.min(z2, op.e);
      if (os - cur > 0.12) {
        addTBox(x, fy + wh * 0.5, (cur + os) * 0.5, T_WT, wh, os - cur, occ, lmat);
      }
      if (oe - os > 0.12) {
        if (op.kind === 'door') {
          if (wh > T_DOOR_H + 0.12) {
            addTBox(x, fy + (T_DOOR_H + wh) * 0.5, (os + oe) * 0.5, T_WT, wh - T_DOOR_H, oe - os, occ, lmat);
          }
        } else {
          addTBox(x, fy + T_SILL_H * 0.5, (os + oe) * 0.5, T_WT, T_SILL_H, oe - os, occ, lmat);
          if (wh > T_WIN_TOP + 0.12) {
            addTBox(x, fy + (T_WIN_TOP + wh) * 0.5, (os + oe) * 0.5, T_WT, wh - T_WIN_TOP, oe - os, occ, lmat);
          }
        }
      }
      cur = Math.max(cur, oe);
    }
    if (z2 - cur > 0.12) {
      addTBox(x, fy + wh * 0.5, (cur + z2) * 0.5, T_WT, wh, z2 - cur, occ, lmat);
    }
  };

  const addTTileRoof = (cx: number, roofY: number, cz: number, w: number, d: number, ridgeAxis: 'x' | 'z') => {
    addTBox(cx, roofY + 0.1, cz, w + 0.35, 0.22, d + 0.35, palette.occluderInterior, palette.lineTeal);
    const tilt = 0.38;
    const overhang = 0.85;
    const span = ridgeAxis === 'z' ? w : d;
    const len = ridgeAxis === 'z' ? d : w;
    const ridgeRise = (span * 0.5) * Math.tan(tilt);
    const slopeLen = (span * 0.5 + overhang) / Math.cos(tilt);
    const halfSpanOut = span * 0.5 + overhang;
    const midOff = halfSpanOut * 0.5;
    const midY = roofY + (ridgeRise - overhang * Math.tan(tilt)) * 0.5 + 0.18;

    if (ridgeAxis === 'z') {
      addTBox(cx + midOff, midY, cz, slopeLen, 0.22, len + overhang * 2, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rz: -tilt,
      });
      addTBox(cx - midOff, midY, cz, slopeLen, 0.22, len + overhang * 2, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rz: tilt,
      });
      addTBox(cx, roofY + ridgeRise + 0.2, cz, 0.34, 0.30, len + overhang * 2, palette.occluderDark, palette.lineSlate);
      addTBox(cx, roofY + ridgeRise * 0.45, cz - d * 0.5, w * 0.62, ridgeRise * 0.72, 0.24, palette.occluderInterior, palette.lineCyan);
      addTBox(cx, roofY + ridgeRise * 0.45, cz + d * 0.5, w * 0.62, ridgeRise * 0.72, 0.24, palette.occluderInterior, palette.lineCyan);
    } else {
      addTBox(cx, midY, cz + midOff, len + overhang * 2, 0.22, slopeLen, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rx: tilt,
      });
      addTBox(cx, midY, cz - midOff, len + overhang * 2, 0.22, slopeLen, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rx: -tilt,
      });
      addTBox(cx, roofY + ridgeRise + 0.2, cz, len + overhang * 2, 0.30, 0.34, palette.occluderDark, palette.lineSlate);
      addTBox(cx - w * 0.5, roofY + ridgeRise * 0.45, cz, 0.24, ridgeRise * 0.72, d * 0.62, palette.occluderInterior, palette.lineCyan);
      addTBox(cx + w * 0.5, roofY + ridgeRise * 0.45, cz, 0.24, ridgeRise * 0.72, d * 0.62, palette.occluderInterior, palette.lineCyan);
    }
    colliders.push({
      minX: cx - w * 0.5 - 0.25,
      maxX: cx + w * 0.5 + 0.25,
      minY: roofY + 0.1,
      maxY: roofY + ridgeRise + 0.2,
      minZ: cz - d * 0.5 - 0.25,
      maxZ: cz + d * 0.5 + 0.25,
    });
  };

  // 8A. East Irrigation Canal Bridges (Central Street Bridge + North/South Footbridges)
  for (const [bz, bw] of [[0, 10.6], [-37.5, 4.8], [37.5, 4.8]] as Array<[number, number]>) {
    const bridgeY = 0.26;
    addTFloorSlab(48.0, bridgeY, bz, 13.0, bw, palette.occluderConcrete, palette.lineBridge);
    addRamp(39.6, 41.6, bz - bw * 0.5, bz + bw * 0.5, 0, bridgeY, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(54.4, 56.4, bz - bw * 0.5, bz + bw * 0.5, bridgeY, 0, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);
    addTBox(48.0, bridgeY + 0.48, bz - bw * 0.5 + 0.16, 13.0, 0.96, 0.28, palette.occluderConcrete, palette.lineBridge);
    addTBox(48.0, bridgeY + 0.48, bz + bw * 0.5 - 0.16, 13.0, 0.96, 0.28, palette.occluderConcrete, palette.lineBridge);
  }

  // Helper for Enterable Rural Houses & Shops (1F–3F max)
  const addTownBuilding = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    floors: 1 | 2 | 3,
    ridgeAxis: 'x' | 'z',
    wallOcc: THREE.Material,
    doorDir: 'n' | 's' | 'w' | 'e' | 'ns' | 'ew' | 'all'
  ) => {
    const x0 = cx - w * 0.5;
    const x1 = cx + w * 0.5;
    const z0 = cz - d * 0.5;
    const z1 = cz + d * 0.5;
    const fy1 = 0.16;
    const fh = 3.55;

    addTFloorSlab(cx, fy1, cz, w, d, palette.occluderConcrete, palette.lineBridge);

    const hasN = doorDir === 'n' || doorDir === 'ns' || doorDir === 'all';
    const hasS = doorDir === 's' || doorDir === 'ns' || doorDir === 'all';
    const hasW = doorDir === 'w' || doorDir === 'ew' || doorDir === 'all';
    const hasE = doorDir === 'e' || doorDir === 'ew' || doorDir === 'all';

    if (hasN) addRamp(cx - 1.35, cx + 1.35, z0 - 1.2, z0 + 0.2, 0, fy1, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasS) addRamp(cx - 1.35, cx + 1.35, z1 - 0.2, z1 + 1.2, fy1, 0, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasW) addRamp(x0 - 1.2, x0 + 0.2, cz - 1.35, cz + 1.35, 0, fy1, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasE) addRamp(x1 - 0.2, x1 + 1.2, cz - 1.35, cz + 1.35, fy1, 0, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);

    const makeOpsX = (hasDoor: boolean): TOpening[] =>
      hasDoor
        ? [{ s: cx - 1.35, e: cx + 1.35, kind: 'door' }, { s: x0 + 1.4, e: cx - 2.3, kind: 'window' }, { s: cx + 2.3, e: x1 - 1.4, kind: 'window' }]
        : [{ s: x0 + 1.6, e: cx - 0.8, kind: 'window' }, { s: cx + 0.8, e: x1 - 1.6, kind: 'window' }];
    const makeOpsZ = (hasDoor: boolean): TOpening[] =>
      hasDoor
        ? [{ s: cz - 1.35, e: cz + 1.35, kind: 'door' }, { s: z0 + 1.4, e: cz - 2.3, kind: 'window' }, { s: cz + 2.3, e: z1 - 1.4, kind: 'window' }]
        : [{ s: z0 + 1.6, e: cz - 0.8, kind: 'window' }, { s: cz + 0.8, e: z1 - 1.6, kind: 'window' }];

    // 1F Exterior & Interior Partitions
    addTWallX(x0, x1, z0, fy1, fh, makeOpsX(hasN), wallOcc, palette.lineCyan);
    addTWallX(x0, x1, z1, fy1, fh, makeOpsX(hasS), wallOcc, palette.lineCyan);
    addTWallZ(x0, z0, z1, fy1, fh, makeOpsZ(hasW), wallOcc, palette.lineCyan);
    addTWallZ(x1, z0, z1, fy1, fh, makeOpsZ(hasE), wallOcc, palette.lineCyan);

    // Interior Dividing Wall + Shop/Dining Counter
    if (w >= 14) {
      addTWallZ(cx + 1.2, z0, z1, fy1, fh, [{ s: cz - 1.25, e: cz + 1.25, kind: 'door' }], palette.occluderInterior, palette.lineCyan);
    }
    addTBox(cx - w * 0.16, fy1 + 0.48, cz + d * 0.18, 2.2, 0.96, 1.0, palette.occluderDark, palette.lineSlate);

    // Corner Timber Trim Posts
    for (const px of [x0 + 0.14, x1 - 0.14]) {
      for (const pz of [z0 + 0.14, z1 - 0.14]) {
        addTBox(px, fy1 + floors * fh * 0.5, pz, 0.30, floors * fh, 0.30, palette.occluderDark, palette.lineSlate);
      }
    }

    if (floors >= 2) {
      const fy2 = fy1 + fh;
      // 1F -> 2F Stair along West wall
      const sx0 = x0 + 0.35;
      const sx1 = x0 + 2.65;
      const sz0 = cz - d * 0.28;
      const sz1 = cz + d * 0.28;
      addRamp(sx0, sx1, sz0, sz1, fy2, fy1, 'z', palette.occluderInterior, palette.lineTeal, fy1 - 0.5);

      addTFloorSlab(cx + 1.32, fy2, cz, w - 2.65, d, palette.occluderInterior, palette.lineTeal);
      addTFloorSlab((x0 + sx1) * 0.5, fy2, (z0 + sz0) * 0.5, sx1 - x0, sz0 - z0, palette.occluderInterior, palette.lineTeal);
      addTFloorSlab((x0 + sx1) * 0.5, fy2, (sz1 + z1) * 0.5, sx1 - x0, z1 - sz1, palette.occluderInterior, palette.lineTeal);
      addTBox(sx1 + 0.1, fy2 + 0.48, cz, 0.22, 0.96, sz1 - sz0, palette.occluderDark, palette.lineSlate);

      addTWallX(x0, x1, z0, fy2, fh, makeOpsX(false), wallOcc, palette.lineCyan);
      addTWallX(x0, x1, z1, fy2, fh, makeOpsX(false), wallOcc, palette.lineCyan);
      addTWallZ(x0, z0, z1, fy2, fh, makeOpsZ(false), wallOcc, palette.lineCyan);
      addTWallZ(x1, z0, z1, fy2, fh, makeOpsZ(false), wallOcc, palette.lineCyan);
      addTWallZ(cx + 1.2, z0, z1, fy2, fh, [{ s: cz - 1.2, e: cz + 1.2, kind: 'door' }], palette.occluderInterior, palette.lineCyan);

      if (floors === 3) {
        const fy3 = fy2 + fh;
        // 2F -> 3F Stair along East wall
        const ex0 = x1 - 2.65;
        const ex1 = x1 - 0.35;
        addRamp(ex0, ex1, sz0, sz1, fy2, fy3, 'z', palette.occluderInterior, palette.lineTeal, fy2 - 0.5);

        addTFloorSlab(cx - 1.32, fy3, cz, w - 2.65, d, palette.occluderInterior, palette.lineTeal);
        addTFloorSlab((ex0 + x1) * 0.5, fy3, (z0 + sz0) * 0.5, x1 - ex0, sz0 - z0, palette.occluderInterior, palette.lineTeal);
        addTFloorSlab((ex0 + x1) * 0.5, fy3, (sz1 + z1) * 0.5, x1 - ex0, z1 - sz1, palette.occluderInterior, palette.lineTeal);
        addTBox(ex0 - 0.1, fy3 + 0.48, cz, 0.22, 0.96, sz1 - sz0, palette.occluderDark, palette.lineSlate);

        const fh3 = 3.25;
        addTWallX(x0, x1, z0, fy3, fh3, makeOpsX(false), wallOcc, palette.lineCyan);
        addTWallX(x0, x1, z1, fy3, fh3, makeOpsX(false), wallOcc, palette.lineCyan);
        addTWallZ(x0, z0, z1, fy3, fh3, makeOpsZ(false), wallOcc, palette.lineCyan);
        addTWallZ(x1, z0, z1, fy3, fh3, makeOpsZ(false), wallOcc, palette.lineCyan);
        addTTileRoof(cx, fy3 + fh3, cz, w, d, ridgeAxis);
      } else {
        addTTileRoof(cx, fy2 + fh, cz, w, d, ridgeAxis);
      }
    } else {
      addTTileRoof(cx, fy1 + fh, cz, w, d, ridgeAxis);
    }
  };

  // 8B. Landmark 3-Story Rural Buildings (Tallest in town = 3F)
  // 1. Rural Town Hall & Clock House (0, -56, 26m x 18m, 3F)
  addTownBuilding(0, -56, 26, 18, 3, 'x', palette.occluderInterior, 'all');
  // 2. Old Grain Mill / Country Apartments (-32, -24, 18m x 20m, 3F)
  addTownBuilding(-32, -24, 18, 20, 3, 'z', palette.occluderConcrete, 'all');
  // 3. Riverside Fire Station & Lookout (+68, -19, 16m x 18m, 3F)
  addTownBuilding(68, -19, 16, 18, 3, 'z', palette.occluderInterior, 'all');

  // 8C. Main Street 2-Story Shops, Inn & Clinic + Detached Rural Houses (1F–2F)
  addTownBuilding(-24, 18, 16, 14, 2, 'x', palette.occluderInterior, 'all');  // Corner General Store (2F)
  addTownBuilding(24, -22, 18, 16, 2, 'z', palette.occluderConcrete, 'all'); // Wooden Countryside Inn (2F)
  addTownBuilding(24, 20, 15, 15, 2, 'x', palette.occluderInterior, 'all');  // Rural Clinic & Pharmacy (2F)
  addTownBuilding(-58, 22, 14, 14, 2, 'x', palette.occluderInterior, 'ns');  // SW Farmhouse (2F)
  addTownBuilding(-62, -22, 14, 14, 1, 'z', palette.occluderConcrete, 'ns'); // NW Farmhouse (1F)
  addTownBuilding(-24, 46, 14, 12, 2, 'x', palette.occluderInterior, 'ns');  // SW Detached House (2F)
  addTownBuilding(24, 48, 14, 12, 1, 'x', palette.occluderInterior, 'ns');   // SE Detached House (1F)
  addTownBuilding(68, 22, 14, 14, 2, 'z', palette.occluderInterior, 'ew');   // E Riverside House (2F)
  addTownBuilding(-56, -54, 13, 12, 1, 'x', palette.occluderConcrete, 'ns'); // NW Orchard House (1F)
  addTownBuilding(26, -52, 13, 12, 2, 'x', palette.occluderInterior, 'ns');  // NE Canal House (2F)

  // 8D. South Town Square Gazebo & Bus Shelter (0, +50, 10m x 8m)
  {
    const gz = 50;
    addTFloorSlab(0, 0.18, gz, 10, 8, palette.occluderConcrete, palette.lineBridge);
    addRamp(-2, 2, gz - 5.0, gz - 3.8, 0, 0.18, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(-2, 2, gz + 3.8, gz + 5.0, 0.18, 0, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    for (const px of [-4.7, 4.7]) {
      for (const pz of [gz - 3.7, gz + 3.7]) {
        addTBox(px, 0.18 + 1.55, pz, 0.34, 3.1, 0.34, palette.occluderDark, palette.lineSlate);
      }
    }
    addTBox(-2.2, 0.65, gz, 1.8, 0.9, 1.0, palette.occluderDark, palette.lineSlate);
    addTBox(2.2, 0.65, gz, 1.8, 0.9, 1.0, palette.occluderDark, palette.lineSlate);
    addTTileRoof(0, 0.18 + 3.1, gz, 10, 8, 'x');
  }

  // 8E. Low Countryside Stone Garden Walls, Farm Crates & Parked Delivery Containers
  addShippingContainer(-11.0, 36.0, 0, false, palette.lineTeal, 0);
  addShippingContainer(38.0, 10.5, Math.PI * 0.5, false, palette.lineAmber, 0);
  addShippingContainer(-48.0, -9.5, Math.PI * 0.5, false, palette.lineCyan, 0);

  for (const [wx, wz, ww, wd] of [
    [-11, -18, 0.4, 8.0],
    [11, 18, 0.4, 8.0],
    [-20, -40, 8.5, 0.4],
    [20, -38, 8.5, 0.4],
    [-46, 12, 8.0, 0.4],
    [-44, 34, 8.0, 0.4],
    [60, 0, 0.4, 7.0],
    [0, -42, 7.0, 0.4],
  ] as Array<[number, number, number, number]>) {
    addTBox(wx, 0.5, wz, ww, 1.0, wd, palette.occluderConcrete, palette.lineBridge, {
      walkableTop: true,
      minSupportY: 0.2,
    });
  }

  // Flush batched Town boxes into InstancedMesh
  const tUnitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const tByMat = new Map<THREE.Material, TBox[]>();
  const tDummy = new THREE.Object3D();
  for (const b of tBoxes) {
    let arr = tByMat.get(b.mat);
    if (!arr) {
      arr = [];
      tByMat.set(b.mat, arr);
    }
    arr.push(b);
  }
  tByMat.forEach((items, mat) => {
    const inst = new THREE.InstancedMesh(tUnitBox, mat, items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    items.forEach((b, idx) => {
      tDummy.position.set(b.cx, b.cy, b.cz);
      tDummy.rotation.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0);
      tDummy.scale.set(b.w, b.h, b.d);
      tDummy.updateMatrix();
      inst.setMatrixAt(idx, tDummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  supplyPoints.push(
    { id: 'sup-tw-hall', x: 0.0, y: 0.16, z: -56.0 },
    { id: 'sup-tw-mill', x: -32.0, y: 3.71, z: -24.0 },
    { id: 'sup-tw-store', x: -24.0, y: 0.16, z: 18.0 },
    { id: 'sup-tw-inn', x: 24.0, y: 0.16, z: -22.0 },
    { id: 'sup-tw-fire', x: 68.0, y: 0.16, z: -19.0 },
    { id: 'sup-tw-gazebo', x: 0.0, y: 0.18, z: 50.0 }
  );

  waypoints.push(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0, -34),
    new THREE.Vector3(0, 0, 34),
    new THREE.Vector3(-42, 0, 0),
    new THREE.Vector3(48, 0.26, 0),
    new THREE.Vector3(48, 0.26, -37.5),
    new THREE.Vector3(48, 0.26, 37.5),
    new THREE.Vector3(0, 0.16, -56),
    new THREE.Vector3(0, 3.71, -56),
    new THREE.Vector3(0, 7.26, -56),
    new THREE.Vector3(-32, 0.16, -24),
    new THREE.Vector3(-32, 3.71, -24),
    new THREE.Vector3(-32, 7.26, -24),
    new THREE.Vector3(68, 0.16, -19),
    new THREE.Vector3(68, 3.71, -19),
    new THREE.Vector3(68, 7.26, -19),
    new THREE.Vector3(-24, 0.16, 18),
    new THREE.Vector3(24, 0.16, -22),
    new THREE.Vector3(24, 0.16, 20),
    new THREE.Vector3(-58, 0.16, 22),
    new THREE.Vector3(-24, 0.16, 46),
    new THREE.Vector3(24, 0.16, 48),
    new THREE.Vector3(68, 0.16, 22),
    new THREE.Vector3(0, 0.18, 50)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(0, 0, 68),
    playerYawDefault: 0,
    allyFlagPos: new THREE.Vector3(0, 0.18, 50),
    enemyFlagPos: new THREE.Vector3(0, 0.16, -56),
    allyBotSpawns: [
      new THREE.Vector3(-12, 0, 66),
      new THREE.Vector3(12, 0, 66),
      new THREE.Vector3(-24, 0.16, 46),
      new THREE.Vector3(24, 0.16, 48),
      new THREE.Vector3(-24, 0.16, 18),
      new THREE.Vector3(24, 0.16, 20),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(0, 0.16, -56),
      new THREE.Vector3(0, 3.71, -56),
      new THREE.Vector3(-32, 3.71, -24),
      new THREE.Vector3(24, 0.16, -22),
      new THREE.Vector3(68, 0.16, -19),
      new THREE.Vector3(-56, 0.16, -54),
      new THREE.Vector3(26, 0.16, -52),
      new THREE.Vector3(-62, 0.16, -22),
      new THREE.Vector3(68, 0.16, 22),
      new THREE.Vector3(0, 0, -78),
    ],
    domZones: [
      { id: 'A', label: tx('西商店街・精米所', 'West shops & rice mill'), pos: new THREE.Vector3(-24, 0.16, 18), radius: 5.5 },
      { id: 'B', label: tx('中央十字路', 'Central crossroads'), pos: new THREE.Vector3(0, 0, 0), radius: 5.5 },
      { id: 'C', label: tx('東用水路橋・屯所', 'East canal bridge & fire station'), pos: new THREE.Vector3(48, 0.26, 0), radius: 5.2 },
    ],
    extractStartPos: new THREE.Vector3(0, 0, 68),
    extractIntelPositions: [
      new THREE.Vector3(-32, 7.26, -24),
      new THREE.Vector3(0, 7.26, -56),
      new THREE.Vector3(68, 3.71, -19),
    ],
    extractHelipadPos: new THREE.Vector3(-64, groundHeightAt('town', -64, 0), 0),
    defenseCorePos: new THREE.Vector3(0, 0.18, 50),
    foxhuntStartPos: new THREE.Vector3(0, 0.16, -56),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: new THREE.Vector3(0, 0, 76),
    orbitTarget: new THREE.Vector3(0, 3.5, 0),
    // (review) CTF flags pinned to where the automatic placement put them before the review added
    // waypoints, so the objectives stay as they were
    ctfFlagSites: [
      new THREE.Vector3(68, 0.16, 22),
      new THREE.Vector3(-58, 0.16, 22),
      new THREE.Vector3(24, 0.16, 20),
      new THREE.Vector3(-32, 7.26, -24),
      new THREE.Vector3(48, 0.26, -37.5),
      new THREE.Vector3(-56, 0.16, -54),
    ],
  };
}

export function dressTown(ctx: TownBuildContext): void {
  const { palette: P, group, waypoints, trackGeo } = ctx;
  const kit = createBuildKit(ctx);
  const { box } = kit;
  const gh = (x: number, z: number) => groundHeightAt('town', x, z);
  const gw = (x: number, z: number) => new THREE.Vector3(x, gh(x, z), z);
  const gyMin = (x0: number, x1: number, z0: number, z1: number) =>
    Math.min(gh(x0, z0), gh(x1, z0), gh(x0, z1), gh(x1, z1), gh((x0 + x1) / 2, (z0 + z1) / 2));
  const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    ctx.colliders.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
  const mk = (o: THREE.MeshStandardMaterialParameters) => {
    const m = new THREE.MeshStandardMaterial(o);
    ctx.disposableMats.push(m);
    return m;
  };
  const filmMat = mk({ color: 0xe6eeea, roughness: 0.3, metalness: 0.0, side: THREE.DoubleSide });
  const pipeMat = mk({ color: 0xaab2b6, metalness: 0.6, roughness: 0.4 });
  const vermilion = mk({ color: 0xc8402a, roughness: 0.75 });
  const shrineWood = mk({ color: 0x6e4a2c, roughness: 0.9 });
  const shrineRoof = mk({ color: 0x3c3f42, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
  const lanternStone = mk({ color: 0x9a968c, roughness: 0.95 });
  const cedarMat = mk({ color: 0x2d4a2e, roughness: 0.95 });
  const barkMat = mk({ color: 0x5a3e2b, roughness: 0.95 });
  const corrugated = mk({ color: 0x8a8f8c, metalness: 0.45, roughness: 0.6, side: THREE.DoubleSide });
  const whiteCar = mk({ color: 0xe8e8e4, metalness: 0.3, roughness: 0.45 });
  const silverCar = mk({ color: 0xa9adb1, metalness: 0.5, roughness: 0.4 });
  const glass = mk({ color: 0x223038, metalness: 0.6, roughness: 0.2 });
  const tyre = mk({ color: 0x1b1b1b, roughness: 0.9 });
  const straw = P.hayBale;
  const tractorMat = mk({ color: 0xd0562a, roughness: 0.7, metalness: 0.2 });
  const steel = mk({ color: 0x5b6168, metalness: 0.5, roughness: 0.5 });
  const soilMat = mk({ color: 0x5a4632, roughness: 1 });
  const panelGeo = trackGeo(new THREE.BoxGeometry(1, 0.08, 1));
  const pitched = (cx: number, cz: number, L: number, W: number, eave: number, rise: number, alongX: boolean, mat: THREE.Material) => {
    const half = W / 2 + 0.4;
    const slope = Math.hypot(rise, half);
    const tilt = Math.atan2(rise, half);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(panelGeo, mat);
      const off = (side * half) / 2;
      if (alongX) {
        m.scale.set(L + 0.8, 1, slope);
        m.position.set(cx, eave + rise / 2, cz + off);
        m.rotation.x = side * tilt;
      } else {
        m.scale.set(slope, 1, L + 0.8);
        m.position.set(cx + off, eave + rise / 2, cz);
        m.rotation.z = -side * tilt;
      }
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  };

  // Balustrades on the open side of the indoor stairs. The nav grid allows 0.8 m steps but a ramp's own
  // colliders only let a walker step 0.3 m, so bots tried to step onto the stairs from the side and got
  // stuck (inn, town hall, mill, south-west house). Stepped plates from the floor to 1 m above the stair.
  // Stairs as addTownBuilding lays them out: 1F → 2F along the west wall (x0+0.35..x0+2.65, rising
  // toward −z), 2F → 3F along the east wall (x1−2.65..x1−0.35, rising toward +z), both over cz ± 0.28 d.
  const plate = (x: number, z0: number, z1: number, yLow: number, yHigh: number, floorY: number, lowAtZ0: boolean) => {
    const segs = Math.max(3, Math.round((z1 - z0) / 0.9));
    for (let k = 0; k < segs; k++) {
      const a = z0 + ((z1 - z0) * k) / segs;
      const b = z0 + ((z1 - z0) * (k + 1)) / segs;
      const tA = lowAtZ0 ? k / segs : 1 - k / segs;
      const tB = lowAtZ0 ? (k + 1) / segs : 1 - (k + 1) / segs;
      const top = yLow + (yHigh - yLow) * Math.max(tA, tB) + 1.0;
      box(x, x + 0.08, floorY, top, a, b, P.darkTimber, { shadow: false });
    }
  };
  for (const [, cx, cz, w, d, floors] of TOWN_BUILDINGS) {
    const x0 = cx - w * 0.5, x1 = cx + w * 0.5;
    const sz0 = cz - d * 0.28, sz1 = cz + d * 0.28;
    if (floors >= 2) plate(x0 + 2.65, sz0, sz1, TOWN_FLOOR_Y[0], TOWN_FLOOR_Y[1], TOWN_FLOOR_Y[0], false);
    if (floors >= 3) plate(x1 - 2.65 - 0.08, sz0, sz1, TOWN_FLOOR_Y[1], TOWN_FLOOR_Y[2], TOWN_FLOOR_Y[1], true);
  }

  // North-east: plastic greenhouse tunnels — hoops and film; walls and roof collide, the ends are open
  {
    const W = 5, L = 16, H = 3.0;
    const archGeo = trackGeo(new THREE.CylinderGeometry(W / 2, W / 2, L, 16, 1, true, -Math.PI / 2, Math.PI));
    const hoopGeo = trackGeo(new THREE.TorusGeometry(W / 2, 0.04, 4, 16, Math.PI));
    for (const [cx, cz] of TOWN_GREENHOUSES) {
      const y = gyMin(cx - W / 2, cx + W / 2, cz - L / 2, cz + L / 2) - 0.05;
      const film = new THREE.Mesh(archGeo, filmMat);
      film.rotation.x = -Math.PI / 2; // the +z half of the open cylinder turns to +y (up)
      film.scale.set(1, 1, (H - 0.6) / (W / 2));
      film.position.set(cx, y + 0.6, cz);
      group.add(film);
      box(cx - W / 2, cx - W / 2 + 0.06, y, y + 0.6, cz - L / 2, cz + L / 2, filmMat, { shadow: false });
      box(cx + W / 2 - 0.06, cx + W / 2, y, y + 0.6, cz - L / 2, cz + L / 2, filmMat, { shadow: false });
      for (let k = 0; k <= 8; k++) {
        const hoop = new THREE.Mesh(hoopGeo, pipeMat);
        hoop.scale.set(1, (H - 0.6) / (W / 2), 1);
        hoop.position.set(cx, y + 0.6, cz - L / 2 + (L * k) / 8);
        group.add(hoop);
      }
      // colliders: the sides up to 2.2 m and a roof slab (no climbing onto the film)
      solid(cx - W / 2, cx - W / 2 + 0.5, y, y + 2.2, cz - L / 2, cz + L / 2);
      solid(cx + W / 2 - 0.5, cx + W / 2, y, y + 2.2, cz - L / 2, cz + L / 2);
      solid(cx - W / 2, cx + W / 2, y + 2.6, y + H, cz - L / 2, cz + L / 2);
      // planting beds inside (low, visual) and a row of crates at one end
      box(cx - 1.4, cx - 0.6, y, y + 0.3, cz - L / 2 + 1, cz + L / 2 - 1, soilMat, { collide: false, shadow: false });
      box(cx + 0.6, cx + 1.4, y, y + 0.3, cz - L / 2 + 1, cz + L / 2 - 1, soilMat, { collide: false, shadow: false });
    }
    waypoints.push(gw(94, -73), gw(80, -96), gw(110, -74));
  }

  // South: shrine at the end of the north–south street
  {
    const S = TOWN_SHRINE;
    // torii (vermilion posts, two beams)
    const ty = gh(S.x, S.toriiZ);
    for (const px of [-2.4, 2.4]) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.26, 4.6, 12)), vermilion);
      post.position.set(S.x + px, ty + 2.3, S.toriiZ);
      group.add(post);
      solid(S.x + px - 0.26, S.x + px + 0.26, ty, ty + 4.6, S.toriiZ - 0.26, S.toriiZ + 0.26);
    }
    box(S.x - 3.6, S.x + 3.6, ty + 4.5, ty + 4.9, S.toriiZ - 0.3, S.toriiZ + 0.3, vermilion, { collide: false });
    box(S.x - 4.0, S.x + 4.0, ty + 4.9, ty + 5.15, S.toriiZ - 0.35, S.toriiZ + 0.35, shrineRoof, { collide: false });
    box(S.x - 3.0, S.x + 3.0, ty + 3.7, ty + 3.95, S.toriiZ - 0.18, S.toriiZ + 0.18, vermilion, { collide: false });
    // hall on a stone plinth with steps, wooden walls, pitched roof
    const H = S.hall;
    const py = gyMin(H.x0 - 1, H.x1 + 1, H.z0 - 2, H.z1 + 1);
    const plinth = py + 0.6;
    box(H.x0 - 1, H.x1 + 1, py - 0.3, plinth, H.z0 - 1, H.z1 + 1, lanternStone, { walk: true, minSupportY: py - 0.2 });
    ctx.addRamp(S.x - 1.6, S.x + 1.6, H.z0 - 2.6, H.z0 - 1, gh(S.x, H.z0 - 2.6), plinth, 'z', P.occluderConcrete, P.lineBridge, py - 0.6);
    box(H.x0, H.x1, plinth, plinth + 3.2, H.z1 - 0.3, H.z1, shrineWood);
    box(H.x0, H.x0 + 0.3, plinth, plinth + 3.2, H.z0 + 1.5, H.z1, shrineWood);
    box(H.x1 - 0.3, H.x1, plinth, plinth + 3.2, H.z0 + 1.5, H.z1, shrineWood);
    box(H.x0, S.x - 1.3, plinth, plinth + 3.2, H.z0 + 1.5, H.z0 + 1.8, shrineWood);
    box(S.x + 1.3, H.x1, plinth, plinth + 3.2, H.z0 + 1.5, H.z0 + 1.8, shrineWood);
    for (const px of [H.x0 + 0.2, H.x1 - 0.2]) box(px - 0.15, px + 0.15, plinth, plinth + 3.2, H.z0 + 0.1, H.z0 + 0.4, vermilion);
    box(S.x - 0.9, S.x + 0.9, plinth, plinth + 1.0, H.z0 + 2.5, H.z0 + 3.4, shrineWood); // offering box
    pitched(S.x, (H.z0 + H.z1) / 2, H.z1 - H.z0 + 1.0, H.x1 - H.x0 + 0.8, plinth + 3.2, 2.0, false, shrineRoof);
    solid(H.x0 - 0.2, H.x1 + 0.2, plinth + 3.2, plinth + 4.6, H.z0, H.z1);
    // stone lanterns along the approach and cedars
    for (const z of [91, 95]) {
      for (const sx of [-2.6, 2.6]) {
        const lx = S.x + sx, ly = gh(lx, z);
        box(lx - 0.35, lx + 0.35, ly, ly + 1.2, z - 0.35, z + 0.35, lanternStone);
        box(lx - 0.5, lx + 0.5, ly + 1.2, ly + 1.75, z - 0.5, z + 0.5, lanternStone, { collide: false });
        box(lx - 0.6, lx + 0.6, ly + 1.75, ly + 1.95, z - 0.6, z + 0.6, lanternStone, { collide: false });
      }
    }
    const cone = trackGeo(new THREE.ConeGeometry(2.4, 9, 10));
    for (const [x, z] of S.cedars) {
      const cy = gh(x, z);
      box(x - 0.35, x + 0.35, cy - 0.2, cy + 4.5, z - 0.35, z + 0.35, barkMat);
      const c = new THREE.Mesh(cone, cedarMat);
      c.position.set(x, cy + 8.0, z);
      c.castShadow = true;
      group.add(c);
    }
    waypoints.push(gw(0, 92), new THREE.Vector3(S.x, plinth, H.z0 - 0.3));
  }

  // West end of the east–west street: rice warehouse (corrugated walls, wide door to the street)
  {
    const R = TOWN_WAREHOUSE_W;
    const y = gyMin(R.x0, R.x1, R.z0, R.z1) - 0.1;
    box(R.x0, R.x1, y, y + 0.2, R.z0, R.z1, P.occluderConcrete, { walk: true, minSupportY: y - 0.2 });
    box(R.x0, R.x0 + 0.25, y, y + R.h, R.z0, R.z1, corrugated);
    box(R.x0, R.x1, y, y + R.h, R.z0, R.z0 + 0.25, corrugated);
    box(R.x0, R.x1, y, y + R.h, R.z1 - 0.25, R.z1, corrugated);
    box(R.x1 - 0.25, R.x1, y, y + R.h, R.z0, -2.5, corrugated);
    box(R.x1 - 0.25, R.x1, y, y + R.h, 2.5, R.z1, corrugated);
    box(R.x1 - 0.25, R.x1, y + 3.4, y + R.h, -2.5, 2.5, corrugated);
    pitched((R.x0 + R.x1) / 2, 0, R.z1 - R.z0, R.x1 - R.x0, y + R.h, 1.8, false, corrugated);
    solid(R.x0, R.x1, y + R.h, y + R.h + 1.8, R.z0, R.z1);
    // rice sacks / straw bale stacks inside
    box(R.x0 + 1, R.x0 + 4, y + 0.2, y + 1.6, R.z0 + 1, R.z0 + 6, straw);
    box(R.x0 + 1, R.x0 + 3, y + 0.2, y + 2.4, R.z1 - 5, R.z1 - 1, straw);
    box(R.x1 - 5, R.x1 - 3, y + 0.2, y + 1.2, R.z1 - 4, R.z1 - 1.5, P.crateWood);
    waypoints.push(new THREE.Vector3((R.x0 + R.x1) / 2, y + 0.2, 0), gw(-88, 0));
  }

  // South-east: equipment shed, fire lookout tower (火の見櫓), tractor
  {
    const F = TOWN_FARMYARD_SE;
    const sy = gyMin(F.shed.x0, F.shed.x1, F.shed.z0, F.shed.z1);
    for (const x of [F.shed.x0, (F.shed.x0 + F.shed.x1) / 2 - 0.12, F.shed.x1 - 0.25]) {
      for (const z of [F.shed.z0, F.shed.z1 - 0.25]) box(x, x + 0.25, sy - 0.2, sy + F.shed.h, z, z + 0.25, steel);
    }
    box(F.shed.x0, F.shed.x1, sy, sy + F.shed.h, F.shed.z1 - 0.2, F.shed.z1, corrugated);
    pitched((F.shed.x0 + F.shed.x1) / 2, (F.shed.z0 + F.shed.z1) / 2, F.shed.x1 - F.shed.x0, F.shed.z1 - F.shed.z0, sy + F.shed.h, 0.8, true, corrugated);
    box(F.shed.x0 + 1.5, F.shed.x0 + 5.5, sy, sy + 1.4, F.shed.z0 + 2, F.shed.z1 - 1.5, straw);
    // lookout tower: four legs, cross braces, a cabin with a bell, ladder (visual)
    const T = F.tower;
    const ty = gh(T.x, T.z);
    for (const [ox, oz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]]) {
      box(T.x + ox - 0.12, T.x + ox + 0.12, ty - 0.2, ty + 12, T.z + oz - 0.12, T.z + oz + 0.12, vermilion);
    }
    for (let k = 1; k <= 4; k++) {
      const by = ty + k * 2.6;
      box(T.x - 1.5, T.x + 1.5, by, by + 0.1, T.z - 1.45, T.z - 1.35, vermilion, { collide: false });
      box(T.x - 1.5, T.x + 1.5, by, by + 0.1, T.z + 1.35, T.z + 1.45, vermilion, { collide: false });
      box(T.x - 1.45, T.x - 1.35, by, by + 0.1, T.z - 1.5, T.z + 1.5, vermilion, { collide: false });
      box(T.x + 1.35, T.x + 1.45, by, by + 0.1, T.z - 1.5, T.z + 1.5, vermilion, { collide: false });
    }
    box(T.x - 1.6, T.x + 1.6, ty + 12, ty + 12.15, T.z - 1.6, T.z + 1.6, steel, { collide: false });
    box(T.x - 1.6, T.x + 1.6, ty + 12.15, ty + 13.1, T.z - 1.6, T.z - 1.5, vermilion, { collide: false });
    box(T.x - 1.6, T.x + 1.6, ty + 12.15, ty + 13.1, T.z + 1.5, T.z + 1.6, vermilion, { collide: false });
    const capGeo = trackGeo(new THREE.ConeGeometry(2.4, 1.6, 4));
    const cap = new THREE.Mesh(capGeo, shrineRoof);
    cap.rotation.y = Math.PI / 4;
    cap.position.set(T.x, ty + 15.2, T.z);
    group.add(cap);
    for (const [ox, oz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) box(T.x + ox - 0.06, T.x + ox + 0.06, ty + 12.15, ty + 14.4, T.z + oz - 0.06, T.z + oz + 0.06, vermilion, { collide: false });
    const bell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.25, 0.4, 0.6, 10)), mk({ color: 0x6c5a2c, metalness: 0.7, roughness: 0.4 }));
    bell.position.set(T.x, ty + 13.6, T.z);
    group.add(bell);
    // tractor
    const tr = F.tractor;
    const try_ = gyMin(tr.x - 2, tr.x + 2, tr.z - 1, tr.z + 1);
    box(tr.x - 1.6, tr.x + 1.4, try_ + 0.5, try_ + 1.5, tr.z - 0.6, tr.z + 0.6, tractorMat);
    box(tr.x - 0.2, tr.x + 1.4, try_ + 1.5, try_ + 2.5, tr.z - 0.75, tr.z + 0.75, glass);
    box(tr.x - 1.8, tr.x + 1.8, try_, try_ + 0.5, tr.z - 1.1, tr.z + 1.1, tyre);
    waypoints.push(gw(90, 56), gw(100, 76));
  }

  // North-west: farm shed (closed, door south), straw stack
  {
    const N = TOWN_SHED_NW;
    const y = gyMin(N.x0, N.x1, N.z0, N.z1) - 0.1;
    const cx = (N.x0 + N.x1) / 2;
    box(N.x0, N.x1, y, y + 0.2, N.z0, N.z1, P.occluderConcrete, { walk: true, minSupportY: y - 0.2 });
    box(N.x0, N.x0 + 0.25, y, y + 3.2, N.z0, N.z1, P.timberWood);
    box(N.x1 - 0.25, N.x1, y, y + 3.2, N.z0, N.z1, P.timberWood);
    box(N.x0, N.x1, y, y + 3.2, N.z0, N.z0 + 0.25, P.timberWood);
    box(N.x0, cx - 1.5, y, y + 3.2, N.z1 - 0.25, N.z1, P.timberWood);
    box(cx + 1.5, N.x1, y, y + 3.2, N.z1 - 0.25, N.z1, P.timberWood);
    box(cx - 1.5, cx + 1.5, y + 2.5, y + 3.2, N.z1 - 0.25, N.z1, P.timberWood);
    pitched(cx, (N.z0 + N.z1) / 2, N.x1 - N.x0, N.z1 - N.z0, y + 3.2, 1.4, true, corrugated);
    solid(N.x0, N.x1, y + 3.2, y + 4.6, N.z0, N.z1);
    box(N.x1 + 1.5, N.x1 + 4.5, y, y + 2.0, N.z0 + 1, N.z0 + 4, straw);
    waypoints.push(gw(-91, -70), gw(-100, -60));
  }

  // Townscape (finishing): utility poles with wires along both main streets, shop signs, a bus stop,
  // a red post box by the town hall
  {
    const poleMat = mk({ color: 0x8c8a84, roughness: 0.8 });
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1a1a1a });
    ctx.disposableMats.push(wireMat as unknown as THREE.Material);
    const lines: Array<Array<[number, number]>> = [
      [[-7.6, -38], [-7.6, -20], [-7.6, 14], [-7.6, 30]],
      [[-70, 7.6], [-48, 7.6], [-10, 7.6], [14, 7.6], [34, 7.6]],
      [[60, 7.6], [76, 7.6]],
    ];
    for (const line of lines) {
      const tops: THREE.Vector3[] = [];
      for (const [x, z] of line) {
        const y = gh(x, z);
        box(x - 0.15, x + 0.15, y - 0.3, y + 8.0, z - 0.15, z + 0.15, poleMat);
        const alongX = line[0][1] === line[line.length - 1][1];
        box(alongX ? x - 0.08 : x - 0.9, alongX ? x + 0.08 : x + 0.9, y + 7.3, y + 7.45, alongX ? z - 0.9 : z - 0.08, alongX ? z + 0.9 : z + 0.08, poleMat, { collide: false });
        box(x + 0.15, x + 0.65, y + 6.0, y + 6.9, z - 0.25, z + 0.25, poleMat, { collide: false }); // transformer
        tops.push(new THREE.Vector3(x, y + 7.4, z));
      }
      for (const off of [-0.75, 0.75]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < tops.length - 1; i++) {
          const a = tops[i], b = tops[i + 1];
          const alongX = Math.abs(b.x - a.x) > Math.abs(b.z - a.z);
          for (let k = 0; k <= 10; k++) {
            const t = k / 10;
            pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + (alongX ? 0 : off), a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * 0.6, a.z + (b.z - a.z) * t + (alongX ? off : 0)));
          }
        }
        group.add(new THREE.Line(trackGeo(new THREE.BufferGeometry().setFromPoints(pts)), wireMat));
      }
    }
    // shop signs (boards on the facades) and the clinic's green cross; red band on the fire station
    const signs: Array<[number, number, number, number, number, number, number]> = [
      // x0, x1, z0, z1, y0, y1, colour
      [-27.5, -20.5, 10.8, 10.85, 2.55, 3.35, 0x2f5f9e],
      [19.5, 28.5, -13.85, -13.8, 2.55, 3.35, 0x7a3a22],
      [21, 27, 12.3, 12.35, 2.55, 3.35, 0xf0f0ea],
    ];
    for (const [x0, x1, z0, z1, y0, y1, c] of signs) box(x0, x1, y0, y1, z0, z1, mk({ color: c, roughness: 0.6 }), { collide: false, shadow: false });
    const green = mk({ color: 0x2f9e4a, roughness: 0.6 });
    box(23.75, 24.25, 2.65, 3.25, 12.25, 12.3, green, { collide: false, shadow: false });
    box(23.7 - 0.25, 24.3 + 0.25, 2.8, 3.1, 12.25, 12.3, green, { collide: false, shadow: false });
    const fireRed = mk({ color: 0xb8322a, roughness: 0.6 });
    box(59.8, 76.2, 3.3, 3.6, -28.15, -28.1, fireRed, { collide: false, shadow: false });
    box(59.8, 76.2, 3.3, 3.6, -9.9, -9.85, fireRed, { collide: false, shadow: false });
    // bus stop on the east side of the street (facing it): sign pole, shelter on posts, bench
    const bx = 9.5, bz = 36;
    const by = gh(bx, bz);
    box(bx - 2.3, bx - 2.2, by, by + 2.4, bz - 0.05, bz + 0.05, steel);
    const busSign = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.04, 16)), mk({ color: 0xe8e4d8, roughness: 0.5 }));
    busSign.rotation.x = Math.PI / 2;
    busSign.position.set(bx - 2.25, by + 2.5, bz);
    group.add(busSign);
    for (const dz of [-1.4, 1.4]) box(bx + 0.5, bx + 0.6, by, by + 2.4, bz + dz - 0.05, bz + dz + 0.05, steel);
    box(bx - 0.6, bx + 1.2, by + 2.4, by + 2.5, bz - 1.7, bz + 1.7, corrugated, { collide: false });
    box(bx + 0.55, bx + 0.6, by + 0.9, by + 2.2, bz - 1.4, bz + 1.4, filmMat, { collide: false, shadow: false });
    box(bx - 0.05, bx + 0.45, by + 0.4, by + 0.48, bz - 1.2, bz + 1.2, P.timberWood);
    // red post box (ポスト) by the town hall
    const mx = 9, mz = -43, my = gh(mx, mz);
    box(mx - 0.25, mx + 0.25, my, my + 1.3, mz - 0.25, mz + 0.25, mk({ color: 0xc8242a, roughness: 0.5 }));
    box(mx - 0.3, mx + 0.3, my + 1.3, my + 1.4, mz - 0.3, mz + 0.3, mk({ color: 0xa81e22, roughness: 0.5 }), { collide: false });
  }

  // Vending machines (pairs, 1.85 m) by the shop doors and the square
  {
    const vmCols = [mk({ color: 0xd8dcdc, roughness: 0.5, metalness: 0.2 }), mk({ color: 0xb8352c, roughness: 0.5, metalness: 0.2 })];
    const vmFace = mk({ color: 0xf4f0d8, emissive: 0x6a6450, roughness: 0.4 });
    for (const [x0, z0, alongX] of TOWN_VENDING) {
      for (let k = 0; k < 2; k++) {
        const ax = alongX ? x0 + k * 1.05 : x0, az = alongX ? z0 : z0 + k * 1.05;
        const y = gh(ax + 0.5, az + 0.4);
        const [w, d] = alongX ? [1.0, 0.75] : [0.75, 1.0];
        box(ax, ax + w, y, y + 1.85, az, az + d, vmCols[k]);
        // lit display facing out (toward −z for along-x pairs, toward +x for along-z pairs)
        if (alongX) box(ax + 0.1, ax + 0.9, y + 1.0, y + 1.6, az - 0.02, az, vmFace, { collide: false, shadow: false });
        else box(ax + 0.75, ax + 0.77, y + 1.0, y + 1.6, az + 0.1, az + 0.9, vmFace, { collide: false, shadow: false });
      }
    }
  }

  // Parked vehicles: kei trucks (white, 3.4 m) and vans (silver, 4.7 m)
  for (const [cx, cz, alongX, kind] of TOWN_VEHICLES) {
    const L = kind === 0 ? 3.4 : 4.7, W = kind === 0 ? 1.5 : 1.7;
    const [w, d] = alongX ? [L, W] : [W, L];
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const y = gyMin(x0, x1, z0, z1);
    const mat = kind === 0 ? whiteCar : silverCar;
    box(x0 + 0.1, x1 - 0.1, y, y + 0.45, z0 + 0.1, z1 - 0.1, tyre);
    if (kind === 0) {
      // cab at one end, flat bed with low sides
      const part = (f0: number, f1: number) => (alongX ? ([x0 + L * f0, x0 + L * f1, z0, z1] as const) : ([x0, x1, z0 + L * f0, z0 + L * f1] as const));
      const [a0, a1, b0, b1] = part(0, 0.36);
      box(a0, a1, y + 0.45, y + 1.85, b0, b1, mat);
      const [c0, c1, e0, e1] = part(0.36, 1);
      box(c0, c1, y + 0.45, y + 0.95, e0, e1, mat);
      box(c0, c1, y + 0.95, y + 1.25, e0, e1, mat, { collide: false });
      const [g0, g1, h0, h1] = part(0.02, 0.06);
      box(g0, g1, y + 1.15, y + 1.7, h0 + (alongX ? 0.1 : 0), h1 - (alongX ? 0.1 : 0), glass, { collide: false });
    } else {
      box(x0, x1, y + 0.45, y + 2.0, z0, z1, mat);
      box(x0 - 0.02, x1 + 0.02, y + 1.3, y + 1.8, z0 - 0.02, z1 + 0.02, glass, { collide: false, shadow: false });
    }
  }

  // Field-edge lines: rice drying racks (稲架掛け) in the fields, clipped hedges (生垣) inside the town basin
  const hedgeMat = mk({ color: 0x3f6b34, roughness: 1 });
  for (const [x0, z0, alongX] of TOWN_RACKS) {
    const x1 = x0 + (alongX ? 12 : 1), z1 = z0 + (alongX ? 1 : 12);
    const y = gyMin(x0, x1, z0, z1) - 0.1;
    const cxm = (x0 + x1) / 2, czm = (z0 + z1) / 2;
    const inTown = Math.abs(cxm) < 72 && Math.abs(czm) < 66;
    if (inTown) {
      box(x0 + (alongX ? 0 : 0.15), x1 - (alongX ? 0 : 0.15), y, y + 2.1, z0 + (alongX ? 0.15 : 0), z1 - (alongX ? 0.15 : 0), hedgeMat);
      continue;
    }
    const L = alongX ? x1 - x0 : z1 - z0;
    const n = Math.round(L / 2);
    for (let k = 0; k <= n; k++) {
      const t = (k * L) / n;
      const px = alongX ? x0 + Math.min(t, L - 0.12) : cxm - 0.06;
      const pz = alongX ? czm - 0.06 : z0 + Math.min(t, L - 0.12);
      box(px, px + 0.12, y, y + 3.5, pz, pz + 0.12, P.darkTimber, { collide: false });
    }
    // multi-tier rack (はさ木): straw curtain (collider) from 0.45 m to 3.3 m, timber rails between the
    // tiers; the gap under it is too low to pass
    box(x0 + (alongX ? 0.05 : 0.2), x1 - (alongX ? 0.05 : 0.2), y + 0.45, y + 3.3, z0 + (alongX ? 0.2 : 0.05), z1 - (alongX ? 0.2 : 0.05), straw);
    solid(x0, x1, y, y + 0.45, z0 + 0.3, z1 - 0.3);
    for (const ry of [1.4, 2.4, 3.35]) {
      if (alongX) box(x0, x1, y + ry, y + ry + 0.1, czm - 0.05, czm + 0.05, P.darkTimber, { collide: false, shadow: false });
      else box(cxm - 0.05, cxm + 0.05, y + ry, y + ry + 0.1, z0, z1, P.darkTimber, { collide: false, shadow: false });
    }
  }


  kit.flush();
}
