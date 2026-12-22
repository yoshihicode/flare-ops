/**
 * 地下鉄駅 (subway): a plaza over a two-level station — ticket concourse (B1) and two side platforms
 * with stopped trains (B2), a service corridor and maintenance areas. Layout numbers: subwayLayout.ts.
 * Built from the shared pieces in buildKit.ts.
 */
import * as THREE from 'three';
import { createTerrainMaterial } from '../materials';
import type { Rect } from '../metropolisLayout';
import { WALL_T, createBuildKit, windowRow } from './buildKit';
import type { VillageBuildContext } from './village';
import type { MetroAnchors } from './metropolis';
import {
  SUB_B1,
  SUB_B2,
  SUB_BLOCK_EDGE,
  SUB_CAR,
  SUB_EMERGENCY,
  SUB_EMERGENCY_LANDING,
  SUB_EMERGENCY_LEVELS,
  SUB_EMERGENCY_RUN,
  SUB_EXITS,
  SUB_FOOT,
  SUB_HALF,
  SUB_PLAT_STAIRS,
  SUB_ROADS,
  SUB_TRAINS,
  SUB_Y,
  type SubStair,
  subEmergencyRect,
  subwayGroundHeight,
} from '../subwayLayout';
import { tx } from '../../i18n';

export type SubwayBuildContext = VillageBuildContext;

export function buildSubway(ctx: SubwayBuildContext): MetroAnchors {
  const { palette, group, sightOccluders, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  const P = palette;
  const kit = createBuildKit(ctx);
  const { box, slab, wallX, wallZ, door, railX, railZ, stairCoreZ } = kit;
  const emergencyRects = SUB_EMERGENCY.map(subEmergencyRect);
  const Y = SUB_Y;
  const B = SUB_B2;
  const std = (color: number, metalness = 0.2, roughness = 0.7) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    ctx.disposableMats.push(m);
    return m;
  };
  const M = {
    tile: P.stationTile as THREE.Material, // glazed station wall tiles
    tileBand: std(0x2f6f8f, 0.05, 0.5), // line colour band
    floor: P.stationFloor as THREE.Material,
    ballast: std(0x4a4640, 0.0, 1.0),
    rail: std(0x6d6a66, 0.7, 0.4),
    trainBody: std(0xc8ccd0, 0.5, 0.35),
    trainStripe: std(0x1f7a4d, 0.3, 0.5),
    trainDark: std(0x2b2e33, 0.3, 0.6),
    seat: std(0x3d5a8a, 0.0, 0.8),
    steel: std(0x5a6068, 0.5, 0.5),
    yellow: std(0xd8b433, 0.1, 0.6),
    paving: P.plazaPaving as THREE.Material,
    glass: std(0x23303a, 0.6, 0.2),
    bus: std(0x2d6fa8, 0.3, 0.5),
    light: new THREE.MeshBasicMaterial({ color: 0xfff4dc }),
    tunnel: new THREE.MeshBasicMaterial({ color: 0x050505 }),
  };
  ctx.disposableMats.push(M.light, M.tunnel);
  const adMats = [0xd9483b, 0x2f8fd8, 0xf2b632, 0x3fa66a, 0x8c4fc9, 0xf0f0f0].map((c) => {
    const m = new THREE.MeshBasicMaterial({ color: c });
    ctx.disposableMats.push(m);
    return m;
  });
  const signMat = new THREE.MeshBasicMaterial({ color: 0x14365a });
  const signText = new THREE.MeshBasicMaterial({ color: 0xf4f4f0 });
  ctx.disposableMats.push(signMat, signText);
  /** Hanging or wall sign: dark blue panel with white "lettering" bars (visual only). */
  const sign = (x: number, y: number, z: number, w: number, alongX: boolean, bars = 3) => {
    const hw = w / 2;
    if (alongX) {
      box(x - hw, x + hw, y - 0.35, y + 0.35, z - 0.06, z + 0.06, signMat, { collide: false, shadow: false });
      for (let k = 0; k < bars; k++) {
        const a = x - hw + 0.25 + ((w - 0.5) * k) / bars;
        box(a, a + (w - 0.5) / bars - 0.25, y - 0.08, y + 0.1, z - 0.07, z + 0.07, signText, { collide: false, shadow: false });
      }
    } else {
      box(x - 0.06, x + 0.06, y - 0.35, y + 0.35, z - hw, z + hw, signMat, { collide: false, shadow: false });
      for (let k = 0; k < bars; k++) {
        const a = z - hw + 0.25 + ((w - 0.5) * k) / bars;
        box(x - 0.07, x + 0.07, y - 0.08, y + 0.1, a, a + (w - 0.5) / bars - 0.25, signText, { collide: false, shadow: false });
      }
    }
  };

  /** Solid stepped fill under a stair (so nobody walks under it) plus stair side walls 1 m above the flight. */
  const stairBody = (s: SubStair, yTop: number, yLow: number, floorY: number, sideWalls = true) => {
    const segs = Math.max(4, Math.round(s.x1 - s.x0));
    const len = s.x1 - s.x0;
    for (let k = 0; k < segs; k++) {
      const a = s.x0 + (len * k) / segs;
      const b = s.x0 + (len * (k + 1)) / segs;
      // height of the flight at both ends of the segment
      const h = (x: number) => (s.top === 'x1' ? yLow + ((yTop - yLow) * (x - s.x0)) / len : yTop - ((yTop - yLow) * (x - s.x0)) / len);
      const lowEnd = Math.min(h(a), h(b));
      const highEnd = Math.max(h(a), h(b));
      if (lowEnd - 0.5 - floorY > 0.3) box(a, b, floorY, lowEnd - 0.5, s.z0, s.z1, M.tile, { shadow: false });
      if (sideWalls) {
        box(a, b, floorY, highEnd + 1.0, s.z0 - 0.15, s.z0, M.tile, { shadow: false });
        box(a, b, floorY, highEnd + 1.0, s.z1, s.z1 + 0.15, M.tile, { shadow: false });
      }
    }
  };
  const stairRamp = (s: SubStair, yTop: number, yLow: number, mat: THREE.Material) => {
    if (s.top === 'x1') addRamp(s.x0, s.x1, s.z0, s.z1, yLow, yTop, 'x', mat, P.lineSlate, yLow - 0.6);
    else addRamp(s.x0, s.x1, s.z0, s.z1, yTop, yLow, 'x', mat, P.lineSlate, yLow - 0.6);
  };
  const lightStrip = (x0: number, x1: number, z: number, y: number) =>
    box(x0, x1, y - 0.06, y, z - 0.12, z + 0.12, M.light, { collide: false, shadow: false });
  /** [a0, a1] minus the given gaps (with a margin), as the pieces left over. Visual strips and bands use
   *  it so they do not run across doorways, train doors or stairwells. */
  const spans = (a0: number, a1: number, gaps: Array<[number, number]>, margin = 0.1): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    let cur = a0;
    for (const [g0, g1] of [...gaps].sort((p, q) => p[0] - q[0])) {
      if (g1 + margin <= cur || g0 - margin >= a1) continue;
      if (g0 - margin > cur) out.push([cur, g0 - margin]);
      cur = Math.max(cur, g1 + margin);
    }
    if (cur < a1) out.push([cur, a1]);
    return out;
  };

  // ───────────────────────── Terrain: street level, the station pit under the plaza slab ─────────────────────────
  {
    const size = 200;
    const geo = trackGeo(new THREE.PlaneGeometry(size, size, size, size));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, subwayGroundHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mat = createTerrainMaterial(P, 'subway', 150, 800);
    ctx.disposableMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    const outer = trackGeo(new THREE.BufferGeometry());
    const v: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    const quad = (x0: number, x1: number, z0: number, z1: number) => {
      const b0 = v.length / 3;
      v.push(x0, -0.02, z0, x1, -0.02, z0, x1, -0.02, z1, x0, -0.02, z1);
      nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(b0, b0 + 2, b0 + 1, b0, b0 + 3, b0 + 2);
    };
    quad(-2600, 2600, -2600, -99);
    quad(-2600, 2600, 99, 2600);
    quad(-2600, -99, -99, 99);
    quad(99, 2600, -99, 99);
    outer.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    outer.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    outer.setIndex(idx);
    group.add(new THREE.Mesh(outer, mat));
  }

  const F = SUB_FOOT;
  // ───────────────────────── Shell: pit walls, B1 slab (ceiling of B2), plaza slab (ceiling of B1) ─────────────────────────
  {
    // outer walls of the dig, bed to the underside of the plaza slab
    box(F.x0, F.x1, Y.bed, -0.6, F.z0, F.z0 + 0.4, P.occluderConcrete);
    box(F.x0, F.x1, Y.bed, -0.6, F.z1 - 0.4, F.z1, P.occluderConcrete);
    box(F.x0, F.x0 + 0.4, Y.bed, -0.6, F.z0, F.z1, P.occluderConcrete);
    box(F.x1 - 0.4, F.x1, Y.bed, -0.6, F.z0, F.z1, P.occluderConcrete);
    // B1 floor: walkable in the concourse (with the platform stair wells), plain ceiling elsewhere
    const C1 = SUB_B1;
    const conc: Rect = { x0: C1.x0, x1: C1.x1, z0: C1.z0, z1: C1.z1 };
    slab(conc, Y.b1, M.floor, SUB_PLAT_STAIRS, true, 0.4);
    // (the ends have holes where the emergency stair cores pass through)
    slab({ x0: F.x0, x1: C1.x0, z0: F.z0, z1: F.z1 }, Y.b1, P.occluderConcrete, emergencyRects, false, 0.4);
    slab({ x0: C1.x1, x1: F.x1, z0: F.z0, z1: F.z1 }, Y.b1, P.occluderConcrete, emergencyRects, false, 0.4);
    for (const r of [
      { x0: C1.x0, x1: C1.x1, z0: F.z0, z1: C1.z0 },
      { x0: C1.x0, x1: C1.x1, z0: C1.z1, z1: F.z1 },
    ]) {
      box(r.x0, r.x1, Y.b1 - 0.4, Y.b1, r.z0, r.z1, P.occluderConcrete);
    }
    // plaza slab over everything, with the four exit stairwells and the two emergency stair cores
    slab(F, Y.surface, M.paving, [...SUB_EXITS, ...emergencyRects], true, 0.6);
  }

  // ───────────────────────── B2: platforms, tracks, trains, service corridor ─────────────────────────
  {
    const top = Y.b2;
    const ceil = Y.b1 - 0.4;
    const xEnd = B.endX;
    // platforms (solid 1.2 m slabs) run into the maintenance areas past x ±58
    box(-xEnd, xEnd, Y.bed, top, B.platN.z0, B.platN.z1, M.floor, { walk: true });
    box(-xEnd, xEnd, Y.bed, top, B.platS.z0, B.platS.z1, M.floor, { walk: true });
    // starts at the platform edge so the corridor doorways have a floor under the wall's thickness
    box(-62, 62, Y.bed, top, B.platS.z1, B.service.z1, P.occluderConcrete, { walk: true });
    // back wall of the north platform, wall between the south platform and the service corridor
    wallZ(B.platN.z0 - 0.15, F.x0 + 0.4, F.x1 - 0.4, top, ceil - top, M.tile);
    wallZ(
      B.platS.z1 + 0.15,
      F.x0 + 0.4,
      F.x1 - 0.4,
      top,
      ceil - top,
      M.tile,
      [...B.service.doorsX.map((x) => door(x - 0.7, x + 0.7)), door(-61.2, -59.8), door(59.8, 61.2)]
    );
    // line-colour band on the tiled walls
    // bands sit just in front of the tiled faces (on the face itself they flicker)
    box(F.x0 + 0.4, F.x1 - 0.4, top + 2.2, top + 2.6, B.platN.z0, B.platN.z0 + 0.02, M.tileBand, { collide: false, shadow: false });
    // (not across the corridor doorways)
    const corridorDoors: Array<[number, number]> = [...B.service.doorsX.map((x) => [x - 0.7, x + 0.7] as [number, number]), [-61.2, -59.8], [59.8, 61.2]];
    for (const [a, b] of spans(F.x0 + 0.4, F.x1 - 0.4, corridorDoors)) box(a, b, top + 2.2, top + 2.6, B.platS.z1 - 0.02, B.platS.z1, M.tileBand, { collide: false, shadow: false });
    // ballast and rails
    box(F.x0 + 0.4, F.x1 - 0.4, Y.bed, Y.bed + 0.03, B.trackN.z0, B.trackS.z1, M.ballast, { collide: false, shadow: false });
    for (const zc of [B.platN.z1 + 1.6, B.platS.z0 - 1.6]) {
      for (const dz of [-0.72, 0.72]) box(F.x0 + 0.4, F.x1 - 0.4, Y.bed, Y.bed + 0.16, zc + dz - 0.04, zc + dz + 0.04, M.rail, { collide: false, shadow: false });
    }
    // tunnel mouths at both ends of each track
    for (const x of [F.x0 + 0.42, F.x1 - 0.42]) {
      box(x - 0.01, x + 0.01, Y.bed, Y.bed + 4.6, B.trackN.z0 + 0.2, B.trackN.z1 - 0.2, M.tunnel, { collide: false, shadow: false });
      box(x - 0.01, x + 0.01, Y.bed, Y.bed + 4.6, B.trackS.z0 + 0.2, B.trackS.z1 - 0.2, M.tunnel, { collide: false, shadow: false });
    }
    // pillar row between the tracks; columns along the back of both platforms
    for (let x = -56; x <= 56; x += B.pillars.every) {
      box(x - 0.4, x + 0.4, Y.bed, ceil, -0.4, 0.4, M.tile);
      box(x - 0.3, x + 0.3, top, ceil, B.platN.z0 + 0.6, B.platN.z0 + 1.2, M.tile);
      box(x - 0.3, x + 0.3, top, ceil, B.platS.z1 - 1.2, B.platS.z1 - 0.6, M.tile);
    }
    // tactile strips along the platform edges
    box(-xEnd, xEnd, top, top + 0.01, B.platN.z1 - 0.7, B.platN.z1 - 0.4, M.yellow, { collide: false, shadow: false });
    box(-xEnd, xEnd, top, top + 0.01, B.platS.z0 + 0.4, B.platS.z0 + 0.7, M.yellow, { collide: false, shadow: false });
    // emergency stairs from the north platform's maintenance areas up to huts on the plaza
    for (const e of SUB_EMERGENCY) {
      stairCoreZ(e.x0, e.z0, e.inner, SUB_EMERGENCY_LEVELS, SUB_EMERGENCY_RUN, 2.6, { wall: P.occluderConcrete, floor: M.floor, step: M.floor, cap: M.steel }, [0, SUB_EMERGENCY_LEVELS.length - 1], SUB_EMERGENCY_LANDING);
      const r = subEmergencyRect(e);
      const doorX = e.inner === 'east' ? r.x1 + 0.05 : r.x0 - 0.05;
      box(Math.min(doorX, doorX + (e.inner === 'east' ? 0.05 : -0.05)), Math.max(doorX, doorX + (e.inner === 'east' ? 0.05 : -0.05)), 2.45, 2.6, r.z0 + 0.4, r.z0 + 1.9, M.light, { collide: false, shadow: false });
      sign(e.inner === 'east' ? r.x1 + 0.6 : r.x0 - 0.6, top + 2.9, r.z0 + 1.2, 1.6, false, 1);
    }
    // maintenance gates at the south platform ends (low wall with a gap)
    for (const x of [-58, 58]) {
      for (const pl of [B.platS]) {
        const mid = (pl.z0 + pl.z1) / 2;
        railX(x, pl.z0, mid - 0.7, top, M.yellow);
        railX(x, mid + 0.7, pl.z1, top, M.yellow);
      }
    }
    // steps from the track bed up onto the platforms at both ends
    for (const [zA, zB] of [[B.platN.z1, B.platN.z1 + 1.2], [B.platS.z0 - 1.2, B.platS.z0]] as Array<[number, number]>) {
      addRamp(52, 57, zA, zB, Y.bed, top, 'x', P.occluderConcrete, P.lineSlate, Y.bed - 0.6);
      addRamp(-57, -52, zA, zB, top, Y.bed, 'x', P.occluderConcrete, P.lineSlate, Y.bed - 0.6);
    }
    // platform furniture: benches, vending machines, waiting rooms, signs
    for (const [pl, front, back] of [
      [B.platN, B.platN.z1 - 1.6, B.platN.z0 + 2.2],
      [B.platS, B.platS.z0 + 1.6, B.platS.z1 - 2.2],
    ] as Array<[{ z0: number; z1: number }, number, number]>) {
      const sgn = pl === B.platN ? 1 : -1;
      for (const x of [-48, -22, 22, 48]) box(x - 1.5, x + 1.5, top, top + 0.45, back - 0.3, back + 0.3, P.timberWood);
      for (const x of [-40, -17, 17, 40]) box(x - 0.4, x + 0.4, top, top + 1.8, back - 0.4 - 0.6 * sgn, back + 0.4 - 0.6 * sgn, P.containerNavy);
      // waiting rooms (doorway on the long side away from the track)
      for (const xc of [-33, 33]) {
        const z0 = Math.min(front, front - 3 * sgn);
        const z1 = Math.max(front, front - 3 * sgn);
        const zTrack = sgn > 0 ? z1 : z0;
        const zBack = sgn > 0 ? z0 : z1;
        wallZ(zTrack, xc - 3, xc + 3, top, 2.6, M.glass, [{ a: xc - 2.5, b: xc + 2.5, lo: 0.9, hi: 2.2 }], 0.12);
        wallZ(zBack, xc - 3, xc + 3, top, 2.6, M.glass, [door(xc - 0.6, xc + 0.6, 2.2)], 0.12);
        wallX(xc - 3, z0, z1, top, 2.6, M.steel, [], 0.12);
        wallX(xc + 3, z0, z1, top, 2.6, M.steel, [], 0.12);
        box(xc - 3.1, xc + 3.1, top + 2.6, top + 2.75, z0 - 0.1, z1 + 0.1, M.steel);
        box(xc - 2.5, xc + 2.5, top, top + 0.45, (z0 + zBack) / 2 - 0.25, (z0 + zBack) / 2 + 0.25, M.seat, { collide: false });
      }
      // staff booth at the platform centre, wall alcove behind the columns, map boards
      const zs = (a: number, b: number) => [Math.min(a, b), Math.max(a, b)] as const;
      {
        const [a, b] = zs(pl === B.platN ? pl.z1 - 0.3 : pl.z0 + 0.3, pl === B.platN ? pl.z1 - 1.9 : pl.z0 + 1.9);
        box(-1, 1, top, top + 2.4, a, b, M.steel);
        box(-1.1, 1.1, top + 1.0, top + 2.0, a - 0.01, b + 0.01, M.glass, { collide: false, shadow: false });
      }
      {
        const [a, b] = zs(pl === B.platN ? pl.z0 : pl.z1, pl === B.platN ? pl.z0 + 1.5 : pl.z1 - 1.5);
        box(-1, 1, top, top + 2.4, a, b, M.trainDark);
      }
      {
        const [a, b] = zs(pl === B.platN ? pl.z0 + 2.0 : pl.z1 - 2.0, pl === B.platN ? pl.z0 + 3.1 : pl.z1 - 3.1);
        box(-22.5, -21.5, top, top + 2.0, a, b, M.tileBand);
        box(21.5, 22.5, top, top + 2.0, a, b, M.tileBand);
      }
      // the centre strip stops at the stairwells (it would show as a line across the stair openings)
      const wells = SUB_PLAT_STAIRS.filter((s) => s.z0 < (pl.z0 + pl.z1) / 2 + 0.2 && s.z1 > (pl.z0 + pl.z1) / 2 - 0.2).map((s) => [s.x0, s.x1] as [number, number]);
      for (const [a, b] of spans(-56, 56, wells, 0.4)) lightStrip(a, b, (pl.z0 + pl.z1) / 2, ceil);
      lightStrip(-56, 56, pl.z0 + (pl.z1 - pl.z0) * 0.2, ceil);
    }
    lightStrip(-56, 56, (B.service.z0 + B.service.z1) / 2, ceil);
    // lit ad panels and station-name boards on the platform walls, hanging signs, cable trays
    for (let x = -52, k = 0; x <= 52; x += 8, k++) {
      if (Math.abs(x) < 2) continue;
      const xc = x + 4; // between the columns
      if (xc > 56) continue;
      if (k % 3 === 1) {
        // station name board: white panel, green band, dark lettering
        for (const [zw, dz] of [[B.platN.z0, 0.04], [B.platS.z1, -0.04]] as Array<[number, number]>) {
          if (dz < 0 && corridorDoors.some(([a, b]) => xc + 2 > a && xc - 2 < b)) continue; // keep doorways clear
          box(xc - 1.8, xc + 1.8, top + 1.6, top + 2.4, Math.min(zw, zw + dz), Math.max(zw, zw + dz), adMats[5], { collide: false, shadow: false });
          box(xc - 1.8, xc + 1.8, top + 1.6, top + 1.72, Math.min(zw + dz * 0.5, zw + dz * 1.5), Math.max(zw + dz * 0.5, zw + dz * 1.5), M.trainStripe, { collide: false, shadow: false });
          box(xc - 1.0, xc + 1.0, top + 1.92, top + 2.18, Math.min(zw + dz * 0.5, zw + dz * 1.5), Math.max(zw + dz * 0.5, zw + dz * 1.5), M.trainDark, { collide: false, shadow: false });
        }
      } else {
        for (const [zw, dz] of [[B.platN.z0, 0.05], [B.platS.z1, -0.05]] as Array<[number, number]>) {
          if (dz < 0 && corridorDoors.some(([a, b]) => xc + 2 > a && xc - 2 < b)) continue; // keep doorways clear
          box(xc - 1.6, xc + 1.6, top + 1.0, top + 2.8, Math.min(zw, zw + dz * 2), Math.max(zw, zw + dz * 2), M.steel, { collide: false, shadow: false });
          box(xc - 1.45, xc + 1.45, top + 1.12, top + 2.68, Math.min(zw + dz * 2, zw + dz * 2.2), Math.max(zw + dz * 2, zw + dz * 2.2), adMats[(k * 7 + (dz > 0 ? 0 : 3)) % 5], { collide: false, shadow: false });
        }
      }
    }
    for (const x of [-40, -10, 10, 40]) {
      sign(x, ceil - 0.6, (B.platN.z0 + B.platN.z1) / 2 + 1, 3.2, true);
      sign(x, ceil - 0.6, (B.platS.z0 + B.platS.z1) / 2 - 1, 3.2, true);
      box(x - 0.03, x + 0.03, ceil - 0.25, ceil, (B.platN.z0 + B.platN.z1) / 2 + 0.97, (B.platN.z0 + B.platN.z1) / 2 + 1.03, M.steel, { collide: false, shadow: false });
      box(x - 0.03, x + 0.03, ceil - 0.25, ceil, (B.platS.z0 + B.platS.z1) / 2 - 1.03, (B.platS.z0 + B.platS.z1) / 2 - 0.97, M.steel, { collide: false, shadow: false });
    }
    for (const z of [B.trackN.c, B.trackS.c]) {
      box(F.x0 + 0.4, F.x1 - 0.4, ceil - 0.25, ceil - 0.1, z - 0.4, z + 0.4, M.trainDark, { collide: false, shadow: false });
    }
    // service corridor: pipes along the wall, a few cabinets
    for (const [y, r] of [[top + 2.6, 0.12], [top + 2.95, 0.08]] as Array<[number, number]>) {
      box(-62, 62, y - r, y + r, B.service.z1 - 0.3 - r, B.service.z1 - 0.3 + r, M.steel, { collide: false, shadow: false });
    }
    for (const x of [-50, -12, 18, 46]) box(x - 0.8, x + 0.8, top, top + 2.0, B.service.z1 - 0.7, B.service.z1 - 0.1, P.containerNavy);

    // trains: cars with open doors, seats, windows; gangways between the cars
    const car = SUB_CAR;
    for (const t of SUB_TRAINS) {
      const zc = t.track === 'N' ? B.platN.z1 + 0.1 + car.width / 2 : B.platS.z0 - 0.1 - car.width / 2;
      const zEdgeP = t.track === 'N' ? zc - car.width / 2 : zc + car.width / 2; // platform side
      const zEdgeO = t.track === 'N' ? zc + car.width / 2 : zc - car.width / 2; // other side
      for (let i = 0; i < t.cars; i++) {
        const x0 = t.x0 + i * (car.len + car.gap);
        const x1 = x0 + car.len;
        const fl = top;
        box(x0 + 1.5, x1 - 1.5, Y.bed + 0.3, fl - 0.3, zc - 1.1, zc + 1.1, M.trainDark); // bogies, underframe
        box(x0, x1, fl - 0.3, fl, zc - car.width / 2, zc + car.width / 2, P.officeFloor, { walk: true });
        const doorsAt = [x0 + 3.6, x0 + 9.5, x0 + 15.4];
        const ops = [
          ...doorsAt.map((d) => ({ a: d - 0.65, b: d + 0.65, lo: 0, hi: 2.0 })),
          ...[x0 + 6.55, x0 + 12.45].map((w) => ({ a: w - 1.8, b: w + 1.8, lo: 0.95, hi: 1.85 })),
          { a: x0 + 0.8, b: x0 + 2.6, lo: 0.95, hi: 1.85 },
          { a: x1 - 2.6, b: x1 - 0.8, lo: 0.95, hi: 1.85 },
        ];
        wallZ(zEdgeP + (t.track === 'N' ? 0.05 : -0.05), x0, x1, fl, car.height, M.trainBody, ops, 0.1);
        wallZ(zEdgeO + (t.track === 'N' ? -0.05 : 0.05), x0, x1, fl, car.height, M.trainBody, ops, 0.1);
        wallX(x0 + 0.05, zc - car.width / 2, zc + car.width / 2, fl, car.height, M.trainDark, [door(zc - 0.45, zc + 0.45, 2.0)], 0.1);
        wallX(x1 - 0.05, zc - car.width / 2, zc + car.width / 2, fl, car.height, M.trainDark, [door(zc - 0.45, zc + 0.45, 2.0)], 0.1);
        box(x0, x1, fl + car.height, fl + car.height + 0.25, zc - car.width / 2, zc + car.width / 2, M.trainBody);
        // stripe below the windows
        // stripe below the windows, broken at the doors
        const doorGaps = doorsAt.map((d) => [d - 0.65, d + 0.65] as [number, number]);
        for (const ze of [zEdgeP, zEdgeO]) {
          for (const [a, b] of spans(x0, x1, doorGaps, 0.02)) box(a, b, fl + 0.7, fl + 0.85, ze - 0.06, ze + 0.06, M.trainStripe, { collide: false, shadow: false });
        }
        // longitudinal seats between the doors
        for (const [a, b] of [[x0 + 0.6, x0 + 2.9], [x0 + 4.3, x0 + 8.8], [x0 + 10.2, x0 + 14.7], [x0 + 16.1, x1 - 0.6]] as Array<[number, number]>) {
          for (const ze of [zEdgeP, zEdgeO]) {
            const inner = ze < zc ? ze + 0.12 : ze - 0.62;
            box(a, b, fl, fl + 0.45, inner, inner + 0.5, M.seat);
          }
        }
        if (i < t.cars - 1) {
          box(x1, x1 + car.gap, fl - 0.3, fl, zc - 0.45, zc + 0.45, P.officeFloor, { walk: true });
          box(x1, x1 + car.gap, fl, fl + 2.0, zc - 0.55, zc - 0.45, M.trainDark);
          box(x1, x1 + car.gap, fl, fl + 2.0, zc + 0.45, zc + 0.55, M.trainDark);
        }
        lightStrip(x0 + 1, x1 - 1, zc, fl + car.height - 0.02);
      }
    }
    supplyPoints.push({ id: 'sup-sub-platN', x: 0, y: top, z: B.platN.z0 + 2.4 }, { id: 'sup-sub-platS', x: 0, y: top, z: B.platS.z1 - 2.4 });
    waypoints.push(
      new THREE.Vector3(-50, top, -10),
      new THREE.Vector3(-25, top, -7),
      new THREE.Vector3(0, top, -8),
      new THREE.Vector3(25, top, -7),
      new THREE.Vector3(50, top, -10),
      new THREE.Vector3(-50, top, 10),
      new THREE.Vector3(-25, top, 7),
      new THREE.Vector3(0, top, 8),
      new THREE.Vector3(25, top, 7),
      new THREE.Vector3(50, top, 10),
      new THREE.Vector3(-61, top, 10),
      new THREE.Vector3(-57, top, -13.4),
      new THREE.Vector3(57, top, -13.4),
      new THREE.Vector3(-57.6, 0, -13.4),
      new THREE.Vector3(57.6, 0, -13.4),
      new THREE.Vector3(61, top, 10),
      new THREE.Vector3(-45, top, 16.2),
      new THREE.Vector3(0, top, 16.2),
      new THREE.Vector3(45, top, 16.2),
      new THREE.Vector3(-40, Y.bed, -1.2),
      new THREE.Vector3(0, Y.bed, -1.6),
      new THREE.Vector3(40, Y.bed, 1.2),
      new THREE.Vector3(-30, top, B.platN.z1 + 1.6),
      new THREE.Vector3(10, top, B.platS.z0 - 1.6)
    );
  }

  // ───────────────────────── B1: ticket concourse ─────────────────────────
  {
    const C1 = SUB_B1;
    const fl = Y.b1;
    const h = -0.6 - fl;
    wallX(C1.x0 + WALL_T / 2, C1.z0, C1.z1, fl, h, M.tile);
    wallX(C1.x1 - WALL_T / 2, C1.z0, C1.z1, fl, h, M.tile);
    wallZ(C1.z0 + WALL_T / 2, C1.x0, C1.x1, fl, h, M.tile);
    wallZ(C1.z1 - WALL_T / 2, C1.x0, C1.x1, fl, h, M.tile);
    box(C1.x0, C1.x1, fl + 2.6, fl + 3.0, C1.z0 + WALL_T, C1.z0 + WALL_T + 0.02, M.tileBand, { collide: false, shadow: false });
    box(C1.x0, C1.x1, fl + 2.6, fl + 3.0, C1.z1 - WALL_T - 0.02, C1.z1 - WALL_T, M.tileBand, { collide: false, shadow: false });
    // columns
    for (const x of [-40, -32, -24, -8, 0, 8, 24, 32, 40]) {
      for (const z of [-6, 6]) box(x - 0.4, x + 0.4, fl, -0.6, z - 0.4, z + 0.4, M.tile);
    }
    // fare gate lines and the offices at their ends
    for (const gx of [-C1.gatesX, C1.gatesX]) {
      for (let z = -7.15; z <= 7.2; z += 1.3) box(gx - 0.7, gx + 0.7, fl, fl + 1.0, z - 0.15, z + 0.15, M.steel);
      const ox0 = gx - 3;
      const ox1 = gx + 3;
      for (const [z0, z1] of [[C1.z0, -8], [8, C1.z1]] as Array<[number, number]>) {
        box(ox0, ox1, fl, -0.6, z0, z1, M.tile);
        box(ox0 - 0.02, ox1 + 0.02, fl + 1.0, fl + 2.2, z0 + 0.5, z1 - 0.5, M.glass, { collide: false, shadow: false });
      }
    }
    // shops in the unpaid halls, ticket machines, ad pillars
    for (const sx of [-1, 1]) {
      box(sx * 25, sx * 30, fl, fl + 2.6, -3, 3, P.containerRust);
      box(sx * 24.4, sx * 25, fl, fl + 1.1, -2.4, 2.4, P.timberWood);
      box(sx * 22, sx * 32, fl, fl + 1.8, C1.z0 + WALL_T, C1.z0 + WALL_T + 0.7, P.containerNavy);
      box(sx * 22, sx * 32, fl, fl + 1.8, C1.z1 - WALL_T - 0.7, C1.z1 - WALL_T, P.containerNavy);
      for (const x of [sx * 36, sx * 10]) {
        for (const z of [-3.2, 3.2]) box(x - 0.6, x + 0.6, fl, fl + 2.4, z - 0.6, z + 0.6, M.tileBand);
      }
    }
    // paid hall: information booth, ad pillars and poster boards, vending machines behind the stairs
    box(-3, 3, fl, fl + 2.4, -2.6, 2.6, M.glass);
    box(-3.2, 3.2, fl + 2.4, fl + 2.6, -2.8, 2.8, M.steel);
    box(4, 5, fl, fl + 2.4, 3.8, 5.6, M.tileBand);
    box(-5, -4, fl, fl + 2.4, -5.6, -3.8, M.tileBand);
    box(-11, -10, fl, fl + 2.4, 3.8, 5.6, M.tileBand);
    box(10, 11, fl, fl + 2.4, -5.6, -3.8, M.tileBand);
    for (const sz of [-1, 1]) {
      box(9.6, 10.6, fl, fl + 2.4, Math.min(sz * 6.4, sz * 8.7), Math.max(sz * 6.4, sz * 8.7), M.tileBand);
      box(-10.6, -9.6, fl, fl + 2.4, Math.min(sz * 6.4, sz * 8.7), Math.max(sz * 6.4, sz * 8.7), M.tileBand);
      box(-1, 1, fl, fl + 1.8, Math.min(sz * 11.9, sz * 13.6), Math.max(sz * 11.9, sz * 13.6), P.containerNavy);
    }
    // platform stairs: flights down to B2 under wells in the concourse floor (rails around the wells)
    for (const s of SUB_PLAT_STAIRS) {
      stairRamp(s, fl, Y.b2, M.floor);
      stairBody(s, fl, Y.b2, Y.b2);
      const lowX = s.top === 'x1' ? s.x0 : s.x1;
      railZ(s.z0 - 0.1, s.x0, s.x1, fl, M.steel);
      railZ(s.z1 + 0.1, s.x0, s.x1, fl, M.steel);
      railX(lowX + (s.top === 'x1' ? -0.1 : 0.1), s.z0 - 0.1, s.z1 + 0.1, fl, M.steel);
    }
    // exit stairs up to the plaza
    for (const s of SUB_EXITS) {
      stairRamp(s, Y.surface, fl, M.floor);
      stairBody(s, Y.surface, fl, fl);
    }
    for (let x = -42; x <= 42; x += 6) {
      for (const z of [-9.5, 0, 9.5]) {
        box(x - 0.1, x + 4.1, -0.75, -0.6, z - 0.25, z + 0.25, M.steel, { collide: false, shadow: false });
        lightStrip(x, x + 4, z, -0.74);
      }
    }
    // signs: over the gate lines, at the top of each platform stair and above each exit stair
    for (const gx of [-C1.gatesX, C1.gatesX]) sign(gx, -1.6, 0, 6, false, 4);
    for (const s of SUB_PLAT_STAIRS) sign(s.top === 'x1' ? s.x1 + 0.6 : s.x0 - 0.6, -1.6, (s.z0 + s.z1) / 2, 2.4, false, 2);
    for (const s of SUB_EXITS) sign(s.top === 'x0' ? s.x1 + 1.2 : s.x0 - 1.2, -1.6, (s.z0 + s.z1) / 2, 2.4, false, 2);
    // ad panels on the concourse walls
    for (let x = -42, k = 0; x <= 40; x += 8, k++) {
      if (Math.abs(x + 2) < 22) continue; // paid hall walls stay plain
      for (const [zw, dz] of [[C1.z0 + WALL_T, 0.05], [C1.z1 - WALL_T, -0.05]] as Array<[number, number]>) {
        box(x, x + 3, fl + 0.9, fl + 2.7, Math.min(zw, zw + dz * 2), Math.max(zw, zw + dz * 2), adMats[(k * 3 + (dz > 0 ? 1 : 4)) % 5], { collide: false, shadow: false });
      }
    }
    supplyPoints.push({ id: 'sup-sub-b1w', x: -38, y: fl, z: 0 }, { id: 'sup-sub-b1e', x: 38, y: fl, z: 0 });
    waypoints.push(
      new THREE.Vector3(-40, fl, -5),
      new THREE.Vector3(-30, fl, 8),
      new THREE.Vector3(-25, fl, -10),
      new THREE.Vector3(-10, fl, 0),
      new THREE.Vector3(0, fl, -4),
      new THREE.Vector3(10, fl, 4),
      new THREE.Vector3(20, fl, 10),
      new THREE.Vector3(30, fl, -8),
      new THREE.Vector3(40, fl, 5)
    );
  }

  // ───────────────────────── Surface: plaza, exit canopies, roads, facades ─────────────────────────
  {
    // exit canopies: walls on three sides, roof, open toward the outer end
    for (const s of SUB_EXITS) {
      const endX = s.top === 'x0' ? s.x1 : s.x0;
      wallZ(s.z0 - 0.15, s.x0, s.x1, 0, 2.6, M.glass, [], 0.15);
      wallZ(s.z1 + 0.15, s.x0, s.x1, 0, 2.6, M.glass, [], 0.15);
      wallX(endX, s.z0 - 0.3, s.z1 + 0.3, 0, 2.6, M.steel, [], 0.2);
      box(s.x0 - 1, s.x1 + 1, 2.7, 2.95, s.z0 - 1, s.z1 + 1, M.tileBand);
      box(s.x0 - 1, s.x0 - 0.8, 0, 2.7, s.z0 - 1, s.z0 - 0.8, M.steel);
      box(s.x0 - 1, s.x0 - 0.8, 0, 2.7, s.z1 + 0.8, s.z1 + 1, M.steel);
      box(s.x1 + 0.8, s.x1 + 1, 0, 2.7, s.z0 - 1, s.z0 - 0.8, M.steel);
      box(s.x1 + 0.8, s.x1 + 1, 0, 2.7, s.z1 + 0.8, s.z1 + 1, M.steel);
    }
    // station vents, planters with trees, kiosks, bus shelters, clock
    for (const [x, z] of [[-14, -9], [14, 9], [-14, 9], [14, -9]] as Array<[number, number]>) {
      box(x - 1.6, x + 1.6, 0, 3.6, z - 1.6, z + 1.6, P.occluderConcrete);
      box(x - 1.7, x + 1.7, 3.6, 3.8, z - 1.7, z + 1.7, M.steel);
    }
    const tree = (x: number, z: number) => {
      box(x - 1.4, x + 1.4, 0, 0.7, z - 1.4, z + 1.4, P.occluderConcrete);
      box(x - 0.2, x + 0.2, 0.7, 3.6, z - 0.2, z + 0.2, P.darkTimber);
      const c = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.8, 8, 6)), P.foliageBroadleaf);
      c.position.set(x, 4.6, z);
      c.castShadow = true;
      group.add(c);
      sightOccluders.push({ minX: x - 1.6, maxX: x + 1.6, minY: 3.2, maxY: 6.2, minZ: z - 1.6, maxZ: z + 1.6 });
    };
    for (const [x, z] of [[-52, -14], [-52, 14], [-26, 0], [0, -14], [0, 14], [26, 0], [52, -14], [52, 14]] as Array<[number, number]>) tree(x, z);
    box(-4, 4, 0, 2.6, -2, 2, P.containerRust); // kiosk in the middle of the plaza
    box(-4.3, 4.3, 2.6, 2.8, -2.3, 2.3, M.steel);
    box(-0.3, 0.3, 0, 5.5, 5.5, 6.1, M.steel); // clock post
    for (const [x, z] of [[-30, -19.5], [30, 19.5], [10, -19.5], [-10, 19.5]] as Array<[number, number]>) {
      box(x - 3, x + 3, 0, 2.4, z - 0.1, z + 0.1, M.glass);
      box(x - 3.2, x + 3.2, 2.4, 2.6, z - 1, z + 1, M.steel);
      box(x - 2.5, x + 2.5, 0, 0.45, z - 0.6, z - 0.2, P.timberWood, { collide: false });
    }
    // roads: kerbs, parked buses / vans / cars
    for (const r of SUB_ROADS) {
      box(-SUB_HALF, SUB_HALF, 0, 0.15, r.z0 - 0.2, r.z0, P.occluderConcrete, { collide: false, shadow: false });
      box(-SUB_HALF, SUB_HALF, 0, 0.15, r.z1, r.z1 + 0.2, P.occluderConcrete, { collide: false, shadow: false });
    }
    const vehicle = (x0: number, x1: number, z0: number, z1: number, h: number, mat: THREE.Material) => {
      box(x0, x1, 0.35, h, z0, z1, mat);
      box(x0 + 0.4, x1 - 0.4, 0, 0.35, z0 + 0.2, z1 - 0.2, M.trainDark);
    };
    vehicle(-40, -28, -25, -22.4, 3.2, M.bus);
    vehicle(18, 30, 22.4, 25, 3.2, M.bus);
    vehicle(-8, -3, -31, -29, 2.1, P.containerOlive);
    vehicle(40, 45, -31, -29, 2.1, P.containerNavy);
    vehicle(-50, -45, 29, 31, 2.1, P.containerRust);
    vehicle(-18, -13.5, 26, 28, 1.6, P.containerNavy);
    vehicle(50, 54.5, 26, 28, 1.6, M.trainDark);
    vehicle(-2, 2.5, -26, -24, 2.0, P.containerRust);
    // more traffic, kept near the middle so no street-level line runs the whole block
    vehicle(-12, 0, -33.6, -31, 3.2, M.bus);
    vehicle(6, 14, -29.2, -25.9, 3.0, P.containerOlive);
    vehicle(-20, -15, -24.2, -21.8, 2.0, M.yellow);
    vehicle(0, 12, 31, 33.6, 3.2, M.bus);
    vehicle(3, 8, 29, 31, 2.1, P.containerOlive);
    vehicle(-14, -6, 26.6, 29.2, 3.0, P.containerRust);
    vehicle(-8.5, -4, 24, 26, 2.0, P.containerNavy);
    vehicle(15, 20, 21.8, 24.2, 2.0, M.yellow);
    // sidewalks: newsstands and ad boards
    box(-6, -2, 0, 2.4, -39.8, -35.6, P.containerRust);
    box(6, 9, 0, 2.2, -36, -33.9, M.tileBand);
    box(2, 6, 0, 2.4, 35.6, 39.8, P.containerRust);
    box(-9, -6, 0, 2.2, 33.9, 36, M.tileBand);
    // plaza: bike shelters, station-name monuments, hedge planters, ad columns
    const shelterBike = (x0: number, x1: number, z0: number, z1: number, backZ: number) => {
      box(x0, x1, 0, 2.2, backZ - 0.1, backZ + 0.1, M.steel);
      box(x0, x1, 2.2, 2.4, z0, z1, M.steel);
      for (let x = x0 + 0.8; x < x1; x += 1.6) box(x - 0.03, x + 0.03, 0, 0.9, z0 + 0.3, z1 - 0.3, M.steel, { collide: false, shadow: false });
    };
    shelterBike(-24, -12, -18, -15.5, -18);
    shelterBike(12, 24, 15.5, 18, 18);
    box(16, 24, 0, 3, -21.5, -18.5, P.occluderConcrete);
    box(16.2, 23.8, 1.6, 2.6, -21.52, -21.5, M.tileBand, { collide: false, shadow: false });
    box(-24, -16, 0, 3, 18.5, 21.5, P.occluderConcrete);
    box(-23.8, -16.2, 1.6, 2.6, 21.5, 21.52, M.tileBand, { collide: false, shadow: false });
    for (const [x0, x1, z0, z1] of [[-24, -16, -7.6, -2.4], [16, 24, 2.4, 7.6]] as Array<[number, number, number, number]>) {
      box(x0, x1, 0, 0.6, z0, z1, P.occluderConcrete);
      box(x0 + 0.3, x1 - 0.3, 0.6, 1.8, z0, z1, P.foliageBush);
    }
    for (const [x, z0, z1] of [[-20, -15.5, -12.5], [20, -13.5, -10.5], [20, 10.5, 13.5], [-20, 12.5, 15.5], [8, -18.2, -15.3], [-8, 15.3, 18.2]] as Array<[number, number, number]>) {
      box(x - 0.7, x + 0.7, 0, 3, z0, z1, M.tileBand);
    }
    box(-62, -56, 0, 2.2, -27, -26.4, M.yellow); // road works hoarding
    box(56, 62, 0, 2.2, 26.4, 27, M.yellow);
    // facades beyond the sidewalks (solid blocks, not enterable) and shop fronts
    const E = SUB_BLOCK_EDGE;
    const blocks: Array<[number, number, number]> = [
      [-70, -46, 26],
      [-44, -18, 18],
      [-16, 12, 34],
      [14, 40, 22],
      [42, 70, 28],
    ];
    for (const sz of [-1, 1]) {
      for (const [x0, x1, h] of blocks) {
        const z0 = sz < 0 ? -SUB_HALF : E;
        const z1 = sz < 0 ? -E : SUB_HALF;
        box(x0, x1, 0, h, z0, z1, h > 25 ? P.officeWall : P.occluderConcrete);
        const zf = sz < 0 ? -E + 0.02 : E - 0.02;
        box(x0 + 1, x1 - 1, 0.4, 3.0, Math.min(zf, zf - 0.03 * sz), Math.max(zf, zf - 0.03 * sz), M.glass, { collide: false, shadow: false });
      }
      // the gaps between blocks are closed with fences
      for (const x of [-45, -17, 13, 41]) box(x - 1, x + 1, 0, 2.4, sz < 0 ? -E - 0.2 : E, sz < 0 ? -E : E + 0.2, M.steel);
    }
    for (const sx of [-1, 1]) {
      const x0 = sx < 0 ? -SUB_HALF : 66;
      const x1 = sx < 0 ? -66 : SUB_HALF;
      box(x0, x1, 0, 14, -E, E, P.occluderConcrete);
    }
    void windowRow;
    // street lamps along both roads
    for (const r of SUB_ROADS) {
      for (let x = -50; x <= 50; x += 20) {
        const z = r.z0 - 0.6;
        box(x - 0.09, x + 0.09, 0, 6.5, z - 0.09, z + 0.09, M.steel);
        box(x - 0.06, x + 0.06, 6.3, 6.42, z, z + 1.6, M.steel, { collide: false, shadow: false });
        box(x - 0.2, x + 0.2, 6.15, 6.3, z + 1.3, z + 1.9, M.light, { collide: false, shadow: false });
      }
    }
    supplyPoints.push({ id: 'sup-sub-w', x: -56, y: 0, z: 0 }, { id: 'sup-sub-e', x: 56, y: 0, z: 0 });
    waypoints.push(
      new THREE.Vector3(-60, 0, -8),
      new THREE.Vector3(-46, 0, 0),
      new THREE.Vector3(-30, 0, -8),
      new THREE.Vector3(-14, 0, 2),
      new THREE.Vector3(0, 0, -8),
      new THREE.Vector3(14, 0, 2),
      new THREE.Vector3(30, 0, 8),
      new THREE.Vector3(46, 0, 0),
      new THREE.Vector3(60, 0, 8),
      new THREE.Vector3(-50, 0, -28),
      new THREE.Vector3(-20, 0, -28),
      new THREE.Vector3(20, 0, -28),
      new THREE.Vector3(50, 0, -28),
      new THREE.Vector3(-50, 0, 28),
      new THREE.Vector3(-20, 0, 28),
      new THREE.Vector3(20, 0, 28),
      new THREE.Vector3(50, 0, 28),
      new THREE.Vector3(-30, 0, -37),
      new THREE.Vector3(30, 0, 37)
    );
  }

  kit.flush();

  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return {
    playerSpawnDefault: V(-62, 0, 0),
    playerYawDefault: -Math.PI / 2,
    allyFlagPos: V(-38, Y.b1, 0),
    enemyFlagPos: V(38, Y.b1, 0),
    allyBotSpawns: [V(-56, 0, -4), V(-62, 0, 10), V(-60, 0, -28), V(-60, 0, 28)],
    enemyBotSpawns: [V(64, 0, 2), V(62, 0, 10), V(60, 0, -28), V(60, 0, 28)],
    domZones: [
      { id: 'A', label: tx('北ホーム', 'North platform'), pos: V(0, Y.b2, -8), radius: 6 },
      { id: 'B', label: tx('コンコース', 'Concourse'), pos: V(0, Y.b1, 0), radius: 7 },
      { id: 'C', label: tx('南ホーム', 'South platform'), pos: V(0, Y.b2, 8), radius: 6 },
    ],
    extractStartPos: V(-62, 0, 0),
    extractIntelPositions: [V(-30, Y.b2, B.platN.z1 + 1.6), V(0, Y.b2, 16.2), V(38, Y.b1, 0)],
    extractHelipadPos: V(0, 0, 28),
    defenseCorePos: V(0, Y.b1, 0),
    foxhuntStartPos: V(0, Y.b2, 16.2),
    foxhuntStartYaw: Math.PI / 2,
    foxhuntExtractPos: V(62, 0, -30),
    orbitTarget: V(0, 2, 0),
    // CTF: per team one flag inside a train (B2) and one out on the street
    ctfFlagSites: [V(-36.5, Y.b2, B.platN.z1 + 0.1 + SUB_CAR.width / 2), V(-44, 0, -30), V(35.5, Y.b2, B.platS.z0 - 0.1 - SUB_CAR.width / 2), V(44, 0, 30)],
  };
}
