import * as THREE from 'three';
import { AABB, MapId, WalkableSurface } from './types';
import { ConcealGrid } from './concealment';
import { WireframePalette, createTerrainMaterial, createWireframeMesh, resolveSurfaceMaterial } from './materials';
import { buildMetropolis } from './maps/metropolis';
import { buildVillage } from './maps/village';
import { buildPlant } from './maps/plant';
import { buildSubway } from './maps/subway';
import { buildHarbor } from './maps/harbor';
import { buildCitadel } from './maps/citadel';
import { buildValley } from './maps/valley';
import { buildTown } from './maps/town';
import { buildJungle } from './maps/jungle';
import { buildTower } from './maps/tower';
import { buildComplex } from './maps/complex';
import { subwayGroundHeight } from './subwayLayout';
import { plantGroundHeight } from './plantLayout';
import { villageGroundHeight } from './villageLayout';
import { METRO_PARK, metroGroundHeight } from './metropolisLayout';
import { buildStaticShadowProxies } from './shadowProxy';

export interface SupplyPoint {
  id: string;
  x: number;
  y: number;
  z: number;
}

export interface MapModeAnchors {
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

export interface WorldMapData {
  mapId: MapId;
  playRadius: number;
  boundsShape: 'circle' | 'square';
  group: THREE.Group;
  colliders: AABB[];
  walkables: WalkableSurface[];
  sightOccluders: AABB[];
  /** Where a soldier counts as concealed (foliage, camouflage nets, grass) for the bots' spotting. */
  conceal: ConcealGrid;
  raycastMeshes: THREE.Object3D[];
  supplyPoints: SupplyPoint[];
  waypoints: THREE.Vector3[];
  anchors: MapModeAnchors;
  dispose: () => void;
}

/**
 * Continuous analytical heightfield for each of the 3 expanded 300m x 300m tactical maps.
 */
export function groundHeightAt(mapId: MapId, x: number, z: number): number {
  const radial = Math.hypot(x, z);
  let h = 0;

  if (mapId === 'valley') {
    // Deep winding N-S Canyon (depth -5.2m)
    const canyonCenter = Math.sin(z * 0.032) * 4.5;
    const canyonWidth = 17.5 + Math.sin(z * 0.045) * 3.0;
    const canyonDist = Math.abs(x - canyonCenter);
    const canyonFactor = Math.exp(-(canyonDist * canyonDist) / (canyonWidth * canyonWidth * 0.45));
    h = -5.2 * canyonFactor;

    // West Ridge & Fortress Plateau (-66, 0) at +4.4m
    const westDistSq = ((x + 66) * (x + 66)) / (34 * 34) + (z * z) / (46 * 46);
    h += 4.6 * Math.exp(-westDistSq * 0.85);

    // East Command Plateau (+66, -2) at +3.6m
    const eastDistSq = ((x - 66) * (x - 66)) / (34 * 34) + ((z + 2) * (z + 2)) / (46 * 46);
    h += 3.8 * Math.exp(-eastDistSq * 0.85);

    // North Radar Plateau (28, -72) at +5.0m
    const northDistSq = ((x - 28) * (x - 28)) / (26 * 26) + ((z + 72) * (z + 72)) / (22 * 22);
    h += 5.0 * Math.exp(-northDistSq * 0.9);

    // South Logistics Yard (0, +72) gentle terrace at +1.4m
    const southDistSq = (x * x) / (54 * 54) + ((z - 72) * (z - 72)) / (24 * 24);
    h += 1.5 * Math.exp(-southDistSq * 0.85) * (1 - canyonFactor * 0.75);

    // Organic terrain undulations away from flat building pads
    const padMask = Math.min(
      Math.min(1, Math.hypot(x + 66, z) / 22),
      Math.min(1, Math.hypot(x - 66, z + 2) / 22),
      Math.min(1, Math.hypot(x - 28, z + 72) / 16)
    );
    h +=
      (Math.sin(x * 0.055) * Math.cos(z * 0.055) * 1.45 +
        Math.sin(x * 0.11 + z * 0.09) * 0.55) *
      padMask *
      (1 - canyonFactor * 0.82);

    // Flatten East Command pad (x: 46..86, z: -24..20) at +3.6m
    if (x >= 46 && x <= 86 && z >= -24 && z <= 20) {
      const bx = Math.min(1, Math.min(x - 46, 86 - x) / 4);
      const bz = Math.min(1, Math.min(z + 24, 20 - z) / 4);
      h = THREE.MathUtils.lerp(h, 3.6, Math.max(0, Math.min(1, Math.min(bx, bz))));
    }
    // Flatten West Bunker pad (x: -88..-46, z: -26..22) at +4.4m
    if (x >= -88 && x <= -46 && z >= -26 && z <= 22) {
      const bx = Math.min(1, Math.min(x + 88, -46 - x) / 4);
      const bz = Math.min(1, Math.min(z + 26, 22 - z) / 4);
      h = THREE.MathUtils.lerp(h, 4.4, Math.max(0, Math.min(1, Math.min(bx, bz))));
    }
    // Flatten North Radar pad (x: 14..44, z: -86..-58) at +5.0m
    if (x >= 14 && x <= 44 && z >= -86 && z <= -58) {
      const bx = Math.min(1, Math.min(x - 14, 44 - x) / 3);
      const bz = Math.min(1, Math.min(z + 86, -58 - z) / 3);
      h = THREE.MathUtils.lerp(h, 5.0, Math.max(0, Math.min(1, Math.min(bx, bz))));
    }
    // Ravine floor central path flattening
    if (Math.abs(x - canyonCenter) < 6.5 && Math.abs(z) < 84) {
      const t = 1 - Math.abs(x - canyonCenter) / 6.5;
      h = THREE.MathUtils.lerp(h, -5.2, THREE.MathUtils.smoothstep(t, 0.1, 0.7));
    }
  } else if (mapId === 'citadel') {
    // Deep sunken central plaza (-34..34, -36..36) at -3.2m
    const plazaDist = Math.max(Math.abs(x) / 36, Math.abs(z) / 38);
    const plazaBowl = 1 - THREE.MathUtils.smoothstep(plazaDist, 0.72, 1.12);
    h = THREE.MathUtils.lerp(2.4, -3.2, plazaBowl);

    // North Citadel Plateau (z < -42) at +3.8m
    const northFactor =
      THREE.MathUtils.smoothstep(-z, 36, 50) * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 24, 44));
    h = THREE.MathUtils.lerp(h, 3.8, northFactor);

    // South Citadel Plateau (z > +42) at +3.8m
    const southFactor =
      THREE.MathUtils.smoothstep(z, 36, 50) * (1 - THREE.MathUtils.smoothstep(Math.abs(x), 24, 44));
    h = THREE.MathUtils.lerp(h, 3.8, southFactor);

    // East & West Flank Bastion Plateaus (|x| > 56) at +3.8m
    const westBastion =
      THREE.MathUtils.smoothstep(-x, 48, 62) * (1 - THREE.MathUtils.smoothstep(Math.abs(z), 20, 42));
    const eastBastion =
      THREE.MathUtils.smoothstep(x, 48, 62) * (1 - THREE.MathUtils.smoothstep(Math.abs(z), 20, 42));
    h = THREE.MathUtils.lerp(h, 3.8, Math.max(westBastion, eastBastion));

    // Gentle ridge ripples outside main pads
    h += Math.sin(x * 0.055) * Math.cos(z * 0.06) * 0.9 * (1 - plazaBowl);

    // Exact flat citadel pads
    if (x >= -22 && x <= 22 && z >= -78 && z <= -46) h = 3.8;
    if (x >= -22 && x <= 22 && z >= 46 && z <= 78) h = 3.8;
    if (x >= -88 && x <= -58 && z >= -22 && z <= 22) h = 3.8;
    if (x >= 58 && x <= 88 && z >= -22 && z <= 22) h = 3.8;
  } else if (mapId === 'harbor') {
    // 'harbor' — Mega Rectangular Drydock Basin (x: -44..44, z: -56..56) at -5.4m, Seawalls at +3.4m
    const dockX = 1 - THREE.MathUtils.smoothstep(Math.abs(x), 42, 50);
    const dockZ = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 54, 64);
    const dockMask = dockX * dockZ;
    h = THREE.MathUtils.lerp(3.4, -5.4, dockMask);

    // Harbor hills outside seawall pads
    const padMask = Math.min(
      Math.min(1, Math.hypot(x - 72, z + 3) / 26),
      Math.min(1, Math.hypot(x + 72, z - 2) / 26),
      Math.min(1, Math.hypot(x, z - 80) / 28)
    );
    h += Math.sin(x * 0.05) * Math.sin(z * 0.055) * 1.2 * (1 - dockMask) * padMask;

    // Flatten East Terminal pad, West Warehouse pad, South Fuel Terminal pad
    if (x >= 52 && x <= 92 && z >= -34 && z <= 28) h = 3.4;
    if (x >= -92 && x <= -52 && z >= -30 && z <= 34) h = 3.4;
    if (x >= -46 && x <= 46 && z >= 66 && z <= 104) h = 3.4;
  } else if (mapId === 'metropolis') {
    // 'metropolis' — 200m block: flat streets, station pit (−5.0m) under a street slab, park mound and pond
    h = metroGroundHeight(x, z);
  } else if (mapId === 'village') {
    // 'village' — flat village, wadi across the south (−2.6m), rocky hill on the north edge (+12m)
    h = villageGroundHeight(x, z);
  } else if (mapId === 'plant') {
    // 'plant' — flat concrete, one drainage channel (−1.6m)
    h = plantGroundHeight(x, z);
  } else if (mapId === 'subway') {
    // 'subway' — street level, the station dig (track bed −13.2m) under the plaza slab
    h = subwayGroundHeight(x, z);
  } else if (mapId === 'jungle') {
    // 'jungle' — Expanded 430m Vietnamese Rainforest: Winding Mekong-style stream (-1.65m),
    // rolling misty jungle hills (+0..+4.2m), and flattened stilt-village & outpost pads (0.0m)
    const streamCenter = Math.sin(z * 0.028) * 14.0 + Math.cos(z * 0.014) * 6.0;
    const streamDist = Math.abs(x - streamCenter);
    const streamFactor = Math.exp(-(streamDist * streamDist) / (6.4 * 6.4));
    h = -1.65 * streamFactor;

    const clearDist = Math.max(0, radial - 54);
    const outerRise = Math.min(3.8, (clearDist / 138) * 3.4);
    const padCenters: ReadonlyArray<readonly [number, number]> = [
      [-42, -4],
      [16, -48],
      [-48, 40],
      [-52, -44],
      [36, -22],
      [48, 14],
      [30, 46],
      [-18, 60],
      [54, -48],
      [-118, -16],
      [-108, -96],
      [-104, 98],
      [116, 12],
      [96, -102],
      [98, 96],
    ];
    let padDist = 999;
    for (let i = 0; i < padCenters.length; i++) {
      const d = Math.hypot(x - padCenters[i][0], z - padCenters[i][1]);
      if (d < padDist) padDist = d;
    }
    const padMask = Math.min(1, Math.max(0, (padDist - 11) / 11));
    h +=
      (outerRise +
        Math.sin(x * 0.045) * Math.cos(z * 0.048) * 1.45 +
        Math.sin(x * 0.095 - z * 0.08) * 0.55) *
      padMask *
      (1 - streamFactor * 0.88);

    // Flatten village building pads & bridge approaches cleanly to 0.0m
    const jPads: ReadonlyArray<readonly [number, number, number, number]> = [
      [-53, -31, -18, 10],   // Chief Longhouse
      [9, 23, -55, -41],     // North 3F Watchtower
      [-58, -38, 29, 51],    // SW Supply Barn
      [-62, -42, -54, -34],  // NW Clinic
      [28, 44, -31, -13],    // E Stilt Hut N
      [39, 57, 5, 23],       // E Stilt Hut C
      [22, 38, 38, 54],      // SE River Hut
      [-27, -9, 52, 68],     // S Guard Hut
      [46, 62, -56, -40],    // NE Outpost
      [-129, -107, -27, -5], // Far West 2F Outpost
      [-117, -99, -105, -87],// Far NW Hidden Camp
      [-114, -94, 88, 108],  // Far SW Bamboo Depot
      [107, 125, 3, 21],     // Far East 3F Signal Lodge
      [87, 105, -110, -94],  // Far NE Riverbank Hut
      [89, 107, 87, 105],    // Far SE Supply Hut
      // Bridge end approach aprons
      [-26, -18, -80, -72],
      [0, 8, -80, -72],
      [-18, -10, -22, -14],
      [8, 16, -22, -14],
      [-3, 5, 20, 28],
      [23, 31, 20, 28],
      [-4, 4, 78, 86],
      [22, 30, 78, 86],
    ];
    for (const [px0, px1, pz0, pz1] of jPads) {
      if (x >= px0 && x <= px1 && z >= pz0 && z <= pz1) {
        const bx = Math.min(1, Math.min(x - px0, px1 - x) / 2.8);
        const bz = Math.min(1, Math.min(z - pz0, pz1 - z) / 2.8);
        h = THREE.MathUtils.lerp(h, 0, Math.max(0, Math.min(1, Math.min(bx, bz))));
      }
    }
  } else if (mapId === 'town') {
    // 'town' — Flat countryside town basin (0.0m), East sunken irrigation canal (-2.2m), soft outer hills
    const townMask =
      (1 - THREE.MathUtils.smoothstep(Math.abs(x), 74, 92)) *
      (1 - THREE.MathUtils.smoothstep(Math.abs(z), 68, 86));
    const outerHill =
      (Math.sin(x * 0.048) * Math.cos(z * 0.052) * 1.8 + Math.sin(x * 0.09 + z * 0.07) * 0.7 + 1.8) *
      (1 - townMask);
    h = outerHill;

    // East Irrigation Canal (x: +43..+53, z: -84..+84) at -2.2m
    if (x > 40 && x < 56 && Math.abs(z) < 92) {
      const cxMask = 1 - THREE.MathUtils.smoothstep(Math.abs(x - 48), 3.2, 6.2);
      const czMask = 1 - THREE.MathUtils.smoothstep(Math.abs(z), 80, 90);
      h = Math.min(h, -2.2 * cxMask * czMask);
    }
  } else {
    // 'tower' & 'complex' — Flat Ground Plaza at 0.0m
    h = 0;
  }

  // Towering outer wireframe perimeter mountains (beyond r = 200m for expanded jungle, r = 132m for standard outdoor maps)
  const ridgeStart = mapId === 'jungle' ? 200 : 132;
  if (mapId !== 'metropolis' && mapId !== 'village' && mapId !== 'plant' && mapId !== 'subway' && mapId !== 'tower' && mapId !== 'complex' && radial > ridgeStart) {
    const t = Math.min(1, (radial - ridgeStart) / 48);
    const ridgeNoise = 1 + 0.24 * Math.sin(Math.atan2(z, x) * 9 + radial * 0.06);
    h += t * t * (mapId === 'jungle' ? 28.0 : 24.0) * ridgeNoise;
  }

  return h;
}

export function buildWorldMap(palette: WireframePalette, mapId: MapId = 'valley'): WorldMapData {
  const group = new THREE.Group();
  const colliders: AABB[] = [];
  const walkables: WalkableSurface[] = [];
  const sightOccluders: AABB[] = [];
  /** Camouflage nets (map builders add them) and ground-grass tuft positions (x, z pairs). */
  const concealAreas: AABB[] = [];
  const grassXZ: number[] = [];
  const raycastMeshes: THREE.Object3D[] = [];
  const supplyPoints: SupplyPoint[] = [];
  const waypoints: THREE.Vector3[] = [];
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };

  const addBoxStructure = (
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    occluder: THREE.Material,
    lineMat: THREE.LineBasicMaterial,
    options?: {
      collide?: boolean;
      walkableTop?: boolean;
      minSupportY?: number;
      tag?: string;
      castShadow?: boolean;
    }
  ) => {
    const geo = trackGeo(new THREE.BoxGeometry(w, h, d));
    const resolvedMat = resolveSurfaceMaterial(palette, occluder, lineMat, mapId);
    const meshGroup = createWireframeMesh(
      geo,
      resolvedMat,
      lineMat,
      15,
      options?.castShadow ?? true,
      true
    );
    meshGroup.position.set(cx, cy, cz);
    group.add(meshGroup);

    if (options?.collide !== false) {
      colliders.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minY: cy - h / 2,
        maxY: cy + h / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        tag: options?.tag ?? (options?.walkableTop ? 'slab' : undefined),
      });
    }

    if (options?.walkableTop) {
      walkables.push({
        minX: cx - w / 2,
        maxX: cx + w / 2,
        minZ: cz - d / 2,
        maxZ: cz + d / 2,
        yStart: cy + h / 2,
        yEnd: cy + h / 2,
        minSupportY: options.minSupportY,
        slabBottomY: options.collide !== false ? cy - h / 2 : undefined,
      });
    }
    return meshGroup;
  };

  const addRamp = (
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
  ) => {
    const w = maxX - minX;
    const d = maxZ - minZ;
    const len = axis === 'x' ? w : d;
    const dy = yEnd - yStart;
    const slopeLen = Math.hypot(len, dy);
    const angle = Math.atan2(dy, len);
    const thickness = 0.30;

    const geo = trackGeo(
      new THREE.BoxGeometry(axis === 'x' ? slopeLen : w, thickness, axis === 'z' ? slopeLen : d)
    );
    const resolvedMat = resolveSurfaceMaterial(palette, occluder, lineMat, mapId);
    const rampMesh = createWireframeMesh(geo, resolvedMat, lineMat, 15, true, true);
    rampMesh.position.set(
      (minX + maxX) / 2,
      (yStart + yEnd) / 2 - thickness * 0.5,
      (minZ + maxZ) / 2
    );
    if (axis === 'x') rampMesh.rotation.z = angle;
    else rampMesh.rotation.x = -angle;
    group.add(rampMesh);

    walkables.push({
      minX,
      maxX,
      minZ,
      maxZ,
      yStart,
      yEnd,
      rampAxis: axis,
      minSupportY,
    });

    // Stepped bullet/LOS & horizontal side colliders along the ramp deck
    const steps = Math.max(12, Math.min(40, Math.ceil(Math.abs(dy) / 0.22)));
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps;
      const t1 = (s + 1) / steps;
      const tMid = (t0 + t1) * 0.5;
      const surfY = THREE.MathUtils.lerp(yStart, yEnd, tMid);
      if (axis === 'x') {
        colliders.push({
          minX: THREE.MathUtils.lerp(minX, maxX, t0),
          maxX: THREE.MathUtils.lerp(minX, maxX, t1),
          minY: surfY - 0.44,
          maxY: surfY - 0.08,
          minZ,
          maxZ,
          tag: 'ramp',
        });
      } else {
        colliders.push({
          minX,
          maxX,
          minY: surfY - 0.44,
          maxY: surfY - 0.08,
          minZ: THREE.MathUtils.lerp(minZ, maxZ, t0),
          maxZ: THREE.MathUtils.lerp(minZ, maxZ, t1),
          tag: 'ramp',
        });
      }
    }
  };

  const addShippingContainer = (
    cx: number,
    cz: number,
    rotY: number,
    openEnds: boolean,
    lineMat: THREE.LineBasicMaterial,
    forcedY?: number
  ) => {
    const gy = forcedY !== undefined ? forcedY : groundHeightAt(mapId, cx, cz);
    const w = 3.0;
    const h = 2.8;
    const d = 6.6;
    if (!openEnds && Math.abs(rotY) < 0.01) {
      addBoxStructure(cx, gy + h / 2, cz, w, h, d, palette.occluderMetal, lineMat, {
        collide: true,
        walkableTop: true,
        minSupportY: gy + h - 0.6,
      });
    } else if (openEnds && Math.abs(rotY) < 0.01) {
      addBoxStructure(cx - 1.38, gy + h / 2, cz, 0.24, h, d, palette.occluderMetal, lineMat);
      addBoxStructure(cx + 1.38, gy + h / 2, cz, 0.24, h, d, palette.occluderMetal, lineMat);
      addBoxStructure(cx, gy + h - 0.14, cz, w, 0.28, d, palette.occluderMetal, lineMat, {
        collide: true,
        walkableTop: true,
        minSupportY: gy + h - 0.8,
      });
    } else {
      addBoxStructure(cx, gy + h / 2, cz, d, h, w, palette.occluderMetal, lineMat, {
        collide: true,
        walkableTop: true,
        minSupportY: gy + h - 0.6,
      });
    }
  };

  const isMetropolis = mapId === 'metropolis';
  const isVillage = mapId === 'village';
  const isPlant = mapId === 'plant';
  const isSubway = mapId === 'subway';
  const isTower = mapId === 'tower';
  const isComplex = mapId === 'complex';
  const isJungle = mapId === 'jungle';
  const playRadius = isMetropolis || isVillage ? 100 : isPlant ? 90 : isSubway ? 70 : isTower ? 27.6 : isComplex ? 55.2 : isJungle ? 215 : 142;
  const boundsShape: 'circle' | 'square' = isMetropolis || isVillage || isPlant || isSubway || isTower || isComplex ? 'square' : 'circle';

  // 1. CONTINUOUS TERRAIN MESH
  if (isMetropolis || isVillage || isPlant || isSubway) {
    // Terrain is built by the map's own builder (maps/metropolis.ts, maps/village.ts, maps/plant.ts).
  } else if (isTower || isComplex) {
    const terrainGeo = trackGeo(new THREE.PlaneGeometry(900, 900, 36, 36));
    terrainGeo.rotateX(-Math.PI / 2);
    const terrainMat = createTerrainMaterial(palette, mapId, 180, 440);
    disposableMats.push(terrainMat);
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);
  } else {
    const tSize = isJungle ? 540 : 360;
    const tSegs = isJungle ? 200 : 160;
    const terrainGeo = trackGeo(new THREE.PlaneGeometry(tSize, tSize, tSegs, tSegs));
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const vx = posAttr.getX(i);
      const vz = posAttr.getZ(i);
      posAttr.setY(i, groundHeightAt(mapId, vx, vz));
    }
    terrainGeo.computeVertexNormals();
    const terrainMat = createTerrainMaterial(palette, mapId, isJungle ? 170 : 110, isJungle ? 310 : 220);
    disposableMats.push(terrainMat);
    const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);
  }

  let anchors: MapModeAnchors;

  if (mapId === 'valley') {
    // MAP 1: VALLEY — ravine with three crossings, east command, west bunker, north radar, south yard (maps/valley.ts)
    anchors = buildValley({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else if (mapId === 'citadel') {
    // MAP 2: CITADEL — north/south citadels, skybridge, sunken plaza, flank bastions (maps/citadel.ts)
    anchors = buildCitadel({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      concealAreas,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else if (mapId === 'harbor') {
    // MAP 3: HARBOR — drydock, viaducts, east terminal, west customs warehouse, fuel terminal (maps/harbor.ts)
    anchors = buildHarbor({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else if (mapId === 'subway') {
    // MAP 11: SUBWAY STATION — plaza, ticket concourse (B1), platforms and trains (B2) (maps/subway.ts)
    anchors = buildSubway({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
    });
  } else if (mapId === 'plant') {
    // MAP 10: CHEMICAL PLANT — tank farm, pipe racks, distillation scaffold, control building, truck yard (maps/plant.ts)
    anchors = buildPlant({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
    });
  } else if (mapId === 'village') {
    // MAP 9: DESERT VILLAGE — adobe houses, minaret, market, wadi, palm grove, rocky hill (maps/village.ts)
    anchors = buildVillage({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
    });
  } else if (mapId === 'metropolis') {
    // MAP 4: METROPOLIS — 200m city block (see maps/metropolis.ts)
    anchors = buildMetropolis({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
    });
  } else if (mapId === 'tower') {
    // MAP 5: 10-STORY TOWER — interior combat, atrium, stairwells (maps/tower.ts)
    anchors = buildTower({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else if (mapId === 'complex') {
    // MAP 6: 3-STORY COMPLEX — lobby, stair cores, office floors, roof terrace (maps/complex.ts)
    anchors = buildComplex({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else if (mapId === 'jungle') {
    // MAP 7: JUNGLE VILLAGE — stilt huts, 2F longhouse, 3F watchtower, stream & timber bridges (maps/jungle.ts)
    anchors = buildJungle({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      concealAreas,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  } else {
    // MAP 8: RURAL TOWN — enterable houses and shops, 3F town hall / mill / fire station, canal bridges (maps/town.ts)
    anchors = buildTown({
      palette,
      group,
      colliders,
      walkables,
      sightOccluders,
      supplyPoints,
      waypoints,
      trackGeo,
      disposableMats,
      addRamp,
      addBoxStructure,
      addShippingContainer,
    });
  }

  // Add lightweight early-2000s crossed/star-card foliage + vision/trunk occluders on outdoor terrain
  if (mapId === 'valley' || mapId === 'citadel' || mapId === 'jungle' || mapId === 'town') {
    // 3-plane star card whose normals lean up, so every plane is lit alike (the painted texture carries
    // the light and shade); used for the painted trees, bushes and grass tufts.
    const createEvenStarCardGeo = (w: number, h: number, planes = 3) => {
      const g = new THREE.BufferGeometry();
      const hw = w * 0.5;
      const pos: number[] = [];
      const norm: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      for (let p = 0; p < planes; p++) {
        const a = (p * Math.PI) / planes;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const base = p * 4;
        pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, hw * ca, h, hw * sa, -hw * ca, h, -hw * sa);
        for (let v = 0; v < 4; v++) norm.push(-sa * 0.35, 0.94, ca * 0.35);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return trackGeo(g);
    };

    // 3-plane 60-degree star card geometry for lush 360-degree rainforest volume
    const createStarCardGeo = (w: number, h: number) => {
      const g = new THREE.BufferGeometry();
      const hw = w * 0.5;
      const angles = [0, Math.PI / 3, (Math.PI * 2) / 3];
      const pos: number[] = [];
      const norm: number[] = [];
      const uv: number[] = [];
      const idx: number[] = [];
      angles.forEach((a, p) => {
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const base = p * 4;
        pos.push(-hw * ca, 0, -hw * sa, hw * ca, 0, hw * sa, hw * ca, h, hw * sa, -hw * ca, h, -hw * sa);
        norm.push(-sa, 0.32, ca, -sa, 0.32, ca, -sa, 0.32, ca, -sa, 0.32, ca);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      });
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      return trackGeo(g);
    };

    let fSeed =
      mapId === 'valley'
        ? 42191
        : mapId === 'citadel'
          ? 73109
          : mapId === 'jungle'
            ? 88321
            : 55107;
    const fRand = () => {
      fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
      return fSeed / 4294967296;
    };

    const structColliderCount = colliders.length;
    const structWalkableCount = walkables.length;
    const protectedSpots: THREE.Vector3[] =
      mapId === 'jungle'
        ? [
            anchors.playerSpawnDefault,
            anchors.extractHelipadPos,
            anchors.foxhuntExtractPos,
            anchors.defenseCorePos,
            ...anchors.domZones.map((z) => z.pos),
          ]
        : [];

    // Pre-index static structures & walkables into an 8m bucket grid so 50k foliage samples run in <3ms
    const structCell = 8;
    const structGrid = new Map<number, Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>>();
    const sKey = (gx: number, gz: number) => ((gx + 512) << 10) | (gz + 512);
    const pushStructBox = (minX: number, maxX: number, minZ: number, maxZ: number) => {
      const x0 = Math.floor((minX - 4) / structCell);
      const x1 = Math.floor((maxX + 4) / structCell);
      const z0 = Math.floor((minZ - 4) / structCell);
      const z1 = Math.floor((maxZ + 4) / structCell);
      const box = { minX, maxX, minZ, maxZ };
      for (let gz = z0; gz <= z1; gz++) {
        for (let gx = x0; gx <= x1; gx++) {
          const k = sKey(gx, gz);
          let arr = structGrid.get(k);
          if (!arr) {
            arr = [];
            structGrid.set(k, arr);
          }
          arr.push(box);
        }
      }
    };
    for (let i = 0; i < structColliderCount; i++) {
      const c = colliders[i];
      pushStructBox(c.minX, c.maxX, c.minZ, c.maxZ);
    }
    for (let i = 0; i < structWalkableCount; i++) {
      const w = walkables[i];
      pushStructBox(w.minX, w.maxX, w.minZ, w.maxZ);
    }

    const isClearForFoliage = (fx: number, fz: number, clearance = 3.2) => {
      if (mapId === 'town') {
        if ((Math.abs(fx) < 8.5 && Math.abs(fz) < 74) || (Math.abs(fz) < 8.5 && Math.abs(fx) < 84)) {
          return false; // keep main town roads unobstructed
        }
        if (fx > 41 && fx < 55 && Math.abs(fz) < 88) {
          return false; // keep East irrigation canal clear
        }
      }
      // painted helipads (valley, citadel): keep the pad itself clear of trees and grass
      if ((mapId === 'valley' || mapId === 'citadel') && Math.hypot(fx - anchors.extractHelipadPos.x, fz - anchors.extractHelipadPos.z) < 8) {
        return false;
      }
      for (let i = 0; i < protectedSpots.length; i++) {
        if (Math.hypot(fx - protectedSpots[i].x, fz - protectedSpots[i].z) < 3.6) {
          return false;
        }
      }
      const arr = structGrid.get(sKey(Math.floor(fx / structCell), Math.floor(fz / structCell)));
      if (!arr) return true;
      for (let i = 0; i < arr.length; i++) {
        const b = arr[i];
        if (
          fx >= b.minX - clearance &&
          fx <= b.maxX + clearance &&
          fz >= b.minZ - clearance &&
          fz <= b.maxZ + clearance
        ) {
          return false;
        }
      }
      return true;
    };

    const fDummy = new THREE.Object3D();
    const fCol = new THREE.Color();

    if (mapId === 'jungle') {
      // Multi-layered dense Vietnamese Rainforest (reduced sightlines & thick ground grass):
      // 1) Tall emergent canopy trees, 2) Mid-canopy tropical palms, 3) Bamboo thickets,
      // 4) Tall tropical ferns/shrubs, 5) Carpet of elephant grass & reeds
      type FoliageSpec = { x: number; y: number; z: number; s: number; rot: number; tint: number };
      const canopyTrees: FoliageSpec[] = [];
      const midTrees: FoliageSpec[] = [];
      const bambooClumps: FoliageSpec[] = [];
      const fernBushes: FoliageSpec[] = [];
      const tallGrass: FoliageSpec[] = [];

      // Spatial spacing bucket so trunks don't stack on identical coordinates
      const trunkBuckets = new Map<number, Array<{ x: number; z: number }>>();
      const bucketKey = (bx: number, bz: number) => ((bx + 512) << 10) | (bz + 512);
      const isTrunkSpaced = (fx: number, fz: number, minDist: number) => {
        const bx = Math.floor(fx / 6);
        const bz = Math.floor(fz / 6);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const arr = trunkBuckets.get(bucketKey(bx + ox, bz + oz));
            if (!arr) continue;
            for (let i = 0; i < arr.length; i++) {
              if (Math.hypot(fx - arr[i].x, fz - arr[i].z) < minDist) return false;
            }
          }
        }
        return true;
      };
      const addTrunkPoint = (fx: number, fz: number) => {
        const bx = Math.floor(fx / 6);
        const bz = Math.floor(fz / 6);
        const key = bucketKey(bx, bz);
        let arr = trunkBuckets.get(key);
        if (!arr) {
          arr = [];
          trunkBuckets.set(key, arr);
        }
        arr.push({ x: fx, z: fz });
      };

      const sampleJunglePos = (minR: number, maxR: number) => {
        const ang = fRand() * Math.PI * 2;
        const rad = minR + Math.sqrt(fRand()) * (maxR - minR);
        return [Math.cos(ang) * rad, Math.sin(ang) * rad] as const;
      };

      // 1) 720 Tall Emergent Canopy Trees (12m–21m tall)
      let guard = 0;
      while (canopyTrees.length < 720 && guard < 9000) {
        guard++;
        const [fx, fz] = sampleJunglePos(9, 212);
        const gy = groundHeightAt('jungle', fx, fz);
        if (gy < -0.45) continue;
        if (!isClearForFoliage(fx, fz, 2.5)) continue;
        if (!isTrunkSpaced(fx, fz, 3.3)) continue;
        addTrunkPoint(fx, fz);
        canopyTrees.push({
          x: fx,
          y: gy - 0.16,
          z: fz,
          s: 1.15 + fRand() * 0.87,
          rot: fRand() * Math.PI,
          tint: 0.70 + fRand() * 0.28,
        });
      }

      // 2) 680 Mid-Canopy Tropical Palms & Trees (5.8m–9.6m tall)
      guard = 0;
      while (midTrees.length < 680 && guard < 9000) {
        guard++;
        const [fx, fz] = sampleJunglePos(7, 210);
        const gy = groundHeightAt('jungle', fx, fz);
        if (gy < -0.45) continue;
        if (!isClearForFoliage(fx, fz, 2.1)) continue;
        if (!isTrunkSpaced(fx, fz, 2.1)) continue;
        addTrunkPoint(fx, fz);
        midTrees.push({
          x: fx,
          y: gy - 0.12,
          z: fz,
          s: 0.78 + fRand() * 0.48,
          rot: fRand() * Math.PI,
          tint: 0.74 + fRand() * 0.28,
        });
      }

      // 3) 560 Vietnamese Bamboo Thickets (7.3m–12.9m tall)
      guard = 0;
      while (bambooClumps.length < 560 && guard < 8000) {
        guard++;
        const [fx, fz] = sampleJunglePos(6, 208);
        const gy = groundHeightAt('jungle', fx, fz);
        if (gy < -0.50) continue;
        if (!isClearForFoliage(fx, fz, 1.9)) continue;
        if (!isTrunkSpaced(fx, fz, 1.85)) continue;
        addTrunkPoint(fx, fz);
        bambooClumps.push({
          x: fx,
          y: gy - 0.12,
          z: fz,
          s: 0.85 + fRand() * 0.65,
          rot: fRand() * Math.PI,
          tint: 0.76 + fRand() * 0.28,
        });
      }

      // 4) 2,200 Dense Tropical Ferns & Shoulder-High Undergrowth Shrubs
      guard = 0;
      while (fernBushes.length < 2200 && guard < 11000) {
        guard++;
        const [fx, fz] = sampleJunglePos(5, 208);
        const gy = groundHeightAt('jungle', fx, fz);
        if (gy < -0.55) continue;
        if (!isClearForFoliage(fx, fz, 1.25)) continue;
        fernBushes.push({
          x: fx,
          y: gy - 0.08,
          z: fz,
          s: 0.85 + fRand() * 0.73,
          rot: fRand() * Math.PI,
          tint: 0.72 + fRand() * 0.30,
        });
      }

      // 5) 3,200 Tall Tropical Elephant Grass & Swamp Reeds blanketing the forest floor
      guard = 0;
      while (tallGrass.length < 3200 && guard < 14000) {
        guard++;
        const [fx, fz] = sampleJunglePos(4, 208);
        const gy = groundHeightAt('jungle', fx, fz);
        if (gy < -0.60) continue;
        if (!isClearForFoliage(fx, fz, 0.95)) continue;
        tallGrass.push({
          x: fx,
          y: gy - 0.08,
          z: fz,
          s: 0.78 + fRand() * 0.60,
          rot: fRand() * Math.PI,
          tint: 0.72 + fRand() * 0.32,
        });
      }

      const emitJungleBatch = (
        items: FoliageSpec[],
        geo: THREE.BufferGeometry,
        mat: THREE.Material,
        castShadow: boolean,
        trunkRadius: number,
        canopyRadius: number,
        canopyHeight: number
      ) => {
        if (items.length === 0) return;
        const inst = new THREE.InstancedMesh(geo, mat, items.length);
        inst.castShadow = castShadow;
        inst.receiveShadow = true;
        items.forEach((t, idx) => {
          fDummy.position.set(t.x, t.y, t.z);
          fDummy.rotation.set(0, t.rot, 0);
          fDummy.scale.setScalar(t.s);
          fDummy.updateMatrix();
          inst.setMatrixAt(idx, fDummy.matrix);
          fCol.setRGB(t.tint, t.tint, t.tint);
          inst.setColorAt(idx, fCol);

          if (trunkRadius > 0) {
            const tr = trunkRadius * t.s;
            colliders.push({
              minX: t.x - tr,
              maxX: t.x + tr,
              minY: t.y,
              maxY: t.y + 3.4 * t.s,
              minZ: t.z - tr,
              maxZ: t.z + tr,
            });
          }
          const cr = canopyRadius * t.s;
          sightOccluders.push({
            minX: t.x - cr,
            maxX: t.x + cr,
            minY: t.y + 0.1,
            maxY: t.y + canopyHeight * t.s,
            minZ: t.z - cr,
            maxZ: t.z + cr,
          });
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        group.add(inst);
      };

      emitJungleBatch(canopyTrees, createStarCardGeo(6.4, 10.6), palette.foliageJungle, true, 0.30, 2.05, 8.4);
      emitJungleBatch(midTrees, createStarCardGeo(5.3, 7.6), palette.foliageJungle, true, 0.24, 1.60, 6.0);
      emitJungleBatch(bambooClumps, createStarCardGeo(4.0, 8.6), palette.foliageBamboo, true, 0.34, 1.40, 6.6);
      emitJungleBatch(fernBushes, createStarCardGeo(2.65, 2.15), palette.foliageFern, false, 0, 0.98, 1.65);
      emitJungleBatch(tallGrass, createStarCardGeo(2.45, 1.48), palette.foliageJungleGrass, false, 0, 0.76, 1.22);
    } else {
      const treeTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
      const scrubTransforms: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];

      const treeTarget = mapId === 'valley' ? 88 : mapId === 'town' ? 68 : 22;
      const scrubTarget = mapId === 'valley' ? 110 : mapId === 'town' ? 88 : 95;
      let guard = 0;

      while (treeTransforms.length < treeTarget && guard < 2200) {
        guard++;
        const ang = fRand() * Math.PI * 2;
        const rad = 22 + fRand() * (140 - 22);
        const fx = Math.cos(ang) * rad;
        const fz = Math.sin(ang) * rad;
        const gy = groundHeightAt(mapId, fx, fz);
        if (mapId === 'valley' && gy < -2.4) continue; // keep canyon floor unobstructed
        if (!isClearForFoliage(fx, fz, 3.6)) continue;
        treeTransforms.push({
          x: fx,
          y: gy - 0.12,
          z: fz,
          s: 0.78 + fRand() * 0.58,
          rot: fRand() * Math.PI,
          tint: 0.85 + fRand() * 0.28,
        });
      }

      guard = 0;
      while (scrubTransforms.length < scrubTarget && guard < 2000) {
        guard++;
        const ang = fRand() * Math.PI * 2;
        const rad = 10 + fRand() * 126;
        const fx = Math.cos(ang) * rad;
        const fz = Math.sin(ang) * rad;
        const gy = groundHeightAt(mapId, fx, fz);
        if (!isClearForFoliage(fx, fz, 2.0)) continue;
        scrubTransforms.push({
          x: fx,
          y: gy - 0.08,
          z: fz,
          s: 0.72 + fRand() * 0.65,
          rot: fRand() * Math.PI,
          tint: 0.82 + fRand() * 0.30,
        });
      }

      if (treeTransforms.length > 0) {
        // Painted billboards by map: broadleaf + pine in the valley, mostly broadleaf around the town,
        // acacia on the desert citadel. Colliders and sight blockers are the same for every kind.
        const treeGeo = createEvenStarCardGeo(3.8, 6.2);
        const kinds: THREE.Material[] =
          mapId === 'citadel'
            ? [palette.foliageAcacia]
            : mapId === 'town'
              ? [palette.foliageBroadleaf, palette.foliageBroadleaf, palette.foliageBroadleaf, palette.foliagePineTree]
              : [palette.foliageBroadleaf, palette.foliagePineTree];
        const byKind = kinds.map(() => [] as typeof treeTransforms);
        treeTransforms.forEach((t, idx) => byKind[idx % kinds.length].push(t));
        byKind.forEach((list, k) => {
          if (list.length === 0) return;
          const treeInst = new THREE.InstancedMesh(treeGeo, kinds[k], list.length);
          treeInst.castShadow = true;
          treeInst.receiveShadow = false; // cards would shade each other in halves
          list.forEach((t, idx) => {
            fDummy.position.set(t.x, t.y, t.z);
            fDummy.rotation.set(0, t.rot, 0);
            fDummy.scale.setScalar(t.s);
            fDummy.updateMatrix();
            treeInst.setMatrixAt(idx, fDummy.matrix);
            fCol.setRGB(t.tint, t.tint, t.tint);
            treeInst.setColorAt(idx, fCol);
          });
          treeInst.instanceMatrix.needsUpdate = true;
          if (treeInst.instanceColor) treeInst.instanceColor.needsUpdate = true;
          treeInst.computeBoundingSphere();
          group.add(treeInst);
        });
        treeTransforms.forEach((t) => {
          // Solid trunk collider (prevents walking/shooting through trunks) + wide canopy vision blocker (stops bots seeing through trees!)
          const trunkR = 0.28 * t.s;
          colliders.push({
            minX: t.x - trunkR,
            maxX: t.x + trunkR,
            minY: t.y,
            maxY: t.y + 3.0 * t.s,
            minZ: t.z - trunkR,
            maxZ: t.z + trunkR,
          });
          const canopyR = 1.48 * t.s;
          sightOccluders.push({
            minX: t.x - canopyR,
            maxX: t.x + canopyR,
            minY: t.y + 0.15,
            maxY: t.y + 5.6 * t.s,
            minZ: t.z - canopyR,
            maxZ: t.z + canopyR,
          });
        });
      }

      if (scrubTransforms.length > 0) {
        const scrubGeo = createEvenStarCardGeo(1.75, 1.45);
        const scrubInst = new THREE.InstancedMesh(scrubGeo, palette.foliageBush, scrubTransforms.length);
        scrubInst.castShadow = false;
        scrubInst.receiveShadow = false;
        scrubTransforms.forEach((t, idx) => {
          fDummy.position.set(t.x, t.y, t.z);
          fDummy.rotation.set(0, t.rot, 0);
          fDummy.scale.setScalar(t.s);
          fDummy.updateMatrix();
          scrubInst.setMatrixAt(idx, fDummy.matrix);
          fCol.setRGB(t.tint, t.tint, t.tint);
          scrubInst.setColorAt(idx, fCol);

          const bushR = 0.72 * t.s;
          sightOccluders.push({
            minX: t.x - bushR,
            maxX: t.x + bushR,
            minY: t.y,
            maxY: t.y + 1.32 * t.s,
            minZ: t.z - bushR,
            maxZ: t.z + bushR,
          });
        });
        scrubInst.instanceMatrix.needsUpdate = true;
        if (scrubInst.instanceColor) scrubInst.instanceColor.needsUpdate = true;
        scrubInst.computeBoundingSphere();
        group.add(scrubInst);
      }

      // Ground grass tufts (visual only: no collider, no sight blocker). Kept at most ~0.33 m tall so a
      // prone soldier is not hidden from players any more than before.
      {
        const tuftTarget = mapId === 'valley' ? 15000 : mapId === 'town' ? 12000 : 6000;
        const tuftMat = mapId === 'citadel' ? palette.foliageDryTuft : palette.foliageGrassTuft;
        const tufts: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
        let g2 = 0;
        while (tufts.length < tuftTarget && g2 < tuftTarget * 3) {
          g2++;
          const ang = fRand() * Math.PI * 2;
          const rad = Math.sqrt(fRand()) * 138;
          const fx = Math.cos(ang) * rad;
          const fz = Math.sin(ang) * rad;
          const gy = groundHeightAt(mapId, fx, fz);
          if (mapId === 'valley' && gy < -2.2) continue; // no grass in the riverbed
          if (!isClearForFoliage(fx, fz, 0.7)) continue;
          tufts.push({ x: fx, y: gy - 0.03, z: fz, s: 0.7 + fRand() * 0.35, rot: fRand() * Math.PI, tint: 0.8 + fRand() * 0.35 });
          grassXZ.push(fx, fz);
        }
        if (tufts.length > 0) {
          const tuftGeo = createEvenStarCardGeo(0.95, 0.32, 2);
          const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tufts.length);
          tuftInst.castShadow = false;
          tuftInst.receiveShadow = false;
          tufts.forEach((t, idx) => {
            fDummy.position.set(t.x, t.y, t.z);
            fDummy.rotation.set(0, t.rot, 0);
            fDummy.scale.setScalar(t.s);
            fDummy.updateMatrix();
            tuftInst.setMatrixAt(idx, fDummy.matrix);
            fCol.setRGB(t.tint, t.tint, t.tint * 0.95);
            tuftInst.setColorAt(idx, fCol);
          });
          tuftInst.instanceMatrix.needsUpdate = true;
          if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
          tuftInst.computeBoundingSphere();
          tuftInst.name = 'grassTufts'; // drawn in every quality, so what players can see is the same for all
          group.add(tuftInst);
        }
      }
    }
  }

  // Build 2D spatial collider, sight-occluder & walkable grids for fast collision, raycast & floor-support queries
  const gridHalfExtent = isMetropolis || isVillage || isPlant || isSubway ? 130 : isJungle ? 240 : isTower ? 40 : 180;
  const gridCellSize = isMetropolis || isVillage || isPlant || isSubway ? 16 : isTower ? 8 : 20;
  registerSpatialGrid(colliders, gridHalfExtent, gridCellSize);
  registerSpatialGrid(sightOccluders, gridHalfExtent, gridCellSize);
  registerWalkableGrid(walkables, gridHalfExtent, gridCellSize);
  const conceal = new ConcealGrid(Math.max(gridHalfExtent, 160), 2, sightOccluders, concealAreas, grassXZ);

  // Static scenery: shadows from a few merged shadow-only meshes (see shadowProxy.ts).
  for (const proxy of buildStaticShadowProxies(group)) {
    disposableGeos.push(proxy.geometry);
    const mat = proxy.material as THREE.Material;
    if (mat.userData.ownedByShadowProxy) disposableMats.push(mat);
  }

  return {
    mapId,
    playRadius,
    boundsShape,
    group,
    colliders,
    walkables,
    sightOccluders,
    conceal,
    raycastMeshes,
    supplyPoints,
    waypoints,
    anchors,
    dispose: () => {
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
    },
  };
}

interface SpatialColliderGrid {
  cellSize: number;
  minCoord: number;
  gridDim: number;
  cells: Int32Array[];
  stamps: Uint32Array;
  stampCounter: number;
}

const spatialGridMap = new WeakMap<AABB[], SpatialColliderGrid>();
const walkableGridMap = new WeakMap<WalkableSurface[], SpatialColliderGrid>();
const rampWalkablesMap = new WeakMap<WalkableSurface[], WalkableSurface[]>();

export function getRampWalkables(walkables: WalkableSurface[]): WalkableSurface[] {
  let ramps = rampWalkablesMap.get(walkables);
  if (!ramps) {
    ramps = walkables.filter((r) => Boolean(r.rampAxis) && Math.abs(r.yEnd - r.yStart) >= 1.8);
    rampWalkablesMap.set(walkables, ramps);
  }
  return ramps;
}

function registerSpatialGrid(colliders: AABB[], halfExtent: number, cellSize: number): void {
  const minCoord = -halfExtent;
  const gridDim = Math.max(1, Math.ceil((halfExtent * 2) / cellSize));
  const buckets: number[][] = Array.from({ length: gridDim * gridDim }, () => []);

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((b.minX - minCoord) / cellSize)));
    const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((b.maxX - minCoord) / cellSize)));
    const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((b.minZ - minCoord) / cellSize)));
    const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((b.maxZ - minCoord) / cellSize)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * gridDim;
      for (let cx = cx0; cx <= cx1; cx++) {
        buckets[row + cx].push(i);
      }
    }
  }

  spatialGridMap.set(colliders, {
    cellSize,
    minCoord,
    gridDim,
    cells: buckets.map((arr) => Int32Array.from(arr)),
    stamps: new Uint32Array(colliders.length),
    stampCounter: 0,
  });
}

function registerWalkableGrid(walkables: WalkableSurface[], halfExtent: number, cellSize: number): void {
  const minCoord = -halfExtent;
  const gridDim = Math.max(1, Math.ceil((halfExtent * 2) / cellSize));
  const buckets: number[][] = Array.from({ length: gridDim * gridDim }, () => []);

  for (let i = 0; i < walkables.length; i++) {
    const w = walkables[i];
    const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((w.minX - minCoord) / cellSize)));
    const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((w.maxX - minCoord) / cellSize)));
    const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((w.minZ - minCoord) / cellSize)));
    const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((w.maxZ - minCoord) / cellSize)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * gridDim;
      for (let cx = cx0; cx <= cx1; cx++) {
        buckets[row + cx].push(i);
      }
    }
  }

  walkableGridMap.set(walkables, {
    cellSize,
    minCoord,
    gridDim,
    cells: buckets.map((arr) => Int32Array.from(arr)),
    stamps: new Uint32Array(walkables.length),
    stampCounter: 0,
  });
  rampWalkablesMap.set(
    walkables,
    walkables.filter((r) => Boolean(r.rampAxis) && Math.abs(r.yEnd - r.yStart) >= 1.8)
  );
}

/**
 * What an actor's feet are on, for footstep sounds. onStructure = standing on a walkable surface
 * (floor, deck, bridge) rather than the terrain.
 */
export function getFootstepSurface(
  mapId: MapId,
  x: number,
  z: number,
  onStructure: boolean
): 'metal' | 'concrete' | 'wood' | 'grass' | 'water' {
  if (onStructure) {
    if (mapId === 'tower' || mapId === 'complex' || mapId === 'metropolis' || mapId === 'harbor') return 'concrete';
    if (mapId === 'town' || mapId === 'jungle' || mapId === 'valley') return 'wood';
    if (mapId === 'village' || mapId === 'subway') return 'concrete';
    return 'metal';
  }
  const g = groundHeightAt(mapId, x, z);
  // Shallow water: the jungle stream bed and the town's irrigation canal.
  if (mapId === 'jungle' && g < -0.9) return 'water';
  if (mapId === 'town' && g < -1.6) return 'water';
  if (mapId === 'metropolis') {
    if (g < -0.25 && g > -1) return 'water';
    return x > METRO_PARK.x0 && x < METRO_PARK.x1 && z > METRO_PARK.z0 && z < METRO_PARK.z1 ? 'grass' : 'concrete';
  }
  if (mapId === 'jungle' || mapId === 'valley' || mapId === 'town' || mapId === 'village') return 'grass';
  return 'concrete';
}

/**
 * How high an obstacle edge an actor walks over without jumping (m), by collider tag.
 * Floor slabs allow a normal stair-sized step (40cm) so ramps meeting decks / landings never leave
 * an unclimbable lip; ramp step blocks a little less; any other geometry (walls, crates, rails) almost nothing.
 */
export const STEP_OVER = { ramp: 0.3, slab: 0.4, other: 0.08 } as const;
export function stepOverHeight(tag: string | undefined): number {
  return tag === 'ramp' ? STEP_OVER.ramp : tag === 'slab' ? STEP_OVER.slab : STEP_OVER.other;
}

/**
 * A walkable slab whose bottom face is more than this far above an actor's feet is overhead,
 * so it cannot become that actor's support. Stair treads (bottom just above the previous tread)
 * stay well under this, while any gap an actor could actually crawl into is well over it.
 */
export const UNDER_SLAB_MIN_GAP = 0.3;

export function getSupportHeightAt(
  mapId: MapId,
  x: number,
  currentFootY: number,
  z: number,
  walkables: WalkableSurface[]
): { y: number; isStructure: boolean } {
  let bestY = groundHeightAt(mapId, x, z);
  let isStructure = false;

  const testSurface = (w: WalkableSurface) => {
    if (x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) return;
    let surfY = w.yStart;
    if (w.rampAxis === 'x') {
      const t = THREE.MathUtils.clamp((x - w.minX) / (w.maxX - w.minX), 0, 1);
      surfY = THREE.MathUtils.lerp(w.yStart, w.yEnd, t);
    } else if (w.rampAxis === 'z') {
      const t = THREE.MathUtils.clamp((z - w.minZ) / (w.maxZ - w.minZ), 0, 1);
      surfY = THREE.MathUtils.lerp(w.yStart, w.yEnd, t);
    }
    // Never snap up through a solid floor/deck from underneath: if the slab's bottom face is clearly
    // above the actor's feet, the actor is below the slab (crawl space, under a porch), not stepping onto it.
    if (w.slabBottomY !== undefined && w.slabBottomY - currentFootY > UNDER_SLAB_MIN_GAP) return;
    const minAllow = w.minSupportY !== undefined ? w.minSupportY : surfY - 0.85;
    if (currentFootY >= minAllow && currentFootY + 0.85 >= surfY && surfY > bestY) {
      bestY = surfY;
      isStructure = true;
    }
  };

  const grid = walkableGridMap.get(walkables);
  if (grid) {
    const cx = Math.max(0, Math.min(grid.gridDim - 1, Math.floor((x - grid.minCoord) / grid.cellSize)));
    const cz = Math.max(0, Math.min(grid.gridDim - 1, Math.floor((z - grid.minCoord) / grid.cellSize)));
    const bucket = grid.cells[cz * grid.gridDim + cx];
    for (let k = 0; k < bucket.length; k++) {
      testSurface(walkables[bucket[k]]);
    }
  } else {
    for (let i = 0; i < walkables.length; i++) {
      testSurface(walkables[i]);
    }
  }

  return { y: bestY, isStructure };
}

export function resolveHorizontalCollision(
  pos: THREE.Vector3,
  radius: number,
  actorHeight: number,
  colliders: AABB[],
  maxRadius = 142,
  boundsShape: 'circle' | 'square' = 'circle'
): void {
  const footY = pos.y;
  const headY = pos.y + actorHeight;
  const grid = spatialGridMap.get(colliders);

  const testCollider = (b: AABB) => {
    const maxStep = stepOverHeight(b.tag);
    // Floor slabs only count as overhead when the actor genuinely fits beneath them; other geometry keeps
    // the original 5cm tolerance so door lintels, rails and ceilings behave exactly as before.
    const overheadMargin = b.tag === 'slab' ? 0.02 : -0.05;
    if (b.minY >= headY + overheadMargin || b.maxY <= footY + maxStep) return;

    const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
    const dx = pos.x - closestX;
    const dz = pos.z - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      if (distSq > 0.00001) {
        const dist = Math.sqrt(distSq);
        const push = radius - dist;
        pos.x += (dx / dist) * push;
        pos.z += (dz / dist) * push;
      } else {
        const left = pos.x - b.minX;
        const right = b.maxX - pos.x;
        const front = pos.z - b.minZ;
        const back = b.maxZ - pos.z;
        const minPen = Math.min(left, right, front, back);
        if (minPen === left) pos.x = b.minX - radius;
        else if (minPen === right) pos.x = b.maxX + radius;
        else if (minPen === front) pos.z = b.minZ - radius;
        else pos.z = b.maxZ + radius;
      }
    }
  };

  for (let pass = 0; pass < 3; pass++) {
    if (grid) {
      if (grid.stampCounter >= 0x7ffffff0) {
        grid.stamps.fill(0);
        grid.stampCounter = 0;
      }
      const stamp = ++grid.stampCounter;
      const { cellSize, minCoord, gridDim, cells, stamps } = grid;
      const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.x - radius - minCoord) / cellSize)));
      const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.x + radius - minCoord) / cellSize)));
      const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.z - radius - minCoord) / cellSize)));
      const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.z + radius - minCoord) / cellSize)));
      for (let cz = cz0; cz <= cz1; cz++) {
        const row = cz * gridDim;
        for (let cx = cx0; cx <= cx1; cx++) {
          const bucket = cells[row + cx];
          for (let k = 0; k < bucket.length; k++) {
            const idx = bucket[k];
            if (stamps[idx] === stamp) continue;
            stamps[idx] = stamp;
            testCollider(colliders[idx]);
          }
        }
      }
    } else {
      for (let i = 0; i < colliders.length; i++) {
        testCollider(colliders[i]);
      }
    }
  }

  if (boundsShape === 'square') {
    const limit = maxRadius - radius;
    if (pos.x > limit) pos.x = limit;
    else if (pos.x < -limit) pos.x = -limit;
    if (pos.z > limit) pos.z = limit;
    else if (pos.z < -limit) pos.z = -limit;
  } else {
    const r = Math.hypot(pos.x, pos.z);
    if (r > maxRadius) {
      pos.x = (pos.x / r) * maxRadius;
      pos.z = (pos.z / r) * maxRadius;
    }
  }
}

export interface UnderFloorSnapIssue {
  x: number;
  z: number;
  lowerY: number;
  floorY: number;
}

/**
 * Development check: for every raised floor slab, stand an actor on the level directly beneath it
 * (ground or a lower floor) and confirm the support query never returns the slab's top surface,
 * i.e. nothing can be pushed up through a floor from below. Returns every offending sample point.
 */
export function checkUnderFloorSnap(map: Pick<WorldMapData, 'mapId' | 'walkables'>, sampleStep = 1.0): UnderFloorSnapIssue[] {
  const issues: UnderFloorSnapIssue[] = [];
  for (const slab of map.walkables) {
    if (slab.slabBottomY === undefined || slab.rampAxis) continue;
    for (let x = slab.minX + sampleStep * 0.5; x < slab.maxX; x += sampleStep) {
      for (let z = slab.minZ + sampleStep * 0.5; z < slab.maxZ; z += sampleStep) {
        // Highest standing level below this slab's underside at (x, z).
        let lowerY = groundHeightAt(map.mapId, x, z);
        for (const w of map.walkables) {
          if (w === slab || x < w.minX || x > w.maxX || z < w.minZ || z > w.maxZ) continue;
          let y = w.yStart;
          if (w.rampAxis === 'x') y = THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((x - w.minX) / (w.maxX - w.minX), 0, 1));
          else if (w.rampAxis === 'z') y = THREE.MathUtils.lerp(w.yStart, w.yEnd, THREE.MathUtils.clamp((z - w.minZ) / (w.maxZ - w.minZ), 0, 1));
          if (y <= slab.slabBottomY - UNDER_SLAB_MIN_GAP && y > lowerY) lowerY = y;
        }
        if (slab.slabBottomY - lowerY <= UNDER_SLAB_MIN_GAP) continue; // slab sits on this level; not a crawl space
        const sup = getSupportHeightAt(map.mapId, x, lowerY, z, map.walkables);
        if (sup.y >= slab.yStart - 0.01) issues.push({ x, z, lowerY, floorY: slab.yStart });
      }
    }
  }
  return issues;
}

export function hasHeadClearance(
  x: number,
  footY: number,
  z: number,
  radius: number,
  targetHeight: number,
  colliders: AABB[]
): boolean {
  const topY = footY + targetHeight;
  const grid = spatialGridMap.get(colliders);
  if (grid) {
    if (grid.stampCounter >= 0x7ffffff0) {
      grid.stamps.fill(0);
      grid.stampCounter = 0;
    }
    const stamp = ++grid.stampCounter;
    const { cellSize, minCoord, gridDim, cells, stamps } = grid;
    const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((x - radius - minCoord) / cellSize)));
    const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((x + radius - minCoord) / cellSize)));
    const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((z - radius - minCoord) / cellSize)));
    const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((z + radius - minCoord) / cellSize)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * gridDim;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells[row + cx];
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (stamps[idx] === stamp) continue;
          stamps[idx] = stamp;
          const b = colliders[idx];
          if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) {
            if (b.minY > footY + 0.35 && b.minY < topY) return false;
          }
        }
      }
    }
    return true;
  }
  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) {
      if (b.minY > footY + 0.35 && b.minY < topY) return false;
    }
  }
  return true;
}

export function raycastWorldSegment(
  mapId: MapId,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  colliders: AABB[]
): number {
  let hitDist = maxDist;

  const testAABB = (b: AABB): boolean => {
    let tmin = -Infinity;
    let tmax = hitDist;

    if (Math.abs(dir.x) < 1e-6) {
      if (origin.x < b.minX || origin.x > b.maxX) return false;
    } else {
      const inv = 1 / dir.x;
      let t1 = (b.minX - origin.x) * inv;
      let t2 = (b.maxX - origin.x) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (Math.abs(dir.y) < 1e-6) {
      if (origin.y < b.minY || origin.y > b.maxY) return false;
    } else {
      const inv = 1 / dir.y;
      let t1 = (b.minY - origin.y) * inv;
      let t2 = (b.maxY - origin.y) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (Math.abs(dir.z) < 1e-6) {
      if (origin.z < b.minZ || origin.z > b.maxZ) return false;
    } else {
      const inv = 1 / dir.z;
      let t1 = (b.minZ - origin.z) * inv;
      let t2 = (b.maxZ - origin.z) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return false;
    }

    if (tmax >= 0 && tmin <= hitDist) {
      if (tmin <= 0) {
        hitDist = 0;
        return true;
      }
      if (tmin < hitDist) {
        hitDist = tmin;
      }
    }
    return false;
  };

  const grid = spatialGridMap.get(colliders);
  if (grid) {
    const { cellSize, minCoord, gridDim, cells, stamps } = grid;
    const maxCoord = minCoord + gridDim * cellSize;
    // Clip ray [0, hitDist] to grid XZ bounds [minCoord, maxCoord]
    let tStart = 0;
    let tEnd = hitDist;
    if (Math.abs(dir.x) < 1e-8) {
      if (origin.x < minCoord || origin.x > maxCoord) tEnd = -1;
    } else {
      const invX = 1 / dir.x;
      let t1 = (minCoord - origin.x) * invX;
      let t2 = (maxCoord - origin.x) * invX;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tStart = Math.max(tStart, t1);
      tEnd = Math.min(tEnd, t2);
    }
    if (Math.abs(dir.z) < 1e-8) {
      if (origin.z < minCoord || origin.z > maxCoord) tEnd = -1;
    } else {
      const invZ = 1 / dir.z;
      let t1 = (minCoord - origin.z) * invZ;
      let t2 = (maxCoord - origin.z) * invZ;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      tStart = Math.max(tStart, t1);
      tEnd = Math.min(tEnd, t2);
    }

    if (tStart <= tEnd) {
      if (grid.stampCounter >= 0x7ffffff0) {
        grid.stamps.fill(0);
        grid.stampCounter = 0;
      }
      const stamp = ++grid.stampCounter;
      const sx = origin.x + dir.x * tStart;
      const sz = origin.z + dir.z * tStart;
      let cx = Math.max(0, Math.min(gridDim - 1, Math.floor((sx - minCoord) / cellSize)));
      let cz = Math.max(0, Math.min(gridDim - 1, Math.floor((sz - minCoord) / cellSize)));

      const stepX = dir.x > 1e-8 ? 1 : dir.x < -1e-8 ? -1 : 0;
      const stepZ = dir.z > 1e-8 ? 1 : dir.z < -1e-8 ? -1 : 0;
      const tDeltaX = stepX !== 0 ? cellSize / Math.abs(dir.x) : Infinity;
      const tDeltaZ = stepZ !== 0 ? cellSize / Math.abs(dir.z) : Infinity;
      let tMaxX =
        stepX > 0
          ? tStart + (minCoord + (cx + 1) * cellSize - sx) / dir.x
          : stepX < 0
            ? tStart + (minCoord + cx * cellSize - sx) / dir.x
            : Infinity;
      let tMaxZ =
        stepZ > 0
          ? tStart + (minCoord + (cz + 1) * cellSize - sz) / dir.z
          : stepZ < 0
            ? tStart + (minCoord + cz * cellSize - sz) / dir.z
            : Infinity;

      let cellEnterT = tStart;
      while (cx >= 0 && cx < gridDim && cz >= 0 && cz < gridDim && cellEnterT <= hitDist && cellEnterT <= tEnd) {
        const bucket = cells[cz * gridDim + cx];
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (stamps[idx] === stamp) continue;
          stamps[idx] = stamp;
          if (testAABB(colliders[idx])) {
            return 0;
          }
        }
        if (tMaxX < tMaxZ) {
          cellEnterT = tMaxX;
          tMaxX += tDeltaX;
          cx += stepX;
        } else {
          cellEnterT = tMaxZ;
          tMaxZ += tDeltaZ;
          cz += stepZ;
        }
      }
    }
  } else {
    for (let i = 0; i < colliders.length; i++) {
      if (testAABB(colliders[i])) {
        return 0;
      }
    }
  }

  // Fast analytical early-out for Metropolis: groundHeightAt('metropolis') <= 2.5 everywhere (park mound)
  if (mapId === 'metropolis' && origin.y > 2.6 && origin.y + dir.y * hitDist > 2.6) {
    return hitDist;
  }

  if (origin.y <= groundHeightAt(mapId, origin.x, origin.z)) {
    return 0;
  }

  const steps = Math.min(140, Math.max(4, Math.ceil(hitDist / 0.45)));
  const stepSize = hitDist / steps;
  for (let s = 1; s <= steps; s++) {
    const t = s * stepSize;
    const px = origin.x + dir.x * t;
    const py = origin.y + dir.y * t;
    const pz = origin.z + dir.z * t;
    if (py <= groundHeightAt(mapId, px, pz)) {
      return t;
    }
  }

  return hitDist;
}

export function raycastVisionSegment(
  mapId: MapId,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
  colliders: AABB[],
  sightOccluders: AABB[]
): number {
  let hitDist = raycastWorldSegment(mapId, origin, dir, maxDist, colliders);
  if (sightOccluders.length > 0 && hitDist > 0.05) {
    const foliageDist = raycastWorldSegment(mapId, origin, dir, hitDist, sightOccluders);
    if (foliageDist < hitDist) hitDist = foliageDist;
  }
  return hitDist;
}

export interface VaultCandidate {
  kind: 'vault' | 'mantle';
  crestPos: THREE.Vector3;
  endPos: THREE.Vector3;
  topY: number;
  duration: number;
  requiresCrouch: boolean;
}

function isBodyBlockedForVault(
  x: number,
  footY: number,
  z: number,
  radius: number,
  height: number,
  colliders: AABB[],
  ignoreCollider?: AABB
): boolean {
  const minCheckY = footY + 0.44;
  const maxCheckY = footY + height - 0.05;
  const grid = spatialGridMap.get(colliders);

  const hits = (b: AABB): boolean => {
    if (b === ignoreCollider || b.tag === 'ramp') return false;
    if (b.minY >= maxCheckY || b.maxY <= minCheckY) return false;
    const closestX = Math.max(b.minX, Math.min(x, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(z, b.maxZ));
    const dx = x - closestX;
    const dz = z - closestZ;
    return dx * dx + dz * dz < radius * radius;
  };

  if (grid) {
    if (grid.stampCounter >= 0x7ffffff0) {
      grid.stamps.fill(0);
      grid.stampCounter = 0;
    }
    const stamp = ++grid.stampCounter;
    const { cellSize, minCoord, gridDim, cells, stamps } = grid;
    const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((x - radius - minCoord) / cellSize)));
    const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((x + radius - minCoord) / cellSize)));
    const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((z - radius - minCoord) / cellSize)));
    const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((z + radius - minCoord) / cellSize)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * gridDim;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells[row + cx];
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (stamps[idx] === stamp) continue;
          stamps[idx] = stamp;
          if (hits(colliders[idx])) return true;
        }
      }
    }
    return false;
  }

  for (let i = 0; i < colliders.length; i++) {
    if (hits(colliders[i])) return true;
  }
  return false;
}

function isInsidePlayBounds(
  x: number,
  z: number,
  playRadius: number,
  boundsShape: 'circle' | 'square'
): boolean {
  const margin = 0.42;
  if (boundsShape === 'square') {
    return Math.abs(x) <= playRadius - margin && Math.abs(z) <= playRadius - margin;
  }
  return Math.hypot(x, z) <= playRadius - margin;
}

export function findVaultCandidate(
  mapId: MapId,
  pos: THREE.Vector3,
  dirX: number,
  dirZ: number,
  colliders: AABB[],
  walkables: WalkableSurface[],
  playRadius: number,
  boundsShape: 'circle' | 'square'
): VaultCandidate | null {
  const dirLen = Math.hypot(dirX, dirZ);
  if (dirLen < 1e-4) return null;
  const fx = dirX / dirLen;
  const fz = dirZ / dirLen;

  // Gather nearby non-ramp colliders once using spatial grid if available
  const nearby: AABB[] = [];
  const grid = spatialGridMap.get(colliders);
  const queryR = 2.4;
  if (grid) {
    if (grid.stampCounter >= 0x7ffffff0) {
      grid.stamps.fill(0);
      grid.stampCounter = 0;
    }
    const stamp = ++grid.stampCounter;
    const { cellSize, minCoord, gridDim, cells, stamps } = grid;
    const cx0 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.x - queryR - minCoord) / cellSize)));
    const cx1 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.x + queryR - minCoord) / cellSize)));
    const cz0 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.z - queryR - minCoord) / cellSize)));
    const cz1 = Math.max(0, Math.min(gridDim - 1, Math.floor((pos.z + queryR - minCoord) / cellSize)));
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * gridDim;
      for (let cx = cx0; cx <= cx1; cx++) {
        const bucket = cells[row + cx];
        for (let k = 0; k < bucket.length; k++) {
          const idx = bucket[k];
          if (stamps[idx] === stamp) continue;
          stamps[idx] = stamp;
          const b = colliders[idx];
          if (b.tag !== 'ramp') nearby.push(b);
        }
      }
    }
  } else {
    for (let i = 0; i < colliders.length; i++) {
      const b = colliders[i];
      if (
        b.tag !== 'ramp' &&
        b.maxX >= pos.x - queryR &&
        b.minX <= pos.x + queryR &&
        b.maxZ >= pos.z - queryR &&
        b.minZ <= pos.z + queryR
      ) {
        nearby.push(b);
      }
    }
  }

  if (nearby.length === 0) return null;

  let hitB: AABB | null = null;
  let hitDist = 0;
  const probeR = 0.25;

  for (let d = 0.26; d <= 1.18; d += 0.14) {
    const sx = pos.x + fx * d;
    const sz = pos.z + fz * d;
    let tallWallBlock = false;
    let bestLocal: AABB | null = null;

    for (let i = 0; i < nearby.length; i++) {
      const b = nearby[i];
      if (sx + probeR <= b.minX || sx - probeR >= b.maxX || sz + probeR <= b.minZ || sz - probeR >= b.maxZ) {
        continue;
      }
      // Solid full-height wall blocking chest/head prevents vaulting
      if (b.minY < pos.y + 1.60 && b.maxY > pos.y + 1.86) {
        tallWallBlock = true;
        break;
      }
      if (b.maxY >= pos.y + 0.45 && b.maxY <= pos.y + 1.85 && b.minY <= pos.y + 1.35) {
        if (!bestLocal || b.maxY > bestLocal.maxY) {
          bestLocal = b;
        }
      }
    }

    if (tallWallBlock) return null;
    if (bestLocal) {
      hitB = bestLocal;
      hitDist = d;
      break;
    }
  }

  if (!hitB) return null;

  const topY = hitB.maxY;
  const heightGain = topY - pos.y;

  // Ensure vertical clearance above player's starting position to reach crest height
  if (!hasHeadClearance(pos.x, pos.y, pos.z, 0.30, heightGain + 1.05, colliders)) {
    return null;
  }

  const crestDist = hitDist + 0.26;
  const crestX = pos.x + fx * crestDist;
  const crestZ = pos.z + fz * crestDist;
  if (!isInsidePlayBounds(crestX, crestZ, playRadius, boundsShape)) return null;

  // Clearance directly on top of the obstacle crest (allows crouched vault/window pass-through)
  if (isBodyBlockedForVault(crestX, topY - 0.36, crestZ, 0.28, 1.50, colliders, hitB)) {
    return null;
  }

  // 1. Check Vault Over (thin/medium obstacles <= 1.55m high and <= 1.50m thick)
  if (heightGain <= 1.55) {
    const exitPad = 0.34;
    for (let s = hitDist + 0.42; s <= hitDist + 1.72; s += 0.12) {
      const ex = pos.x + fx * s;
      const ez = pos.z + fz * s;
      const outsideHit =
        ex + exitPad <= hitB.minX ||
        ex - exitPad >= hitB.maxX ||
        ez + exitPad <= hitB.minZ ||
        ez - exitPad >= hitB.maxZ;
      if (!outsideHit) continue;

      if (!isInsidePlayBounds(ex, ez, playRadius, boundsShape)) break;
      const support = getSupportHeightAt(mapId, ex, topY, ez, walkables);
      const landY = support.y;

      // Reject excessive drops (> 3.8m) and obstructed landing zones
      if (landY > topY + 0.12 || topY - landY > 3.8) break;
      if (isBodyBlockedForVault(ex, landY, ez, 0.34, 1.24, colliders)) break;

      const requiresCrouch = !hasHeadClearance(ex, landY, ez, 0.34, 1.80, colliders);
      return {
        kind: 'vault',
        crestPos: new THREE.Vector3(crestX, topY + 0.08, crestZ),
        endPos: new THREE.Vector3(ex, landY, ez),
        topY,
        duration: THREE.MathUtils.clamp(0.36 + heightGain * 0.11, 0.38, 0.52),
        requiresCrouch,
      };
    }
  }

  // 2. Check Mantle Onto (deep crates, shipping containers, platforms, roof/balcony edges)
  const mantleDist = hitDist + 0.54;
  const tx = pos.x + fx * mantleDist;
  const tz = pos.z + fz * mantleDist;
  if (!isInsidePlayBounds(tx, tz, playRadius, boundsShape)) return null;

  const topSupport = getSupportHeightAt(mapId, tx, topY + 0.12, tz, walkables);
  if (Math.abs(topSupport.y - topY) <= 0.18) {
    const landY = topSupport.y;
    if (!isBodyBlockedForVault(tx, landY, tz, 0.34, 1.24, colliders, hitB)) {
      const requiresCrouch = !hasHeadClearance(tx, landY, tz, 0.34, 1.80, colliders);
      return {
        kind: 'mantle',
        crestPos: new THREE.Vector3(pos.x + fx * (hitDist + 0.16), landY + 0.08, pos.z + fz * (hitDist + 0.16)),
        endPos: new THREE.Vector3(tx, landY, tz),
        topY: landY,
        duration: THREE.MathUtils.clamp(0.38 + Math.max(0, landY - pos.y) * 0.13, 0.40, 0.58),
        requiresCrouch,
      };
    }
  }

  return null;
}

