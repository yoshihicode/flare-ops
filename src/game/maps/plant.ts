/**
 * 化学プラント (plant): tank farm, pipe racks with a catwalk, a 15 m distillation scaffold, LPG
 * spheres, a control building, a drainage channel and a truck yard with a warehouse.
 * Layout numbers: plantLayout.ts. Built from the shared pieces in buildKit.ts.
 */
import * as THREE from 'three';
import { createTerrainMaterial } from '../materials';
import type { Rect } from '../metropolisLayout';
import { WALL_T, createBuildKit, windowRow } from './buildKit';
import type { VillageBuildContext } from './village';
import type { MetroAnchors } from './metropolis';
import {
  PLANT_BUND,
  PLANT_CHANNEL,
  PLANT_CHANNEL_BRIDGES,
  PLANT_COLUMN2,
  PLANT_CONTROL,
  PLANT_FENCE_H,
  PLANT_FLARE,
  PLANT_GANTRY,
  PLANT_GATEHOUSE,
  PLANT_HALF,
  PLANT_RACK,
  PLANT_RACK2,
  PLANT_SPHERES,
  PLANT_TANKS,
  PLANT_TOWER,
  PLANT_WAREHOUSE,
  PLANT_WORKSHOP,
  plantGroundHeight,
} from '../plantLayout';
import { tx } from '../../i18n';

export type PlantBuildContext = VillageBuildContext;

export function buildPlant(ctx: PlantBuildContext): MetroAnchors {
  const { palette, group, colliders, sightOccluders, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  const P = palette;
  const kit = createBuildKit(ctx);
  const { box, slab, wallX, wallZ, door, railX, railZ, stairCoreZ } = kit;
  const gy = plantGroundHeight;
  const std = (color: number, metalness = 0.3, roughness = 0.6) => {
    const m = new THREE.MeshStandardMaterial({ color, metalness, roughness });
    ctx.disposableMats.push(m);
    return m;
  };
  const M = {
    tank: std(0xcfcdc4, 0.35, 0.5),
    tankDark: std(0x9a9890, 0.35, 0.55),
    steel: std(0x3d4f63, 0.4, 0.55), // painted structural steel
    yellow: std(0xc9a227, 0.25, 0.6), // handrails, ladders
    grating: std(0x5a5e60, 0.45, 0.7),
    pipeGrey: std(0x8a8f94, 0.45, 0.45),
    pipeYellow: std(0xb8902c, 0.35, 0.5),
    pipeRed: std(0x8f2f25, 0.3, 0.55),
    pipeGreen: std(0x4b6b45, 0.3, 0.55),
    insul: std(0xb7b9b5, 0.6, 0.35), // aluminium-clad insulation
    flame: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
    tyre: std(0x26282a, 0.05, 0.9),
  };
  ctx.disposableMats.push(M.flame);
  const pipeMats = [M.pipeGrey, M.pipeYellow, M.insul, M.pipeGreen, M.pipeRed];
  const stairMats = { wall: P.occluderMetal, floor: M.grating, step: M.grating, cap: M.steel };

  // ───────────────────────── Geometry helpers ─────────────────────────
  /** Upright cylinder mesh (no collider). */
  const cylY = (x: number, z: number, r: number, y0: number, y1: number, mat: THREE.Material, segs = 18) => {
    const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r, r, y1 - y0, segs)), mat);
    m.position.set(x, (y0 + y1) / 2, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  /** Octagon-ish collider for a round object (three overlapping boxes). */
  const roundCollider = (x: number, z: number, r: number, y0: number, y1: number) => {
    const a = r * 0.92;
    const b = r * 0.38;
    const c = r * 0.7;
    colliders.push(
      { minX: x - a, maxX: x + a, minY: y0, maxY: y1, minZ: z - b, maxZ: z + b },
      { minX: x - b, maxX: x + b, minY: y0, maxY: y1, minZ: z - a, maxZ: z + a },
      { minX: x - c, maxX: x + c, minY: y0, maxY: y1, minZ: z - c, maxZ: z + c }
    );
  };
  /** Horizontal pipe along x (or z) with a box collider. */
  const pipe = (axis: 'x' | 'z', a0: number, a1: number, y: number, c: number, r: number, mat: THREE.Material, collide = true) => {
    const len = a1 - a0;
    const m = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(r, r, len, 10)), mat);
    if (axis === 'x') {
      m.rotation.z = Math.PI / 2;
      m.position.set((a0 + a1) / 2, y, c);
    } else {
      m.rotation.x = Math.PI / 2;
      m.position.set(c, y, (a0 + a1) / 2);
    }
    m.castShadow = r > 0.2;
    group.add(m);
    if (collide) {
      colliders.push(
        axis === 'x'
          ? { minX: a0, maxX: a1, minY: y - r, maxY: y + r, minZ: c - r, maxZ: c + r }
          : { minX: c - r, maxX: c + r, minY: y - r, maxY: y + r, minZ: a0, maxZ: a1 }
      );
    }
  };
  /** Ground-level pipe run on sleepers, low enough to step over (top 0.7 m) and crouch behind. */
  const sleeperRun = (axis: 'x' | 'z', a0: number, a1: number, c: number, n: number) => {
    const rs = [0.22, 0.16, 0.26, 0.18];
    for (let k = 0; k < n; k++) pipe(axis, a0, a1, 0.25 + rs[k % 4], c + (k - (n - 1) / 2) * 0.62, rs[k % 4], pipeMats[k % pipeMats.length]);
    for (let s = a0 + 1; s < a1; s += 5) {
      if (axis === 'x') box(s - 0.15, s + 0.15, 0, 0.25, c - n * 0.35, c + n * 0.35, P.occluderConcrete);
      else box(c - n * 0.35, c + n * 0.35, 0, 0.25, s - 0.15, s + 0.15, P.occluderConcrete);
    }
  };
  /** A shipping container (2.6 m per stack level). */
  const container = (x0: number, z0: number, alongX: boolean, levels = 1, mat: THREE.Material = P.containerOlive) => {
    const L = 6.06;
    const W = 2.44;
    const x1 = x0 + (alongX ? L : W);
    const z1 = z0 + (alongX ? W : L);
    const mats = [P.containerOlive, P.containerRust, P.containerNavy];
    for (let k = 0; k < levels; k++) box(x0, x1, k * 2.6, (k + 1) * 2.6, z0, z1, k === 0 ? mat : mats[(k + Math.round(x0)) % 3]);
  };
  /** A tanker truck along x: cab at the +x end, round tank behind. */
  const tanker = (x0: number, zc: number, flip = false, tankMat: THREE.Material = M.tank) => {
    const cab = flip ? [x0, x0 + 2.4] : [x0 + 8.6, x0 + 11];
    const tk = flip ? [x0 + 2.6, x0 + 11] : [x0, x0 + 8.4];
    box(cab[0], cab[1], 1.0, 3.1, zc - 1.25, zc + 1.25, P.containerNavy);
    box(cab[0] + 0.1, cab[1] - 0.1, 0.55, 1.0, zc - 1.15, zc + 1.15, M.steel, { collide: false }); // cab base
    // ladder frame on the axles; wheels on the ground (the space under the frame still blocks like before)
    box(x0, x0 + 11, 0.85, 1.15, zc - 0.55, zc + 0.55, M.steel, { collide: false });
    colliders.push({ minX: x0, maxX: x0 + 11, minY: 0, maxY: 1.15, minZ: zc - 1.1, maxZ: zc + 1.1 });
    const wheelGeo = trackGeo(new THREE.CylinderGeometry(0.52, 0.52, 0.36, 14));
    const axles = flip ? [x0 + 1.2, x0 + 7.6, x0 + 9.0] : [x0 + 2.0, x0 + 3.4, x0 + 9.8];
    for (const ax of axles) {
      for (const sz of [-1, 1]) {
        const w = new THREE.Mesh(wheelGeo, M.tyre);
        w.rotation.x = Math.PI / 2;
        w.position.set(ax, 0.52, zc + sz * 0.92);
        group.add(w);
      }
    }
    // tank on two saddles, resting on the frame
    const len = tk[1] - tk[0];
    const t = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.15, 1.15, len, 18)), tankMat);
    t.rotation.z = Math.PI / 2;
    t.position.set((tk[0] + tk[1]) / 2, 2.3, zc);
    t.castShadow = true;
    group.add(t);
    for (const sx of [tk[0] + 1.0, tk[1] - 1.0]) box(sx - 0.25, sx + 0.25, 1.15, 1.6, zc - 0.85, zc + 0.85, M.steel, { collide: false });
    colliders.push({ minX: tk[0], maxX: tk[1], minY: 1.15, maxY: 3.45, minZ: zc - 1.15, maxZ: zc + 1.15 });
  };
  const drums = (x: number, z: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const dx = x + (i % 3) * 0.65;
      const dz = z + Math.floor(i / 3) * 0.65;
      cylY(dx, dz, 0.3, 0, 0.9, i % 2 ? P.containerHazard : M.pipeGreen, 8);
      colliders.push({ minX: dx - 0.3, maxX: dx + 0.3, minY: 0, maxY: 0.9, minZ: dz - 0.3, maxZ: dz + 0.3 });
    }
  };
  /** Small solid pump / valve shelter. */
  const shelter = (x0: number, x1: number, z0: number, z1: number, h = 3) => {
    box(x0, x1, 0, h, z0, z1, P.occluderMetal);
    box(x0 - 0.2, x1 + 0.2, h, h + 0.15, z0 - 0.2, z1 + 0.2, M.steel);
  };

  /** Handrail: posts, top and knee rails; collider only to knee height so shots pass over it. */
  const handrail = (axis: 'x' | 'z', c: number, a0: number, a1: number, y: number, h = 1.1) => {
    if (a1 - a0 < 0.05) return;
    const n = Math.max(1, Math.round((a1 - a0) / 1.6));
    const P0 = (a: number, b: number, y0: number, y1: number, t: number) =>
      axis === 'z' ? box(a, b, y0, y1, c - t, c + t, M.yellow, { collide: false, shadow: false }) : box(c - t, c + t, y0, y1, a, b, M.yellow, { collide: false, shadow: false });
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      P0(Math.max(a0, a - 0.03), Math.min(a1, a + 0.03), y, y + h, 0.03);
    }
    P0(a0, a1, y + h - 0.06, y + h, 0.035);
    P0(a0, a1, y + h * 0.5 - 0.03, y + h * 0.5 + 0.03, 0.025);
    P0(a0, a1, y, y + 0.1, 0.01);
    colliders.push(
      axis === 'z'
        ? { minX: a0, maxX: a1, minY: y, maxY: y + Math.min(h, 1.0), minZ: c - 0.05, maxZ: c + 0.05 }
        : { minX: c - 0.05, maxX: c + 0.05, minY: y, maxY: y + Math.min(h, 1.0), minZ: a0, maxZ: a1 }
    );
  };

  /**
   * Stepped steel side plates along a ramp (a0..a1 along its axis, c0..c1 across it, rising y0→y1),
   * so nobody steps onto it from the side: the nav grid would plan that where the ramp is low.
   */
  const rampStringers = (axis: 'x' | 'z', a0: number, a1: number, c0: number, c1: number, y0: number, y1: number) => {
    const segs = Math.max(2, Math.round(a1 - a0));
    for (let k = 0; k < segs; k++) {
      const sa = a0 + ((a1 - a0) * k) / segs;
      const sb = a0 + ((a1 - a0) * (k + 1)) / segs;
      const top = y0 + ((y1 - y0) * (k + 1)) / segs;
      for (const [p0, p1] of [[c0 - 0.1, c0], [c1, c1 + 0.1]]) {
        if (axis === 'x') box(sa, sb, 0, top, p0, p1, M.steel, { shadow: false });
        else box(p0, p1, 0, top, sa, sb, M.steel, { shadow: false });
      }
    }
  };

  // ───────────────────────── Terrain: concrete yard, drainage channel; distant plant units ─────────────────────────
  {
    const size = 240;
    const geo = trackGeo(new THREE.PlaneGeometry(size, size, size, size));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, gy(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mat = createTerrainMaterial(P, 'plant', 150, 800);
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

    // concrete edging along the channel banks
    const C = PLANT_CHANNEL;
    box(C.x0, C.x1, 0, 0.12, C.zc - C.bankHalf - 0.3, C.zc - C.bankHalf, P.occluderConcrete, { collide: false, shadow: false });
    box(C.x0, C.x1, 0, 0.12, C.zc + C.bankHalf, C.zc + C.bankHalf + 0.3, P.occluderConcrete, { collide: false, shadow: false });

    // Distant units of the same complex beyond the fence (visual only).
    const far: Array<[number, number, number, number, number]> = [
      [-180, -140, 30, 36, 60],
      [150, -170, 40, 28, 22],
      [200, 40, 24, 50, 26],
      [-210, 90, 60, 30, 18],
      [60, 200, 50, 24, 20],
      [-60, -220, 30, 30, 34],
    ];
    for (const [x, z, w, d, h] of far) {
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(w, h, d)), P.occluderMetal);
      m.position.set(x, h / 2, z);
      group.add(m);
    }
    for (const [x, z, r, h] of [[-170, -60, 9, 38], [180, -90, 6, 46], [-140, 170, 12, 16], [140, 150, 7, 52]] as Array<[number, number, number, number]>) {
      cylY(x, z, r, 0, h, M.tankDark, 16).castShadow = false;
    }
  }

  // ───────────────────────── Perimeter fence (posts, wires, barbed top; stops movement, not sight) ─────────────────────────
  {
    const H = PLANT_HALF;
    const lines: number[] = [];
    for (const [ax, az, bx, bz] of [[-H, -H, H, -H], [H, -H, H, H], [H, H, -H, H], [-H, H, -H, -H]] as Array<[number, number, number, number]>) {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.round(len / 3);
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n;
        const z = az + ((bz - az) * i) / n;
        box(x - 0.05, x + 0.05, 0, PLANT_FENCE_H + 0.3, z - 0.05, z + 0.05, P.occluderMetal, { collide: false, shadow: false });
      }
      for (const y of [0.4, 1.1, 1.8, PLANT_FENCE_H, PLANT_FENCE_H + 0.25]) lines.push(ax, y, az, bx, y, bz);
      box(Math.min(ax, bx) - 0.1, Math.max(ax, bx) + 0.1, 0, 0.3, Math.min(az, bz) - 0.1, Math.max(az, bz) + 0.1, P.occluderConcrete, { collide: false, shadow: false });
      colliders.push({ minX: Math.min(ax, bx) - 0.1, maxX: Math.max(ax, bx) + 0.1, minY: 0, maxY: 4, minZ: Math.min(az, bz) - 0.1, maxZ: Math.max(az, bz) + 0.1 });
    }
    const g = trackGeo(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
    const lm = new THREE.LineBasicMaterial({ color: 0x55585a });
    ctx.disposableMats.push(lm);
    group.add(new THREE.LineSegments(g, lm));
  }

  // ───────────────────────── Tank farm: six storage tanks in a bund ─────────────────────────
  {
    for (const t of PLANT_TANKS) {
      cylY(t.x, t.z, t.r, 0, t.h, M.tank, 28);
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(t.r + 0.1, 1.1, 28)), M.tankDark);
      roof.position.set(t.x, t.h + 0.55, t.z);
      roof.castShadow = true;
      group.add(roof);
      // concrete ring foundation, stiffener band, ladder cage on the south side
      cylY(t.x, t.z, t.r + 0.4, 0, 0.35, P.occluderConcrete, 28).castShadow = false;
      cylY(t.x, t.z, t.r + 0.06, t.h * 0.55, t.h * 0.55 + 0.25, M.tankDark, 28).castShadow = false;
      box(t.x - 0.4, t.x + 0.4, 0.3, t.h + 1, t.z + t.r, t.z + t.r + 0.6, M.yellow, { collide: false, shadow: false });
      roundCollider(t.x, t.z, t.r, 0, t.h + 1.1);
      sightOccluders.push({ minX: t.x - t.r, maxX: t.x + t.r, minY: 0, maxY: t.h + 1.1, minZ: t.z - t.r, maxZ: t.z + t.r });
    }
    // Bund: 1.2 m wall (too high to step over) with gaps; low 0.7 m dividers inside.
    const B = PLANT_BUND;
    const gap = 4;
    const splitAt = (a: number, b: number, gaps: number[]) => {
      const out: Array<[number, number]> = [];
      let cur = a;
      for (const gc of [...gaps].sort((p, q) => p - q)) {
        out.push([cur, gc - gap / 2]);
        cur = gc + gap / 2;
      }
      out.push([cur, b]);
      return out;
    };
    for (const [a, b] of splitAt(B.x0, B.x1, B.gapsX)) box(a, b, 0, B.h, B.z1 - 0.25, B.z1 + 0.25, P.occluderConcrete);
    for (const [a, b] of splitAt(B.x0, B.x1, [0])) box(a, b, 0, B.h, B.z0 - 0.25, B.z0 + 0.25, P.occluderConcrete);
    for (const [a, b] of splitAt(B.z0, B.z1, B.gapsZ)) {
      box(B.x0 - 0.25, B.x0 + 0.25, 0, B.h, a, b, P.occluderConcrete);
      box(B.x1 - 0.25, B.x1 + 0.25, 0, B.h, a, b, P.occluderConcrete);
    }
    // low dividers (cover, not passable) only in front of the tanks, with wide gaps between
    for (const x of [-30, 0, 30]) box(x - 8, x + 8, 0, 0.7, -62.25, -61.75, P.occluderConcrete);
    for (const x of [-15, 15]) {
      box(x - 0.25, x + 0.25, 0, 0.7, -80, -66, P.occluderConcrete);
      box(x - 0.25, x + 0.25, 0, 0.7, -58, -46, P.occluderConcrete);
    }
    // manifold pipes along the south of the farm, pump skids
    sleeperRun('x', -38, -24, -44.6, 3);
    sleeperRun('x', 24, 38, -44.6, 3);
    for (const x of [-22, 8, 22]) box(x, x + 2.4, 0, 1.4, -48, -46.4, M.steel);
    // fire-water tank and foam house in the NW, flare stack and knock-out drum in the NE
    cylY(-72, -74, 4, 0, 6.5, M.pipeRed, 20);
    roundCollider(-72, -74, 4, 0, 6.5);
    shelter(-70, -62, -64, -58, 3.2);
    {
      const F = PLANT_FLARE;
      cylY(F.x, F.z, 0.6, 0, F.h, M.steel, 10);
      cylY(F.x, F.z, 0.85, F.h, F.h + 1.2, M.tankDark, 10);
      const fl = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.9, 3.2, 8)), M.flame);
      fl.position.set(F.x, F.h + 2.8, F.z);
      group.add(fl);
      box(F.x - 1.6, F.x + 1.6, 0, 0.6, F.z - 1.6, F.z + 1.6, P.occluderConcrete);
      colliders.push({ minX: F.x - 0.6, maxX: F.x + 0.6, minY: 0, maxY: F.h, minZ: F.z - 0.6, maxZ: F.z + 0.6 });
      const gw: number[] = [];
      for (const [dx, dz] of [[14, 0], [-10, 10], [-10, -10]]) gw.push(F.x, F.h * 0.7, F.z, F.x + dx, 0.3, F.z + dz);
      const gg = trackGeo(new THREE.BufferGeometry());
      gg.setAttribute('position', new THREE.Float32BufferAttribute(gw, 3));
      group.add(new THREE.LineSegments(gg, new THREE.LineBasicMaterial({ color: 0x333333 })));
      pipe('x', 60, 70, 1.9, -70, 1.6, M.tank);
      box(61, 62, 0, 0.6, -71.4, -68.6, P.occluderConcrete);
      box(68, 69, 0, 0.6, -71.4, -68.6, P.occluderConcrete);
      pipe('x', 70, F.x, 0.5, -70, 0.25, M.pipeGrey);
    }
    shelter(54, 64, -60, -50, 3.6); // compressor shed
    // blockers in the lane north of the bund and in the tank farm (break the long east–west lines)
    shelter(-20, -16, -88.8, -84.25, 2.8);
    shelter(22, 26, -88.8, -84.25, 2.8);
    for (const x of [-15, 15]) {
      box(x - 1, x + 1, 0, 2.0, -84.1, -79.0, M.steel); // valve stations north of the tanks
      box(x - 1, x + 1, 0, 2.0, -65.2, -60.8, M.steel); // between the rows
    }
    box(-1.2, 1.2, 0, 2.2, -46.6, -43.6, M.steel); // valve house south of T5
    box(20, 22, 0, 2.2, -43.4, -42.25, M.steel);
    box(-22, -20, 0, 2.2, -43.4, -42.25, M.steel);
    for (const [a, b] of [[-44, -36], [36, 44]]) box(a, b, B.h, 2.4, B.z1 - 0.25, B.z1 + 0.25, P.occluderConcrete); // firewall sections
    // west yard: pipe laydown and a site office
    for (let k = 0; k < 3; k++) pipe('z', -82, -68, 0.4 + k * 0.5, -86, 0.25, M.pipeGrey);
    for (let k = 0; k < 4; k++) pipe('z', -82, -68, 0.3, -84.4 + k * 0.6, 0.28, M.pipeGrey);
    box(-66, -58, 0, 2.8, -48, -45, P.officeWall);
    supplyPoints.push({ id: 'sup-plant-tanks', x: 0, y: 0, z: -45 });
    waypoints.push(
      new THREE.Vector3(-15, 0, -62),
      new THREE.Vector3(15, 0, -62),
      new THREE.Vector3(-40, 0, -64),
      new THREE.Vector3(40, 0, -64),
      new THREE.Vector3(0, 0, -87),
      new THREE.Vector3(-40, 0, -87),
      new THREE.Vector3(40, 0, -87),
      new THREE.Vector3(-70, 0, -54),
      new THREE.Vector3(70, 0, -64),
      new THREE.Vector3(-15, 0, -46),
      new THREE.Vector3(15, 0, -46)
    );
  }

  // ───────────────────────── Main pipe rack with a catwalk on top ─────────────────────────
  {
    const R = PLANT_RACK;
    const zs = [R.z0 + 0.2, R.z1 - 0.2];
    for (let x = R.x0; x <= R.x1 + 0.01; x += R.bay) {
      for (const z of zs) box(x - 0.2, x + 0.2, 0, R.tier2, z - 0.2, z + 0.2, M.steel);
      box(x - 0.15, x + 0.15, R.tier1 - 0.3, R.tier1, R.z0, R.z1, M.steel, { collide: false });
      box(x - 0.15, x + 0.15, R.tier2 - 0.3, R.tier2 - 0.1, R.z0, R.z1, M.steel, { collide: false });
    }
    for (const z of zs) {
      box(R.x0, R.x1, R.tier1 - 0.3, R.tier1, z - 0.12, z + 0.12, M.steel, { collide: false });
      box(R.x0, R.x1, R.tier2 - 0.3, R.tier2 - 0.1, z - 0.12, z + 0.12, M.steel, { collide: false });
    }
    // tier 1: full width of pipes
    const t1 = [0.3, 0.22, 0.45, 0.18, 0.35, 0.25, 0.4];
    let z = R.z0 + 0.5;
    t1.forEach((r, k) => {
      pipe('x', R.x0 - 0.5, R.x1 + 0.5, R.tier1 + r, z + r, r, pipeMats[k % pipeMats.length]);
      z += 2 * r + 0.15;
    });
    // tier 2: pipes on the north part, catwalk on the south edge
    const t2 = [0.45, 0.3, 0.38];
    z = R.z0 + 0.5;
    t2.forEach((r, k) => {
      pipe('x', R.x0 - 0.5, R.x1 + 0.5, R.tier2 + r - 0.1, z + r, r, pipeMats[(k + 2) % pipeMats.length]);
      z += 2 * r + 0.25;
    });
    const C = R.catwalk;
    const top = R.tier2 + 0.05;
    box(C.x0, C.x1, top - 0.15, top, C.z0, C.z1, M.grating, { walk: true });
    handrail('z', C.z1 - 0.05, C.x0 + 2, C.x1 - 2, top);
    handrail('z', C.z0 + 0.05, C.x0, C.x1, top);
    // stair towers at both ends; the top door opens onto a short landing joined to the catwalk
    const levels = [0, top / 2, top];
    stairCoreZ(C.x0 - 4.4, C.z1, 'east', levels, 6, 2.6, stairMats, [0, 2]);
    stairCoreZ(C.x1, C.z1, 'west', levels, 6, 2.6, stairMats, [0, 2]);
    box(C.x0 - WALL_T, C.x0 + 2, top - 0.15, top, C.z0, C.z1 + 2, M.grating, { walk: true });
    handrail('x', C.x0 + 2, C.z1, C.z1 + 2, top);
    handrail('z', C.z1 + 2, C.x0, C.x0 + 2, top);
    box(C.x1 - 2, C.x1 + WALL_T, top - 0.15, top, C.z0, C.z1 + 2, M.grating, { walk: true });
    handrail('x', C.x1 - 2, C.z1, C.z1 + 2, top);
    handrail('z', C.z1 + 2, C.x1 - 2, C.x1, top);
    // pump shelters in the lane between the bund and the rack (break up the lane)
    shelter(-62, -58, -41.75, -37.6, 3);
    shelter(-2, 2, -41.75, -37.6, 3);
    shelter(48, 52, -41.75, -37.6, 3);
    // compressor skids under the rack
    box(-22, -17, 0, 2.5, -36.4, -33.2, M.steel);
    box(24, 29, 0, 2.5, -34.8, -31.6, M.steel);
    box(-62, -58, 0, 2.5, -34.8, -31.6, M.steel);
    waypoints.push(
      new THREE.Vector3(-30, top, -31.9),
      new THREE.Vector3(0, top, -31.9),
      new THREE.Vector3(30, top, -31.9),
      new THREE.Vector3(-70, 0, -40),
      new THREE.Vector3(-30, 0, -40),
      new THREE.Vector3(30, 0, -40),
      new THREE.Vector3(-50, 0, -26),
      new THREE.Vector3(50, 0, -26)
    );
    // secondary rack north–south (pipes only)
    const R2 = PLANT_RACK2;
    for (let zz = R2.z0; zz <= R2.z1 + 0.01; zz += R2.bay) {
      for (const x of [R2.x0 + 0.2, R2.x1 - 0.2]) box(x - 0.2, x + 0.2, 0, R2.tier1, zz - 0.2, zz + 0.2, M.steel);
      box(R2.x0, R2.x1, R2.tier1 - 0.3, R2.tier1, zz - 0.15, zz + 0.15, M.steel, { collide: false });
    }
    [0.3, 0.4, 0.22, 0.32].forEach((r, k) => pipe('z', R2.z0, R2.z1 + 0.5, R2.tier1 + r, R2.x0 + 0.6 + k * 1.05, r, pipeMats[k]));
  }

  // ───────────────────────── Distillation tower with scaffold platforms (to 15 m) ─────────────────────────
  {
    const T = PLANT_TOWER;
    const Pl = T.platform;
    cylY(T.cx, T.cz, T.r, 0, T.h, M.insul, 22);
    const cap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(T.r, 22, 8, 0, Math.PI * 2, 0, Math.PI / 2)), M.insul);
    cap.position.set(T.cx, T.h, T.cz);
    group.add(cap);
    for (let y = 2; y < T.h; y += 3.2) cylY(T.cx, T.cz, T.r + 0.07, y, y + 0.15, M.tankDark, 22).castShadow = false;
    roundCollider(T.cx, T.cz, T.r, 0, T.h + T.r);
    sightOccluders.push({ minX: T.cx - T.r, maxX: T.cx + T.r, minY: 0, maxY: T.h, minZ: T.cz - T.r, maxZ: T.cz + T.r });
    box(T.cx - 3.2, T.cx + 3.2, 0, 0.4, T.cz - 3.2, T.cz + 3.2, P.occluderConcrete);

    const hole: Rect = { x0: T.cx - T.r - 0.2, x1: T.cx + T.r + 0.2, z0: T.cz - T.r - 0.2, z1: T.cz + T.r + 0.2 };
    const coreL = 2 * WALL_T + 2 * 1.6 + T.coreRun;
    const coreZ0 = Pl.z0 + (Pl.z1 - Pl.z0 - coreL) / 2;
    stairCoreZ(Pl.x0 - 4.4, coreZ0, 'east', T.levels, T.coreRun, 2.6, stairMats);
    const top = T.levels[T.levels.length - 1];
    // posts
    for (const x of [Pl.x0, (Pl.x0 + Pl.x1) / 2, Pl.x1]) {
      for (const zz of [Pl.z0, (Pl.z0 + Pl.z1) / 2, Pl.z1]) {
        if (x === (Pl.x0 + Pl.x1) / 2 && zz === (Pl.z0 + Pl.z1) / 2) continue;
        const cx = Math.min(Math.max(x, Pl.x0 + 0.15), Pl.x1 - 0.15);
        const cz = Math.min(Math.max(zz, Pl.z0 + 0.15), Pl.z1 - 0.15);
        box(cx - 0.15, cx + 0.15, 0, top + 1.1, cz - 0.15, cz + 0.15, M.steel);
      }
    }
    for (let k = 1; k < T.levels.length; k++) {
      const y = T.levels[k];
      // extends under the core's inner wall so the doorways have a floor
      slab({ ...Pl, x0: Pl.x0 - WALL_T }, y, M.grating, [hole], true, 0.15);
      // rails on the open sides; the west side only beyond the stair core
      handrail('z', Pl.z0 + 0.08, Pl.x0, Pl.x1, y);
      handrail('z', Pl.z1 - 0.08, Pl.x0, Pl.x1, y);
      handrail('x', Pl.x1 - 0.08, Pl.z0, Pl.z1, y);
      handrail('x', Pl.x0 + 0.08, Pl.z0, coreZ0, y);
      handrail('x', Pl.x0 + 0.08, coreZ0 + coreL, Pl.z1, y);
      // toe boards and a few steel sheets for cover
      box(Pl.x0, Pl.x1, y, y + 0.15, Pl.z0, Pl.z0 + 0.05, M.steel, { collide: false, shadow: false });
      box(Pl.x0, Pl.x1, y, y + 0.15, Pl.z1 - 0.05, Pl.z1, M.steel, { collide: false, shadow: false });
      if (k % 2 === 0) box(Pl.x1 - 0.12, Pl.x1 - 0.04, y, y + 1.05, Pl.z0 + 2, Pl.z0 + 6, M.steel);
      else box(Pl.x0 + 5, Pl.x0 + 9, y, y + 1.05, Pl.z1 - 0.12, Pl.z1 - 0.04, M.steel);
    }
    // diagonal bracing on the east and south faces (visual)
    const brace = (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => {
      const len = Math.hypot(bx - ax, by - ay, bz - az);
      const m = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.12, len, 0.12)), M.steel);
      m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(bx - ax, by - ay, bz - az).normalize());
      group.add(m);
    };
    for (let k = 0; k < T.levels.length - 1; k++) {
      const y0 = T.levels[k];
      const y1 = T.levels[k + 1];
      const flip = k % 2 === 0;
      brace(Pl.x1 - 0.15, y0, flip ? Pl.z0 : (Pl.z0 + Pl.z1) / 2, Pl.x1 - 0.15, y1, flip ? (Pl.z0 + Pl.z1) / 2 : Pl.z0);
      brace(Pl.x1 - 0.15, y0, flip ? Pl.z1 : (Pl.z0 + Pl.z1) / 2, Pl.x1 - 0.15, y1, flip ? (Pl.z0 + Pl.z1) / 2 : Pl.z1);
      brace(flip ? Pl.x1 : (Pl.x0 + Pl.x1) / 2, y0, Pl.z1 - 0.15, flip ? (Pl.x0 + Pl.x1) / 2 : Pl.x1, y1, Pl.z1 - 0.15);
    }
    // pipes rising up the column and over to the rack
    pipe('z', -31, Pl.z0 - 0.2, 4.5 + 0.3, T.cx + 1, 0.3, M.pipeYellow);
    // riser down to a ground flange at the far end, and two pipe stands under the run (visual only)
    box(T.cx + 0.72, T.cx + 1.28, 0, 5.1, -31.28, -30.72, M.pipeYellow, { collide: false });
    box(T.cx + 0.5, T.cx + 1.5, 0, 0.25, -31.5, -30.5, M.steel, { collide: false });
    for (const z of [-26, -20]) {
      box(T.cx + 0.92, T.cx + 1.08, 0, 4.5, z - 0.08, z + 0.08, M.steel, { collide: false });
      box(T.cx + 0.4, T.cx + 1.6, 4.38, 4.5, z - 0.1, z + 0.1, M.steel, { collide: false });
    }
    // second column, heat exchangers, pump skids
    const C2 = PLANT_COLUMN2;
    cylY(C2.cx, C2.cz, C2.r, 0, C2.h, M.insul, 16);
    roundCollider(C2.cx, C2.cz, C2.r, 0, C2.h);
    for (const [x, z] of [[12, -22], [12, 6], [40, 6], [40, -6]] as Array<[number, number]>) {
      pipe('x', x - 3, x + 3, 1.2, z, 0.8, M.tank);
      box(x - 2.4, x - 1.9, 0, 0.6, z - 0.8, z + 0.8, P.occluderConcrete);
      box(x + 1.9, x + 2.4, 0, 0.6, z - 0.8, z + 0.8, P.occluderConcrete);
    }
    for (const [x, z] of [[33, 0], [33, -14], [16, 10]] as Array<[number, number]>) box(x, x + 2.2, 0, 1.3, z, z + 1.6, M.steel);
    sleeperRun('x', 14, 22, 13, 2);
    sleeperRun('x', 28, 38, 13, 2);
    supplyPoints.push({ id: 'sup-plant-tower', x: 24, y: 0, z: 1 });
    waypoints.push(
      new THREE.Vector3(Pl.x0 + 2, T.levels[1], Pl.z1 - 2),
      new THREE.Vector3(Pl.x1 - 2, T.levels[2], Pl.z0 + 2),
      new THREE.Vector3(Pl.x1 - 2, T.levels[3], Pl.z1 - 2),
      new THREE.Vector3(Pl.x1 - 2, top, Pl.z0 + 2),
      new THREE.Vector3(26, 0, 0),
      new THREE.Vector3(34, 0, -10),
      new THREE.Vector3(12, 0, -10)
    );
  }

  // ───────────────────────── LPG spheres, substation, compressor area (west middle) ─────────────────────────
  {
    for (const s of PLANT_SPHERES) {
      const m = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(s.r, 24, 14)), M.tank);
      m.position.set(s.x, s.cy, s.z);
      m.castShadow = true;
      group.add(m);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const lx = s.x + Math.cos(a) * s.r * 0.82;
        const lz = s.z + Math.sin(a) * s.r * 0.82;
        box(lx - 0.18, lx + 0.18, 0, s.cy, lz - 0.18, lz + 0.18, M.steel);
      }
      colliders.push(
        { minX: s.x - 2.2, maxX: s.x + 2.2, minY: s.cy - s.r + 0.2, maxY: s.cy + s.r, minZ: s.z - 2.2, maxZ: s.z + 2.2 },
        { minX: s.x - 3.6, maxX: s.x + 3.6, minY: s.cy - 3.6, maxY: s.cy + 3.6, minZ: s.z - 3.6, maxZ: s.z + 3.6 },
        { minX: s.x - 4.6, maxX: s.x + 4.6, minY: s.cy - 2, maxY: s.cy + 2, minZ: s.z - 4.6, maxZ: s.z + 4.6 }
      );
      sightOccluders.push({ minX: s.x - 4, maxX: s.x + 4, minY: s.cy - 4, maxY: s.cy + 4, minZ: s.z - 4, maxZ: s.z + 4 });
      cylY(s.x, s.z, 0.25, s.cy - s.r - 0.2, s.cy - s.r + 0.6, M.pipeGrey, 8);
    }
    // low bund around the spheres
    for (const [a, b] of [[-75, -62], [-58, -45]]) {
      box(a, b, 0, 0.6, -21.25, -20.75, P.occluderConcrete);
      box(a, b, 0, 0.6, -7.25, -6.75, P.occluderConcrete);
    }
    // substation: transformers behind a wall (solid block, breaks the long east–west lines)
    box(-66, -56, 0, 2.4, -2, 5, P.occluderConcrete);
    for (const x of [-64, -60]) box(x, x + 2.6, 2.4, 4.2, -0.8, 2.2, M.pipeGreen, { collide: false });
    // compressor shed and parked plant
    shelter(-32, -22, -4, 4, 3.6);
    shelter(-30, -24, -19, -14, 3); // analyser houses
    shelter(46, 52, -19, -15, 3);
    box(-40, -37, 0, 2.4, -22.4, -19.4, M.steel);
    box(54, 57, 0, 2.4, -22.4, -19.4, M.steel);
    shelter(-30, -26, 6.4, 8.6, 2.4); // sump pump kiosk
    shelter(40, 44, 7, 9.2, 2.4);
    shelter(8, 14, 19.5, 22.5, 2.8); // small substation
    // pipe bridge over the drainage channel (the bed passes underneath)
    for (const z of [6.4, 17]) box(-24.4, -23.6, 0, 2.6, z - 0.2, z + 0.2, M.steel);
    box(-24.6, -23.4, 2.4, 2.6, 6.2, 17.2, M.steel, { collide: false });
    [[1.2, 0.3], [1.85, 0.32], [2.3, 0.18]].forEach(([y, r], k) => pipe('z', 6.2, 17.2, y, -24 + (k - 1) * 0.15, r, pipeMats[k + 1]));
    box(52, 62, 0, 3.4, 0.5, 4, P.containerHazard); // mobile crane
    box(56, 58, 3.4, 4.6, 1.2, 3.2, P.containerHazard, { collide: false });
    drums(-40, 4, 6);
    drums(46, -14, 5);
    container(-10, -12, true, 1, P.containerRust);
    container(64, 8, false, 2);
    supplyPoints.push({ id: 'sup-plant-west', x: -40, y: 0, z: -2 });
    waypoints.push(
      new THREE.Vector3(-80, 0, -6),
      new THREE.Vector3(-60, 0, -26),
      new THREE.Vector3(-44, 0, -14),
      new THREE.Vector3(-40, 0, 0),
      new THREE.Vector3(-18, 0, -14),
      new THREE.Vector3(-14, 0, 2),
      new THREE.Vector3(0, 0, -20),
      new THREE.Vector3(56, 0, -6),
      new THREE.Vector3(80, 0, -12),
      new THREE.Vector3(76, 0, 8)
    );
  }

  // ───────────────────────── Control building: 2 floors + roof ─────────────────────────
  {
    const B = PLANT_CONTROL;
    const [f0, f1] = B.floors;
    const H1 = f1 - f0;
    const core = stairCoreZ(B.x1 - WALL_T - 4.4, B.z0 + WALL_T + 0.6, 'west', [f0, f1, B.roof], 7.2, 2.6, {
      wall: P.officeWall,
      floor: P.officeFloor,
      step: P.occluderConcrete,
      cap: P.occluderConcrete,
    });
    const doorsS: Array<[number, number]> = [[-44, -42.4]];
    const doorsN: Array<[number, number]> = [[-40, -38.4]];
    const doorsW: Array<[number, number]> = [[30, 31.6]];
    for (let k = 0; k < 2; k++) {
      const y0 = B.floors[k];
      const g = k === 0;
      wallZ(B.z1 - WALL_T / 2, B.x0, B.x1, y0, H1, P.officeWall, [...(g ? doorsS.map(([a, b]) => door(a, b)) : []), ...windowRow(B.x0 + 0.5, B.x1 - 0.5, 3, 1.6, g ? doorsS : [])]);
      wallZ(B.z0 + WALL_T / 2, B.x0, B.x1, y0, H1, P.officeWall, [...(g ? doorsN.map(([a, b]) => door(a, b)) : []), ...windowRow(B.x0 + 0.5, B.x1 - 6, 3, 1.6, g ? doorsN : [])]);
      wallX(B.x0 + WALL_T / 2, B.z0, B.z1, y0, H1, P.officeWall, [...(g ? doorsW.map(([a, b]) => door(a, b)) : []), ...windowRow(B.z0 + 0.5, B.z1 - 0.5, 3, 1.6, g ? doorsW : [])]);
      wallX(B.x1 - WALL_T / 2, B.z0, B.z1, y0, H1, P.officeWall, windowRow(B.z0 + 12, B.z1 - 0.5, 3, 1.6));
    }
    const inner: Rect = { x0: B.x0 + WALL_T, x1: B.x1 - WALL_T, z0: B.z0 + WALL_T, z1: B.z1 - WALL_T };
    // the hole stops at the core's inner (west) wall, so its doorways have a floor
    const coreHole = { ...core, x0: core.x0 + WALL_T };
    slab(inner, f1, P.officeFloor, [coreHole]);
    slab(inner, B.roof, P.occluderConcrete, [coreHole]);
    // roof parapet
    railZ(B.z0 + 0.15, B.x0, B.x1, B.roof, P.officeWall, 1.0);
    railZ(B.z1 - 0.15, B.x0, B.x1, B.roof, P.officeWall, 1.0);
    railX(B.x0 + 0.15, B.z0, B.z1, B.roof, P.officeWall, 1.0);
    railX(B.x1 - 0.15, B.z0, B.z1, B.roof, P.officeWall, 1.0);
    // ground floor: partition with a door, lockers; upper floor: control room consoles
    wallX(-42, inner.z0, inner.z1, f0, H1 - 0.3, P.officePartition, [door(26, 27.6), door(35, 36.6)], 0.15);
    box(-53.4, -52.8, 0, 2.0, 24, 30, P.occluderMetal);
    for (const z of [26, 31, 36]) box(-50, -40, f1, f1 + 0.9, z, z + 1, P.occluderDark);
    box(-52, -46, f1, f1 + 2.2, 38.6, 39.4, P.occluderDark); // mimic panel
    // roof plant: AC units
    box(-50, -47, B.roof, B.roof + 1.4, 25, 28, P.occluderMetal);
    box(-44, -41, B.roof, B.roof + 1.4, 25, 28, P.occluderMetal);
    supplyPoints.push({ id: 'sup-plant-ctrl', x: -48, y: 0, z: 34 });
    waypoints.push(
      new THREE.Vector3(-48, 0, 34),
      new THREE.Vector3(-38, 0, 28),
      new THREE.Vector3(-46, f1, 30),
      new THREE.Vector3(-46, B.roof, 32),
      new THREE.Vector3(-60, 0, 30),
      new THREE.Vector3(-42, 0, 46),
      new THREE.Vector3(-42, 0, 18)
    );
    // gatehouse at the west gate
    const G = PLANT_GATEHOUSE;
    wallZ(G.z0 + WALL_T / 2, G.x0, G.x1, 0, G.h, P.officeWall, [{ a: G.x0 + 1, b: G.x1 - 1, lo: 1.1, hi: 2.3 }]);
    wallZ(G.z1 - WALL_T / 2, G.x0, G.x1, 0, G.h, P.officeWall, [door(G.x1 - 2.4, G.x1 - 1.2)]);
    wallX(G.x0 + WALL_T / 2, G.z0, G.z1, 0, G.h, P.officeWall, [{ a: G.z0 + 1.2, b: G.z1 - 1.2, lo: 1.1, hi: 2.3 }]);
    wallX(G.x1 - WALL_T / 2, G.z0, G.z1, 0, G.h, P.officeWall, [{ a: G.z0 + 1.2, b: G.z1 - 1.2, lo: 1.1, hi: 2.3 }]);
    box(G.x0 - 0.4, G.x1 + 0.4, G.h, G.h + 0.25, G.z0 - 0.4, G.z1 + 0.4, P.occluderConcrete);
    box(-86, -78, 0.9, 1.05, 24.4, 24.55, P.containerHazard, { collide: false }); // barrier arm
    box(-78, -77.3, 0, 1.2, 24.1, 24.85, M.steel, { collide: false }); // barrier pivot housing
    box(-85.75, -85.55, 0, 0.9, 24.38, 24.58, M.steel, { collide: false }); // rest post at the far end
  }

  // ───────────────────────── Drainage channel bridges ─────────────────────────
  {
    const C = PLANT_CHANNEL;
    for (const x of PLANT_CHANNEL_BRIDGES) {
      box(x - 1.5, x + 1.5, -0.12, 0.04, C.zc - C.bankHalf - 0.4, C.zc + C.bankHalf + 0.4, M.grating, { walk: true, minSupportY: -0.8 });
      handrail('x', x - 1.45, C.zc - C.bankHalf, C.zc + C.bankHalf, 0.04);
      handrail('x', x + 1.45, C.zc - C.bankHalf, C.zc + C.bankHalf, 0.04);
    }
    waypoints.push(
      new THREE.Vector3(-50, C.depth, C.zc),
      new THREE.Vector3(-26, C.depth, C.zc),
      new THREE.Vector3(0, C.depth, C.zc)
    );
  }

  // ───────────────────────── Open lot south: cooling tower, cabins, containers ─────────────────────────
  {
    const ct = { x: -62, z: 66, r: 9, h: 10 };
    const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(ct.r * 0.8, ct.r, ct.h, 24, 1, true)), P.occluderConcrete);
    tower.position.set(ct.x, ct.h / 2, ct.z);
    tower.castShadow = true;
    group.add(tower);
    roundCollider(ct.x, ct.z, ct.r, 0, ct.h);
    sightOccluders.push({ minX: ct.x - ct.r, maxX: ct.x + ct.r, minY: 0, maxY: ct.h, minZ: ct.z - ct.r, maxZ: ct.z + ct.r });
    box(-24, -8, 0, 2.8, 44, 47.5, P.officeWall); // site cabins
    box(-24, -8, 2.8, 2.95, 43.8, 47.7, P.occluderMetal, { collide: false });
    container(-10, 64, true, 2);
    container(10, 58, true, 1, P.containerNavy);
    container(20, 74, true, 2, P.containerRust);
    container(-40, 78, true, 1);
    container(0, 26, true, 2, P.containerRust);
    container(14, 22.6, false, 1, P.containerOlive);
    container(40, 33.5, false, 1, P.containerNavy);
    container(10, 50.5, true, 1, P.containerRust);
    container(-50, 48.5, true, 1);
    container(-30, 55.5, true, 1, P.containerNavy);
    // south strip along the fence
    container(-20, 83, true, 1);
    shelter(28, 34, 85.2, 88.9, 2.8);
    container(60, 83.2, true, 1, P.containerNavy);
    shelter(-60, -56, 84, 88.8, 2.8);
    container(-20, 76.6, true, 1, P.containerRust);
    container(10, 80.5, true, 1);
    container(30, 18, true, 1, P.containerNavy);
    tanker(-22, 18.5);
    for (const [x, z] of [[-34, 52], [-30, 52], [-26, 52], [-34, 58], [-26, 58]] as Array<[number, number]>) box(x, x + 1.9, 0, 1.9, z, z + 4.5, P.containerNavy); // pickups
    drums(-2, 40, 6);
    supplyPoints.push({ id: 'sup-plant-south', x: -4, y: 0, z: 54 });
    waypoints.push(
      new THREE.Vector3(-80, 0, 40),
      new THREE.Vector3(-80, 0, 80),
      new THREE.Vector3(-40, 0, 64),
      new THREE.Vector3(-14, 0, 72),
      new THREE.Vector3(6, 0, 52),
      new THREE.Vector3(-10, 0, 30),
      new THREE.Vector3(16, 0, 24),
      new THREE.Vector3(10, 0, 84)
    );
  }

  // ───────────────────────── Truck yard: loading gantry, warehouse ─────────────────────────
  {
    const G = PLANT_GANTRY;
    for (const x of [G.x0, (G.x0 + G.x1) / 2, G.x1]) {
      for (const z of [G.z0, G.z1]) box(x - 0.2, x + 0.2, 0, G.canopy, z - 0.2, z + 0.2, M.steel);
    }
    box(G.x0 - 1, G.x1 + 1, G.canopy, G.canopy + 0.4, G.z0 - 1, G.z1 + 1, P.occluderMetal);
    const wz0 = (G.z0 + G.z1) / 2 - 0.8;
    const wz1 = wz0 + 1.6;
    box(G.x0, G.x1, G.walkway - 0.15, G.walkway, wz0, wz1, M.grating, { walk: true });
    for (const x of [G.x0 + 0.3, (G.x0 + G.x1) / 2, G.x1 - 0.3]) box(x - 0.15, x + 0.15, 0, G.walkway, wz0 + 0.65, wz1 - 0.65, M.steel);
    handrail('z', wz0 + 0.05, G.x0, G.x1, G.walkway);
    handrail('z', wz1 - 0.05, G.x0, G.x1, G.walkway);
    addRamp(G.x0 - 7, G.x0, wz0, wz1, 0, G.walkway, 'x', M.grating, P.lineSlate);
    rampStringers('x', G.x0 - 7, G.x0, wz0, wz1, 0, G.walkway);
    // loading arms down from the walkway, tankers in both bays
    for (const x of [30, 40]) {
      box(x - 0.1, x + 0.1, 2.4, G.walkway, wz0 - 1.2, wz0, M.pipeGrey, { collide: false });
      box(x - 0.1, x + 0.1, 2.4, G.walkway, wz1, wz1 + 1.2, M.pipeGrey, { collide: false });
    }
    tanker(G.x0 + 3, G.z0 + 1.9);
    tanker(G.x0 + 8, G.z1 - 1.9, true, M.tankDark);
    // warehouse: big doors west and north, mezzanine along the east wall
    const W = PLANT_WAREHOUSE;
    const big = (a: number, b: number) => ({ a, b, lo: 0, hi: 5 });
    const high = (a: number, b: number) => windowRow(a, b, 4, 2).map((o) => ({ ...o, lo: 5.6, hi: 6.6 }));
    wallX(W.x0 + WALL_T / 2, W.z0, W.z1, 0, W.h, P.occluderMetal, [big(62, 68), ...high(W.z0 + 1, 60), ...high(70, W.z1 - 1)]);
    wallZ(W.z0 + WALL_T / 2, W.x0, W.x1, 0, W.h, P.occluderMetal, [big(60, 66), ...high(68, W.x1 - 1)]);
    wallZ(W.z1 - WALL_T / 2, W.x0, W.x1, 0, W.h, P.occluderMetal, [door(74, 75.6)]);
    wallX(W.x1 - WALL_T / 2, W.z0, W.z1, 0, W.h, P.occluderMetal, high(W.z0 + 1, W.z1 - 1));
    box(W.x0 - 0.3, W.x1 + 0.3, W.h, W.h + 0.3, W.z0 - 0.3, W.z1 + 0.3, M.steel);
    const mz: Rect = { x0: 74, x1: W.x1 - WALL_T, z0: W.z0 + WALL_T, z1: W.z1 - WALL_T };
    slab(mz, W.mezz, M.grating, [], true, 0.2);
    for (const z of [58, 64, 70, 76]) box(mz.x0 + 0.1, mz.x0 + 0.4, 0, W.mezz - 0.2, z, z + 0.3, M.steel);
    addRamp(72.2, 73.8, 62, 70, 0, W.mezz, 'z', M.grating, P.lineSlate);
    rampStringers('z', 62, 70, 72.2, 73.8, 0, W.mezz);
    box(72.2, mz.x0, W.mezz - 0.2, W.mezz, 70, 72, M.grating, { walk: true });
    handrail('x', mz.x0 + 0.05, mz.z0, 70, W.mezz);
    handrail('x', mz.x0 + 0.05, 72, mz.z1, W.mezz);
    // pallet racks and stock
    for (const z of [58, 66, 74]) {
      box(56, 70, 0, 2.6, z, z + 1.2, M.steel);
      box(56.2, 69.8, 2.6, 3.4, z + 0.1, z + 1.1, P.crateWood, { collide: false });
    }
    box(76, 80, W.mezz, W.mezz + 1.2, 60, 62, P.crateWood);
    box(76, 80, W.mezz, W.mezz + 1.2, 74, 76, P.crateWood);
    // yard: containers, trucks
    container(50, 30, true, 2);
    container(60, 40, false, 1, P.containerRust);
    container(26, 62, false, 1, P.containerNavy);
    container(40, 70, false, 2);
    tanker(64, 22, false, M.tankDark);
    box(30, 34, 0, 3.0, 28, 30.5, P.containerNavy); // box truck
    supplyPoints.push({ id: 'sup-plant-yard', x: 36, y: 0, z: 56 });
    waypoints.push(
      new THREE.Vector3(30, 0, 36),
      new THREE.Vector3(G.x0 + 4, G.walkway, (wz0 + wz1) / 2),
      new THREE.Vector3(G.x1 - 4, G.walkway, (wz0 + wz1) / 2),
      new THREE.Vector3(50, 0, 50),
      new THREE.Vector3(60, 0, 70),
      new THREE.Vector3(78, W.mezz, 66),
      new THREE.Vector3(84, 0, 86),
      new THREE.Vector3(80, 0, 40),
      new THREE.Vector3(36, 0, 84)
    );
  }

  // ───────────────────────── Workshop by the east gate ─────────────────────────
  {
    const S = PLANT_WORKSHOP;
    wallX(S.x0 + WALL_T / 2, S.z0, S.z1, 0, S.h, P.occluderMetal, [{ a: -34, b: -28, lo: 0, hi: 4 }]);
    wallZ(S.z1 - WALL_T / 2, S.x0, S.x1, 0, S.h, P.occluderMetal, [door(66, 67.6), ...windowRow(70, S.x1 - 1, 3, 1.4)]);
    wallZ(S.z0 + WALL_T / 2, S.x0, S.x1, 0, S.h, P.occluderMetal, [door(74, 75.6), ...windowRow(S.x0 + 1, 72, 3, 1.4)]);
    wallX(S.x1 - WALL_T / 2, S.z0, S.z1, 0, S.h, P.occluderMetal, windowRow(S.z0 + 1, S.z1 - 1, 3, 1.4));
    box(S.x0 - 0.3, S.x1 + 0.3, S.h, S.h + 0.25, S.z0 - 0.3, S.z1 + 0.3, M.steel);
    box(66, 72, 0, 0.95, -37, -36, P.timberWood); // workbenches
    box(74, 80, 0, 0.95, -24, -23, P.timberWood);
    box(72, 74.4, 0, 2.2, -32, -30.2, P.containerHazard); // forklift
    drums(76, -36, 4);
    supplyPoints.push({ id: 'sup-plant-shop', x: 70, y: 0, z: -28 });
    waypoints.push(new THREE.Vector3(70, 0, -30), new THREE.Vector3(78, 0, -28));
  }

  kit.flush();

  // Spawns: A at the west gate, B by the east workshop.
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return {
    playerSpawnDefault: V(-82, 0, 4),
    playerYawDefault: -Math.PI / 2,
    allyFlagPos: V(-48, 0, 34),
    enemyFlagPos: V(70, 0, -28),
    allyBotSpawns: [V(-84, 0, -6), V(-80, 0, -50), V(-80, 0, 40), V(-70, 0, 84)],
    enemyBotSpawns: [V(86, 0, -8), V(76, 0, -52), V(78, 0, 40), V(46, 0, 84)],
    domZones: [
      { id: 'A', label: tx('制御棟', 'Control building'), pos: V(-42, 0, 31), radius: 8 },
      { id: 'B', label: tx('タンクヤード', 'Tank yard'), pos: V(0, 0, -62), radius: 6 },
      { id: 'C', label: tx('トラックヤード', 'Truck yard'), pos: V(36, 0, 58), radius: 8 },
    ],
    extractStartPos: V(-82, 0, 4),
    extractIntelPositions: [V(-46, PLANT_CONTROL.floors[1], 30), V(28, PLANT_TOWER.levels[4], -4), V(78, PLANT_WAREHOUSE.mezz, 68)],
    extractHelipadPos: V(-8, 0, 30),
    defenseCorePos: V(-42, 0, 31),
    foxhuntStartPos: V(78, PLANT_WAREHOUSE.mezz, 68),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: V(-84, 0, 84),
    orbitTarget: V(0, 6, -10),
  };
}
