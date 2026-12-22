/**
 * 密林 (jungle): 430 m rainforest with the winding stream and four timber bridges, the central stilt
 * village (2F chief longhouse, 3F watchtower, stilt huts), the outposts deep in the forest (far west 2F
 * outpost, far east 3F signal lodge) and the hidden camps.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressJungle below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { groundHeightAt } from '../worldMap';
import { resolveSurfaceMaterial } from '../materials';
import { createBuildKit } from './buildKit';
import { JUNGLE_AIRDROP, JUNGLE_CRASH, JUNGLE_SAMPAN, JUNGLE_SANDBAGS, JUNGLE_STONES, JUNGLE_TEMPLE } from '../jungleLayout';
import { tx } from '../../i18n';

export type JungleBuildContext = HarborBuildContext;

export function buildJungle(ctx: JungleBuildContext): MetroAnchors {
  const { palette, group, colliders, walkables, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  dressJungle(ctx);
  // =========================================================================
  // MAP 7: JUNGLE VILLAGE — Enterable Stilt Huts, 2F Chief Longhouse,
  // 3F Bamboo Watchtower, Winding Shallow Stream & Timber Bridges
  // =========================================================================
  interface JBox {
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
  const jBoxes: JBox[] = [];
  const addJBox = (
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
    jBoxes.push({
      cx,
      cy,
      cz,
      w,
      h,
      d,
      mat: resolveSurfaceMaterial(palette, occluder, lineMat, 'jungle'),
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

  const addJFloorSlab = (cx: number, floorY: number, cz: number, w: number, d: number, lmat: THREE.LineBasicMaterial) => {
    addJBox(cx, floorY - 0.12, cz, w, 0.24, d, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: floorY - 0.85,
    });
  };

  type Opening = { s: number; e: number; kind: 'door' | 'window' };
  const DOOR_H = 2.55;
  const SILL_H = 0.92;
  const WIN_TOP = 2.40;
  const WT = 0.24;

  const addJWallX = (
    x1: number,
    x2: number,
    z: number,
    fy: number,
    wh: number,
    openings: Opening[],
    occ: THREE.Material,
    lmat: THREE.LineBasicMaterial
  ) => {
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cur = x1;
    for (const op of sorted) {
      const os = Math.max(x1, op.s);
      const oe = Math.min(x2, op.e);
      if (os - cur > 0.12) {
        addJBox((cur + os) * 0.5, fy + wh * 0.5, z, os - cur, wh, WT, occ, lmat);
      }
      if (oe - os > 0.12) {
        if (op.kind === 'door') {
          if (wh > DOOR_H + 0.12) {
            addJBox((os + oe) * 0.5, fy + (DOOR_H + wh) * 0.5, z, oe - os, wh - DOOR_H, WT, occ, lmat);
          }
        } else {
          addJBox((os + oe) * 0.5, fy + SILL_H * 0.5, z, oe - os, SILL_H, WT, occ, lmat);
          if (wh > WIN_TOP + 0.12) {
            addJBox((os + oe) * 0.5, fy + (WIN_TOP + wh) * 0.5, z, oe - os, wh - WIN_TOP, WT, occ, lmat);
          }
        }
      }
      cur = Math.max(cur, oe);
    }
    if (x2 - cur > 0.12) {
      addJBox((cur + x2) * 0.5, fy + wh * 0.5, z, x2 - cur, wh, WT, occ, lmat);
    }
  };

  const addJWallZ = (
    x: number,
    z1: number,
    z2: number,
    fy: number,
    wh: number,
    openings: Opening[],
    occ: THREE.Material,
    lmat: THREE.LineBasicMaterial
  ) => {
    const sorted = [...openings].sort((a, b) => a.s - b.s);
    let cur = z1;
    for (const op of sorted) {
      const os = Math.max(z1, op.s);
      const oe = Math.min(z2, op.e);
      if (os - cur > 0.12) {
        addJBox(x, fy + wh * 0.5, (cur + os) * 0.5, WT, wh, os - cur, occ, lmat);
      }
      if (oe - os > 0.12) {
        if (op.kind === 'door') {
          if (wh > DOOR_H + 0.12) {
            addJBox(x, fy + (DOOR_H + wh) * 0.5, (os + oe) * 0.5, WT, wh - DOOR_H, oe - os, occ, lmat);
          }
        } else {
          addJBox(x, fy + SILL_H * 0.5, (os + oe) * 0.5, WT, SILL_H, oe - os, occ, lmat);
          if (wh > WIN_TOP + 0.12) {
            addJBox(x, fy + (WIN_TOP + wh) * 0.5, (os + oe) * 0.5, WT, wh - WIN_TOP, oe - os, occ, lmat);
          }
        }
      }
      cur = Math.max(cur, oe);
    }
    if (z2 - cur > 0.12) {
      addJBox(x, fy + wh * 0.5, (cur + z2) * 0.5, WT, wh, z2 - cur, occ, lmat);
    }
  };

  const addJThatchRoof = (cx: number, roofY: number, cz: number, w: number, d: number, ridgeAxis: 'x' | 'z') => {
    // Solid attic ceiling slab
    addJBox(cx, roofY + 0.1, cz, w + 0.4, 0.22, d + 0.4, palette.occluderDark, palette.lineSlate);
    const tilt = 0.40;
    const overhang = 0.95;
    const span = ridgeAxis === 'z' ? w : d;
    const len = ridgeAxis === 'z' ? d : w;
    const ridgeRise = (span * 0.5) * Math.tan(tilt);
    const slopeLen = (span * 0.5 + overhang) / Math.cos(tilt);
    const halfSpanOut = span * 0.5 + overhang;
    const midOff = halfSpanOut * 0.5;
    const midY = roofY + (ridgeRise - overhang * Math.tan(tilt)) * 0.5 + 0.18;

    if (ridgeAxis === 'z') {
      addJBox(cx + midOff, midY, cz, slopeLen, 0.24, len + overhang * 2, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rz: -tilt,
      });
      addJBox(cx - midOff, midY, cz, slopeLen, 0.24, len + overhang * 2, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rz: tilt,
      });
      addJBox(cx, roofY + ridgeRise + 0.2, cz, 0.36, 0.32, len + overhang * 2, palette.occluderDark, palette.lineAmber);
      addJBox(cx, roofY + ridgeRise * 0.45, cz - d * 0.5, w * 0.62, ridgeRise * 0.72, 0.22, palette.occluderInterior, palette.lineSlate);
      addJBox(cx, roofY + ridgeRise * 0.45, cz + d * 0.5, w * 0.62, ridgeRise * 0.72, 0.22, palette.occluderInterior, palette.lineSlate);
    } else {
      addJBox(cx, midY, cz + midOff, len + overhang * 2, 0.24, slopeLen, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rx: tilt,
      });
      addJBox(cx, midY, cz - midOff, len + overhang * 2, 0.24, slopeLen, palette.occluderConcrete, palette.lineAmber, {
        collide: false,
        rx: -tilt,
      });
      addJBox(cx, roofY + ridgeRise + 0.2, cz, len + overhang * 2, 0.32, 0.36, palette.occluderDark, palette.lineAmber);
      addJBox(cx - w * 0.5, roofY + ridgeRise * 0.45, cz, 0.22, ridgeRise * 0.72, d * 0.62, palette.occluderInterior, palette.lineSlate);
      addJBox(cx + w * 0.5, roofY + ridgeRise * 0.45, cz, 0.22, ridgeRise * 0.72, d * 0.62, palette.occluderInterior, palette.lineSlate);
    }
    // Roof AABB collider for grenade/bullet impacts
    colliders.push({
      minX: cx - w * 0.5 - 0.3,
      maxX: cx + w * 0.5 + 0.3,
      minY: roofY + 0.1,
      maxY: roofY + ridgeRise + 0.2,
      minZ: cz - d * 0.5 - 0.3,
      maxZ: cz + d * 0.5 + 0.3,
    });
  };

  // Ground height under a jungle ramp's low end, so every ramp starts flush with the terrain
  // (a ramp that starts at y=0 above lower ground leaves a lip nobody can step onto).
  const jGround = (x: number, z: number) => groundHeightAt('jungle', x, z);

  // Bamboo skirt boards closing the crawl space under a raised floor (ground -> underside of the 0.24m slab),
  // so nobody can slip beneath the hut. Ramps meet the floor above the skirt top, so entrances stay open.
  const addJUnderSkirt = (x0: number, x1: number, z0: number, z1: number, floorY: number) => {
    const top = floorY - 0.24;
    if (top <= 0.05) return;
    const base = Math.min(
      groundHeightAt('jungle', x0, z0),
      groundHeightAt('jungle', x1, z0),
      groundHeightAt('jungle', x0, z1),
      groundHeightAt('jungle', x1, z1)
    ) - 0.3;
    const h = top - base;
    const cy = base + h * 0.5;
    const t = 0.08;
    addJBox((x0 + x1) * 0.5, cy, z0 + t * 0.5, x1 - x0, h, t, palette.occluderDark, palette.lineSlate);
    addJBox((x0 + x1) * 0.5, cy, z1 - t * 0.5, x1 - x0, h, t, palette.occluderDark, palette.lineSlate);
    addJBox(x0 + t * 0.5, cy, (z0 + z1) * 0.5, t, h, z1 - z0, palette.occluderDark, palette.lineSlate);
    addJBox(x1 - t * 0.5, cy, (z0 + z1) * 0.5, t, h, z1 - z0, palette.occluderDark, palette.lineSlate);
  };

  const addJStilts = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    floorY: number,
    stepX = 4.5,
    stepZ = 4.5,
    rampAt: { xs?: number[]; zs?: number[] } = {}
  ) => {
    if (floorY <= 0.2) return;
    addJUnderSkirt(x0, x1, z0, z1, floorY);
    // Entrance ramps (2.6m wide) always meet the floor at the middle of a side. Keep that strip free of
    // posts: a post there stands in the ramp and stops anyone walking up it.
    const rampXs = rampAt.xs ?? [(x0 + x1) * 0.5]; // ramp centres on the north/south sides
    const rampZs = rampAt.zs ?? [(z0 + z1) * 0.5]; // ramp centres on the west/east sides
    const RAMP_CLEAR = 1.9; // half ramp width 1.3 + post half-width 0.16 + actor radius 0.4
    for (let x = x0 + 0.3; x <= x1 - 0.2; x += stepX) {
      if (rampXs.some((rx) => Math.abs(x - rx) < RAMP_CLEAR)) continue;
      addJBox(x, floorY * 0.5 - 0.15, z0 + 0.3, 0.32, floorY + 0.3, 0.32, palette.occluderDark, palette.lineSlate);
      addJBox(x, floorY * 0.5 - 0.15, z1 - 0.3, 0.32, floorY + 0.3, 0.32, palette.occluderDark, palette.lineSlate);
    }
    for (let z = z0 + stepZ; z <= z1 - stepZ; z += stepZ) {
      if (rampZs.some((rz) => Math.abs(z - rz) < RAMP_CLEAR)) continue;
      addJBox(x0 + 0.3, floorY * 0.5 - 0.15, z, 0.32, floorY + 0.3, 0.32, palette.occluderDark, palette.lineSlate);
      addJBox(x1 - 0.3, floorY * 0.5 - 0.15, z, 0.32, floorY + 0.3, 0.32, palette.occluderDark, palette.lineSlate);
    }
  };

  // 7A. Shallow Mekong Stream Timber Bridges (4 Crossings at z = -76, -18, +24, +82)
  for (const [bz, bx0, bx1] of [
    [-76, -20, 2],
    [-18, -12, 10],
    [24, 3.5, 25.5],
    [82, 2, 24],
  ] as Array<[number, number, number]>) {
    const bw = bx1 - bx0;
    const bcx = (bx0 + bx1) * 0.5;
    addJFloorSlab(bcx, 0.55, bz, bw, 4.8, palette.lineBridge);
    addRamp(bx0 - 4.2, bx0 + 0.2, bz - 2.4, bz + 2.4, jGround(bx0 - 4.2, bz), 0.55, 'x', palette.occluderConcrete, palette.lineBridge, -0.5);
    addRamp(bx1 - 0.2, bx1 + 4.2, bz - 2.4, bz + 2.4, 0.55, jGround(bx1 + 4.2, bz), 'x', palette.occluderConcrete, palette.lineBridge, -0.5);
    addJBox(bcx, 0.98, bz - 2.28, bw, 0.85, 0.2, palette.occluderDark, palette.lineSlate);
    addJBox(bcx, 0.98, bz + 2.28, bw, 0.85, 0.2, palette.occluderDark, palette.lineSlate);
    for (const px of [bx0 + 1, bcx - 4, bcx + 4, bx1 - 1]) {
      addJBox(px, -0.55, bz - 2.1, 0.35, 2.2, 0.35, palette.occluderDark, palette.lineSlate);
      addJBox(px, -0.55, bz + 2.1, 0.35, 2.2, 0.35, palette.occluderDark, palette.lineSlate);
    }
  }

  // 7B. Chief's 2-Story Longhouse (West Clearing: cx=-42, cz=-4, 16m x 22m, X:-50..-34, Z:-15..+7)
  {
    const fy1 = 0.75;
    const fy2 = 4.15;
    const wh = 3.4;
    addJFloorSlab(-42, fy1, -4, 16, 22, palette.lineBridge);
    addJStilts(-50, -34, -15, 7, fy1, 4.0, 4.5, { xs: [-42.0], zs: [3.8] });
    addJFloorSlab(-32.4, fy1, -4, 3.2, 12.0, palette.lineBridge);
    addJUnderSkirt(-34.0, -30.8, -10.0, 2.0, fy1); // east veranda crawl space
    addRamp(-30.8, -28.2, -6.2, -1.8, 0.75, jGround(-28.2, -4.0), 'x', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(-43.6, -40.4, -18.0, -14.8, jGround(-42.0, -18.0), 0.75, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(-43.6, -40.4, 6.8, 10.0, 0.75, jGround(-42.0, 10.0), 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(-53.0, -49.8, 2.2, 5.4, jGround(-53.0, 3.8), 0.75, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);

    addJWallX(-50, -34, -15, fy1, wh, [{ s: -48, e: -45.5, kind: 'window' }, { s: -43.5, e: -40.5, kind: 'door' }, { s: -38.5, e: -36, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJWallX(-50, -34, 7, fy1, wh, [{ s: -48, e: -45.5, kind: 'window' }, { s: -43.5, e: -40.5, kind: 'door' }, { s: -38.5, e: -36, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJWallZ(-50, -15, 7, fy1, wh, [{ s: -12, e: -9, kind: 'window' }, { s: -1.4, e: 0.6, kind: 'window' }, { s: 2.2, e: 5.4, kind: 'door' }], palette.occluderInterior, palette.lineTeal);
    addJWallZ(-34, -15, 7, fy1, wh, [{ s: -12, e: -9, kind: 'window' }, { s: -6.2, e: -1.8, kind: 'door' }, { s: 1, e: 4, kind: 'window' }], palette.occluderInterior, palette.lineTeal);

    addJWallX(-45.5, -34, -3.5, fy1, wh, [{ s: -42.5, e: -39.0, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);
    addJBox(-39.5, fy1 + 0.45, -9.5, 4.2, 0.9, 1.4, palette.occluderDark, palette.lineSlate);
    addJBox(-39.5, fy1 + 0.45, 2.0, 4.2, 0.9, 1.4, palette.occluderDark, palette.lineSlate);

    addRamp(-49.9, -46.0, -12.0, -2.0, fy2, fy1, 'z', palette.occluderConcrete, palette.lineBridge, fy1 - 0.5);
    addJFloorSlab(-39.9, fy2, -4.0, 11.8, 22.0, palette.lineBridge);
    addJFloorSlab(-47.9, fy2, 2.75, 4.2, 8.5, palette.lineBridge);
    addJFloorSlab(-47.9, fy2, -13.5, 4.2, 3.0, palette.lineBridge);
    addJBox(-45.9, fy2 + 0.5, -7.0, 0.22, 1.0, 10.2, palette.occluderDark, palette.lineSlate);
    addJWallX(-50, -34, -15, fy2, 3.1, [{ s: -48, e: -45, kind: 'window' }, { s: -43, e: -38, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJWallX(-50, -34, 7, fy2, 3.1, [{ s: -48, e: -45, kind: 'window' }, { s: -43, e: -38, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJWallZ(-50, -15, 7, fy2, 3.1, [{ s: -11, e: -7, kind: 'window' }, { s: -1, e: 4, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJWallZ(-34, -15, 7, fy2, 3.1, [{ s: -12, e: -8, kind: 'window' }, { s: -5.5, e: -2.5, kind: 'door' }, { s: 0, e: 4, kind: 'window' }], palette.occluderInterior, palette.lineTeal);
    addJFloorSlab(-32.4, fy2, -4.0, 3.2, 12.0, palette.lineBridge);
    addJBox(-30.9, fy2 + 0.48, -4.0, 0.22, 0.96, 12.0, palette.occluderDark, palette.lineSlate);
    addJBox(-32.4, fy2 + 0.48, -9.9, 3.2, 0.96, 0.22, palette.occluderDark, palette.lineSlate);
    addJBox(-32.4, fy2 + 0.48, 1.9, 3.2, 0.96, 0.22, palette.occluderDark, palette.lineSlate);

    addJThatchRoof(-42, fy2 + 3.1, -4, 16, 22, 'z');
  }

  // 7C. Helper for 3-Story Bamboo Watchtowers (North (16,-48) & Far East Signal Lodge (116,12), max 3F)
  const addBambooWatchtower = (cx: number, cz: number, size = 9) => {
    const fy1 = 0.25;
    const fy2 = 3.65;
    const fy3 = 7.05;
    const hs = size * 0.5;
    const x0 = cx - hs;
    const x1 = cx + hs;
    const z0 = cz - hs;
    const z1 = cz + hs;
    addJFloorSlab(cx, fy1, cz, size, size, palette.lineBridge);
    addRamp(cx - 1.8, cx + 1.8, z1 - 0.2, z1 + 1.8, fy1, jGround(cx, z1 + 1.8), 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    addRamp(cx - 1.8, cx + 1.8, z0 - 1.8, z0 + 0.2, jGround(cx, z0 - 1.8), fy1, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    for (const px of [x0 + 0.25, cx, x1 - 0.25]) {
      for (const pz of [z0 + 0.25, z1 - 0.25]) {
        addJBox(px, fy1 + 5.1, pz, 0.36, 10.2, 0.36, palette.occluderDark, palette.lineSlate);
      }
    }
    addJWallX(x0, x1, z0, fy1, 1.1, [{ s: cx - 1.8, e: cx + 1.8, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);
    addJWallX(x0, x1, z1, fy1, 1.1, [{ s: cx - 1.8, e: cx + 1.8, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);
    addJWallZ(x0, z0, z1, fy1, 1.1, [{ s: cz - 1.5, e: cz + 1.5, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);
    addJWallZ(x1, z0, z1, fy1, 1.1, [{ s: cz - 1.5, e: cz + 1.5, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);

    // 1F -> 2F Stair (West side) & 2F Slabs
    const sw = 2.4;
    addRamp(x0 + 0.5, x0 + 0.5 + sw, cz - 3.0, cz + 3.0, fy1, fy2, 'z', palette.occluderConcrete, palette.lineBridge, fy1 - 0.5);
    addJFloorSlab(cx + (sw + 0.6) * 0.5, fy2, cz, size - (sw + 0.6), size, palette.lineBridge);
    addJFloorSlab(x0 + (sw + 0.6) * 0.5, fy2, z0 + (hs - 3.0) * 0.5, sw + 0.6, hs - 3.0, palette.lineBridge);
    addJFloorSlab(x0 + (sw + 0.6) * 0.5, fy2, z1 - (hs - 3.0) * 0.5, sw + 0.6, hs - 3.0, palette.lineBridge);
    addJBox(x0 + sw + 0.6, fy2 + 0.48, cz, 0.2, 0.96, 5.8, palette.occluderDark, palette.lineSlate);
    addJBox(cx, fy2 + 0.48, z0 + 0.14, size, 0.96, 0.24, palette.occluderConcrete, palette.lineSlate);
    addJBox(cx, fy2 + 0.48, z1 - 0.14, size, 0.96, 0.24, palette.occluderConcrete, palette.lineSlate);
    addJBox(x0 + 0.14, fy2 + 0.48, cz, 0.24, 0.96, size, palette.occluderConcrete, palette.lineSlate);
    addJBox(x1 - 0.14, fy2 + 0.48, cz, 0.24, 0.96, size, palette.occluderConcrete, palette.lineSlate);

    // 2F -> 3F Stair (East side) & 3F Platform
    addRamp(x1 - 0.5 - sw, x1 - 0.5, cz - 3.0, cz + 3.0, fy3, fy2, 'z', palette.occluderConcrete, palette.lineBridge, fy2 - 0.5);
    addJFloorSlab(cx - (sw + 0.6) * 0.5, fy3, cz, size - (sw + 0.6), size, palette.lineBridge);
    addJFloorSlab(x1 - (sw + 0.6) * 0.5, fy3, z0 + (hs - 3.0) * 0.5, sw + 0.6, hs - 3.0, palette.lineBridge);
    addJFloorSlab(x1 - (sw + 0.6) * 0.5, fy3, z1 - (hs - 3.0) * 0.5, sw + 0.6, hs - 3.0, palette.lineBridge);
    addJBox(x1 - sw - 0.6, fy3 + 0.48, cz, 0.2, 0.96, 5.8, palette.occluderDark, palette.lineSlate);
    addJBox(cx, fy3 + 0.48, z0 + 0.14, size, 0.96, 0.24, palette.occluderConcrete, palette.lineSlate);
    addJBox(cx, fy3 + 0.48, z1 - 0.14, size, 0.96, 0.24, palette.occluderConcrete, palette.lineSlate);
    addJBox(x0 + 0.14, fy3 + 0.48, cz, 0.24, 0.96, size, palette.occluderConcrete, palette.lineSlate);
    addJBox(x1 - 0.14, fy3 + 0.48, cz, 0.24, 0.96, size, palette.occluderConcrete, palette.lineSlate);
    addJThatchRoof(cx, fy3 + 3.0, cz, size, size, 'x');
  };

  addBambooWatchtower(16, -48, 9);
  addBambooWatchtower(116, 12, 11);

  // Helper for Enterable 1F / 2F Village Huts & Deep-Forest Compounds
  const addVillageHut = (
    cx: number,
    cz: number,
    w: number,
    d: number,
    floorY: number,
    twoStory: boolean,
    ridgeAxis: 'x' | 'z',
    wallOcc: THREE.Material,
    doorDir: 'ns' | 'ew' | 'all'
  ) => {
    const x0 = cx - w * 0.5;
    const x1 = cx + w * 0.5;
    const z0 = cz - d * 0.5;
    const z1 = cz + d * 0.5;
    const wh = 3.2;

    addJFloorSlab(cx, floorY, cz, w, d, palette.lineBridge);
    addJStilts(x0, x1, z0, z1, floorY, 3.6, 3.6);

    const hasN = doorDir === 'ns' || doorDir === 'all';
    const hasS = doorDir === 'ns' || doorDir === 'all';
    const hasW = doorDir === 'ew' || doorDir === 'all';
    const hasE = doorDir === 'ew' || doorDir === 'all';

    if (hasN) addRamp(cx - 1.3, cx + 1.3, z0 - 2.0, z0 + 0.2, jGround(cx, z0 - 2.0), floorY, 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasS) addRamp(cx - 1.3, cx + 1.3, z1 - 0.2, z1 + 2.0, floorY, jGround(cx, z1 + 2.0), 'z', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasW) addRamp(x0 - 2.0, x0 + 0.2, cz - 1.3, cz + 1.3, jGround(x0 - 2.0, cz), floorY, 'x', palette.occluderConcrete, palette.lineBridge, -0.4);
    if (hasE) addRamp(x1 - 0.2, x1 + 2.0, cz - 1.3, cz + 1.3, floorY, jGround(x1 + 2.0, cz), 'x', palette.occluderConcrete, palette.lineBridge, -0.4);

    const opsX = (hasDoor: boolean): Opening[] =>
      hasDoor
        ? [{ s: cx - 1.3, e: cx + 1.3, kind: 'door' }, { s: x0 + 1.4, e: cx - 2.4, kind: 'window' }, { s: cx + 2.4, e: x1 - 1.4, kind: 'window' }]
        : [{ s: cx - 1.6, e: cx + 1.6, kind: 'window' }];
    const opsZ = (hasDoor: boolean): Opening[] =>
      hasDoor
        ? [{ s: cz - 1.3, e: cz + 1.3, kind: 'door' }, { s: z0 + 1.4, e: cz - 2.4, kind: 'window' }, { s: cz + 2.4, e: z1 - 1.4, kind: 'window' }]
        : [{ s: cz - 1.6, e: cz + 1.6, kind: 'window' }];

    addJWallX(x0, x1, z0, floorY, wh, opsX(hasN), wallOcc, palette.lineTeal);
    addJWallX(x0, x1, z1, floorY, wh, opsX(hasS), wallOcc, palette.lineTeal);
    addJWallZ(x0, z0, z1, floorY, wh, opsZ(hasW), wallOcc, palette.lineTeal);
    addJWallZ(x1, z0, z1, floorY, wh, opsZ(hasE), wallOcc, palette.lineTeal);

    if (w >= 12) {
      addJWallZ(cx + 1.6, z0, z1, floorY, wh, [{ s: cz - 1.2, e: cz + 1.2, kind: 'door' }], palette.occluderConcrete, palette.lineSlate);
    }
    addJBox(cx - w * 0.24, floorY + 0.48, cz + d * 0.22, 1.8, 0.96, 1.1, palette.occluderDark, palette.lineSlate);

    if (twoStory) {
      const fy2 = floorY + wh;
      const sx0 = x0 + 0.5;
      const sx1 = x0 + 2.7;
      const sz0 = cz - d * 0.26;
      const sz1 = cz + d * 0.26;
      addRamp(sx0, sx1, sz0, sz1, fy2, floorY, 'z', palette.occluderConcrete, palette.lineBridge, floorY - 0.5);

      addJFloorSlab(cx + 1.35, fy2, cz, w - 2.7, d, palette.lineBridge);
      addJFloorSlab((x0 + sx1) * 0.5, fy2, (z0 + sz0) * 0.5, sx1 - x0, sz0 - z0, palette.lineBridge);
      addJFloorSlab((x0 + sx1) * 0.5, fy2, (sz1 + z1) * 0.5, sx1 - x0, z1 - sz1, palette.lineBridge);
      addJBox(sx1 + 0.1, fy2 + 0.48, cz, 0.2, 0.96, sz1 - sz0, palette.occluderDark, palette.lineSlate);

      const wh2 = 2.95;
      addJWallX(x0, x1, z0, fy2, wh2, [{ s: cx - 1.6, e: cx + 1.6, kind: 'window' }], wallOcc, palette.lineTeal);
      addJWallX(x0, x1, z1, fy2, wh2, [{ s: cx - 1.6, e: cx + 1.6, kind: 'window' }], wallOcc, palette.lineTeal);
      addJWallZ(x0, z0, z1, fy2, wh2, [{ s: cz - 1.6, e: cz + 1.6, kind: 'window' }], wallOcc, palette.lineTeal);
      addJWallZ(x1, z0, z1, fy2, wh2, [{ s: cz - 1.6, e: cz + 1.6, kind: 'window' }], wallOcc, palette.lineTeal);
      addJThatchRoof(cx, fy2 + wh2, cz, w, d, ridgeAxis);
    } else {
      addJThatchRoof(cx, floorY + wh, cz, w, d, ridgeAxis);
    }
  };

  // 7D. Central & Deep-Jungle Compounds (all enterable, 1F–2F)
  addVillageHut(-48, 40, 14, 16, 0.45, true, 'z', palette.occluderConcrete, 'all');    // SW Supply Barn (2F)
  addVillageHut(-52, -44, 14, 14, 0.45, true, 'x', palette.occluderInterior, 'all');   // NW Village Clinic (2F)
  addVillageHut(36, -22, 11, 12, 0.65, false, 'z', palette.occluderConcrete, 'all');   // E Stilt Hut N (1F)
  addVillageHut(48, 14, 12, 12, 0.65, true, 'x', palette.occluderInterior, 'all');     // E Stilt Hut C (2F)
  addVillageHut(30, 46, 11, 10, 0.60, false, 'x', palette.occluderConcrete, 'ns');     // SE River Hut (1F)
  addVillageHut(-18, 60, 12, 10, 0.45, false, 'x', palette.occluderConcrete, 'ns');    // S Trail Guard Hut (1F)
  addVillageHut(54, -48, 11, 11, 0.45, false, 'z', palette.occluderInterior, 'ew');    // NE Outpost (1F)

  // Outer Deep-Forest Outposts & Hidden Camps across the expanded 430m Vietnamese Jungle
  addVillageHut(-118, -16, 15, 16, 0.45, true, 'z', palette.occluderInterior, 'all');  // Far West 2F Colonial Outpost
  addVillageHut(-108, -96, 12, 12, 0.55, false, 'x', palette.occluderConcrete, 'all'); // Far NW Hidden Camp Hut
  addVillageHut(-104, 98, 14, 14, 0.50, true, 'x', palette.occluderConcrete, 'all');   // Far SW 2F Bamboo Depot
  addVillageHut(96, -102, 12, 11, 0.55, false, 'z', palette.occluderConcrete, 'ns');   // Far NE Riverbank Hut
  addVillageHut(98, 96, 12, 12, 0.50, false, 'x', palette.occluderInterior, 'all');    // Far SE Supply Hut

  // Open-Sided Bamboo Market & Trail Pavilions
  for (const [mx, mz] of [[-20, -32], [22, 26], [-84, 38], [82, -52]] as Array<[number, number]>) {
    addJFloorSlab(mx, 0.35, mz, 7.2, 7.2, palette.lineBridge);
    // Ramp length grows with the drop to the ground so the slope stays under ~0.35 m/m.
    const lenS = Math.max(1.4, (0.35 - jGround(mx, mz + 4.8)) / 0.35);
    const lenN = Math.max(1.4, (0.35 - jGround(mx, mz - 4.8)) / 0.35);
    addRamp(mx - 1.5, mx + 1.5, mz + 3.4, mz + 3.4 + lenS, 0.35, jGround(mx, mz + 3.4 + lenS), 'z', palette.occluderConcrete, palette.lineBridge, -1.2);
    addRamp(mx - 1.5, mx + 1.5, mz - 3.4 - lenN, mz - 3.4, jGround(mx, mz - 3.4 - lenN), 0.35, 'z', palette.occluderConcrete, palette.lineBridge, -1.2);
    for (const px of [mx - 3.3, mx + 3.3]) {
      for (const pz of [mz - 3.3, mz + 3.3]) {
        addJBox(px, 0.35 + 1.5, pz, 0.34, 3.0, 0.34, palette.occluderDark, palette.lineSlate);
      }
    }
    addJBox(mx, 0.35 + 0.48, mz, 2.8, 0.96, 1.1, palette.occluderDark, palette.lineSlate);
    addJThatchRoof(mx, 0.35 + 3.0, mz, 7.2, 7.2, 'x');
  }

  // Jungle Trail Log Barricades, Fallen Giant Logs & Mossy Limestone Karst Boulders
  for (const [lx, lz, rot] of [
    [-15, 0, 0],
    [17, -2, 0],
    [-24, 16, 1],
    [25, -36, 1],
    [0, -58, 0],
    [6, 50, 0],
    [-64, -14, 1],
    [68, -12, 1],
    [-86, -54, 0],
    [-76, 68, 1],
    [78, 56, 0],
    [88, -22, 1],
    [-42, -96, 0],
    [44, 102, 0],
    [-138, 34, 1],
    [138, -36, 1],
  ] as Array<[number, number, number]>) {
    const lw = rot === 0 ? 5.2 : 1.05;
    const ld = rot === 0 ? 1.05 : 5.2;
    const gy0 = groundHeightAt('jungle', lx - lw * 0.45, lz - ld * 0.45);
    const gy1 = groundHeightAt('jungle', lx + lw * 0.45, lz + ld * 0.45);
    const gyMid = groundHeightAt('jungle', lx, lz);
    const minGy = Math.min(gy0, gy1, gyMid) - 0.35;
    const maxTopY = Math.max(gy0, gy1, gyMid) + 1.05;
    const logH = maxTopY - minGy;
    addJBox(lx, minGy + logH * 0.5, lz, lw, logH, ld, palette.occluderDark, palette.lineSlate, {
      walkableTop: true,
      minSupportY: minGy + 0.3,
    });
  }

  // Mossy Karst Limestone Outcrops scattered through the deep jungle
  for (const [kx, kz, kw, kh, kd] of [
    [-74, -28, 4.6, 2.8, 3.8],
    [-82, 14, 5.2, 3.2, 4.2],
    [72, 34, 4.8, 2.6, 4.4],
    [68, -74, 5.5, 3.4, 4.0],
    [-68, 86, 4.4, 2.4, 3.6],
    [34, -88, 5.0, 2.9, 3.8],
    [-132, -56, 5.6, 3.5, 4.8],
    [134, 58, 5.4, 3.3, 4.6],
    [-32, 114, 5.0, 2.8, 4.2],
    [40, -122, 5.2, 3.0, 4.0],
  ] as Array<[number, number, number, number, number]>) {
    const gyMid = groundHeightAt('jungle', kx, kz);
    const minGy = Math.min(
      gyMid,
      groundHeightAt('jungle', kx - kw * 0.42, kz - kd * 0.42),
      groundHeightAt('jungle', kx + kw * 0.42, kz + kd * 0.42)
    ) - 0.45;
    const maxGy = Math.max(
      gyMid,
      groundHeightAt('jungle', kx - kw * 0.42, kz + kd * 0.42),
      groundHeightAt('jungle', kx + kw * 0.42, kz - kd * 0.42)
    );
    const topY = Math.max(gyMid + kh * 0.92, maxGy + kh * 0.55);
    const rockH = topY - minGy;
    addJBox(kx, minGy + rockH * 0.5, kz, kw, rockH, kd, palette.occluderConcrete, palette.lineSlate, {
      walkableTop: true,
      minSupportY: topY - 0.7,
    });
  }

  // Flush batched Jungle boxes into InstancedMesh
  const jUnitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const jByMat = new Map<THREE.Material, JBox[]>();
  const jDummy = new THREE.Object3D();
  for (const b of jBoxes) {
    let arr = jByMat.get(b.mat);
    if (!arr) {
      arr = [];
      jByMat.set(b.mat, arr);
    }
    arr.push(b);
  }
  jByMat.forEach((items, mat) => {
    const inst = new THREE.InstancedMesh(jUnitBox, mat, items.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    items.forEach((b, idx) => {
      jDummy.position.set(b.cx, b.cy, b.cz);
      jDummy.rotation.set(b.rx ?? 0, b.ry ?? 0, b.rz ?? 0);
      jDummy.scale.set(b.w, b.h, b.d);
      jDummy.updateMatrix();
      inst.setMatrixAt(idx, jDummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  supplyPoints.push(
    { id: 'sup-jg-longhouse', x: -38.0, y: 0.75, z: -8.0 },
    { id: 'sup-jg-tower', x: 16.0, y: 0.25, z: -48.0 },
    { id: 'sup-jg-sw-barn', x: -48.0, y: 0.45, z: 40.0 },
    { id: 'sup-jg-east-hut', x: 48.0, y: 0.65, z: 14.0 },
    { id: 'sup-jg-market-n', x: -20.0, y: 0.35, z: -32.0 },
    { id: 'sup-jg-market-s', x: 22.0, y: 0.35, z: 26.0 },
    { id: 'sup-jg-far-west', x: -118.0, y: 0.45, z: -16.0 },
    { id: 'sup-jg-far-east', x: 116.0, y: 0.25, z: 12.0 }
  );

  waypoints.push(
    new THREE.Vector3(-38, 0.75, -8),
    new THREE.Vector3(-42, 4.15, 2),
    new THREE.Vector3(-24, 0, -4),
    new THREE.Vector3(-9, 0.55, -76),
    new THREE.Vector3(-1, 0.55, -18),
    new THREE.Vector3(14.5, 0.55, 24),
    new THREE.Vector3(13, 0.55, 82),
    new THREE.Vector3(16, 0.25, -48),
    new THREE.Vector3(16, 3.65, -48),
    new THREE.Vector3(16, 7.05, -48),
    new THREE.Vector3(-48, 0.45, 40),
    new THREE.Vector3(-46, 3.85, 40),
    new THREE.Vector3(-52, 0.45, -44),
    new THREE.Vector3(36, 0.65, -22),
    new THREE.Vector3(48, 0.65, 14),
    new THREE.Vector3(30, 0.60, 46),
    new THREE.Vector3(-18, 0.45, 60),
    new THREE.Vector3(54, 0.45, -48),
    new THREE.Vector3(-118, 0.45, -16),
    new THREE.Vector3(-116, 3.85, -16),
    new THREE.Vector3(-108, 0.55, -96),
    new THREE.Vector3(-104, 0.50, 98),
    new THREE.Vector3(116, 0.25, 12),
    new THREE.Vector3(116, 7.05, 12),
    new THREE.Vector3(96, 0.55, -102),
    new THREE.Vector3(98, 0.50, 96),
    new THREE.Vector3(-84, 0.35, 38),
    new THREE.Vector3(82, 0.35, -52),
    new THREE.Vector3(-20, 0.35, -32),
    new THREE.Vector3(22, 0.35, 26),
    new THREE.Vector3(8, -1.5, 2)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(-92, groundHeightAt('jungle', -92, 88), 88),
    playerYawDefault: -0.74,
    allyFlagPos: new THREE.Vector3(-104, 0.50, 98),
    enemyFlagPos: new THREE.Vector3(96, 0.55, -102),
    allyBotSpawns: [
      new THREE.Vector3(-98, groundHeightAt('jungle', -98, 76), 76),
      new THREE.Vector3(-80, groundHeightAt('jungle', -80, 94), 94),
      new THREE.Vector3(-48, 0.45, 40),
      new THREE.Vector3(-18, 0.45, 60),
      new THREE.Vector3(-118, 0.45, -16),
      new THREE.Vector3(-40, 0.75, 2),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(96, 0.55, -102),
      new THREE.Vector3(116, 7.05, 12),
      new THREE.Vector3(16, 7.05, -48),
      new THREE.Vector3(54, 0.45, -48),
      new THREE.Vector3(36, 0.65, -22),
      new THREE.Vector3(48, 0.65, 14),
      new THREE.Vector3(-108, 0.55, -96),
      new THREE.Vector3(98, 0.50, 96),
      new THREE.Vector3(-42, 4.15, 2),
      new THREE.Vector3(78, groundHeightAt('jungle', 78, -68), -68),
    ],
    domZones: [
      { id: 'A', label: tx('西高床集落・長屋', 'West stilt village'), pos: new THREE.Vector3(-40, 0.75, -4), radius: 5.5 },
      { id: 'B', label: tx('南木橋の川辺', 'South bridge riverside'), pos: new THREE.Vector3(14.5, 0.55, 24), radius: 5.2 },
      { id: 'C', label: tx('東密林・通信櫓', 'East radio tower'), pos: new THREE.Vector3(116, 0.25, 12), radius: 5.5 },
    ],
    extractStartPos: new THREE.Vector3(-92, groundHeightAt('jungle', -92, 88), 88),
    extractIntelPositions: [
      new THREE.Vector3(-118, 3.85, -16),
      new THREE.Vector3(16, 7.05, -48),
      new THREE.Vector3(116, 7.05, 12),
    ],
    extractHelipadPos: new THREE.Vector3(-1, 0.55, -18),
    defenseCorePos: new THREE.Vector3(-40, 0.75, -6),
    foxhuntStartPos: new THREE.Vector3(96, 0.55, -102),
    foxhuntStartYaw: 0.78,
    foxhuntExtractPos: new THREE.Vector3(-104, 0.50, 98),
    orbitTarget: new THREE.Vector3(0, 4.0, 0),
    // (review) CTF flags pinned to where the automatic placement put them before the review added
    // waypoints, so the objectives stay as they were
    ctfFlagSites: [
      new THREE.Vector3(-24, 0, -4),
      new THREE.Vector3(-118, 0.45, -16),
      new THREE.Vector3(13, 0.55, 82),
      new THREE.Vector3(116, 7.05, 12),
      new THREE.Vector3(-9, 0.55, -76),
      new THREE.Vector3(36, 0.65, -22),
    ],
  };
}

export function dressJungle(ctx: JungleBuildContext): void {
  const { palette: P, group, waypoints, trackGeo } = ctx;
  const kit = createBuildKit(ctx);
  const { box } = kit;
  const gh = (x: number, z: number) => groundHeightAt('jungle', x, z);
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
  const olive = mk({ color: 0x4a5236, metalness: 0.35, roughness: 0.7 });
  const burnt = mk({ color: 0x24221e, metalness: 0.2, roughness: 0.9 });
  const glass = mk({ color: 0x2a3438, metalness: 0.6, roughness: 0.3 });
  const mossStone = P.rockGrey;
  const mossDark = mk({ color: 0x55603f, roughness: 1 });
  const chute = mk({ color: 0x7d8458, roughness: 0.95, side: THREE.DoubleSide });
  const boatWood = mk({ color: 0x5d4128, roughness: 0.9 });
  const canopyMat = mk({ color: 0x8a6e3c, roughness: 0.95, side: THREE.DoubleSide });
  const streamC = (z: number) => Math.sin(z * 0.028) * 14.0 + Math.cos(z * 0.014) * 6.0;

  // Crashed helicopter: fuselage on its side in a scar of broken trees, tail boom snapped, rotor blades
  {
    const C = JUNGLE_CRASH;
    const y = gyMin(C.x - 5, C.x + 5, C.z - 2, C.z + 2) - 0.2;
    // fuselage (cabin + nose), tilted visual on a box collider
    box(C.x - 3.4, C.x + 2.6, y, y + 2.3, C.z - 1.3, C.z + 1.3, olive);
    box(C.x + 2.6, C.x + 4.2, y + 0.3, y + 1.9, C.z - 1.1, C.z + 1.1, olive);
    box(C.x + 4.2, C.x + 4.25, y + 0.9, y + 1.8, C.z - 0.9, C.z + 0.9, glass, { collide: false, shadow: false });
    box(C.x - 1.2, C.x + 1.6, y + 0.6, y + 1.9, C.z + 1.3, C.z + 1.32, burnt, { collide: false, shadow: false }); // open door
    box(C.x - 1.0, C.x + 0.6, y + 2.3, y + 2.9, C.z - 0.6, C.z + 0.6, olive); // engine housing
    // tail boom broken off and lying at an angle (visual) with a collider under it
    const boom = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.5, 0.7, 0.7)), olive);
    boom.position.set(C.x - 7.0, y + 0.6, C.z + 1.6);
    boom.rotation.set(0, 0.35, 0.12);
    boom.castShadow = true;
    group.add(boom);
    solid(C.x - 10.2, C.x - 3.6, y, y + 1.1, C.z + 0.4, C.z + 2.9);
    const fin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.15, 1.6, 1.0)), olive);
    fin.position.set(C.x - 10.0, y + 1.3, C.z + 2.7);
    fin.rotation.y = 0.35;
    group.add(fin);
    // rotor blades: one bent over the fuselage, one in the undergrowth
    for (const [bx, bz, rot, by] of [[C.x - 0.2, C.z, 0.5, 3.0], [C.x + 3.0, C.z - 4.5, -0.3, 0.25]] as const) {
      const blade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.0, 0.06, 0.45)), burnt);
      blade.position.set(bx, y + by, bz);
      blade.rotation.set(0.08, rot, 0.1);
      group.add(blade);
    }
    // debris and scattered crates
    box(C.x + 6, C.x + 7.2, y + 0.2, y + 1.0, C.z - 2.4, C.z - 1.4, P.crateWood);
    box(C.x - 2, C.x - 0.8, y + 0.2, y + 0.9, C.z - 3.6, C.z - 2.8, burnt);
    waypoints.push(gw(C.x + 1, C.z - 5), gw(C.x - 6, C.z + 6));
  }

  // Overgrown temple ruins: stone platform with steps, broken pillars, a central shrine tower, fallen blocks
  {
    const T = JUNGLE_TEMPLE;
    const y = gyMin(T.x - T.half, T.x + T.half, T.z - T.half, T.z + T.half) - 0.2;
    const top = y + 0.2 + T.h;
    box(T.x - T.half, T.x + T.half, y - 0.5, top, T.z - T.half, T.z + T.half, mossStone, { walk: true, minSupportY: y - 0.4 });
    ctx.addRamp(T.x - 1.8, T.x + 1.8, T.z - T.half - 3.2, T.z - T.half + 0.1, gh(T.x, T.z - T.half - 3.2), top, 'z', mossStone, P.lineBridge, y - 0.6);
    ctx.addRamp(T.x - T.half - 3.2, T.x - T.half + 0.1, T.z - 1.8, T.z + 1.8, gh(T.x - T.half - 3.2, T.z), top, 'x', mossStone, P.lineBridge, y - 0.6);
    // side plates along both steps (a walker can't step onto a ramp from the side)
    for (const sx of [T.x - 1.9, T.x + 1.8]) box(sx, sx + 0.1, gh(T.x, T.z - T.half - 3.2) - 0.3, top + 0.6, T.z - T.half - 3.2, T.z - T.half, mossStone, { shadow: false });
    for (const sz of [T.z - 1.9, T.z + 1.8]) box(T.x - T.half - 3.2, T.x - T.half, gh(T.x - T.half - 3.2, T.z) - 0.3, top + 0.6, sz, sz + 0.1, mossStone, { shadow: false });
    // shrine tower in the middle (stacked, stepped), solid
    box(T.x - 2.2, T.x + 2.2, top, top + 2.4, T.z + 0.2, T.z + 4.6, mossStone);
    box(T.x - 1.7, T.x + 1.7, top + 2.4, top + 4.0, T.z + 0.7, T.z + 4.1, mossStone);
    box(T.x - 1.1, T.x + 1.1, top + 4.0, top + 5.2, T.z + 1.3, T.z + 3.5, mossDark);
    box(T.x - 0.6, T.x + 0.6, top + 0.6, top + 2.0, T.z + 0.15, T.z + 0.2, burnt, { collide: false, shadow: false }); // doorway
    // broken pillars at the corners (different heights) and fallen drums
    for (const [px, pz, h] of [[-4.6, -4.6, 2.6], [4.6, -4.6, 1.2], [-4.6, 4.6, 0.8], [4.6, 4.6, 3.1]] as const) {
      box(T.x + px - 0.45, T.x + px + 0.45, top, top + h, T.z + pz - 0.45, T.z + pz + 0.45, h > 2 ? mossStone : mossDark);
    }
    box(T.x + 7.5, T.x + 9.0, gh(T.x + 8, T.z + 2) - 0.2, gh(T.x + 8, T.z + 2) + 0.8, T.z + 1.2, T.z + 2.4, mossStone);
    box(T.x + 2.0, T.x + 3.4, top, top + 0.7, T.z - 3.6, T.z - 2.6, mossDark);
    waypoints.push(new THREE.Vector3(T.x - 2.5, top, T.z - 3), gw(T.x + 2, T.z - T.half - 6));
  }

  // Airdropped supply cache: crates on a pallet, the parachute canopy draped beside it
  {
    const A = JUNGLE_AIRDROP;
    const y = gyMin(A.x - 1.5, A.x + 1.5, A.z - 1.2, A.z + 1.2);
    box(A.x - 1.5, A.x + 1.5, y, y + 0.2, A.z - 1.2, A.z + 1.2, P.timberWood);
    box(A.x - 1.4, A.x + 0.1, y + 0.2, y + 1.4, A.z - 1.1, A.z + 1.1, P.crateWood);
    box(A.x + 0.2, A.x + 1.4, y + 0.2, y + 1.0, A.z - 1.0, A.z + 0.6, P.crateWood);
    const g = trackGeo(new THREE.PlaneGeometry(7, 5, 8, 6));
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.35 * Math.sin(pos.getX(i) * 1.7) * Math.cos(pos.getY(i) * 1.3) + 0.4);
    g.computeVertexNormals();
    const c = new THREE.Mesh(g, chute);
    c.rotation.x = -Math.PI / 2;
    c.position.set(A.x + 4.5, y + 0.1, A.z + 1.0);
    group.add(c);
    waypoints.push(gw(A.x - 3, A.z + 3));
  }

  // Sampan moored at the bank, and stepping stones across the stream
  {
    const S = JUNGLE_SAMPAN;
    const sx = streamC(S.z) + S.off;
    const sy = -1.35;
    const hull = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 6.4, 10, 1, true, Math.PI / 2, Math.PI)), boatWood);
    hull.material = boatWood;
    hull.rotation.x = -Math.PI / 2; // the open half of the cylinder faces up: a hull, not a roof
    hull.scale.set(1, 1, 0.6);
    hull.position.set(sx, sy + 0.5, S.z);
    group.add(hull);
    box(sx - 0.7, sx + 0.7, sy, sy + 0.6, S.z - 3.0, S.z + 3.0, boatWood, { collide: true, shadow: false });
    const roof = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.85, 0.85, 2.4, 10, 1, true, -Math.PI / 2, Math.PI)), canopyMat);
    roof.rotation.x = Math.PI / 2;
    roof.rotation.order = 'XYZ';
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(sx, sy + 0.65, S.z + 0.4);
    group.add(roof);
    const stoneGeo = trackGeo(new THREE.CylinderGeometry(0.7, 0.85, 0.5, 9));
    for (const [z, offs] of JUNGLE_STONES) {
      for (const o of offs) {
        const x = streamC(z) + o;
        const yy = gh(x, z);
        const st = new THREE.Mesh(stoneGeo, mossStone);
        st.position.set(x, yy + 0.15, z);
        group.add(st);
        solid(x - 0.6, x + 0.6, yy - 0.3, yy + 0.38, z - 0.6, z + 0.6);
      }
    }
  }

  // Village life (finishing): fire pit, water jars, fishing nets drying by the river hut, a hammock, a
  // clothesline, lanterns on the longhouse veranda, a trail signpost
  {
    const jarMat = mk({ color: 0x8a4e2c, roughness: 0.8 });
    const netMat = mk({ color: 0x3a3a30, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.7 });
    const cloth = [mk({ color: 0x3b5d8a, roughness: 0.9, side: THREE.DoubleSide }), mk({ color: 0xb8a070, roughness: 0.9, side: THREE.DoubleSide }), mk({ color: 0x8a3a2e, roughness: 0.9, side: THREE.DoubleSide })];
    const lantern = mk({ color: 0xd44a2a, emissive: 0x5a1a08, roughness: 0.6 });
    const wood = P.darkTimber;
    // fire pit: ring of stones, charred logs (stones collide low)
    {
      const fx = -22, fz = 9, fy = gh(fx, fz);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const sx = fx + Math.cos(a) * 1.0, sz = fz + Math.sin(a) * 1.0;
        box(sx - 0.2, sx + 0.2, fy - 0.1, fy + 0.25, sz - 0.2, sz + 0.2, mossStone, { collide: false });
      }
      solid(fx - 1.2, fx + 1.2, fy - 0.1, fy + 0.25, fz - 1.2, fz + 1.2);
      box(fx - 0.6, fx + 0.6, fy, fy + 0.15, fz - 0.1, fz + 0.1, burnt, { collide: false });
      box(fx - 0.1, fx + 0.1, fy, fy + 0.15, fz - 0.6, fz + 0.6, burnt, { collide: false });
      // log benches either side
      box(fx - 3.4, fx - 2.6, fy - 0.1, fy + 0.45, fz - 1.5, fz + 1.5, P.timberWood);
      box(fx + 2.6, fx + 3.4, fy - 0.1, fy + 0.45, fz - 1.5, fz + 1.5, P.timberWood);
    }
    // water jars by the huts
    const jarGeo = trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 12));
    for (const [jx, jz] of [[-42, 49.6], [-41.1, 49.9], [53.4, 21.4], [52.6, 21.8], [-120, -7], [90.5, 92]]) {
      const jy = gh(jx, jz);
      const j = new THREE.Mesh(jarGeo, jarMat);
      j.position.set(jx, jy + 0.45, jz);
      j.castShadow = true;
      group.add(j);
      solid(jx - 0.4, jx + 0.4, jy - 0.1, jy + 0.9, jz - 0.4, jz + 0.4);
    }
    // fishing nets drying on poles by the river hut
    {
      const nx = 21, z0 = 37.5, z1 = 44.5;
      for (const z of [z0, z1]) box(nx - 0.07, nx + 0.07, gh(nx, z) - 0.3, gh(nx, z) + 2.4, z - 0.07, z + 0.07, wood);
      box(nx - 0.04, nx + 0.04, gh(nx, z0) + 2.3, gh(nx, z0) + 2.38, z0, z1, wood, { collide: false });
      const net = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(z1 - z0 - 0.3, 2.0, 6, 3)), netMat);
      net.rotation.y = Math.PI / 2;
      net.position.set(nx, gh(nx, (z0 + z1) / 2) + 1.3, (z0 + z1) / 2);
      group.add(net);
      ctx.concealAreas?.push({ minX: nx - 1.0, maxX: nx + 1.0, minY: gh(nx, z0) - 0.5, maxY: gh(nx, z0) + 2.3, minZ: z0, maxZ: z1 });
    }
    // hammock between two posts by the clinic
    {
      const hx = -62.5, z0 = -41, z1 = -36.5;
      for (const z of [z0, z1]) box(hx - 0.1, hx + 0.1, gh(hx, z) - 0.3, gh(hx, z) + 1.9, z - 0.1, z + 0.1, wood);
      const sag = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.45, z1 - z0 - 0.5, 10, 1, true, Math.PI / 2, Math.PI)), cloth[1]);
      sag.rotation.x = -Math.PI / 2;
      sag.position.set(hx, gh(hx, (z0 + z1) / 2) + 1.15, (z0 + z1) / 2);
      group.add(sag);
    }
    // clothesline by the guard hut
    {
      const cz = 63, x0 = -10.5, x1 = -5.5;
      for (const x of [x0, x1]) box(x - 0.06, x + 0.06, gh(x, cz) - 0.3, gh(x, cz) + 2.0, cz - 0.06, cz + 0.06, wood);
      box(x0, x1, gh(x0, cz) + 1.95, gh(x0, cz) + 1.97, cz - 0.01, cz + 0.01, wood, { collide: false });
      for (let k = 0; k < 4; k++) {
        const g = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.8, 0.9)), cloth[k % 3]);
        g.position.set(x0 + 0.8 + k * 1.15, gh(x0, cz) + 1.5, cz);
        group.add(g);
      }
    }
    // lanterns hanging from the longhouse veranda eaves (east side, x −34..−30.8)
    for (const lz of [-8.5, 0.5]) {
      box(-31.3, -31.28, 2.6, 3.4, lz - 0.01, lz + 0.01, wood, { collide: false, shadow: false });
      const l = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 10, 8)), lantern);
      l.scale.set(1, 1.3, 1);
      l.position.set(-31.3, 2.45, lz);
      group.add(l);
    }
    // trail signpost at the fork west of the village
    {
      const sx = -80, sz = -10, sy = gh(sx, sz);
      box(sx - 0.08, sx + 0.08, sy - 0.2, sy + 2.2, sz - 0.08, sz + 0.08, wood);
      const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.3, 0.05)), P.timberWood);
      arm.position.set(sx - 0.55, sy + 1.9, sz);
      arm.rotation.y = 0.2;
      group.add(arm);
      const arm2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 0.3, 0.05)), P.timberWood);
      arm2.position.set(sx + 0.2, sy + 1.5, sz - 0.5);
      arm2.rotation.y = 1.6;
      group.add(arm2);
    }
  }

  // Sandbag positions at the far west outpost and the north-east outpost
  for (const [x0, x1, z0, z1] of JUNGLE_SANDBAGS) {
    const y = gyMin(x0, x1, z0, z1) - 0.1;
    box(x0, x1, y, y + 1.1, z0, z1, P.hescoFill);
  }

  kit.flush();
}
