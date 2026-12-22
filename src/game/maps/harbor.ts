/**
 * 港湾 (harbor): mega drydock (−5.4 m) with a container maze, two viaducts, the 3-floor east port
 * terminal, the west customs warehouse and the south fuel terminal. Moved out of worldMap.ts unchanged
 * (same colliders, walkables, waypoints and anchors); the review additions live in dressHarbor below.
 */
import * as THREE from 'three';
import type { VillageBuildContext } from './village';
import type { MetroAnchors } from './metropolis';
import { groundHeightAt } from '../worldMap';
import { createBuildKit } from './buildKit';
import {
  HARBOR_CRANES,
  HARBOR_GATE_E,
  HARBOR_PILES_SE,
  HARBOR_RAIL_W,
  HARBOR_REEFER_NE,
  HARBOR_SHEDS_SW,
  HARBOR_TRAILERS_NW,
  HARBOR_YARD_N,
  HARBOR_BLOCKERS,
  HARBOR_DOCK_BOXES,
} from '../harborLayout';
import { tx } from '../../i18n';

type BoxOpts = { collide?: boolean; walkableTop?: boolean; minSupportY?: number; tag?: string; castShadow?: boolean };
export interface HarborBuildContext extends VillageBuildContext {
  /** worldMap's legacy box helper (centre + size, wireframe line material). */
  addBoxStructure: (cx: number, cy: number, cz: number, w: number, h: number, d: number, occluder: THREE.Material, lineMat: THREE.LineBasicMaterial, options?: BoxOpts) => void;
  /** worldMap's legacy shipping container (3.0 × 2.8 × 6.6 m). */
  addShippingContainer: (cx: number, cz: number, rotY: number, openEnds: boolean, lineMat: THREE.LineBasicMaterial, forcedY?: number) => void;
}

export function buildHarbor(ctx: HarborBuildContext): MetroAnchors {
  const { palette, supplyPoints, waypoints, addRamp, addBoxStructure, addShippingContainer } = ctx;
  dressHarbor(ctx);
  // =========================================================================
  // MAP 3: HARBOR — Mega Drydock (-5.4m), Dual Viaducts (+5.8m / +5.2m),
  // 3F East Port Terminal, 2F West Customs Warehouse, South Fuel Terminal
  // =========================================================================
  const dockFloor = -5.4;
  const seawallY = 3.4;
  const viaductY = 5.8;
  const northPassY = 5.2;

  // 3A. Main Central Overhead Viaduct Highway (x: -54..+54, z: -4.6..+4.6, y = 5.8m)
  addBoxStructure(0, viaductY - 0.25, 0, 108, 0.5, 9.2, palette.occluderMetal, palette.lineAmber, {
    collide: true,
    walkableTop: true,
    minSupportY: 4.2,
  });
  addRamp(-66.5, -53.5, -4.6, 4.6, seawallY - 0.15, viaductY, 'x', palette.occluderConcrete, palette.lineAmber, 2.2);
  addRamp(53.5, 66.5, -4.6, 4.6, viaductY, seawallY - 0.15, 'x', palette.occluderConcrete, palette.lineAmber, 2.2);
  for (const px of [-32, -12, 12, 32]) {
    for (const pz of [-3.8, 3.8]) {
      const pierH = viaductY - 0.5 - (dockFloor - 0.4);
      addBoxStructure(px, dockFloor - 0.4 + pierH / 2, pz, 1.4, pierH, 1.4, palette.occluderConcrete, palette.lineSlate);
    }
  }
  // (review fix) The viaduct's own ramps run into the terminal and the warehouse and under their 2F decks,
  // so the deck was unreachable. Rails now stop at x ±52 and four stairs lead down to the seawall pads.
  addBoxStructure(0, viaductY + 0.52, -4.4, 104, 1.04, 0.28, palette.occluderMetal, palette.lineAmber);
  addBoxStructure(0, viaductY + 0.52, 4.4, 104, 1.04, 0.28, palette.occluderMetal, palette.lineAmber);
  for (const sx of [-1, 1]) {
    const x0 = sx < 0 ? -54 : 52;
    addRamp(x0, x0 + 2, 4.6, 9.6, viaductY, seawallY, 'z', palette.occluderMetal, palette.lineAmber, seawallY - 0.5);
    addRamp(x0, x0 + 2, -9.6, -4.6, seawallY, viaductY, 'z', palette.occluderMetal, palette.lineAmber, seawallY - 0.5);
  }
  for (const bx of [-22, 0, 22]) {
    addBoxStructure(bx, viaductY + 0.55, bx === 0 ? 0 : (bx > 0 ? 1.5 : -1.5), 0.7, 1.1, 3.2, palette.occluderConcrete, palette.lineCyan);
  }

  // 3B. North Cargo Overpass & Crane Tower (z = -38, x: -50..+50, y = 5.2m)
  addBoxStructure(0, northPassY - 0.22, -38, 100, 0.44, 6.4, palette.occluderMetal, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: 3.8,
  });
  addRamp(-60.5, -49.5, -41.2, -34.8, seawallY - 0.15, northPassY, 'x', palette.occluderConcrete, palette.lineCyan, 2.2);
  addRamp(49.5, 60.5, -41.2, -34.8, northPassY, seawallY - 0.15, 'x', palette.occluderConcrete, palette.lineCyan, 2.2);
  for (const px of [-28, 0, 28]) {
    for (const pz of [-40.6, -35.4]) {
      const pierH = northPassY - 0.44 - (dockFloor - 0.4);
      addBoxStructure(px, dockFloor - 0.4 + pierH / 2, pz, 1.1, pierH, 1.1, palette.occluderConcrete, palette.lineSlate);
    }
  }
  addBoxStructure(0, northPassY + 0.48, -41.0, 100, 0.96, 0.26, palette.occluderMetal, palette.lineCyan);
  addBoxStructure(0, northPassY + 0.48, -35.0, 100, 0.96, 0.26, palette.occluderMetal, palette.lineCyan);

  // 3C. Drydock Corner Vehicle Ramps (Seawall +3.4m <-> Drydock -5.4m)
  addRamp(-50.6, -27.4, 28, 36, seawallY, dockFloor, 'x', palette.occluderConcrete, palette.lineCyan, dockFloor - 0.6);
  addRamp(27.4, 50.6, -36, -28, dockFloor, seawallY, 'x', palette.occluderConcrete, palette.lineCyan, dockFloor - 0.6);
  addRamp(-26, -18, 41.4, 62.6, dockFloor, seawallY, 'z', palette.occluderConcrete, palette.lineAmber, dockFloor - 0.6);
  addRamp(18, 26, -62.6, -41.4, seawallY, dockFloor, 'z', palette.occluderConcrete, palette.lineAmber, dockFloor - 0.6);

  // 3D. Drydock Multi-Level Container Maze & Central Pier Causeway (-5.4m)
  addBoxStructure(0, dockFloor + 1.4, 0, 26.0, 2.8, 12.0, palette.occluderConcrete, palette.lineSlate, {
    collide: true,
    walkableTop: true,
    minSupportY: dockFloor + 1.5,
  });
  addRamp(-20.5, -12.5, -6, 6, dockFloor, dockFloor + 2.8, 'x', palette.occluderMetal, palette.lineAmber, dockFloor - 0.6);
  addRamp(12.5, 20.5, -6, 6, dockFloor + 2.8, dockFloor, 'x', palette.occluderMetal, palette.lineAmber, dockFloor - 0.6);

  addShippingContainer(-20, -22, 0, true, palette.lineCyan, dockFloor);
  addShippingContainer(20, 22, 0, true, palette.lineAmber, dockFloor);
  addShippingContainer(-18, 18, Math.PI / 2, false, palette.lineTeal, dockFloor);
  addShippingContainer(18, -18, Math.PI / 2, false, palette.lineSlate, dockFloor);
  addShippingContainer(0, -26, 0, false, palette.lineAmber, dockFloor);
  addShippingContainer(0, 26, 0, false, palette.lineCyan, dockFloor);
  // Double-stacked climbable container tower in Drydock
  addShippingContainer(-30, -48, 0, false, palette.lineTeal, dockFloor);
  addShippingContainer(-30, -48, 0, true, palette.lineCyan, dockFloor + 2.8);
  addRamp(-31.5, -28.5, -45.3, -33.5, dockFloor + 2.8, dockFloor, 'z', palette.occluderMetal, palette.lineAmber, dockFloor - 0.6);

  // Drydock low tactical barriers
  for (const [bx, bz] of [[0, -14], [0, 14], [-10, -44], [10, 44]] as Array<[number, number]>) {
    addBoxStructure(bx, dockFloor + 0.55, bz, 6.0, 1.1, 0.75, palette.occluderConcrete, palette.lineAmber);
  }

  // 3E. Expanded East Port Control & 3-Story Terminal (x: 56..88, z: -26..+20)
  const eastF2 = 7.2;
  const eastF3 = 11.0;
  addBoxStructure(72, seawallY - 0.27, -3, 32.4, 0.7, 46.4, palette.occluderConcrete, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: 2.2,
  });
  // Outer 1F walls with wide dockside bays
  addBoxStructure(56.2, seawallY + 1.9, -18.0, 0.5, 3.8, 16.0, palette.occluderInterior, palette.lineCyan);
  // (no wall piece at z -6..0: the viaduct ramp runs through here into the terminal)
  addBoxStructure(56.2, seawallY + 1.9, 12.0, 0.5, 3.8, 16.0, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(87.8, seawallY + 1.9, -3.0, 0.5, 3.8, 46.0, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(65.0, seawallY + 1.9, -25.8, 17.0, 3.8, 0.5, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(81.5, seawallY + 1.9, -25.8, 12.0, 3.8, 0.5, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(65.0, seawallY + 1.9, 19.8, 17.0, 3.8, 0.5, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(81.5, seawallY + 1.9, 19.8, 12.0, 3.8, 0.5, palette.occluderInterior, palette.lineCyan);
  // Interior 1F terminal partitions
  addBoxStructure(70.0, seawallY + 1.9, -10.0, 0.45, 3.8, 18.0, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(70.0, seawallY + 1.9, 10.0, 0.45, 3.8, 14.0, palette.occluderConcrete, palette.lineAmber);
  // 2F Main Deck (x: 56..79) + 2F South Landing (x: 79..87.8, z: 0..19.8) leaving stairwell open at x: 79..87.8, z: -16..0
  addBoxStructure(67.5, eastF2 - 0.18, -3, 23.0, 0.36, 45.6, palette.occluderInterior, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  addBoxStructure(83.4, eastF2 - 0.18, 9.9, 8.8, 0.36, 19.8, palette.occluderInterior, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  addBoxStructure(83.4, eastF2 - 0.18, -20.9, 8.8, 0.36, 9.8, palette.occluderInterior, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  addRamp(79.0, 87.8, -16.4, 0.5, seawallY, eastF2, 'z', palette.occluderMetal, palette.lineAmber, seawallY - 0.5);
  addBoxStructure(79.0, eastF2 + 0.55, -8.0, 0.35, 1.1, 16.0, palette.occluderInterior, palette.lineAmber);
  addBoxStructure(56.2, eastF2 + 0.55, -3, 0.45, 1.1, 45.6, palette.occluderInterior, palette.lineCyan);
  // 3F Control Tower Deck (z: -11..+5, x: 64..80) + Ramp 2F->3F (z: 4.8..14.0)
  addBoxStructure(72, eastF3 - 0.18, -3, 16.0, 0.36, 16.0, palette.occluderDark, palette.lineAmber, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF3 - 1.0,
  });
  addRamp(68.0, 76.0, 4.6, 14.2, eastF3, eastF2, 'z', palette.occluderMetal, palette.lineAmber, eastF2 - 0.5);
  addBoxStructure(64.2, eastF3 + 0.55, -3, 0.4, 1.1, 15.6, palette.occluderInterior, palette.lineAmber);

  // 3F. Expanded West Customs Warehouse & 2F Catwalk (x: -88..-56, z: -24..+26)
  const westCatY = 6.8;
  addBoxStructure(-72, seawallY - 0.27, 1, 32.4, 0.7, 50.4, palette.occluderConcrete, palette.lineTeal, {
    collide: true,
    walkableTop: true,
    minSupportY: 2.2,
  });
  addBoxStructure(-56.2, seawallY + 1.9, -16.0, 0.5, 3.8, 16.0, palette.occluderInterior, palette.lineTeal);
  // (no wall piece at z -3..5: the viaduct ramp runs through here into the warehouse)
  addBoxStructure(-56.2, seawallY + 1.9, 18.0, 0.5, 3.8, 16.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-87.8, seawallY + 1.9, 1, 0.5, 3.8, 50.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-72, seawallY + 1.9, -23.8, 31.6, 3.8, 0.5, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-72, seawallY + 1.9, 25.8, 31.6, 3.8, 0.5, palette.occluderInterior, palette.lineTeal);
  // Warehouse Interior Container Storage & 2F Catwalk Gallery (ends at z = +14.0 so ramp z: 14..24 is unobstructed)
  addShippingContainer(-72, -10, 0, true, palette.lineTeal, seawallY);
  addShippingContainer(-72, 12, 0, false, palette.lineAmber, seawallY);
  addBoxStructure(-61.0, westCatY - 0.18, -4.5, 9.6, 0.36, 37.0, palette.occluderInterior, palette.lineTeal, {
    collide: true,
    walkableTop: true,
    minSupportY: westCatY - 1.0,
  });
  addRamp(-65.8, -56.2, 13.4, 24.4, westCatY, seawallY, 'z', palette.occluderMetal, palette.lineAmber, seawallY - 0.5);
  // Warehouse Roof Canopy (high enough for 2.8m headroom above 2F catwalk)
  addBoxStructure(-72, seawallY + 6.4, 1, 32.4, 0.32, 50.4, palette.occluderDark, palette.lineSlate, {
    collide: true,
    walkableTop: true,
    minSupportY: seawallY + 5.4,
  });

  // 3G. South Coastal Fuel Terminal (x: -44..+44, z: +70..+102)
  for (const [fx, fz] of [[-24, 82], [-8, 88], [10, 82], [26, 88]] as Array<[number, number]>) {
    addBoxStructure(fx, seawallY + 2.0, fz, 6.4, 4.0, 6.4, palette.occluderMetal, palette.lineAmber, {
      collide: true,
      walkableTop: true,
      minSupportY: seawallY + 3.0,
    });
  }
  addBoxStructure(0, seawallY + 0.55, 72, 14.0, 1.1, 0.8, palette.occluderConcrete, palette.lineCyan);

  supplyPoints.push(
    { id: 'sup-harbor-east', x: 64.0, y: seawallY, z: -12.0 },
    { id: 'sup-harbor-west', x: -66.0, y: seawallY, z: 2.0 },
    { id: 'sup-harbor-dock', x: 0.0, y: dockFloor, z: 20.0 },
    { id: 'sup-harbor-via', x: 0.0, y: viaductY, z: 0.0 },
    { id: 'sup-harbor-south', x: 0.0, y: seawallY, z: 78.0 }
  );

  waypoints.push(
    new THREE.Vector3(64, seawallY, -3),
    new THREE.Vector3(66, eastF2, -3),
    new THREE.Vector3(72, eastF3, -3),
    new THREE.Vector3(-66, seawallY, 1),
    new THREE.Vector3(-61, westCatY, 1),
    new THREE.Vector3(0, viaductY, 0),
    new THREE.Vector3(0, northPassY, -38),
    new THREE.Vector3(0, dockFloor + 2.8, 0),
    new THREE.Vector3(0, dockFloor, -20),
    new THREE.Vector3(0, dockFloor, 20),
    new THREE.Vector3(-28, dockFloor, 32),
    new THREE.Vector3(28, dockFloor, -32),
    new THREE.Vector3(0, seawallY, 78)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(66, seawallY, 26),
    playerYawDefault: Math.PI * 0.6,
    allyFlagPos: new THREE.Vector3(72, seawallY, -3),
    enemyFlagPos: new THREE.Vector3(-72, seawallY, 1),
    allyBotSpawns: [
      new THREE.Vector3(60, seawallY, -14),
      new THREE.Vector3(60, seawallY, 12),
      new THREE.Vector3(66, eastF2, -3),
      new THREE.Vector3(72, eastF3, -3),
      new THREE.Vector3(46, seawallY, 18),
      new THREE.Vector3(52.5, seawallY, -20), // (review fix) was (34, 3.4, -20): in the air over the dock
    ],
    enemyBotSpawns: [
      new THREE.Vector3(-72, seawallY, 1),
      new THREE.Vector3(-61, westCatY, -8),
      new THREE.Vector3(-48, seawallY, -22),
      new THREE.Vector3(0, viaductY, 0),
      new THREE.Vector3(0, northPassY, -38),
      new THREE.Vector3(-20, dockFloor, -22),
      new THREE.Vector3(20, dockFloor, 22),
      new THREE.Vector3(0, dockFloor + 2.8, 0),
      new THREE.Vector3(-12, dockFloor, 36),
      new THREE.Vector3(12, dockFloor, -36),
    ],
    domZones: [
      { id: 'A', label: tx('西税関倉庫', 'West customs warehouse'), pos: new THREE.Vector3(-72, seawallY, 1), radius: 5.2 },
      { id: 'B', label: tx('中央高架橋', 'Central viaduct'), pos: new THREE.Vector3(0, viaductY, 0), radius: 4.8 },
      { id: 'C', label: tx('地下ドック底', 'Drydock floor'), pos: new THREE.Vector3(0, dockFloor, 20), radius: 5.2 },
    ],
    extractStartPos: new THREE.Vector3(0, seawallY, 96),
    extractIntelPositions: [
      new THREE.Vector3(-20, dockFloor, -22),
      new THREE.Vector3(72, eastF3, -3),
      new THREE.Vector3(-61, westCatY, 12),
    ],
    extractHelipadPos: new THREE.Vector3(0, groundHeightAt('harbor', 0, -90), -90),
    defenseCorePos: new THREE.Vector3(63, seawallY, -3),
    foxhuntStartPos: new THREE.Vector3(-72, seawallY, 1),
    foxhuntStartYaw: -Math.PI * 0.5,
    foxhuntExtractPos: new THREE.Vector3(78, groundHeightAt('harbor', 78, -56), -56),
    orbitTarget: new THREE.Vector3(0, 2.0, 0),
    // (review) CTF flags pinned to where the automatic placement put them before the review added
    // waypoints, so the objectives stay as they were
    ctfFlagSites: [
      new THREE.Vector3(28, dockFloor, -32),
      new THREE.Vector3(20, dockFloor, 22),
      new THREE.Vector3(64, seawallY, -12),
      new THREE.Vector3(-20, dockFloor, -22),
      new THREE.Vector3(-28, dockFloor, 32),
      new THREE.Vector3(-48, seawallY, -22),
    ],
  };
}

/**
 * Review additions around the original layout: container yard, reefer stacks, trailer park, truck gate,
 * rail sidings, sheds, bulk piles, ship-to-shore cranes, bollards and light masts. Props sit on the
 * lowest ground under their footprint (the terrain is unchanged), so they never float on the hills.
 */
function dressHarbor(ctx: HarborBuildContext): void {
  const { palette: P, group, colliders, sightOccluders, waypoints, trackGeo, addRamp } = ctx;
  const kit = createBuildKit(ctx);
  const gw = (x: number, z: number) => new THREE.Vector3(x, groundHeightAt('harbor', x, z), z);
  const { box } = kit;
  const gyMin = (x0: number, x1: number, z0: number, z1: number) =>
    Math.min(groundHeightAt('harbor', x0, z0), groundHeightAt('harbor', x1, z0), groundHeightAt('harbor', x0, z1), groundHeightAt('harbor', x1, z1), groundHeightAt('harbor', (x0 + x1) / 2, (z0 + z1) / 2));
  const steel = new THREE.MeshStandardMaterial({ color: 0x3d4a57, metalness: 0.45, roughness: 0.55 });
  const craneMat = new THREE.MeshStandardMaterial({ color: 0xc8452f, metalness: 0.35, roughness: 0.55 });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff1d0 });
  const spreaderMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.4, roughness: 0.6 });
  ctx.disposableMats.push(steel, craneMat, lampMat, spreaderMat);
  const boxMats = [P.containerOlive, P.containerRust, P.containerNavy, P.containerHazard];
  /** A stack of containers; `alongX` = long side along x. Bottom on the lowest ground under it. */
  const stack = (x0: number, z0: number, alongX: boolean, levels: number, k: number) => {
    const x1 = x0 + (alongX ? 6.1 : 2.45);
    const z1 = z0 + (alongX ? 2.45 : 6.1);
    const y = gyMin(x0, x1, z0, z1) - 0.1;
    for (let l = 0; l < levels; l++) box(x0, x1, y + l * 2.6, y + (l + 1) * 2.6, z0, z1, boxMats[(k + l * 2) % 4]);
  };

  // North container yard: blocks of two stacks along x, varied heights, lanes between the rows
  {
    const Y = HARBOR_YARD_N;
    let k = 0;
    for (const zc of Y.rows) {
      for (let x = Y.x0; x + Y.block <= Y.x1 + 0.01; x += Y.block + Y.gap) {
        const h = 1 + ((k * 7 + Math.round(zc)) % 3 + 3) % 3;
        stack(x, zc - 1.25, true, h, k);
        stack(x + 6.6, zc - 1.25, true, Math.max(1, h - ((k % 2) ? 1 : 0)), k + 1);
        k++;
      }
    }
    for (const x of [-30, 0, 30]) for (const zc of [-83, -111]) waypoints.push(gw(x + 5, zc));
  }
  // North-east reefer stacks (rows along z) and north-west trailer park
  {
    const R = HARBOR_REEFER_NE;
    let k = 0;
    for (const x of R.cols) {
      const zEnd = x > 80 ? -96 : R.z0;
      for (let z = R.z1 - 6.1; z >= zEnd; z -= 10.1) {
        stack(x, z, false, 1 + (k % 2), k + 2);
        k++;
      }
    }
    const T = HARBOR_TRAILERS_NW;
    for (const x of T.cols) {
      for (let z = T.z1 - 13; z >= T.z0; z -= 18) {
        const y = gyMin(x, x + 2.6, z, z + 13);
        box(x, x + 2.6, y + 1.1, y + 3.9, z, z + 13, boxMats[(k++) % 3]);
        box(x + 0.3, x + 2.3, y, y + 1.1, z + 1, z + 3, P.occluderDark); // landing legs / bogie
        box(x + 0.3, x + 2.3, y, y + 1.1, z + 10, z + 12, P.occluderDark);
      }
    }
    waypoints.push(gw(70, -70), gw(94, -60), gw(-70, -70), gw(-94, -80));
  }
  // East truck gate: gate house, barrier arms, booths, parked trucks, fence
  {
    const G = HARBOR_GATE_E;
    const y = gyMin(G.gateX - 3, G.gateX + 3, -3, 3);
    box(G.gateX - 2, G.gateX + 2, y, y + 3.2, -3, 3, P.officeWall);
    box(G.gateX - 2.4, G.gateX + 2.4, y + 3.2, y + 3.4, -3.4, 3.4, steel);
    for (const z of [-10, 10]) {
      box(G.gateX - 1, G.gateX + 1, y, y + 2.6, z - 1, z + 1, P.officeWall);
      box(G.gateX - 0.06, G.gateX + 0.06, y + 0.9, y + 1.05, z - (z > 0 ? 7 : -1), z + (z > 0 ? -1 : 7), P.containerHazard, { collide: false });
    }
    box(G.gateX - 6, G.gateX + 6, y + 5.2, y + 5.6, -16, 16, steel); // canopy over the lanes
    for (const x of [G.gateX - 5.6, G.gateX + 5.6]) for (const z of [-15.6, 15.6]) box(x - 0.2, x + 0.2, y, y + 5.2, z - 0.2, z + 0.2, steel);
    let k = 0;
    for (const z of [-32, -24, 24, 32]) {
      for (let x = G.x0 + 2; x + 12 <= G.x1 - 2; x += 17) {
        if (Math.hypot(x + 12, z) > 138) continue;
        const yy = gyMin(x, x + 12, z - 1.3, z + 1.3);
        box(x + 9.5, x + 12, yy + 0.5, yy + 3.4, z - 1.25, z + 1.25, P.containerNavy); // cab
        box(x, x + 9.2, yy + 1.2, yy + 3.9, z - 1.25, z + 1.25, boxMats[(k++) % 4]); // trailer
        box(x + 0.5, x + 11.5, yy, yy + 1.2, z - 1.0, z + 1.0, P.occluderDark);
      }
    }
    for (const z of [-G.z1, G.z1]) box(G.x0, G.x1 - 4, gyMin(G.x0, G.x1, z, z), gyMin(G.x0, G.x1, z, z) + 2.4, z - 0.08, z + 0.08, steel);
    waypoints.push(gw(100, 0), gw(124, 0), gw(104, -28), gw(104, 28));
  }
  // West rail sidings: wagons on three tracks (crossing gaps at z ±20 and 0), loading platform
  {
    const R = HARBOR_RAIL_W;
    let k = 0;
    for (const xc of R.tracks) {
      for (let z = R.z0; z + 14 <= R.z1; z += 16) {
        if (Math.abs(z + 7) < 9 || Math.abs(z + 7 - 30) < 6 || Math.abs(z + 7 + 30) < 6) continue; // crossing gaps
        if (Math.hypot(xc, z + 14) > 138 || Math.hypot(xc, z) > 138) continue;
        const y = gyMin(xc - 1.5, xc + 1.5, z, z + 14);
        box(xc - 1.5, xc + 1.5, y + 1.0, y + 4.2, z, z + 14, k % 3 === 2 ? P.occluderMetal : boxMats[k % 3]);
        box(xc - 1.2, xc + 1.2, y, y + 1.0, z + 1, z + 3.5, P.occluderDark);
        box(xc - 1.2, xc + 1.2, y, y + 1.0, z + 10.5, z + 13, P.occluderDark);
        k++;
      }
      // rails
      box(xc - 0.8, xc - 0.7, gyMin(xc - 1, xc + 1, R.z0, R.z1) - 0.2, gyMin(xc - 1, xc + 1, R.z0, R.z1) + 0.15, R.z0, R.z1, steel, { collide: false, shadow: false });
      box(xc + 0.7, xc + 0.8, gyMin(xc - 1, xc + 1, R.z0, R.z1) - 0.2, gyMin(xc - 1, xc + 1, R.z0, R.z1) + 0.15, R.z0, R.z1, steel, { collide: false, shadow: false });
    }
    const Pf = R.platform;
    const py = gyMin(Pf.x0, Pf.x1, Pf.z0, Pf.z1) + Pf.h;
    box(Pf.x0, Pf.x1, py - 3, py, Pf.z0, Pf.z1, P.occluderConcrete, { walk: true });
    addRamp(Pf.x0, Pf.x1, Pf.z0 - 5, Pf.z0, groundHeightAt('harbor', (Pf.x0 + Pf.x1) / 2, Pf.z0 - 5), py, 'z', P.occluderConcrete, P.lineSlate, py - 2);
    addRamp(Pf.x0, Pf.x1, Pf.z1, Pf.z1 + 5, py, groundHeightAt('harbor', (Pf.x0 + Pf.x1) / 2, Pf.z1 + 5), 'z', P.occluderConcrete, P.lineSlate, py - 2);
    for (const z of [-30, -6, 18]) box(Pf.x0 + 0.2, Pf.x1 - 0.2, py, py + 1.2, z, z + 2.4, P.crateWood);
    waypoints.push(new THREE.Vector3(-94.2, py, 0), gw(-105, 20), gw(-115, -20), gw(-105, -45));
  }
  // South-west sheds (solid) and south-east bulk piles
  {
    for (const r of HARBOR_SHEDS_SW) {
      const y = gyMin(r.x0, r.x1, r.z0, r.z1) - 0.2;
      box(r.x0, r.x1, y, y + 7, r.z0, r.z1, P.occluderMetal);
      box(r.x0 - 0.4, r.x1 + 0.4, y + 7, y + 7.3, r.z0 - 0.4, r.z1 + 0.4, steel);
      for (let x = r.x0 + 4; x < r.x1 - 4; x += 10) box(x, x + 4, y + 0.2, y + 4.5, r.z1, r.z1 + 0.05, P.occluderDark, { collide: false, shadow: false });
    }
    for (const p of HARBOR_PILES_SE) {
      const y = gyMin(p.x - p.r, p.x + p.r, p.z - p.r, p.z + p.r) - 0.3;
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(p.r, p.h, 14)), P.occluderDark);
      cone.position.set(p.x, y + p.h / 2, p.z);
      cone.castShadow = true;
      cone.receiveShadow = true;
      group.add(cone);
      for (const [hw, hh] of [[0.62, 0.45], [0.38, 0.8]]) {
        colliders.push({ minX: p.x - p.r * hw, maxX: p.x + p.r * hw, minY: y, maxY: y + p.h * hh, minZ: p.z - p.r * hw, maxZ: p.z + p.r * hw });
      }
      sightOccluders.push({ minX: p.x - p.r * 0.6, maxX: p.x + p.r * 0.6, minY: y, maxY: y + p.h * 0.6, minZ: p.z - p.r * 0.6, maxZ: p.z + p.r * 0.6 });
    }
    waypoints.push(gw(-82, 64), gw(-60, 90), gw(80, 56), gw(100, 60));
  }
  // Ship-to-shore cranes: four legs, portal beam, machinery house and a boom over the dock
  for (const c of HARBOR_CRANES) {
    const y = Math.min(groundHeightAt('harbor', c.x - 5, c.z0), groundHeightAt('harbor', c.x + 5, c.z1));
    for (const x of [c.x - 5, c.x + 5]) for (const z of [c.z0, c.z1]) box(x - 0.45, x + 0.45, y, y + 22, z - 0.45, z + 0.45, craneMat);
    box(c.x - 5.5, c.x + 5.5, y + 22, y + 24, c.z0 - 0.6, c.z1 + 0.6, craneMat, { collide: false });
    box(c.x - 3, c.x + 3, y + 24, y + 27, c.z0, c.z1, craneMat, { collide: false });
    const zFar = c.boomTo;
    box(c.x - 1.2, c.x + 1.2, y + 25, y + 26.4, Math.min(c.z0, zFar), Math.max(c.z1, zFar), craneMat, { collide: false });
    // trolley under the portal beam, four hoist wires down to a spreader and the container it carries
    // (all visual: the load hangs well above head height)
    const zc = (c.z0 + c.z1) / 2;
    box(c.x - 1.4, c.x + 1.4, y + 21.2, y + 22, zc - 1.8, zc + 1.8, steel, { collide: false });
    const spY = y + 11.4;
    for (const dx of [-0.9, 0.9]) for (const dz of [-2.6, 2.6]) {
      box(c.x + dx - 0.04, c.x + dx + 0.04, spY + 0.35, y + 21.2, zc + dz - 0.04, zc + dz + 0.04, steel, { collide: false });
    }
    box(c.x - 1.3, c.x + 1.3, spY, spY + 0.35, zc - 3.1, zc + 3.1, spreaderMat, { collide: false }); // spreader
    box(c.x - 1.22, c.x + 1.22, spY - 2.6, spY, zc - 3.05, zc + 3.05, boxMats[HARBOR_CRANES.indexOf(c) % 4], { collide: false });
  }
  // Loose containers cutting the long sightlines (double-stacked, so a view from one hill crest to the
  // next does not pass over them; every fifth one triple)
  HARBOR_BLOCKERS.forEach(([x0, z0, alongX], i) => stack(x0, z0, alongX === 1, i % 5 === 4 ? 3 : 2, i));
  // staging clutter beside some of the loose containers: pallet stacks and parked forklifts
  // (kept away from waypoints and spawns so no route gets narrower)
  {
    const keepClear = waypoints;
    HARBOR_BLOCKERS.forEach(([x0, z0, alongX], i) => {
      const x1 = x0 + (alongX ? 6.1 : 2.45);
      const z1 = z0 + (alongX ? 2.45 : 6.1);
      let px: number, pz: number;
      if (alongX) {
        px = x0 + 1 + (i % 3) * 1.8;
        pz = i % 2 ? z1 + 0.9 : z0 - 0.9;
      } else {
        px = i % 2 ? x1 + 0.9 : x0 - 0.9;
        pz = z0 + 1 + (i % 3) * 1.8;
      }
      if (keepClear.some((w) => Math.hypot(w.x - px, w.z - pz) < 4)) return;
      const y = gyMin(px - 0.6, px + 0.6, pz - 0.6, pz + 0.6);
      if (i % 3 === 0) {
        box(px - 0.6, px + 0.6, y, y + 0.9 + (i % 2) * 0.45, pz - 0.6, pz + 0.6, P.timberWood);
      } else if (i % 7 === 1) {
        box(px - 0.65, px + 0.65, y, y + 2.1, pz - 1.2, pz + 1.2, P.containerHazard); // forklift
      }
    });
  }
  // terminal and warehouse exteriors: window bands, roller doors, sign (visual panels just off the faces)
  {
    const glass = new THREE.MeshStandardMaterial({ color: 0x1d2a33, metalness: 0.6, roughness: 0.25 });
    const shutter = new THREE.MeshStandardMaterial({ color: 0x6f7780, metalness: 0.5, roughness: 0.5 });
    const signMat = new THREE.MeshBasicMaterial({ color: 0x1f5f8f });
    const signText = new THREE.MeshBasicMaterial({ color: 0xf2f2ee });
    ctx.disposableMats.push(glass, shutter, signMat, signText);
    const panelX = (x: number, z0: number, z1: number, y0: number, y1: number, m: THREE.Material) => box(x - 0.03, x + 0.03, y0, y1, z0, z1, m, { collide: false, shadow: false });
    const panelZ = (z: number, x0: number, x1: number, y0: number, y1: number, m: THREE.Material) => box(x0, x1, y0, y1, z - 0.03, z + 0.03, m, { collide: false, shadow: false });
    // terminal: windows on the east face and the long faces, a roller door and the sign on the east face
    for (let z = -24; z <= 16; z += 4) if (z < -12 || z > -2) panelX(88.05, z, z + 2.6, 4.7, 6.3, glass);
    panelX(88.05, -11, -3, 3.4, 6.6, shutter);
    for (let y = 3.8; y < 6.6; y += 0.4) panelX(88.09, -11, -3, y, y + 0.04, P.occluderDark);
    for (const [zf, dz] of [[-26.15, -1], [20.15, 1]] as Array<[number, number]>) {
      for (let x = 58; x <= 84; x += 4) if (Math.abs(x + 1.3 - 74.5) > 2.5) panelZ(zf + dz * 0.01, x, x + 2.6, 4.7, 6.3, glass);
    }
    box(88.1, 88.18, 5.4, 6.8, -2, 10, signMat, { collide: false, shadow: false });
    for (let k = 0; k < 5; k++) box(88.19, 88.22, 5.85, 6.35, -1.4 + k * 2.3, -0.2 + k * 2.3, signText, { collide: false, shadow: false });
    // warehouse: roller doors on the north and south faces, high window band on the west face
    for (const [zf, dz] of [[-24.15, -1], [26.15, 1]] as Array<[number, number]>) {
      for (const xc of [-80, -64]) {
        panelZ(zf + dz * 0.01, xc - 3, xc + 3, 3.4, 6.6, shutter);
        for (let y = 3.8; y < 6.6; y += 0.4) panelZ(zf + dz * 0.05, xc - 3, xc + 3, y, y + 0.04, P.occluderDark);
      }
    }
    for (let z = -22; z <= 22; z += 4) panelX(-88.05, z, z + 2.8, 5.6, 6.6, glass);
  }
  // Side plates on the open sides of the ramps. The nav grid allows 0.8 m steps but a ramp's own
  // colliders only let a walker step 0.3 m, so bots planned side entries onto ramps they could not
  // make (e.g. the terminal stair). Stepped plates from the floor below to 1 m above the ramp surface.
  {
    type RampSide = [axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number, yA0: number, yA1: number, floorY: number, sides: 'both' | 'c0' | 'c1'];
    const dockFloorY = -5.4;
    const list: RampSide[] = [
      ['z', -16.4, 0.5, 79.0, 87.8, 3.4, 7.2, 3.4, 'c0'], // terminal 1F → 2F
      ['z', 4.6, 14.2, 68, 76, 11.0, 7.2, 7.2, 'both'], // terminal 2F → 3F
      ['z', 13.4, 24.4, -65.8, -56.2, 6.8, 3.4, 3.4, 'c0'], // warehouse catwalk
      ['x', -60.5, -49.5, -41.2, -34.8, 3.25, 5.2, 3.0, 'both'], // north overpass west ramp
      ['x', 49.5, 60.5, -41.2, -34.8, 5.2, 3.25, 3.0, 'both'], // north overpass east ramp
      ['x', -50.6, -27.4, 28, 36, 3.4, dockFloorY, dockFloorY, 'both'], // dock corner ramps
      ['x', 27.4, 50.6, -36, -28, dockFloorY, 3.4, dockFloorY, 'both'],
      ['z', 41.4, 62.6, -26, -18, dockFloorY, 3.4, dockFloorY, 'both'],
      ['z', -62.6, -41.4, 18, 26, 3.4, dockFloorY, dockFloorY, 'both'],
      ['x', -20.5, -12.5, -6, 6, dockFloorY, dockFloorY + 2.8, dockFloorY, 'both'], // causeway
      ['x', 12.5, 20.5, -6, 6, dockFloorY + 2.8, dockFloorY, dockFloorY, 'both'],
      ['z', -45.3, -33.5, -31.5, -28.5, dockFloorY + 2.8, dockFloorY, dockFloorY, 'both'],
      ['z', 4.6, 9.6, -54, -52, 5.8, 3.4, 3.4, 'both'], // viaduct stairs (review)
      ['z', -9.6, -4.6, -54, -52, 3.4, 5.8, 3.4, 'both'],
      ['z', 4.6, 9.6, 52, 54, 5.8, 3.4, 3.4, 'both'],
      ['z', -9.6, -4.6, 52, 54, 3.4, 5.8, 3.4, 'both'],
    ];
    for (const [axis, a0, a1, c0, c1, yA0, yA1, floorY, sides] of list) {
      const segs = Math.max(3, Math.round(Math.abs(a1 - a0) / 1.0));
      for (let k = 0; k < segs; k++) {
        const sa = a0 + ((a1 - a0) * k) / segs;
        const sb = a0 + ((a1 - a0) * (k + 1)) / segs;
        // 1 m above the ramp surface (a balustrade): lower plates read as steppable to the nav grid
        // (0.8 m) but not to the walker, which is what made bots oscillate at the ramp foot
        const top = Math.max(yA0 + ((yA1 - yA0) * k) / segs, yA0 + ((yA1 - yA0) * (k + 1)) / segs) + 1.0;
        const plates: Array<[number, number]> = [];
        if (sides !== 'c1') plates.push([c0 - 0.1, c0]);
        if (sides !== 'c0') plates.push([c1, c1 + 0.1]);
        for (const [p0, p1] of plates) {
          if (axis === 'z') box(p0, p1, floorY, top, sa, sb, steel, { shadow: false });
          else box(sa, sb, floorY, top, p0, p1, steel, { shadow: false });
        }
      }
    }
  }
  // a few more containers on the dock floor (cover in the long north–south lanes of the basin)
  for (const [x0, z0, alongX] of HARBOR_DOCK_BOXES) {
    const x1 = x0 + (alongX ? 6.1 : 2.45);
    const z1 = z0 + (alongX ? 2.45 : 6.1);
    box(x0, x1, -5.5, -2.9, z0, z1, boxMats[Math.abs(Math.round(x0 + z0)) % 4]);
  }
  // Bollards along the dock edges, light masts at the corners
  for (let x = -40; x <= 40; x += 8) {
    for (const z of [-65, 65]) {
      const y = groundHeightAt('harbor', x, z);
      if (Math.abs(x - 30) < 7 || Math.abs(x + 30) < 7) continue;
      box(x - 0.25, x + 0.25, y, y + 0.6, z - 0.25, z + 0.25, P.occluderDark);
    }
  }
  for (const [x, z] of [[-52, -66], [52, -66], [-52, 66], [52, 66], [0, -126], [0, 124], [-126, 0], [128, -40]] as Array<[number, number]>) {
    const y = groundHeightAt('harbor', x, z);
    box(x - 0.2, x + 0.2, y, y + 18, z - 0.2, z + 0.2, steel);
    box(x - 1.2, x + 1.2, y + 18, y + 18.5, z - 0.6, z + 0.6, lampMat, { collide: false, shadow: false });
  }
  kit.flush();
}
