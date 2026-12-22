/**
 * 3層大型複合オフィスビル (complex): 88 × 76 m three-storey office complex with the outer campus — atrium
 * lobby, four stair cores, wide corridors, office floors, 3F roof terrace.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressComplex below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { resolveSurfaceMaterial } from '../materials';
import { createBuildKit } from './buildKit';
import { addLaneRails, type ZLane } from './rampRails';
import { addOfficeFurniture } from './officeFurniture';
import { finishComplex } from './officeFinish';
import { COMPLEX_DESKS, COMPLEX_LIGHTS, COMPLEX_PLANTS } from '../complexLayout';
import { tx } from '../../i18n';

export type ComplexBuildContext = HarborBuildContext;

export function buildComplex(ctx: ComplexBuildContext): MetroAnchors {
  const { palette, group, colliders, walkables, supplyPoints, waypoints, trackGeo, addRamp, addShippingContainer } = ctx;
  dressComplex(ctx);
  // =========================================================================
  // MAP 6: COMPLEX — Wide 3-Story Low-Rise Corporate Building & Campus Courtyard
  // Building: 88m x 76m (X: -44..+44, Z: -38..+38), Heights: 1F (0m), 2F (4m), 3F (8m..12m)
  // Playable Courtyard Perimeter: +-55.2m with exterior staircases, containers & barriers
  // =========================================================================
  const FLOOR_H = 4.0;
  const NUM_FLOORS = 3; // 1F (0.0m), 2F (4.0m), 3F (8.0m)
  const SLAB_THICK = 0.28;

  interface ComplexBox {
    cx: number;
    cy: number;
    cz: number;
    w: number;
    h: number;
    d: number;
    mat: THREE.Material;
  }
  const complexBoxes: ComplexBox[] = [];
  const addCBox = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    occluder: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    options?: { collide?: boolean; walkableTop?: boolean; minSupportY?: number }
  ) => {
    complexBoxes.push({
      cx,
      cy,
      cz,
      w,
      h,
      d,
      mat: resolveSurfaceMaterial(palette, occluder, lineMat, 'complex'),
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

  const addCFloorSlab = (cx: number, floorY: number, cz: number, w: number, d: number, lmat: THREE.LineBasicMaterial) => {
    addCBox(cx, floorY - SLAB_THICK * 0.5, cz, w, SLAB_THICK, d, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: floorY - 0.9,
    });
  };

  const addCRoomBox = (
    cx: number,
    floorY: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    occluder: THREE.Material,
    lmat: THREE.LineBasicMaterial,
    walkableTop = false
  ) => {
    addCBox(cx, floorY + h * 0.5, cz, w, h, d, occluder, lmat, {
      collide: true,
      walkableTop,
      minSupportY: walkableTop ? floorY + h - 0.6 : undefined,
    });
  };

  // 6A. Surrounding Low/Mid-Rise Business Park Skyline
  let cSeed = 61423;
  const cRand = () => {
    cSeed = (cSeed * 1664525 + 1013904223) >>> 0;
    return cSeed / 4294967296;
  };
  const skyColors = [palette.lineSlate, palette.lineCyan, palette.lineTeal, palette.lineAmber];
  for (let i = 0; i < 72; i++) {
    const dist = 76 + cRand() * 260;
    const ang = cRand() * Math.PI * 2;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const sw = 14 + cRand() * 24;
    const sd = 14 + cRand() * 24;
    const sh = 10 + cRand() * 26;
    addCBox(
      sx,
      sh * 0.5,
      sz,
      sw,
      sh,
      sd,
      i % 2 === 0 ? palette.occluderConcrete : palette.occluderDark,
      skyColors[i % skyColors.length],
      { collide: false }
    );
  }

  // 6B. Outer Campus Perimeter Walls (+-56m) & Courtyard Tactical Props
  addCBox(0, 1.4, -56, 113, 2.8, 0.8, palette.occluderConcrete, palette.lineSlate);
  addCBox(0, 1.4, 56, 113, 2.8, 0.8, palette.occluderConcrete, palette.lineSlate);
  addCBox(-56, 1.4, 0, 0.8, 2.8, 112, palette.occluderConcrete, palette.lineSlate);
  addCBox(56, 1.4, 0, 0.8, 2.8, 112, palette.occluderConcrete, palette.lineSlate);

  // Courtyard Containers & Tactical Concrete Cover
  addShippingContainer(-49.8, -22.0, 0, false, palette.lineTeal, 0);
  addShippingContainer(49.8, 22.0, 0, false, palette.lineAmber, 0);
  addShippingContainer(-24.0, -49.5, Math.PI * 0.5, false, palette.lineCyan, 0);
  addShippingContainer(24.0, 49.5, Math.PI * 0.5, false, palette.lineTeal, 0);

  for (const bx of [-12.0, 12.0, -32.0, 32.0]) {
    addCRoomBox(bx, 0, 43.5, 4.2, 1.2, 1.1, palette.occluderConcrete, palette.lineAmber, true);
    addCRoomBox(bx, 0, -43.5, 4.2, 1.2, 1.1, palette.occluderConcrete, palette.lineCyan, true);
  }
  for (const bz of [-18.0, 18.0]) {
    addCRoomBox(-49.5, 0, bz, 1.1, 1.2, 4.2, palette.occluderConcrete, palette.lineSlate, true);
    addCRoomBox(49.5, 0, bz, 1.1, 1.2, 4.2, palette.occluderConcrete, palette.lineSlate, true);
  }

  // Exterior 1F <-> 2F Campus Staircases & Cantilevered Balconies (West & East)
  // West Exterior Stair: S (+6.5) = 0.06m -> N (-6.5) = 4.0m
  addRamp(-47.6, -44.0, -6.5, 6.5, FLOOR_H, 0.06, 'z', palette.occluderMetal, palette.lineTeal, -0.5);
  addCFloorSlab(-45.8, FLOOR_H, -8.5, 3.6, 4.0, palette.lineTeal);
  addCRoomBox(-47.5, FLOOR_H, -8.5, 0.24, 1.08, 4.0, palette.occluderMetal, palette.lineTeal);
  addCRoomBox(-45.8, FLOOR_H, -10.4, 3.6, 1.08, 0.24, palette.occluderMetal, palette.lineTeal);
  addCRoomBox(-47.5, 0, 0, 0.22, 4.8, 13.0, palette.occluderMetal, palette.lineSlate);

  // East Exterior Stair: N (-6.5) = 0.06m -> S (+6.5) = 4.0m
  addRamp(44.0, 47.6, -6.5, 6.5, 0.06, FLOOR_H, 'z', palette.occluderMetal, palette.lineCyan, -0.5);
  addCFloorSlab(45.8, FLOOR_H, 8.5, 3.6, 4.0, palette.lineCyan);
  addCRoomBox(47.5, FLOOR_H, 8.5, 0.24, 1.08, 4.0, palette.occluderMetal, palette.lineCyan);
  addCRoomBox(45.8, FLOOR_H, 10.4, 3.6, 1.08, 0.24, palette.occluderMetal, palette.lineCyan);
  addCRoomBox(47.5, 0, 0, 0.22, 4.8, 13.0, palette.occluderMetal, palette.lineSlate);

  // 6C. Structural Perimeter Columns (1F..3F)
  const fullBldgH = NUM_FLOORS * FLOOR_H;
  for (const px of [-44, -33, -22, -11.5, 0, 11.5, 22, 33, 44]) {
    addCBox(px, fullBldgH * 0.5, -38, 0.6, fullBldgH, 0.6, palette.occluderMetal, palette.lineCyan);
    const southColH = Math.abs(px) >= 44 ? fullBldgH : 2 * FLOOR_H + 1.25;
    addCBox(px, southColH * 0.5, 38, 0.6, southColH, 0.6, palette.occluderMetal, palette.lineCyan);
  }
  for (const pz of [-28.5, -19, -9.5, 0, 9.5, 19, 28.5]) {
    for (const px of [-44, 44]) {
      const colH = pz > 10 ? 2 * FLOOR_H + 1.25 : fullBldgH;
      addCBox(px, colH * 0.5, pz, 0.6, colH, 0.6, palette.occluderMetal, palette.lineCyan);
    }
  }

  // 6D. Build 1F, 2F, 3F Slabs, Stairwells, Wide Corridors & Interiors
  const floorAccents = [palette.lineCyan, palette.lineTeal, palette.lineAmber];
  const DOOR_H = 2.65;
  const WALL_T = 0.28;

  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = f * FLOOR_H;
    const accent = floorAccents[f];
    const fullWallH = FLOOR_H - SLAB_THICK;

    const addCDoorWallX = (
      x1: number,
      x2: number,
      z: number,
      doors: Array<[number, number]>,
      lmat: THREE.LineBasicMaterial,
      wh: number = fullWallH,
      occ: THREE.Material = palette.occluderInterior
    ) => {
      const sorted = [...doors].sort((a, b) => a[0] - b[0]);
      let cur = x1;
      for (const [d0, d1] of sorted) {
        const ds = Math.max(x1, d0);
        const de = Math.min(x2, d1);
        if (ds - cur > 0.14) {
          addCRoomBox((cur + ds) * 0.5, fy, z, ds - cur, wh, WALL_T, occ, lmat);
        }
        if (de - ds > 0.14 && wh > DOOR_H + 0.12) {
          addCBox((ds + de) * 0.5, fy + (DOOR_H + wh) * 0.5, z, de - ds, wh - DOOR_H, WALL_T, occ, lmat);
        }
        cur = Math.max(cur, de);
      }
      if (x2 - cur > 0.14) {
        addCRoomBox((cur + x2) * 0.5, fy, z, x2 - cur, wh, WALL_T, occ, lmat);
      }
    };

    const addCDoorWallZ = (
      x: number,
      z1: number,
      z2: number,
      doors: Array<[number, number]>,
      lmat: THREE.LineBasicMaterial,
      wh: number = fullWallH,
      occ: THREE.Material = palette.occluderInterior
    ) => {
      const sorted = [...doors].sort((a, b) => a[0] - b[0]);
      let cur = z1;
      for (const [d0, d1] of sorted) {
        const ds = Math.max(z1, d0);
        const de = Math.min(z2, d1);
        if (ds - cur > 0.14) {
          addCRoomBox(x, fy, (cur + ds) * 0.5, WALL_T, wh, ds - cur, occ, lmat);
        }
        if (de - ds > 0.14 && wh > DOOR_H + 0.12) {
          addCBox(x, fy + (DOOR_H + wh) * 0.5, (ds + de) * 0.5, WALL_T, wh - DOOR_H, de - ds, occ, lmat);
        }
        cur = Math.max(cur, de);
      }
      if (z2 - cur > 0.14) {
        addCRoomBox(x, fy, (cur + z2) * 0.5, WALL_T, wh, z2 - cur, occ, lmat);
      }
    };

    // Perimeter Window Sills & Entrances
    if (f === 0) {
      // 1F: Wide main portals on N/S (x: -5..+5) & W/E (z: -4..+4) + corner wing doors
      addCDoorWallX(-44, 44, -38, [[-30, -26.5], [-5, 5], [26.5, 30]], palette.lineCyan, 1.12, palette.occluderConcrete);
      addCDoorWallX(-44, 44, 38, [[-30, -26.5], [-5, 5], [26.5, 30]], palette.lineCyan, 1.12, palette.occluderConcrete);
      addCDoorWallZ(-44, -38, 38, [[-26, -22.5], [-4, 4], [22.5, 26]], palette.lineCyan, 1.12, palette.occluderConcrete);
      addCDoorWallZ(44, -38, 38, [[-26, -22.5], [-4, 4], [22.5, 26]], palette.lineCyan, 1.12, palette.occluderConcrete);
    } else if (f === 1) {
      // 2F: Continuous sills + West (-44, z:-10.2..-6.6) & East (+44, z:+6.6..+10.2) exterior stair balcony doors
      addCRoomBox(0, fy, -38, 88, 1.12, 0.38, palette.occluderConcrete, accent);
      addCRoomBox(0, fy, 38, 88, 1.12, 0.38, palette.occluderConcrete, accent);
      addCDoorWallZ(-44, -38, 38, [[-10.2, -6.6]], accent, 1.12, palette.occluderConcrete);
      addCDoorWallZ(44, -38, 38, [[6.6, 10.2]], accent, 1.12, palette.occluderConcrete);
    } else {
      // 3F: Enclosed N/W/E walls + Open-Air South Rooftop Parapet
      addCRoomBox(0, fy, -38, 88, 1.15, 0.38, palette.occluderConcrete, accent);
      addCRoomBox(0, fy, 38, 88, 1.18, 0.38, palette.occluderConcrete, palette.lineTeal);
      addCRoomBox(-44, fy, 0, 0.38, 1.15, 76, palette.occluderConcrete, accent);
      addCRoomBox(44, fy, 0, 0.38, 1.15, 76, palette.occluderConcrete, accent);
    }

    // Upper Window Transom Mullions on enclosed facades
    if (f < 2) {
      addCBox(0, fy + 2.55, -38, 88, 0.16, 0.22, palette.occluderMetal, palette.lineSlate);
      addCBox(0, fy + 2.55, 38, 88, 0.16, 0.22, palette.occluderMetal, palette.lineSlate);
      addCBox(-44, fy + 2.55, 0, 0.22, 0.16, 76, palette.occluderMetal, palette.lineSlate);
      addCBox(44, fy + 2.55, 0, 0.22, 0.16, 76, palette.occluderMetal, palette.lineSlate);
    } else {
      // 3F upper mullions only on enclosed North & Mid-W/E wings (z: -38..+10)
      addCBox(0, fy + 2.55, -38, 88, 0.16, 0.22, palette.occluderMetal, palette.lineSlate);
      addCBox(-44, fy + 2.55, -14, 0.22, 0.16, 48, palette.occluderMetal, palette.lineSlate);
      addCBox(44, fy + 2.55, -14, 0.22, 0.16, 48, palette.occluderMetal, palette.lineSlate);
    }

    // Floor Slabs
    if (f === 0) {
      addCFloorSlab(0, 0.06, 0, 88.0, 76.0, palette.lineCyan);
    } else {
      // North Wing (z: -38..-10) & South Wing (z: +10..+38)
      addCFloorSlab(0, fy, -24.0, 88.0, 28.0, palette.lineSlate);
      addCFloorSlab(0, fy, 24.0, 88.0, 28.0, f === 2 ? palette.lineTeal : palette.lineSlate);
      // Mid Band Strips (z: -10..+10) leaving exact shaft cutouts for stairwells & escalators
      addCFloorSlab(-41.0, fy, 0, 6.0, 20.0, palette.lineSlate);
      addCFloorSlab(-21.75, fy, 0, 20.5, 20.0, palette.lineSlate);
      addCFloorSlab(21.75, fy, 0, 20.5, 20.0, palette.lineSlate);
      addCFloorSlab(41.0, fy, 0, 6.0, 20.0, palette.lineSlate);

      // Stairwell North & South Landings (x: +-38..+-32, z: -10..-7 & +7..+10)
      for (const sx of [-35.0, 35.0]) {
        addCFloorSlab(sx, fy, -8.5, 6.0, 3.0, palette.lineAmber);
        addCFloorSlab(sx, fy, 8.5, 6.0, 3.0, palette.lineAmber);
      }
      // Central Escalator Landings (x: +-11.5..+-4.5, z: -10..-7 & +7..+10)
      for (const ax of [-8.0, 8.0]) {
        addCFloorSlab(ax, fy, -8.5, 7.0, 3.0, palette.lineCyan);
        addCFloorSlab(ax, fy, 8.5, 7.0, 3.0, palette.lineCyan);
      }

      // 2F Central Atrium Skybridge (x: -2.3..+2.3, z: -10..+10) + Open Atrium Guardrails
      if (f === 1) {
        addCFloorSlab(0, fy, 0, 4.6, 20.0, palette.lineBridge);
        addCRoomBox(-2.18, fy, 0, 0.24, 1.05, 19.4, palette.occluderMetal, palette.lineBridge);
        addCRoomBox(2.18, fy, 0, 0.24, 1.05, 19.4, palette.occluderMetal, palette.lineBridge);
        addCRoomBox(-3.4, fy, -9.88, 2.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
        addCRoomBox(3.4, fy, -9.88, 2.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
        addCRoomBox(-3.4, fy, 9.88, 2.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
        addCRoomBox(3.4, fy, 9.88, 2.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
      } else {
        // 3F Central Atrium Skylight Balcony Railings
        addCRoomBox(0, fy, -9.88, 9.0, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
        addCRoomBox(0, fy, 9.88, 9.0, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
      }
      // Inner Escalator & Side Atrium Guardrails (z: -7..+7)
      addCRoomBox(-11.38, fy, 0, 0.24, 1.05, 13.4, palette.occluderMetal, palette.lineCyan);
      addCRoomBox(11.38, fy, 0, 0.24, 1.05, 13.4, palette.occluderMetal, palette.lineCyan);
      addCRoomBox(-4.5, fy, 0, 0.22, 1.05, 14.0, palette.occluderMetal, palette.lineCyan);
      addCRoomBox(4.5, fy, 0, 0.22, 1.05, 14.0, palette.occluderMetal, palette.lineCyan);

      // Drop-side barriers at stairwell & escalator return shafts
      const oddFloor = f % 2 === 1;
      addCRoomBox(oddFloor ? -36.5 : -33.5, fy, oddFloor ? 6.85 : -6.85, 2.8, 1.05, 0.24, palette.occluderMetal, palette.lineAmber);
      addCRoomBox(oddFloor ? 36.5 : 33.5, fy, oddFloor ? -6.85 : 6.85, 2.8, 1.05, 0.24, palette.occluderMetal, palette.lineAmber);
      addCRoomBox(oddFloor ? -9.75 : -6.25, fy, oddFloor ? 6.85 : -6.85, 3.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
      addCRoomBox(oddFloor ? 9.75 : 6.25, fy, oddFloor ? -6.85 : 6.85, 3.2, 1.05, 0.24, palette.occluderMetal, palette.lineCyan);
    }

    // 3F Rooftop Slabs over North & Mid-W/E Wings (leaving South Rooftop Terrace & Central Atrium open to sky)
    if (f === 2) {
      const roofY = fy + FLOOR_H;
      addCFloorSlab(0, roofY, -24.0, 88.0, 28.0, palette.lineCyan);
      addCFloorSlab(-27.75, roofY, 0, 32.5, 20.0, palette.lineSlate);
      addCFloorSlab(27.75, roofY, 0, 32.5, 20.0, palette.lineSlate);
    }

    // Stairwell Partition Walls (open 3.2m doorways at North & South landings z: +-6.8..+-10)
    const stairWallH = f === 2 ? 1.15 : fullWallH;
    addCRoomBox(-32.0, fy, 0, 0.32, stairWallH, 13.2, palette.occluderInterior, palette.lineAmber);
    addCRoomBox(32.0, fy, 0, 0.32, stairWallH, 13.2, palette.occluderInterior, palette.lineAmber);
    addCRoomBox(-38.0, fy, 0, 0.32, stairWallH, 13.2, palette.occluderInterior, palette.lineSlate);
    addCRoomBox(38.0, fy, 0, 0.32, stairWallH, 13.2, palette.occluderInterior, palette.lineSlate);

    // Flush Parallel Interior Stairwell & Atrium Escalator Ramps (Floor f -> Floor f+1)
    if (f < NUM_FLOORS - 1) {
      const nextY = (f + 1) * FLOOR_H;
      const even = f % 2 === 0;
      // West Wing Stairwell (-38..-35 & -35..-32)
      addRamp(
        even ? -38.0 : -35.0,
        even ? -35.0 : -32.0,
        -7.0,
        7.0,
        even ? nextY : fy,
        even ? fy : nextY,
        'z',
        palette.occluderMetal,
        palette.lineAmber,
        fy - 0.8
      );
      // East Wing Stairwell (+35..+38 & +32..+35)
      addRamp(
        even ? 35.0 : 32.0,
        even ? 38.0 : 35.0,
        -7.0,
        7.0,
        even ? fy : nextY,
        even ? nextY : fy,
        'z',
        palette.occluderMetal,
        palette.lineAmber,
        fy - 0.8
      );
      // Central Atrium West & East Dual Escalators (-11.5..-8.0 / -8.0..-4.5 & +4.5..+8.0 / +8.0..+11.5)
      addRamp(
        even ? -11.5 : -8.0,
        even ? -8.0 : -4.5,
        -7.0,
        7.0,
        even ? nextY : fy,
        even ? fy : nextY,
        'z',
        palette.occluderMetal,
        palette.lineCyan,
        fy - 0.8
      );
      addRamp(
        even ? 8.0 : 4.5,
        even ? 11.5 : 8.0,
        -7.0,
        7.0,
        even ? fy : nextY,
        even ? nextY : fy,
        'z',
        palette.occluderMetal,
        palette.lineTeal,
        fy - 0.8
      );
    }

    // Floor Interior Room & Corridor Layouts (wide 4.2m corridors + spacious rooms)
    const buildWideWingRooms = (zSign: -1 | 1) => {
      const zInner = zSign * 16.8;
      const zOuter = zSign * 21.0;
      const zEdge = zSign * 38.0;
      const zSpan = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);
      const [zo0, zo1] = zSpan(zOuter, zEdge);

      // Main Corridor Inner & Outer Walls (running across wide wings)
      addCDoorWallX(-38.0, -26.0, zInner, [[-34.0, -30.5]], accent);
      addCDoorWallX(-22.0, -11.5, zInner, [[-18.8, -15.4]], accent);
      addCDoorWallX(11.5, 22.0, zInner, [[15.4, 18.8]], accent);
      addCDoorWallX(26.0, 38.0, zInner, [[30.5, 34.0]], accent);

      addCDoorWallX(-44.0, -26.0, zOuter, [[-41.5, -38.8], [-33.8, -30.2]], accent);
      addCDoorWallX(-22.0, -11.5, zOuter, [[-19.0, -15.2]], accent);
      addCDoorWallX(-11.5, 11.5, zOuter, [[-3.5, 3.5]], palette.lineCyan);
      addCDoorWallX(11.5, 22.0, zOuter, [[15.2, 19.0]], accent);
      addCDoorWallX(26.0, 44.0, zOuter, [[30.2, 33.8], [38.8, 41.5]], accent);

      // Cross-Wing Corridor Walls (x: -26..-22 and +22..+26)
      const crossDoors: Array<[number, number]> = [zSpan(zSign * 24.5, zSign * 28.0), zSpan(zSign * 32.0, zSign * 35.5)];
      addCDoorWallZ(-26.0, zo0, zo1, crossDoors, accent);
      addCDoorWallZ(-22.0, zo0, zo1, crossDoors, accent);
      addCDoorWallZ(22.0, zo0, zo1, crossDoors, accent);
      addCDoorWallZ(26.0, zo0, zo1, crossDoors, accent);
      addCDoorWallZ(-11.5, zo0, zo1, [zSpan(zSign * 26.5, zSign * 31.0)], palette.lineCyan);
      addCDoorWallZ(11.5, zo0, zo1, [zSpan(zSign * 26.5, zSign * 31.0)], palette.lineCyan);

      // Room Subdivision Walls in Corner Suites (with wide interconnecting doors)
      const zMid = zSign * 29.5;
      addCDoorWallX(-44.0, -26.0, zMid, [[-38.5, -35.2], [-30.0, -27.2]], palette.lineSlate);
      addCDoorWallX(26.0, 44.0, zMid, [[27.2, 30.0], [35.2, 38.5]], palette.lineSlate);
      addCDoorWallZ(-35.0, zo0, zo1, [zSpan(zSign * 23.8, zSign * 27.0), zSpan(zSign * 32.5, zSign * 35.5)], palette.lineSlate);
      addCDoorWallZ(35.0, zo0, zo1, [zSpan(zSign * 23.8, zSign * 27.0), zSpan(zSign * 32.5, zSign * 35.5)], palette.lineSlate);
    };

    const buildMidOpenStudios = () => {
      // Mid-West (-32..-11.5) & Mid-East (+11.5..+32) with wide doors & low tactical cubicle bays
      for (const sx of [-1, 1]) {
        const [mx0, mx1] = sx < 0 ? [-32.0, -11.5] : [11.5, 32.0];
        const midDoor: [number, number] = sx < 0 ? [-25.5, -22.2] : [22.2, 25.5];
        const innerDoor: [number, number] = sx < 0 ? [-17.5, -14.2] : [14.2, 17.5];
        addCDoorWallX(mx0, mx1, -10.0, [midDoor, innerDoor], palette.lineSlate);
        addCDoorWallX(mx0, mx1, 10.0, [midDoor, innerDoor], palette.lineSlate);

        // Waist-high cubicle / lounge partitions (1.22m high — great tactical cover inside wide rooms!)
        addCRoomBox(sx * 21.5, fy, -4.2, 6.2, 1.22, 0.24, palette.occluderInterior, palette.lineTeal);
        addCRoomBox(sx * 21.5, fy, 4.2, 6.2, 1.22, 0.24, palette.occluderInterior, palette.lineTeal);
        addCRoomBox(sx * 16.5, fy, 0.0, 2.2, 0.86, 3.6, palette.occluderMetal, palette.lineSlate);
        addCRoomBox(sx * 26.8, fy, 0.0, 2.2, 0.86, 3.6, palette.occluderMetal, palette.lineAmber);
      }
    };

    if (f === 0) {
      // 1F: Grand South Lobby + North/Wing Labs, Freight Hall & Cafeteria
      buildWideWingRooms(-1);
      buildMidOpenStudios();

      // South Grand Reception Desk, Columns & Cafeteria / Security Wings
      addCRoomBox(0, fy, 24.5, 10.5, 1.15, 1.6, palette.occluderMetal, palette.lineCyan, true);
      for (const px of [-13.5, 13.5]) {
        addCRoomBox(px, fy, 22.0, 1.2, fullWallH, 1.2, palette.occluderConcrete, palette.lineCyan);
        addCRoomBox(px, fy, 30.0, 1.2, fullWallH, 1.2, palette.occluderConcrete, palette.lineCyan);
      }
      // SW Lounge & Security Suite + SE Cafeteria
      addCDoorWallZ(-18.0, 16.8, 38.0, [[18.5, 22.0], [29.0, 32.5]], palette.lineCyan);
      addCDoorWallZ(18.0, 16.8, 38.0, [[18.5, 22.0], [29.0, 32.5]], palette.lineCyan);
      addCDoorWallX(-44.0, -18.0, 16.8, [[-35.0, -31.5], [-25.5, -22.2]], accent);
      addCDoorWallX(18.0, 44.0, 16.8, [[22.2, 25.5], [31.5, 35.0]], accent);
      // SW Desks & SE Dining Tables
      for (const cz of [23.5, 31.5]) {
        addCRoomBox(-29.5, fy, cz, 4.4, 0.9, 1.2, palette.occluderMetal, palette.lineTeal);
        addCRoomBox(29.5, fy, cz, 5.2, 0.88, 1.3, palette.occluderMetal, palette.lineAmber);
      }
      // 1F NE Freight Hall Containers & NW Lab Benches
      addCRoomBox(30.5, fy, -25.2, 2.8, 1.55, 5.2, palette.occluderMetal, palette.lineAmber, true);
      addCRoomBox(39.5, fy, -33.5, 2.8, 1.55, 5.2, palette.occluderMetal, palette.lineCyan, true);
      addCRoomBox(-30.5, fy, -25.2, 3.8, 1.15, 1.2, palette.occluderDark, palette.lineCyan);
      addCRoomBox(-39.5, fy, -33.5, 3.8, 1.15, 1.2, palette.occluderDark, palette.lineTeal);
    } else if (f === 1) {
      // 2F: Full Wide Floor Corridors, Cubicle Suites & Conference Rooms
      buildWideWingRooms(-1);
      buildWideWingRooms(1);
      buildMidOpenStudios();

      // Executive Conference Tables & Cubicles across N/S Wings
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCRoomBox(sx * 39.5, fy, sz * 25.2, 3.6, 0.88, 1.3, palette.occluderMetal, palette.lineAmber);
          addCRoomBox(sx * 30.5, fy, sz * 33.8, 3.6, 1.22, 0.25, palette.occluderInterior, palette.lineTeal);
          addCRoomBox(sx * 16.8, fy, sz * 29.5, 3.2, 0.92, 1.3, palette.occluderMetal, palette.lineCyan);
        }
      }
      // North & South Foyer Cover Desks
      addCRoomBox(0, fy, -28.0, 5.2, 1.05, 1.2, palette.occluderConcrete, palette.lineCyan);
      addCRoomBox(0, fy, 28.0, 5.2, 1.05, 1.2, palette.occluderConcrete, palette.lineTeal);
    } else {
      // 3F: North/West/East Executive Suites & Server Vaults + Open-Air South Rooftop Terrace
      buildWideWingRooms(-1);
      buildMidOpenStudios();

      // South Terrace Glass Patio Wall along z = +10 (wide 4.4m openings onto Rooftop Terrace!)
      addCDoorWallX(-44.0, -38.0, 10.0, [[-42.5, -39.5]], palette.lineTeal);
      addCDoorWallX(-32.0, -11.5, 10.0, [[-26.0, -21.8], [-17.5, -14.2]], palette.lineTeal);
      addCDoorWallX(11.5, 32.0, 10.0, [[14.2, 17.5], [21.8, 26.0]], palette.lineTeal);
      addCDoorWallX(38.0, 44.0, 10.0, [[39.5, 42.5]], palette.lineTeal);

      // North War Room & Server Vault Racks
      addCRoomBox(0, fy, -29.5, 6.2, 0.96, 2.2, palette.occluderMetal, palette.lineCyan);
      for (const sx of [-39.5, -30.5, -16.8, 16.8, 30.5, 39.5]) {
        addCRoomBox(sx, fy, -25.2, 2.4, 2.25, 1.1, palette.occluderDark, palette.lineCyan);
        addCRoomBox(sx, fy, -33.8, 2.4, 2.25, 1.1, palette.occluderDark, palette.lineAmber);
      }

      // 3F South Open-Air Rooftop Terrace: Helipad, HVAC Units & Concrete Cover
      addCBox(0, fy + 0.14, 24.0, 13.0, 0.28, 13.0, palette.occluderMetal, palette.lineTeal, {
        collide: true,
        walkableTop: true,
        minSupportY: fy - 0.5,
      });
      for (const hx of [-26.0, 26.0]) {
        addCRoomBox(hx, fy, 20.0, 4.4, 1.45, 3.0, palette.occluderMetal, palette.lineAmber, true);
        addCRoomBox(hx, fy, 30.0, 3.8, 1.15, 2.4, palette.occluderConcrete, palette.lineCyan, true);
      }
      addCRoomBox(-14.0, fy, 26.0, 2.6, 1.12, 1.2, palette.occluderConcrete, palette.lineSlate, true);
      addCRoomBox(14.0, fy, 26.0, 2.6, 1.12, 1.2, palette.occluderConcrete, palette.lineSlate, true);
    }
  }

  // Flush batched Complex boxes into InstancedMesh per textured surface material
  const cUnitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cByMat = new Map<THREE.Material, ComplexBox[]>();
  const cDummy = new THREE.Object3D();
  for (const b of complexBoxes) {
    let arr = cByMat.get(b.mat);
    if (!arr) {
      arr = [];
      cByMat.set(b.mat, arr);
    }
    arr.push(b);
  }
  cByMat.forEach((items, mat) => {
    const inst = new THREE.InstancedMesh(cUnitBox, mat, items.length);
    inst.receiveShadow = true;
    inst.castShadow = false;
    items.forEach((b, idx) => {
      cDummy.position.set(b.cx, b.cy, b.cz);
      cDummy.scale.set(b.w, b.h, b.d);
      cDummy.updateMatrix();
      inst.setMatrixAt(idx, cDummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Supply Points across Exterior Courtyard, 1F, 2F & 3F
  supplyPoints.push(
    { id: 'sup-cx-1f-s', x: 0.0, y: 0.06, z: 33.0 },
    { id: 'sup-cx-1f-nw', x: -24.0, y: 0.06, z: -18.9 },
    { id: 'sup-cx-out-e', x: 50.0, y: 0.0, z: 0.0 },
    { id: 'sup-cx-2f-mid', x: 0.0, y: FLOOR_H, z: 0.0 },
    { id: 'sup-cx-2f-sw', x: -24.0, y: FLOOR_H, z: 18.9 },
    { id: 'sup-cx-3f-n', x: 0.0, y: 2 * FLOOR_H, z: -18.9 }
  );

  // Wide Corridor & Courtyard Navigation Waypoints (1F, 2F, 3F + Exterior Courtyard)
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = f === 0 ? 0.06 : f * FLOOR_H;
    waypoints.push(
      new THREE.Vector3(0, fy, -18.9),
      new THREE.Vector3(0, fy, 18.9),
      new THREE.Vector3(-24.0, fy, 0),
      new THREE.Vector3(24.0, fy, 0),
      new THREE.Vector3(-24.0, fy, -18.9),
      new THREE.Vector3(24.0, fy, -18.9),
      new THREE.Vector3(-24.0, fy, 18.9),
      new THREE.Vector3(24.0, fy, 18.9),
      new THREE.Vector3(-35.0, fy, -8.5),
      new THREE.Vector3(35.0, fy, 8.5)
    );
  }
  waypoints.push(
    new THREE.Vector3(0, 0, -47.0),
    new THREE.Vector3(0, 0, 47.0),
    new THREE.Vector3(-50.5, 0, 0),
    new THREE.Vector3(50.5, 0, 0)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(0, 0.0, 47.5),
    playerYawDefault: 0,
    allyFlagPos: new THREE.Vector3(0, 0.06, 32.0),
    enemyFlagPos: new THREE.Vector3(0, 2 * FLOOR_H, -31.5),
    allyBotSpawns: [
      new THREE.Vector3(-8.5, 0.0, 46.5),
      new THREE.Vector3(8.5, 0.0, 46.5),
      new THREE.Vector3(-24.0, 0.06, 18.9),
      new THREE.Vector3(24.0, 0.06, 18.9),
      new THREE.Vector3(-24.0, FLOOR_H, 0.0),
      new THREE.Vector3(24.0, FLOOR_H, 0.0),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(0.0, 2 * FLOOR_H, -18.9),
      new THREE.Vector3(-24.0, 2 * FLOOR_H, -18.9),
      new THREE.Vector3(24.0, 2 * FLOOR_H, -18.9),
      new THREE.Vector3(24.0, 2 * FLOOR_H, 0.0),
      new THREE.Vector3(-24.0, 2 * FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 2 * FLOOR_H, 24.0),
      new THREE.Vector3(-24.0, FLOOR_H, -18.9),
      new THREE.Vector3(24.0, FLOOR_H, -18.9),
      new THREE.Vector3(0.0, FLOOR_H, -18.9),
      new THREE.Vector3(0.0, 0.06, -32.0),
    ],
    domZones: [
      { id: 'A', label: tx('1F 西ラボ', '1F west lab'), pos: new THREE.Vector3(-24.0, 0.06, 0.0), radius: 4.8 },
      { id: 'B', label: tx('2F 中央橋', '2F central bridge'), pos: new THREE.Vector3(0.0, FLOOR_H, 0.0), radius: 4.5 },
      { id: 'C', label: tx('3F 東棟', '3F east wing'), pos: new THREE.Vector3(24.0, 2 * FLOOR_H, 0.0), radius: 4.8 },
    ],
    extractStartPos: new THREE.Vector3(0.0, 0.0, 47.5),
    extractIntelPositions: [
      new THREE.Vector3(-24.0, 0.06, -18.9),
      new THREE.Vector3(24.0, FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 2 * FLOOR_H, -25.0),
    ],
    extractHelipadPos: new THREE.Vector3(0.0, 2 * FLOOR_H, 24.0),
    defenseCorePos: new THREE.Vector3(0.0, FLOOR_H, 0.0),
    foxhuntStartPos: new THREE.Vector3(0.0, 2 * FLOOR_H, -31.5),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: new THREE.Vector3(0.0, 0.0, 48.0),
    orbitTarget: new THREE.Vector3(0, 6.0, 0),
  };
}

export function dressComplex(ctx: ComplexBuildContext): void {
  const { palette: P } = ctx;
  const kit = createBuildKit(ctx);
  // stair and escalator lanes as laid out in buildComplex (floor f → f+1; even floors use the outer
  // lanes, odd floors the inner ones), plus the two exterior campus stairs
  const FLOOR_H = 4.0;
  const lanes: ZLane[] = [
    { x0: -47.6, x1: -44.0, z0: -6.5, z1: 6.5, yZ0: FLOOR_H, yZ1: 0.06, floorY: 0 },
    { x0: 44.0, x1: 47.6, z0: -6.5, z1: 6.5, yZ0: 0.06, yZ1: FLOOR_H, floorY: 0 },
  ];
  for (let f = 0; f < 2; f++) {
    const fy = f * FLOOR_H, ny = (f + 1) * FLOOR_H, even = f % 2 === 0;
    lanes.push({ x0: even ? -38 : -35, x1: even ? -35 : -32, z0: -7, z1: 7, yZ0: even ? ny : fy, yZ1: even ? fy : ny, floorY: fy });
    lanes.push({ x0: even ? 35 : 32, x1: even ? 38 : 35, z0: -7, z1: 7, yZ0: even ? fy : ny, yZ1: even ? ny : fy, floorY: fy });
    lanes.push({ x0: even ? -11.5 : -8, x1: even ? -8 : -4.5, z0: -7, z1: 7, yZ0: even ? ny : fy, yZ1: even ? fy : ny, floorY: fy });
    lanes.push({ x0: even ? 8 : 4.5, x1: even ? 11.5 : 8, z0: -7, z1: 7, yZ0: even ? fy : ny, yZ1: even ? ny : fy, floorY: fy });
  }
  addLaneRails(kit.box, lanes, P.occluderMetal);
  addOfficeFurniture(ctx, kit, { desks: COMPLEX_DESKS, plants: COMPLEX_PLANTS, lights: COMPLEX_LIGHTS, slab: 0.28 });
  finishComplex(ctx, kit);
  kit.flush();
}
