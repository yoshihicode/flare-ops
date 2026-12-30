/**
 * 砂漠の村 (village): adobe houses with flat roofs, a mosque with a minaret, a market, a dry riverbed
 * and a palm grove, with a rocky hill on the north edge. Layout numbers: villageLayout.ts.
 * Built from the same pieces as the other maps (buildKit.ts): batched boxes with colliders, walkable
 * slabs, ramps, sight occluders.
 */
import * as THREE from 'three';
import type { AABB, WalkableSurface } from '../types';
import type { WireframePalette } from '../materials';
import { createTerrainMaterial } from '../materials';
import type { SupplyPoint } from '../worldMap';
import type { Rect } from '../metropolisLayout';
import { type Opening, WALL_T, createBuildKit } from './buildKit';
import {
  VIL_BRIDGE,
  VIL_GROVE,
  VIL_HALF,
  VIL_HILL,
  VIL_HOUSES,
  VIL_MARKET,
  VIL_MOSQUE,
  VIL_PARAPET,
  VIL_POST,
  VIL_PUMPHOUSE,
  VIL_ROOF_ROUTES,
  VIL_STALLS,
  VIL_STOREY,
  VIL_WADI,
  VIL_WELL,
  type VilHouse,
  villageGroundHeight,
  villagePalms,
  vilWadiCentre,
} from '../villageLayout';
import type { MetroAnchors } from './metropolis';
import { tx } from '../../i18n';

export interface VillageBuildContext {
  palette: WireframePalette;
  group: THREE.Group;
  colliders: AABB[];
  walkables: WalkableSurface[];
  sightOccluders: AABB[];
  /** Camouflage nets: concealment for the bots' spotting. */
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

/** Small windows of an adobe house, every ~4 m along a wall, clear of doors. */
function adobeWindows(a: number, b: number, doors: Array<[number, number]>, lo: number, hi: number, w = 0.9): Opening[] {
  const out: Opening[] = [];
  const n = Math.floor((b - a) / 4);
  for (let i = 0; i < n; i++) {
    const c = a + ((b - a) * (i + 0.5)) / n;
    if (c - w / 2 < a + 0.8 || c + w / 2 > b - 0.8) continue;
    if (doors.some(([d0, d1]) => c + w / 2 > d0 - 0.6 && c - w / 2 < d1 + 0.6)) continue;
    out.push({ a: c - w / 2, b: c + w / 2, lo, hi });
  }
  return out;
}

export function buildVillage(ctx: VillageBuildContext): MetroAnchors {
  const { palette, group, colliders, sightOccluders, supplyPoints, waypoints, trackGeo, addRamp } = ctx;
  const P = palette;
  const kit = createBuildKit(ctx);
  const { box, slab, wallX, wallZ, door, stairCoreZ } = kit;
  const gy = villageGroundHeight;
  const adobeStairs = { wall: P.adobeWall, floor: P.adobeDark, step: P.adobeDark, cap: P.adobeDark };
  const fabric = (color: number) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    ctx.disposableMats.push(m);
    return m;
  };
  const fabrics = [fabric(0x9c3b2c), fabric(0x2f5d7c), fabric(0xc89a3c), fabric(0x6f7a3a)];

  // ───────────────────────── Terrain: sand plain, wadi, rocky hill, dunes beyond the edge ─────────────────────────
  {
    const size = 270;
    const geo = trackGeo(new THREE.PlaneGeometry(size, size, size, size));
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, gy(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    const mat = createTerrainMaterial(P, 'village', 150, 700);
    ctx.disposableMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
    // far desert out to the horizon
    const outer = trackGeo(new THREE.BufferGeometry());
    const v: number[] = [];
    const nrm: number[] = [];
    const idx: number[] = [];
    const quad = (x0: number, x1: number, z0: number, z1: number, y: number) => {
      const b = v.length / 3;
      v.push(x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z1);
      nrm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    };
    const e = size / 2 - 1;
    const y = 6;
    quad(-3000, 3000, -3000, -e, y);
    quad(-3000, 3000, e, 3000, y);
    quad(-3000, -e, -e, e, y);
    quad(e, 3000, -e, e, y);
    outer.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    outer.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    outer.setIndex(idx);
    group.add(new THREE.Mesh(outer, mat));
    // distant mesas on the horizon (visual only)
    let seed = 7711;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const unit = trackGeo(new THREE.CylinderGeometry(1, 1.25, 1, 7));
    const mesas: THREE.Matrix4[] = [];
    for (let i = 0; i < 46; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = 420 + rand() * 1500;
      const r = 40 + rand() * 120;
      const h = 30 + rand() * 90;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(ang) * dist, h / 2 + 4, Math.sin(ang) * dist),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * Math.PI, 0)),
        new THREE.Vector3(r, h, r * (0.6 + rand() * 0.6))
      );
      mesas.push(m);
    }
    const inst = new THREE.InstancedMesh(unit, P.stoneBlock, mesas.length);
    mesas.forEach((m, i) => inst.setMatrixAt(i, m));
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // ───────────────────────── Houses ─────────────────────────
  const routeHouses = new Set(VIL_ROOF_ROUTES.flatMap((r) => r.houses));
  /** Openings in a roof parapet where a bridge or a stair landing meets that roof edge. */
  const parapetGaps = (h: VilHouse, side: 'n' | 's' | 'e' | 'w'): Opening[] => {
    const out: Opening[] = [];
    for (const r of VIL_ROOF_ROUTES) {
      const joins: Rect[] = [...r.bridges];
      if (r.stair.house === h.id) {
        const s = r.stair;
        // landing at the high end of the stair, right next to the roof
        const lz0 = s.highAt === 'min' ? s.z0 - 2 : s.z1;
        const lz1 = s.highAt === 'min' ? s.z0 : s.z1 + 2;
        joins.push({ x0: s.x0, x1: s.x1, z0: lz0, z1: lz1 });
      }
      for (const j of joins) {
        const touches = (lineV: number, lo: number, hi: number, along0: number, along1: number) =>
          lineV >= lo - 0.5 && lineV <= hi + 0.5 ? { a: along0, b: along1 } : null;
        let o: { a: number; b: number } | null = null;
        if (side === 'n') o = touches(h.z0, j.z0, j.z1, j.x0, j.x1);
        if (side === 's') o = touches(h.z1, j.z0, j.z1, j.x0, j.x1);
        if (side === 'w') o = touches(h.x0, j.x0, j.x1, j.z0, j.z1);
        if (side === 'e') o = touches(h.x1, j.x0, j.x1, j.z0, j.z1);
        if (!o) continue;
        const [lo, hi] = side === 'n' || side === 's' ? [h.x0, h.x1] : [h.z0, h.z1];
        if (o.b <= lo || o.a >= hi) continue;
        out.push({ a: o.a, b: o.b, lo: 0, hi: VIL_PARAPET + 0.1 });
      }
    }
    return out;
  };

  for (const h of VIL_HOUSES) {
    const H1 = VIL_STOREY;
    const top = h.storeys * H1;
    const doorsOn = (side: 'n' | 's' | 'e' | 'w') => h.doors.filter((d) => d.side === side).map((d): [number, number] => [d.a, d.b]);
    const wallMat = h.id.charCodeAt(h.id.length - 1) % 2 === 0 ? P.adobeWall : P.adobeDark;
    box(h.x0, h.x1, 0, 0.02, h.z0, h.z1, P.adobeDark, { collide: false, shadow: false });
    for (let k = 0; k < h.storeys; k++) {
      const y0 = k * H1;
      const lo = k === 0 ? 1.2 : 1.0;
      const hi = 2.1;
      const sides: Array<['n' | 's' | 'e' | 'w', number, number]> = [
        ['n', h.x0, h.x1],
        ['s', h.x0, h.x1],
        ['w', h.z0, h.z1],
        ['e', h.z0, h.z1],
      ];
      for (const [side, a, b] of sides) {
        const ds = k === 0 ? doorsOn(side) : [];
        let ops: Opening[] = [...ds.map(([d0, d1]) => door(d0, d1, 2.1)), ...adobeWindows(a, b, k === 0 ? ds : [], lo, hi)];
        let hgt = H1;
        if (h.ruined) {
          // collapsed sections: lower wall tops along part of each side
          hgt = side === 'n' || side === 'w' ? H1 * 0.55 : H1 * 0.85;
          ops = ops.filter((o) => o.hi <= hgt || o.lo === 0);
        }
        if (side === 'n') wallZ(h.z0 + WALL_T / 2, h.x0, h.x1, y0, hgt, wallMat, ops);
        if (side === 's') wallZ(h.z1 - WALL_T / 2, h.x0, h.x1, y0, hgt, wallMat, ops);
        if (side === 'w') wallX(h.x0 + WALL_T / 2, h.z0, h.z1, y0, hgt, wallMat, ops);
        if (side === 'e') wallX(h.x1 - WALL_T / 2, h.z0, h.z1, y0, hgt, wallMat, ops);
      }
    }
    // inner partition with a doorway in the bigger houses (ground floor)
    const w = h.x1 - h.x0;
    const dpt = h.z1 - h.z0;
    if (!h.ruined && Math.max(w, dpt) >= 11) {
      if (w >= dpt) {
        // two-storey houses: keep the partition clear of the stair along the north wall
        const xm = h.storeys === 2 ? Math.min(h.x1 - 2.5, h.x0 + 7.6) : (h.x0 + h.x1) / 2;
        wallX(xm, h.z0 + WALL_T, h.z1 - WALL_T, 0, H1, wallMat, [door(h.z0 + dpt * 0.6, h.z0 + dpt * 0.6 + 1.2, 2.1)], 0.25);
      } else {
        const zm = h.storeys === 2 ? Math.max((h.z0 + h.z1) / 2, h.z0 + 3.2) : (h.z0 + h.z1) / 2;
        wallZ(zm, h.x0 + WALL_T, h.x1 - WALL_T, 0, H1, wallMat, [door(h.x0 + w * 0.6, h.x0 + w * 0.6 + 1.2, 2.1)], 0.25);
      }
    }
    if (h.storeys === 2) {
      // inside stair along the north wall, rising east, with its hole in the upper floor
      const sx0 = h.x0 + 0.6;
      const sx1 = sx0 + 6.0;
      const sz0 = h.z0 + WALL_T;
      const sz1 = sz0 + 1.2;
      addRamp(sx0, sx1, sz0, sz1, 0, H1, 'x', P.adobeDark, P.lineSlate, -0.5);
      slab({ x0: h.x0 + WALL_T, x1: h.x1 - WALL_T, z0: h.z0 + WALL_T, z1: h.z1 - WALL_T }, H1, P.adobeDark, [{ x0: h.x0 + WALL_T, x1: sx1, z0: sz0, z1: sz1 + 0.05 }]);
      box(h.x0 + WALL_T, sx1 - 0.6, H1, H1 + 1.0, sz1 + 0.02, sz1 + 0.12, P.timberWood); // railing along the stair hole
      waypoints.push(new THREE.Vector3((h.x0 + h.x1) / 2, H1, (h.z0 + h.z1) / 2 + 1));
    }
    if (!h.ruined) {
      // flat roof with a parapet; walkable (only roof-route houses can actually be reached)
      const onRoute = routeHouses.has(h.id);
      box(h.x0, h.x1, top - 0.3, top, h.z0, h.z1, P.adobeDark, { walk: onRoute, minSupportY: top - 0.8 });
      const ph = VIL_PARAPET;
      wallZ(h.z0 + 0.15, h.x0, h.x1, top, ph, wallMat, onRoute ? parapetGaps(h, 'n') : [], 0.3);
      wallZ(h.z1 - 0.15, h.x0, h.x1, top, ph, wallMat, onRoute ? parapetGaps(h, 's') : [], 0.3);
      wallX(h.x0 + 0.15, h.z0 + 0.3, h.z1 - 0.3, top, ph, wallMat, onRoute ? parapetGaps(h, 'w') : [], 0.3);
      wallX(h.x1 - 0.15, h.z0 + 0.3, h.z1 - 0.3, top, ph, wallMat, onRoute ? parapetGaps(h, 'e') : [], 0.3);
      // roof beams (vigas) sticking out below the parapet
      for (let x = h.x0 + 1.2; x < h.x1 - 0.8; x += 1.6) {
        box(x - 0.09, x + 0.09, top - 0.55, top - 0.37, h.z1, h.z1 + 0.35, P.darkTimber, { collide: false, shadow: false });
      }
      if (onRoute) waypoints.push(new THREE.Vector3((h.x0 + h.x1) / 2, top, (h.z0 + h.z1) / 2));
    } else {
      // rubble inside the ruined houses
      box(h.x0 + 1, h.x0 + 3.5, 0, 0.8, h.z0 + 1, h.z0 + 3, P.adobeDark);
      box(h.x1 - 4, h.x1 - 1.2, 0, 0.6, h.z1 - 2.8, h.z1 - 0.8, P.adobeDark);
      box((h.x0 + h.x1) / 2 - 1, (h.x0 + h.x1) / 2 + 1.5, 0, 1.1, (h.z0 + h.z1) / 2 - 0.8, (h.z0 + h.z1) / 2 + 0.6, P.adobeWall);
    }
    // furniture as cover on the ground floor
    if (!h.ruined) {
      box(h.x0 + 1.0, h.x0 + 2.4, 0, 0.75, h.z1 - 1.6, h.z1 - 0.8, P.timberWood);
      box(h.x1 - 1.6, h.x1 - 0.8, 0, 1.0, h.z0 + 1.0, h.z0 + 1.8, P.crateWood);
    }
    waypoints.push(new THREE.Vector3((h.x0 + h.x1) / 2, 0, (h.z0 + h.z1) / 2));
  }

  // ───────────────────────── Roof routes: outside stairs and plank bridges ─────────────────────────
  for (const r of VIL_ROOF_ROUTES) {
    const s = r.stair;
    const top = VIL_STOREY;
    const yAtMin = s.highAt === 'min' ? top : 0;
    const yAtMax = s.highAt === 'min' ? 0 : top;
    addRamp(s.x0, s.x1, s.z0, s.z1, yAtMin, yAtMax, s.axis, P.adobeDark, P.lineSlate, -0.5);
    const lz0 = s.highAt === 'min' ? s.z0 - 2 : s.z1;
    const lz1 = s.highAt === 'min' ? s.z0 : s.z1 + 2;
    box(s.x0, s.x1, top - 0.3, top, lz0, lz1, P.adobeDark, { walk: true, minSupportY: top - 0.8 });
    // outer side wall of the stair and landing (the house wall is the other side)
    const outerX = s.x0 < -50 ? s.x0 - 0.15 : s.x1 + 0.15;
    box(outerX - 0.15, outerX + 0.15, 0, top + 0.9, Math.min(s.z0, lz0), Math.max(s.z1, lz1), P.adobeWall);
    for (const b of r.bridges) {
      box(b.x0, b.x1, top - 0.12, top, b.z0, b.z1, P.timberWood, { walk: true, minSupportY: top - 0.8 });
    }
  }

  // ───────────────────────── Mosque: courtyard, prayer hall with dome, minaret ─────────────────────────
  {
    const M = VIL_MOSQUE;
    const C = M.court;
    // courtyard walls (the hall's north wall closes the north side)
    wallZ(C.z1 - 0.15, C.x0, C.x1, 0, M.wallH, P.adobeWall, [door(M.gates.south.a, M.gates.south.b, M.wallH)]);
    wallX(C.x0 + 0.15, C.z0, C.z1, 0, M.wallH, P.adobeWall, [door(M.gates.west.a, M.gates.west.b, M.wallH)]);
    wallX(C.x1 - 0.15, C.z0, C.z1, 0, M.wallH, P.adobeWall);
    wallZ(C.z0 + 0.15, C.x0, C.x1, 0, M.wallH, P.adobeWall);
    box(C.x0 + 0.3, C.x1 - 0.3, 0, 0.02, C.z0 + 0.3, C.z1 - 0.3, P.stoneBlock, { collide: false, shadow: false });
    // ablution fountain in the courtyard (cover)
    box(24.5, 27.5, 0, 0.8, -36.5, -33.5, P.stoneBlock);
    // prayer hall
    const Hh = M.hall;
    const hallDoors: Opening[] = [door(19.5, 21.0, 2.6), door(25.25, 26.75, 2.8), door(31.0, 32.5, 2.6)];
    wallZ(Hh.z1 - 0.15, Hh.x0, Hh.x1, 0, M.hallH, P.adobeWall, [...hallDoors, { a: 22.6, b: 23.6, lo: 3.0, hi: 4.2 }, { a: 28.4, b: 29.4, lo: 3.0, hi: 4.2 }]);
    wallZ(Hh.z0 + 0.15, Hh.x0, Hh.x1, 0, M.hallH, P.adobeWall, [{ a: 20, b: 21, lo: 3.0, hi: 4.2 }, { a: 31, b: 32, lo: 3.0, hi: 4.2 }]);
    wallX(Hh.x0 + 0.15, Hh.z0, Hh.z1, 0, M.hallH, P.adobeWall, [{ a: -49, b: -48, lo: 3.0, hi: 4.2 }]);
    wallX(Hh.x1 - 0.15, Hh.z0, Hh.z1, 0, M.hallH, P.adobeWall, [door(-46.6, -45.2, 2.4)]);
    box(Hh.x0, Hh.x1, M.hallH - 0.35, M.hallH, Hh.z0, Hh.z1, P.adobeDark);
    box(Hh.x0, Hh.x1, M.hallH, M.hallH + 0.6, Hh.z0, Hh.z0 + 0.3, P.adobeWall);
    box(Hh.x0, Hh.x1, M.hallH, M.hallH + 0.6, Hh.z1 - 0.3, Hh.z1, P.adobeWall);
    for (const px of [21, 26, 31]) for (const pz of [-50.8, -46]) box(px - 0.3, px + 0.3, 0, M.hallH - 0.35, pz - 0.3, pz + 0.3, P.adobeWall);
    box(Hh.x0 + 0.3, Hh.x1 - 0.3, 0, 0.03, Hh.z0 + 0.3, Hh.z1 - 0.3, fabrics[0], { collide: false, shadow: false }); // carpets
    // dome on the roof (visual + rough collider)
    const D = M.dome;
    const dome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(D.r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), P.adobeWall);
    dome.position.set(D.x, M.hallH, D.z);
    dome.castShadow = true;
    group.add(dome);
    box(D.x - 0.12, D.x + 0.12, M.hallH + D.r, M.hallH + D.r + 1.2, D.z - 0.12, D.z + 0.12, P.occluderMetal, { collide: false });
    colliders.push({ minX: D.x - D.r * 0.8, maxX: D.x + D.r * 0.8, minY: M.hallH, maxY: M.hallH + D.r * 0.85, minZ: D.z - D.r * 0.8, maxZ: D.z + D.r * 0.8 });
    // minaret: stair core with doors at the bottom and at the balcony, balcony ring, shaft and cupola
    const mn = M.minaret;
    const levels = mn.levels;
    const topLevel = levels[levels.length - 1];
    const core = stairCoreZ(mn.x0, mn.z0, 'west', levels, 5.0, mn.top - topLevel, adobeStairs, [0, levels.length - 1], 2.0);
    const bw = mn.balconyW;
    const ring: Rect = { x0: core.x0 - bw, x1: core.x1 + bw, z0: core.z0 - bw, z1: core.z1 + bw };
    // the balcony floor runs under the core's walls so the doorway has floor under it
    slab(ring, topLevel, P.adobeDark, [{ x0: core.x0 + WALL_T, x1: core.x1 - WALL_T, z0: core.z0 + WALL_T, z1: core.z1 - WALL_T }]);
    const pr = 1.0;
    wallZ(ring.z0 + 0.12, ring.x0, ring.x1, topLevel, pr, P.adobeWall, [], 0.24);
    wallZ(ring.z1 - 0.12, ring.x0, ring.x1, topLevel, pr, P.adobeWall, [], 0.24);
    wallX(ring.x0 + 0.12, ring.z0 + 0.24, ring.z1 - 0.24, topLevel, pr, P.adobeWall, [], 0.24);
    wallX(ring.x1 - 0.12, ring.z0 + 0.24, ring.z1 - 0.24, topLevel, pr, P.adobeWall, [], 0.24);
    // corbel under the balcony: a band around the core only (a solid block would show inside the stairwell
    // as a ceiling over the last flight)
    const cy0 = topLevel - 0.9;
    const cy1 = topLevel - 0.3;
    box(ring.x0, ring.x1, cy0, cy1, ring.z0, core.z0, P.adobeWall, { collide: false });
    box(ring.x0, ring.x1, cy0, cy1, core.z1, ring.z1, P.adobeWall, { collide: false });
    box(ring.x0, core.x0, cy0, cy1, core.z0, core.z1, P.adobeWall, { collide: false });
    box(core.x1, ring.x1, cy0, cy1, core.z0, core.z1, P.adobeWall, { collide: false });
    const cx = (core.x0 + core.x1) / 2;
    const cz = (core.z0 + core.z1) / 2;
    box(cx - 1.6, cx + 1.6, mn.top + 0.3, mn.top + 3.2, cz - 1.6, cz + 1.6, P.adobeWall);
    const cup = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.7, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)), P.adobeDark);
    cup.position.set(cx, mn.top + 3.2, cz);
    group.add(cup);
    waypoints.push(new THREE.Vector3(26, 0, -38), new THREE.Vector3(26, 0, -48), new THREE.Vector3(ring.x0 + 0.6, topLevel, cz));
    supplyPoints.push({ id: 'sup-vil-mosque', x: 18.5, y: 0, z: -30 });
  }

  // ───────────────────────── Market square: stalls with awnings, a well ─────────────────────────
  {
    VIL_STALLS.forEach((st, i) => {
      for (const [px, pz] of [[st.x0, st.z0], [st.x1, st.z0], [st.x0, st.z1], [st.x1, st.z1]] as Array<[number, number]>) {
        box(px - 0.07, px + 0.07, 0, 2.3, pz - 0.07, pz + 0.07, P.darkTimber, { collide: false });
      }
      // counter on the side facing the square
      const facingSouth = st.z0 < (VIL_MARKET.z0 + VIL_MARKET.z1) / 2;
      const cz0 = facingSouth ? st.z1 - 0.8 : st.z0;
      box(st.x0 + 0.1, st.x1 - 0.1, 0, 1.0, cz0, cz0 + 0.8, P.timberWood);
      // awning: cloth (stops sight, not bullets)
      box(st.x0 - 0.3, st.x1 + 0.3, 2.3, 2.36, st.z0 - 0.4, st.z1 + 0.4, fabrics[i % fabrics.length], { collide: false });
      sightOccluders.push({ minX: st.x0 - 0.3, maxX: st.x1 + 0.3, minY: 2.2, maxY: 2.5, minZ: st.z0 - 0.4, maxZ: st.z1 + 0.4 });
      // goods: sacks and crates
      box(st.x0 + 0.4, st.x0 + 1.2, 0, 0.7, (st.z0 + st.z1) / 2 - 0.4, (st.z0 + st.z1) / 2 + 0.4, P.crateWood);
    });
    const W = VIL_WELL;
    const well = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(W.r, W.r * 1.05, 0.9, 10)), P.stoneBlock);
    well.position.set(W.x, 0.45, W.z);
    well.castShadow = true;
    group.add(well);
    colliders.push({ minX: W.x - W.r, maxX: W.x + W.r, minY: 0, maxY: 0.9, minZ: W.z - W.r, maxZ: W.z + W.r });
    box(W.x - 1.2, W.x - 1.05, 0.9, 2.4, W.z - 0.08, W.z + 0.08, P.darkTimber, { collide: false });
    box(W.x + 1.05, W.x + 1.2, 0.9, 2.4, W.z - 0.08, W.z + 0.08, P.darkTimber, { collide: false });
    box(W.x - 1.2, W.x + 1.2, 2.3, 2.42, W.z - 0.08, W.z + 0.08, P.darkTimber, { collide: false });
    supplyPoints.push({ id: 'sup-vil-market', x: -30, y: 0, z: 26 });
    waypoints.push(new THREE.Vector3(-30, 0, 18), new THREE.Vector3(-20, 0, 26), new THREE.Vector3(-38, 0, 22));
  }

  // ───────────────────────── Wadi: stone bridge, rocks in the bed ─────────────────────────
  {
    const B = VIL_BRIDGE;
    const zc = vilWadiCentre(0);
    const z0 = zc - VIL_WADI.bankHalf - 1;
    const z1 = zc + VIL_WADI.bankHalf + 1;
    box(B.x0, B.x1, B.deck - 0.5, B.deck, z0, z1, P.stoneBlock, { walk: true, minSupportY: B.deck - 1.0 });
    box(B.x0 - 0.4, B.x0, B.deck, B.deck + 0.8, z0, z1, P.stoneBlock);
    box(B.x1, B.x1 + 0.4, B.deck, B.deck + 0.8, z0, z1, P.stoneBlock);
    for (const pz of [zc - 3.2, zc + 3.2]) {
      box(B.x0 - 0.4, B.x0 + 0.5, VIL_WADI.depth, B.deck - 0.5, pz - 0.6, pz + 0.6, P.stoneBlock);
      box(B.x1 - 0.5, B.x1 + 0.4, VIL_WADI.depth, B.deck - 0.5, pz - 0.6, pz + 0.6, P.stoneBlock);
    }
    waypoints.push(new THREE.Vector3(0, B.deck, zc), new THREE.Vector3(-40, VIL_WADI.depth, vilWadiCentre(-40)), new THREE.Vector3(40, VIL_WADI.depth, vilWadiCentre(40)), new THREE.Vector3(-80, VIL_WADI.depth, vilWadiCentre(-80)), new THREE.Vector3(80, VIL_WADI.depth, vilWadiCentre(80)));
  }

  // ───────────────────────── Boulders on the hill and in the wadi ─────────────────────────
  {
    const spots: Array<[number, number, number]> = [
      [-30, -78, 2.2], [-18, -90, 1.8], [-8, -74, 2.6], [10, -76, 2.0], [22, -86, 2.4], [32, -74, 1.7],
      [-38, -68, 1.6], [40, -66, 1.9], [-12, -96, 2.1], [14, -94, 1.8], [-24, -64, 1.4], [26, -63, 1.5],
      [-60, vilWadiCentre(-60), 1.3], [-22, vilWadiCentre(-22), 1.1], [30, vilWadiCentre(30), 1.2], [66, vilWadiCentre(66), 1.4],
      [-75, -60, 1.6], [78, -64, 1.8], [-82, 34, 1.3], [84, -30, 1.4],
    ];
    const geo = trackGeo(new THREE.IcosahedronGeometry(1, 0));
    const inst = new THREE.InstancedMesh(geo, P.stoneBlock, spots.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    spots.forEach(([x, z, r], i) => {
      const y = gy(x, z);
      dummy.position.set(x, y + r * 0.45, z);
      dummy.rotation.set(i * 0.7, i * 1.3, i * 0.4);
      dummy.scale.set(r * 1.25, r * 0.9, r * 1.1);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const c = r * 0.85;
      colliders.push({ minX: x - c, maxX: x + c, minY: y - 0.5, maxY: y + r * 1.15, minZ: z - c, maxZ: z + c });
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // ───────────────────────── Ruined watch post on the hilltop ─────────────────────────
  {
    const R = VIL_POST;
    const base = gy((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2);
    const segZ = (z: number, x0: number, x1: number) => {
      for (let x = x0; x < x1; x += 1) {
        const yy = Math.min(gy(x + 0.5, z), base) - 0.4;
        box(x, Math.min(x + 1, x1), yy, base + 1.15, z - 0.25, z + 0.25, P.stoneBlock);
      }
    };
    const segX = (x: number, z0: number, z1: number) => {
      for (let z = z0; z < z1; z += 1) {
        const yy = Math.min(gy(x, z + 0.5), base) - 0.4;
        box(x - 0.25, x + 0.25, yy, base + 1.15, z, Math.min(z + 1, z1), P.stoneBlock);
      }
    };
    segZ(R.z0, R.x0, R.x1);
    segZ(R.z1, R.x0, -1.2); // gap in the south wall
    segZ(R.z1, 1.2, R.x1);
    segX(R.x0, R.z0, R.z1 - 3);
    segX(R.x1, R.z0 + 3, R.z1);
    supplyPoints.push({ id: 'sup-vil-post', x: 0, y: base, z: -86 });
    waypoints.push(new THREE.Vector3(0, base, -85), new THREE.Vector3(-26, gy(-26, -76), -76), new THREE.Vector3(26, gy(26, -76), -76));
  }

  // ───────────────────────── Palm grove: field walls, pump house ─────────────────────────
  {
    const G = VIL_GROVE;
    const fieldWall = (x0: number, x1: number, z: number) => box(x0, x1, 0, 1.1, z - 0.25, z + 0.25, P.adobeDark);
    const fieldWallX = (x: number, z0: number, z1: number) => box(x - 0.25, x + 0.25, 0, 1.1, z0, z1, P.adobeDark);
    fieldWall(G.x0, -34, 74);
    fieldWall(-28, -6, 74);
    fieldWall(6, 30, 74);
    fieldWall(36, G.x1, 74);
    fieldWall(-50, -20, 86);
    fieldWall(-12, 12, 86);
    fieldWall(20, 50, 86);
    fieldWallX(-36, 76, 92);
    fieldWallX(-4, 76, 84);
    fieldWallX(34, 88, 96);
    const R = VIL_PUMPHOUSE;
    wallZ(R.z0 + 0.15, R.x0, R.x1, 0, 3.0, P.adobeWall, [door(20.5, 21.7, 2.1)]);
    wallZ(R.z1 - 0.15, R.x0, R.x1, 0, 3.0, P.adobeWall, [{ a: 23, b: 24, lo: 1.2, hi: 2.0 }]);
    wallX(R.x0 + 0.15, R.z0, R.z1, 0, 3.0, P.adobeWall, [{ a: 78.5, b: 79.5, lo: 1.2, hi: 2.0 }]);
    wallX(R.x1 - 0.15, R.z0, R.z1, 0, 3.0, P.adobeWall, [door(78.4, 79.6, 2.1)]);
    box(R.x0, R.x1, 2.7, 3.0, R.z0, R.z1, P.adobeDark);
    box(R.x0 + 1, R.x0 + 2.5, 0, 1.2, R.z0 + 1, R.z0 + 2.2, P.occluderMetal); // pump
    supplyPoints.push({ id: 'sup-vil-pump', x: 23.5, y: 0, z: 80.5 });
    waypoints.push(new THREE.Vector3(-40, 0, 80), new THREE.Vector3(0, 0, 80), new THREE.Vector3(40, 0, 80), new THREE.Vector3(-20, 0, 92), new THREE.Vector3(20, 0, 92));
  }

  // ───────────────────────── Palms (painted cards; trunk stops bullets, crown blocks sight) ─────────────────────────
  {
    const g = new THREE.BufferGeometry();
    const w = 5.2;
    const hgt = 8.5;
    const hw = w / 2;
    const pos: number[] = [];
    const nrm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    [0, Math.PI / 3, (Math.PI * 2) / 3].forEach((a, k) => {
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, hw * ca, hgt, hw * sa, -hw * ca, hgt, -hw * sa);
      for (let n = 0; n < 4; n++) nrm.push(-sa * 0.35, 0.94, ca * 0.35);
      uv.push(0, 0, 1, 0, 1, 1, 0, 1);
      const b0 = k * 4;
      idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
    });
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    trackGeo(g);
    const palms = villagePalms();
    const inst = new THREE.InstancedMesh(g, P.foliagePalm, palms.length);
    inst.castShadow = true;
    inst.receiveShadow = false;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    palms.forEach((p, i) => {
      const y = gy(p.x, p.z);
      const s = 0.85 + ((i * 37) % 10) / 30;
      dummy.position.set(p.x, y - 0.1, p.z);
      dummy.rotation.set(0, (i * 1.9) % Math.PI, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
      const k = 0.85 + ((i * 13) % 10) / 40;
      col.setRGB(k, k, k);
      inst.setColorAt(i, col);
      colliders.push({ minX: p.x - 0.2, maxX: p.x + 0.2, minY: y, maxY: y + 6 * s, minZ: p.z - 0.2, maxZ: p.z + 0.2 });
      const cr = 2.0 * s;
      sightOccluders.push({ minX: p.x - cr, maxX: p.x + cr, minY: y + 5.6 * s, maxY: y + 8.0 * s, minZ: p.z - cr, maxZ: p.z + cr });
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    group.add(inst);
  }

  // ───────────────────────── Roads: wrecks, barrels, a water tower, a few low walls ─────────────────────────
  {
    const car = (x0: number, x1: number, z0: number, z1: number, h: number, mat: THREE.Material) => box(x0, x1, 0, h, z0, z1, mat);
    // Main street obstacles, alternating sides, so the road from spawn to spawn is not one long sightline.
    car(-34, -29.6, -3.2, -1.3, 1.5, P.containerRust); // burnt-out car
    car(42, 50, 0.6, 3.8, 3.0, P.containerOlive); // abandoned truck
    box(-62, -59, 0, 2.2, -3.8, 0.3, P.crateWood); // stacked crates
    car(-46, -38, -0.3, 3.8, 3.0, P.containerRust); // truck
    car(-20, -12, -3.8, -1.2, 3.0, P.containerNavy); // truck
    box(8, 11, 0, 2.0, 1.6, 3.8, P.timberWood); // hand cart with load
    box(26, 29, 0, 2.0, -3.6, 0.0, P.timberWood); // hand cart with load
    box(-1.2, 1.2, 0, 2.4, -1.2, 1.2, P.stoneBlock); // milestone at the crossroads
    car(-72, -67.6, 1.2, 3.1, 1.5, P.containerNavy);
    car(66, 70.4, -3.4, -1.5, 1.5, P.containerRust);
    car(-1.4, 0.5, -30, -25.6, 1.5, P.containerNavy);
    car(1, 2.9, 28, 32.4, 1.5, P.containerOlive);
    for (const [x, z] of [[-50, -5.5], [-49, -5.6], [12, 5.6], [13.1, 5.5], [54, -5.6], [-16, 5.6]] as Array<[number, number]>) {
      const b = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 8)), P.containerHazard);
      b.position.set(x, 0.45, z);
      group.add(b);
      colliders.push({ minX: x - 0.3, maxX: x + 0.3, minY: 0, maxY: 0.9, minZ: z - 0.3, maxZ: z + 0.3 });
    }
    // water tower beside the east road
    const tx = 72;
    const tz = -14;
    for (const [lx, lz] of [[-1.4, -1.4], [1.4, -1.4], [-1.4, 1.4], [1.4, 1.4]] as Array<[number, number]>) {
      box(tx + lx - 0.15, tx + lx + 0.15, 0, 6, tz + lz - 0.15, tz + lz + 0.15, P.occluderMetal);
    }
    const tank = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.1, 2.1, 2.8, 12)), P.occluderMetal);
    tank.position.set(tx, 7.4, tz);
    tank.castShadow = true;
    group.add(tank);
    colliders.push({ minX: tx - 2, maxX: tx + 2, minY: 6, maxY: 8.8, minZ: tz - 2, maxZ: tz + 2 });
    // low walls and sandbags at the village edges (cover on the approaches)
    box(-66, -62, 0, 1.1, -12, -11.5, P.adobeDark);
    box(-66, -65.5, 0, 1.1, 10, 16, P.adobeDark);
    box(62, 66, 0, 1.1, 11.5, 12, P.adobeDark);
    box(65.5, 66, 0, 1.1, -16, -10, P.adobeDark);
    box(-8, -5, 0, 0.9, -58, -57, P.crateWood);
    box(5, 8, 0, 0.9, -58, -57, P.crateWood);
    supplyPoints.push({ id: 'sup-vil-nw', x: -38, y: 0, z: -46 }, { id: 'sup-vil-se', x: 28, y: 0, z: 30 });
    waypoints.push(
      new THREE.Vector3(-80, 0, 0),
      new THREE.Vector3(-55, 0, 0),
      new THREE.Vector3(-20, 0, 0),
      new THREE.Vector3(0, 0, -7),
      new THREE.Vector3(20, 0, 0),
      new THREE.Vector3(55, 0, 0),
      new THREE.Vector3(80, 0, 0),
      new THREE.Vector3(0, 0, -40),
      new THREE.Vector3(0, 0, 30),
      new THREE.Vector3(-45, 0, -20),
      new THREE.Vector3(-45, 0, 37),
      new THREE.Vector3(36, 0, 22),
      new THREE.Vector3(36, 0, -24),
      new THREE.Vector3(-80, 0, -40),
      new THREE.Vector3(80, 0, 40),
      new THREE.Vector3(-70, gy(-70, 52), 52),
      new THREE.Vector3(70, 0, -60)
    );
  }

  // ───────────────────────── Lived-in details: power line, roof clutter, laundry across alleys ─────────────────────────
  {
    // Power poles along the north kerb of the main street, sagging wires between them.
    const poleXs = [-78, -54, -30, -6, 18, 38, 62, 84];
    const pz = -3.6;
    const poleH = 7.2;
    const wire: number[] = [];
    const arm = (x: number): Array<[number, number, number]> => [
      [x, poleH - 0.35, pz - 0.6],
      [x, poleH - 0.35, pz],
      [x, poleH - 0.35, pz + 0.6],
    ];
    poleXs.forEach((x, i) => {
      box(x - 0.11, x + 0.11, 0, poleH, pz - 0.11, pz + 0.11, P.timberWood);
      box(x - 0.06, x + 0.06, poleH - 0.45, poleH - 0.3, pz - 0.75, pz + 0.75, P.timberWood, { collide: false });
      if (i === 0) return;
      const a = arm(poleXs[i - 1]);
      const b = arm(x);
      for (let k = 0; k < 3; k++) {
        const seg = 8;
        for (let j = 0; j < seg; j++) {
          const t0 = j / seg;
          const t1 = (j + 1) / seg;
          const sag = (t: number) => -1.1 * 4 * t * (1 - t);
          wire.push(
            a[k][0] + (b[k][0] - a[k][0]) * t0, a[k][1] + sag(t0), a[k][2],
            a[k][0] + (b[k][0] - a[k][0]) * t1, a[k][1] + sag(t1), a[k][2]
          );
        }
      }
    });
    // a drop line from the nearest pole to some houses on the north side
    for (const h of VIL_HOUSES) {
      if (h.z1 !== -4 && Math.abs(h.z1 + 4) > 1.5) continue;
      const px = poleXs.reduce((p, q) => (Math.abs(q - (h.x0 + h.x1) / 2) < Math.abs(p - (h.x0 + h.x1) / 2) ? q : p));
      wire.push(px, poleH - 0.35, pz - 0.6, (h.x0 + h.x1) / 2, h.storeys * VIL_STOREY + 0.2, h.z1 - 0.2);
    }
    const wg = trackGeo(new THREE.BufferGeometry());
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3));
    const wm = new THREE.LineBasicMaterial({ color: 0x1c1a17 });
    ctx.disposableMats.push(wm);
    group.add(new THREE.LineSegments(wg, wm));

    // Roofs out of reach: satellite dishes, water tanks, a few crates. Purely visual.
    const dishMat = new THREE.MeshStandardMaterial({ color: 0xc9c6bd, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide });
    const tankMat = new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7, metalness: 0.1 });
    ctx.disposableMats.push(dishMat, tankMat);
    const dishGeo = trackGeo(new THREE.SphereGeometry(0.55, 10, 4, 0, Math.PI * 2, 0, 0.75));
    const tankGeo = trackGeo(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 10));
    VIL_HOUSES.forEach((h, i) => {
      if (h.ruined || routeHouses.has(h.id)) return;
      const top = h.storeys * VIL_STOREY;
      if (i % 2 === 0) {
        const d = new THREE.Mesh(dishGeo, dishMat);
        d.position.set(h.x1 - 1.0, top + 0.9, h.z0 + 1.0);
        d.rotation.set(-1.0, (i * 0.7) % Math.PI, 0);
        group.add(d);
        box(h.x1 - 1.04, h.x1 - 0.96, top, top + 0.8, h.z0 + 0.96, h.z0 + 1.04, P.occluderMetal, { collide: false, shadow: false });
      }
      if (i % 3 !== 1) {
        const tk = new THREE.Mesh(tankGeo, tankMat);
        tk.position.set(h.x0 + 1.1, top + 0.75, h.z1 - 1.1);
        tk.castShadow = true;
        group.add(tk);
        box(h.x0 + 0.5, h.x0 + 1.7, top, top + 0.2, h.z1 - 1.7, h.z1 - 0.5, P.timberWood, { collide: false, shadow: false });
      }
      if (i % 4 === 3) box((h.x0 + h.x1) / 2 - 0.5, (h.x0 + h.x1) / 2 + 0.5, top, top + 0.7, h.z0 + 1.2, h.z0 + 2.0, P.crateWood, { collide: false });
    });

    // Laundry lines across narrow alleys (cloth hides a soldier from view but stops nothing).
    const cloth = (x: number, z: number, along: 'x' | 'z', len: number, k: number) => {
      const y1 = 2.75;
      const n = Math.max(2, Math.floor(len / 0.9));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        const c = (t - 0.5) * len;
        const w = 0.26 + ((k + j) % 3) * 0.06;
        const drop = 0.45 + ((k * 3 + j) % 4) * 0.12;
        const m = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w * 2, drop)), fabrics[(k + j) % fabrics.length]);
        if (along === 'x') {
          m.position.set(x + c, y1 - drop / 2, z);
        } else {
          m.position.set(x, y1 - drop / 2, z + c);
          m.rotation.y = Math.PI / 2;
        }
        group.add(m);
      }
      const lg = trackGeo(new THREE.BufferGeometry());
      lg.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(along === 'x' ? [x - len / 2, y1, z, x + len / 2, y1, z] : [x, y1, z - len / 2, x, y1, z + len / 2], 3)
      );
      group.add(new THREE.LineSegments(lg, wm));
      if (along === 'x') sightOccluders.push({ minX: x - len / 2, maxX: x + len / 2, minY: y1 - 0.75, maxY: y1, minZ: z - 0.05, maxZ: z + 0.05 });
      else sightOccluders.push({ minX: x - 0.05, maxX: x + 0.05, minY: y1 - 0.75, maxY: y1, minZ: z - len / 2, maxZ: z + len / 2 });
    };
    let lines = 0;
    for (let i = 0; i < VIL_HOUSES.length; i++) {
      for (let j = 0; j < VIL_HOUSES.length; j++) {
        const a = VIL_HOUSES[i];
        const b = VIL_HOUSES[j];
        if (a === b || a.ruined || b.ruined) continue;
        // b east of a, gap 2–5 m: line runs along x across the alley
        const gx = b.x0 - a.x1;
        const oz0 = Math.max(a.z0, b.z0);
        const oz1 = Math.min(a.z1, b.z1);
        if (gx >= 2 && gx <= 5 && oz1 - oz0 > 4 && (i + j) % 3 === 0) {
          cloth((a.x1 + b.x0) / 2, (oz0 + oz1) / 2, 'x', gx, lines++);
        }
        const gz = b.z0 - a.z1;
        const ox0 = Math.max(a.x0, b.x0);
        const ox1 = Math.min(a.x1, b.x1);
        if (gz >= 2 && gz <= 5 && ox1 - ox0 > 4 && (i + j) % 3 === 0) {
          cloth((ox0 + ox1) / 2, (a.z1 + b.z0) / 2, 'z', gz, lines++);
        }
      }
    }
  }

  kit.flush();

  // Spawns: A at the west end of the main road, B at the east end (facing each other).
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  return {
    playerSpawnDefault: V(-88, 0, -2),
    playerYawDefault: -Math.PI / 2,
    allyFlagPos: V(-24, 0, -28),
    enemyFlagPos: V(28, 0, 14),
    allyBotSpawns: [V(-86, 0, 8), V(-80, 0, -40), V(-80, 0, 40), V(-60, 0, 84)],
    enemyBotSpawns: [V(90, 0, 2), V(80, 0, 40), V(80, 0, -40), V(60, 0, 84)],
    domZones: [
      { id: 'A', label: tx('市場', 'Market'), pos: V(-30, 0, 22), radius: 8 },
      { id: 'B', label: tx('中央十字路', 'Central crossroads'), pos: V(0, 0, 0), radius: 8 },
      { id: 'C', label: tx('モスク中庭', 'Mosque courtyard'), pos: V(26, 0, -34), radius: 8 },
    ],
    extractStartPos: V(-88, 0, -2),
    extractIntelPositions: [V(-24, VIL_STOREY, -28), V(28, VIL_STOREY, 14), V(0, gy(0, -86), -86)],
    extractHelipadPos: V(0, 0, 80),
    defenseCorePos: V(-30, 0, 22),
    foxhuntStartPos: V(-24, VIL_STOREY, -28),
    foxhuntStartYaw: Math.PI,
    foxhuntExtractPos: V(90, 0, 90),
    orbitTarget: V(0, 6, 0),
  };
}

export { VIL_HALF, VIL_HILL };
