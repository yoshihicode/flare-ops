/**
 * 要塞 (citadel): sunken central plaza (−3.2 m) with the bunker terrace, the 3-level north and south
 * citadels, the central skybridge (7.6 m), the east/west flank catwalks (4.2 m) and the outer bastions.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressCitadel below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { groundHeightAt } from '../worldMap';
import { createBuildKit } from './buildKit';
import {
  CIT_SKY_GATE,
  CIT_BLAST_WALLS,
  CIT_CAMP_NE,
  CIT_CATWALK_SHIELDS,
  CIT_DEPOT_SW,
  CIT_MOTOR_SE,
  CIT_PLAZA,
  CIT_ROCKS,
  CIT_RUINS_NW,
} from '../citadelLayout';
import { tx } from '../../i18n';

export type CitadelBuildContext = HarborBuildContext;

export function buildCitadel(ctx: CitadelBuildContext): MetroAnchors {
  const { palette, supplyPoints, waypoints, addRamp, addBoxStructure, addShippingContainer } = ctx;
  dressCitadel(ctx);
  // =========================================================================
  // MAP 2: CITADEL — 3-Layer North/South Mega Citadels, Triple Skybridges,
  // Deep Sunken Plaza with Underpass, East & West Flank Bastions
  // =========================================================================
  const f1 = 3.8;
  const f2 = 7.6;
  const f3 = 11.4;
  const skyY = 7.6;

  const buildMegaCitadel = (cz: number, facingNorth: boolean, lmat: THREE.LineBasicMaterial) => {
    // Base 1F slab (36m x 26m, +0.08m step above terrain pad to prevent Z-fighting)
    addBoxStructure(0, f1 - 0.27, cz, 36.4, 0.7, 26.4, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: 2.6,
    });
    const frontZ = facingNorth ? cz - 12.8 : cz + 12.8;
    const backZ = facingNorth ? cz + 12.8 : cz - 12.8;

    // Front wall (wide central doorway x: -4..+4, plus flank arches)
    addBoxStructure(-11.0, f1 + 1.9, frontZ, 14.0, 3.8, 0.5, palette.occluderInterior, lmat);
    addBoxStructure(11.0, f1 + 1.9, frontZ, 14.0, 3.8, 0.5, palette.occluderInterior, lmat);
    // Lintel over the doorway. It used to top out at 7.7 m, 0.1 m above the 2F floor right where the
    // skybridge joins, which walled the whole bridge off; now it stops under the deck (review fix).
    addBoxStructure(0, f1 + 3.3, frontZ, 8.0, 0.8, 0.5, palette.occluderInterior, lmat, { collide: true });

    // Back wall (doorway x: -3.5..+3.5)
    addBoxStructure(-10.75, f1 + 1.9, backZ, 14.5, 3.8, 0.5, palette.occluderInterior, lmat);
    addBoxStructure(10.75, f1 + 1.9, backZ, 14.5, 3.8, 0.5, palette.occluderInterior, lmat);

    // East & West outer walls with central doorways AND cross-bridge doorways at cz ± 10 (z = ±52)
    const bridgeDoorDir = facingNorth ? -1 : 1;
    addBoxStructure(-17.8, f1 + 1.9, cz - bridgeDoorDir * 7.5, 0.5, 3.8, 10.6, palette.occluderInterior, lmat);
    addBoxStructure(-17.8, f1 + 1.9, cz + bridgeDoorDir * 4.9, 0.5, 3.8, 5.4, palette.occluderInterior, lmat);
    addBoxStructure(17.8, f1 + 1.9, cz - bridgeDoorDir * 7.5, 0.5, 3.8, 10.6, palette.occluderInterior, lmat);
    addBoxStructure(17.8, f1 + 1.9, cz + bridgeDoorDir * 4.9, 0.5, 3.8, 5.4, palette.occluderInterior, lmat);

    // Partitioned Inner Guard Chambers + Pillars
    addBoxStructure(-9.0, f1 + 1.9, cz - 4.5, 0.45, 3.8, 10.0, palette.occluderConcrete, palette.lineCyan);
    addBoxStructure(9.0, f1 + 1.9, cz + 4.5, 0.45, 3.8, 10.0, palette.occluderConcrete, palette.lineCyan);
    addBoxStructure(-5.0, f1 + 0.55, cz, 2.8, 1.1, 1.4, palette.occluderMetal, palette.lineAmber);
    addBoxStructure(5.0, f1 + 0.55, cz, 2.8, 1.1, 1.4, palette.occluderMetal, palette.lineAmber);

    // 2F Deck + South & North Stair Landings + Full-width 1F->2F Ramp + Stairwell Guardrail (zero corner/side gaps)
    addBoxStructure(-2.4, f2 - 0.18, cz, 30.8, 0.36, 25.6, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addBoxStructure(15.4, f2 - 0.18, cz + 9.65, 4.8, 0.36, 6.3, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addBoxStructure(15.4, f2 - 0.18, cz - 10.8, 4.8, 0.36, 4.0, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addRamp(13.0, 17.8, cz - 8.8, cz + 6.9, f1, f2, 'z', palette.occluderMetal, palette.lineAmber, f1 - 0.5);
    addBoxStructure(13.0, f2 + 0.55, cz - 1.15, 0.32, 1.1, 15.3, palette.occluderInterior, palette.lineAmber);

    // 2F Parapets (central gate x: -4.2..+4.2 open to skybridge on frontZ; flank catwalk exits open at z = cz±3.8)
    addBoxStructure(-11.1, f2 + 0.55, frontZ, 13.8, 1.1, 0.4, palette.occluderInterior, lmat);
    addBoxStructure(11.1, f2 + 0.55, frontZ, 13.8, 1.1, 0.4, palette.occluderInterior, lmat);
    addBoxStructure(0, f2 + 0.55, backZ, 35.6, 1.1, 0.4, palette.occluderInterior, lmat);
    // (review) west parapets stop 1.2 m further from the 2F → 3F ramp so there is room to walk round
    // its side plates onto the new balcony at its foot
    addBoxStructure(-17.8, f2 + 0.55, cz - 8.9, 0.4, 1.1, 7.8, palette.occluderInterior, lmat);
    addBoxStructure(-17.8, f2 + 0.55, cz + 8.9, 0.4, 1.1, 7.8, palette.occluderInterior, lmat);
    addBoxStructure(17.8, f2 + 0.55, cz - 8.3, 0.4, 1.1, 9.0, palette.occluderInterior, lmat);
    addBoxStructure(17.8, f2 + 0.55, cz + 8.3, 0.4, 1.1, 9.0, palette.occluderInterior, lmat);

    // 3F Roof Command Overlook (center bay x: -10.2..+10.2, z: cz-8.8..cz+8.8) + West Ramp 2F->3F
    addBoxStructure(0, f3 - 0.18, cz, 20.4, 0.36, 17.6, palette.occluderDark, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f3 - 1.0,
    });
    // Ends exactly at the 3F deck edge (x=-10.2): a steep ramp that runs on into the deck leaves a lip at the edge.
    addRamp(-16.4, -10.2, cz - 3.2, cz + 3.2, f2, f3, 'x', palette.occluderMetal, palette.lineAmber, f2 - 0.5);
    addBoxStructure(0, f3 + 0.55, cz - 8.6, 20.4, 1.1, 0.4, palette.occluderInterior, lmat);
    addBoxStructure(0, f3 + 0.55, cz + 8.6, 20.4, 1.1, 0.4, palette.occluderInterior, lmat);
  };

  // North Mega Citadel (cz = -62) & South Mega Citadel (cz = +62)
  buildMegaCitadel(-62, false, palette.lineTeal);
  buildMegaCitadel(62, true, palette.lineCyan);

  // Main Central Skybridge connecting North 2F (z = -49.2) to South 2F (z = +49.2) at y = 7.6m
  addBoxStructure(0, skyY - 0.2, 0, 8.4, 0.4, 98.4, palette.occluderMetal, palette.lineBridge, {
    collide: true,
    walkableTop: true,
    minSupportY: skyY - 1.0,
  });
  for (const sx of [-4.05, 4.05]) {
    addBoxStructure(sx, skyY + 0.55, 0, 0.3, 1.1, 98.4, palette.occluderMetal, palette.lineBridge);
    for (let pz = -42; pz <= 42; pz += 12) {
      addBoxStructure(sx, skyY + 2.0, pz, 0.32, 4.0, 0.32, palette.occluderMetal, palette.lineBridge);
    }
    addBoxStructure(sx, skyY + 4.0, 0, 0.34, 0.34, 98.4, palette.occluderMetal, palette.lineCyan, { collide: true });
  }
  // Central Skybridge Guard Checkpoint Canopy & Cover
  addBoxStructure(0, skyY + 3.8, 0, 8.4, 0.3, 14.0, palette.occluderDark, palette.lineAmber, { collide: true });
  addBoxStructure(-2.1, skyY + 0.55, -18, 3.0, 1.1, 0.6, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(2.1, skyY + 0.55, 18, 3.0, 1.1, 0.6, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(0, skyY + 0.55, 0, 2.2, 1.1, 2.2, palette.occluderConcrete, palette.lineCyan);

  // East & West Flanking High Catwalks (x = ±40, z: -56..+56, y = 4.2m) linking East/West Bastions, Cross Bridges, and Plaza
  for (const fx of [-40, 40]) {
    addBoxStructure(fx, 4.0, 0, 5.2, 0.4, 112.0, palette.occluderMetal, palette.lineSlate, {
      collide: true,
      walkableTop: true,
      minSupportY: 2.8,
    });
    const innerRx = fx > 0 ? fx - 2.45 : fx + 2.45;
    const outerRx = fx > 0 ? fx + 2.45 : fx - 2.45;
    // Inner railing leaves cross-bridge doorways (z: ±49.5..±54.5) and plaza ramp (z: -4.2..+4.2) open
    addBoxStructure(innerRx, 4.7, -26.8, 0.25, 1.0, 45.4, palette.occluderMetal, palette.lineSlate);
    addBoxStructure(innerRx, 4.7, 26.8, 0.25, 1.0, 45.4, palette.occluderMetal, palette.lineSlate);
    // Outer railing leaves Bastion Link Bridge opening (z: -3.4..+3.4) open
    addBoxStructure(outerRx, 4.7, -29.7, 0.25, 1.0, 52.6, palette.occluderMetal, palette.lineSlate);
    addBoxStructure(outerRx, 4.7, 29.7, 0.25, 1.0, 52.6, palette.occluderMetal, palette.lineSlate);
    // Link ramps from Plaza (-3.2m) up to Flank Catwalk (+4.2m)
    // Starts at the outer landing's edge (fx ± 2.6) so the steep ramp meets it without a lip.
    addRamp(fx > 0 ? fx - 14 : fx + 2.6, fx > 0 ? fx - 2.6 : fx + 14, -4, 4, fx > 0 ? -3.2 : 4.2, fx > 0 ? 4.2 : -3.2, 'x', palette.occluderMetal, palette.lineAmber, -4.0);
  }
  // Cross bridges from North/South Citadels out to East/West Catwalks (at z = ±52, y = 4.0m)
  for (const cz of [-52, 52]) {
    addBoxStructure(-29.2, 3.8, cz, 23.6, 0.4, 4.8, palette.occluderConcrete, palette.lineTeal, { collide: true, walkableTop: true, minSupportY: 2.5 });
    addBoxStructure(29.2, 3.8, cz, 23.6, 0.4, 4.8, palette.occluderConcrete, palette.lineCyan, { collide: true, walkableTop: true, minSupportY: 2.5 });
  }

  // East & West Outer Bastions (x = ±68, z: -18..+18, 1F = 3.88m, 2F = 7.6m)
  for (const bx of [-70, 70]) {
    const lmat = bx < 0 ? palette.lineAmber : palette.lineCyan;
    addBoxStructure(bx, f1 - 0.27, 0, 18.4, 0.7, 26.4, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: 2.6,
    });
    addBoxStructure(bx, f1 + 1.9, -12.8, 18.0, 3.8, 0.45, palette.occluderInterior, lmat);
    addBoxStructure(bx, f1 + 1.9, 12.8, 18.0, 3.8, 0.45, palette.occluderInterior, lmat);
    addBoxStructure(bx + (bx < 0 ? -8.8 : 8.8), f1 + 1.9, 0, 0.45, 3.8, 25.6, palette.occluderInterior, lmat);
    // Full-perimeter 2F Deck flush against outer walls with exact stairwell cutout (x: bx±2.2, z: -10.5..+2.5)
    addBoxStructure(bx, f2 - 0.18, 7.65, 17.6, 0.36, 10.3, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addBoxStructure(bx, f2 - 0.18, -11.65, 17.6, 0.36, 2.3, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addBoxStructure(bx - 5.5, f2 - 0.18, -4.0, 6.6, 0.36, 13.0, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addBoxStructure(bx + 5.5, f2 - 0.18, -4.0, 6.6, 0.36, 13.0, palette.occluderInterior, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: f2 - 1.0,
    });
    addRamp(bx - 2.2, bx + 2.2, -10.8, 2.8, f1, f2, 'z', palette.occluderMetal, palette.lineAmber, f1 - 0.5);
    addBoxStructure(bx - 2.2, f2 + 0.55, -4.0, 0.3, 1.1, 13.0, palette.occluderInterior, lmat);
    addBoxStructure(bx + 2.2, f2 + 0.55, -4.0, 0.3, 1.1, 13.0, palette.occluderInterior, lmat);
    // Connect Bastion 1F cleanly to Flank Catwalk (overlapping x = ±41.7..±61.3)
    addBoxStructure(bx < 0 ? -51.5 : 51.5, 3.9, 0, 19.6, 0.4, 6.4, palette.occluderConcrete, lmat, {
      collide: true,
      walkableTop: true,
      minSupportY: 2.5,
    });
  }

  // Sunken Plaza (-3.2m) Lower Bunker Ring & Terrace Catwalks
  addBoxStructure(0, 0.6, 0, 32, 0.4, 7.0, palette.occluderConcrete, palette.lineSlate, {
    collide: true,
    walkableTop: true,
    minSupportY: -0.5,
  });
  addRamp(-26.5, -15.5, -3.5, 3.5, -3.2, 0.8, 'x', palette.occluderConcrete, palette.lineSlate, -4.0);
  addRamp(15.5, 26.5, -3.5, 3.5, 0.8, -3.2, 'x', palette.occluderConcrete, palette.lineSlate, -4.0);
  for (const [px, pz, pw, pd] of [
    [-14, -20, 6.0, 0.8],
    [14, -20, 6.0, 0.8],
    [-14, 20, 6.0, 0.8],
    [14, 20, 6.0, 0.8],
    [0, -28, 8.0, 0.8],
    [0, 28, 8.0, 0.8],
  ] as Array<[number, number, number, number]>) {
    addBoxStructure(px, -3.2 + 0.55, pz, pw, 1.1, pd, palette.occluderConcrete, palette.lineAmber);
  }
  addShippingContainer(-20, -10, 0, true, palette.lineAmber, -3.2);
  addShippingContainer(20, 10, 0, true, palette.lineCyan, -3.2);

  supplyPoints.push(
    { id: 'sup-cit-north', x: -12.0, y: f1, z: -62 },
    { id: 'sup-cit-south', x: 12.0, y: f1, z: 62 },
    { id: 'sup-cit-west', x: -70.0, y: f1, z: 0 },
    { id: 'sup-cit-east', x: 70.0, y: f1, z: 0 },
    { id: 'sup-cit-sky', x: 0.0, y: skyY, z: 3 } // was inside the centre cover box
  );

  waypoints.push(
    new THREE.Vector3(0, f1, -62),
    new THREE.Vector3(0, f2, -58),
    new THREE.Vector3(0, f3, -62),
    new THREE.Vector3(0, skyY, 3), // was inside the centre cover box
    new THREE.Vector3(0, f2, 58),
    new THREE.Vector3(0, f1, 62),
    new THREE.Vector3(0, f3, 62),
    new THREE.Vector3(-40, 4.2, 0),
    new THREE.Vector3(40, 4.2, 0),
    new THREE.Vector3(-70, f1, 0),
    new THREE.Vector3(70, f1, 0),
    new THREE.Vector3(0, 0.8, 0),
    new THREE.Vector3(-18, -3.2, 22),
    new THREE.Vector3(18, -3.2, -22)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(0, f1, 70),
    playerYawDefault: 0,
    allyFlagPos: new THREE.Vector3(0, f1, 62),
    enemyFlagPos: new THREE.Vector3(0, f1, -62),
    allyBotSpawns: [
      new THREE.Vector3(-10, f1, 60),
      new THREE.Vector3(10, f1, 60),
      new THREE.Vector3(0, f2, 56),
      new THREE.Vector3(-40, 4.2, 46),
      new THREE.Vector3(40, 4.2, 46),
      new THREE.Vector3(70, f1, 8),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(0, f1, -62),
      new THREE.Vector3(-8, f2, -56),
      new THREE.Vector3(8, f3, -62),
      new THREE.Vector3(0, skyY, -3), // was inside the centre cover box
      new THREE.Vector3(-40, 4.2, -24),
      new THREE.Vector3(40, 4.2, -24),
      new THREE.Vector3(-70, f2, 0),
      new THREE.Vector3(70, f2, 0),
      new THREE.Vector3(0, -3.2, -16),
      new THREE.Vector3(0, 0.8, 0),
    ],
    domZones: [
      { id: 'A', label: tx('北要塞 2F', 'North citadel 2F'), pos: new THREE.Vector3(0, f2, -58), radius: 5.2 },
      { id: 'B', label: tx('中央連絡橋', 'Central skybridge'), pos: new THREE.Vector3(0, skyY, 0), radius: 4.5 },
      { id: 'C', label: tx('南要塞 2F', 'South citadel 2F'), pos: new THREE.Vector3(0, f2, 58), radius: 5.2 },
    ],
    extractStartPos: new THREE.Vector3(-74, groundHeightAt('citadel', -74, 48), 48),
    extractIntelPositions: [
      new THREE.Vector3(0, f3, -62),
      new THREE.Vector3(70, f2, 0),
      new THREE.Vector3(0, -3.2, 18),
    ],
    extractHelipadPos: new THREE.Vector3(74, groundHeightAt('citadel', 74, -48), -48),
    defenseCorePos: new THREE.Vector3(0, f1, 62),
    foxhuntStartPos: new THREE.Vector3(0, f1, -62),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: new THREE.Vector3(0, groundHeightAt('citadel', 0, 92), 92),
    orbitTarget: new THREE.Vector3(0, 5.0, 0),
    // (review) CTF flags pinned to where the automatic placement put them before the review added
    // waypoints, so the objectives stay as they were
    ctfFlagSites: [
      new THREE.Vector3(0, -3.2, 18),
      new THREE.Vector3(-40, 4.2, 46),
      new THREE.Vector3(40, 4.2, 46),
      new THREE.Vector3(-40, 4.2, -24),
      new THREE.Vector3(40, 4.2, -24),
      new THREE.Vector3(0, -3.2, -16),
    ],
  };
}

export function dressCitadel(ctx: CitadelBuildContext): void {
  const { palette: P, group, waypoints, trackGeo } = ctx;
  const kit = createBuildKit(ctx);
  const { box } = kit;
  const gh = (x: number, z: number) => groundHeightAt('citadel', x, z);
  const gw = (x: number, z: number) => new THREE.Vector3(x, gh(x, z), z);
  const gyMin = (x0: number, x1: number, z0: number, z1: number) =>
    Math.min(gh(x0, z0), gh(x1, z0), gh(x0, z1), gh(x1, z1), gh((x0 + x1) / 2, (z0 + z1) / 2));
  const steel = new THREE.MeshStandardMaterial({ color: 0x4b4f4a, metalness: 0.4, roughness: 0.6 });
  const canvas = new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 0.95, side: THREE.DoubleSide });
  const tankMat = new THREE.MeshStandardMaterial({ color: 0x7c7d5c, metalness: 0.3, roughness: 0.7 });
  const truckMat = new THREE.MeshStandardMaterial({ color: 0x8b7d5a, metalness: 0.25, roughness: 0.75 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1d1d1b, roughness: 0.9 });
  ctx.disposableMats.push(steel, canvas, tankMat, truckMat, tyre);
  const boxMats = [P.containerOlive, P.containerRust, P.containerNavy, P.containerHazard];
  /** A wall along x (at z0..z1) split into runs [f0, f1, height] (fractions of x0..x1); gaps between runs. */
  const runX = (x0: number, x1: number, z0: number, z1: number, y: number, runs: number[][], mat: THREE.Material) => {
    for (const [f0, f1, h] of runs) box(x0 + (x1 - x0) * f0, x0 + (x1 - x0) * f1, y, y + h, z0, z1, mat);
  };
  const runZ = (x0: number, x1: number, z0: number, z1: number, y: number, runs: number[][], mat: THREE.Material) => {
    for (const [f0, f1, h] of runs) box(x0, x1, y, y + h, z0 + (z1 - z0) * f0, z0 + (z1 - z0) * f1, mat);
  };

  // North-west: ruined old town — broken stone/adobe walls (door gaps, collapsed runs), rubble, beams
  {
    // wall run patterns: [from, to, height] — gaps are doorways or breaches, low runs are collapsed
    const patterns = [
      [[0, 0.38, 3.0], [0.56, 1, 2.2]],
      [[0, 0.24, 1.1], [0.24, 0.55, 3.0], [0.72, 1, 3.0]],
      [[0, 1, 3.0]],
      [[0, 0.34, 3.0], [0.5, 1, 1.5]],
    ];
    const T = 0.5;
    CIT_RUINS_NW.forEach(([cx, cz, w, d, v], i) => {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const y = gyMin(x0, x1, z0, z1) - 0.15;
      const mat = i % 3 === 0 ? P.adobeDark : i % 3 === 1 ? P.stoneBlock : P.adobeWall;
      runX(x0, x1, z0, z0 + T, y, patterns[v % 4], mat);
      runX(x0, x1, z1 - T, z1, y, patterns[(v + 1) % 4], mat);
      runZ(x0, x0 + T, z0 + T, z1 - T, y, patterns[(v + 2) % 4], mat);
      runZ(x1 - T, x1, z0 + T, z1 - T, y, patterns[(v + 3) % 4], mat);
      // rubble (visual only, so it never snags feet) and a fallen roof beam
      for (let k = 0; k < 4; k++) {
        const rx = x0 + 1 + ((k * 37 + i * 11) % 7);
        const rz = z0 + 1 + ((k * 23 + i * 7) % 5);
        box(rx, rx + 0.9, y, y + 0.35, rz, rz + 0.7, P.stoneBlock, { collide: false });
      }
      box(x0 + 0.5, x1 - 0.5, y + 2.6, y + 2.85, cz - 0.15, cz + 0.15, P.darkTimber, { collide: false });
    });
    waypoints.push(gw(-68, -80), gw(-92, -66), gw(-88, -92), gw(-104, -50));
  }

  // North-east: army camp — tents, HESCO runs, water tanks and generators
  {
    // Tents: canvas walls (one collider up to the eaves + one for the roof volume) and a pitched roof
    // of two tilted canvas panels along the ridge
    const panelGeo = trackGeo(new THREE.BoxGeometry(1, 0.06, 1));
    for (const [cx, cz, alongX] of CIT_CAMP_NE.tents) {
      const L = 8, W = 5, eave = 1.7, ridge = 3.1;
      const [w, d] = alongX ? [L, W] : [W, L];
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      box(x0, x1, y, y + eave, z0, z1, canvas);
      box(alongX ? x0 : x0 + 1.2, alongX ? x1 : x1 - 1.2, y + eave, y + ridge - 0.4, alongX ? z0 + 1.2 : z0, alongX ? z1 - 1.2 : z1, canvas, { collide: true, shadow: false });
      const rise = ridge - eave, half = W / 2;
      const slope = Math.hypot(rise, half + 0.25);
      const tilt = Math.atan2(rise, half + 0.25);
      for (const side of [-1, 1]) {
        const roof = new THREE.Mesh(panelGeo, canvas);
        // panel spans from the eave (side · half) up to the ridge; tilt about the ridge axis
        const off = side * (half + 0.25) / 2;
        if (alongX) {
          roof.scale.set(L + 0.4, 1, slope);
          roof.position.set(cx, y + eave + rise / 2, cz + off);
          roof.rotation.x = side * tilt;
        } else {
          roof.scale.set(slope, 1, L + 0.4);
          roof.position.set(cx + off, y + eave + rise / 2, cz);
          roof.rotation.z = -side * tilt;
        }
        roof.castShadow = true;
        roof.receiveShadow = true;
        group.add(roof);
      }
    }
    for (const [x0, x1, z0, z1] of CIT_CAMP_NE.hesco) {
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      box(x0, x1, y, y + 2.2, z0, z1, P.hescoFill);
      box(x0 - 0.04, x1 + 0.04, y + 2.2, y + 2.28, z0 - 0.04, z1 + 0.04, steel, { collide: false });
    }
    const tankGeo = trackGeo(new THREE.CylinderGeometry(1.5, 1.5, 3.2, 16));
    for (const [x, z, kind] of CIT_CAMP_NE.kit) {
      const y = gyMin(x - 1.6, x + 1.6, z - 1.6, z + 1.6) - 0.05;
      if (kind === 0) {
        const t = new THREE.Mesh(tankGeo, tankMat);
        t.position.set(x, y + 0.6 + 1.6, z);
        t.castShadow = true;
        group.add(t);
        box(x - 1.5, x + 1.5, y, y + 0.6, z - 1.5, z + 1.5, steel, { collide: false });
        box(x - 1.3, x + 1.3, y, y + 3.8, z - 1.3, z + 1.3, tankMat, { collide: true, shadow: false });
      } else {
        box(x - 1.6, x + 1.6, y, y + 1.7, z - 1.0, z + 1.0, tankMat);
        box(x - 1.2, x + 0.4, y + 1.7, y + 2.0, z - 0.6, z + 0.6, steel, { collide: false });
        box(x + 0.9, x + 1.1, y + 1.7, y + 2.6, z - 0.1, z + 0.1, steel, { collide: false }); // exhaust
      }
    }
    waypoints.push(gw(68, -60), gw(92, -78), gw(70, -102));
  }

  // South-west: supply depot — container stacks, crate stacks, fuel bladders
  {
    let k = 0;
    for (const [x0, z0, alongX, levels] of CIT_DEPOT_SW.stacks) {
      const x1 = x0 + (alongX ? 6.1 : 2.45);
      const z1 = z0 + (alongX ? 2.45 : 6.1);
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      for (let l = 0; l < levels; l++) box(x0, x1, y + l * 2.6, y + (l + 1) * 2.6, z0, z1, boxMats[(k + l * 2) % 4]);
      k++;
    }
    for (const [x, z, levels] of CIT_DEPOT_SW.crates) {
      const y = gyMin(x - 1.2, x + 1.2, z - 1.2, z + 1.2) - 0.05;
      for (let l = 0; l < levels; l++) {
        const s = l === 0 ? 1.2 : 0.9;
        box(x - s, x + s, y + l * 1.2, y + (l + 1) * 1.2, z - s, z + s, P.crateWood);
      }
    }
    for (const [x0, x1, z0, z1] of CIT_DEPOT_SW.bladders) {
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      box(x0, x1, y, y + 1.0, z0, z1, P.occluderDark);
    }
    waypoints.push(gw(-76, 78), gw(-96, 90), gw(-58, 108));
  }

  // South-east: motor pool — carport over three trucks, parked trucks, sandbag revetments
  {
    const truck = (cx: number, cz: number, alongX: boolean) => {
      // 7.6 m long, 2.5 m wide: cab (2.0 m) + covered bed; one collider each, wheels visual
      const L = 7.6, W = 2.5;
      const [w, d] = alongX ? [L, W] : [W, L];
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const y = gyMin(x0, x1, z0, z1) - 0.05;
      const cabAt = (f0: number, f1: number) =>
        alongX ? ([x0 + L * f0, x0 + L * f1, z0, z1] as const) : ([x0, x1, z0 + L * f0, z0 + L * f1] as const);
      const [cx0, cx1, cz0, cz1] = cabAt(0, 0.27);
      box(cx0, cx1, y + 0.6, y + 2.7, cz0, cz1, truckMat);
      const [bx0, bx1, bz0, bz1] = cabAt(0.29, 1);
      box(bx0, bx1, y + 0.6, y + 1.5, bz0, bz1, truckMat);
      box(bx0, bx1, y + 1.5, y + 3.0, bz0, bz1, canvas, { collide: true });
      box(x0 + 0.2, x1 - 0.2, y, y + 0.6, z0 + 0.2, z1 - 0.2, tyre); // chassis + wheels (blocks crawling under)
    };
    const C = CIT_MOTOR_SE.carport;
    const y = gyMin(C.x0, C.x1, C.z0, C.z1);
    for (const x of [C.x0, (C.x0 + C.x1) / 2 - 0.15, C.x1 - 0.3]) {
      for (const z of [C.z0, C.z1 - 0.3]) box(x, x + 0.3, y - 0.2, y + C.h, z, z + 0.3, steel);
    }
    box(C.x0 - 0.4, C.x1 + 0.4, y + C.h, y + C.h + 0.25, C.z0 - 0.4, C.z1 + 0.4, steel);
    for (const [cx, cz, alongX] of CIT_MOTOR_SE.trucks) truck(cx, cz, alongX === 1);
    for (const [x0, x1, z0, z1] of CIT_MOTOR_SE.sandbags) {
      const yy = gyMin(x0, x1, z0, z1) - 0.1;
      box(x0, x1, yy, yy + 1.1, z0, z1, P.hescoFill);
    }
    waypoints.push(gw(80, 72), gw(96, 60), gw(72, 92));
  }

  // Rock outcrops: three to four overlapping blocks per outcrop, varied heights
  for (const [cx, cz, s] of CIT_ROCKS) {
    const parts: Array<[number, number, number, number, number]> = [
      [-3.0, 2.2, -2.0, 2.4, 4.2],
      [1.4, 4.4, -3.4, 0.6, 2.8],
      [-1.6, 1.8, 1.6, 4.2, 3.2],
      [-4.6, -2.2, -0.8, 2.6, 1.8],
    ];
    for (const [a0, a1, b0, b1, h] of parts) {
      const x0 = cx + a0 * s, x1 = cx + a1 * s, z0 = cz + b0 * s, z1 = cz + b1 * s;
      const y = gyMin(x0, x1, z0, z1) - 0.4;
      box(x0, x1, y, y + 0.4 + h * s, z0, z1, P.rockOutcrop);
    }
  }
  waypoints.push(gw(106, 2), gw(-108, -2), gw(0, -104), gw(0, 104));

  // Sunken plaza: sandbag nests, jersey barriers, crate stacks
  {
    const py = -3.2;
    for (const [cx, cz, open] of CIT_PLAZA.nests) {
      const back = cz - open * 1.6;
      box(cx - 2.2, cx + 2.2, py, py + 1.1, Math.min(back, back + open * 0.8), Math.max(back, back + open * 0.8), P.hescoFill);
      for (const sx of [-1, 1]) {
        const x0 = cx + sx * 2.2 - (sx > 0 ? 0.8 : 0);
        box(x0, x0 + 0.8, py, py + 1.1, Math.min(cz - open * 1.6, cz + open * 0.6), Math.max(cz - open * 1.6, cz + open * 0.6), P.hescoFill);
      }
    }
    for (const [x0, x1, z0, z1] of CIT_PLAZA.barriers) box(x0, x1, py, py + 1.0, z0, z1, P.desertConcrete);
    for (const [x, z, levels] of CIT_PLAZA.crates) {
      for (let l = 0; l < levels; l++) {
        const s = l === 0 ? 1.2 : 0.9;
        box(x - s, x + s, py + l * 1.2, py + (l + 1) * 1.2, z - s, z + s, P.crateWood);
      }
    }
  }

  // Flank catwalk shield panels (chicane pairs) — steel plate on a frame, with sandbags at the foot
  {
    const S = CIT_CATWALK_SHIELDS;
    for (const fx of [-40, 40]) {
      for (const z0 of S.pairs) {
        for (const [k, z] of [[0, z0], [1, z0 + 6]] as const) {
          // k = 0 covers the +x side, k = 1 the −x side (mirrored on the west catwalk)
          const plusSide = (k === 0) === (fx > 0);
          const x0 = plusSide ? fx + S.inner - S.cover : fx - S.inner;
          const x1 = plusSide ? fx + S.inner : fx - S.inner + S.cover;
          box(x0, x1, S.deckY, S.deckY + S.h, z - 0.06, z + 0.06, steel);
          box(x0, x1, S.deckY, S.deckY + 0.7, z + 0.06, z + 0.66, P.hescoFill, { collide: false });
        }
      }
    }
  }

  // Flank catwalk supports: the 112 m decks were floating. Leg pairs with a cross girder under the deck
  // every 16 m (the girder also closes the slot between the ground and the deck underside).
  for (const fx of [-40, 40]) {
    for (const z of [-44, -28, -12, 12, 28, 44]) {
      for (const lx of [fx - 2.4, fx + 2.0]) {
        const y = gyMin(lx, lx + 0.4, z - 0.2, z + 0.2) - 0.2;
        box(lx, lx + 0.4, y, 3.8, z - 0.2, z + 0.2, steel);
      }
      box(fx - 2.6, fx + 2.6, 3.0, 3.8, z - 0.15, z + 0.15, steel);
    }
  }

  // Supports for the top floors, which looked like they were floating (review feedback):
  // citadel 3F roof deck (x ±10.2, z cz ± 8.8 at 11.4 m, slab 11.04..11.4) — columns on the 2F floor and
  // an edge beam under the slab; the west edge stays open where the 2F → 3F ramp arrives (z cz ± 3.2).
  for (const cz of [-62, 62]) {
    const y0 = 7.6, yb = 11.04;
    for (const x of [-9.8, -3.4, 3.4, 9.8]) {
      for (const z of [cz - 8.4, cz + 8.4]) box(x - 0.3, x + 0.3, y0, yb, z - 0.3, z + 0.3, P.stoneBlock);
    }
    box(9.5, 10.1, y0, yb, cz - 0.3, cz + 0.3, P.stoneBlock); // east edge middle
    box(-10.2, 10.2, yb - 0.45, yb, cz - 8.8, cz - 8.4, P.stoneBlock);
    box(-10.2, 10.2, yb - 0.45, yb, cz + 8.4, cz + 8.8, P.stoneBlock);
    box(9.8, 10.2, yb - 0.45, yb, cz - 8.4, cz + 8.4, P.stoneBlock);
    box(-10.2, -9.8, yb - 0.45, yb, cz - 8.4, cz - 3.4, P.stoneBlock);
    box(-10.2, -9.8, yb - 0.45, yb, cz + 3.4, cz + 8.4, P.stoneBlock);
  }
  // Balcony at the foot of the 2F → 3F ramp: the foot (x −17.8..−16.4) was a 1.4 m strip at the open
  // west edge of the 2F floor (no parapet there), too tight to turn onto the ramp, so bots stepped on
  // from the side instead — which a walker cannot. 2 m deck outward with a railing, columns below.
  for (const cz of [-62, 62]) {
    box(-19.8, -17.8, 7.24, 7.6, cz - 5.4, cz + 5.4, P.stoneBlock, { walk: true, minSupportY: 6.6 });
    box(-19.8, -19.6, 7.6, 8.7, cz - 5.4, cz + 5.4, P.stoneBlock);
    box(-19.8, -17.8, 7.6, 8.7, cz - 5.4, cz - 5.2, P.stoneBlock);
    box(-19.8, -17.8, 7.6, 8.7, cz + 5.2, cz + 5.4, P.stoneBlock);
    for (const z of [cz - 5.0, cz + 5.0]) box(-19.8, -19.3, groundHeightAt('citadel', -19.5, z) - 0.2, 7.24, z - 0.25, z + 0.25, P.stoneBlock);
  }
  // Cross bridges (z = ±52, deck 3.6..4.0) from the citadel side doors out to the flank catwalks: the
  // ground falls away to 1.8 m under the outer end, so the bare decks looked like floating plates.
  // Piers in pairs under both edges and a cross beam on each (thin, under the deck; routes unchanged).
  for (const cz of [-52, 52]) {
    for (const sx of [-1, 1]) {
      for (const ax of [22.5, 28.5, 34.5]) {
        const x = sx * ax;
        for (const z of [cz - 2.15, cz + 2.15]) {
          box(x - 0.3, x + 0.3, groundHeightAt('citadel', x, z) - 0.2, 3.6, z - 0.3, z + 0.3, P.stoneBlock);
        }
        box(x - 0.25, x + 0.25, 3.3, 3.6, cz - 2.4, cz + 2.4, P.stoneBlock, { collide: false });
      }
    }
  }
  // bastion 2F (slab 7.24..7.6) over the open side facing the catwalk (x = bx ∓ 8.8): columns and a beam;
  // the middle stays open for the link bridge to the catwalk (z ± 3.2)
  for (const bx of [-70, 70]) {
    const xe = bx < 0 ? bx + 8.8 : bx - 8.8;
    const [ex0, ex1] = bx < 0 ? [xe - 0.5, xe] : [xe, xe + 0.5];
    for (const z of [-9.5, -5.5, 5.5, 9.5]) box(ex0, ex1, 3.8, 7.24, z - 0.25, z + 0.25, P.stoneBlock);
    box(ex0, ex1, 6.8, 7.24, -12.8, 12.8, P.stoneBlock);
  }

  // Citadel exteriors (finishing): crenellations on the 2F/3F parapets,
  // team banners (north = enemy red, south = ally blue), a radio mast on each 3F roof
  {
    const bannerRed = new THREE.MeshStandardMaterial({ color: 0x8a2c22, roughness: 0.9, side: THREE.DoubleSide });
    const bannerBlue = new THREE.MeshStandardMaterial({ color: 0x2c4c86, roughness: 0.9, side: THREE.DoubleSide });
    ctx.disposableMats.push(bannerRed, bannerBlue);
    const merlonsX = (z: number, x0: number, x1: number, top: number) => {
      for (let x = x0 + 0.3; x + 0.8 <= x1 - 0.2; x += 2.0) box(x, x + 0.8, top, top + 0.55, z - 0.2, z + 0.2, P.stoneBlock);
    };
    const merlonsZ = (x: number, z0: number, z1: number, top: number) => {
      for (let z = z0 + 0.3; z + 0.8 <= z1 - 0.2; z += 2.0) box(x - 0.2, x + 0.2, top, top + 0.55, z, z + 0.8, P.stoneBlock);
    };
    for (const cz of [-62, 62]) {
      const north = cz < 0;
      const frontZ = north ? cz + 12.8 : cz - 12.8;
      const backZ = north ? cz - 12.8 : cz + 12.8;
      const out = north ? -1 : 1; // outward from the back wall
      const top2 = 8.7, top3 = 12.5;
      merlonsX(frontZ, -18, -4.2, top2);
      merlonsX(frontZ, 4.2, 18, top2);
      merlonsX(backZ, -17.8, 17.8, top2);
      merlonsZ(-17.8, cz - 12.8, cz - 5.0, top2);
      merlonsZ(-17.8, cz + 5.0, cz + 12.8, top2);
      merlonsZ(17.8, cz - 12.8, cz - 3.8, top2);
      merlonsZ(17.8, cz + 3.8, cz + 12.8, top2);
      merlonsX(cz - 8.6, -10.2, 10.2, top3);
      merlonsX(cz + 8.6, -10.2, 10.2, top3);
      // banners hanging on the front wall either side of the gate, and a flag on the 3F roof
      const bmat = north ? bannerRed : bannerBlue;
      for (const x of [-7.2, 7.2]) {
        const zf = frontZ - out * 0.3;
        box(x - 1.1, x + 1.1, 4.4, 7.4, Math.min(zf, zf - out * 0.04), Math.max(zf, zf - out * 0.04), bmat, { collide: false });
        box(x - 1.3, x + 1.3, 7.4, 7.5, Math.min(zf, zf - out * 0.1), Math.max(zf, zf - out * 0.1), P.darkTimber, { collide: false });
      }
      box(7.9, 8.1, 11.4, 17.4, cz - 0.1, cz + 0.1, steel);
      box(8.1, 10.9, 15.6, 17.2, cz - 0.02, cz + 0.02, bmat, { collide: false });
      // radio mast with a dish
      box(-6.2, -5.8, 11.4, 19.4, cz + 5.8, cz + 6.2, steel);
      box(-6.6, -5.4, 11.4, 11.7, cz + 5.4, cz + 6.6, steel);
      const dish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.9, 0.25, 0.3, 14)), steel);
      dish.position.set(-6, 17.6, cz + 6 + out * 0.5);
      dish.rotation.x = out * Math.PI / 2.4;
      dish.castShadow = true;
      group.add(dish);
    }
  }

  // Camouflage nets on poles: over the motor-pool trucks and the camp generator (poles collide; the net blocks sight)
  {
    const netMat = new THREE.MeshStandardMaterial({ color: 0xb8a676, map: P.desertCamo.map ?? null, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
    ctx.disposableMats.push(netMat);
    const netGeo = trackGeo(new THREE.PlaneGeometry(1, 1, 6, 4));
    const pos = netGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -0.12 * Math.sin(pos.getX(i) * 9.0) * Math.cos(pos.getY(i) * 7.0));
    netGeo.computeVertexNormals();
    const nets: Array<[number, number, number, number, number]> = [
      [60, 80, 10, 5.5, 3.4],
      [98, 46, 5.5, 10, 3.4],
      [68, -84, 6, 5, 2.9],
      [-56, 84, 5, 5, 3.2],
    ];
    for (const [cx, cz, w, d, h] of nets) {
      const y = gh(cx, cz);
      const net = new THREE.Mesh(netGeo, netMat);
      net.scale.set(w, d, 1);
      net.rotation.x = -Math.PI / 2;
      net.position.set(cx, y + h, cz);
      group.add(net);
      // the net sheet blocks sight through it (from the walls and towers above); under it is concealment
      ctx.sightOccluders.push({ minX: cx - w / 2, maxX: cx + w / 2, minY: y + h - 0.15, maxY: y + h + 0.1, minZ: cz - d / 2, maxZ: cz + d / 2 });
      ctx.concealAreas?.push({ minX: cx - w / 2, maxX: cx + w / 2, minY: y - 0.5, maxY: y + h, minZ: cz - d / 2, maxZ: cz + d / 2 });
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const px = cx + sx * (w / 2 - 0.2), pz = cz + sz * (d / 2 - 0.2);
        box(px - 0.08, px + 0.08, gh(px, pz) - 0.2, y + h, pz - 0.08, pz + 0.08, P.darkTimber);
      }
    }
  }

  // Side plates on the open sides of the ramps (as on the harbor). The nav grid allows 0.8 m steps but a
  // ramp's own colliders only let a walker step 0.3 m, so bots planned side entries they could not make:
  // inside the citadels they got stuck at the foot of the 1F → 2F ramp and never reached 2F or the
  // skybridge. Stepped plates from the floor below to 1 m above the ramp surface.
  {
    type RampSide = [axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number, yA0: number, yA1: number, floorY: number, sides: 'both' | 'c0' | 'c1'];
    const list: RampSide[] = [];
    for (const cz of [-62, 62]) {
      list.push(['z', cz - 8.8, cz + 6.9, 13.0, 17.8, 3.8, 7.6, 3.8, 'c0']); // citadel 1F → 2F (outer side is the wall)
      list.push(['x', -16.4, -10.2, cz - 3.2, cz + 3.2, 7.6, 11.4, 7.6, 'both']); // citadel 2F → 3F
    }
    for (const bx of [-70, 70]) list.push(['z', -10.8, 2.8, bx - 2.2, bx + 2.2, 3.8, 7.6, 3.8, 'both']); // bastion 1F → 2F
    list.push(['x', -26.5, -15.5, -3.5, 3.5, -3.2, 0.8, -3.2, 'both']); // plaza → bunker terrace
    list.push(['x', 15.5, 26.5, -3.5, 3.5, 0.8, -3.2, -3.2, 'both']);
    list.push(['x', -37.4, -26, -4, 4, 4.2, -3.2, -3.2, 'both']); // plaza → flank catwalks
    list.push(['x', 26, 37.4, -4, 4, -3.2, 4.2, -3.2, 'both']);
    for (const [axis, a0, a1, c0, c1, yA0, yA1, floorY, sides] of list) {
      const segs = Math.max(3, Math.round(Math.abs(a1 - a0) / 1.0));
      for (let k = 0; k < segs; k++) {
        const sa = a0 + ((a1 - a0) * k) / segs;
        const sb = a0 + ((a1 - a0) * (k + 1)) / segs;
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

  // Flank routes for the bots (the original set had only the catwalk midpoints, so every squad took
  // the plaza): catwalk decks, cross bridges, the ground outside the catwalks and the plaza rim
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      waypoints.push(new THREE.Vector3(sx * 40, 4.2, sz * 36));
      waypoints.push(new THREE.Vector3(sx * 30, 4.0, sz * 52));
      waypoints.push(gw(sx * 52, sz * 30));
      waypoints.push(gw(sx * 26, sz * 38));
    }
  }

  // skybridge: only its centre had a waypoint, which never beat the plaza ones in the bots' scoring
  for (const z of [-40, -26, 26, 40]) waypoints.push(new THREE.Vector3(0, 7.6, z));

  // Skybridge gates: jambs narrow the 2F end to 3.4 m, and a sandbag wall either side inside covers the
  // gate lane from a pocket behind the front parapet (crossfire on anyone coming off the bridge).
  {
    const G = CIT_SKY_GATE;
    const f2 = 7.6;
    for (const s of [-1, 1]) {
      const front = s * 49.2; // 2F front edge; inside is further from the centre
      const zIn = (d: number) => front + s * d;
      for (const sx of [-1, 1]) {
        const xa = sx * G.jambInnerX, xb = sx * G.jambOuterX;
        box(Math.min(xa, xb), Math.max(xa, xb), f2, f2 + G.jambH, Math.min(zIn(0), zIn(0.5)), Math.max(zIn(0), zIn(0.5)), P.desertConcrete);
        const wa = sx * G.wallX0, wb = sx * G.wallX1;
        box(Math.min(wa, wb), Math.max(wa, wb), f2, f2 + 1.1, Math.min(zIn(G.wallIn0), zIn(G.wallIn1)), Math.max(zIn(G.wallIn0), zIn(G.wallIn1)), P.hescoFill);
        waypoints.push(new THREE.Vector3(sx * G.pocketX, f2, zIn(G.pocketIn)));
      }
      // steel lintel over the gate (visual; 2.3 m clear)
      box(-G.jambOuterX, G.jambOuterX, f2 + G.jambH, f2 + G.jambH + 0.3, Math.min(zIn(0), zIn(0.5)), Math.max(zIn(0), zIn(0.5)), P.rockGrey, { collide: false });
    }
  }

  // Concrete blast walls (greedy sightline blockers)
  for (const [x0, z0, alongX] of CIT_BLAST_WALLS) {
    const x1 = x0 + (alongX ? 6 : 1);
    const z1 = z0 + (alongX ? 1 : 6);
    const y = gyMin(x0, x1, z0, z1) - 0.15;
    box(x0, x1, y, y + 3.35, z0, z1, P.desertConcrete);
    // footing (visual) and lifting loops
    box(x0 - (alongX ? 0 : 0.35), x1 + (alongX ? 0 : 0.35), y, y + 0.45, z0 - (alongX ? 0.35 : 0), z1 + (alongX ? 0.35 : 0), P.desertConcrete, { collide: false });
  }

  kit.flush();
}
