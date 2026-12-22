/**
 * 10層高層ビル (tower): 10-storey, 56 m square office tower interior — atrium, two emergency stairwells,
 * partition mazes, server room, penthouse.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressTower below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { resolveSurfaceMaterial } from '../materials';
import { createBuildKit } from './buildKit';
import { addLaneRails, type ZLane } from './rampRails';
import { addOfficeFurniture } from './officeFurniture';
import { finishTower } from './officeFinish';
import { TOWER_DESKS, TOWER_LIGHTS, TOWER_PLANTS } from '../towerLayout';
import { tx } from '../../i18n';

export type TowerBuildContext = HarborBuildContext;

export function buildTower(ctx: TowerBuildContext): MetroAnchors {
  const { palette, group, colliders, walkables, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  dressTower(ctx);
  // =========================================================================
  // MAP 5: TOWER — 10-Story Indoor Corporate Skyscraper CQB (56m x 56m, 0m..34.2m)
  // Open Central 10-Story Atrium, Twin Switchback Fire Stairwells, Atrium Escalators,
  // 5F/8F Skybridges, Lobby, Cubicle Bullpens, Partitioned Offices, Server Vault & 10F Helipad
  // =========================================================================
  const FLOOR_H = 3.8;
  const NUM_FLOORS = 10; // 1F (0.0m) .. 10F (34.2m)
  const SLAB_THICK = 0.34;

  interface TowerBox {
    cx: number;
    cy: number;
    cz: number;
    w: number;
    h: number;
    d: number;
    mat: THREE.Material;
  }
  const towerBoxes: TowerBox[] = [];
  const addTBox = (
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
    towerBoxes.push({
      cx,
      cy,
      cz,
      w,
      h,
      d,
      mat: resolveSurfaceMaterial(palette, occluder, lineMat, 'tower'),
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

  const addFloorSlab = (cx: number, floorY: number, cz: number, w: number, d: number, lmat: THREE.LineBasicMaterial) => {
    addTBox(cx, floorY - SLAB_THICK * 0.5, cz, w, SLAB_THICK, d, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: floorY - 0.9,
    });
  };

  const addRoomBox = (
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
    addTBox(cx, floorY + h * 0.5, cz, w, h, d, occluder, lmat, {
      collide: true,
      walkableTop,
      minSupportY: walkableTop ? floorY + h - 0.6 : undefined,
    });
  };

  // 5A. Exterior Night City Skyline Silhouette visible through floor-to-ceiling office glass
  let tSeed = 91827;
  const tRand = () => {
    tSeed = (tSeed * 1664525 + 1013904223) >>> 0;
    return tSeed / 4294967296;
  };
  const skyColors = [palette.lineSlate, palette.lineCyan, palette.lineTeal, palette.lineAmber];
  for (let i = 0; i < 90; i++) {
    const dist = 54 + tRand() * 340;
    const ang = tRand() * Math.PI * 2;
    const sx = Math.cos(ang) * dist;
    const sz = Math.sin(ang) * dist;
    const sw = 12 + tRand() * 22;
    const sd = 12 + tRand() * 22;
    const sh = 18 + tRand() * 75;
    addTBox(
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

  // 5B. Structural Curtain Wall Columns & Perimeter Window Sills (1F..10F)
  const towerHeight = NUM_FLOORS * FLOOR_H;
  for (const px of [-28, -21, -14, -7, 0, 7, 14, 21, 28]) {
    for (const pz of [-28, 28]) {
      addTBox(px, towerHeight * 0.5, pz, 0.55, towerHeight, 0.55, palette.occluderMetal, palette.lineCyan);
    }
  }
  for (const pz of [-21, -14, -7, 0, 7, 14, 21]) {
    for (const px of [-28, 28]) {
      addTBox(px, towerHeight * 0.5, pz, 0.55, towerHeight, 0.55, palette.occluderMetal, palette.lineCyan);
    }
  }

  // 5C. Build All 10 Floors (Slabs, Stairwells, Atrium Escalators & Distinct Office Interiors)
  const floorAccents = [
    palette.lineCyan,
    palette.lineTeal,
    palette.lineSlate,
    palette.lineAmber,
    palette.lineCyan,
    palette.lineTeal,
    palette.lineAmber,
    palette.lineCyan,
    palette.lineSlate,
    palette.lineAmber,
  ];

  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = f * FLOOR_H;
    const accent = floorAccents[f];

    // Perimeter spandrel window sills (1.12m crouch cover + safety rail at 2.05m so skyline stays visible & players stay inside)
    if (f === 0) {
      // 1F leaves 8m wide lobby double-entrance at South (x: -4..+4, z = +28)
      addRoomBox(-16.0, fy, 28.0, 24.0, 1.15, 0.4, palette.occluderConcrete, palette.lineCyan);
      addRoomBox(16.0, fy, 28.0, 24.0, 1.15, 0.4, palette.occluderConcrete, palette.lineCyan);
      addRoomBox(0, fy, -28.0, 56.0, 1.15, 0.4, palette.occluderConcrete, palette.lineCyan);
      addRoomBox(-28.0, fy, 0, 0.4, 1.15, 56.0, palette.occluderConcrete, palette.lineCyan);
      addRoomBox(28.0, fy, 0, 0.4, 1.15, 56.0, palette.occluderConcrete, palette.lineCyan);
    } else {
      addRoomBox(0, fy, -28.0, 56.0, 1.15, 0.4, palette.occluderConcrete, accent);
      addRoomBox(0, fy, 28.0, 56.0, 1.15, 0.4, palette.occluderConcrete, accent);
      addRoomBox(-28.0, fy, 0, 0.4, 1.15, 56.0, palette.occluderConcrete, accent);
      addRoomBox(28.0, fy, 0, 0.4, 1.15, 56.0, palette.occluderConcrete, accent);
    }
    if (f < NUM_FLOORS - 1) {
      // Upper window mullions / safety rails (at y = fy + 2.05m) on enclosed floors 1F..9F
      for (const wz of [-28.0, 28.0]) {
        addTBox(0, fy + 2.05, wz, 56.0, 0.16, 0.2, palette.occluderMetal, palette.lineSlate);
      }
      for (const wx of [-28.0, 28.0]) {
        addTBox(wx, fy + 2.05, 0, 0.2, 0.16, 56.0, palette.occluderMetal, palette.lineSlate);
      }
    }

    // Floor Slab for 1F Lobby (+0.06m above outer ground plane) and 2F..10F (carving exact shaft cutouts)
    if (f === 0) {
      addFloorSlab(0, 0.06, 0, 56.0, 56.0, palette.lineCyan);
    } else {
      // North Wing (z: -28..-9) & South Wing (z: +9..+28)
      addFloorSlab(0, fy, -18.5, 56.0, 19.0, palette.lineSlate);
      addFloorSlab(0, fy, 18.5, 56.0, 19.0, palette.lineSlate);
      // Mid-West Wing (x: -20..-8.5, z: -9..+9) & Mid-East Wing (x: +8.5..+20, z: -9..+9)
      addFloorSlab(-14.25, fy, 0, 11.5, 18.0, palette.lineSlate);
      addFloorSlab(14.25, fy, 0, 11.5, 18.0, palette.lineSlate);
      // Far-West Rim (x: -28..-26) & Far-East Rim (x: +26..+28)
      addFloorSlab(-27.0, fy, 0, 2.0, 18.0, palette.lineSlate);
      addFloorSlab(27.0, fy, 0, 2.0, 18.0, palette.lineSlate);

      // Stairwell North & South Landings (x: +-26..+-20, z: -9..-6 & +6..+9)
      for (const sx of [-23.0, 23.0]) {
        addFloorSlab(sx, fy, -7.5, 6.0, 3.0, palette.lineAmber);
        addFloorSlab(sx, fy, 7.5, 6.0, 3.0, palette.lineAmber);
      }

      // Atrium Escalator North & South Landings (x: -8.5..-4.2 & +4.2..+8.5, z: -9..-6.2 & +6.2..+9)
      for (const ax of [-6.35, 6.35]) {
        addFloorSlab(ax, fy, -7.6, 4.3, 2.8, palette.lineCyan);
        addFloorSlab(ax, fy, 7.6, 4.3, 2.8, palette.lineCyan);
      }

      // Central Atrium Guardrails on 2F..10F (open center x: -4.2..+4.2, z: -8.85..+8.85)
      const hasSkyBridge = f === 4 || f === 7; // 5F & 8F have N-S Atrium Skybridge
      if (hasSkyBridge) {
        addFloorSlab(0, fy, 0, 4.4, 18.0, palette.lineBridge);
        addRoomBox(-2.05, fy, 0, 0.25, 1.05, 17.4, palette.occluderMetal, palette.lineBridge);
        addRoomBox(2.05, fy, 0, 0.25, 1.05, 17.4, palette.occluderMetal, palette.lineBridge);
        addRoomBox(-3.25, fy, -8.85, 2.1, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
        addRoomBox(3.25, fy, -8.85, 2.1, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
        addRoomBox(-3.25, fy, 8.85, 2.1, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
        addRoomBox(3.25, fy, 8.85, 2.1, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
      } else {
        addRoomBox(0, fy, -8.85, 8.4, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
        addRoomBox(0, fy, 8.85, 8.4, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
      }
      // Side atrium railings along Mid-West / Mid-East balcony edge AND inner escalator edges (z: -6.2..+6.2)
      addRoomBox(-8.35, fy, 0, 0.25, 1.05, 11.2, palette.occluderMetal, palette.lineCyan);
      addRoomBox(8.35, fy, 0, 0.25, 1.05, 11.2, palette.occluderMetal, palette.lineCyan);
      addRoomBox(-4.2, fy, 0, 0.22, 1.05, 12.4, palette.occluderMetal, palette.lineCyan);
      addRoomBox(4.2, fy, 0, 0.22, 1.05, 12.4, palette.occluderMetal, palette.lineCyan);

      // Drop-side safety barriers at stairwell & escalator landings so players/bots never fall down unused return shafts
      const oddFloor = f % 2 === 1;
      addRoomBox(oddFloor ? -24.5 : -21.5, fy, oddFloor ? 6.1 : -6.1, 2.8, 1.05, 0.25, palette.occluderMetal, palette.lineAmber);
      addRoomBox(oddFloor ? 24.5 : 21.5, fy, oddFloor ? -6.1 : 6.1, 2.8, 1.05, 0.25, palette.occluderMetal, palette.lineAmber);
      addRoomBox(oddFloor ? -7.42 : -5.28, fy, oddFloor ? 6.3 : -6.3, 2.0, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
      addRoomBox(oddFloor ? 7.42 : 5.28, fy, oddFloor ? -6.3 : 6.3, 2.0, 1.05, 0.25, palette.occluderMetal, palette.lineCyan);
    }

    // Stairwell Inner Partition Walls (leave 3.8m doorways at North & South landings!)
    const wallH = f === NUM_FLOORS - 1 ? 1.15 : FLOOR_H - SLAB_THICK;
    addRoomBox(-20.0, fy, 0, 0.35, wallH, 10.4, palette.occluderInterior, palette.lineAmber);
    addRoomBox(20.0, fy, 0, 0.35, wallH, 10.4, palette.occluderInterior, palette.lineAmber);
    addRoomBox(-26.0, fy, 0, 0.35, wallH, 18.0, palette.occluderInterior, palette.lineSlate);
    addRoomBox(26.0, fy, 0, 0.35, wallH, 18.0, palette.occluderInterior, palette.lineSlate);

    // Parallel side-by-side Up/Down Ramps connecting Floor f -> Floor f+1 (flush lane widths -> zero side gaps!)
    if (f < NUM_FLOORS - 1) {
      const nextY = (f + 1) * FLOOR_H;
      const even = f % 2 === 0;
      // 1. West Fire Stairwell (Even: outer lane -26.0..-23.0 S->N, Odd: inner lane -23.0..-20.0 N->S)
      addRamp(
        even ? -26.0 : -23.0,
        even ? -23.0 : -20.0,
        -6.3,
        6.3,
        even ? nextY : fy,
        even ? fy : nextY,
        'z',
        palette.occluderMetal,
        palette.lineAmber,
        fy - 0.8
      );
      // 2. East Service Stairwell (Even: outer lane +23.0..+26.0 N->S, Odd: inner lane +20.0..+23.0 S->N)
      addRamp(
        even ? 23.0 : 20.0,
        even ? 26.0 : 23.0,
        -6.3,
        6.3,
        even ? fy : nextY,
        even ? nextY : fy,
        'z',
        palette.occluderMetal,
        palette.lineAmber,
        fy - 0.8
      );
      // 3 & 4. Central Atrium Parallel Dual Escalator Ramps (flush -8.5..-6.35/-6.35..-4.2 & +4.2..+6.35/+6.35..+8.5)
      addRamp(
        even ? -8.5 : -6.35,
        even ? -6.35 : -4.2,
        -6.4,
        6.4,
        even ? nextY : fy,
        even ? fy : nextY,
        'z',
        palette.occluderMetal,
        palette.lineCyan,
        fy - 0.8
      );
      addRamp(
        even ? 6.35 : 4.2,
        even ? 8.5 : 6.35,
        -6.4,
        6.4,
        even ? fy : nextY,
        even ? nextY : fy,
        'z',
        palette.occluderMetal,
        palette.lineTeal,
        fy - 0.8
      );
    }

    // Per-Floor Architectural Office Corridors & Enclosed Room Suites
    const fullWallH = FLOOR_H - SLAB_THICK;
    const DOOR_H = 2.45;
    const WALL_T = 0.28;
    const addDoorWallX = (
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
          addRoomBox((cur + ds) * 0.5, fy, z, ds - cur, wh, WALL_T, occ, lmat);
        }
        if (de - ds > 0.14 && wh > DOOR_H + 0.12) {
          addTBox((ds + de) * 0.5, fy + (DOOR_H + wh) * 0.5, z, de - ds, wh - DOOR_H, WALL_T, occ, lmat);
        }
        cur = Math.max(cur, de);
      }
      if (x2 - cur > 0.14) {
        addRoomBox((cur + x2) * 0.5, fy, z, x2 - cur, wh, WALL_T, occ, lmat);
      }
    };

    const addDoorWallZ = (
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
          addRoomBox(x, fy, (cur + ds) * 0.5, WALL_T, wh, ds - cur, occ, lmat);
        }
        if (de - ds > 0.14 && wh > DOOR_H + 0.12) {
          addTBox(x, fy + (DOOR_H + wh) * 0.5, (ds + de) * 0.5, WALL_T, wh - DOOR_H, de - ds, occ, lmat);
        }
        cur = Math.max(cur, de);
      }
      if (z2 - cur > 0.14) {
        addRoomBox(x, fy, (cur + z2) * 0.5, WALL_T, wh, z2 - cur, occ, lmat);
      }
    };

    const buildMidWingCorridors = () => {
      // West Spine Corridor (x: -15.7..-12.3) & East Spine Corridor (x: +12.3..+15.7) with side offices
      for (const sign of [-1, 1]) {
        const outerX = sign * 20.0;
        const wallOuter = sign * 15.7;
        const wallInner = sign * 12.3;
        const atriumX = sign * 8.5;

        addDoorWallZ(wallOuter, -5.8, 5.8, [[-4.5, -2.3], [2.3, 4.5]], accent);
        addDoorWallZ(wallInner, -5.8, 5.8, [[-4.5, -2.3], [2.3, 4.5]], accent);

        const [ox0, ox1] = sign < 0 ? [outerX, wallOuter] : [wallOuter, outerX];
        const [ix0, ix1] = sign < 0 ? [wallInner, atriumX] : [atriumX, wallInner];
        const oDoor: [number, number] = sign < 0 ? [-18.9, -16.8] : [16.8, 18.9];
        const iDoor: [number, number] = sign < 0 ? [-11.3, -9.4] : [9.4, 11.3];

        addDoorWallX(ox0, ox1, -5.8, [oDoor], palette.lineSlate);
        addDoorWallX(ox0, ox1, 5.8, [oDoor], palette.lineSlate);
        addDoorWallX(ox0, ox1, 0.0, [oDoor], palette.lineSlate);

        addDoorWallX(ix0, ix1, -5.8, [iDoor], palette.lineSlate);
        addDoorWallX(ix0, ix1, 5.8, [iDoor], palette.lineSlate);
        addDoorWallX(ix0, ix1, 0.0, [iDoor], palette.lineSlate);

        // Mid-wing room desks/cabinets
        addRoomBox(sign * 17.9, fy, -2.9, 1.5, 0.85, 0.9, palette.occluderMetal, palette.lineTeal);
        addRoomBox(sign * 17.9, fy, 2.9, 1.5, 0.85, 0.9, palette.occluderMetal, palette.lineTeal);
      }
    };

    const buildHalfFloorCorridorsAndRooms = (zSign: -1 | 1) => {
      const zWallIn = zSign * 11.4;
      const zWallMid = zSign * 13.8;
      const zWallOut = zSign * 17.2;
      const zDiv = zSign * 22.6;
      const zOuter = zSign * 28.0;
      const zSpan = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

      // 1. Strip between Atrium Gallery (|z|=11.4) and Main Corridor (|z|=13.8)
      for (const zLine of [zWallIn, zWallMid]) {
        addDoorWallX(-26.0, -15.7, zLine, [[-24.4, -22.0], [-19.2, -17.0]], accent);
        addDoorWallX(15.7, 26.0, zLine, [[17.0, 19.2], [22.0, 24.4]], accent);
        addDoorWallX(-12.3, -3.8, zLine, [[-11.2, -9.2], [-7.5, -5.2]], accent);
        addDoorWallX(3.8, 12.3, zLine, [[5.2, 7.5], [9.2, 11.2]], accent);
      }
      const [sb0, sb1] = zSpan(zWallIn, zWallMid);
      for (const vx of [-21.0, -15.7, -12.3, -8.4, -3.8, 3.8, 8.4, 12.3, 15.7, 21.0]) {
        addRoomBox(vx, fy, (sb0 + sb1) * 0.5, WALL_T, fullWallH, sb1 - sb0, palette.occluderInterior, palette.lineSlate);
      }

      // 2. Main Corridor North/South Outer Wall (|z|=17.2)
      addDoorWallX(-28.0, -15.7, zWallOut, [[-25.4, -23.2], [-19.4, -17.2]], accent);
      addDoorWallX(-12.3, -3.8, zWallOut, [[-11.0, -8.8], [-7.0, -4.9]], accent);
      addDoorWallX(-3.8, 3.8, zWallOut, [[-2.1, 2.1]], palette.lineCyan);
      addDoorWallX(3.8, 12.3, zWallOut, [[4.9, 7.0], [8.8, 11.0]], accent);
      addDoorWallX(15.7, 28.0, zWallOut, [[17.2, 19.4], [23.2, 25.4]], accent);

      // 3. Spine Corridor Walls & Foyer Walls in Outer Wing (|z|=17.2..28.0)
      const [zo0, zo1] = zSpan(zWallOut, zOuter);
      const outerZDoors: Array<[number, number]> = [
        zSpan(zSign * 18.6, zSign * 20.8),
        zSpan(zSign * 24.0, zSign * 26.2),
      ];
      const foyerDoor: Array<[number, number]> = [zSpan(zSign * 21.8, zSign * 24.4)];

      addDoorWallZ(-15.7, zo0, zo1, outerZDoors, accent);
      addDoorWallZ(-12.3, zo0, zo1, outerZDoors, accent);
      addDoorWallZ(12.3, zo0, zo1, outerZDoors, accent);
      addDoorWallZ(15.7, zo0, zo1, outerZDoors, accent);
      addDoorWallZ(-3.8, zo0, zo1, foyerDoor, palette.lineCyan);
      addDoorWallZ(3.8, zo0, zo1, foyerDoor, palette.lineCyan);

      // 4. Subdivide Corner Quadrants into 2x2 Interconnected Offices (4 rooms per corner)
      for (const sx of [-1, 1]) {
        const wallMidX = sx * 21.8;
        addDoorWallZ(wallMidX, zo0, zo1, outerZDoors, palette.lineSlate);
        const [cx0, cx1] = sx < 0 ? [-28.0, -15.7] : [15.7, 28.0];
        const midDoorsX: Array<[number, number]> =
          sx < 0 ? [[-25.5, -23.5], [-19.5, -17.5]] : [[17.5, 19.5], [23.5, 25.5]];
        addDoorWallX(cx0, cx1, zDiv, midDoorsX, palette.lineSlate);

        // Center-Flank Subdivisions (3 interconnected rooms)
        const [fx0, fx1] = sx < 0 ? [-12.3, -3.8] : [3.8, 12.3];
        const fDoorX: Array<[number, number]> = sx < 0 ? [[-9.5, -7.1]] : [[7.1, 9.5]];
        addDoorWallX(fx0, fx1, zDiv, fDoorX, palette.lineSlate);
        const [dz0, dz1] = zSpan(zDiv, zOuter);
        addDoorWallZ(sx * 8.0, dz0, dz1, [zSpan(zSign * 23.9, zSign * 26.1)], palette.lineSlate);
      }
    };

    if (f === 0) {
      // 1F: Grand South Reception Lobby + Enclosed Wing Security Rooms + Full North & Mid-Wing Corridors
      buildMidWingCorridors();
      buildHalfFloorCorridorsAndRooms(-1);

      // South Grand Reception Counter, Turnstiles & Marble Pillars (keeping player & ally spawns clear)
      addRoomBox(0, fy, 19.5, 8.6, 1.12, 1.4, palette.occluderMetal, palette.lineCyan, true);
      for (const tx of [-5.5, -2.0, 2.0, 5.5]) {
        addRoomBox(tx, fy, 13.5, 1.4, 1.05, 0.7, palette.occluderConcrete, palette.lineAmber);
      }
      for (const px of [-11.5, 11.5]) {
        addRoomBox(px, fy, 18.0, 1.1, fullWallH, 1.1, palette.occluderConcrete, palette.lineCyan);
      }

      // Far-SW & Far-SE Enclosed Security / Mail Rooms opening onto South Lobby
      for (const sx of [-1, 1]) {
        addDoorWallZ(sx * 16.5, 13.8, 28.0, [[15.0, 17.4], [21.0, 23.4]], palette.lineCyan);
        const [rx0, rx1] = sx < 0 ? [-28.0, -16.5] : [16.5, 28.0];
        addDoorWallX(rx0, rx1, 13.8, [sx < 0 ? [-24.4, -22.0] : [22.0, 24.4]], palette.lineCyan);
        addDoorWallX(rx0, rx1, 20.5, [sx < 0 ? [-23.4, -21.0] : [21.0, 23.4]], palette.lineSlate);
        addRoomBox(sx * 22.2, fy, 17.2, 2.4, 0.9, 1.1, palette.occluderMetal, palette.lineTeal);
        addRoomBox(sx * 22.2, fy, 24.2, 2.4, 0.9, 1.1, palette.occluderMetal, palette.lineAmber);
      }
      // 1F North Freight Dock Containers inside North Rooms
      addRoomBox(-8.2, fy, -25.2, 2.0, 1.5, 3.6, palette.occluderMetal, palette.lineAmber, true);
      addRoomBox(8.2, fy, -25.2, 2.0, 1.5, 3.6, palette.occluderMetal, palette.lineCyan, true);
    } else if (f === 1 || f === 4 || f === 7) {
      // 2F, 5F, 8F: Full Hallway Network + Cubicle Suites (NW/SE) + Conference Rooms (NE/SW)
      buildMidWingCorridors();
      buildHalfFloorCorridorsAndRooms(-1);
      buildHalfFloorCorridorsAndRooms(1);

      // Cubicle Partitions & Desks inside NW & SE rooms (centered safely away from doors)
      for (const [rx, rz] of [
        [-24.8, -25.3], [-18.8, -25.3], [-24.8, -19.9], [-18.8, -19.9],
        [24.8, 25.3], [18.8, 25.3], [24.8, 19.9], [18.8, 19.9],
      ] as Array<[number, number]>) {
        addRoomBox(rx, fy, rz, 2.2, 1.28, 0.22, palette.occluderInterior, palette.lineTeal);
        addRoomBox(rx, fy, rz + 0.75, 1.8, 0.78, 0.75, palette.occluderMetal, palette.lineSlate);
      }
      // Conference Tables inside NE & SW Suites
      for (const [cx, cz] of [
        [24.8, -19.9], [18.8, -25.3], [-24.8, 19.9], [-18.8, 25.3],
        [8.0, -19.9], [-8.0, 19.9],
      ] as Array<[number, number]>) {
        addRoomBox(cx, fy, cz, 2.6, 0.85, 1.15, palette.occluderMetal, palette.lineAmber);
      }
      // Central North/South Foyer low reception cover
      addRoomBox(0, fy, -20.2, 3.6, 1.05, 0.9, palette.occluderConcrete, palette.lineSlate);
      addRoomBox(0, fy, 20.2, 3.6, 1.05, 0.9, palette.occluderConcrete, palette.lineSlate);
    } else if (f === 2 || f === 5 || f === 8) {
      // 3F, 6F, 9F: Full Executive Suite Labyrinth & Hallway Cover
      buildMidWingCorridors();
      buildHalfFloorCorridorsAndRooms(-1);
      buildHalfFloorCorridorsAndRooms(1);

      // Executive Desks & Cabinets inside Corner Suites
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addRoomBox(sx * 24.8, fy, sz * 25.3, 1.8, 0.86, 0.95, palette.occluderMetal, palette.lineAmber);
          addRoomBox(sx * 18.8, fy, sz * 19.9, 1.8, 0.86, 0.95, palette.occluderMetal, palette.lineCyan);
          addRoomBox(sx * 8.0, fy, sz * 19.9, 2.2, 0.86, 0.95, palette.occluderMetal, accent);
        }
      }
      // Tactical Hallway Cover Barricades along long corridors (leaving wide walking lanes around)
      addRoomBox(-7.0, fy, -15.5, 1.4, 1.12, 0.55, palette.occluderConcrete, palette.lineAmber);
      addRoomBox(7.0, fy, 15.5, 1.4, 1.12, 0.55, palette.occluderConcrete, palette.lineAmber);
    } else if (f === 3 || f === 6) {
      // 4F & 7F: Enclosed High-Security Server Vaults (North) + Enclosed Trading Rooms (South)
      buildMidWingCorridors();
      buildHalfFloorCorridorsAndRooms(-1);
      buildHalfFloorCorridorsAndRooms(1);

      // Server Racks packed inside North Server Suites
      for (const sx of [-24.8, -18.8, -8.0, 8.0, 18.8, 24.8]) {
        addRoomBox(sx, fy, -25.3, 1.9, 2.25, 0.95, palette.occluderDark, palette.lineCyan);
        addRoomBox(sx, fy, -19.9, 1.9, 2.25, 0.95, palette.occluderDark, palette.lineAmber);
      }
      // Tiered Trading Consoles inside South Rooms
      for (const tx of [-24.8, -18.8, -8.0, 8.0, 18.8, 24.8]) {
        addRoomBox(tx, fy, 19.9, 2.4, 1.08, 0.95, palette.occluderMetal, accent);
        addRoomBox(tx, fy, 25.3, 2.4, 1.08, 0.95, palette.occluderMetal, palette.lineTeal);
      }
    } else {
      // 10F (f === 9): Covered North Penthouse Corridor & Executive War Room + South Rooftop Helipad
      const roofY = fy + FLOOR_H;
      addFloorSlab(0, roofY, -18.5, 56.0, 19.0, palette.lineCyan);
      buildHalfFloorCorridorsAndRooms(-1);
      // Penthouse War Room Table & Console Cover
      addRoomBox(0, fy, -22.5, 4.4, 0.95, 1.8, palette.occluderMetal, palette.lineCyan);
      addRoomBox(-18.8, fy, -19.9, 2.4, 1.05, 1.0, palette.occluderConcrete, palette.lineAmber);
      addRoomBox(18.8, fy, -19.9, 2.4, 1.05, 1.0, palette.occluderConcrete, palette.lineAmber);

      // South Open Helipad Terrace (raised pad + HVAC units as tactical cover)
      addTBox(0, fy + 0.14, 18.5, 12.0, 0.28, 12.0, palette.occluderMetal, palette.lineTeal, {
        collide: true,
        walkableTop: true,
        minSupportY: fy - 0.5,
      });
      addRoomBox(-15.5, fy, 19.0, 3.6, 1.35, 2.6, palette.occluderMetal, palette.lineAmber, true);
      addRoomBox(15.5, fy, 19.0, 3.6, 1.35, 2.6, palette.occluderMetal, palette.lineAmber, true);
    }
  }

  // Flush batched Tower boxes into InstancedMesh per textured surface material
  const towerUnitBox = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const tByMat = new Map<THREE.Material, TowerBox[]>();
  const tDummy = new THREE.Object3D();
  for (const b of towerBoxes) {
    let arr = tByMat.get(b.mat);
    if (!arr) {
      arr = [];
      tByMat.set(b.mat, arr);
    }
    arr.push(b);
  }
  tByMat.forEach((items, mat) => {
    const inst = new THREE.InstancedMesh(towerUnitBox, mat, items.length);
    inst.receiveShadow = true;
    inst.castShadow = false;
    items.forEach((b, idx) => {
      tDummy.position.set(b.cx, b.cy, b.cz);
      tDummy.scale.set(b.w, b.h, b.d);
      tDummy.updateMatrix();
      inst.setMatrixAt(idx, tDummy.matrix);
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  });

  // Supply Points across Floors 1F, 4F, 5F, 7F, 10F
  supplyPoints.push(
    { id: 'sup-tower-1f', x: 14.0, y: 0.0, z: 22.0 },
    { id: 'sup-tower-4f', x: 0.0, y: 3 * FLOOR_H, z: -15.5 },
    { id: 'sup-tower-5f', x: 0.0, y: 4 * FLOOR_H, z: 0.0 },
    { id: 'sup-tower-7f', x: 14.0, y: 6 * FLOOR_H, z: 0.0 },
    { id: 'sup-tower-10f', x: 0.0, y: 9 * FLOOR_H, z: -15.5 }
  );

  // 80 Multi-Floor Corridor Hub & Intersection Waypoints (8 clear hallway nodes per floor from 1F to 10F)
  for (let f = 0; f < NUM_FLOORS; f++) {
    const fy = f * FLOOR_H;
    waypoints.push(
      new THREE.Vector3(0, fy, -15.5),
      new THREE.Vector3(0, fy, 15.5),
      new THREE.Vector3(-14.0, fy, 0),
      new THREE.Vector3(14.0, fy, 0),
      new THREE.Vector3(-14.0, fy, -15.5),
      new THREE.Vector3(14.0, fy, -15.5),
      new THREE.Vector3(-14.0, fy, 15.5),
      new THREE.Vector3(14.0, fy, 15.5)
    );
  }

  return {
    playerSpawnDefault: new THREE.Vector3(0, 0.0, 23.5),
    playerYawDefault: 0,
    allyFlagPos: new THREE.Vector3(0, 1 * FLOOR_H, 23.5),
    enemyFlagPos: new THREE.Vector3(0, 8 * FLOOR_H, -23.5),
    allyBotSpawns: [
      new THREE.Vector3(-8.5, 0.0, 23.0),
      new THREE.Vector3(8.5, 0.0, 23.0),
      new THREE.Vector3(-14.0, 1 * FLOOR_H, 0.0),
      new THREE.Vector3(14.0, 1 * FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 2 * FLOOR_H, 15.5),
      new THREE.Vector3(-14.0, 3 * FLOOR_H, 0.0),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(0.0, 9 * FLOOR_H, -15.5),
      new THREE.Vector3(0.0, 9 * FLOOR_H, 11.5),
      new THREE.Vector3(-14.0, 8 * FLOOR_H, 0.0),
      new THREE.Vector3(14.0, 8 * FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 7 * FLOOR_H, -15.5),
      new THREE.Vector3(-14.0, 6 * FLOOR_H, 0.0),
      new THREE.Vector3(14.0, 5 * FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 4 * FLOOR_H, 0.0),
      new THREE.Vector3(-14.0, 4 * FLOOR_H, 0.0),
      new THREE.Vector3(0.0, 3 * FLOOR_H, -15.5),
    ],
    domZones: [
      { id: 'A', label: tx('2F 西フロア', '2F west floor'), pos: new THREE.Vector3(-14.0, 1 * FLOOR_H, 0.0), radius: 4.4 },
      { id: 'B', label: tx('5F 中央橋', '5F central bridge'), pos: new THREE.Vector3(0.0, 4 * FLOOR_H, 0.0), radius: 4.2 },
      { id: 'C', label: tx('8F 東フロア', '8F east floor'), pos: new THREE.Vector3(14.0, 7 * FLOOR_H, 0.0), radius: 4.4 },
    ],
    extractStartPos: new THREE.Vector3(0.0, 0.0, 23.5),
    extractIntelPositions: [
      new THREE.Vector3(0.0, 2 * FLOOR_H, -15.5),
      new THREE.Vector3(14.0, 5 * FLOOR_H, 0.0),
      new THREE.Vector3(-14.0, 8 * FLOOR_H, 0.0),
    ],
    extractHelipadPos: new THREE.Vector3(0.0, 9 * FLOOR_H, 18.5),
    defenseCorePos: new THREE.Vector3(0.0, 4 * FLOOR_H, 0.0),
    foxhuntStartPos: new THREE.Vector3(0.0, 9 * FLOOR_H, -15.5),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: new THREE.Vector3(0.0, 0.0, 24.5),
    orbitTarget: new THREE.Vector3(0, 17.5, 0),
  };
}

export function dressTower(ctx: TowerBuildContext): void {
  const { palette: P } = ctx;
  const kit = createBuildKit(ctx);
  // stair and escalator lanes as laid out in buildTower (floor f → f+1; even floors use the outer
  // stair lane / outer escalator lane, odd floors the inner ones)
  const FLOOR_H = 3.8;
  const lanes: ZLane[] = [];
  for (let f = 0; f < 9; f++) {
    const fy = f * FLOOR_H, ny = (f + 1) * FLOOR_H, even = f % 2 === 0;
    lanes.push({ x0: even ? -26 : -23, x1: even ? -23 : -20, z0: -6.3, z1: 6.3, yZ0: even ? ny : fy, yZ1: even ? fy : ny, floorY: fy });
    lanes.push({ x0: even ? 23 : 20, x1: even ? 26 : 23, z0: -6.3, z1: 6.3, yZ0: even ? fy : ny, yZ1: even ? ny : fy, floorY: fy });
    lanes.push({ x0: even ? -8.5 : -6.35, x1: even ? -6.35 : -4.2, z0: -6.4, z1: 6.4, yZ0: even ? ny : fy, yZ1: even ? fy : ny, floorY: fy });
    lanes.push({ x0: even ? 6.35 : 4.2, x1: even ? 8.5 : 6.35, z0: -6.4, z1: 6.4, yZ0: even ? fy : ny, yZ1: even ? ny : fy, floorY: fy });
  }
  addLaneRails(kit.box, lanes, P.occluderMetal);
  addOfficeFurniture(ctx, kit, { desks: TOWER_DESKS, plants: TOWER_PLANTS, lights: TOWER_LIGHTS, slab: 0.34 });
  finishTower(ctx, kit);
  kit.flush();
}
