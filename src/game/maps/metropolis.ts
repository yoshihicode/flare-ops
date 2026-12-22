/**
 * 大都市 (metropolis): a 200m Nishi-Shinjuku-style block — five enterable buildings, an underground
 * station, an elevated expressway and a central park, ringed by facade-only towers and street trees.
 * Layout numbers live in metropolisLayout.ts (shared with the minimap and tests).
 *
 * Built with the same pieces as every other map: AABB colliders, walkable slabs (`walkableTop`),
 * ramps, sight occluders. Static boxes are drawn as one InstancedMesh per material.
 */
import * as THREE from 'three';
import type { AABB, WalkableSurface } from '../types';
import type { SupplyPoint } from '../worldMap';
import type { WireframePalette } from '../materials';
import { createTerrainMaterial } from '../materials';
import { type Opening, SLAB_T, WALL_T, WIN_HI, WIN_LO, createBuildKit, subtractRects, windowRow } from './buildKit';
import {
  METRO_APARTMENT,
  METRO_ARCADE,
  METRO_CATWALK,
  METRO_EAST_STAIRS,
  METRO_FACADES,
  METRO_FOOTBRIDGE,
  METRO_GAZEBO,
  METRO_HALF,
  METRO_HIGHWAY,
  METRO_MOUND,
  METRO_OFFICE,
  METRO_PARK,
  METRO_PARKING,
  METRO_PARK_OFFICE,
  METRO_POND,
  METRO_SHOPS,
  METRO_SKYBRIDGE,
  METRO_SKYLINE,
  METRO_SUBWAY,
  METRO_SUBWAY_STAIRS,
  METRO_TOILET,
  Rect,
  metroGroundHeight,
  metroStreetTrees,
} from '../metropolisLayout';
import { tx } from '../../i18n';

export interface MetroAnchors {
  playerSpawnDefault: THREE.Vector3;
  playerYawDefault: number;
  allyFlagPos: THREE.Vector3;
  enemyFlagPos: THREE.Vector3;
  allyBotSpawns: THREE.Vector3[];
  enemyBotSpawns: THREE.Vector3[];
  domZones: Array<{ id: 'A' | 'B' | 'C'; label: string; pos: THREE.Vector3; radius: number }>;
  extractStartPos: THREE.Vector3;
  extractIntelPositions: THREE.Vector3[];
  extractHelipadPos: THREE.Vector3;
  defenseCorePos: THREE.Vector3;
  foxhuntStartPos: THREE.Vector3;
  foxhuntStartYaw: number;
  foxhuntExtractPos: THREE.Vector3;
  orbitTarget: THREE.Vector3;
  /** CTF: if given, flags are chosen only from these spots (both teams' candidates together). */
  ctfFlagSites?: THREE.Vector3[];
}

export interface MetroBuildContext {
  palette: WireframePalette;
  group: THREE.Group;
  colliders: AABB[];
  walkables: WalkableSurface[];
  sightOccluders: AABB[];
  /** Camouflage nets: concealment for the bots' spotting (not a sight blocker by themselves). */
  concealAreas?: AABB[];
  supplyPoints: SupplyPoint[];
  waypoints: THREE.Vector3[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  disposableMats: THREE.Material[];
  addRamp: (
    minX: number,
    maxX: number,
    minZ: number,
    maxZ: number,
    yStart: number,
    yEnd: number,
    axis: 'x' | 'z',
    occluder: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    minSupportY?: number
  ) => void;
}

export function buildMetropolis(ctx: MetroBuildContext): MetroAnchors {
  const { palette, group, colliders, sightOccluders, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  const P = palette;

  const kit = createBuildKit(ctx);
  const { box, slab, wallX, wallZ, door, railX, railZ, stairCoreZ } = kit;

  // ───────────────────────── Terrain: urban ground, station pit, park lawn ─────────────────────────
  {
    const size = 240;
    const geo = trackGeo(new THREE.PlaneGeometry(size, size, size, size));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, metroGroundHeight(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mat = createTerrainMaterial(P, 'metropolis', 160, 900);
    ctx.disposableMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);

    const outer = trackGeo(new THREE.BufferGeometry());
    const v: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    const quad = (x0: number, x1: number, z0: number, z1: number) => {
      const b = v.length / 3;
      v.push(x0, -0.02, z0, x1, -0.02, z0, x1, -0.02, z1, x0, -0.02, z1);
      nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    quad(-2600, 2600, -2600, -119);
    quad(-2600, 2600, 119, 2600);
    quad(-2600, -119, -119, 119);
    quad(119, 2600, -119, 119);
    outer.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    outer.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    outer.setIndex(idx);
    group.add(new THREE.Mesh(outer, mat));

    // Park lawn following the mound and pond.
    const pw = METRO_PARK.x1 - METRO_PARK.x0;
    const pd = METRO_PARK.z1 - METRO_PARK.z0;
    const lawnGeo = trackGeo(new THREE.PlaneGeometry(pw, pd, pw, pd));
    lawnGeo.rotateX(-Math.PI / 2);
    lawnGeo.translate((METRO_PARK.x0 + METRO_PARK.x1) / 2, 0, (METRO_PARK.z0 + METRO_PARK.z1) / 2);
    const lp = lawnGeo.attributes.position;
    for (let i = 0; i < lp.count; i++) lp.setY(i, metroGroundHeight(lp.getX(i), lp.getZ(i)) + 0.03);
    lawnGeo.computeVertexNormals();
    const lawnMat = createTerrainMaterial(P, 'town', 120, 400, true);
    ctx.disposableMats.push(lawnMat);
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.receiveShadow = true;
    group.add(lawn);

    const waterMat = new THREE.MeshStandardMaterial({ color: 0x3f6f7d, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.78 });
    ctx.disposableMats.push(waterMat);
    const water = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(METRO_POND.x1 - METRO_POND.x0 + 1.6, METRO_POND.z1 - METRO_POND.z0 + 1.6)), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set((METRO_POND.x0 + METRO_POND.x1) / 2, -0.18, (METRO_POND.z0 + METRO_POND.z1) / 2);
    group.add(water);
  }

  // ───────────────────────── Map edge and the distant skyline ─────────────────────────
  {
    const e = METRO_HALF + 0.3;
    box(-e - 0.3, e + 0.3, 0, 2.6, -e - 0.3, -e + 0.3, P.occluderConcrete);
    box(-e - 0.3, e + 0.3, 0, 2.6, e - 0.3, e + 0.3, P.occluderConcrete);
    box(-e - 0.3, -e + 0.3, 0, 2.6, -e, e, P.occluderConcrete);
    box(e - 0.3, e + 0.3, 0, 2.6, -e, e, P.occluderConcrete);

    let seed = 42019;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const unit = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const sky: Array<{ x: number; y: number; z: number; w: number; h: number; d: number }> = [];
    for (let i = 0; i < 900; i++) {
      const dist = i < 360 ? 135 + Math.pow(rand(), 0.9) * 420 : 160 + Math.pow(rand(), 0.85) * 2100;
      const ang = rand() * Math.PI * 2;
      const sx = Math.cos(ang) * dist;
      const sz = Math.sin(ang) * dist;
      if (Math.abs(sz) < 14) continue; // the expressway carries on east and west
      const w = 16 + rand() * 34;
      const d = 16 + rand() * 34;
      if (Math.abs(sx) - w / 2 < 118 && Math.abs(sz) - d / 2 < 118) continue;
      const near = Math.max(0, 1 - (dist - 135) / 500);
      const h = 40 + Math.pow(rand(), 1.2) * (90 + near * 110);
      sky.push({ x: sx, y: h / 2, z: sz, w, h, d });
    }
    const inst = new THREE.InstancedMesh(unit, P.occluderConcrete, sky.length);
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const tints = [0xc2c8ce, 0xaab4be, 0x959ea8, 0xbcb4a8, 0x8f99a3];
    sky.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      tint.setHex(tints[i % tints.length]);
      inst.setColorAt(i, tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
    // The expressway continues past the map edge (visual only).
    for (const sx of [-1, 1]) {
      box(sx > 0 ? 101 : -1300, sx > 0 ? 1300 : -101, METRO_HIGHWAY.top - METRO_HIGHWAY.thick, METRO_HIGHWAY.top, METRO_HIGHWAY.z0, METRO_HIGHWAY.z1, P.bridgeDeck, { collide: false, shadow: false });
    }
  }

  // ───────────────────────── Underground station ─────────────────────────
  const S = METRO_SUBWAY;
  {
    // Street slab over the station, open over the four stairways.
    const holes: Rect[] = METRO_SUBWAY_STAIRS.map((s) => ({
      x0: s.x0,
      x1: s.x1,
      z0: Math.min(s.zTop, s.zBottom),
      z1: Math.max(s.zTop, s.zBottom),
    }));
    slab({ x0: S.x0, x1: S.x1, z0: S.z0, z1: S.z1 }, 0, P.asphaltRoad, holes, true, 1.0);
    // Station walls (inside the pit edge) and floor finish.
    const wy0 = S.floor;
    const wh = S.ceil - S.floor;
    box(-29.75, 29.75, wy0, S.ceil, -23.75, -23.25, P.officeWall);
    box(-29.75, 29.75, wy0, S.ceil, 23.25, 23.75, P.officeWall);
    box(-29.75, -29.25, wy0, S.ceil, -23.5, 23.5, P.officeWall);
    box(29.25, 29.75, wy0, S.ceil, -23.5, 23.5, P.officeWall);
    box(-29.25, 29.25, wy0, wy0 + 0.02, -23.25, 23.25, P.officeFloor, { collide: false, shadow: false });
    // Ceiling finish under the street slab (leaves the stairwells open).
    for (const r of subtractRects({ x0: -29.25, x1: 29.25, z0: -23.25, z1: 23.25 }, holes)) {
      box(r.x0, r.x1, S.ceil - 0.04, S.ceil - 0.01, r.z0, r.z1, P.officeWall, { collide: false, shadow: false });
    }
    // Concourse (north half) / platform (south half) divider with three openings.
    wallZ(0, -29.25, 29.25, wy0, wh, P.officeWall, [door(-14, -10, 2.6), door(-2, 2, 2.6), door(10, 14, 2.6)], 0.4);
    // Concourse: ticket-gate line, pillars, kiosk.
    for (let gx = -22; gx <= 22; gx += 2.2) {
      if (Math.abs(gx) < 1.2) continue;
      box(gx - 0.35, gx + 0.35, wy0, wy0 + 1.0, -8.4, -7.6, P.occluderMetal);
    }
    for (const px of [-22, -8, 8, 22]) {
      for (const pz of [-16, -4]) box(px - 0.4, px + 0.4, wy0, S.ceil, pz - 0.4, pz + 0.4, P.occluderConcrete);
    }
    box(-4, 0, wy0, wy0 + 2.4, -20, -17, P.occluderInterior);
    // Platform: a stopped train you can walk through (two doors each side), shutters at the tunnel ends.
    const tz0 = 17.5;
    const tz1 = 20.5;
    const tx0 = -12;
    const tx1 = 12;
    const trainH = 3.0;
    wallZ(tz0, tx0, tx1, wy0, trainH, P.containerNavy, [door(-7, -5.6, 2.1), door(5.6, 7, 2.1), { a: -11, b: -8.5, lo: 1.0, hi: 2.0 }, { a: -3, b: 3, lo: 1.0, hi: 2.0 }, { a: 8.5, b: 11, lo: 1.0, hi: 2.0 }], 0.15);
    wallZ(tz1, tx0, tx1, wy0, trainH, P.containerNavy, [door(-7, -5.6, 2.1), door(5.6, 7, 2.1)], 0.15);
    wallX(tx0, tz0, tz1, wy0, trainH, P.containerNavy, [], 0.15);
    wallX(tx1, tz0, tz1, wy0, trainH, P.containerNavy, [], 0.15);
    box(tx0, tx1, wy0 + trainH, wy0 + trainH + 0.12, tz0 - 0.1, tz1 + 0.1, P.containerNavy);
    box(-29.25, -28.6, wy0, S.ceil, 16, 23.25, P.occluderMetal);
    box(28.6, 29.25, wy0, S.ceil, 16, 23.25, P.occluderMetal);
    // Stairways: ramps from the street down to the station, side walls, low walls round the openings on the street.
    for (const s of METRO_SUBWAY_STAIRS) {
      const zMin = Math.min(s.zTop, s.zBottom);
      const zMax = Math.max(s.zTop, s.zBottom);
      // yStart at zMin.
      const yAtMin = s.zTop === zMin ? 0 : S.floor;
      const yAtMax = s.zTop === zMax ? 0 : S.floor;
      addRamp(s.x0, s.x1, zMin, zMax, yAtMin, yAtMax, 'z', P.occluderConcrete, P.lineSlate, S.floor - 0.5);
      box(s.x0 - 0.3, s.x0, S.floor, 1.1, zMin, zMax, P.officeWall);
      box(s.x1, s.x1 + 0.3, S.floor, 1.1, zMin, zMax, P.officeWall);
      // Closed end on the street (the side away from the top step).
      const endZ = s.zTop === zMin ? zMax : zMin;
      box(s.x0 - 0.3, s.x1 + 0.3, 0, 1.1, endZ - 0.15, endZ + 0.15, P.officeWall);
      // Canopy over the entrance.
      box(s.x0 - 0.3, s.x1 + 0.3, 2.7, 2.9, zMin, zMax, P.occluderMetal, { collide: true });
    }
    supplyPoints.push({ id: 'sup-metro-subway', x: 0, y: S.floor, z: -13 });
    waypoints.push(new THREE.Vector3(-18, S.floor, -15), new THREE.Vector3(18, S.floor, -15), new THREE.Vector3(0, S.floor, 9), new THREE.Vector3(0, S.floor, 19));
  }

  // ───────────────────────── Elevated expressway ─────────────────────────
  const H = METRO_HIGHWAY;
  {
    const deckBottom = H.top - H.thick;
    box(-METRO_HALF, METRO_HALF, deckBottom, H.top, H.z0, H.z1, P.bridgeDeck, { walk: true, minSupportY: H.top - 1.2 });
    // Edge barriers (1.0m) with gaps where the catwalk, skybridge and east stairs join.
    const north: Array<[number, number]> = [[METRO_CATWALK.x0, METRO_CATWALK.x1]];
    const south: Array<[number, number]> = [
      [METRO_SKYBRIDGE.x0, METRO_SKYBRIDGE.x1],
      [METRO_EAST_STAIRS.x0 - 1.6, METRO_EAST_STAIRS.x0],
    ];
    const barrier = (z: number, gaps: Array<[number, number]>) => {
      let cur = -METRO_HALF;
      for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
        box(cur, g0, H.top, H.top + 1.0, z - 0.15, z + 0.15, P.occluderConcrete);
        cur = g1;
      }
      box(cur, METRO_HALF, H.top, H.top + 1.0, z - 0.15, z + 0.15, P.occluderConcrete);
    };
    barrier(H.z0 + 0.15, north);
    barrier(H.z1 - 0.15, south);
    box(-METRO_HALF, -METRO_HALF + 0.4, H.top, H.top + 1.4, H.z0, H.z1, P.occluderConcrete);
    box(METRO_HALF - 0.4, METRO_HALF, H.top, H.top + 1.4, H.z0, H.z1, P.occluderConcrete);
    for (let px = -96; px <= 96; px += 16) {
      for (const pz of [-4, 4]) box(px - 0.6, px + 0.6, 0, deckBottom, pz - 0.6, pz + 0.6, P.occluderConcrete);
    }
    // Abandoned vehicles and K-barriers: no clear run longer than ~25m along the deck.
    const car = (cx: number, cz: number, len = 4.4, wid = 1.9, ht = 1.5, mat: THREE.Material = P.containerNavy) =>
      box(cx - len / 2, cx + len / 2, H.top, H.top + ht, cz - wid / 2, cz + wid / 2, mat);
    car(-86, -3.2);
    car(-70, 2.8, 8.5, 2.5, 3.1, P.containerRust);
    car(-55, -2.0);
    car(-38, 3.6);
    car(-22, -3.4, 8.5, 2.5, 3.1, P.containerOlive);
    car(-6, 1.6);
    car(10, -3.0);
    car(26, 3.0, 8.5, 2.5, 3.1, P.containerRust);
    car(44, -1.2);
    car(62, 3.4);
    car(80, -3.0, 8.5, 2.5, 3.1, P.containerOlive);
    car(92, 2.0);
    for (const [kx, kz] of [[-78, 0], [-46, -4.6], [-30, 0.6], [2, -5.2], [18, 4.8], [36, -4.6], [52, 0.6], [70, -5.0]] as Array<[number, number]>) {
      box(kx - 1.6, kx + 1.6, H.top, H.top + 0.85, kz - 0.3, kz + 0.3, P.occluderConcrete);
    }
    waypoints.push(new THREE.Vector3(-60, H.top, 0), new THREE.Vector3(0, H.top, -1), new THREE.Vector3(60, H.top, 0));
  }

  // ───────────────────────── Northwest office (4 floors, atrium, two stair cores) ─────────────────────────
  const O = METRO_OFFICE;
  {
    const fl = O.floors;
    const coreE = stairCoreZ(O.x1 - WALL_T - 4.4, -51, 'west', fl, 7.2);
    const coreW = stairCoreZ(O.x0 + WALL_T, -44, 'east', fl, 7.2);
    const atrium: Rect = { x0: -50, x1: -36, z0: -48, z1: -38 };
    const inner: Rect = { x0: O.x0, x1: O.x1, z0: O.z0, z1: O.z1 };
    box(O.x0, O.x1, 0, 0.02, O.z0, O.z1, P.officeFloor, { collide: false, shadow: false });
    slab(inner, fl[1], P.officeFloor, [coreE, coreW, atrium]);
    slab(inner, fl[2], P.officeFloor, [coreE, coreW]);
    slab(inner, fl[3], P.officeFloor, [coreE, coreW]);
    box(O.x0, O.x1, O.roof - 0.4, O.roof, O.z0, O.z1, P.occluderConcrete);
    // Atrium gallery railings on 2F.
    railZ(atrium.z0, atrium.x0, atrium.x1, fl[1]);
    railZ(atrium.z1, atrium.x0, atrium.x1, fl[1]);
    railX(atrium.x0, atrium.z0, atrium.z1, fl[1]);
    railX(atrium.x1, atrium.z0, atrium.z1, fl[1]);
    // Facades: windows every 4m on every floor; doors on the ground floor; 3F door to the catwalk.
    for (let k = 0; k < fl.length; k++) {
      const y = fl[k];
      const h = (k + 1 < fl.length ? fl[k + 1] : O.roof) - y;
      const south = windowRow(O.x0, O.x1, 4, 1.6, k === 0 ? [[-44, -40]] : k === 2 ? [[METRO_CATWALK.x0, METRO_CATWALK.x1]] : []);
      if (k === 0) south.push(door(-44, -40, 2.8));
      if (k === 2) south.push(door(METRO_CATWALK.x0 + 0.2, METRO_CATWALK.x1 - 0.2));
      wallZ(O.z1, O.x0, O.x1, y, h, P.officeWall, south);
      const north = windowRow(O.x0, O.x1, 4, 1.6, k === 0 ? [[-48, -46.4]] : []);
      if (k === 0) north.push(door(-48, -46.4));
      wallZ(O.z0, O.x0, O.x1, y, h, P.officeWall, north);
      const west = windowRow(O.z0, O.z1, 4, 1.6, [[coreW.z0, coreW.z1], ...(k === 0 ? ([[-38, -36.4]] as Array<[number, number]>) : [])]);
      if (k === 0) west.push(door(-38, -36.4));
      wallX(O.x0, O.z0, O.z1, y, h, P.officeWall, west);
      wallX(O.x1, O.z0, O.z1, y, h, P.officeWall, windowRow(O.z0, O.z1, 4, 1.6, [[coreE.z0, coreE.z1]]));
    }
    box(O.x0 - 0.2, O.x1 + 0.2, O.roof, O.roof + 1.0, O.z0 - 0.2, O.z0 + 0.1, P.occluderConcrete);
    box(O.x0 - 0.2, O.x1 + 0.2, O.roof, O.roof + 1.0, O.z1 - 0.1, O.z1 + 0.2, P.occluderConcrete);
    // Catwalk from 3F to the expressway.
    const C = METRO_CATWALK;
    box(C.x0, C.x1, fl[2] - SLAB_T, fl[2], C.z0, C.z1, P.occluderMetal, { walk: true, minSupportY: fl[2] - 0.8 });
    railX(C.x0, C.z0, C.z1, fl[2]);
    railX(C.x1, C.z0, C.z1, fl[2]);
    box((C.x0 + C.x1) / 2 - 0.3, (C.x0 + C.x1) / 2 + 0.3, 0, fl[2] - SLAB_T, -19.3, -18.7, P.occluderConcrete);
    // Plaza in front (planters, benches, kiosk).
    box(-56, -52, 0, 0.6, -24, -22, P.stoneBlock);
    box(-36, -32, 0, 0.6, -24, -22, P.stoneBlock);
    box(-47, -44, 0, 0.45, -19, -18.4, P.occluderMetal);
    box(-62, -59, 0, 2.4, -21, -18, P.occluderInterior);
    supplyPoints.push({ id: 'sup-metro-office', x: -52, y: 0, z: -36 });
    waypoints.push(
      new THREE.Vector3(-42, 0, -34),
      new THREE.Vector3(-42, fl[1], -51),
      new THREE.Vector3(-42, fl[2], -36),
      new THREE.Vector3(-34, fl[3], -50),
      new THREE.Vector3(-52, fl[3], -34)
    );
    // Office furniture on 3F/4F (desks as cover).
    for (const y of [fl[2], fl[3]]) {
      for (const [dx, dz] of [[-48, -50], [-40, -50], [-48, -34], [-40, -34], [-44, -42]] as Array<[number, number]>) {
        box(dx - 1.4, dx + 1.4, y, y + 0.8, dz - 0.7, dz + 0.7, P.officePartition);
      }
    }
  }

  // ───────────────────────── Northeast apartments (3 floors, outside corridor) ─────────────────────────
  const A = METRO_APARTMENT;
  {
    const fl = A.floors;
    const bodyZ1 = A.z1 - A.corridor; // −26
    const unitW = (A.x1 - A.x0) / 8;
    const open = new Set([0, 2, 4, 6]);
    const passages = new Set([3, 5]);
    box(A.x0, A.x1, 0, 0.02, A.z0, bodyZ1, P.officeFloor, { collide: false, shadow: false });
    slab({ x0: A.x0, x1: A.x1, z0: A.z0, z1: A.z1 }, fl[1], P.officeFloor);
    slab({ x0: A.x0, x1: A.x1, z0: A.z0, z1: A.z1 }, fl[2], P.officeFloor);
    slab({ x0: 18.8, x1: A.x0, z0: bodyZ1, z1: A.z1 }, fl[2], P.officeFloor);
    slab({ x0: A.x1, x1: 71.2, z0: bodyZ1, z1: A.z1 }, fl[2], P.officeFloor);
    box(A.x0, A.x1, A.roof - 0.4, A.roof, A.z0, A.z1, P.occluderConcrete);
    for (let k = 0; k < fl.length; k++) {
      const y = fl[k];
      const h = (k + 1 < fl.length ? fl[k + 1] : A.roof) - y;
      const front: Opening[] = [];
      const back: Opening[] = [];
      for (let u = 0; u < 8; u++) {
        const ux0 = A.x0 + u * unitW;
        if (k === 0 && passages.has(u)) {
          front.push(door(ux0 + 1, ux0 + unitW - 1, 2.6));
          back.push(door(ux0 + 1, ux0 + unitW - 1, 2.6));
        } else if (open.has(u)) {
          front.push(door(ux0 + 0.6, ux0 + 1.6));
          front.push({ a: ux0 + 2.6, b: ux0 + 4.4, lo: WIN_LO, hi: WIN_HI });
          back.push({ a: ux0 + 1.2, b: ux0 + 4.2, lo: WIN_LO, hi: WIN_HI });
        }
      }
      wallZ(bodyZ1, A.x0, A.x1, y, h, P.plasterWall, front);
      wallZ(A.z0, A.x0, A.x1, y, h, P.plasterWall, back);
      wallX(A.x0, A.z0, bodyZ1, y, h, P.plasterWall);
      wallX(A.x1, A.z0, bodyZ1, y, h, P.plasterWall);
      for (let u = 1; u < 8; u++) wallX(A.x0 + u * unitW, A.z0, bodyZ1, y, h, P.plasterWall, [], 0.2);
    }
    // Corridor railings with gaps at the stair landings.
    railZ(A.z1, A.x0, 26.8, fl[1]);
    railZ(A.z1, 28.4, 61.6, fl[1]);
    railZ(A.z1, 63.2, A.x1, fl[1]);
    railZ(A.z1, 20.4, 69.6, fl[2]);
    railX(18.8, bodyZ1, A.z1, fl[2]);
    railX(71.2, bodyZ1, A.z1, fl[2]);
    // East open stairs (two flights along the front) and west covered stairs.
    const sz0 = A.z1;
    const sz1 = A.z1 + 1.6;
    addRamp(55.2, 61.6, sz0, sz1, 0, fl[1], 'x', P.occluderConcrete, P.lineSlate, -0.5);
    box(61.6, 63.2, fl[1] - SLAB_T, fl[1], sz0, sz1, P.occluderConcrete, { walk: true });
    addRamp(63.2, 69.6, sz0, sz1, fl[1], fl[2], 'x', P.occluderConcrete, P.lineSlate, fl[1] - 0.5);
    box(69.6, 71.2, fl[2] - SLAB_T, fl[2], sz0, sz1, P.occluderConcrete, { walk: true });
    box(55.2, 71.2, 0, fl[2] + 1.1, sz1, sz1 + 0.15, P.occluderMetal);
    box(55.2, 61.6, 0, fl[1] + 1.1, sz0 - 0.08, sz0 + 0.02, P.occluderMetal);
    addRamp(28.4, 34.8, sz0, sz1, fl[1], 0, 'x', P.occluderConcrete, P.lineSlate, -0.5);
    box(26.8, 28.4, fl[1] - SLAB_T, fl[1], sz0, sz1, P.occluderConcrete, { walk: true });
    addRamp(20.4, 26.8, sz0, sz1, fl[2], fl[1], 'x', P.occluderConcrete, P.lineSlate, fl[1] - 0.5);
    box(18.8, 20.4, fl[2] - SLAB_T, fl[2], sz0, sz1, P.occluderConcrete, { walk: true });
    box(18.8, 34.8, 0, fl[2] + 2.6, sz1, sz1 + 0.15, P.plasterWall);
    box(28.4, 34.8, 0, fl[1] + 1.1, sz0 - 0.08, sz0 + 0.02, P.occluderMetal);
    box(18.8, 34.8, fl[2] + 2.6, fl[2] + 2.8, sz0, sz1 + 0.15, P.occluderConcrete);
    waypoints.push(new THREE.Vector3(36, 0, -20), new THREE.Vector3(45, fl[1], -25), new THREE.Vector3(26, fl[2], -31), new THREE.Vector3(56, fl[2], -25), new THREE.Vector3(45, 0, -45));
    // Courtyard shops (single storey).
    for (const s of METRO_SHOPS) {
      const h = 3.6;
      box(s.x0, s.x1, 0, 0.02, s.z0, s.z1, P.officeFloor, { collide: false, shadow: false });
      const mx = (s.x0 + s.x1) / 2;
      wallZ(s.z1, s.x0, s.x1, 0, h, P.plasterWall, [door(mx - 2.2, mx - 0.8), { a: mx + 0.6, b: mx + 3.4, lo: WIN_LO, hi: WIN_HI }]);
      wallZ(s.z0, s.x0, s.x1, 0, h, P.plasterWall, [door(mx + 1.5, mx + 2.7)]);
      wallX(s.x0, s.z0, s.z1, 0, h, P.plasterWall, [{ a: s.z0 + 2.5, b: s.z0 + 4, lo: WIN_LO, hi: WIN_HI }]);
      wallX(s.x1, s.z0, s.z1, 0, h, P.plasterWall, [{ a: s.z0 + 2.5, b: s.z0 + 4, lo: WIN_LO, hi: WIN_HI }]);
      box(s.x0 - 0.3, s.x1 + 0.3, h, h + 0.3, s.z0 - 0.3, s.z1 + 0.3, P.occluderConcrete);
    }
    supplyPoints.push({ id: 'sup-metro-courtyard', x: 45, y: 0, z: -44 });
  }

  // ───────────────────────── Southwest parking garage (3 levels + roof) ─────────────────────────
  const PK = METRO_PARKING;
  {
    const lv = PK.levels;
    const laneA: [number, number] = [-65.8, -62.2];
    const laneB: [number, number] = [-61.8, -58.2];
    const landZ: [number, number, number, number] = [19.2, 22.2, 43.8, 46.8];
    const run: [number, number] = [22.2, 43.8];
    for (let i = 0; i < lv.length - 1; i++) {
      const lane = i % 2 === 0 ? laneA : laneB;
      const up = i % 2 === 0;
      addRamp(lane[0], lane[1], run[0], run[1], up ? lv[i] : lv[i + 1], up ? lv[i + 1] : lv[i], 'z', P.occluderConcrete, P.lineSlate, lv[i] - 0.6);
    }
    box(-62.2, -61.8, 0, lv[3] + 1.1, run[0], run[1], P.occluderConcrete);
    const coreNE = stairCoreZ(PK.x1 - 4.4, PK.z0, 'west', lv, 7.2);
    const coreSE = stairCoreZ(PK.x1 - 4.4, PK.z1 - 11.0, 'west', lv, 7.2);
    const deck: Rect = { x0: -58.2, x1: PK.x1, z0: PK.z0, z1: PK.z1 };
    for (let k = 1; k < lv.length; k++) {
      const atPlusZ = (k - 1) % 2 === 0;
      slab(deck, lv[k], P.occluderConcrete, [coreNE, coreSE]);
      // Landing across both ramp lanes at the end the flight arrives.
      box(laneA[0], laneB[1], lv[k] - SLAB_T, lv[k], atPlusZ ? landZ[2] : landZ[0], atPlusZ ? landZ[3] : landZ[1], P.occluderConcrete, { walk: true });
      // Edge between deck and ramps: railing except at that landing.
      const [l0, l1] = atPlusZ ? [landZ[2], landZ[3]] : [landZ[0], landZ[1]];
      railX(-58.1, PK.z0, l0, lv[k], P.occluderConcrete);
      railX(-58.1, l1, PK.z1, lv[k], P.occluderConcrete);
      // Outer parapets (skybridge gap on level 3, landing gap toward the ramps handled above).
      const y = lv[k];
      if (k === 2) {
        box(-66, METRO_SKYBRIDGE.x0, y, y + 1.1, PK.z0 - 0.15, PK.z0 + 0.15, P.occluderConcrete);
        box(METRO_SKYBRIDGE.x1, coreNE.x0, y, y + 1.1, PK.z0 - 0.15, PK.z0 + 0.15, P.occluderConcrete);
      } else {
        box(-66, coreNE.x0, y, y + 1.1, PK.z0 - 0.15, PK.z0 + 0.15, P.occluderConcrete);
      }
      box(-66, coreSE.x0, y, y + 1.1, PK.z1 - 0.15, PK.z1 + 0.15, P.occluderConcrete);
      box(-66.15, -65.85, y, y + 1.1, PK.z0, PK.z1, P.occluderConcrete);
      box(PK.x1 - 0.15, PK.x1 + 0.15, y, y + 1.1, coreNE.z1, coreSE.z0, P.occluderConcrete);
    }
    // Ground floor: low perimeter wall with car and pedestrian openings.
    wallZ(PK.z0, -66, coreNE.x0, 0, 1.0, P.occluderConcrete, [door(-56, -48, 1.0)]);
    wallZ(PK.z1, -66, coreSE.x0, 0, 1.0, P.occluderConcrete, [door(-50, -42, 1.0)]);
    wallX(-66, PK.z0, PK.z1, 0, 1.0, P.occluderConcrete);
    wallX(PK.x1, coreNE.z1, coreSE.z0, 0, 1.0, P.occluderConcrete, [door(33, 35, 1.0)]);
    for (const px of [-54, -46, -38, -30]) {
      for (const pz of [27, 41]) box(px - 0.35, px + 0.35, 0, lv[3], pz - 0.35, pz + 0.35, P.occluderConcrete);
    }
    // Parked cars on every level; vans and stair housings on the roof.
    const parked = (y: number, list: Array<[number, number]>, mat: THREE.Material) => {
      for (const [cx, cz] of list) box(cx - 0.95, cx + 0.95, y, y + 1.5, cz - 2.2, cz + 2.2, mat);
    };
    parked(0, [[-52, 23.5], [-41, 23.5], [-34, 44.5], [-50, 34]], P.containerNavy);
    parked(lv[1], [[-55, 23.5], [-44, 34], [-31, 44.5], [-36, 23.5]], P.containerRust);
    parked(lv[2], [[-50, 44.5], [-42, 34], [-32, 27]], P.containerOlive);
    box(-50, -47.6, lv[3], lv[3] + 2.4, 30, 35.5, P.containerNavy);
    box(-36, -33.6, lv[3], lv[3] + 2.4, 38, 43.5, P.containerNavy);
    // Skybridge from level 3 to the expressway.
    const SB = METRO_SKYBRIDGE;
    box(SB.x0, SB.x1, lv[2] - SLAB_T, lv[2], SB.z0, SB.z1, P.occluderMetal, { walk: true, minSupportY: lv[2] - 0.8 });
    railX(SB.x0, SB.z0, SB.z1, lv[2]);
    railX(SB.x1, SB.z0, SB.z1, lv[2]);
    supplyPoints.push({ id: 'sup-metro-parking', x: -46, y: lv[1], z: 45.5 });
    waypoints.push(
      new THREE.Vector3(-44, 0, 34),
      new THREE.Vector3(-40, lv[1], 34),
      new THREE.Vector3(-40, lv[2], 22),
      new THREE.Vector3(-44, lv[3], 40)
    );
  }

  // ───────────────────────── Southeast arcade (2 floors + roof terrace) ─────────────────────────
  const AR = METRO_ARCADE;
  {
    const fl = AR.floors;
    const core = stairCoreZ(AR.x0 + WALL_T, 44, 'east', [fl[0], fl[1], AR.roof], 8.0);
    box(AR.x0, AR.x1, 0, 0.02, AR.z0, AR.z1, P.officeFloor, { collide: false, shadow: false });
    slab({ x0: AR.x0, x1: AR.x1, z0: AR.z0, z1: AR.z1 }, fl[1], P.officeFloor, [core]);
    slab({ x0: AR.x0, x1: AR.x1, z0: AR.z0, z1: AR.z1 }, AR.roof, P.occluderConcrete, [core]);
    const pass: [number, number] = [AR.passage.z0, AR.passage.z1];
    for (let k = 0; k < fl.length; k++) {
      const y = fl[k];
      const h = (k + 1 < fl.length ? fl[k + 1] : AR.roof) - y;
      const west = windowRow(AR.z0, AR.z1, 4, 2.0, k === 0 ? [pass, [core.z0, core.z1]] : [[core.z0, core.z1]]);
      if (k === 0) west.push(door(pass[0], pass[1], 3.0));
      wallX(AR.x0, AR.z0, AR.z1, y, h, P.plasterWall, west);
      const east = windowRow(AR.z0, AR.z1, 4, 2.0, k === 0 ? [pass] : [[38, 39.6]]);
      if (k === 0) east.push(door(pass[0], pass[1], 3.0));
      if (k === 1) east.push(door(38.1, 39.5));
      wallX(AR.x1, AR.z0, AR.z1, y, h, P.plasterWall, east);
      wallZ(AR.z0, AR.x0, AR.x1, y, h, P.plasterWall, k === 0 ? [door(17, 21, 2.6)] : windowRow(AR.x0, AR.x1, 4, 1.6));
      wallZ(AR.z1, AR.x0, AR.x1, y, h, P.plasterWall, k === 0 ? [door(17, 21, 2.6)] : windowRow(AR.x0, AR.x1, 4, 1.6));
    }
    // Shop partitions on the ground floor along the passage.
    box(AR.x0 + 4.7, AR.x1, 0, fl[1], 29.9, 30.1, P.officePartition);
    box(AR.x0 + 4.7, AR.x1, 0, fl[1], 49.9, 50.1, P.officePartition);
    // Roof parapets with the gap where the outside stair arrives.
    const ry = AR.roof;
    box(AR.x0, AR.x1, ry, ry + 1.1, AR.z0, AR.z0 + 0.2, P.occluderConcrete);
    box(AR.x0, AR.x1, ry, ry + 1.1, AR.z1 - 0.2, AR.z1, P.occluderConcrete);
    box(AR.x0, AR.x0 + 0.2, ry, ry + 1.1, AR.z0, AR.z1, P.occluderConcrete);
    box(AR.x1 - 0.2, AR.x1, ry, ry + 1.1, AR.z0, 47.6, P.occluderConcrete);
    box(AR.x1 - 0.2, AR.x1, ry, ry + 1.1, 49.2, AR.z1, P.occluderConcrete);
    // Outside stair on the park side: ground → 2F door → roof.
    const sx0 = AR.x1;
    const sx1 = AR.x1 + 1.8;
    addRamp(sx0, sx1, 30, 38, 0, fl[1], 'z', P.occluderConcrete, P.lineSlate, -0.5);
    box(sx0, sx1, fl[1] - SLAB_T, fl[1], 38, 39.6, P.occluderConcrete, { walk: true });
    addRamp(sx0, sx1, 39.6, 47.6, fl[1], AR.roof, 'z', P.occluderConcrete, P.lineSlate, fl[1] - 0.5);
    box(sx0, sx1, AR.roof - SLAB_T, AR.roof, 47.6, 49.2, P.occluderConcrete, { walk: true });
    box(sx1, sx1 + 0.15, 0, AR.roof + 1.1, 30, 49.2, P.occluderMetal);
    box(sx0, sx1 + 0.15, 0, AR.roof + 1.1, 49.2, 49.35, P.occluderMetal);
    supplyPoints.push({ id: 'sup-metro-arcade', x: 22, y: 0, z: 26 });
    waypoints.push(new THREE.Vector3(19, 0, 40), new THREE.Vector3(21, fl[1], 30), new THREE.Vector3(20, AR.roof, 36));
  }

  // ───────────────────────── Central park ─────────────────────────
  const PR = METRO_PARK;
  {
    // Perimeter fence (1.0m) with six gates.
    const fenceZ = (z: number, gaps: Array<[number, number]>) => {
      let cur = PR.x0;
      for (const [g0, g1] of gaps) {
        box(cur, g0, 0, 1.0, z - 0.08, z + 0.08, P.occluderMetal);
        cur = g1;
      }
      box(cur, PR.x1, 0, 1.0, z - 0.08, z + 0.08, P.occluderMetal);
    };
    const fenceX = (x: number, gaps: Array<[number, number]>) => {
      let cur = PR.z0;
      for (const [g0, g1] of gaps) {
        box(x - 0.08, x + 0.08, 0, 1.0, cur, g0, P.occluderMetal);
        cur = g1;
      }
      box(x - 0.08, x + 0.08, 0, 1.0, cur, PR.z1, P.occluderMetal);
    };
    fenceZ(PR.z0, [[58, 62], [84, 88]]);
    fenceZ(PR.z1, [[58, 62]]);
    fenceX(PR.x0, [[38, 42], [62, 66]]);
    fenceX(PR.x1, [[28, 34]]);
    // Stone walls (stop bullets, crouch cover).
    const stone = (x0: number, x1: number, z0: number, z1: number) => box(x0, x1, 0, 0.9, z0, z1, P.stoneBlock);
    stone(34, 46, 55.75, 56.25);
    stone(55.75, 56.25, 58, 68);
    stone(78, 90, 63.75, 64.25);
    stone(83.75, 84.25, 72, 84);
    stone(66, 74, 39.75, 40.25);
    // Gazebo.
    const g = METRO_GAZEBO;
    const gh = g.size / 2;
    for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as Array<[number, number]>) {
      const cx = g.x + px * (gh - 0.15);
      const cz = g.z + pz * (gh - 0.15);
      box(cx - 0.15, cx + 0.15, 0, 2.9, cz - 0.15, cz + 0.15, P.timberWood);
    }
    box(g.x - gh - 0.4, g.x + gh + 0.4, 2.9, 3.2, g.z - gh - 0.4, g.z + gh + 0.4, P.tileRoof);
    box(g.x - 1.6, g.x + 1.6, 0, 0.45, g.z - 0.35, g.z + 0.35, P.timberWood);
    // Playground and benches.
    box(86, 89, 0, 2.2, 84, 87, P.occluderMetal);
    box(79, 80.2, 0, 1.6, 88, 92, P.containerHazard);
    for (const [bx, bz] of [[40, 48], [62, 28], [72, 58], [52, 84], [90, 44]] as Array<[number, number]>) {
      box(bx - 0.9, bx + 0.9, 0, 0.45, bz - 0.3, bz + 0.3, P.timberWood);
    }
    // Park office and toilet (small single-storey buildings).
    const smallHouse = (r: Rect, doors: Array<{ side: 'n' | 's' | 'e' | 'w'; a: number; b: number }>) => {
      const h = 3.2;
      box(r.x0, r.x1, 0, 0.02, r.z0, r.z1, P.officeFloor, { collide: false, shadow: false });
      const pick = (side: 'n' | 's' | 'e' | 'w', win: Opening[]) => [...win, ...doors.filter((d) => d.side === side).map((d) => door(d.a, d.b))];
      wallZ(r.z0, r.x0, r.x1, 0, h, P.plasterWall, pick('n', windowRow(r.x0, r.x1, 4, 1.4, doors.filter((d) => d.side === 'n').map((d) => [d.a, d.b] as [number, number]))));
      wallZ(r.z1, r.x0, r.x1, 0, h, P.plasterWall, pick('s', windowRow(r.x0, r.x1, 4, 1.4, doors.filter((d) => d.side === 's').map((d) => [d.a, d.b] as [number, number]))));
      wallX(r.x0, r.z0, r.z1, 0, h, P.plasterWall, pick('w', []));
      wallX(r.x1, r.z0, r.z1, 0, h, P.plasterWall, pick('e', []));
      box(r.x0 - 0.3, r.x1 + 0.3, h, h + 0.3, r.z0 - 0.3, r.z1 + 0.3, P.occluderConcrete);
    };
    const po = METRO_PARK_OFFICE;
    smallHouse(po, [{ side: 'n', a: 40, b: 41.4 }, { side: 's', a: 46, b: 47.4 }]);
    const tl = METRO_TOILET;
    smallHouse(tl, [{ side: 's', a: 37, b: 38.2 }, { side: 's', a: 41.8, b: 43 }]);
    box(39.9, 40.1, 0, 3.2, tl.z0, tl.z1, P.plasterWall);
    supplyPoints.push({ id: 'sup-metro-park', x: 44, y: 0, z: 33 });
    waypoints.push(
      new THREE.Vector3(METRO_MOUND.x, METRO_MOUND.h, METRO_MOUND.z),
      new THREE.Vector3(g.x, 0, g.z),
      new THREE.Vector3(66, 0, 60),
      new THREE.Vector3(88, 0, 80),
      new THREE.Vector3(44, 0, 40),
      new THREE.Vector3(40, 0, 76),
      new THREE.Vector3(80, 0, 30)
    );
  }

  // ───────────────────────── Footbridge, east emergency stairs ─────────────────────────
  {
    const F = METRO_FOOTBRIDGE;
    box(F.x0, F.x1, F.deck - 0.3, F.deck, F.z0, F.z1, P.occluderMetal, { walk: true, minSupportY: F.deck - 0.8 });
    addRamp(-18, F.x0, F.z0, F.z1, 0, F.deck, 'x', P.occluderConcrete, P.lineSlate, -0.5);
    addRamp(F.x1, 18, F.z0, F.z1, F.deck, 0, 'x', P.occluderConcrete, P.lineSlate, -0.5);
    for (const z of [F.z0, F.z1]) {
      box(F.x0, F.x1, F.deck, F.deck + 1.1, z - 0.08, z + 0.08, P.occluderMetal);
      box(-18, F.x0, 0, F.deck + 1.1, z - 0.08, z + 0.08, P.occluderMetal);
      box(F.x1, 18, 0, F.deck + 1.1, z - 0.08, z + 0.08, P.occluderMetal);
    }
    for (const px of [-6, 6]) box(px - 0.3, px + 0.3, 0, F.deck - 0.3, 71.7, 72.3, P.occluderConcrete);

    const E = METRO_EAST_STAIRS;
    addRamp(E.x0, E.x1, E.z0, E.z1, H.top, 0, 'x', P.occluderConcrete, P.lineSlate, -0.5);
    box(E.x0 - 1.6, E.x0, H.top - SLAB_T, H.top, H.z1, E.z1, P.occluderConcrete, { walk: true });
    box(E.x0 - 1.6, E.x1, 0, H.top + 1.1, E.z1, E.z1 + 0.15, P.occluderMetal);
    waypoints.push(new THREE.Vector3(0, F.deck, 72));
  }

  // ───────────────────────── Facade-only towers and the north skyline ─────────────────────────
  {
    const glass = [P.occluderDark, P.occluderConcrete, P.occluderInterior];
    METRO_FACADES.forEach((f, i) => {
      box(f.x0, f.x1, 0, f.h, f.z0, f.z1, glass[i % glass.length]);
      // Ground floor shutters / lobby band and a stepped crown on the tall ones.
      box(f.x0 - 0.15, f.x1 + 0.15, 0, 4.2, f.z0 - 0.15, f.z1 + 0.15, P.occluderMetal);
      if (f.h >= 80) {
        const cw = (f.x1 - f.x0) * 0.6;
        const cd = (f.z1 - f.z0) * 0.6;
        const cx = (f.x0 + f.x1) / 2;
        const cz = (f.z0 + f.z1) / 2;
        box(cx - cw / 2, cx + cw / 2, f.h, f.h + 12, cz - cd / 2, cz + cd / 2, P.occluderDark);
      }
      // Plaza planters at the foot of the towers.
      if (f.h >= 80) {
        box(f.x0 - 5, f.x0 - 3, 0, 0.6, f.z0 + 3, f.z1 - 3, P.stoneBlock);
        box(f.x1 + 3, f.x1 + 5, 0, 0.6, f.z0 + 3, f.z1 - 3, P.stoneBlock);
      }
    });
    for (const s of METRO_SKYLINE) box(s.x0, s.x1, 0, s.h, s.z0, s.z1, P.occluderConcrete);
  }

  // ───────────────────────── Street trees and park trees ─────────────────────────
  {
    // Three-plane star card with up-leaning normals so every plane is lit alike.
    const g = new THREE.BufferGeometry();
    const w = 4.8;
    const h = 7.0;
    const hw = w / 2;
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    [0, Math.PI / 3, (Math.PI * 2) / 3].forEach((a, k) => {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, hw * ca, h, hw * sa, -hw * ca, h, -hw * sa);
      for (let v = 0; v < 4; v++) nrm.push(-sa * 0.35, 0.94, ca * 0.35);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      const b0 = k * 4;
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    trackGeo(g);
    const trees: Array<{ x: number; z: number; s: number }> = metroStreetTrees().map((t, i) => ({ ...t, s: 0.9 + ((i * 37) % 10) / 40 }));
    const parkTrees: Array<[number, number]> = [
      [47, 43], [53, 44], [50, 50], [34, 24], [34, 92], [92, 24], [92, 92], [60, 92], [76, 22],
      [32, 50], [32, 68], [94, 60], [70, 84], [86, 36], [58, 76], [74, 48],
    ];
    for (const [x, z] of parkTrees) trees.push({ x, z, s: 1.0 + ((x + z) % 7) / 20 });
    const inst = new THREE.InstancedMesh(g, P.foliageBroadleaf, trees.length);
    inst.castShadow = true;
    inst.receiveShadow = false; // cards would shade each other in halves
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    trees.forEach((t, i) => {
      const gy = metroGroundHeight(t.x, t.z);
      dummy.position.set(t.x, gy - 0.1, t.z);
      dummy.rotation.set(0, (i * 1.7) % Math.PI, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const k = 0.85 + ((i * 13) % 10) / 40;
      col.setRGB(k, k, k);
      inst.setColorAt(i, col);
      // Trunk stops bullets; the crown only blocks sight.
      colliders.push({ minX: t.x - 0.2, maxX: t.x + 0.2, minY: gy, maxY: gy + 3.0 * t.s, minZ: t.z - 0.2, maxZ: t.z + 0.2 });
      const cr = 2.1 * t.s;
      sightOccluders.push({ minX: t.x - cr, maxX: t.x + cr, minY: gy + 2.5 * t.s, maxY: gy + 6.6 * t.s, minZ: t.z - cr, maxZ: t.z + cr });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);

    // Hedges in the park: sight blockers 1.4m high (bullets pass).
    const hedge = (x0: number, x1: number, z0: number, z1: number) => {
      box(x0, x1, 0, 1.4, z0, z1, P.foliageScrub, { collide: false });
      sightOccluders.push({ minX: x0, maxX: x1, minY: 0, maxY: 1.4, minZ: z0, maxZ: z1 });
    };
    hedge(60, 72, 29.4, 30.6);
    hedge(87.4, 88.6, 22, 34);
    hedge(46, 58, 89.4, 90.6);
    hedge(29.6, 30.8, 70, 80);
  }

  // ───────────────────────── Streets: a few parked cars and kiosks at ground level ─────────────────────────
  {
    const car = (x0: number, x1: number, z0: number, z1: number, mat: THREE.Material) => box(x0, x1, 0, 1.5, z0, z1, mat);
    car(-90, -85.6, -5.6, -3.7, P.containerNavy);
    car(-63, -58.6, 3.8, 5.7, P.containerRust);
    car(-34, -29.6, -6.0, -4.1, P.containerOlive);
    car(30, 34.4, 4.0, 5.9, P.containerNavy);
    car(84, 88.4, 3.6, 5.5, P.containerOlive);
    car(-6, -4.1, -60, -55.6, P.containerNavy);
    car(-6, -4.1, 84, 88.4, P.containerOlive);
    box(-12.5, -10.5, 0, 2.5, 26, 28, P.occluderInterior); // kiosk
    box(10.5, 12.5, 0, 2.5, -40, -38, P.occluderInterior);
    box(-3, 3, 0, 2.6, -16.5, -15.5, P.occluderMetal); // bus stop
    // Break up the long street sightlines (target: no clear ground-level run past ~80m).
    // Construction hoardings (2.4m) closing part of the road, buses and trucks (3.0m), kiosks.
    const hoard = (x0: number, x1: number, z0: number, z1: number) => box(x0, x1, 0, 2.4, z0, z1, P.containerHazard);
    const truck = (x0: number, x1: number, z0: number, z1: number, mat: THREE.Material) => box(x0, x1, 0, 3.0, z0, z1, mat);
    // Avenue, north of the expressway.
    hoard(-60, -54, -12, -7.4);
    truck(18, 26, -9.0, -6.4, P.containerRust); // bus
    box(19, 25, 0, 2.6, -12, -9.0, P.occluderMetal); // bus shelter
    box(75, 78, 0, 2.8, -12, -9.6, P.occluderInterior); // police box
    truck(72, 80, -9.6, -7.2, P.containerOlive);
    // Avenue, south of the expressway (the east emergency stairs close x 56–72).
    truck(-48, -40, 7.4, 9.8, P.containerNavy);
    hoard(-48, -40, 9.8, 12);
    truck(30, 38, 7.4, 9.8, P.containerOlive);
    box(30, 38, 0, 2.6, 9.8, 12, P.occluderMetal); // bus shelter
    hoard(55, 61, 9.2, 12);
    // N–S street: half-road roadworks, alternating sides.
    hoard(-11, 0, -50, -44);
    hoard(-11, 0, 28, 32);
    hoard(-11, 0, 44, 50);
    hoard(0, 11, -62, -56);
    hoard(0, 11, -30, -26);
    hoard(0, 11, 50, 55);
    waypoints.push(
      new THREE.Vector3(-80, 0, -14),
      new THREE.Vector3(-30, 0, 12),
      new THREE.Vector3(30, 0, -12),
      new THREE.Vector3(80, 0, 12),
      new THREE.Vector3(-12, 0, -80),
      new THREE.Vector3(12, 0, 60),
      new THREE.Vector3(-80, 0, 56),
      new THREE.Vector3(-56, 0, -80),
      new THREE.Vector3(60, 0, -80),
      new THREE.Vector3(80, 0, -40)
    );
  }

  kit.flush();

  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return {
    playerSpawnDefault: V(-82, 0, -28),
    playerYawDefault: -Math.PI / 2,
    allyFlagPos: V(-42, 0, -42),
    enemyFlagPos: V(19, 0, 46),
    allyBotSpawns: [V(-74, 0, -18), V(-84, 0, 24), V(-50, 0, -80), V(-56, 0, 84)],
    enemyBotSpawns: [V(82, 0, 30), V(84, 0, -24), V(60, 0, -80), V(60, 0, 70)],
    domZones: [
      { id: 'A', label: tx('南西駐車場 3層', 'SW parking garage L3'), pos: V(-44, METRO_PARKING.levels[2], 34), radius: 8 },
      { id: 'B', label: tx('中央交差点', 'Central crossing'), pos: V(0, 0, 0), radius: 8 },
      { id: 'C', label: tx('北東集合住宅 中庭', 'NE apartments courtyard'), pos: V(45, 0, -45), radius: 8 },
    ],
    extractStartPos: V(-82, 0, -28),
    extractIntelPositions: [V(-42, METRO_OFFICE.floors[3], -42), V(0, S.floor, 19), V(44, 0, 33)],
    extractHelipadPos: V(66, 0, 52),
    defenseCorePos: V(0, S.floor, -12),
    foxhuntStartPos: V(-42, METRO_OFFICE.floors[3], -42),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: V(90, 0, 90),
    orbitTarget: V(0, 10, 0),
  };
}
