/**
 * 渓谷 (valley): deep winding ravine (−5.2 m) crossed by the central truss bridge (4.2 m), the north
 * suspension footbridge (5.4 m) and the south dam (0.2 m); the L-shaped 2F east command, the west ridge
 * bunker with its roof deck, the north radar compound and the south container yard.
 * Moved out of worldMap.ts unchanged (same colliders, walkables, waypoints and anchors); the review
 * additions live in dressValley below.
 */
import * as THREE from 'three';
import type { MetroAnchors } from './metropolis';
import type { HarborBuildContext } from './harbor';
import { groundHeightAt } from '../worldMap';
import { createBuildKit } from './buildKit';
import {
  VAL_BOULDERS,
  VAL_CHECKPOINT_SE,
  VAL_FARM_SW,
  VAL_HUT_NE,
  VAL_LOGGING_NW,
  VAL_PAD_CRATES,
  VAL_RADAR_SANDBAGS,
  VAL_RAVINE_BOULDERS,
  VAL_ROCKS_NE,
  valleyCanyonCenter,
} from '../valleyLayout';
import { tx } from '../../i18n';

export type ValleyBuildContext = HarborBuildContext;

export function buildValley(ctx: ValleyBuildContext): MetroAnchors {
  const { palette, supplyPoints, waypoints, addRamp, addBoxStructure, addShippingContainer } = ctx;
  dressValley(ctx);
  // =========================================================================
  // MAP 1: VALLEY — 3 Bridges over Deep Ravine, L-Shaped 2F East Command,
  // West Multi-Chamber Bunker, North Radar Outpost, South Container Yard
  // =========================================================================
  const bridgeDeckY = 4.2;
  // 1A. Main Central Truss Bridge (x: -24.5..+24.5, z: -4.4..+4.4)
  addBoxStructure(0, bridgeDeckY - 0.25, 0, 49.0, 0.5, 8.8, palette.occluderMetal, palette.lineBridge, {
    collide: true,
    walkableTop: true,
    minSupportY: 2.8,
  });
  addRamp(-36.4, -23.8, -4.4, 4.4, groundHeightAt('valley', -36, 0) - 0.15, bridgeDeckY, 'x', palette.occluderConcrete, palette.lineBridge, -1.2);
  addRamp(23.8, 36.4, -4.4, 4.4, bridgeDeckY, groundHeightAt('valley', 36, 0) - 0.15, 'x', palette.occluderConcrete, palette.lineBridge, -1.2);

  for (const px of [-18, -6, 6, 18]) {
    for (const pz of [-3.6, 3.6]) {
      const floorH = groundHeightAt('valley', px, pz) - 0.6;
      const pierH = bridgeDeckY - 0.5 - floorH;
      addBoxStructure(px, floorH + pierH / 2, pz, 1.3, pierH, 1.3, palette.occluderConcrete, palette.lineSlate);
    }
  }
  for (const pz of [-4.25, 4.25]) {
    addBoxStructure(0, bridgeDeckY + 0.45, pz, 48, 0.9, 0.26, palette.occluderMetal, palette.lineBridge);
    for (let px = -24; px <= 24; px += 6) {
      addBoxStructure(px, bridgeDeckY + 2.4, pz, 0.36, 4.8, 0.36, palette.occluderMetal, palette.lineBridge);
    }
    addBoxStructure(0, bridgeDeckY + 4.8, pz, 48, 0.38, 0.38, palette.occluderMetal, palette.lineBridge, { collide: true });
  }
  for (let px = -24; px <= 24; px += 6) {
    addBoxStructure(px, bridgeDeckY + 4.8, 0, 0.32, 0.32, 8.6, palette.occluderMetal, palette.lineCyan, { collide: true });
  }
  addBoxStructure(-11, bridgeDeckY + 0.55, -1.7, 0.6, 1.1, 3.0, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(11, bridgeDeckY + 0.55, 1.7, 0.6, 1.1, 3.0, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(0, bridgeDeckY + 0.5, 0, 2.0, 1.0, 2.0, palette.occluderConcrete, palette.lineCyan);

  // 1B. North High Suspension Footbridge (z = -56, x: -28.5..+28.5, y = 5.4m)
  const northBridgeY = 5.4;
  addBoxStructure(0, northBridgeY - 0.2, -56, 57.0, 0.4, 5.2, palette.occluderMetal, palette.lineTeal, {
    collide: true,
    walkableTop: true,
    minSupportY: 4.0,
  });
  addRamp(-40.4, -27.8, -58.6, -53.4, groundHeightAt('valley', -40, -56) - 0.15, northBridgeY, 'x', palette.occluderMetal, palette.lineTeal, -1.2);
  addRamp(27.8, 40.4, -58.6, -53.4, northBridgeY, groundHeightAt('valley', 40, -56) - 0.15, 'x', palette.occluderMetal, palette.lineTeal, -1.2);
  for (const pz of [-58.45, -53.55]) {
    addBoxStructure(0, northBridgeY + 0.48, pz, 56, 0.96, 0.24, palette.occluderMetal, palette.lineTeal);
  }
  for (const px of [-24, 0, 24]) {
    for (const pz of [-58.2, -53.8]) {
      const fh = groundHeightAt('valley', px, pz) - 0.5;
      const ph = northBridgeY - 0.4 - fh;
      addBoxStructure(px, fh + ph / 2, pz, 0.9, ph, 0.9, palette.occluderConcrete, palette.lineSlate);
    }
  }
  addBoxStructure(-8, northBridgeY + 0.52, -56, 0.5, 1.04, 2.2, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(8, northBridgeY + 0.52, -56, 0.5, 1.04, 2.2, palette.occluderConcrete, palette.lineAmber);

  // 1C. South Low-Level Dam & Culvert Crossing (z = +54, x: -24.5..+24.5, y = 0.2m) + Ravine Floor Ramps
  const damY = 0.2;
  addBoxStructure(0, damY - 0.25, 54, 49.0, 0.5, 7.6, palette.occluderConcrete, palette.lineAmber, {
    collide: true,
    walkableTop: true,
    minSupportY: -1.0,
  });
  addRamp(-34.4, -23.8, 50.2, 57.8, groundHeightAt('valley', -34, 54) - 0.15, damY, 'x', palette.occluderConcrete, palette.lineAmber, -2.2);
  addRamp(23.8, 34.4, 50.2, 57.8, damY, groundHeightAt('valley', 34, 54) - 0.15, 'x', palette.occluderConcrete, palette.lineAmber, -2.2);
  // Ramp down from South Dam (+54) onto Ravine Floor (-5.2m)
  addRamp(-4, 4, 35.6, 50.8, groundHeightAt('valley', 0, 36) - 0.15, damY, 'z', palette.occluderConcrete, palette.lineCyan, -6.2);
  addBoxStructure(-10, damY + 0.55, 54, 0.6, 1.1, 3.0, palette.occluderConcrete, palette.lineAmber);
  addBoxStructure(10, damY + 0.55, 54, 0.6, 1.1, 3.0, palette.occluderConcrete, palette.lineAmber);

  // Ravine Floor Stealth Bunkers & Cover (along x ~ 0, z: -40..+32)
  for (const [rz, rx] of [[-32, -2], [-14, 3], [16, -2], [30, 3]] as Array<[number, number]>) {
    const gy = groundHeightAt('valley', rx, rz);
    addBoxStructure(rx, gy + 0.55, rz, 3.8, 1.1, 0.7, palette.occluderConcrete, palette.lineCyan);
  }
  // Ravine climb-out ramps near center-north & center-south (two-segment chord matches curved canyon slope)
  const wMidY = groundHeightAt('valley', -19, -27.5) + 0.12;
  addRamp(-26, -19, -30, -25, groundHeightAt('valley', -26, -27.5), wMidY, 'x', palette.occluderConcrete, palette.lineSlate, -5.8);
  addRamp(-19, -12, -30, -25, wMidY, groundHeightAt('valley', -12, -27.5), 'x', palette.occluderConcrete, palette.lineSlate, -5.8);
  const eMidY = groundHeightAt('valley', 19, 27.5) + 0.12;
  addRamp(12, 19, 25, 30, groundHeightAt('valley', 12, 27.5), eMidY, 'x', palette.occluderConcrete, palette.lineSlate, -5.8);
  addRamp(19, 26, 25, 30, eMidY, groundHeightAt('valley', 26, 27.5), 'x', palette.occluderConcrete, palette.lineSlate, -5.8);

  // 1D. Expanded East 2-Story L-Shaped Command Complex (x: 50..82, z: -20..+16)
  const eastF1 = 3.6;
  const eastF2 = 7.4;
  // Main 1F Base Slab (+0.08m foundation step above flattened terrain to eliminate Z-fighting)
  addBoxStructure(66, eastF1 - 0.27, -2, 32.4, 0.7, 36.4, palette.occluderConcrete, palette.lineInterior, {
    collide: true,
    walkableTop: true,
    minSupportY: 2.5,
  });
  // West facade (x = 50.2) with 2 wide entrances + lintels
  addBoxStructure(50.2, eastF1 + 1.9, -15.5, 0.5, 3.8, 9.0, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(50.2, eastF1 + 1.9, -2.0, 0.5, 3.8, 9.0, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(50.2, eastF1 + 1.9, 11.5, 0.5, 3.8, 9.0, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(50.2, eastF1 + 3.4, -8.75, 0.5, 1.0, 4.5, palette.occluderInterior, palette.lineInterior, { collide: true });
  addBoxStructure(50.2, eastF1 + 3.4, 4.75, 0.5, 1.0, 4.5, palette.occluderInterior, palette.lineInterior, { collide: true });
  // East back wall (x = 81.8) with rear sally port
  addBoxStructure(81.8, eastF1 + 1.9, -12.0, 0.5, 3.8, 16.0, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(81.8, eastF1 + 1.9, 9.0, 0.5, 3.8, 14.0, palette.occluderInterior, palette.lineInterior);
  // North & South outer walls (z = -19.8, z = +15.8) with doorways
  addBoxStructure(57.0, eastF1 + 1.9, -19.8, 14.0, 3.8, 0.5, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(74.5, eastF1 + 1.9, -19.8, 14.5, 3.8, 0.5, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(57.0, eastF1 + 1.9, 15.8, 14.0, 3.8, 0.5, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(74.5, eastF1 + 1.9, 15.8, 14.5, 3.8, 0.5, palette.occluderInterior, palette.lineInterior);
  // Interior Partition Walls dividing 1F into 3 tactical rooms (Reception, Ops Room, Guard Bay)
  addBoxStructure(63.0, eastF1 + 1.9, -12.5, 0.45, 3.8, 14.0, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(63.0, eastF1 + 1.9, 8.5, 0.45, 3.8, 14.0, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(72.5, eastF1 + 1.9, -1.5, 9.5, 3.8, 0.45, palette.occluderInterior, palette.lineCyan);
  // 1F Tactical Pillars & Command Desks
  addBoxStructure(56.5, eastF1 + 1.9, -8.0, 0.9, 3.8, 0.9, palette.occluderConcrete, palette.lineCyan);
  addBoxStructure(56.5, eastF1 + 1.9, 4.0, 0.9, 3.8, 0.9, palette.occluderConcrete, palette.lineCyan);
  addBoxStructure(58.0, eastF1 + 0.55, -2.0, 1.4, 1.1, 4.2, palette.occluderMetal, palette.lineAmber);
  addBoxStructure(71.0, eastF1 + 0.55, 8.0, 3.8, 1.1, 1.2, palette.occluderMetal, palette.lineAmber);

  // 2F Deck (leaving clean stairwell cutout on SE side x: 73..81.8, z: -2.2..+15.8)
  addBoxStructure(61.5, eastF2 - 0.18, -2.0, 23.0, 0.36, 35.6, palette.occluderInterior, palette.lineInterior, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  addBoxStructure(77.4, eastF2 - 0.18, -11.0, 8.8, 0.36, 17.6, palette.occluderInterior, palette.lineInterior, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  // Interior Ramp 1F -> 2F (full stairwell width x: 73.0..81.8, z: -2.6..13.8 -> zero side gaps) + 2F stairwell railing
  addRamp(73.0, 81.8, -2.6, 13.8, eastF2, eastF1, 'z', palette.occluderMetal, palette.lineAmber, eastF1 - 0.5);
  addBoxStructure(73.0, eastF2 + 0.55, 6.8, 0.35, 1.1, 18.0, palette.occluderInterior, palette.lineAmber);
  // Exterior Ramp up to 2F North Balcony (clear of North 1F wall & 2F parapet, landing into x: 64.5..70.0)
  addRamp(51.6, 65.0, -24.2, -20.1, groundHeightAt('valley', 51.8, -22.1) - 0.15, eastF2, 'x', palette.occluderMetal, palette.lineAmber, 2.2);
  addBoxStructure(67.4, eastF2 - 0.18, -22.0, 5.2, 0.36, 4.4, palette.occluderMetal, palette.lineAmber, {
    collide: true,
    walkableTop: true,
    minSupportY: eastF2 - 1.0,
  });
  // 2F Overlook Parapets (North parapet split for exterior ramp entry x: 64.5..70.0)
  addBoxStructure(50.2, eastF2 + 0.55, -2.0, 0.4, 1.1, 35.6, palette.occluderInterior, palette.lineCyan);
  addBoxStructure(57.35, eastF2 + 0.55, -19.8, 14.3, 1.1, 0.4, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(75.9, eastF2 + 0.55, -19.8, 11.8, 1.1, 0.4, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(66.0, eastF2 + 0.55, 15.8, 31.6, 1.1, 0.4, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(81.8, eastF2 + 1.8, -2.0, 0.45, 3.6, 35.6, palette.occluderInterior, palette.lineInterior);
  addBoxStructure(58.0, eastF2 + 0.55, -2.0, 0.6, 1.1, 4.8, palette.occluderConcrete, palette.lineAmber);

  // 1E. Expanded West Ridge Bunker & Armory (x: -84..-48, z: -22..+18)
  const westF1 = 4.4;
  const westRoof = 8.4;
  addBoxStructure(-66, westF1 - 0.27, -2, 34.4, 0.7, 38.4, palette.occluderConcrete, palette.lineTeal, {
    collide: true,
    walkableTop: true,
    minSupportY: 3.0,
  });
  // East front walls facing ravine (x = -49.0) with 2 entrances
  addBoxStructure(-49.0, westF1 + 2.0, -14.5, 0.5, 4.0, 13.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-49.0, westF1 + 2.0, -2.0, 0.5, 4.0, 6.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-49.0, westF1 + 2.0, 10.5, 0.5, 4.0, 13.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-49.0, westF1 + 3.5, -6.5, 0.5, 1.0, 3.5, palette.occluderInterior, palette.lineTeal, { collide: true });
  addBoxStructure(-49.0, westF1 + 3.5, 2.5, 0.5, 1.0, 3.5, palette.occluderInterior, palette.lineTeal, { collide: true });
  // West back wall & North/South walls with rear/flank openings
  addBoxStructure(-83.0, westF1 + 2.0, -12.0, 0.5, 4.0, 18.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-83.0, westF1 + 2.0, 10.0, 0.5, 4.0, 14.0, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-73.0, westF1 + 2.0, -21.0, 19.0, 4.0, 0.5, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-55.5, westF1 + 2.0, -21.0, 13.0, 4.0, 0.5, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-73.0, westF1 + 2.0, 17.0, 19.0, 4.0, 0.5, palette.occluderInterior, palette.lineTeal);
  addBoxStructure(-55.5, westF1 + 2.0, 17.0, 13.0, 4.0, 0.5, palette.occluderInterior, palette.lineTeal);
  // Interior bunker blast partitions & crates
  addBoxStructure(-62.0, westF1 + 2.0, -9.0, 0.5, 4.0, 16.0, palette.occluderConcrete, palette.lineCyan);
  addBoxStructure(-69.0, westF1 + 2.0, 6.0, 16.0, 4.0, 0.5, palette.occluderConcrete, palette.lineCyan);
  addBoxStructure(-57.0, westF1 + 0.65, -4.0, 2.2, 1.3, 2.2, palette.occluderMetal, palette.lineAmber);
  addBoxStructure(-74.0, westF1 + 0.65, -8.0, 2.4, 1.3, 1.6, palette.occluderMetal, palette.lineAmber);
  // Bunker Roof Deck + Parapets + External Ramp
  addBoxStructure(-66, westRoof - 0.2, -2, 34.4, 0.4, 38.4, palette.occluderConcrete, palette.lineTeal, {
    collide: true,
    walkableTop: true,
    minSupportY: westRoof - 1.0,
  });
  addBoxStructure(-49.0, westRoof + 0.55, -2, 0.45, 1.1, 38.0, palette.occluderConcrete, palette.lineTeal);
  addBoxStructure(-83.0, westRoof + 0.55, -2, 0.45, 1.1, 38.0, palette.occluderConcrete, palette.lineTeal);
  addBoxStructure(-66.0, westRoof + 0.55, 17.0, 34.0, 1.1, 0.45, palette.occluderConcrete, palette.lineTeal);
  // North Roof Parapet split cleanly so exterior ramp (arriving at x = -61..-55) opens straight onto roof
  addBoxStructure(-73.0, westRoof + 0.55, -21.0, 20.0, 1.1, 0.45, palette.occluderConcrete, palette.lineTeal);
  addBoxStructure(-52.5, westRoof + 0.55, -21.0, 7.0, 1.1, 0.45, palette.occluderConcrete, palette.lineTeal);
  addRamp(-78.4, -62.5, -25.4, -21.3, groundHeightAt('valley', -78.2, -23.3) - 0.15, westRoof, 'x', palette.occluderMetal, palette.lineAmber, 2.8);
  addBoxStructure(-59.4, westRoof - 0.18, -23.2, 6.4, 0.36, 4.4, palette.occluderMetal, palette.lineAmber, {
    collide: true,
    walkableTop: true,
    minSupportY: westRoof - 1.0,
  });

  // 1F. North Radar Array & 2-Tier Watchtower Compound (x: 18..42, z: -84..-60)
  const nPadY = 5.0;
  const tMid = nPadY + 4.0;
  for (const ox of [-3.2, 3.2]) {
    for (const oz of [-3.2, 3.2]) {
      addBoxStructure(28 + ox, nPadY + 2.0, -72 + oz, 0.5, 4.0, 0.5, palette.occluderMetal, palette.lineCyan);
    }
  }
  addBoxStructure(28, tMid - 0.18, -72, 7.6, 0.36, 7.6, palette.occluderMetal, palette.lineCyan, {
    collide: true,
    walkableTop: true,
    minSupportY: tMid - 1.0,
  });
  addBoxStructure(28, tMid + 0.5, -75.6, 7.4, 1.0, 0.3, palette.occluderMetal, palette.lineCyan);
  addBoxStructure(28, tMid + 0.5, -68.4, 7.4, 1.0, 0.3, palette.occluderMetal, palette.lineCyan);
  // The hillside drops ~1.3m between x=42.5 and x=44, so run the ramp past the drop and end it at the ground there.
  addRamp(31.4, 44.4, -74.2, -69.8, tMid, groundHeightAt('valley', 44.4, -72) - 0.05, 'x', palette.occluderMetal, palette.lineAmber, 3.2);
  // Radar Dish Pylon & Guardhouse nearby
  addBoxStructure(20, nPadY + 1.5, -66, 4.2, 3.0, 4.2, palette.occluderConcrete, palette.lineTeal);

  // 1G. South Logistics & Multi-Level Container Yard (x: -48..+48, z: +62..+96)
  addShippingContainer(-36, 74, 0, true, palette.lineAmber);
  addShippingContainer(-24, 80, Math.PI / 2, false, palette.lineCyan);
  addShippingContainer(26, 78, 0, true, palette.lineCyan);
  addShippingContainer(38, 70, Math.PI / 2, false, palette.lineTeal);
  // Double-stacked climbable containers on South Yard (x: 16, z: 86)
  const scY = groundHeightAt('valley', 16, 86);
  addShippingContainer(16, 86, 0, false, palette.lineAmber, scY);
  addShippingContainer(16, 86, 0, true, palette.lineCyan, scY + 2.8);
  addRamp(14.5, 17.5, 71.6, 83.4, groundHeightAt('valley', 16, 72) - 0.15, scY + 2.8, 'z', palette.occluderMetal, palette.lineAmber, groundHeightAt('valley', 16, 72) - 1.2);

  // Mid-field Flank Containers & Barriers
  addShippingContainer(-44, -44, 0, true, palette.lineTeal);
  addShippingContainer(44, 42, 0, true, palette.lineAmber);
  addShippingContainer(-48, 38, Math.PI / 2, false, palette.lineSlate);
  addShippingContainer(48, -42, Math.PI / 2, false, palette.lineSlate);

  for (const [bx, bz, bw, bd, lmat] of [
    [-38, 12, 0.7, 5.2, palette.lineSlate],
    [-38, -12, 0.7, 5.2, palette.lineSlate],
    [38, 12, 0.7, 5.2, palette.lineSlate],
    [38, -12, 0.7, 5.2, palette.lineSlate],
    [-16, -28, 5.0, 0.7, palette.lineCyan],
    [16, 28, 5.0, 0.7, palette.lineCyan],
    [-42, -74, 5.4, 0.7, palette.lineTeal],
    [42, 64, 5.4, 0.7, palette.lineAmber],
  ] as Array<[number, number, number, number, THREE.LineBasicMaterial]>) {
    const gy = groundHeightAt('valley', bx, bz);
    addBoxStructure(bx, gy + 0.52, bz, bw, 1.05, bd, palette.occluderConcrete, lmat);
  }

  supplyPoints.push(
    { id: 'sup-east-1f', x: 56.0, y: eastF1, z: -12.0 },
    { id: 'sup-west-1f', x: -58.0, y: westF1, z: 8.0 },
    { id: 'sup-north-radar', x: 28.0, y: nPadY, z: -64.0 },
    { id: 'sup-south-yard', x: 0.0, y: damY, z: 54.0 },
    { id: 'sup-ravine', x: 0.0, y: groundHeightAt('valley', 0, -24), z: -24.0 }
  );

  waypoints.push(
    new THREE.Vector3(-66, westF1, -2),
    new THREE.Vector3(-66, westRoof, -2),
    new THREE.Vector3(-42, groundHeightAt('valley', -42, 0), 0),
    new THREE.Vector3(0, bridgeDeckY, 0),
    new THREE.Vector3(42, groundHeightAt('valley', 42, 0), 0),
    new THREE.Vector3(56, eastF1, -2),
    new THREE.Vector3(64, eastF2, -2),
    new THREE.Vector3(0, northBridgeY, -56),
    new THREE.Vector3(28, nPadY, -72),
    new THREE.Vector3(28, tMid, -72),
    new THREE.Vector3(0, damY, 54),
    new THREE.Vector3(0, groundHeightAt('valley', 0, -22), -22),
    new THREE.Vector3(0, groundHeightAt('valley', 0, 22), 22),
    new THREE.Vector3(-34, groundHeightAt('valley', -34, 68), 68),
    new THREE.Vector3(34, groundHeightAt('valley', 34, 68), 68)
  );

  return {
    playerSpawnDefault: new THREE.Vector3(64, eastF1, 28),
    playerYawDefault: Math.PI * 0.65,
    allyFlagPos: new THREE.Vector3(68, eastF1, -2),
    enemyFlagPos: new THREE.Vector3(-68, westF1, -2),
    allyBotSpawns: [
      new THREE.Vector3(54, eastF1, -12),
      new THREE.Vector3(54, eastF1, 10),
      new THREE.Vector3(62, eastF2, -6),
      new THREE.Vector3(44, groundHeightAt('valley', 44, 18), 18),
      new THREE.Vector3(38, groundHeightAt('valley', 38, -28), -28),
      new THREE.Vector3(26, groundHeightAt('valley', 26, 48), 48),
    ],
    enemyBotSpawns: [
      new THREE.Vector3(-66, westF1, -2),
      new THREE.Vector3(-64, westRoof, 4),
      new THREE.Vector3(-42, groundHeightAt('valley', -42, -16), -16),
      new THREE.Vector3(0, bridgeDeckY, 0),
      new THREE.Vector3(0, northBridgeY, -56),
      new THREE.Vector3(28, tMid, -72),
      new THREE.Vector3(0, damY, 54),
      new THREE.Vector3(-32, groundHeightAt('valley', -32, 68), 68),
      new THREE.Vector3(0, groundHeightAt('valley', 0, -24), -24),
      new THREE.Vector3(-46, groundHeightAt('valley', -46, 36), 36),
    ],
    domZones: [
      { id: 'A', label: tx('西バンカー内部', 'West bunker'), pos: new THREE.Vector3(-66, westF1, -2), radius: 5.2 },
      { id: 'B', label: tx('中央トラス橋', 'Central truss bridge'), pos: new THREE.Vector3(0, bridgeDeckY, 0), radius: 4.6 },
      { id: 'C', label: tx('東指令棟 2F', 'East command post 2F'), pos: new THREE.Vector3(64, eastF2, -2), radius: 5.2 },
    ],
    extractStartPos: new THREE.Vector3(0, groundHeightAt('valley', 0, 94), 94),
    extractIntelPositions: [
      new THREE.Vector3(-66, westF1, -2),
      new THREE.Vector3(64, eastF2, -2),
      new THREE.Vector3(28, tMid, -72),
    ],
    extractHelipadPos: new THREE.Vector3(-24, groundHeightAt('valley', -24, -92), -92),
    defenseCorePos: new THREE.Vector3(68, eastF1, -2),
    foxhuntStartPos: new THREE.Vector3(-68, westF1, -2),
    foxhuntStartYaw: -Math.PI * 0.5,
    foxhuntExtractPos: new THREE.Vector3(76, groundHeightAt('valley', 76, 56), 56),
    orbitTarget: new THREE.Vector3(0, 4.0, 0),
    // (review) CTF flags pinned to where the automatic placement put them before the review added
    // waypoints, so the objectives stay as they were
    ctfFlagSites: [
      new THREE.Vector3(38, groundHeightAt('valley', 38, -28), -28),
      new THREE.Vector3(34, groundHeightAt('valley', 34, 68), 68),
      new THREE.Vector3(68, eastF1, -2),
      new THREE.Vector3(-34, groundHeightAt('valley', -34, 68), 68),
      new THREE.Vector3(-46, groundHeightAt('valley', -46, 36), 36),
      new THREE.Vector3(-42, groundHeightAt('valley', -42, -16), -16),
    ],
  };
}

export function dressValley(ctx: ValleyBuildContext): void {
  const { palette: P, group, waypoints, trackGeo } = ctx;
  const kit = createBuildKit(ctx);
  const { box } = kit;
  const gh = (x: number, z: number) => groundHeightAt('valley', x, z);
  const gw = (x: number, z: number) => new THREE.Vector3(x, gh(x, z), z);
  const gyMin = (x0: number, x1: number, z0: number, z1: number) =>
    Math.min(gh(x0, z0), gh(x1, z0), gh(x0, z1), gh(x1, z1), gh((x0 + x1) / 2, (z0 + z1) / 2));
  const steel = new THREE.MeshStandardMaterial({ color: 0x4d5560, metalness: 0.45, roughness: 0.55 });
  const barnRed = new THREE.MeshStandardMaterial({ color: 0x7a2e24, roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a4440, metalness: 0.3, roughness: 0.7, side: THREE.DoubleSide });
  const logMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.95 });
  const logEnd = new THREE.MeshStandardMaterial({ color: 0xb98d5a, roughness: 0.95 });
  const truckMat = new THREE.MeshStandardMaterial({ color: 0x4f5a3c, metalness: 0.25, roughness: 0.75 });
  const canvas = new THREE.MeshStandardMaterial({ color: 0x5d6448, roughness: 0.95 });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1d1d1b, roughness: 0.9 });
  const tractorMat = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, metalness: 0.2, roughness: 0.7 });
  ctx.disposableMats.push(steel, barnRed, roofMat, logMat, logEnd, truckMat, canvas, tyre, tractorMat);
  const panelGeo = trackGeo(new THREE.BoxGeometry(1, 0.08, 1));
  /** Pitched roof of two tilted panels; ridge along x (alongX) or z, eaves at `eave`, ridge `rise` above. */
  const pitchedRoof = (cx: number, cz: number, L: number, W: number, eave: number, rise: number, alongX: boolean, mat: THREE.Material) => {
    const half = W / 2 + 0.3;
    const slope = Math.hypot(rise, half);
    const tilt = Math.atan2(rise, half);
    for (const side of [-1, 1]) {
      const m = new THREE.Mesh(panelGeo, mat);
      const off = (side * half) / 2;
      if (alongX) {
        m.scale.set(L + 0.6, 1, slope);
        m.position.set(cx, eave + rise / 2, cz + off);
        m.rotation.x = side * tilt;
      } else {
        m.scale.set(slope, 1, L + 0.6);
        m.position.set(cx + off, eave + rise / 2, cz);
        m.rotation.z = -side * tilt;
      }
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
  };
  /** Collider only (the visible shape is drawn separately). */
  const solid = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) =>
    ctx.colliders.push({ minX: x0, maxX: x1, minY: y0, maxY: y1, minZ: z0, maxZ: z1 });
  /** Rocks: a collider box drawn as a rounded, lumpy stone that fills it (corners pulled in). */
  const rocks: Array<[number, number, number, number, number, number]> = [];
  const rock = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    solid(x0, x1, y0, y1, z0, z1);
    rocks.push([x0, x1, y0, y1, z0, z1]);
  };
  const rockParts: Array<[number, number, number, number, number]> = [
    [-3.0, 2.2, -2.0, 2.4, 4.2],
    [1.4, 4.4, -3.4, 0.6, 2.8],
    [-1.6, 1.8, 1.6, 4.2, 3.2],
    [-4.6, -2.2, -0.8, 2.6, 1.8],
  ];
  const outcrop = (cx: number, cz: number, s: number) => {
    for (const [a0, a1, b0, b1, h] of rockParts) {
      const x0 = cx + a0 * s, x1 = cx + a1 * s, z0 = cz + b0 * s, z1 = cz + b1 * s;
      const y = gyMin(x0, x1, z0, z1) - 0.4;
      rock(x0, x1, y, y + 0.4 + h * s, z0, z1);
    }
  };
  const truck = (cx: number, cz: number, alongX: boolean) => {
    const L = 7.6, W = 2.5;
    const [w, d] = alongX ? [L, W] : [W, L];
    const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    const y = gyMin(x0, x1, z0, z1) - 0.05;
    const part = (f0: number, f1: number) => (alongX ? ([x0 + L * f0, x0 + L * f1, z0, z1] as const) : ([x0, x1, z0 + L * f0, z0 + L * f1] as const));
    const [ax0, ax1, az0, az1] = part(0, 0.27);
    box(ax0, ax1, y + 0.6, y + 2.7, az0, az1, truckMat);
    const [bx0, bx1, bz0, bz1] = part(0.29, 1);
    box(bx0, bx1, y + 0.6, y + 1.5, bz0, bz1, truckMat);
    box(bx0, bx1, y + 1.5, y + 3.0, bz0, bz1, canvas);
    box(x0 + 0.2, x1 - 0.2, y, y + 0.6, z0 + 0.2, z1 - 0.2, tyre);
  };

  // South-west: farm — red barn (open gable ends, pitched roof), hay bales, fences, tractor
  {
    const B = VAL_FARM_SW.barn;
    const y = gyMin(B.x0, B.x1, B.z0, B.z1) - 0.15;
    const T = 0.3, cxb = (B.x0 + B.x1) / 2;
    // long walls (z0, z1) with a side door; gable ends (x0, x1) with a wide door in the middle
    box(B.x0, cxb - 1.2, y, y + B.h, B.z0, B.z0 + T, barnRed);
    box(cxb + 1.2, B.x1, y, y + B.h, B.z0, B.z0 + T, barnRed);
    box(cxb - 1.2, cxb + 1.2, y + 2.4, y + B.h, B.z0, B.z0 + T, barnRed);
    box(B.x0, B.x1, y, y + B.h, B.z1 - T, B.z1, barnRed);
    const czb = (B.z0 + B.z1) / 2;
    for (const x of [B.x0, B.x1 - T]) {
      box(x, x + T, y, y + B.h, B.z0, czb - 2.2, barnRed);
      box(x, x + T, y, y + B.h, czb + 2.2, B.z1, barnRed);
      box(x, x + T, y + 3.0, y + B.h, czb - 2.2, czb + 2.2, barnRed);
    }
    pitchedRoof(cxb, czb, B.x1 - B.x0, B.z1 - B.z0, y + B.h, 2.4, true, roofMat);
    // hay inside (cover) and loft beams
    box(B.x0 + 1.5, B.x0 + 5.5, y, y + 1.6, B.z1 - 3.0, B.z1 - 0.4, P.hayBale);
    box(B.x1 - 4.5, B.x1 - 1.0, y, y + 1.1, B.z0 + 0.6, B.z0 + 2.6, P.hayBale);
    const baleGeo = trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 1.3, 16));
    for (const [bx, bz] of VAL_FARM_SW.bales) {
      const by = gh(bx, bz);
      const m = new THREE.Mesh(baleGeo, P.hayBale);
      m.rotation.z = Math.PI / 2;
      m.rotation.y = (bx * 7 + bz) % 3;
      m.position.set(bx, by + 0.72, bz);
      m.castShadow = true;
      group.add(m);
      solid(bx - 0.7, bx + 0.7, by - 0.1, by + 1.4, bz - 0.7, bz + 0.7);
    }
    for (const [x0, x1, z0, z1] of VAL_FARM_SW.fences) {
      const alongX = x1 - x0 > z1 - z0;
      const len = alongX ? x1 - x0 : z1 - z0;
      const yy = gyMin(x0, x1, z0, z1);
      box(x0, x1, yy - 0.2, yy + 1.0, z0, z1, P.timberWood, { collide: true, shadow: false });
      for (let k = 0; k <= Math.round(len / 2.5); k++) {
        const t = (k * len) / Math.round(len / 2.5);
        const px = alongX ? x0 + t : (x0 + x1) / 2, pz = alongX ? (z0 + z1) / 2 : z0 + t;
        box(px - 0.08, px + 0.08, gh(px, pz) - 0.2, gh(px, pz) + 1.25, pz - 0.08, pz + 0.08, P.darkTimber, { collide: false });
      }
    }
    const tr = VAL_FARM_SW.tractor;
    const ty = gyMin(tr.x - 2, tr.x + 2, tr.z - 1, tr.z + 1);
    box(tr.x - 1.6, tr.x + 1.4, ty + 0.5, ty + 1.6, tr.z - 0.6, tr.z + 0.6, tractorMat);
    box(tr.x - 0.2, tr.x + 1.4, ty + 1.6, ty + 2.7, tr.z - 0.8, tr.z + 0.8, tractorMat);
    const wheel = trackGeo(new THREE.CylinderGeometry(0.75, 0.75, 0.45, 14));
    for (const [wx, wz, r] of [[tr.x + 0.8, tr.z - 1.0, 1], [tr.x + 0.8, tr.z + 1.0, 1], [tr.x - 1.2, tr.z - 0.9, 0.6], [tr.x - 1.2, tr.z + 0.9, 0.6]]) {
      const m = new THREE.Mesh(wheel, tyre);
      m.rotation.x = Math.PI / 2;
      m.scale.set(r, 1, r);
      m.position.set(wx, ty + 0.75 * r, wz);
      group.add(m);
    }
    box(tr.x - 1.8, tr.x + 1.8, ty, ty + 0.5, tr.z - 1.2, tr.z + 1.2, tyre, { collide: true, shadow: false });
    waypoints.push(gw(-80, 67), gw(-92, 80), gw(-66, 64), gw(-60, 92));
  }

  // North-west: logging camp — log piles, sawmill shed, stumps
  {
    const logGeo = trackGeo(new THREE.CylinderGeometry(0.42, 0.42, 7, 10));
    for (const [cx, cz, alongX] of VAL_LOGGING_NW.piles) {
      const [w, d] = alongX ? [7, 2.6] : [2.6, 7];
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      solid(x0, x1, y, y + 2.2, z0, z1);
      // visible logs: 3 + 2 + 1, end faces lighter
      const rows = [[-0.85, 0, 0.42], [0, 0, 0.42], [0.85, 0, 0.42], [-0.42, 0, 1.15], [0.42, 0, 1.15], [0, 0, 1.85]];
      for (const [o, , hy] of rows) {
        const m = new THREE.Mesh(logGeo, [logMat, logEnd, logEnd]);
        if (alongX) {
          m.rotation.z = Math.PI / 2;
          m.position.set(cx, y + hy, cz + o);
        } else {
          m.rotation.x = Math.PI / 2;
          m.position.set(cx + o, y + hy, cz);
        }
        m.castShadow = true;
        group.add(m);
      }
    }
    const S = VAL_LOGGING_NW.shed;
    const sy = gyMin(S.x0, S.x1, S.z0, S.z1);
    for (const x of [S.x0, (S.x0 + S.x1) / 2 - 0.12, S.x1 - 0.25]) for (const z of [S.z0, S.z1 - 0.25]) box(x, x + 0.25, sy - 0.2, sy + S.h, z, z + 0.25, P.darkTimber);
    pitchedRoof((S.x0 + S.x1) / 2, (S.z0 + S.z1) / 2, S.x1 - S.x0, S.z1 - S.z0, sy + S.h, 1.2, true, roofMat);
    box(S.x0 + 2, S.x1 - 2, sy, sy + 1.0, (S.z0 + S.z1) / 2 - 0.6, (S.z0 + S.z1) / 2 + 0.6, P.timberWood); // saw bench
    box((S.x0 + S.x1) / 2 - 0.02, (S.x0 + S.x1) / 2 + 0.02, sy + 1.0, sy + 1.9, (S.z0 + S.z1) / 2 - 0.9, (S.z0 + S.z1) / 2 + 0.9, steel, { collide: false });
    const stumpGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.55, 0.6, 10));
    for (const [x, z] of VAL_LOGGING_NW.stumps) {
      const y = gh(x, z);
      const m = new THREE.Mesh(stumpGeo, [logMat, logEnd, logEnd]);
      m.position.set(x, y + 0.2, z);
      group.add(m);
      solid(x - 0.4, x + 0.4, y - 0.1, y + 0.5, z - 0.4, z + 0.4);
    }
    waypoints.push(gw(-78, -66), gw(-94, -78), gw(-70, -92));
  }

  // North-east: rock outcrops and a ruined stone hut
  for (const [cx, cz, sc] of VAL_ROCKS_NE) outcrop(cx, cz, sc);
  {
    const H = VAL_HUT_NE;
    const y = gyMin(H.x0, H.x1, H.z0, H.z1) - 0.15;
    const T = 0.5;
    box(H.x0, H.x0 + 3, y, y + 2.6, H.z0, H.z0 + T, P.stoneBlock);
    box(H.x0 + 4.4, H.x1, y, y + 1.4, H.z0, H.z0 + T, P.stoneBlock);
    box(H.x0, H.x1, y, y + 2.6, H.z1 - T, H.z1, P.stoneBlock);
    box(H.x0, H.x0 + T, y, y + 2.6, H.z0 + T, H.z1 - T, P.stoneBlock);
    box(H.x1 - T, H.x1, y, y + 1.8, H.z0 + T, H.z0 + 3.5, P.stoneBlock);
    box(H.x0 + 0.5, H.x1 - 0.5, y + 2.4, y + 2.6, H.z1 - 1.0, H.z1 - 0.7, P.darkTimber, { collide: false });
    waypoints.push(gw(76, -70), gw(90, -54));
  }

  // North radar pad: sandbag runs along the edges
  for (const [x0, x1, z0, z1] of VAL_RADAR_SANDBAGS) box(x0, x1, 4.95, 6.05, z0, z1, P.hescoFill);

  // Crate stacks against the south walls of the west bunker and the east command (on the pads)
  for (const [x, z, y, levels] of VAL_PAD_CRATES) {
    for (let l = 0; l < levels; l++) {
      const sz = l === 0 ? 1.2 : 0.9;
      box(x - sz * 1.6, x + sz * 1.6, y + l * 1.2, y + (l + 1) * 1.2, z - sz, z + sz, P.crateWood);
    }
  }

  // South-east: checkpoint — guard hut, sandbag posts, trucks
  {
    const C = VAL_CHECKPOINT_SE;
    const hy = gyMin(C.hut.x0, C.hut.x1, C.hut.z0, C.hut.z1) - 0.1;
    box(C.hut.x0, C.hut.x1, hy, hy + 2.7, C.hut.z0, C.hut.z1, P.plasterWall);
    box(C.hut.x0 - 0.4, C.hut.x1 + 0.4, hy + 2.7, hy + 2.95, C.hut.z0 - 0.4, C.hut.z1 + 0.4, roofMat);
    box(C.hut.x0 - 0.02, C.hut.x0, hy + 1.2, hy + 2.0, C.hut.z0 + 1, C.hut.z1 - 1, P.occluderDark, { collide: false });
    for (const [x0, x1, z0, z1] of C.sandbags) {
      const y = gyMin(x0, x1, z0, z1) - 0.1;
      box(x0, x1, y, y + 1.1, z0, z1, P.hescoFill);
    }
    for (const [cx, cz, ax] of C.trucks) truck(cx, cz, ax === 1);
    waypoints.push(gw(96, 48), gw(80, 86), gw(62, 76));
  }

  // Building exteriors (finishing): windows on the east command, firing slits on the west bunker, team
  // flags (east = ally blue, west = enemy red), radio mast, roof sandbag nests, the radar dish
  {
    const glass = new THREE.MeshStandardMaterial({ color: 0x1f2a33, metalness: 0.6, roughness: 0.25 });
    const slitMat = new THREE.MeshStandardMaterial({ color: 0x171512, roughness: 1 });
    const flagBlue = new THREE.MeshStandardMaterial({ color: 0x2c4c86, roughness: 0.9, side: THREE.DoubleSide });
    const flagRed = new THREE.MeshStandardMaterial({ color: 0x8a2c22, roughness: 0.9, side: THREE.DoubleSide });
    ctx.disposableMats.push(glass, slitMat, flagBlue, flagRed);
    const vis = { collide: false, shadow: false };
    // east command (1F 3.6–7.4, 2F back wall to 11.0): window bands
    for (const [z0, z1] of [[-18, -13], [9, 14]]) box(49.92, 49.95, 4.8, 6.1, z0, z1, glass, vis);
    for (const [x0, x1] of [[53, 58], [70, 76]]) {
      box(x0, x1, 4.8, 6.1, -20.08, -20.05, glass, vis);
      box(x0, x1, 4.8, 6.1, 16.05, 16.08, glass, vis);
    }
    for (const [z0, z1] of [[-16, -10], [6, 12]]) {
      box(82.05, 82.08, 4.8, 6.1, z0, z1, glass, vis);
      box(82.05, 82.08, 8.6, 9.8, z0, z1, glass, vis);
    }
    box(79.0, 79.2, 7.4, 14.4, -17.2, -17.0, steel); // radio mast on the 2F deck
    box(78.6, 79.6, 7.4, 7.6, -17.6, -16.6, steel);
    box(50.6, 50.75, 7.4, 13.4, 14.4, 14.55, steel); // flag on the 2F deck corner facing the ravine
    const flagCloth = (x: number, y: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.6, 1.6)), mat);
      m.position.set(x, y, z);
      group.add(m);
    };
    flagCloth(52.0, 12.6, 14.48, flagBlue);
    // west bunker (1F 4.4–8.4, roof 8.4): firing slits on the ravine facade and the flanks, red flag,
    // sandbag nests in two roof corners
    for (const [z0, z1] of [[-19.5, -10], [5.5, 15]]) box(-48.75, -48.72, 6.3, 6.7, z0, z1, slitMat, vis);
    for (const [x0, x1] of [[-80, -66], [-60, -52]]) {
      box(x0, x1, 6.3, 6.7, -21.28, -21.25, slitMat, vis);
      box(x0, x1, 6.3, 6.7, 17.25, 17.28, slitMat, vis);
    }
    box(-81.0, -80.85, 8.4, 14.4, 15.4, 15.55, steel);
    flagCloth(-79.6, 13.4, 15.48, flagRed);
    for (const [cx, cz] of [[-79.5, 13.5], [-52.5, 13.5]]) {
      box(cx - 2, cx + 2, 8.4, 9.3, cz + 1.2, cz + 2, P.hescoFill);
      box(cx - 2, cx - 1.2, 8.4, 9.3, cz - 1.2, cz + 1.2, P.hescoFill);
      box(cx + 1.2, cx + 2, 8.4, 9.3, cz - 1.2, cz + 1.2, P.hescoFill);
    }
    // radar compound: dish on the guardhouse pylon (top 8.0 at x 20, z −66), antenna on the tower
    box(19.8, 20.2, 8.0, 10.2, -66.2, -65.8, steel);
    const dish = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.4, 0.3, 0.6, 18, 1, true)), steel);
    dish.material = new THREE.MeshStandardMaterial({ color: 0xd9dcdc, metalness: 0.3, roughness: 0.5, side: THREE.DoubleSide });
    ctx.disposableMats.push(dish.material as THREE.Material);
    dish.position.set(20, 11.0, -66);
    dish.rotation.set(-Math.PI / 3.2, 0.6, 0);
    dish.castShadow = true;
    group.add(dish);
    box(31.2, 31.4, 9.0, 15.0, -75.4, -75.2, steel);
  }

  // Power poles and wires along the road from the east command to the checkpoint and the south yard
  {
    const route: Array<[number, number]> = [[58, 26], [70, 35], [82, 42], [99, 44.5], [110, 50.5]];
    const route2: Array<[number, number]> = [[46, 30], [40, 44], [37, 62]];
    const wireMat = new THREE.LineBasicMaterial({ color: 0x1b1b1b });
    ctx.disposableMats.push(wireMat as unknown as THREE.Material);
    for (const r of [route, route2]) {
      const tops: THREE.Vector3[] = [];
      for (const [x, z] of r) {
        const y = gh(x, z);
        box(x - 0.13, x + 0.13, y - 0.3, y + 7.0, z - 0.13, z + 0.13, P.darkTimber);
        box(x - 1.0, x + 1.0, y + 6.4, y + 6.6, z - 0.08, z + 0.08, P.darkTimber, { collide: false });
        tops.push(new THREE.Vector3(x, y + 6.55, z));
      }
      for (const off of [-0.85, 0.85]) {
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < tops.length - 1; i++) {
          const a = tops[i], b = tops[i + 1];
          for (let k = 0; k <= 8; k++) {
            const t = k / 8;
            pts.push(new THREE.Vector3(a.x + (b.x - a.x) * t + off, a.y + (b.y - a.y) * t - Math.sin(Math.PI * t) * 0.7, a.z + (b.z - a.z) * t));
          }
        }
        group.add(new THREE.Line(trackGeo(new THREE.BufferGeometry().setFromPoints(pts)), wireMat));
      }
    }
  }

  // Boulders on the ravine floor (cover in the long trench)
  for (const [off, z] of VAL_RAVINE_BOULDERS) {
    const x = valleyCanyonCenter(z) + off;
    const y = gyMin(x - 1.4, x + 1.4, z - 1.2, z + 1.2) - 0.3;
    rock(x - 1.4, x + 1.4, y, y + 1.8, z - 1.2, z + 1.2);
    rock(x - 0.8, x + 1.0, y + 1.5, y + 2.4, z - 0.6, z + 0.8);
  }

  // Greedy sightline boulders
  for (const [x0, z0, alongX] of VAL_BOULDERS) {
    const x1 = x0 + (alongX ? 5 : 2.5);
    const z1 = z0 + (alongX ? 2.5 : 5);
    const y = gyMin(x0, x1, z0, z1) - 0.3;
    // two overlapping stones (the lower, longer one and a taller one on top of one end) so it does not read
    // as a block
    rock(x0, x1, y, y + 3.4, z0, z1);
    const k = (Math.abs(Math.round(x0 * 3 + z0)) % 2) === 0;
    const tx0 = alongX ? (k ? x0 + 0.3 : x0 + 1.9) : x0 + 0.2;
    const tz0 = alongX ? z0 + 0.2 : (k ? z0 + 0.3 : z0 + 1.9);
    rock(tx0, tx0 + (alongX ? 2.8 : 2.1), y + 1.8, y + 3.6, tz0, tz0 + (alongX ? 2.1 : 2.8));
    const sx = alongX ? x0 + 3.6 : x0 - 0.9, sz = alongX ? z0 - 0.9 : z0 + 3.6;
    rocks.push([sx, sx + 1.3, y, y + 1.2, sz, sz + 1.2]); // a small loose stone (visual only)
  }

  // Draw all the rocks: one lumpy rounded stone mesh, instanced, scaled to each box (corners pulled in)
  {
    const g = trackGeo(new THREE.BoxGeometry(1, 1, 1, 4, 3, 4));
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const r = v.length();
      const sph = v.clone().normalize().multiplyScalar(0.5 * 1.08);
      v.lerp(sph, 0.45); // rounded box
      const n = Math.sin(v.x * 13.1 + v.z * 7.3) * Math.cos(v.y * 11.7 - v.x * 5.1);
      v.multiplyScalar(1 + 0.07 * n);
      if (v.y < -0.45) v.y = -0.5; // flat base
      void r;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const inst = new THREE.InstancedMesh(g, P.rockGrey, rocks.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    rocks.forEach(([x0, x1, y0, y1, z0, z1], i) => {
      const turn = ((Math.round(x0 * 7 + z0 * 3) % 4) + 4) % 4;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (turn * Math.PI) / 2);
      const [w, d] = turn % 2 ? [z1 - z0, x1 - x0] : [x1 - x0, z1 - z0];
      m4.compose(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), q, new THREE.Vector3(w * 1.04, y1 - y0, d * 1.04));
      inst.setMatrixAt(i, m4);
    });
    inst.castShadow = true;
    inst.receiveShadow = true;
    group.add(inst);
  }

  // Side plates on the open sides of the ramps (as on the harbor and the citadel). The nav grid allows
  // 0.8 m steps but a ramp's own colliders only let a walker step 0.3 m, so bots planned side entries
  // they could not make and got stuck beside the bridge ramps and the east command stair.
  // [axis, a0, a1, c0, c1, y at a0, y at a1, sides]; plates run from the ground (or floor) under them
  // to 1 m above the ramp surface.
  {
    type RampSide = [axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number, yA0: number, yA1: number, sides: 'both' | 'c0' | 'c1', floorY?: number];
    const list: RampSide[] = [
      ['x', -36.4, -23.8, -4.4, 4.4, gh(-36, 0) - 0.15, 4.2, 'both'], // truss bridge
      ['x', 23.8, 36.4, -4.4, 4.4, 4.2, gh(36, 0) - 0.15, 'both'],
      ['x', -40.4, -27.8, -58.6, -53.4, gh(-40, -56) - 0.15, 5.4, 'both'], // north footbridge
      ['x', 27.8, 40.4, -58.6, -53.4, 5.4, gh(40, -56) - 0.15, 'both'],
      ['x', -34.4, -23.8, 50.2, 57.8, gh(-34, 54) - 0.15, 0.2, 'both'], // south dam
      ['x', 23.8, 34.4, 50.2, 57.8, 0.2, gh(34, 54) - 0.15, 'both'],
      ['z', 35.6, 50.8, -4, 4, gh(0, 36) - 0.15, 0.2, 'both'], // dam → ravine floor
      ['z', -2.6, 13.8, 73.0, 81.8, 7.4, 3.6, 'c0', 3.6], // east command 1F → 2F (east side is the wall)
    ];
    for (const [axis, a0, a1, c0, c1, yA0, yA1, sides, floorY] of list) {
      const segs = Math.max(3, Math.round(Math.abs(a1 - a0) / 1.0));
      for (let k = 0; k < segs; k++) {
        const sa = a0 + ((a1 - a0) * k) / segs;
        const sb = a0 + ((a1 - a0) * (k + 1)) / segs;
        const top = Math.max(yA0 + ((yA1 - yA0) * k) / segs, yA0 + ((yA1 - yA0) * (k + 1)) / segs) + 1.0;
        const plates: Array<[number, number]> = [];
        if (sides !== 'c1') plates.push([c0 - 0.1, c0]);
        if (sides !== 'c0') plates.push([c1, c1 + 0.1]);
        for (const [p0, p1] of plates) {
          const pc = (p0 + p1) / 2;
          const fy = floorY ?? (axis === 'x' ? Math.min(gh(sa, pc), gh(sb, pc)) : Math.min(gh(pc, sa), gh(pc, sb))) - 0.3;
          if (top - fy < 0.3) continue;
          if (axis === 'z') box(p0, p1, fy, top, sa, sb, steel, { shadow: false });
          else box(sa, sb, fy, top, p0, p1, steel, { shadow: false });
        }
      }
    }
  }

  kit.flush();
}
